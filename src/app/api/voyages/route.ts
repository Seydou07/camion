import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import { validateBudgetCamion } from "@/lib/budget-server";
import { canWrite } from "@/lib/rbac";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const camionId = searchParams.get("camionId");
    const statut = searchParams.get("statut");
    const search = searchParams.get("search");

    const where: any = {};
    if (camionId && camionId !== "tous") where.camionId = parseInt(camionId);
    if (statut && statut !== "tous") where.statut = statut;

    if (search) {
      where.OR = [
        { numeroVoyage: { contains: search } },
        { destination: { contains: search } },
        { camion: { immatriculation: { contains: search } } },
        { chauffeur: { nom: { contains: search } } },
        { chauffeur: { prenom: { contains: search } } },
      ];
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

    return NextResponse.json(voyages);
  } catch (error) {
    console.error("Erreur GET /api/voyages:", error);
    return NextResponse.json({ error: "Erreur lors de la récupération des voyages" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const canEdit = await canWrite();
    if (!canEdit) {
      return NextResponse.json({ error: "Non autorisé : opération réservée aux administrateurs et gestionnaires" }, { status: 403 });
    }

    const body = await request.json();

    if (!body.camionId || !body.destination || !body.kilometrageDepart) {
      return NextResponse.json({ error: "Champs obligatoires manquants" }, { status: 400 });
    }

    const camionId = parseInt(body.camionId);
    const camion = await prisma.camion.findUnique({
      where: { id: camionId },
    });

    if (!camion) return NextResponse.json({ error: "Camion introuvable" }, { status: 404 });

    const montantPrevision = body.montantPrevisionCarburant ? parseFloat(body.montantPrevisionCarburant) : 0;

    // Le budget prévisionnel est uniquement vérifié (réservé mentalement) mais NON déduit :
    // seuls les coûts réels saisis à la clôture impactent le budget du véhicule.
    if (montantPrevision > 0) {
      const budgetCheck = await validateBudgetCamion(camionId, montantPrevision);
      if (!budgetCheck.ok) {
        return NextResponse.json({ error: budgetCheck.error }, { status: 400 });
      }
    }

    // Générer le numéro de voyage unique
    const count = await prisma.voyage.count();
    const numeroVoyage = `VOY-${(count + 1).toString().padStart(4, "0")}`;

    const chauffeurId = body.chauffeurId ? parseInt(body.chauffeurId) : camion.chauffeurId;
    const typeCarburant = body.typeCarburant || null;
    const apprentiIds: number[] = Array.isArray(body.apprentiIds)
      ? body.apprentiIds.map((id: string | number) => parseInt(String(id))).filter((id: number) => !isNaN(id))
      : [];

    // Création du voyage et du dossier carburant sans aucun mouvement :
    // la consommation réelle est saisie à la clôture.
    const voyage = await prisma.$transaction(async (tx) => {
      const v = await tx.voyage.create({
        data: {
          numeroVoyage,
          camionId,
          chauffeurId,
          destination: body.destination,
          kilometrageDepart: parseInt(body.kilometrageDepart),
          dateDebut: body.dateDebut ? new Date(body.dateDebut) : new Date(),
          montantPrevisionCarburant: montantPrevision,
          typeCarburant,
          observations: body.observations || null,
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

      // Mettre à jour le statut du camion → en attente
      await tx.camion.update({
        where: { id: camionId },
        data: { statut: "en_attente" },
      });

      return v;
    });

    await logHistory("create", "voyage", voyage.id, `Création du voyage ${voyage.numeroVoyage} vers ${voyage.destination}`);

    return NextResponse.json(voyage, { status: 201 });
  } catch (error) {
    console.error("Erreur POST /api/voyages:", error);
    return NextResponse.json({ error: "Erreur lors de la création du voyage" }, { status: 500 });
  }
}
