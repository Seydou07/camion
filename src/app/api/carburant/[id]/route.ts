import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { signerUrlsStockage } from "@/lib/storage";
import {
  STATUTS_CARBURANT,
  handleApiError,
  optEnum,
  parseId,
  readJsonObject,
  requireAuth,
  requireWrite,
} from "@/lib/api";
import { logHistory } from "@/lib/history";
import { ajouterAuteursMouvements } from "@/lib/budget-server";

export const dynamic = "force-dynamic";

// GET /api/carburant/[id] - Récupère un dossier carburant spécifique
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const { id: idParam } = await params;
    const id = parseId(idParam);

    const carburant = await prisma.carburant.findUnique({
      where: { id },
      include: {
        voyage: true,
        camion: {
          select: {
            id: true,
            immatriculation: true,
            marque: true,
            modele: true,
            budgetConsomme: true,
            dotationAnnuelle: true,
          },
        },
        chauffeur: {
          select: {
            id: true,
            nom: true,
            prenom: true,
          },
        },
        mouvements: {
          orderBy: { dateOperation: "desc" },
          include: {
            recus: true,
          },
        },
      },
    });

    if (!carburant) {
      return NextResponse.json(
        { error: "Dossier carburant introuvable" },
        { status: 404 }
      );
    }

    const [avecAuteurs] = await ajouterAuteursMouvements([carburant]);
    return NextResponse.json(await signerUrlsStockage(avecAuteurs));
  } catch (error) {
    return handleApiError(error, "GET /api/carburant/[id]", "Erreur lors de la récupération du dossier carburant");
  }
}

// PATCH /api/carburant/[id] - { statut: "CLOTURE" | "EN_COURS" }
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const { id: idParam } = await params;
    const id = parseId(idParam);
    const body = await readJsonObject(request);
    const statut = optEnum(body.statut, STATUTS_CARBURANT, "Statut");
    if (!statut) {
      return NextResponse.json({ error: "statut requis (CLOTURE ou EN_COURS)" }, { status: 400 });
    }

    const dossier = await prisma.carburant.findUnique({
      where: { id },
      select: { id: true, statut: true, voyage: { select: { statut: true, numeroVoyage: true } } },
    });
    if (!dossier) {
      return NextResponse.json({ error: "Dossier carburant introuvable" }, { status: 404 });
    }
    // Le dossier d'un voyage suit le voyage : on ne le rouvre pas si le voyage est clôturé,
    // et on ne le clôture pas tant que le voyage est en cours (clôture via le voyage).
    if (dossier.voyage) {
      if (statut === "EN_COURS" && dossier.voyage.statut === "CLOTURE") {
        return NextResponse.json(
          { error: `Le voyage ${dossier.voyage.numeroVoyage} est clôturé : son dossier ne peut pas être rouvert.` },
          { status: 409 }
        );
      }
      if (statut === "CLOTURE" && dossier.voyage.statut === "EN_COURS") {
        return NextResponse.json(
          { error: `Clôturez le voyage ${dossier.voyage.numeroVoyage} pour clôturer son dossier.` },
          { status: 409 }
        );
      }
    }

    const updated = await prisma.carburant.update({ where: { id }, data: { statut } });
    await logHistory("update", "carburant", id, `Dossier carburant #${id} → ${statut}`, auth.userId);
    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error, "PATCH /api/carburant/[id]", "Erreur lors de la mise à jour du dossier");
  }
}
