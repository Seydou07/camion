import { NextRequest, NextResponse } from "next/server";
import { libererSignalementsReparation } from "@/lib/signalements";
import { supprimerRelevesSource } from "@/lib/compteur";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import { formatMontant } from "@/lib/format";
import { calculCoutTotalReparation } from "@/lib/budget";
import {
  appliquerVidangeSiNecessaire,
  avancerKilometrage,
  crediterCarteCarburant,
  debiterCarteCarburant,
  finaliserMaintenancePlanifiee,
  recalculerBudgetCamion,
  validateBudgetCamion,
} from "@/lib/budget-server";
import {
  ApiError,
  STATUTS_REPARATION,
  handleApiError,
  optDate,
  optEnum,
  optId,
  optInt,
  optString,
  parseId,
  queryFilter,
  readJsonObject,
  reqString,
  requireAuth,
  requireWrite,
} from "@/lib/api";
import { impactsReparation, lireMainOeuvre, lireMaintenancePlanifieeId, lirePieces } from "@/lib/reparation-input";
import { synchroniserStockReparation } from "@/lib/stock";

export const dynamic = "force-dynamic";

// GET /api/reparations - Liste les réparations
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const camionId = optId(searchParams.get("camionId"), "Camion");
    const statut = queryFilter(searchParams.get("statut"));

    const where: Prisma.ReparationWhereInput = {};
    if (camionId) where.camionId = camionId;
    if (statut) where.statut = statut;

    const reparations = await prisma.reparation.findMany({
      where,
      include: {
        camion: {
          select: {
            id: true,
            immatriculation: true,
            marque: true,
            modele: true,
          },
        },
        piecesChangees: true,
      },
      orderBy: { date: "desc" },
    });

    return NextResponse.json(reparations);
  } catch (error) {
    return handleApiError(error, "GET /api/reparations", "Erreur lors de la récupération des réparations");
  }
}

