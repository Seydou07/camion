import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logHistory, checkRole } from "@/lib/history";
import { canWrite } from "@/lib/rbac";

// GET /api/chauffeurs - Liste tous les chauffeurs
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search");
    const statut = searchParams.get("statut");

    const where: any = {};

    if (statut && statut !== "tous") {
      where.statut = statut;
    }

    if (search) {
      where.OR = [
        { nom: { contains: search } },
        { prenom: { contains: search } },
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
      },
      orderBy: { nom: "asc" },
    });

    return NextResponse.json(chauffeurs);
  } catch (error) {
    console.error("Erreur GET /api/chauffeurs:", error);
    return NextResponse.json(
      { error: "Erreur lors de la récupération des chauffeurs" },
      { status: 500 }
    );
  }
}

// POST /api/chauffeurs - Créer un chauffeur
export async function POST(request: NextRequest) {
  try {
    const canEdit = await canWrite();
    if (!canEdit) {
      return NextResponse.json({ error: "Non autorisé : opération réservée aux administrateurs et gestionnaires" }, { status: 403 });
    }

    const { authorized } = await checkRole();
    if (!authorized) {
      return NextResponse.json(
        { error: "Non autorisé" },
        { status: 401 }
      );
    }

    const body = await request.json();

    if (!body.nom) {
      return NextResponse.json(
        { error: "Le nom est obligatoire" },
        { status: 400 }
      );
    }

    const titulaireId =
      body.titulaireId && body.titulaireId !== "aucun" ? parseInt(body.titulaireId) : null;

    const chauffeur = await prisma.chauffeur.create({
      data: {
        nom: body.nom,
        prenom: body.prenom || null,
        telephone: body.telephone || null,
        numeroPermis: body.numeroPermis || null,
        statut: body.statut || "actif",
        numeroCnib: body.numeroCnib || null,
        dateExpirationCnib: body.dateExpirationCnib ? new Date(body.dateExpirationCnib) : null,
        estApprenti: Boolean(body.estApprenti),
        titulaireId,
      },
    });

    // Si un camionId est fourni, lier ce camion au nouveau chauffeur (comme titulaire)
    if (body.camionId) {
      const cid = parseInt(body.camionId);
      await prisma.camion.update({
        where: { id: cid },
        data: { chauffeurId: chauffeur.id },
      });
    }

    // Rattacher directement des apprentis à ce nouveau titulaire, le cas échéant
    if (Array.isArray(body.apprentiIds) && body.apprentiIds.length > 0) {
      const ids = body.apprentiIds
        .map((v: string | number) => parseInt(String(v)))
        .filter((v: number) => !isNaN(v) && v !== chauffeur.id);
      if (ids.length > 0) {
        await prisma.chauffeur.updateMany({
          where: { id: { in: ids } },
          data: { titulaireId: chauffeur.id },
        });
      }
    }

    await logHistory("create", "chauffeur", chauffeur.id, `Création du chauffeur ${body.prenom || ''} ${body.nom}`);

    return NextResponse.json(chauffeur, { status: 201 });
  } catch (error) {
    console.error("Erreur POST /api/chauffeurs:", error);
    return NextResponse.json(
      { error: "Erreur lors de la création du chauffeur" },
      { status: 500 }
    );
  }
}
