#!/usr/bin/env node
/**
 * Compte de livraison : crée (ou réinitialise) le compte administrateur d'un
 * client avec un MOT DE PASSE PROVISOIRE ALÉATOIRE, affiché une seule fois.
 *
 * Le client doit le remplacer à sa première connexion (l'application l'y oblige).
 * Rien n'est écrit dans le code, dans un fichier ni dans le journal : chaque
 * client reçoit un mot de passe différent, inconnu de quiconque lit le dépôt.
 *
 * Usage (DATABASE_URL du client dans .env, ou dans l'environnement) :
 *   npm run compte:livraison -- --email directeur@client.bf --nom "Nom du client"
 *   npm run compte:livraison -- --email directeur@client.bf --reinitialiser
 */
import { randomInt } from "node:crypto";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const ALPHABET_LETTRES = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz"; // sans I, O, l, o (confusions)
const ALPHABET_CHIFFRES = "23456789"; // sans 0 ni 1

/**
 * Valeur d'une option. Les mots suivants sont regroupés jusqu'à la prochaine
 * option : PowerShell transmet parfois « Nom du client » en trois morceaux.
 */
function argument(nom) {
  const i = process.argv.indexOf(`--${nom}`);
  if (i === -1) return undefined;
  const mots = [];
  for (let j = i + 1; j < process.argv.length && !process.argv[j].startsWith("--"); j++) mots.push(process.argv[j]);
  return mots.length ? mots.join(" ") : true;
}

/** Lit .env s'il existe, sinon demande l'adresse de la base dans le terminal (jamais enregistrée). */
async function obtenirUrlBase() {
  if (!process.env.DATABASE_URL && existsSync(".env")) {
    try {
      process.loadEnvFile(".env");
    } catch {
      // fichier illisible : on demande l'adresse
    }
  }
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;

  console.log("\nAdresse de la base du client introuvable (.env absent).");
  console.log("Copiez-la depuis Vercel : projet › Settings › Environment Variables › DATABASE_URL (bouton « Reveal »).");
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const url = (await rl.question("Collez DATABASE_URL puis Entrée : ")).trim().replace(/^["']|["']$/g, "");
  rl.close();
  // Efface la ligne saisie de l'écran (elle contient le mot de passe de la base).
  process.stdout.write("\x1b[1A\x1b[2K");
  if (!/^postgres(ql)?:\/\//.test(url)) {
    console.error("Adresse invalide : elle doit commencer par postgresql://");
    process.exit(1);
  }
  process.env.DATABASE_URL = url;
  process.env.DIRECT_URL ??= url;
  return url;
}

/** 3 groupes de 4 caractères (ex. Hx7k-Rm4p-Qa9w) : ~68 bits d'entropie, facile à dicter. */
function genererMotDePasse() {
  const tous = ALPHABET_LETTRES + ALPHABET_CHIFFRES;
  for (;;) {
    const car = Array.from({ length: 12 }, () => tous[randomInt(tous.length)]);
    const mdp = `${car.slice(0, 4).join("")}-${car.slice(4, 8).join("")}-${car.slice(8).join("")}`;
    if (/\d/.test(mdp) && /[A-Z]/.test(mdp) && /[a-z]/.test(mdp)) return mdp;
  }
}

async function main() {
  const email = String(argument("email") ?? "").trim().toLowerCase();
  const nom = typeof argument("nom") === "string" ? argument("nom").trim() : "";
  const reinitialiser = argument("reinitialiser") === true;

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error('Indiquez l\'e-mail du client : npm run compte:livraison -- --email directeur@client.bf --nom "Nom"');
    process.exit(1);
  }
  const url = await obtenirUrlBase();
  const prisma = new PrismaClient({ datasources: { db: { url } } });
  try {
    const existant = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
    if (existant && !reinitialiser) {
      console.error(`Le compte ${email} existe déjà. Ajoutez --reinitialiser pour lui attribuer un nouveau mot de passe provisoire.`);
      process.exit(1);
    }
    if (!existant && !nom) {
      console.error('Nouveau compte : indiquez aussi le nom avec --nom "Nom du client".');
      process.exit(1);
    }

    const motDePasse = genererMotDePasse();
    const hash = await bcrypt.hash(motDePasse, 12);
    const donnees = {
      password: hash,
      doitChangerMotDePasse: true,
      motDePasseModifieLe: new Date(), // invalide toute session ouverte avec l'ancien mot de passe
      tentativesEchouees: 0,
      bloqueJusqua: null,
    };

    const compte = existant
      ? await prisma.user.update({ where: { id: existant.id }, data: donnees })
      : await prisma.user.create({ data: { ...donnees, email, name: nom, role: "admin" } });

    await prisma.historyLog.create({
      data: {
        action: existant ? "update" : "create",
        entity: "user",
        entityId: compte.id,
        details: existant
          ? `Mot de passe provisoire réattribué à ${compte.email} (outil de livraison)`
          : `Compte administrateur de livraison créé pour ${compte.name} (${compte.email})`,
      },
    });

    const ligne = "─".repeat(60);
    console.log(`\n${ligne}`);
    console.log(existant ? "  MOT DE PASSE PROVISOIRE RÉATTRIBUÉ" : "  COMPTE ADMINISTRATEUR CRÉÉ");
    console.log(ligne);
    console.log(`  Identifiant (e-mail) : ${compte.email}`);
    console.log(`  Mot de passe provisoire : ${motDePasse}`);
    console.log(`  Rôle : ${compte.role}`);
    console.log(ligne);
    console.log("  À la première connexion, le client devra choisir son propre");
    console.log("  mot de passe : celui-ci cessera alors de fonctionner.");
    console.log("  Transmettez-le par un canal séparé de l'adresse du site");
    console.log("  (ex. adresse par e-mail, mot de passe par SMS ou en main propre).");
    console.log("  Il n'est enregistré nulle part : notez-le maintenant.");
    console.log(`${ligne}\n`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error("Échec :", e.message);
  process.exit(1);
});
