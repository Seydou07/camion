/**
 * GET    /api/stock/articles/[id] — fiche article + 100 derniers mouvements.
 * PUT    /api/stock/articles/[id] — mise à jour des informations (pas du stock :
 *        la quantité ne change que par un mouvement).
 * DELETE /api/stock/articles/[id] — suppression si aucun mouvement, sinon
 *        désactivation (l'historique est conservé).
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import {
  handleApiError,
  optEnum,
  optNumber,
  optString,
  parseId,
  readJsonObject,
  reqString,
  requireAuth,
  requireWrite,
} from "@/lib/api";
import { CATEGORIES_STOCK, UNITES_STOCK, etatStock } from "@/lib/stock";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, { params }: Params) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;
    const id = parseId((await params).id, "Article");

    const article = await prisma.articleStock.findUnique({
      where: { id },
      include: {
        mouvements: {
          orderBy: [{ date: "desc" }, { id: "desc" }],
          take: 100,
          include: {
            camion: { select: { id: true, immatriculation: true } },
            reparation: { select: { id: true, reference: true, type: true } },
          },
        },
      },
    });
    if (!article) return NextResponse.json({ error: "Article introuvable" }, { status: 404 });

    const userIds = [...new Set(article.mouvements.map((m) => m.utilisateurId).filter((v): v is number => v !== null))];
    const users = userIds.length
      ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } })
      : [];
    const noms = new Map(users.map((u) => [u.id, u.name]));

    return NextResponse.json({
      ...article,
      valeur: Math.round(article.quantite * article.coutMoyen),
      etat: etatStock(article.quantite, article.seuilAlerte),
      mouvements: article.mouvements.map((m) => ({
        ...m,
        utilisateur: m.utilisateurId ? { id: m.utilisateurId, name: noms.get(m.utilisateurId) ?? "—" } : null,
      })),
    });
  } catch (error) {
    return handleApiError(error, "GET /api/stock/articles/[id]", "Erreur lors du chargement de l'article");
  }
}

export async function PUT(request: NextRequest, { params }: Params) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;
    const id = parseId((await params).id, "Article");
    const body = await readJsonObject(request);

    const data: Parameters<typeof prisma.articleStock.update>[0]["data"] = {};
    if (body.reference !== undefined) data.reference = reqString(body.reference, "Référence", 60).toUpperCase().replace(/\s+/g, "-");
    if (body.designation !== undefined) data.designation = reqString(body.designation, "Désignation", 160);
    if (body.categorie !== undefined) data.categorie = optEnum(body.categorie, CATEGORIES_STOCK, "Catégorie", "autre");
    if (body.unite !== undefined) data.unite = optEnum(body.unite, UNITES_STOCK, "Unité", "piece");
    if (body.seuilAlerte !== undefined) data.seuilAlerte = optNumber(body.seuilAlerte, "Seuil d'alerte", { min: 0, max: 1_000_000 }) ?? 0;
    if (body.emplacement !== undefined) data.emplacement = optString(body.emplacement, 80);
    if (body.fournisseur !== undefined) data.fournisseur = optString(body.fournisseur, 120);
    if (body.notes !== undefined) data.notes = optString(body.notes, 2000);
    if (body.actif !== undefined) data.actif = body.actif === true || body.actif === "true";

    const article = await prisma.articleStock.update({ where: { id }, data });
    await logHistory("update", "stock", id, `Modification de l'article ${article.reference} — ${article.designation}`, auth.userId);
    return NextResponse.json(article);
  } catch (error) {
    return handleApiError(error, "PUT /api/stock/articles/[id]", "Erreur lors de la modification de l'article");
  }
}

export async function DELETE(_request: NextRequest, { params }: Params) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;
    const id = parseId((await params).id, "Article");

    const article = await prisma.articleStock.findUnique({
      where: { id },
      select: { reference: true, designation: true, _count: { select: { mouvements: true, piecesChangees: true } } },
    });
    if (!article) return NextResponse.json({ error: "Article introuvable" }, { status: 404 });

    if (article._count.mouvements > 0 || article._count.piecesChangees > 0) {
      await prisma.articleStock.update({ where: { id }, data: { actif: false } });
      await logHistory("update", "stock", id, `Désactivation de l'article ${article.reference} (historique conservé)`, auth.userId);
      return NextResponse.json({ success: true, desactive: true });
    }

    await prisma.articleStock.delete({ where: { id } });
    await logHistory("delete", "stock", id, `Suppression de l'article ${article.reference} — ${article.designation}`, auth.userId);
    return NextResponse.json({ success: true, desactive: false });
  } catch (error) {
    return handleApiError(error, "DELETE /api/stock/articles/[id]", "Erreur lors de la suppression de l'article");
  }
}
