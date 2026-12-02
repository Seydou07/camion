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
  reqInt,
  reqString,
  requireAuth,
  requireWrite,
} from "@/lib/api";
import { statutMaintenance } from "@/lib/maintenance";

export const dynamic = "force-dynamic";

// GET /api/maintenances-planifiees - Liste les tâches de maintenance planifiées
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const camionId = optId(searchParams.get("camionId"), "Camion");
    const statut = queryFilter(searchParams.get("statut"));

    const where: Prisma.MaintenancePlanifieeWhereInput = {};
    if (camionId) where.camionId = camionId;
    if (statut) where.statut = statut;

    const maintenances = await prisma.maintenancePlanifiee.findMany({
      where,
      include: {
        camion: {
          select: {
            id: true,
            immatriculation: true,
            marque: true,
            modele: true,
            kilometrageActuel: true,
          },
        },
      },
      orderBy: [
        { statut: "desc" }, // Met en_retard d'abord
        { kilometrageCible: "asc" },
      ],
    });

    // Statut effectif calculé à la volée (kilométrage ET date limite), SANS écriture
    // en base dans un GET : la persistance se fait lors des mises à jour de kilométrage
    // (avancerKilometrage) et des modifications de la tâche.
    const resultat = maintenances.map((m) =>
      m.statut === "planifie"
        ? { ...m, statut: statutMaintenance(m.statut, m.camion.kilometrageActuel, m.kilometrageCible, m.dateLimite) }
        : m
    );

    return NextResponse.json(resultat);
  } catch (error) {
    return handleApiError(error, "GET /api/maintenances-planifiees", "Erreur lors de la récupération des planifications");
  }
}

// POST /api/maintenances-planifiees - Créer une planification de maintenance
export async function POST(request: NextRequest) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const body = await readJsonObject(request);

    if (!body.camionId || !body.type || body.kilometrageCible === undefined) {
      return NextResponse.json(
        { error: "Champs obligatoires manquants : camionId, type, kilometrageCible" },
        { status: 400 }
      );
    }

    const camionId = optId(body.camionId, "Camion")!;
    const type = reqString(body.type, "Type", 50);
    const targetKm = reqInt(body.kilometrageCible, "Kilométrage cible", { min: 0 });
    const frequence = optInt(body.frequenceKilometrage, "Fréquence (km)", { min: 1, max: 1_000_000 });
    const dateLimite = optDate(body.dateLimite, "Date limite");

    const camion = await prisma.camion.findUnique({
      where: { id: camionId },
      select: { kilometrageActuel: true },
    });
    if (!camion) {
      return NextResponse.json({ error: "Camion introuvable" }, { status: 404 });
    }

    const kmDernier =
      optInt(body.kilometrageDernier, "Dernier kilométrage", { min: 0 }) ?? camion.kilometrageActuel;
    if (kmDernier > targetKm) {
      throw new ApiError("Le kilométrage cible doit être supérieur au dernier kilométrage d'entretien");
    }

    const maintenance = await prisma.maintenancePlanifiee.create({
      data: {
        camionId,
        type,
        description: optString(body.description, 5000),
        frequenceKilometrage: frequence,
        kilometrageDernier: kmDernier,
        kilometrageCible: targetKm,
        dateLimite,
        statut: statutMaintenance("planifie", camion.kilometrageActuel, targetKm, dateLimite),
      },
    });

    await logHistory("create", "maintenance", maintenance.id, `Planification de maintenance ${type} (cible ${targetKm} km)`, auth.userId);

    return NextResponse.json(maintenance, { status: 201 });
  } catch (error) {
    return handleApiError(error, "POST /api/maintenances-planifiees", "Erreur lors de la création de la planification");
  }
}
