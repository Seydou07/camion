import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, optId, requireAuth } from "@/lib/api";
import { STATUTS_ACTIFS } from "@/lib/signalements";

export const dynamic = "force-dynamic";

// GET /api/signalements/stats?camionId= — indicateurs de suivi des défauts.
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const camionId = optId(searchParams.get("camionId"), "Camion");
    const base = camionId ? { camionId } : {};

    const maintenant = new Date();
    const debutMois = new Date(maintenant.getFullYear(), maintenant.getMonth(), 1);
    const il90Jours = new Date(maintenant.getTime() - 90 * 24 * 3600 * 1000);

    const [ouverts, enCours, critiques, resolusMois, resolus90, plusAncien, camionsImmobilises] = await Promise.all([
      prisma.signalement.count({ where: { ...base, statut: "ouvert" } }),
      prisma.signalement.count({ where: { ...base, statut: "en_cours" } }),
      prisma.signalement.count({ where: { ...base, statut: { in: STATUTS_ACTIFS }, gravite: "critique" } }),
      prisma.signalement.count({ where: { ...base, statut: "resolu", dateResolution: { gte: debutMois } } }),
      prisma.signalement.findMany({
        where: { ...base, statut: "resolu", dateResolution: { gte: il90Jours } },
        select: { dateSignalement: true, dateResolution: true },
      }),
      prisma.signalement.findFirst({
        where: { ...base, statut: { in: STATUTS_ACTIFS } },
        orderBy: { dateSignalement: "asc" },
        select: { dateSignalement: true },
      }),
      prisma.camion.count({
        where: {
          ...(camionId ? { id: camionId } : {}),
          statut: "en_panne",
          signalements: { some: { statut: { in: STATUTS_ACTIFS }, gravite: "critique" } },
        },
      }),
    ]);

    // Délai moyen de résolution (en jours) sur les 90 derniers jours.
    const delais = resolus90
      .filter((s) => s.dateResolution)
      .map((s) => (s.dateResolution!.getTime() - s.dateSignalement.getTime()) / (24 * 3600 * 1000))
      .filter((d) => d >= 0);
    const delaiMoyenJours = delais.length > 0 ? delais.reduce((a, b) => a + b, 0) / delais.length : null;

    return NextResponse.json({
      ouverts,
      enCours,
      critiques,
      resolusMois,
      delaiMoyenJours,
      nbResolus90: delais.length,
      plusAncienActif: plusAncien?.dateSignalement ?? null,
      camionsImmobilises,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/signalements/stats", "Erreur lors du calcul des indicateurs");
  }
}
