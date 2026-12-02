import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { signerUrlsStockage } from "@/lib/storage";
import { logHistory } from "@/lib/history";
import { nomComplet } from "@/lib/format";
import {
  ApiError,
  handleApiError,
  idList,
  optId,
  parseId,
  readJsonObject,
  requireAdmin,
  requireAuth,
  requireWrite,
} from "@/lib/api";
import { lireChampsChauffeur, verifierTitulaire } from "@/lib/chauffeur-input";
import { changerTitulaireApprenti, changerTitulaireCamion } from "@/lib/affectations";
import { INSPECTION_SELECT, SIGNALEMENT_INCLUDE } from "@/lib/signalements";

export const dynamic = "force-dynamic";

// GET /api/chauffeurs/[id] - Récupérer un chauffeur par ID
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const { id } = await params;
    const chauffeurId = parseId(id);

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
        // 20 derniers voyages comme conducteur (vue légère)
        voyages: {
          orderBy: { dateDebut: "desc" },
          take: 20,
          select: {
            id: true,
            numeroVoyage: true,
            destination: true,
            statut: true,
            dateDebut: true,
            dateFin: true,
            camion: { select: { id: true, immatriculation: true } },
          },
        },
        voyagesApprenti: {
          orderBy: { dateDebut: "desc" },
          take: 20,
          select: {
            id: true,
            numeroVoyage: true,
            destination: true,
            statut: true,
            dateDebut: true,
            dateFin: true,
            camion: { select: { id: true, immatriculation: true } },
            chauffeur: { select: { id: true, nom: true, prenom: true } },
          },
        },
        // Historique des affectations (camion comme titulaire, titulaire comme apprenti)
        affectations: {
          orderBy: [{ debut: "desc" }, { id: "desc" }],
          take: 50,
          include: {
            camion: { select: { id: true, immatriculation: true } },
            titulaire: { select: { id: true, nom: true, prenom: true } },
          },
        },
        inspections: {
          orderBy: [{ date: "desc" }, { id: "desc" }],
          take: 20,
          select: INSPECTION_SELECT,
        },
        signalements: {
          orderBy: [{ dateSignalement: "desc" }, { id: "desc" }],
          take: 50,
          include: SIGNALEMENT_INCLUDE,
        },
      },
    });

    if (!chauffeur) {
      return NextResponse.json(
        { error: "Chauffeur non trouvé" },
        { status: 404 }
      );
    }

    return NextResponse.json(await signerUrlsStockage(chauffeur));
  } catch (error) {
    return handleApiError(error, "GET /api/chauffeurs/[id]", "Erreur lors de la récupération du chauffeur");
  }
}

