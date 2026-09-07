import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logHistory, checkRole } from "@/lib/history";
import { canWrite } from "@/lib/rbac";

// GET /api/chauffeurs/[id] - Récupérer un chauffeur par ID
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const chauffeurId = parseInt(id);

    const chauffeur = await prisma.chauffeur.findUnique({
      where: { id: chauffeurId },
      include: {
        camion: true,
        titulaire: { select: { id: true, nom: true, prenom: true } },
        apprentis: { select: { id: true, nom: true, prenom: true } },
        carburants: {
          orderBy: { createdAt: "desc" },
          take: 10,
        },
      },
    });

    if (!chauffeur) {
      return NextResponse.json(
        { error: "Chauffeur non trouvé" },
        { status: 404 }
      );
    }

    return NextResponse.json(chauffeur);
  } catch (error) {
    console.error("Erreur GET /api/chauffeurs/[id]:", error);
    return NextResponse.json(
      { error: "Erreur lors de la récupération du chauffeur" },
      { status: 500 }
    );
  }
}

// PUT /api/chauffeurs/[id] - Mettre à jour un chauffeur
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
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

    const { id } = await params;
    const chauffeurId = parseInt(id);
    const body = await request.json();

    if (!body.nom) {
      return NextResponse.json(
        { error: "Le nom est obligatoire" },
        { status: 400 }
      );
    }

    // Un chauffeur en cours d'édition ne peut pas se désigner lui-même comme titulaire
    const newTitulaireId =
      body.titulaireId !== undefined
        ? body.titulaireId && body.titulaireId !== "aucun"
          ? parseInt(body.titulaireId)
          : null
        : undefined;
    if (newTitulaireId === chauffeurId) {
      return NextResponse.json(
        { error: "Un chauffeur ne peut pas être son propre titulaire" },
        { status: 400 }
      );
    }

    // Mise à jour de base
    const chauffeur = await prisma.chauffeur.update({
      where: { id: chauffeurId },
      data: {
        nom: body.nom,
        prenom: body.prenom || null,
        telephone: body.telephone || null,
        numeroPermis: body.numeroPermis || null,
        statut: body.statut || "actif",
        numeroCnib: body.numeroCnib || null,
        dateExpirationCnib: body.dateExpirationCnib ? new Date(body.dateExpirationCnib) : null,
        estApprenti: body.estApprenti !== undefined ? Boolean(body.estApprenti) : undefined,
        titulaireId: newTitulaireId,
      },
    });

    // Gestion de l'affectation du camion
    if (body.camionId !== undefined) {
      // 1. Dissocier le camion actuel de ce chauffeur
      await prisma.camion.updateMany({
        where: { chauffeurId: chauffeurId },
        data: { chauffeurId: null },
      });

      if (body.camionId && body.camionId !== "aucun") {
        const cid = parseInt(body.camionId);

        // 2. Dissocier le chauffeur éventuellement lié à ce camion
        await prisma.camion.updateMany({
          where: { chauffeurId: { not: null }, id: cid },
          data: { chauffeurId: null },
        });

        // 3. Associer le chauffeur au nouveau camion
        await prisma.camion.update({
          where: { id: cid },
          data: { chauffeurId: chauffeurId },
        });
      }
    }

    // Gestion de la liste des apprentis rattachés à ce titulaire (plusieurs possibles) :
    // on réconcilie la liste envoyée avec celle actuellement en base.
    if (Array.isArray(body.apprentiIds)) {
      const nouvelleListe: number[] = body.apprentiIds
        .map((v: string | number) => parseInt(String(v)))
        .filter((v: number) => !isNaN(v) && v !== chauffeurId);

      const actuels = await prisma.chauffeur.findMany({
        where: { titulaireId: chauffeurId },
        select: { id: true },
      });
      const actuelsIds = actuels.map((a) => a.id);

      const aRetirer = actuelsIds.filter((aId) => !nouvelleListe.includes(aId));
      const aAjouter = nouvelleListe.filter((aId) => !actuelsIds.includes(aId));

      if (aRetirer.length > 0) {
        await prisma.chauffeur.updateMany({
          where: { id: { in: aRetirer }, titulaireId: chauffeurId },
          data: { titulaireId: null },
        });
      }
      if (aAjouter.length > 0) {
        await prisma.chauffeur.updateMany({
          where: { id: { in: aAjouter } },
          data: { titulaireId: chauffeurId },
        });
      }
    }

    await logHistory("update", "chauffeur", chauffeur.id, `Modification du chauffeur ${body.prenom || ''} ${body.nom}`);

    return NextResponse.json(chauffeur);
  } catch (error) {
    console.error("Erreur PUT /api/chauffeurs/[id]:", error);
    return NextResponse.json(
      { error: "Erreur lors de la modification du chauffeur" },
      { status: 500 }
    );
  }
}

// DELETE /api/chauffeurs/[id] - Supprimer un chauffeur
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const canEdit = await canWrite();
    if (!canEdit) {
      return NextResponse.json({ error: "Non autorisé : opération réservée aux administrateurs et gestionnaires" }, { status: 403 });
    }

    const { authorized } = await checkRole("admin");
    if (!authorized) {
      return NextResponse.json(
        { error: "Seul un administrateur peut supprimer des chauffeurs" },
        { status: 403 }
      );
    }

    const { id } = await params;
    const chauffeurId = parseInt(id);

    const chauffeurToDelete = await prisma.chauffeur.findUnique({
      where: { id: chauffeurId }
    });

    // Supprimer le lien dans la table camions avant de supprimer le chauffeur
    await prisma.camion.updateMany({
      where: { chauffeurId: chauffeurId },
      data: { chauffeurId: null },
    });

    await prisma.chauffeur.delete({
      where: { id: chauffeurId },
    });

    await logHistory("delete", "chauffeur", chauffeurId, `Suppression du chauffeur ${chauffeurToDelete?.prenom || ''} ${chauffeurToDelete?.nom}`);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Erreur DELETE /api/chauffeurs/[id]:", error);
    return NextResponse.json(
      { error: "Erreur lors de la suppression du chauffeur" },
      { status: 500 }
    );
  }
}
