import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { signerUrlsStockage } from "@/lib/storage";
import { logHistory } from "@/lib/history";
import { calculerAlerteBudget } from "@/lib/budget";
import { getBudgetsConsommesFlotte } from "@/lib/budget-server";
import {
  ApiError,
  handleApiError,
  optId,
  optInt,
  queryFilter,
  readJsonObject,
  requireAuth,
  requireWrite,
} from "@/lib/api";
import { lireChampsCamion } from "@/lib/camion-input";
import { enregistrerReleve } from "@/lib/compteur";
import { changerTitulaireCamion } from "@/lib/affectations";
import { STATUTS_ACTIFS, chargerSeuilsMaintenance, enregistrerPlanVidange, resumePlan } from "@/lib/maintenance";
import { lirePlanVidange } from "./vidange-input";

export const dynamic = "force-dynamic";

// GET /api/camions - Liste tous les camions
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const statut = queryFilter(searchParams.get("statut"));
    const search = queryFilter(searchParams.get("search"));

    const where: Prisma.CamionWhereInput = {};
    if (statut) where.statut = statut;
    if (search) where.immatriculation = { contains: search, mode: "insensitive" };

    const [camions, budgets, seuils] = await Promise.all([
      prisma.camion.findMany({
        where,
        include: {
          chauffeur: true,
          // Source unique de la vidange : le plan d'entretien actif.
          maintenancesPlanifiees: {
            where: { type: "vidange", statut: { in: [...STATUTS_ACTIFS] } },
            orderBy: { id: "desc" },
            take: 1,
          },
          _count: {
            select: {
              reparations: true,
              carburants: true,
              maintenancesPlanifiees: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      // Même règle de calcul que la validation budgétaire (budget-server) :
      // carburant réel hors prévisions + frais de voyages + réparations imputées.
      getBudgetsConsommesFlotte(),
      chargerSeuilsMaintenance(prisma),
    ]);

    const now = Date.now();
    const joursAvant = (d: Date | null) =>
      d ? Math.ceil((d.getTime() - now) / (1000 * 3600 * 24)) : null;

    const enrichedCamions = camions.map(({ maintenancesPlanifiees, ...camion }) => {
      const budgetConsomme = budgets.get(camion.id) || 0;
      const jVisite = joursAvant(camion.prochaineVisite);
      const jAssurance = joursAvant(camion.echeanceAssurance);

      const plan = maintenancesPlanifiees[0];
      const planVidange = plan ? resumePlan(plan, camion.kilometrageActuel, seuils) : null;
      const alerteVidange = planVidange?.echeance.statut === "en_retard";

      return {
        ...camion,
        planVidange,
        budgetConsomme,
        // Recalculé avec la même règle que budgetConsomme (la colonne stockée peut être périmée).
        budgetRestant: (camion.dotationAnnuelle || 0) - budgetConsomme,
        alerteVisite: jVisite !== null && jVisite <= 30,
        alerteVidange,
        alerteAssurance: jAssurance !== null && jAssurance <= 30,
        alerteBudget: calculerAlerteBudget(budgetConsomme, camion.dotationAnnuelle),
      };
    });

    return NextResponse.json(await signerUrlsStockage(enrichedCamions));
  } catch (error) {
    return handleApiError(error, "GET /api/camions", "Erreur lors de la récupération des camions");
  }
}

// POST /api/camions - Créer un camion
export async function POST(request: NextRequest) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const body = await readJsonObject(request);
    const data = lireChampsCamion(body, false);
    // La vidange est gérée par le plan d'entretien (champs du camion synchronisés ensuite).
    delete data.frequenceVidange;
    const vidange = lirePlanVidange(body);
    const initialKm = optInt(body.kilometrageActuel, "Kilométrage", { min: 0 }) ?? 0;
    if (vidange.kilometrageDernier !== undefined && vidange.kilometrageDernier !== null && vidange.kilometrageDernier > initialKm) {
      throw new ApiError("La dernière vidange ne peut pas dépasser le kilométrage actuel");
    }
    const cid = optId(body.chauffeurId, "Chauffeur");

    const camion = await prisma.$transaction(async (tx) => {
      if (cid) {
        const ch = await tx.chauffeur.findUnique({ where: { id: cid }, select: { id: true } });
        if (!ch) throw new ApiError("Chauffeur introuvable", 404);
        // Un chauffeur titulaire n'est lié qu'à un seul camion : on le libère de l'ancien.
        await tx.camion.updateMany({ where: { chauffeurId: cid }, data: { chauffeurId: null } });
      }
      const created = await tx.camion.create({
        data: {
          ...(data as Prisma.CamionUncheckedCreateInput),
          kilometrageActuel: initialKm,
          dernierKilometrageVidange: vidange.kilometrageDernier ?? initialKm,
          chauffeurId: cid,
          budgetRestant: (data.dotationAnnuelle as number | null | undefined) ?? 0,
        },
      });
      // Premier relevé de l'historique du compteur.
      await enregistrerReleve(tx, {
        camionId: created.id,
        kilometrage: initialKm,
        source: "initial",
        utilisateurId: auth.userId,
        commentaire: "Compteur à l'enregistrement du camion",
      });
      // Plan de vidange : sans information, la dernière vidange est au kilométrage d'entrée
      // (sinon une alerte se déclencherait dès la création d'un camion ancien).
      await enregistrerPlanVidange(tx, created.id, vidange, initialKm);
      if (cid) await changerTitulaireCamion(tx, created.id, cid, auth.userId);
      return tx.camion.findUniqueOrThrow({ where: { id: created.id } });
    });

    await logHistory("create", "camion", camion.id, `Création du camion ${camion.immatriculation} (${camion.marque})`, auth.userId);

    return NextResponse.json(camion, { status: 201 });
  } catch (error) {
    if (
      error && typeof error === "object" && "code" in error && (error as { code: string }).code === "P2002"
    ) {
      return NextResponse.json({ error: "Cette immatriculation existe déjà" }, { status: 409 });
    }
    return handleApiError(error, "POST /api/camions", "Erreur lors de la création du camion");
  }
}
