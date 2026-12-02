import { NextRequest, NextResponse } from "next/server";
import { libererSignalementsReparation, resoudreSignalementsReparation } from "@/lib/signalements";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import { calculCoutTotalReparation } from "@/lib/budget";
import {
  appliquerVidangeSiNecessaire,
  avancerKilometrage,
  crediterCarteCarburant,
  debiterCarteCarburant,
  finaliserMaintenancePlanifiee,
  getBudgetConsommeCamion,
  recalculerBudgetCamion,
  validateBudgetCamion,
} from "@/lib/budget-server";
import {
  ApiError,
  SOURCES_PAIEMENT,
  STATUTS_REPARATION,
  handleApiError,
  optDate,
  optEnum,
  optId,
  optInt,
  optNumber,
  optString,
  parseId,
  readJsonObject,
  reqString,
  requireWrite,
} from "@/lib/api";
import { impactsReparation, lireMaintenancePlanifieeId, lirePieces } from "@/lib/reparation-input";
import { synchroniserStockReparation } from "@/lib/stock";

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const { id: idParam } = await params;
    const id = parseId(idParam);
    const body = await readJsonObject(request);

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.reparation.findUnique({
        where: { id },
        include: { piecesChangees: true },
      });
      if (!existing) throw new ApiError("Réparation introuvable", 404);

      const remplacerPieces = Array.isArray(body.piecesChangees);
      const pieces = remplacerPieces
        ? lirePieces(body.piecesChangees)
        : existing.piecesChangees.map((p) => ({
            nom: p.nom,
            quantite: p.quantite,
            prixUnitaire: p.prixUnitaire,
            sourcePaiement: p.sourcePaiement,
            articleId: p.articleId,
          }));

      const mainOeuvreCout =
        body.mainOeuvreCout !== undefined
          ? optNumber(body.mainOeuvreCout, "Coût main d'œuvre", { min: 0 }) ?? 0
          : existing.mainOeuvreCout;
      const mainOeuvreSource =
        body.mainOeuvreSource !== undefined
          ? optEnum(body.mainOeuvreSource, SOURCES_PAIEMENT, "Source de paiement main d'œuvre") ?? null
          : existing.mainOeuvreSource;
      const statut: string =
        body.statut !== undefined && body.statut !== null && body.statut !== ""
          ? optEnum(body.statut, STATUTS_REPARATION, "Statut", "terminee")
          : existing.statut;
      const type = body.type !== undefined ? reqString(body.type, "Type", 50) : existing.type;
      const km =
        body.kilometrage !== undefined
          ? optInt(body.kilometrage, "Kilométrage", { min: 0 }) ?? 0
          : existing.kilometrage;

      const ancien = impactsReparation(
        existing.statut,
        existing.mainOeuvreCout,
        existing.mainOeuvreSource,
        existing.piecesChangees
      );
      const nouveau = impactsReparation(statut, mainOeuvreCout, mainOeuvreSource, pieces);

      // Budget véhicule : seule l'augmentation est contrôlée.
      const deltaBudget = nouveau.budget - ancien.budget;
      if (deltaBudget > 0) {
        const budgetCheck = await validateBudgetCamion(existing.camionId, deltaBudget, tx);
        if (!budgetCheck.ok) throw new ApiError(budgetCheck.error);
      }

      // Carte carburant : on rembourse l'ancien débit puis on débite le nouveau
      // (gère hausse, baisse — auparavant jamais remboursée — et changement de carte).
      const ancienneCarte = existing.carteCarburantId;
      const nouvelleCarte =
        body.carteCarburantId !== undefined
          ? optId(body.carteCarburantId, "Carte carburant")
          : ancienneCarte;
      if (nouveau.carte > 0 && !nouvelleCarte) {
        throw new ApiError("Carte carburant requise pour ce mode de paiement.");
      }
      if (ancienneCarte && ancien.carte > 0) {
        await crediterCarteCarburant(ancienneCarte, ancien.carte, tx);
      }
      if (nouvelleCarte && nouveau.carte > 0) {
        await debiterCarteCarburant(nouvelleCarte, nouveau.carte, tx);
      }

      const cout = calculCoutTotalReparation(mainOeuvreCout, pieces);

      const data: Prisma.ReparationUncheckedUpdateInput = {
        type,
        garage: body.garage !== undefined ? reqString(body.garage, "Garage", 200) : existing.garage,
        description:
          body.description !== undefined
            ? reqString(body.description, "Description", 5000)
            : existing.description,
        cout,
        kilometrage: km,
        statut,
        mainOeuvreCout,
        mainOeuvreSource,
        carteCarburantId: nouveau.carte > 0 ? nouvelleCarte : null,
        reference: body.reference !== undefined ? optString(body.reference, 100) : existing.reference,
      };
      const date = optDate(body.date, "Date");
      if (date) data.date = date;
      if (body.dateFin !== undefined) data.dateFin = optDate(body.dateFin, "Date de fin");

      if (remplacerPieces) {
        await tx.pieceChangee.deleteMany({ where: { reparationId: id } });
        data.piecesChangees = { create: pieces } as Prisma.ReparationUncheckedUpdateInput["piecesChangees"];
      }

      const result = await tx.reparation.update({
        where: { id },
        data,
        include: { piecesChangees: true },
      });

      await synchroniserStockReparation(tx, {
        reparationId: id,
        camionId: result.camionId,
        pieces,
        annulee: statut === "annulee" || statut === "annule",
        reference: result.reference,
        utilisateurId: auth.userId,
      });

      await avancerKilometrage(result.camionId, km, tx, {
        source: "reparation",
        sourceId: id,
        date: result.date,
        utilisateurId: auth.userId,
      });

      if (statut === "terminee" && existing.statut !== "terminee") {
        await appliquerVidangeSiNecessaire(result.camionId, type, statut, km, tx);
        await finaliserMaintenancePlanifiee(result.camionId, type, result.id, km, tx, {
          maintenancePlanifieeId: lireMaintenancePlanifieeId(body),
          date: result.dateFin ?? result.date,
        });
      }

      // Chaîne signalement → réparation : terminée = défaut résolu ; annulée = défaut toujours ouvert.
      if (statut === "terminee") await resoudreSignalementsReparation(tx, id);
      else if (statut === "annulee" || statut === "annule") await libererSignalementsReparation(tx, id);

      await recalculerBudgetCamion(result.camionId, tx);
      return result;
    });

    const budgetConsomme = await getBudgetConsommeCamion(updated.camionId);

    await logHistory("update", "reparation", id, `Modification de la réparation ${updated.type} (${updated.garage})`, auth.userId);

    return NextResponse.json({ ...updated, budgetConsomme });
  } catch (error) {
    return handleApiError(error, "PUT /api/reparations/[id]", "Erreur lors de la modification de la réparation");
  }
}
