import { NextRequest, NextResponse } from "next/server";
import { handleApiError, optDate, optEnum, optId, requireAuth } from "@/lib/api";
import { analyserCarburant, type Gravite } from "@/lib/controles-carburant";

export const dynamic = "force-dynamic";

const GRAVITES = ["info", "attention", "critique"] as const;

/**
 * GET /api/carburant/controles?du=&au=&camionId=&gravite=
 *
 * Anomalies carburant (règles anti-fraude, cf. src/lib/controles-carburant.ts),
 * les plus graves d'abord. Le calcul porte sur tout l'historique (consommation
 * de référence) ; le filtre de dates s'applique ensuite à la date de l'anomalie.
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const camionId = optId(searchParams.get("camionId"), "Camion");
    const gravite = optEnum<Gravite>(searchParams.get("gravite"), GRAVITES, "Gravité");
    const du = optDate(searchParams.get("du"), "Date de début (du)");
    const auBrut = searchParams.get("au");
    const au = optDate(auBrut, "Date de fin (au)");
    // « au » en date seule (AAAA-MM-JJ) : journée incluse.
    const fin = au ? new Date(au.getTime() + (auBrut && auBrut.length <= 10 ? 86_399_999 : 0)) : null;

    const { anomalies, seuils } = await analyserCarburant({ camionIds: camionId ? [camionId] : undefined });
    const filtrees = anomalies.filter((a) => {
      const t = new Date(a.date).getTime();
      return (!gravite || a.gravite === gravite) && (!du || t >= du.getTime()) && (!fin || t <= fin.getTime());
    });

    return NextResponse.json({
      anomalies: filtrees,
      resume: {
        total: filtrees.length,
        critique: filtrees.filter((a) => a.gravite === "critique").length,
        attention: filtrees.filter((a) => a.gravite === "attention").length,
        info: filtrees.filter((a) => a.gravite === "info").length,
        montantEnJeu: filtrees.reduce((s, a) => s + (a.montantEnJeu && a.code !== "RECU_ABSENT" ? a.montantEnJeu : 0), 0),
      },
      seuils,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/carburant/controles", "Erreur lors du calcul des contrôles carburant");
  }
}
