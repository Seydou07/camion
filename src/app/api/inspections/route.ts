import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import {
  ApiError,
  handleApiError,
  optDate,
  optEnum,
  optId,
  optInt,
  readJsonObject,
  requireAuth,
  requireWrite,
} from "@/lib/api";
import { TYPES_INSPECTION } from "@/lib/inspection";
import { INSPECTION_SELECT, creerInspection, lireInspectionPayload } from "@/lib/signalements";

export const dynamic = "force-dynamic";


// GET /api/inspections?camionId=&voyageId=&chauffeurId=&limit=
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const camionId = optId(searchParams.get("camionId"), "Camion");
    const voyageId = optId(searchParams.get("voyageId"), "Voyage");
    const chauffeurId = optId(searchParams.get("chauffeurId"), "Chauffeur");
    const limit = optInt(searchParams.get("limit"), "Limite", { min: 1, max: 500 }) ?? 100;

    const where: Prisma.InspectionWhereInput = {};
    if (camionId) where.camionId = camionId;
    if (voyageId) where.voyageId = voyageId;
    if (chauffeurId) where.chauffeurId = chauffeurId;

    const inspections = await prisma.inspection.findMany({
      where,
      select: INSPECTION_SELECT,
      orderBy: [{ date: "desc" }, { id: "desc" }],
      take: limit,
    });
    return NextResponse.json(inspections);
  } catch (error) {
    return handleApiError(error, "GET /api/inspections", "Erreur lors de la récupération des contrôles");
  }
}

// POST /api/inspections — contrôle isolé (périodique, ou départ refusé sans voyage).
export async function POST(request: NextRequest) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const body = await readJsonObject(request);
    const camionId = optId(body.camionId, "Camion");
    if (!camionId) throw new ApiError("Le camion est obligatoire");
    const voyageId = optId(body.voyageId, "Voyage");
    const chauffeurId = optId(body.chauffeurId, "Chauffeur");
    const type = optEnum(body.type, TYPES_INSPECTION, "Type de contrôle", "periodique");
    const date = optDate(body.date, "Date") ?? new Date();
    if (date.getTime() > Date.now() + 60 * 60 * 1000) throw new ApiError("La date du contrôle est dans le futur");
    const kilometrage = optInt(body.kilometrage, "Kilométrage", { min: 0 });
    const inspection = lireInspectionPayload(body, "Contrôle");
    if (!inspection) throw new ApiError("Contrôle : aucun point renseigné");
    // Immobilisation : action explicite de l'utilisateur, jamais automatique.
    const immobiliser = body.immobiliser === true;

    const resultat = await prisma.$transaction(async (tx) => {
      const camion = await tx.camion.findUnique({ where: { id: camionId }, select: { id: true, immatriculation: true } });
      if (!camion) throw new ApiError("Camion introuvable", 404);

      let numeroVoyage: string | null = null;
      if (voyageId) {
        const voyage = await tx.voyage.findUnique({ where: { id: voyageId }, select: { camionId: true, numeroVoyage: true } });
        if (!voyage) throw new ApiError("Voyage introuvable", 404);
        if (voyage.camionId !== camionId) throw new ApiError("Ce voyage ne concerne pas ce camion");
        numeroVoyage = voyage.numeroVoyage;
      }
      if (chauffeurId) {
        const ch = await tx.chauffeur.findUnique({ where: { id: chauffeurId }, select: { id: true } });
        if (!ch) throw new ApiError("Chauffeur introuvable", 404);
      }

      const r = await creerInspection(tx, {
        camionId,
        type,
        inspection,
        voyageId,
        numeroVoyage,
        chauffeurId,
        date,
        kilometrage,
        utilisateurId: auth.userId,
      });

      if (immobiliser) {
        await tx.camion.update({ where: { id: camionId }, data: { statut: "en_panne" } });
      }
      return { ...r, immatriculation: camion.immatriculation };
    });

    const nbDefauts = resultat.signalements.length;
    await logHistory(
      "create",
      "inspection",
      resultat.inspection.id,
      `Contrôle ${type} du camion ${resultat.immatriculation} : ${nbDefauts === 0 ? "conforme" : `${nbDefauts} défaut(s)`}${immobiliser ? ", camion immobilisé" : ""}`,
      auth.userId
    );
    for (const s of resultat.signalements.filter((x) => x.nouveau)) {
      await logHistory("create", "signalement", s.id, `Signalement créé par contrôle : ${s.titre} (${s.gravite})`, auth.userId);
    }

    return NextResponse.json(
      { inspection: resultat.inspection, signalements: resultat.signalements },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error, "POST /api/inspections", "Erreur lors de l'enregistrement du contrôle");
  }
}
