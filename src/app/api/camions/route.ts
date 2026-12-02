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

    const [camions, budgets] = await Promise.all([
      prisma.camion.findMany({
        where,
        include: {
          chauffeur: true,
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
    ]);

    const now = Date.now();
    const joursAvant = (d: Date | null) =>
      d ? Math.ceil((d.getTime() - now) / (1000 * 3600 * 24)) : null;

    const enrichedCamions = camions.map((camion) => {
      const budgetConsomme = budgets.get(camion.id) || 0;
      const jVisite = joursAvant(camion.prochaineVisite);
      const jAssurance = joursAvant(camion.echeanceAssurance);

      const alerteVidange =
        !!camion.frequenceVidange &&
        camion.kilometrageActuel - camion.dernierKilometrageVidange >= camion.frequenceVidange;

      return {
        ...camion,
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
    const initialKm = optInt(body.kilometrageActuel, "Kilométrage", { min: 0 }) ?? 0;
    const cid = optId(body.chauffeurId, "Chauffeur");

    const camion = await prisma.$transaction(async (tx) => {
      if (cid) {
        const ch = await tx.chauffeur.findUnique({ where: { id: cid }, select: { id: true } });
        if (!ch) throw new ApiError("Chauffeur introuvable", 404);
        // Un chauffeur titulaire n'est lié qu'à un seul camion : on le libère de l'ancien.
        await tx.camion.updateMany({ where: { chauffeurId: cid }, data: { chauffeurId: null } });
      }
      return tx.camion.create({
        data: {
          ...(data as Prisma.CamionUncheckedCreateInput),
          kilometrageActuel: initialKm,
          // Sans information, on considère la dernière vidange au kilométrage d'entrée
          // (sinon une alerte de vidange se déclenche dès la création d'un camion ancien).
          dernierKilometrageVidange:
            optInt(body.dernierKilometrageVidange, "Dernière vidange (km)", { min: 0 }) ?? initialKm,
          chauffeurId: cid,
          budgetRestant: (data.dotationAnnuelle as number | null | undefined) ?? 0,
        },
      });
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