// POST /api/reparations - Ajouter une réparation avec pièces changées
export async function POST(request: NextRequest) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const body = await readJsonObject(request);

    if (!body.camionId || !body.type || !body.garage || !body.description) {
      return NextResponse.json(
        { error: "Champs obligatoires manquants : camionId, type, garage, description" },
        { status: 400 }
      );
    }

    const camionId = optId(body.camionId, "Camion")!;
    const type = reqString(body.type, "Type", 50);
    const garage = reqString(body.garage, "Garage", 200);
    const description = reqString(body.description, "Description", 5000);
    const km = optInt(body.kilometrage, "Kilométrage", { min: 0 }) ?? 0;
    const { mainOeuvreCout, mainOeuvreSource } = lireMainOeuvre(body);
    const statut = optEnum(body.statut, STATUTS_REPARATION, "Statut", "terminee");
    const pieces = lirePieces(body.piecesChangees);
    const date = optDate(body.date, "Date") ?? new Date();
    const dateFin = optDate(body.dateFin, "Date de fin");
    if (dateFin && dateFin < date) {
      throw new ApiError("La date de fin doit être postérieure à la date de début");
    }

    // Le coût total est TOUJOURS recalculé : pièces + main d'œuvre (le champ "cout"
    // éventuellement envoyé par le client est ignoré pour éviter toute incohérence).
    const cout = calculCoutTotalReparation(mainOeuvreCout, pieces);
    const impacts = impactsReparation(statut, mainOeuvreCout, mainOeuvreSource, pieces);
    const carteCarburantId = optId(body.carteCarburantId, "Carte carburant");
    const maintenancePlanifieeId = lireMaintenancePlanifieeId(body);

    if (impacts.carte > 0 && !carteCarburantId) {
      return NextResponse.json(
        {
          error:
            "Une carte carburant est requise lorsque la main d'œuvre ou des pièces sont payées par carte.",
        },
        { status: 400 }
      );
    }

    // Tout ou rien : débit carte, création, kilométrage, maintenance, budget.
    // (Auparavant la carte était débitée même si la création échouait ensuite.)
    const reparation = await prisma.$transaction(async (tx) => {
      const camion = await tx.camion.findUnique({ where: { id: camionId }, select: { id: true } });
      if (!camion) throw new ApiError("Camion introuvable", 404);

      if (impacts.budget > 0) {
        const budgetCheck = await validateBudgetCamion(camionId, impacts.budget, tx);
        if (!budgetCheck.ok) throw new ApiError(budgetCheck.error);
      }
      if (impacts.carte > 0 && carteCarburantId) {
        await debiterCarteCarburant(carteCarburantId, impacts.carte, tx);
      }

      const created = await tx.reparation.create({
        data: {
          camionId,
          date,
          type,
          garage,
          description,
          cout,
          kilometrage: km,
          dateFin,
          reference: optString(body.reference, 100),
          statut,
          mainOeuvreCout,
          mainOeuvreSource,
          carteCarburantId: impacts.carte > 0 ? carteCarburantId : null,
          piecesChangees: { create: pieces },
        },
        include: { piecesChangees: true },
      });

      await synchroniserStockReparation(tx, {
        reparationId: created.id,
        camionId,
        pieces,
        annulee: statut === "annulee" || statut === "annule",
        reference: created.reference,
        utilisateurId: auth.userId,
      });

      await avancerKilometrage(camionId, km, tx, {
        source: "reparation",
        sourceId: created.id,
        date,
        utilisateurId: auth.userId,
      });

      if (statut === "terminee") {
        await appliquerVidangeSiNecessaire(camionId, type, statut, km, tx);
        await finaliserMaintenancePlanifiee(camionId, type, created.id, km, tx, {
          maintenancePlanifieeId,
          date: dateFin ?? date,
        });
      }
      await recalculerBudgetCamion(camionId, tx);
      return created;
    });

    await logHistory(
      "create",
      "reparation",
      reparation.id,
      `Réparation ${reparation.type} (${reparation.garage}) d'un montant de ${formatMontant(cout)}`,
      auth.userId
    );

    return NextResponse.json(reparation, { status: 201 });
  } catch (error) {
    return handleApiError(error, "POST /api/reparations", "Erreur lors de l'ajout de la réparation");
  }
}

// DELETE /api/reparations?id= - Supprimer une réparation
export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const idRaw = searchParams.get("id");
    if (!idRaw) {
      return NextResponse.json({ error: "id requis" }, { status: 400 });
    }
    const id = parseId(idRaw);

    const reparation = await prisma.$transaction(async (tx) => {
      const existante = await tx.reparation.findUnique({
        where: { id },
        include: { piecesChangees: true },
      });
      if (!existante) throw new ApiError("Réparation introuvable", 404);

      // Rembourse la carte carburant éventuellement débitée, puis recalcule le budget.
      const { carte } = impactsReparation(
        existante.statut,
        existante.mainOeuvreCout,
        existante.mainOeuvreSource,
        existante.piecesChangees
      );
      if (carte > 0 && existante.carteCarburantId) {
        await crediterCarteCarburant(existante.carteCarburantId, carte, tx);
      }

      // Remet en stock les pièces prélevées avant de supprimer la réparation.
      await synchroniserStockReparation(tx, {
        reparationId: id,
        camionId: existante.camionId,
        pieces: [],
        annulee: true,
        reference: existante.reference,
        utilisateurId: auth.userId,
      });

      // Le défaut n'est pas corrigé : ses signalements redeviennent « ouvert ».
      await libererSignalementsReparation(tx, id);
      await tx.reparation.delete({ where: { id } });
      await supprimerRelevesSource(tx, "reparation", id);
      await recalculerBudgetCamion(existante.camionId, tx);
      return existante;
    });

    await logHistory(
      "delete",
      "reparation",
      id,
      `Suppression de la réparation (${reparation.type} - ${reparation.garage})`,
      auth.userId
    );
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/reparations", "Erreur lors de la suppression de la réparation");
  }
}
