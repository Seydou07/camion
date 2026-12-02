import { NextRequest, NextResponse } from "next/server";
import { supprimerRelevesSource } from "@/lib/compteur";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import { formatMontant } from "@/lib/format";
import {
  avancerKilometrage,
  crediterCarteCarburant,
  debiterCarteCarburant,
  recalculerBudgetCamion,
  recalculerTotauxCarburant,
  validateBudgetCamion,
} from "@/lib/budget-server";
import {
  ApiError,
  handleApiError,
  optDate,
  optId,
  optInt,
  optNumber,
  optString,
  parseId,
  readJsonObject,
  reqNumber,
  requireWrite,
} from "@/lib/api";
import {
  alertesMouvement,
  commentaireAvecJustification,
  lireSeuils,
  resoudreSaisiePlein,
} from "@/lib/controles-carburant";
import { TYPES_PLEIN } from "@/lib/consommation";
import { parseStorageRef, supprimerFichier } from "@/lib/storage";

const MONTANT_MAX = 100_000_000;

// PUT /api/carburant/[id]/mouvements/[mouvementId]
// Corrige un mouvement (le type ne change pas ; les reçus se gèrent à part).
// Carte carburant : l'ancien débit est recrédité puis le nouveau montant débité.
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; mouvementId: string }> }
) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const { id: idParam, mouvementId: mouvementIdParam } = await params;
    const carburantId = parseId(idParam, "ID de dossier");
    const mouvementId = parseId(mouvementIdParam, "ID de mouvement");
    const body = await readJsonObject(request);
    const seuils = await lireSeuils();

    const resultat = await prisma.$transaction(async (tx) => {
      const ancien = await tx.mouvementCarburant.findFirst({
        where: { id: mouvementId, carburantId },
        include: {
          carburant: {
            select: {
              camionId: true,
              chauffeurId: true,
              camion: { select: { immatriculation: true, chauffeurId: true } },
              voyage: { select: { statut: true, chauffeurId: true } },
            },
          },
        },
      });
      if (!ancien) throw new ApiError("Mouvement introuvable dans ce dossier", 404);
      if (ancien.carburant.voyage?.statut === "CLOTURE" && auth.role !== "admin") {
        throw new ApiError(
          "Ce mouvement appartient à un voyage clôturé : modification réservée à l'administrateur.",
          403
        );
      }

      const type = ancien.typeOperation;
      const estPlein = (TYPES_PLEIN as readonly string[]).includes(type);
      let montant: number;
      let litres: number | null;
      let prixLitre: number | null;
      if (estPlein) {
        const plein = resoudreSaisiePlein(body, seuils);
        if (plein.montant === null) throw new ApiError("Montant requis (ou litres et prix au litre)");
        if (type === "DEPENSE" && plein.litres === null) {
          throw new ApiError("Indiquez les litres ou le prix au litre : la consommation se calcule à partir des litres.");
        }
        montant = plein.montant;
        litres = plein.litres;
        prixLitre = plein.prixLitre;
      } else {
        montant =
          type === "AJUSTEMENT"
            ? reqNumber(body.montant, "Montant", { min: -MONTANT_MAX, max: MONTANT_MAX })
            : reqNumber(body.montant, "Montant", { min: 0, max: MONTANT_MAX });
        if (type === "AJUSTEMENT" && montant === 0) throw new ApiError("Un ajustement doit avoir un montant non nul");
        litres = optNumber(body.litres, "Litres", { min: 0, max: 100000 });
        prixLitre = optNumber(body.prixLitre, "Prix du litre", { min: 0, max: 100000 });
      }

      const kmSaisi = optInt(body.kilometrage, "Kilométrage", { min: 0 });
      const kilometrage = kmSaisi && kmSaisi > 0 ? kmSaisi : null;
      const dateOperation = optDate(body.dateOperation, "Date de l'opération") ?? ancien.dateOperation;
      const commentaire = commentaireAvecJustification(
        type,
        kilometrage,
        optString(body.justificationCompteur, 300),
        optString(body.commentaire, 2000)
      );
      const carteCarburantId = estPlein ? optId(body.carteCarburantId, "Carte carburant") : null;
      const chauffeurSaisi = estPlein ? optId(body.chauffeurId, "Chauffeur") : null;
      if (chauffeurSaisi) {
        const ch = await tx.chauffeur.findUnique({ where: { id: chauffeurSaisi }, select: { id: true } });
        if (!ch) throw new ApiError("Chauffeur introuvable", 404);
      }
      const d = ancien.carburant;
      const chauffeurId = estPlein
        ? chauffeurSaisi ?? d.voyage?.chauffeurId ?? d.chauffeurId ?? d.camion?.chauffeurId ?? null
        : null;

      // Budget : seule l'augmentation d'une opération réelle est contrôlée.
      const delta = montant - ancien.montant;
      if (type !== "PREVISION" && delta > 0) {
        const budgetCheck = await validateBudgetCamion(d.camionId, delta, tx);
        if (!budgetCheck.ok) throw new ApiError(budgetCheck.error);
      }

      // Carte : recrédit de l'ancien débit, puis débit du nouveau montant.
      if (ancien.carteCarburantId && ancien.montant > 0) {
        await crediterCarteCarburant(ancien.carteCarburantId, ancien.montant, tx);
      }
      if (carteCarburantId && montant > 0) {
        await debiterCarteCarburant(carteCarburantId, montant, tx);
      }

      const maj = await tx.mouvementCarburant.update({
        where: { id: mouvementId },
        data: {
          montant,
          litres,
          prixLitre,
          kilometrage,
          dateOperation,
          commentaire,
          pleinComplet: body.pleinComplet !== false && body.pleinComplet !== "false",
          stationService: optString(body.stationService, 150),
          numeroTicket: optString(body.numeroTicket, 100),
          carteCarburantId,
          chauffeurId,
        },
        include: { recus: true },
      });

      if (kilometrage) {
        await avancerKilometrage(d.camionId, kilometrage, tx, {
          source: "carburant",
          sourceId: mouvementId,
          date: dateOperation,
          utilisateurId: auth.userId,
        });
      } else {
        await supprimerRelevesSource(tx, "carburant", mouvementId);
      }
      await recalculerTotauxCarburant(carburantId, tx);
      await recalculerBudgetCamion(d.camionId, tx);

      return { maj, ancien, camionId: d.camionId, immatriculation: d.camion?.immatriculation ?? "", estPlein };
    });

    const { maj, ancien, camionId, immatriculation, estPlein } = resultat;
    await logHistory(
      "update",
      "carburant",
      carburantId,
      `Modification du mouvement #${mouvementId} (camion ${immatriculation}) : ${formatMontant(ancien.montant)} → ${formatMontant(maj.montant)}`,
      auth.userId
    );
    if (ancien.carteCarburantId && ancien.montant > 0) {
      await logHistory(
        "update",
        "carte-carburant",
        ancien.carteCarburantId,
        `Recrédit de ${formatMontant(ancien.montant)} : modification du plein #${mouvementId}`,
        auth.userId
      );
    }
    if (maj.carteCarburantId && maj.montant > 0) {
      await logHistory(
        "update",
        "carte-carburant",
        maj.carteCarburantId,
        `Débit de ${formatMontant(maj.montant)} : plein #${mouvementId} (camion ${immatriculation})`,
        auth.userId
      );
    }

    const alertes = estPlein ? await alertesMouvement(camionId, mouvementId) : [];
    return NextResponse.json({ ...maj, alertes });
  } catch (error) {
    return handleApiError(
      error,
      "PUT /api/carburant/[id]/mouvements/[mouvementId]",
      "Erreur lors de la modification du mouvement"
    );
  }
}

// DELETE /api/carburant/[id]/mouvements/[mouvementId]
// Supprime un mouvement (et ses reçus), recrédite la carte carburant éventuelle,
// puis recalcule les totaux du dossier et le budget du camion.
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
      // Plein payé par carte : le montant revient sur la carte.
      if (mouvement.carteCarburantId && mouvement.montant > 0) {
        await crediterCarteCarburant(mouvement.carteCarburantId, mouvement.montant, tx);
      }
      await supprimerRelevesSource(tx, "carburant", mouvementId);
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
    if (supprime.carteCarburantId && supprime.montant > 0) {
      await logHistory(
        "update",
        "carte-carburant",
        supprime.carteCarburantId,
        `Recrédit de ${formatMontant(supprime.montant)} : suppression du plein #${mouvementId}`,
        auth.userId
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(
      error,
      "DELETE /api/carburant/[id]/mouvements/[mouvementId]",
      "Erreur lors de la suppression du mouvement"
    );
  }
}
