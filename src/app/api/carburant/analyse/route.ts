import { NextRequest, NextResponse } from "next/server";
import { handleApiError, optId, requireAuth } from "@/lib/api";
import { analyserCarburant } from "@/lib/controles-carburant";

export const dynamic = "force-dynamic";

/**
 * GET /api/carburant/analyse[?camionId=]
 *
 * Consommation par camion (méthode plein complet à plein complet), référence,
 * coût au km, budget, dernier plein et indicateurs de flotte. Avec `camionId`,
 * renvoie aussi le journal carburant détaillé du camion (chaque plein, son
 * segment et ses alertes).
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const camionId = optId(searchParams.get("camionId"), "Camion");

    const analyse = await analyserCarburant({
      camionIds: camionId ? [camionId] : undefined,
      avecLignes: !!camionId,
    });

    if (camionId && analyse.camions.length === 0) {
      return NextResponse.json({ error: "Camion introuvable" }, { status: 404 });
    }

    return NextResponse.json({
      seuils: analyse.seuils,
      flotte: analyse.flotte,
      camions: analyse.camions.map(({ anomalies, ...c }) => ({
        ...c,
        nbAnomalies: anomalies.length,
        nbCritiques: anomalies.filter((a) => a.gravite === "critique").length,
      })),
    });
  } catch (error) {
    return handleApiError(error, "GET /api/carburant/analyse", "Erreur lors de l'analyse de la consommation");
  }
}
