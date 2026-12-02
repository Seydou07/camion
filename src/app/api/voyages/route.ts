import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { signerUrlsStockage } from "@/lib/storage";
import { logHistory } from "@/lib/history";
import { Prisma } from "@prisma/client";
import { avancerKilometrage, validateBudgetCamion } from "@/lib/budget-server";
import {
  ApiError,
  handleApiError,
  idList,
  optDate,
  optId,
  optNumber,
  optString,
  queryFilter,
  readJsonObject,
  reqInt,
  reqString,
  requireAuth,
  requireWrite,
} from "@/lib/api";
import { prochainNumeroVoyage, verifierDisponibilite } from "@/lib/voyage-rules";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const camionId = optId(searchParams.get("camionId"), "Camion");
    const statut = queryFilter(searchParams.get("statut"));
    const search = queryFilter(searchParams.get("search"));

    const chauffeurId = optId(searchParams.get("chauffeurId"), "Chauffeur");
    const light = searchParams.get("light") === "1" || searchParams.get("light") === "true";

    const where: Prisma.VoyageWhereInput = {};
    if (camionId) where.camionId = camionId;
    if (statut) where.statut = statut;
    const filtres: Prisma.VoyageWhereInput[] = [];
    // ?chauffeurId= : voyages où la personne est conducteur OU apprenti
    if (chauffeurId) {
      filtres.push({ OR: [{ chauffeurId }, { apprentis: { some: { id: chauffeurId } } }] });
    }

    if (search) {
      filtres.push({ OR: [
        { numeroVoyage: { contains: search, mode: "insensitive" } },
        { destination: { contains: search, mode: "insensitive" } },
        { camion: { immatriculation: { contains: search, mode: "insensitive" } } },
        { chauffeur: { nom: { contains: search, mode: "insensitive" } } },
        { chauffeur: { prenom: { contains: search, mode: "insensitive" } } },
      ] });
    }
    if (filtres.length > 0) where.AND = filtres;

    // ?light=1 : liste allégée (sans dossier carburant / mouvements / reçus).
    if (light) {
      const voyagesLegers = await prisma.voyage.findMany({
        where,
        select: {
          id: true,
          numeroVoyage: true,
          destination: true,
          statut: true,
          dateDebut: true,
          camion: { select: { id: true, immatriculation: true } },
          chauffeur: { select: { id: true, nom: true, prenom: true } },
        },
        orderBy: { dateDebut: "desc" },
      });
      return NextResponse.json(voyagesLegers);
    }

    const voyages = await prisma.voyage.findMany({
      where,
      include: {
        camion: { select: { id: true, immatriculation: true, marque: true, budgetConsomme: true, budgetRestant: true, dotationAnnuelle: true } },
        chauffeur: { select: { id: true, nom: true, prenom: true } },
        apprentis: { select: { id: true, nom: true, prenom: true } },
        carburant: {
          include: {
            mouvements: {
              orderBy: { dateOperation: "desc" },
              include: {
                recus: true
              }
            }
          }
        },
      },
      orderBy: { dateDebut: "desc" },
    });

    return NextResponse.json(await signerUrlsStockage(voyages));
  } catch (error) {
    return handleApiError(error, "GET /api/voyages", "Erreur lors de la récupération des voyages");
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const body = await readJsonObject(request);

    if (!body.camionId || !body.destination || body.kilometrageDepart === undefined || body.kilometrageDepart === "") {
      return NextResponse.json({ error: "Champs obligatoires manquants" }, { status: 400 });
    }

    const camionId = optId(body.camionId, "Camion")!;
    const destination = reqString(body.destination, "Destination", 200);
    const kilometrageDepart = reqInt(body.kilometrageDepart, "Kilométrage de départ", { min: 0 });
    const montantPrevision = optNumber(body.montantPrevisionCarburant, "Prévision carburant", { min: 0 }) ?? 0;
    const dateDebut = optDate(body.dateDebut, "Date de début") ?? new Date();
    const typeCarburant = optString(body.typeCarburant, 30);
    const observations = optString(body.observations, 5000);
    const apprentiIds = idList(body.apprentiIds, "Apprentis", 10);
    const chauffeurIdDemande = optId(body.chauffeurId, "Chauffeur");

    const executer = () =>
      prisma.$transaction(
        async (tx) => {
          const camion = await tx.camion.findUnique({
            where: { id: camionId },
            select: { id: true, statut: true, chauffeurId: true, kilometrageActuel: true },
          });
          if (!camion) throw new ApiError("Camion introuvable", 404);
          if (camion.statut === "hors_service" || camion.statut === "en_panne") {
            throw new ApiError("Ce camion n'est pas disponible (en panne ou hors service).", 409);
          }
          if (kilometrageDepart < camion.kilometrageActuel) {
            throw new ApiError(
              `Le kilométrage de départ (${kilometrageDepart} km) ne peut pas être inférieur au compteur actuel du camion (${camion.kilometrageActuel} km).`
            );
          }

          const chauffeurId = chauffeurIdDemande ?? camion.chauffeurId;
          await verifierDisponibilite(tx, { camionId, chauffeurId, apprentiIds });

          // La prévision est seulement contrôlée (NON déduite) : seuls les coûts réels
          // saisis à la clôture impactent le budget du véhicule.
          if (montantPrevision > 0) {
            const budgetCheck = await validateBudgetCamion(camionId, montantPrevision, tx);
            if (!budgetCheck.ok) throw new ApiError(budgetCheck.error);
          }

          const numeroVoyage = await prochainNumeroVoyage(tx);

          const v = await tx.voyage.create({
            data: {
              numeroVoyage,
              camionId,
              chauffeurId,
              destination,
              kilometrageDepart,
              dateDebut,
              montantPrevisionCarburant: montantPrevision,
              typeCarburant,
              observations,
              statut: "EN_COURS",
              apprentis: apprentiIds.length > 0 ? { connect: apprentiIds.map((id) => ({ id })) } : undefined,
            },
          });

          await tx.carburant.create({
            data: {
              voyageId: v.id,
              camionId,
              chauffeurId,
              montantPrevision,
              totalComplements: 0,
              totalDepenses: 0,
              totalRecuValide: 0,
              statut: "EN_COURS",
            },
          });

          // Camion → en mission (en voyage) ; compteur mis à jour au départ.
          await tx.camion.update({ where: { id: camionId }, data: { statut: "en_mission" } });
          await avancerKilometrage(camionId, kilometrageDepart, tx);

          return v;
        },
        // Sérialisable : empêche deux créations concurrentes pour le même camion/chauffeur.
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
      );

    let voyage;
    try {
      voyage = await executer();
    } catch (err) {
      // Conflit de sérialisation ou numéro déjà pris par une requête concurrente : un seul nouvel essai.
      const code = (err as { code?: string })?.code;
      if (code === "P2034" || code === "P2002") voyage = await executer();
      else throw err;
    }

    await logHistory("create", "voyage", voyage.id, `Création du voyage ${voyage.numeroVoyage} vers ${voyage.destination}`, auth.userId);

    return NextResponse.json(voyage, { status: 201 });
  } catch (error) {
    return handleApiError(error, "POST /api/voyages", "Erreur lors de la création du voyage");
  }
}
