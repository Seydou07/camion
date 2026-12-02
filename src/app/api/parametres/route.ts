import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import {
  ApiError,
  handleApiError,
  optString,
  readJsonObject,
  requireAuth,
  requireWrite,
} from "@/lib/api";

export const dynamic = "force-dynamic";

/** Paramètres connus : valeurs numériques positives obligatoires. */
const PARAMETRES_NUMERIQUES: Record<string, { min: number; max: number }> = {
  alerts_vidange_km: { min: 1, max: 1_000_000 },
  alerts_assurance_jours: { min: 1, max: 365 },
  alerts_visite_jours: { min: 1, max: 365 },
  alerts_cnib_jours: { min: 1, max: 365 },
  alerts_vidange_seuil_pct: { min: 1, max: 100 },
  budget_annuel_global: { min: 0, max: 1e13 },
  prix_litre_diesel: { min: 0, max: 100_000 },
  prix_litre_super91: { min: 0, max: 100_000 },
  // Contrôles carburant (src/lib/controles-carburant.ts, valeurs par défaut entre parenthèses)
  carburant_tolerance_reservoir_pct: { min: 0, max: 50 }, // (5)
  carburant_double_plein_heures: { min: 0, max: 48 }, // (2)
  carburant_conso_hausse_pct: { min: 1, max: 200 }, // (15)
  carburant_conso_baisse_pct: { min: 1, max: 90 }, // (30)
  carburant_prix_ecart_pct: { min: 0, max: 100 }, // (5)
  carburant_depassement_prevision_pct: { min: 0, max: 200 }, // (10)
  carburant_coherence_montant_pct: { min: 0, max: 50 }, // (2)
  carburant_conso_reference_defaut: { min: 0, max: 150 }, // (0 = aucune)
};

const CLE_VALIDE = /^[a-z0-9_]{1,64}$/;

function validerParametre(cle: unknown, valeur: unknown): { cle: string; valeur: string } {
  if (typeof cle !== "string" || !CLE_VALIDE.test(cle)) {
    throw new ApiError("Clé de paramètre invalide (lettres minuscules, chiffres et _ uniquement)");
  }
  if (typeof valeur !== "string" && typeof valeur !== "number" && typeof valeur !== "boolean") {
    throw new ApiError(`Valeur invalide pour « ${cle} »`);
  }
  const texte = String(valeur).trim();
  const borne = PARAMETRES_NUMERIQUES[cle];
  if (borne) {
    const n = Number(texte.replace(",", "."));
    if (texte === "" || !Number.isFinite(n) || n < borne.min || n > borne.max) {
      throw new ApiError(`Valeur invalide pour « ${cle} » (nombre entre ${borne.min} et ${borne.max})`);
    }
    return { cle, valeur: String(n) };
  }
  if (texte.length > 500) throw new ApiError(`Valeur trop longue pour « ${cle} »`);
  return { cle, valeur: texte };
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const cle = searchParams.get("cle");

    if (cle) {
      if (!CLE_VALIDE.test(cle)) {
        return NextResponse.json({ error: "Clé de paramètre invalide" }, { status: 400 });
      }
      const parametre = await prisma.parametreGlobal.findUnique({
        where: { cle },
      });
      return NextResponse.json(parametre || { cle, valeur: null });
    }

    const parametres = await prisma.parametreGlobal.findMany();
    const map: Record<string, string> = {};
    for (const p of parametres) map[p.cle] = p.valeur;
    return NextResponse.json(map);
  } catch (error) {
    return handleApiError(error, "GET /api/parametres", "Erreur lors de la récupération des paramètres");
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const body = await readJsonObject(request);

    if (!body.cle || body.valeur === undefined) {
      return NextResponse.json(
        { error: "Champs obligatoires manquants : cle, valeur" },
        { status: 400 }
      );
    }

    const { cle, valeur } = validerParametre(body.cle, body.valeur);
    const description = optString(body.description, 500);

    const parametre = await prisma.parametreGlobal.upsert({
      where: { cle },
      update: { valeur, description },
      create: { cle, valeur, description },
    });

    await logHistory("update", "parametre", undefined, `Paramètre « ${cle} » défini à « ${valeur} »`, auth.userId);

    return NextResponse.json(parametre, { status: 200 });
  } catch (error) {
    return handleApiError(error, "POST /api/parametres", "Erreur lors de la sauvegarde du paramètre");
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const body = await readJsonObject(request);

    const entrees = Object.entries(body).filter(([, v]) => v !== undefined && v !== null);
    if (entrees.length > 50) throw new ApiError("Trop de paramètres dans une seule requête");
    // Validation complète AVANT toute écriture, puis écriture atomique.
    const valides = entrees.map(([cle, valeur]) => validerParametre(cle, valeur));

    const results = await prisma.$transaction(
      valides.map(({ cle, valeur }) =>
        prisma.parametreGlobal.upsert({
          where: { cle },
          update: { valeur },
          create: { cle, valeur, description: null },
          select: { cle: true, valeur: true },
        })
      )
    );

    await logHistory("update", "parametre", undefined, `Mise à jour des paramètres : ${results.map((r) => r.cle).join(", ")}`, auth.userId);

    return NextResponse.json({ success: true, updated: results });
  } catch (error) {
    return handleApiError(error, "PUT /api/parametres", "Erreur lors de la mise à jour des paramètres");
  }
}
