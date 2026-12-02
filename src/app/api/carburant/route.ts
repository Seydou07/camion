import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { signerUrlsStockage } from "@/lib/storage";
import { logHistory } from "@/lib/history";
import { formatMontant } from "@/lib/format";
import {
  ajouterAuteursMouvements,
  avancerKilometrage,
  debiterCarteCarburant,
  recalculerBudgetCamion,
  validateBudgetCamion,
} from "@/lib/budget-server";
import {
  alertesMouvement,
  commentaireAvecJustification,
  lireSeuils,
  resoudreSaisiePlein,
} from "@/lib/controles-carburant";
import {
  ApiError,
  handleApiError,
  optDate,
  optId,
  optInt,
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
    const chauffeurSaisi = optId(body.chauffeurId, "Chauffeur");
    const kilometrage = optInt(body.kilometrage, "Kilométrage", { min: 1 });
    // Litres / prix au litre / montant : deux suffisent, le troisième est calculé ; incohérence refusée.
    const seuils = await lireSeuils();
    const plein = resoudreSaisiePlein(body, seuils);
    const { litres, prixLitre } = plein;
    const montant = plein.montant;
    const dateOperation = optDate(body.date, "Date") ?? new Date();
    const pleinComplet = body.pleinComplet !== false && body.pleinComplet !== "false";
    const carteCarburantId = optId(body.carteCarburantId, "Carte carburant");

    if (!camionId || montant === null || montant <= 0) {
      return NextResponse.json(
        { error: "Camion et montant (ou litres et prix au litre) sont requis" },
        { status: 400 }
      );
    }
    if (litres === null) {
      throw new ApiError("Indiquez les litres ou le prix au litre : la consommation se calcule à partir des litres.");
    }

    const recuUrl = body.recuUrl ? safeFileUrl(body.recuUrl, "Reçu") : null;
    // Compteur obligatoire, sauf justification (conservée dans le commentaire).
    const commentaire = commentaireAvecJustification(
      "DEPENSE",
      kilometrage,
      optString(body.justificationCompteur, 300),
      optString(body.commentaire, 2000)
    );

    const dossier = await prisma.$transaction(async (tx) => {
      const camion = await tx.camion.findUnique({
        where: { id: camionId },
        select: { id: true, chauffeurId: true },
      });
      if (!camion) throw new ApiError("Camion introuvable", 404);
      if (chauffeurSaisi) {
        const ch = await tx.chauffeur.findUnique({ where: { id: chauffeurSaisi }, select: { id: true } });
        if (!ch) throw new ApiError("Chauffeur introuvable", 404);
      }
      // Chauffeur par défaut : titulaire du camion.
      const chauffeurId = chauffeurSaisi ?? camion.chauffeurId ?? null;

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

      const mouvement = await tx.mouvementCarburant.create({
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
          pleinComplet,
          carteCarburantId,
          chauffeurId,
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

      if (carteCarburantId) {
        await debiterCarteCarburant(carteCarburantId, montant, tx);
      }

      await avancerKilometrage(camionId, kilometrage, tx, {
        source: "carburant",
        sourceId: mouvement.id,
        date: dateOperation,
        utilisateurId: auth.userId,
      });
      await recalculerBudgetCamion(camionId, tx);

      return { ...createdDossier, mouvementId: mouvement.id };
    });

    await logHistory("create", "carburant", dossier.id, `Ticket carburant de ${formatMontant(montant)} ajouté (${litres ?? 0} L)`, auth.userId);
    if (carteCarburantId) {
      await logHistory(
        "update",
        "carte-carburant",
        carteCarburantId,
        `Débit de ${formatMontant(montant)} : plein #${dossier.mouvementId} (dossier hors voyage #${dossier.id})`,
        auth.userId
      );
    }
    const alertes = await alertesMouvement(camionId, dossier.mouvementId);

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

    return NextResponse.json({ ...(await signerUrlsStockage(dossierComplet)), alertes }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "POST /api/carburant", "Erreur lors de la création du ticket carburant");
  }
}
