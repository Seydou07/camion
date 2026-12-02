import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import { enregistrerReleve } from "@/lib/compteur";
import {
  ApiError,
  handleApiError,
  optDate,
  optEnum,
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
  CATEGORIES_SIGNALEMENT,
  GRAVITES,
  SOURCES_SIGNALEMENT,
  STATUTS_SIGNALEMENT,
} from "@/lib/inspection";
import { SIGNALEMENT_INCLUDE, STATUTS_ACTIFS } from "@/lib/signalements";

export const dynamic = "force-dynamic";

// GET /api/signalements?statut=(ouvert|en_cours|resolu|ignore|actifs)&gravite=&camionId=&voyageId=&chauffeurId=&source=&limit=
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const statut = queryFilter(searchParams.get("statut"));
    const gravite = queryFilter(searchParams.get("gravite"));
    const source = queryFilter(searchParams.get("source"));
    const camionId = optId(searchParams.get("camionId"), "Camion");
    const voyageId = optId(searchParams.get("voyageId"), "Voyage");
    const chauffeurId = optId(searchParams.get("chauffeurId"), "Chauffeur");
    const limit = optInt(searchParams.get("limit"), "Limite", { min: 1, max: 2000 }) ?? 1000;

    const where: Prisma.SignalementWhereInput = {};
    if (statut === "actifs") where.statut = { in: STATUTS_ACTIFS };
    else if (statut) where.statut = optEnum(statut, STATUTS_SIGNALEMENT, "Statut");
    if (gravite) where.gravite = optEnum(gravite, GRAVITES, "Gravité");
    if (source) where.source = optEnum(source, SOURCES_SIGNALEMENT, "Source");
    if (camionId) where.camionId = camionId;
    if (voyageId) where.voyageId = voyageId;
    if (chauffeurId) where.chauffeurId = chauffeurId;

    const signalements = await prisma.signalement.findMany({
      where,
      include: SIGNALEMENT_INCLUDE,
      orderBy: [{ dateSignalement: "desc" }, { id: "desc" }],
      take: limit,
    });
    return NextResponse.json(signalements);
  } catch (error) {
    return handleApiError(error, "GET /api/signalements", "Erreur lors de la récupération des signalements");
  }
}

// POST /api/signalements — signalement saisi à la main (chauffeur, atelier, voyage).
export async function POST(request: NextRequest) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const body = await readJsonObject(request);
    const camionId = optId(body.camionId, "Camion");
    if (!camionId) throw new ApiError("Le camion est obligatoire");
    const titre = reqString(body.titre, "Le titre", 200);
    const description = optString(body.description, 5000);
    const categorie = optEnum(body.categorie, CATEGORIES_SIGNALEMENT, "Catégorie", "autre");
    const gravite = optEnum(body.gravite, GRAVITES, "Gravité", "mineure");
    // « inspection » est réservé aux contrôles (POST /api/inspections).
    const source = optEnum(body.source, ["chauffeur", "voyage", "atelier"] as const, "Source", "chauffeur");
    const voyageId = optId(body.voyageId, "Voyage");
    const chauffeurId = optId(body.chauffeurId, "Chauffeur");
    const kilometrage = optInt(body.kilometrage, "Kilométrage", { min: 0 });
    const dateSignalement = optDate(body.dateSignalement, "Date") ?? new Date();
    if (dateSignalement.getTime() > Date.now() + 60 * 60 * 1000) throw new ApiError("La date du signalement est dans le futur");
    const immobiliser = body.immobiliser === true;

    const signalement = await prisma.$transaction(async (tx) => {
      const camion = await tx.camion.findUnique({ where: { id: camionId }, select: { id: true } });
      if (!camion) throw new ApiError("Camion introuvable", 404);
      if (voyageId) {
        const v = await tx.voyage.findUnique({ where: { id: voyageId }, select: { camionId: true } });
        if (!v) throw new ApiError("Voyage introuvable", 404);
        if (v.camionId !== camionId) throw new ApiError("Ce voyage ne concerne pas ce camion");
      }
      if (chauffeurId) {
        const ch = await tx.chauffeur.findUnique({ where: { id: chauffeurId }, select: { id: true } });
        if (!ch) throw new ApiError("Chauffeur introuvable", 404);
      }

      const created = await tx.signalement.create({
        data: {
          camionId,
          voyageId,
          chauffeurId,
          titre,
          description,
          categorie,
          gravite,
          source,
          statut: "ouvert",
          kilometrage,
          dateSignalement,
          utilisateurId: auth.userId,
        },
        include: SIGNALEMENT_INCLUDE,
      });

      if (kilometrage) {
        await enregistrerReleve(tx, {
          camionId,
          kilometrage,
          source: "signalement",
          sourceId: created.id,
          date: dateSignalement,
          utilisateurId: auth.userId,
        });
      }
      if (immobiliser) {
        await tx.camion.update({ where: { id: camionId }, data: { statut: "en_panne" } });
      }
      return created;
    });

    await logHistory(
      "create",
      "signalement",
      signalement.id,
      `Signalement « ${signalement.titre} » (${gravite}) sur ${signalement.camion.immatriculation}${immobiliser ? ", camion immobilisé" : ""}`,
      auth.userId
    );
    return NextResponse.json(signalement, { status: 201 });
  } catch (error) {
    return handleApiError(error, "POST /api/signalements", "Erreur lors de l'enregistrement du signalement");
  }
}
