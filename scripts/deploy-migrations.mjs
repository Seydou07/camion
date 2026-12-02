#!/usr/bin/env node
/**
 * Applique les migrations Prisma au déploiement, y compris sur une base créée
 * autrefois avec `prisma db push` (sans historique de migrations).
 *
 * Pourquoi : la production a été construite avec `db push`. `prisma migrate
 * deploy` refuse alors de démarrer (P3005 « schema is not empty ») ou bloque
 * sur une migration en échec (P3009), et tous les déploiements échouent.
 *
 * Étapes :
 *  1. Base sans historique : chaque migration dont les objets existent déjà
 *     (repère vérifié en SQL) est déclarée appliquée (`migrate resolve --applied`).
 *  2. Migration restée en échec : déclarée appliquée si son repère existe,
 *     sinon annulée (`--rolled-back`) pour être rejouée.
 *  3. `prisma migrate deploy` applique les migrations restantes (avec leurs
 *     reprises de données).
 *  4. Contrôle final : écart entre la base et le schéma affiché dans les logs.
 *     Aucune commande destructive n'est jamais exécutée.
 */
import { execSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) {
  console.error("[migrations] DATABASE_URL / DIRECT_URL absent : abandon.");
  process.exit(1);
}

/** Repère SQL prouvant qu'une migration est déjà présente dans la base. */
const REPERES = {
  "20260903200117_init": `SELECT to_regclass('public.camions') IS NOT NULL AS ok`,
  "20260904081334_add_voyage_apprentis": `SELECT to_regclass('public."_voyageApprentis"') IS NOT NULL AS ok`,
  "20260904081812_add_chauffeur_est_apprenti": `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'chauffeurs' AND column_name = 'est_apprenti') AS ok`,
  "20260906231144_apprenti_titulaire_relation": `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'chauffeurs' AND column_name = 'titulaire_id') AS ok`,
  "20261112120000_stock_pieces": `SELECT to_regclass('public.articles_stock') IS NOT NULL AS ok`,
  "20261202100000_coherence_flotte": `SELECT to_regclass('public.releves_compteur') IS NOT NULL AS ok`,
  "20261203090000_comptes_premiere_connexion": `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'doit_changer_mot_de_passe') AS ok`,
  "20261203120000_protection_comptes": `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'bloque_jusqua') AS ok`,
};

const prisma = new PrismaClient({ datasources: { db: { url } } });

function prismaCli(args) {
  console.log(`[migrations] prisma ${args}`);
  execSync(`npx prisma ${args}`, { stdio: "inherit", env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL || url, DIRECT_URL: url } });
}

async function present(nom) {
  const sql = REPERES[nom];
  if (!sql) return false; // migration future sans repère : jamais présumée appliquée
  const [ligne] = await prisma.$queryRawUnsafe(sql);
  return Boolean(ligne?.ok);
}

async function main() {
  const migrations = readdirSync("prisma/migrations", { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  const [{ ok: historique }] = await prisma.$queryRawUnsafe(
    `SELECT to_regclass('public._prisma_migrations') IS NOT NULL AS ok`
  );
  const [{ ok: baseNonVide }] = await prisma.$queryRawUnsafe(
    `SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name <> '_prisma_migrations') AS ok`
  );

  if (!historique && baseNonVide) {
    console.log("[migrations] Base créée sans historique (db push) : mise en place de l'historique.");
    for (const nom of migrations) {
      if (!(await present(nom))) break; // la suite sera appliquée par migrate deploy
      prismaCli(`migrate resolve --applied ${nom}`);
    }
  } else if (historique) {
    const echecs = await prisma.$queryRawUnsafe(
      `SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL`
    );
    for (const { migration_name: nom } of echecs) {
      if (await present(nom)) prismaCli(`migrate resolve --applied ${nom}`);
      else prismaCli(`migrate resolve --rolled-back ${nom}`);
    }
  }

  await prisma.$disconnect();
  prismaCli("migrate deploy");

  // Contrôle : la base correspond-elle au schéma ? (lecture seule)
  try {
    const diff = execSync(`npx prisma migrate diff --from-url "${url}" --to-schema-datamodel prisma/schema.prisma --script`, {
      encoding: "utf8",
      env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL || url, DIRECT_URL: url },
    }).trim();
    if (diff && !/^-- This is an empty migration\.?$/m.test(diff)) {
      console.warn("[migrations] ATTENTION : écart entre la base et le schéma :\n" + diff);
    } else {
      console.log("[migrations] Base conforme au schéma.");
    }
  } catch (e) {
    console.warn("[migrations] Contrôle d'écart impossible :", e.message);
  }
}

main().catch(async (e) => {
  const message = String(e?.message ?? e);
  if (/tenant\/user .* not found|ENOTFOUND|getaddrinfo|Can't reach database server|P1001/i.test(message)) {
    console.error(
      "[migrations] Base de données injoignable. Vérifiez sur supabase.com que le projet existe et n'est pas en pause " +
        "(un projet gratuit est mis en pause après une période d'inactivité : bouton « Restore »), " +
        "puis que DATABASE_URL et DIRECT_URL dans Vercel pointent vers ce projet."
    );
  }
  console.error("[migrations] Échec :", e);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
