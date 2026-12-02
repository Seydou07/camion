import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import { formatMontant } from "@/lib/format";
import { crediterCarteCarburant } from "@/lib/budget-server";
import {
  ApiError,
  STATUTS_CARTE,
  handleApiError,
  optEnum,
  optNumber,
  parseId,
  readJsonObject,
  requireWrite,
} from "@/lib/api";

export const dynamic = "force-dynamic";

/**
 * PATCH /api/cartes-carburant/[id]
 *  - { montant }  : rechargement (crédit du solde, journalisé) ;
 *  - { statut }   : activation / blocage de la carte.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const { id: idParam } = await params;
    const id = parseId(idParam, "ID de carte");
    const body = await readJsonObject(request);
    const montant = optNumber(body.montant, "Montant du rechargement", { min: 0, max: 1e10 });
    const statut = optEnum(body.statut, STATUTS_CARTE, "Statut");

    if (montant === null && !statut) {
      throw new ApiError("Indiquez un montant de rechargement ou un statut");
    }
    if (montant !== null && montant <= 0) {
      throw new ApiError("Le montant du rechargement doit être supérieur à 0");
    }

    const carte = await prisma.$transaction(async (tx) => {
      const existante = await tx.carteCarburant.findUnique({ where: { id } });
      if (!existante) throw new ApiError("Carte carburant introuvable", 404);
      if (montant !== null) {
        if (existante.statut !== "actif") throw new ApiError("Carte inactive ou bloquée : rechargement impossible");
        await crediterCarteCarburant(id, montant, tx);
      }
      if (statut && statut !== existante.statut) {
        await tx.carteCarburant.update({ where: { id }, data: { statut } });
      }
      return tx.carteCarburant.findUniqueOrThrow({ where: { id } });
    });

    if (montant !== null) {
      await logHistory(
        "update",
        "carte-carburant",
        id,
        `Rechargement de ${formatMontant(montant)} : carte ${carte.numeroCarte}, nouveau solde ${formatMontant(carte.solde)}`,
        auth.userId
      );
    }
    if (statut) {
      await logHistory("update", "carte-carburant", id, `Carte ${carte.numeroCarte} : statut ${statut}`, auth.userId);
    }

    return NextResponse.json(carte);
  } catch (error) {
    return handleApiError(error, "PATCH /api/cartes-carburant/[id]", "Erreur lors de la mise à jour de la carte carburant");
  }
}
