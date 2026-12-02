import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireAuth } from "@/lib/api";
import { calculerRapport, lireParametresRapport } from "@/lib/rapports";

// Réponse dépendante de l'utilisateur connecté : jamais mise en cache partagé
// (l'ancien `revalidate = 60` risquait de servir des données à un client non authentifié).
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const data = await calculerRapport(lireParametresRapport(searchParams));
    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error, "GET /api/rapports", "Erreur lors du chargement des rapports");
  }
}
