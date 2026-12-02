import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { signerUrlsStockage } from "@/lib/storage";
import { logHistory } from "@/lib/history";
import {
  ApiError,
  handleApiError,
  optId,
  optInt,
  parseId,
  readJsonObject,
  optString,
  requireAuth,
  requireWrite,
} from "@/lib/api";
import { lireChampsCamion } from "@/lib/camion-input";
import { recalculerBudgetCamion } from "@/lib/budget-server";
import { corrigerCompteur, enregistrerReleve } from "@/lib/compteur";
import { changerTitulaireCamion } from "@/lib/affectations";
import {
  calculerEcheance,
  chargerSeuilsMaintenance,
  enregistrerPlanVidange,
  estPlanActif,
  resumePlan,
} from "@/lib/maintenance";
import { aDesChampsVidange, lirePlanVidange } from "../vidange-input";

export const dynamic = "force-dynamic";

// GET /api/camions/[id] - Récupérer un camion avec tous ses détails
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Lecture ouverte à tout utilisateur connecté (le rôle "utilisateur" est en lecture seule).
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const { id } = await params;
    const camionId = parseId(id);
    const now = new Date();
    const currentYear = now.getFullYear();
    const startOfMonth = new Date(currentYear, now.getMonth(), 1);
    const startOfYear = new Date(currentYear, 0, 1);

    const camion = await prisma.camion.findUnique({
      where: { id: camionId },
      include: {
        chauffeur: {
          include: {
            apprentis: { select: { id: true, nom: true, prenom: true } },
          },
        },
        reparations: {
          orderBy: { date: "desc" },
          take: 3,
          include: { piecesChangees: true }
        },
        maintenancesPlanifiees: {
          orderBy: { kilometrageCible: "asc" }
        }
      },
    });

    if (!camion) {
      return NextResponse.json(
        { error: "Camion non trouvé" },
        { status: 404 }
      );
    }

    const seuils = await chargerSeuilsMaintenance(prisma);
    const maintenancesPlanifiees = camion.maintenancesPlanifiees.map((m) => ({
      ...m,
      echeance: calculerEcheance(m, camion.kilometrageActuel, seuils, now),
    }));
    const planVidangeRow = [...camion.maintenancesPlanifiees]
      .filter((m) => m.type === "vidange" && estPlanActif(m.statut))
      .sort((a, b) => b.id - a.id)[0];
    const planVidange = planVidangeRow ? resumePlan(planVidangeRow, camion.kilometrageActuel, seuils, now) : null;

    const [
      recentCarburants,
      carburantCount,
      carburantAnneeAgg,
      reparationsMoisAgg,
      reparationsMoisCount,
      reparationsAnneeAgg,
      reparationsAnneeCount,
      allReparationsAnnee,
    ] = await Promise.all([
      prisma.carburant.findMany({
        where: { camionId },
        orderBy: { createdAt: "desc" },
        take: 3,
        include: {
          chauffeur: {
            select: {
              id: true,
              nom: true,
              prenom: true,
            },
          },
        },
      }),
      prisma.carburant.count({
        where: { camionId },
      }),
      prisma.carburant.aggregate({
        where: {
          camionId,
          createdAt: { gte: startOfYear },
        },
        _sum: {
          totalDepenses: true,
        },
      }),
      prisma.reparation.aggregate({
        where: {
          camionId,
          date: { gte: startOfMonth },
        },
        _sum: {
          cout: true,
        },
      }),
      prisma.reparation.count({
        where: {
          camionId,
          date: { gte: startOfMonth },
        },
      }),
      prisma.reparation.aggregate({
        where: {
          camionId,
          date: { gte: startOfYear },
        },
        _sum: {
          cout: true,
        },
      }),
      prisma.reparation.count({
        where: {
          camionId,
          date: { gte: startOfYear },
        },
      }),
      prisma.reparation.findMany({
        where: {
          camionId,
          date: { gte: startOfYear },
        },
        select: { date: true },
      }),
    ]);

    // Compute maintenance frequency in JS from the single query result
    const monthLabels = ["Jan","Fév","Mar","Avr","Mai","Jun","Jul","Aoû","Sep","Oct","Nov","Déc"];
    const maintenanceFrequency = monthLabels.map((label, i) => ({
      label,
      interventions: allReparationsAnnee.filter(
        (r) => r.date.getMonth() === i
      ).length,
    }));

    const totalCarburantAnnee = carburantAnneeAgg._sum.totalDepenses || 0;
    const totalReparationsMois = reparationsMoisAgg._sum.cout || 0;
    const totalReparationsAnnee = reparationsAnneeAgg._sum.cout || 0;

    return NextResponse.json(
      await signerUrlsStockage({
      ...camion,
      maintenancesPlanifiees,
      planVidange,
      recentCarburants,
      recentReparations: camion.reparations,
      counts: {
        carburants: carburantCount,
        reparations: reparationsAnneeCount,
        reparationsMois: reparationsMoisCount,
      },
      maintenanceFrequency,
      stats: {
        budgetCarburantConsomme: totalCarburantAnnee,
        budgetMaintenanceConsomme: totalReparationsAnnee,
      },
      resume: {
        mois: {
          reparationsTotal: totalReparationsMois,
        },
        annee: {
          reparationsTotal: totalReparationsAnnee,
          nbInterventions: reparationsAnneeCount,
        },
      },
    })
    );
  } catch (error) {
    return handleApiError(error, "GET /api/camions/[id]", "Erreur lors de la récupération du camion");
  }
}

