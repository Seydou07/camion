import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { signerUrlsStockage } from "@/lib/storage";
import { logHistory } from "@/lib/history";
import { formatMontant } from "@/lib/format";
import { recalculerTotauxCarburant } from "@/lib/budget-server";
import {
  ApiError,
  handleApiError,
  optInt,
  optString,
  parseId,
  readJsonObject,
  reqNumber,
  requireWrite,
  safeFileUrl,
} from "@/lib/api";

// POST /api/carburant/[id]/mouvements/[mouvementId]/recus - Ajouter un reçu à un mouvement
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; mouvementId: string }> }
) {
  try {
    // Correctif : cette route n'exigeait AUCUNE authentification.
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const { id: idParam, mouvementId: mouvementIdParam } = await params;
    const carburantId = parseId(idParam, "ID de dossier");
    const mouvementId = parseId(mouvementIdParam, "ID de mouvement");

    const body = await readJsonObject(request);
    if (!body.cheminImage || body.montantRecu === undefined) {
      return NextResponse.json(
        { error: "cheminImage et montantRecu sont requis" },
        { status: 400 }
      );
    }

    const cheminImage = safeFileUrl(body.cheminImage, "Reçu");
    const montantFloat = reqNumber(body.montantRecu, "Montant du reçu", { min: 0 });

    const recu = await prisma.$transaction(async (tx) => {
      // Vérifier que le mouvement existe et appartient au dossier
      const mouvement = await tx.mouvementCarburant.findFirst({
        where: { id: mouvementId, carburantId },
        select: { id: true },
      });
      if (!mouvement) throw new ApiError("Mouvement introuvable dans ce dossier", 404);

      const nouveauRecu = await tx.recuCarburant.create({
        data: {
          mouvementId,
          cheminImage,
          nomFichier: optString(body.nomFichier, 200),
          mimeType: optString(body.mimeType, 100),
          tailleOctets: optInt(body.tailleOctets, "Taille du reçu", { min: 0 }),
          montantRecu: montantFloat,
          commentaire: optString(body.commentaire, 500),
        },
      });

      await recalculerTotauxCarburant(carburantId, tx);
      return nouveauRecu;
    });

    await logHistory("create", "carburant", carburantId, `Reçu de ${formatMontant(montantFloat)} ajouté au mouvement #${mouvementId}`, auth.userId);

    return NextResponse.json(await signerUrlsStockage(recu), { status: 201 });
  } catch (error) {
    return handleApiError(
      error,
      "POST /api/carburant/[id]/mouvements/[mouvementId]/recus",
      "Erreur lors de l'ajout du reçu"
    );
  }
}
