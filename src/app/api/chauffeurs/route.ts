import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { logHistory } from "@/lib/history";
import { nomComplet } from "@/lib/format";
import {
  ApiError,
  handleApiError,
  idList,
  optId,
  queryFilter,
  readJsonObject,
  requireAuth,
  requireWrite,
} from "@/lib/api";
import { lireChampsChauffeur, verifierTitulaire } from "@/lib/chauffeur-input";
import { changerTitulaireApprenti, changerTitulaireCamion } from "@/lib/affectations";

export const dynamic = "force-dynamic";

// GET /api/chauffeurs - Liste tous les chauffeurs
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const search = queryFilter(searchParams.get("search"));
    const statut = queryFilter(searchParams.get("statut"));

    const where: Prisma.ChauffeurWhereInput = {};
    if (statut) where.statut = statut;
    if (search) {
      where.OR = [
        { nom: { contains: search, mode: "insensitive" } },
        { prenom: { contains: search, mode: "insensitive" } },
      ];
    }

    const chauffeurs = await prisma.chauffeur.findMany({
      where,
      include: {
        camion: {
          select: { id: true, immatriculation: true, marque: true, modele: true },
        },
        titulaire: { select: { id: true, nom: true, prenom: true } },
        apprentis: { select: { id: true, nom: true, prenom: true } },
        voyagesApprenti: {
          where: { statut: "EN_COURS" },
          select: { id: true, numeroVoyage: true },
        },
        // Voyages en cours où il est conducteur (additif)
        voyages: {
          where: { statut: "EN_COURS" },
          select: { id: true, numeroVoyage: true, destination: true },
        },
      },
      orderBy: { nom: "asc" },
    });

    return NextResponse.json(chauffeurs);
  } catch (error) {
    return handleApiError(error, "GET /api/chauffeurs", "Erreur lors de la récupération des chauffeurs");
  }
}

// POST /api/chauffeurs - Créer un chauffeur
export async function POST(request: NextRequest) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const body = await readJsonObject(request);
    const data = lireChampsChauffeur(body, false);
    const titulaireId = optId(body.titulaireId, "Titulaire");
    const camionId = optId(body.camionId, "Camion");
    const apprentiIds = idList(body.apprentiIds, "Apprentis");

    const chauffeur = await prisma.$transaction(async (tx) => {
      if (titulaireId) await verifierTitulaire(tx, titulaireId, null);

      const created = await tx.chauffeur.create({
        data: { ...(data as Prisma.ChauffeurUncheckedCreateInput), titulaireId },
      });
      // Historique des affectations (apprenti / titulaire, titulaire / camion).
      if (titulaireId) await changerTitulaireApprenti(tx, created.id, titulaireId, auth.userId, "Création du chauffeur");

      // Si un camionId est fourni, lier ce camion au nouveau chauffeur (comme titulaire)
      if (camionId) {
        const camion = await tx.camion.findUnique({ where: { id: camionId }, select: { id: true } });
        if (!camion) throw new ApiError("Camion introuvable", 404);
        await tx.camion.update({ where: { id: camionId }, data: { chauffeurId: created.id } });
        await changerTitulaireCamion(tx, camionId, created.id, auth.userId, "Création du chauffeur");
      }

      // Rattacher directement des apprentis à ce nouveau titulaire, le cas échéant
      if (apprentiIds.length > 0) {
        await tx.chauffeur.updateMany({
          where: { id: { in: apprentiIds } },
          data: { titulaireId: created.id },
        });
        for (const apprentiId of apprentiIds) {
          await changerTitulaireApprenti(tx, apprentiId, created.id, auth.userId, "Rattachement au nouveau titulaire");
        }
      }
      return created;
    });

    await logHistory("create", "chauffeur", chauffeur.id, `Création du chauffeur ${nomComplet(chauffeur.prenom, chauffeur.nom)}`, auth.userId);

    return NextResponse.json(chauffeur, { status: 201 });
  } catch (error) {
    return handleApiError(error, "POST /api/chauffeurs", "Erreur lors de la création du chauffeur");
  }
}