// PUT /api/camions/[id] - Modifier un camion
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const { id } = await params;
    const camionId = parseId(id);
    const body = await readJsonObject(request);

    // Mise à jour partielle : seuls les champs envoyés sont modifiés (liste blanche).
    const data = lireChampsCamion(body, true);
    // La vidange est portée par le plan d'entretien (enregistrerPlanVidange synchronise le camion).
    delete data.frequenceVidange;
    const vidange = lirePlanVidange(body);

    const existant = await prisma.camion.findUnique({
      where: { id: camionId },
      select: { kilometrageActuel: true, dotationAnnuelle: true, chauffeurId: true },
    });
    if (!existant) {
      return NextResponse.json({ error: "Camion non trouvé" }, { status: 404 });
    }

    // Le compteur passe par l'historique des relevés : jamais d'écriture directe.
    const km = optInt(body.kilometrageActuel, "Kilométrage", { min: 0 });
    const changeKm = km !== null && km !== existant.kilometrageActuel;
    if (changeKm && km < existant.kilometrageActuel && auth.role !== "admin") {
      throw new ApiError(
        `Le kilométrage ne peut pas diminuer (actuel : ${existant.kilometrageActuel.toLocaleString("fr-FR")} km). Correction réservée à l'administrateur.`
      );
    }
    const motifCorrection = optString(body.motifCorrection, 500);

    const changeChauffeur = body.chauffeurId !== undefined;
    const cid = changeChauffeur ? optId(body.chauffeurId, "Chauffeur") : null;

    const camion = await prisma.$transaction(async (tx) => {
      if (changeChauffeur) {
        if (cid) {
          const ch = await tx.chauffeur.findUnique({ where: { id: cid }, select: { id: true } });
          if (!ch) throw new ApiError("Chauffeur introuvable", 404);
          // Libère le chauffeur de son ancien camion éventuel
          await tx.camion.updateMany({
            where: { chauffeurId: cid, id: { not: camionId } },
            data: { chauffeurId: null },
          });
        }
        data.chauffeurId = cid;
      }

      await tx.camion.update({ where: { id: camionId }, data });

      if (changeChauffeur && cid !== existant.chauffeurId) {
        await changerTitulaireCamion(tx, camionId, cid, auth.userId);
      }

      if (changeKm) {
        if (km < existant.kilometrageActuel) {
          await corrigerCompteur(
            tx,
            camionId,
            km,
            auth.userId,
            motifCorrection || "Correction depuis la fiche camion"
          );
        } else {
          await enregistrerReleve(tx, {
            camionId,
            kilometrage: km,
            source: "manuel",
            utilisateurId: auth.userId,
            commentaire: "Saisi depuis la fiche camion",
          });
        }
      }

      if (aDesChampsVidange(vidange)) {
        const apres = await tx.camion.findUniqueOrThrow({ where: { id: camionId }, select: { kilometrageActuel: true } });
        if (vidange.kilometrageDernier != null && vidange.kilometrageDernier > apres.kilometrageActuel) {
          throw new ApiError("La dernière vidange ne peut pas dépasser le compteur du camion");
        }
        await enregistrerPlanVidange(tx, camionId, vidange, apres.kilometrageActuel);
      }

      if (data.dotationAnnuelle !== undefined) {
        await recalculerBudgetCamion(camionId, tx);
      }
      return tx.camion.findUniqueOrThrow({ where: { id: camionId } });
    });

    await logHistory("update", "camion", camionId, `Modification du camion ${camion.immatriculation}`, auth.userId);

    return NextResponse.json(await signerUrlsStockage(camion));
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && (error as { code: string }).code === "P2002") {
      return NextResponse.json({ error: "Cette immatriculation existe déjà" }, { status: 409 });
    }
    return handleApiError(error, "PUT /api/camions/[id]", "Erreur lors de la modification du camion");
  }
}

// DELETE /api/camions/[id] - Supprimer un camion
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const { id } = await params;
    const camionId = parseId(id);

    const camion = await prisma.camion.findUnique({
      where: { id: camionId },
      select: {
        immatriculation: true,
        _count: { select: { voyages: true, carburants: true, reparations: true } },
      },
    });
    if (!camion) {
      return NextResponse.json({ error: "Camion non trouvé" }, { status: 404 });
    }

    // La suppression en cascade effacerait tout l'historique financier (voyages,
    // carburant, réparations). On la refuse : passer le camion « hors service ».
    const { voyages, carburants, reparations } = camion._count;
    if (voyages + carburants + reparations > 0) {
      return NextResponse.json(
        {
          error: `Suppression impossible : ce camion a un historique (${voyages} voyage(s), ${carburants} dossier(s) carburant, ${reparations} réparation(s)). Passez-le plutôt au statut « Hors service ».`,
        },
        { status: 409 }
      );
    }

    await prisma.camion.delete({ where: { id: camionId } });

    await logHistory("delete", "camion", camionId, `Suppression du camion ${camion.immatriculation}`, auth.userId);

    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/camions/[id]", "Erreur lors de la suppression du camion");
  }
}
