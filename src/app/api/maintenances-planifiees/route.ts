import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import {
  ApiError,
  handleApiError,
  optDate,
  optId,
  optInt,
  optString,
  queryFilter,
  readJsonObject,
  reqString,
  requireAuth,
  requireWrite,
} from "@/lib/api";
import {
  ORDRE_ECHEANCE,
  STATUTS_ACTIFS,
  calculerEcheance,
  chargerSeuilsMaintenance,
  echeanceDuCycle,
  synchroniserVidangeCamion,
} from "@/lib/maintenance";

export const dynamic = "force-dynamic";

/** Types pour lesquels un seul plan actif par camion a du sens. */
const TYPES_LIBRES = ["autre"];

// GET /api/maintenances-planifiees — plans d'entretien, avec l'échéance calculée
// à la lecture (a_jour / bientot / en_retard / a_renseigner / realise / annule).
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const camionId = optId(searchParams.get("camionId"), "Camion");
    const statut = queryFilter(searchParams.get("statut"));

    const where: Prisma.MaintenancePlanifieeWhereInput = {};
    if (camionId) where.camionId = camionId;
    if (statut === "actif") where.statut = { in: [...STATUTS_ACTIFS] };
    else if (statut) where.statut = statut;

    const [maintenances, seuils] = await Promise.all([
      prisma.maintenancePlanifiee.findMany({
        where,
        include: {
          camion: {
            select: { id: true, immatriculation: true, marque: true, modele: true, kilometrageActuel: true },
          },
        },
        orderBy: [{ kilometrageCible: "asc" }, { id: "desc" }],
      }),
      chargerSeuilsMaintenance(prisma),
    ]);

    // Aucun écriture dans un GET : le statut affiché est calculé ici.
    const now = new Date();
    const resultat = maintenances
      .map((m) => {
        const echeance = calculerEcheance(m, m.camion.kilometrageActuel, seuils, now);
        return { ...m, statutEcheance: echeance.statut, echeance };
      })
      .sort((a, b) => ORDRE_ECHEANCE[a.statutEcheance] - ORDRE_ECHEANCE[b.statutEcheance]);

    return NextResponse.json(resultat);
  } catch (error) {
    return handleApiError(error, "GET /api/maintenances-planifiees", "Erreur lors de la récupération des planifications");
  }
}

// POST /api/maintenances-planifiees — nouveau plan (intervalle km et/ou jours, ou échéance ponctuelle)
export async function POST(request: NextRequest) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const body = await readJsonObject(request);
    const camionId = optId(body.camionId, "Camion");
    if (!camionId) throw new ApiError("Le camion est obligatoire");
    const type = reqString(body.type, "Type", 50);
    const frequenceKilometrage = optInt(body.frequenceKilometrage, "Intervalle (km)", { min: 1, max: 1_000_000 });
    const frequenceJours = optInt(body.frequenceJours, "Intervalle (jours)", { min: 1, max: 3650 });
    const kilometrageCiblePonctuel = optInt(body.kilometrageCible, "Échéance kilométrique", { min: 0 });
    const dateLimitePonctuelle = optDate(body.dateLimite, "Date limite");
    const derniereDate = optDate(body.derniereDate, "Date de la dernière réalisation");
    if (derniereDate && derniereDate.getTime() > Date.now() + 24 * 3600 * 1000) {
      throw new ApiError("La date de la dernière réalisation ne peut pas être dans le futur");
    }

    const maintenance = await prisma.$transaction(async (tx) => {
      const camion = await tx.camion.findUnique({ where: { id: camionId }, select: { kilometrageActuel: true } });
      if (!camion) throw new ApiError("Camion introuvable", 404);

      if (!TYPES_LIBRES.includes(type)) {
        const existant = await tx.maintenancePlanifiee.findFirst({
          where: { camionId, type, statut: { in: [...STATUTS_ACTIFS] } },
          select: { id: true },
        });
        if (existant) {
          throw new ApiError("Ce camion a déjà un plan actif pour ce type d'entretien : modifiez-le plutôt.", 409);
        }
      }

      // Sans information, la dernière réalisation est le compteur actuel (le suivi démarre maintenant).
      const kilometrageDernier =
        optInt(body.kilometrageDernier, "Kilométrage de la dernière réalisation", { min: 0 }) ?? camion.kilometrageActuel;
      if (kilometrageDernier > camion.kilometrageActuel) {
        throw new ApiError("La dernière réalisation ne peut pas dépasser le compteur du camion");
      }

      const ech = echeanceDuCycle(
        { frequenceKilometrage, frequenceJours },
        { kilometrage: kilometrageDernier, date: derniereDate },
        { kilometrageCible: kilometrageCiblePonctuel, dateLimite: dateLimitePonctuelle }
      );
      if (ech.kilometrageCible <= 0 && !ech.dateLimite) {
        throw new ApiError("Indiquez un intervalle (km ou jours), une échéance kilométrique ou une date limite");
      }
      if (!frequenceKilometrage && ech.kilometrageCible > 0 && ech.kilometrageCible <= kilometrageDernier) {
        throw new ApiError("L'échéance kilométrique doit dépasser la dernière réalisation");
      }

      const created = await tx.maintenancePlanifiee.create({
        data: {
          camionId,
          type,
          description: optString(body.description, 5000),
          frequenceKilometrage,
          frequenceJours,
          kilometrageDernier,
          derniereDate,
          kilometrageCible: ech.kilometrageCible,
          dateLimite: ech.dateLimite,
          statut: "planifie",
        },
      });
      if (type === "vidange") await synchroniserVidangeCamion(tx, camionId);
      return created;
    });

    await logHistory(
      "create",
      "maintenance",
      maintenance.id,
      `Planification de maintenance ${type}${maintenance.kilometrageCible ? ` (échéance ${maintenance.kilometrageCible} km)` : ""}`,
      auth.userId
    );

    return NextResponse.json(maintenance, { status: 201 });
  } catch (error) {
    return handleApiError(error, "POST /api/maintenances-planifiees", "Erreur lors de la création de la planification");
  }
}