// PUT /api/chauffeurs/[id] - Mettre à jour un chauffeur
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const { id } = await params;
    const chauffeurId = parseId(id);
    const body = await readJsonObject(request);

    const data = lireChampsChauffeur(body, false);
    const changeTitulaire = body.titulaireId !== undefined;
    const newTitulaireId = changeTitulaire ? optId(body.titulaireId, "Titulaire") : null;
    const changeCamion = body.camionId !== undefined;
    const camionId = changeCamion ? optId(body.camionId, "Camion") : null;
    const apprentiIds = Array.isArray(body.apprentiIds)
      ? idList(body.apprentiIds, "Apprentis").filter((a) => a !== chauffeurId)
      : null;

    const chauffeur = await prisma.$transaction(async (tx) => {
      const existant = await tx.chauffeur.findUnique({
        where: { id: chauffeurId },
        select: { id: true, titulaireId: true, camion: { select: { id: true } } },
      });
      if (!existant) throw new ApiError("Chauffeur non trouvé", 404);

      if (changeTitulaire) {
        if (newTitulaireId) await verifierTitulaire(tx, newTitulaireId, chauffeurId);
        data.titulaireId = newTitulaireId;
      }

      const updated = await tx.chauffeur.update({ where: { id: chauffeurId }, data });
      if (changeTitulaire && newTitulaireId !== existant.titulaireId) {
        await changerTitulaireApprenti(tx, chauffeurId, newTitulaireId, auth.userId, "Modification de la fiche chauffeur");
      }

      // Gestion de l'affectation du camion (un camion ↔ un titulaire)
      if (changeCamion && camionId !== (existant.camion?.id ?? null)) {
        await tx.camion.updateMany({
          where: { chauffeurId },
          data: { chauffeurId: null },
        });
        if (existant.camion) {
          await changerTitulaireCamion(tx, existant.camion.id, null, auth.userId, "Chauffeur retiré du camion");
        }
        if (camionId) {
          const camion = await tx.camion.findUnique({ where: { id: camionId }, select: { id: true } });
          if (!camion) throw new ApiError("Camion introuvable", 404);
          await tx.camion.update({ where: { id: camionId }, data: { chauffeurId } });
          await changerTitulaireCamion(tx, camionId, chauffeurId, auth.userId, "Modification de la fiche chauffeur");
        }
      }

      // Réconciliation de la liste des apprentis rattachés à ce titulaire.
      if (apprentiIds) {
        const avant = await tx.chauffeur.findMany({
          where: { OR: [{ titulaireId: chauffeurId }, { id: { in: apprentiIds } }] },
          select: { id: true, titulaireId: true },
        });
        await tx.chauffeur.updateMany({
          where: { titulaireId: chauffeurId, id: { notIn: apprentiIds } },
          data: { titulaireId: null },
        });
        if (apprentiIds.length > 0) {
          await tx.chauffeur.updateMany({
            where: { id: { in: apprentiIds } },
            data: { titulaireId: chauffeurId },
          });
        }
        for (const a of avant) {
          const garde = apprentiIds.includes(a.id);
          if (garde && a.titulaireId !== chauffeurId) {
            await changerTitulaireApprenti(tx, a.id, chauffeurId, auth.userId, "Rattachement depuis la fiche du titulaire");
          } else if (!garde && a.titulaireId === chauffeurId) {
            await changerTitulaireApprenti(tx, a.id, null, auth.userId, "Détaché depuis la fiche du titulaire");
          }
        }
      }
      return updated;
    });

    await logHistory("update", "chauffeur", chauffeur.id, `Modification du chauffeur ${nomComplet(chauffeur.prenom, chauffeur.nom)}`, auth.userId);

    return NextResponse.json(await signerUrlsStockage(chauffeur));
  } catch (error) {
    return handleApiError(error, "PUT /api/chauffeurs/[id]", "Erreur lors de la modification du chauffeur");
  }
}

// DELETE /api/chauffeurs/[id] - Supprimer un chauffeur (administrateur uniquement)
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdmin();
    if (auth instanceof NextResponse) return auth;

    const { id } = await params;
    const chauffeurId = parseId(id);

    const chauffeurToDelete = await prisma.chauffeur.findUnique({
      where: { id: chauffeurId },
      select: {
        nom: true,
        prenom: true,
        _count: { select: { voyages: true, voyagesApprenti: true } },
      },
    });
    if (!chauffeurToDelete) {
      return NextResponse.json({ error: "Chauffeur non trouvé" }, { status: 404 });
    }

    const actifs = await prisma.voyage.count({
      where: {
        statut: "EN_COURS",
        OR: [{ chauffeurId }, { apprentis: { some: { id: chauffeurId } } }],
      },
    });
    if (actifs > 0) {
      return NextResponse.json(
        { error: "Suppression impossible : ce chauffeur est affecté à un voyage en cours." },
        { status: 409 }
      );
    }
    if (chauffeurToDelete._count.voyages + chauffeurToDelete._count.voyagesApprenti > 0) {
      return NextResponse.json(
        {
          error:
            "Suppression impossible : ce chauffeur figure dans l'historique des voyages. Passez-le plutôt au statut « Inactif ».",
        },
        { status: 409 }
      );
    }

    await prisma.$transaction([
      prisma.camion.updateMany({ where: { chauffeurId }, data: { chauffeurId: null } }),
      prisma.chauffeur.delete({ where: { id: chauffeurId } }),
    ]);

    await logHistory("delete", "chauffeur", chauffeurId, `Suppression du chauffeur ${nomComplet(chauffeurToDelete.prenom, chauffeurToDelete.nom)}`, auth.userId);

    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/chauffeurs/[id]", "Erreur lors de la suppression du chauffeur");
  }
}
