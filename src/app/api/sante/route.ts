/**
 * GET /api/sante — diagnostic de performance (administrateur uniquement).
 *
 * Indique où tourne le serveur (région Vercel), où se trouve la base
 * (région déduite de l'hôte Supabase) et le temps d'un aller-retour SQL.
 * Ne renvoie aucun secret : ni identifiant, ni mot de passe, ni URL complète.
 *
 * Réponse : { serveur: { region }, base: { hote, region }, latenceMs: { premiere, mediane } , conseil }
 */
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, requireAdmin } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Région Supabase → région Vercel la plus proche. */
const REGION_VERCEL_CONSEILLEE: Record<string, string> = {
  "eu-west-3": "cdg1",
  "eu-west-2": "lhr1",
  "eu-west-1": "dub1",
  "eu-central-1": "fra1",
  "eu-central-2": "fra1",
  "eu-north-1": "arn1",
  "us-east-1": "iad1",
  "us-east-2": "cle1",
  "us-west-1": "sfo1",
  "us-west-2": "pdx1",
  "ca-central-1": "yul1",
  "sa-east-1": "gru1",
  "ap-south-1": "bom1",
  "ap-southeast-1": "sin1",
  "ap-southeast-2": "syd1",
  "ap-northeast-1": "hnd1",
  "ap-northeast-2": "icn1",
  "af-south-1": "cpt1",
};

function regionBase(): { hote: string | null; region: string | null } {
  try {
    const url = new URL(process.env.DATABASE_URL ?? "");
    const hote = url.hostname;
    const match = /aws-\d+-([a-z]+-[a-z]+-\d)/.exec(hote);
    return { hote: hote.replace(/^[^.]+\.(?=pooler)/, "*."), region: match ? match[1] : null };
  } catch {
    return { hote: null, region: null };
  }
}

export async function GET() {
  try {
    const auth = await requireAdmin();
    if (auth instanceof NextResponse) return auth;

    const mesures: number[] = [];
    for (let i = 0; i < 5; i++) {
      const t = performance.now();
      await prisma.$queryRaw`SELECT 1`;
      mesures.push(Math.round(performance.now() - t));
    }
    const triees = [...mesures.slice(1)].sort((a, b) => a - b);
    const mediane = triees[Math.floor(triees.length / 2)];

    const serveur = process.env.VERCEL_REGION ?? "local";
    const base = regionBase();
    const conseillee = base.region ? REGION_VERCEL_CONSEILLEE[base.region] : undefined;

    let conseil = "Région de la base non identifiée.";
    if (conseillee && serveur !== conseillee) {
      conseil = `Le serveur (${serveur}) est loin de la base (${base.region}). Réglez la région des fonctions Vercel sur « ${conseillee} » : chaque requête SQL sera nettement plus rapide.`;
    } else if (conseillee) {
      conseil = "Serveur et base sont dans la même zone : configuration optimale.";
    }

    return NextResponse.json({
      serveur: { region: serveur },
      base,
      regionConseillee: conseillee ?? null,
      latenceMs: { premiere: mesures[0], mediane },
      conseil,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/sante", "Diagnostic impossible");
  }
}
