import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import { formatMontant } from "@/lib/format";
import { recalculerBudgetCamion, recalculerTotauxCarburant } from "@/lib/budget-server";
import { ApiError, handleApiError, parseId, requireWrite } from "@/lib/api";
import { parseStorageRef, supprimerFichier } from "@/lib/storage";

// DELETE /api/carburant/[id]/mouvements/[mouvementId]
// Supprime un mouvement (et ses reçus), puis recalcule les totaux du dossier et le budget du camion.
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; mouvementId: string }> }
) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const { id: idParam, mouvementId: mouvementIdParam } = await params;
    const carburantId = parseId(idParam, "ID de dossier");
    const mouvementId = parseId(mouvementIdParam, "ID de mouvement");

    const supprime = await prisma.$transaction(async (tx) => {
      const mouvement = await tx.mouvementCarburant.findFirst({
        where: { id: mouvementId, carburantId },
        include: {
          recus: { select: { cheminImage: true } },
          carburant: { select: { camionId: true, statut: true, voyage: { select: { statut: true } } } },
        },
      });
      if (!mouvement) throw new ApiError("Mouvement introuvable dans ce dossier", 404);

      // La dépense réelle d'un voyage clôturé ne se supprime pas ici (réservé à l'admin).
      if (mouvement.carburant.voyage?.statut === "CLOTURE" && auth.role !== "admin") {
        throw new ApiError(
          "Ce mouvement appartient à un voyage clôturé : suppression réservée à l'administrateur.",
          403
        );
      }

      await tx.mouvementCarburant.delete({ where: { id: mouvementId } });
      await recalculerTotauxCarburant(carburantId, tx);
      await recalculerBudgetCamion(mouvement.carburant.camionId, tx);
      return mouvement;
    });

    // Fichiers des reçus supprimés après validation de la transaction
    for (const r of supprime.recus) {
      const ref = parseStorageRef(r.cheminImage);
      if (ref && ref.bucket === "receipts") {
        const encoreUtilise = await prisma.recuCarburant.count({ where: { cheminImage: r.cheminImage } });
        if (encoreUtilise === 0) await supprimerFichier(ref);
      }
    }

    await logHistory(
      "delete",
      "carburant",
      carburantId,
      `Suppression du mouvement #${mouvementId} (${supprime.typeOperation}, ${formatMontant(supprime.montant)})`,
      auth.userId
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(
      error,
      "DELETE /api/carburant/[id]/mouvements/[mouvementId]",
      "Erreur lors de la suppression du mouvement"
    );
  }
}
