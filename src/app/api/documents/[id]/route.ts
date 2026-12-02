import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseStorageRef, signerUrlsStockage, supprimerFichier } from "@/lib/storage";
import { logHistory } from "@/lib/history";
import type { Prisma } from "@prisma/client";
import {
  handleApiError,
  optDate,
  optString,
  parseId,
  readJsonObject,
  requireRoles,
  requireWrite,
} from "@/lib/api";
import { ROLES } from "@/lib/rbac";

export const dynamic = "force-dynamic";

// GET /api/documents/[id]
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireRoles(ROLES.WRITE);
    if (auth instanceof NextResponse) return auth;

    const { id: idParam } = await params;
    const id = parseId(idParam);

    const document = await prisma.document.findUnique({ where: { id } });
    if (!document) {
      return NextResponse.json({ error: "Document introuvable" }, { status: 404 });
    }

    return NextResponse.json(await signerUrlsStockage(document));
  } catch (error) {
    return handleApiError(error, "GET /api/documents/[id]", "Erreur lors de la récupération du document");
  }
}

// PUT /api/documents/[id] - édition métadonnées ou archivage/restauration
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const { id: idParam } = await params;
    const id = parseId(idParam);

    const body = await readJsonObject(request);

    // Actions spéciales
    if (body.action === "archiver" || body.action === "restaurer") {
      const statut = body.action === "archiver" ? "archive" : "actif";

      if (body.action === "restaurer") {
        // Un seul document actif par type/entité : archive les autres
        const current = await prisma.document.findUnique({ where: { id } });
        if (!current) {
          return NextResponse.json({ error: "Document introuvable" }, { status: 404 });
        }
        // Un seul document actif par type/entité (jamais pour entiteId null).
        if (current.entiteId !== null && current.type !== "autre") await prisma.document.updateMany({
          where: {
            type: current.type,
            categorie: current.categorie,
            entiteType: current.entiteType,
            entiteId: current.entiteId,
            statut: "actif",
            id: { not: id },
          },
          data: { statut: "archive" },
        });
      }

      const document = await prisma.document.update({
        where: { id },
        data: { statut },
      });

      await logHistory(
        "update",
        "document",
        id,
        `Document « ${document.nom} » ${body.action === "archiver" ? "archivé" : "restauré"}`,
        auth.userId
      );

      return NextResponse.json(await signerUrlsStockage(document));
    }

    // Édition des métadonnées
    const data: Prisma.DocumentUpdateInput = {};
    if (body.nom !== undefined) {
      const nom = optString(body.nom, 200);
      if (!nom) return NextResponse.json({ error: "Le nom est obligatoire" }, { status: 400 });
      data.nom = nom;
    }
    if (body.reference !== undefined) data.reference = optString(body.reference, 100);
    if (body.dateExpiration !== undefined)
      data.dateExpiration = optDate(body.dateExpiration, "Date d'expiration");
    if (body.notes !== undefined) data.notes = optString(body.notes, 5000);

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: "Aucune donnée à mettre à jour" }, { status: 400 });
    }

    const document = await prisma.document.update({ where: { id }, data });

    await logHistory("update", "document", id, `Document « ${document.nom} » modifié`, auth.userId);

    return NextResponse.json(await signerUrlsStockage(document));
  } catch (error) {
    return handleApiError(error, "PUT /api/documents/[id]", "Erreur lors de la mise à jour du document");
  }
}

// DELETE /api/documents/[id] - supprime le document ET son fichier dans le stockage
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const { id: idParam } = await params;
    const id = parseId(idParam);

    const document = await prisma.document.delete({
      where: { id },
      select: { nom: true, cheminFichier: true },
    });

    // Fichier supprimé après la ligne en base (une erreur de stockage n'annule pas la suppression).
    const ref = parseStorageRef(document.cheminFichier);
    if (ref && ref.bucket === "documents") {
      // Le fichier peut être partagé par une autre ligne (ex. reçus réutilisés) : on vérifie.
      const autres = await prisma.document.count({ where: { cheminFichier: document.cheminFichier } });
      if (autres === 0) await supprimerFichier(ref);
    }

    await logHistory("delete", "document", id, `Document « ${document.nom} » supprimé`, auth.userId);

    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/documents/[id]", "Erreur lors de la suppression du document");
  }
}
