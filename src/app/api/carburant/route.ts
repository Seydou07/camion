import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { signerUrlsStockage } from "@/lib/storage";
import { logHistory } from "@/lib/history";
import { formatMontant } from "@/lib/format";
import {
  ajouterAuteursMouvements,
  avancerKilometrage,
  recalculerBudgetCamion,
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
  queryFilter,
  readJsonObject,
  requireAuth,
  requireWrite,
  safeFileUrl,
} from "@/lib/api";

export const dynamic = "force-dynamic";

// GET /api/carburant - Liste les dossiers carburant
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const camionId = optId(searchParams.get("camionId"), "Camion");
    const statut = queryFilter(searchParams.get("statut"));
    const search = queryFilter(searchParams.get("search"));

    // ?from=&to= : dossiers créés dans l'intervalle (bornes incluses, dates ISO)
    const from = optDate(searchParams.get("from"), "Date de début (from)");
    const to = optDate(searchParams.get("to"), "Date de fin (to)");

    const where: Prisma.CarburantWhereInput = {};
    if (camionId) where.camionId = camionId;
    if (statut) where.statut = statut;
    if (from || to) {
      where.createdAt = {
        ...(from ? { gte: from } : {}),
        ...(to ? { lte: new Date(to.getTime() + (searchParams.get("to")!.length <= 10 ? 86_399_999 : 0)) } : {}),
      };
    }

    if (search) {
      where.OR = [
        { voyage: { numeroVoyage: { contains: search, mode: "insensitive" } } },
        { voyage: { destination: { contains: search, mode: "insensitive" } } },
        { camion: { immatriculation: { contains: search, mode: "insensitive" } } },
        { chauffeur: { nom: { contains: search, mode: "insensitive" } } },
        { chauffeur: { prenom: { contains: search, mode: "insensitive" } } },
      ];
    }

    const carburants = await prisma.carburant.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        voyage: true,
        camion: {
          select: {
            id: true,
            immatriculation: true,
            marque: true,
            modele: true,
            budgetConsomme: true,
            dotationAnnuelle: true,
          },
        },
        chauffeur: {
          select: {
            id: true,
            nom: true,
            prenom: true,
          },
        },
        mouvements: {
          orderBy: { dateOperation: "desc" },
          include: {
            recus: true,
          },
        },
      },
    });

    return NextResponse.json(await signerUrlsStockage(await ajouterAuteursMouvements(carburants)));
  } catch (error) {
    return handleApiError(error, "GET /api/carburant", "Erreur lors de la récupération des dossiers carburant");
  }
}

// POST /api/carburant - Crée un dossier carburant hors voyage avec un premier ticket
export async function POST(request: NextRequest) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const body = await readJsonObject(request);

    const camionId = optId(body.camionId, "Camion");
    const chauffeurId = optId(body.chauffeurId, "Chauffeur");
    const kilometrage = optInt(body.kilometrage, "Kilométrage", { min: 1 });
    const litres = optNumber(body.litres, "Litres", { min: 0, max: 100000 });
    const prixLitre = optNumber(body.prixLitre, "Prix du litre", { min: 0, max: 100000 });
    const montant =
      optNumber(body.montant, "Montant", { min: 0 }) ??
      (litres !== null && prixLitre !== null ? Math.round(litres * prixLitre) : null);
    const dateOperation = optDate(body.date, "Date") ?? new Date();

    if (!camionId || !kilometrage || montant === null || montant <= 0) {
      return NextResponse.json(
        { error: "camionId, kilometrage et montant valide sont requis" },
        { status: 400 }
      );
    }

    const recuUrl = body.recuUrl ? safeFileUrl(body.recuUrl, "Reçu") : null;
    const commentaire = optString(body.commentaire, 2000);

    const dossier = await prisma.$transaction(async (tx) => {
      const camion = await tx.camion.findUnique({
        where: { id: camionId },
        select: { id: true },
      });
      if (!camion) throw new ApiError("Camion introuvable", 404);
      if (chauffeurId) {
        const ch = await tx.chauffeur.findUnique({ where: { id: chauffeurId }, select: { id: true } });
        if (!ch) throw new ApiError("Chauffeur introuvable", 404);
      }

      const budgetCheck = await validateBudgetCamion(camionId, montant, tx);
      if (!budgetCheck.ok) throw new ApiError(budgetCheck.error);

      const createdDossier = await tx.carburant.create({
        data: {
          camionId,
          chauffeurId,
          montantPrevision: 0,
          totalComplements: 0,
          totalDepenses: montant,
          totalRecuValide: recuUrl ? montant : 0,
          statut: "CLOTURE",
        },
      });

      await tx.mouvementCarburant.create({
        data: {
          carburantId: createdDossier.id,
          dateOperation,
          typeOperation: "DEPENSE",
          montant,
          stationService: optString(body.stationService, 150),
          numeroTicket: optString(body.numeroTicket, 100),
          kilometrage,
          litres,
          prixLitre,
          commentaire,
          utilisateurId: auth.userId,
          recus: recuUrl
            ? {
                create: {
                  cheminImage: recuUrl,
                  nomFichier: optString(body.recuName, 200),
                  mimeType: optString(body.recuMimeType, 100),
                  tailleOctets: optInt(body.recuSize, "Taille du reçu", { min: 0 }),
                  montantRecu: montant,
                  commentaire: commentaire || "Ticket ajouté depuis la fiche camion",
                },
              }
            : undefined,
        },
      });

      await avancerKilometrage(camionId, kilometrage, tx);
      await recalculerBudgetCamion(camionId, tx);

      return createdDossier;
    });

    await logHistory("create", "carburant", dossier.id, `Ticket carburant de ${formatMontant(montant)} ajouté (${litres ?? 0} L)`, auth.userId);

    const dossierComplet = await prisma.carburant.findUnique({
      where: { id: dossier.id },
      include: {
        voyage: true,
        camion: true,
        chauffeur: true,
        mouvements: {
          orderBy: { dateOperation: "desc" },
          include: { recus: true },
        },
      },
    });

    return NextResponse.json(await signerUrlsStockage(dossierComplet), { status: 201 });
  } catch (error) {
    return handleApiError(error, "POST /api/carburant", "Erreur lors de la création du ticket carburant");
  }
}
