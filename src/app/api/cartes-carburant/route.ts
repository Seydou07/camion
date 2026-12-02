import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import {
  STATUTS_CARTE,
  handleApiError,
  optEnum,
  optNumber,
  queryFilter,
  readJsonObject,
  reqString,
  requireAuth,
  requireWrite,
} from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const statut = queryFilter(searchParams.get("statut"));

    const where: Prisma.CarteCarburantWhereInput = {};
    if (statut) where.statut = statut;

    const cartes = await prisma.carteCarburant.findMany({
      where,
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(cartes);
  } catch (error) {
    return handleApiError(error, "GET /api/cartes-carburant", "Erreur lors de la récupération des cartes carburant");
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const body = await readJsonObject(request);

    const carte = await prisma.carteCarburant.create({
      data: {
        numeroCarte: reqString(body.numeroCarte, "Numéro de carte", 50),
        solde: optNumber(body.solde, "Solde", { min: 0 }) ?? 0,
        statut: optEnum(body.statut, STATUTS_CARTE, "Statut", "actif"),
      },
    });

    await logHistory("create", "carte-carburant", carte.id, `Création de la carte carburant ${carte.numeroCarte}`, auth.userId);

    return NextResponse.json(carte, { status: 201 });
  } catch (error) {
    return handleApiError(error, "POST /api/cartes-carburant", "Erreur lors de la création de la carte carburant");
  }
}
