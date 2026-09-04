import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import { canWrite, hasRole } from "@/lib/rbac";

// GET /api/documents/[id]
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const permitted = await hasRole(["admin", "gestionnaire"]);
    if (!permitted.ok) {
      return NextResponse.json({ error: "Non autorisé" }, { status: 403 });
    }

    const { id: idParam } = await params;
    const id = parseInt(idParam);
    if (isNaN(id)) {
      return NextResponse.json({ error: "ID invalide" }, { status: 400 });
    }

    const document = await prisma.document.findUnique({ where: { id } });
    if (!document) {
      return NextResponse.json({ error: "Document introuvable" }, { status: 404 });
    }

    return NextResponse.json(document);
  } catch (error) {
    console.error("Erreur GET /api/documents/[id]:", error);
    return NextResponse.json(
      { error: "Erreur lors de la récupération du document" },
      { status: 500 }
    );
  }
}

// PUT /api/documents/[id] - édition métadonnées ou archivage/restauration
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const canEdit = await canWrite();
    if (!canEdit) {
      return NextResponse.json({ error: "Non autorisé : opération réservée aux administrateurs et gestionnaires" }, { status: 403 });
    }

    const { id: idParam } = await params;
    const id = parseInt(idParam);
    if (isNaN(id)) {
      return NextResponse.json({ error: "ID invalide" }, { status: 400 });
    }

    const body = await request.json();

    // Actions spéciales
    if (body.action === "archiver" || body.action === "restaurer") {
      const statut = body.action === "archiver" ? "archive" : "actif";

      if (body.action === "restaurer") {
        // Un seul document actif par type/entité : archive les autres
        const current = await prisma.document.findUnique({ where: { id } });
        if (!current) {
          return NextResponse.json({ error: "Document introuvable" }, { status: 404 });
        }
        await prisma.document.updateMany({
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
        `Document « ${document.nom} » ${body.action === "archiver" ? "archivé" : "restauré"}`
      );

      return NextResponse.json(document);
    }

    // Édition des métadonnées
    const data: Record<string, unknown> = {};
    if (body.nom !== undefined) data.nom = String(body.nom).trim();
    if (body.reference !== undefined) data.reference = body.reference || null;
    if (body.dateExpiration !== undefined)
      data.dateExpiration = body.dateExpiration ? new Date(body.dateExpiration) : null;
    if (body.notes !== undefined) data.notes = body.notes || null;

    if (!data.nom && Object.keys(data).length === 0) {
      return NextResponse.json({ error: "Aucune donnée à mettre à jour" }, { status: 400 });
    }

    const document = await prisma.document.update({ where: { id }, data });

    await logHistory("update", "document", id, `Document « ${document.nom} » modifié`);

    return NextResponse.json(document);
  } catch (error) {
    console.error("Erreur PUT /api/documents/[id]:", error);
    return NextResponse.json(
      { error: "Erreur lors de la mise à jour du document" },
      { status: 500 }
    );
  }
}
