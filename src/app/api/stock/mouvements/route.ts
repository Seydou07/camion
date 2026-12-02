/**
 * GET  /api/stock/mouvements — journal des mouvements.
 *   Query : articleId, camionId, type (ENTREE | SORTIE | INVENTAIRE), du, au (ISO), limit (≤ 500, défaut 200)
 *   Réponse : Array<MouvementStock & { article: {id, reference, designation, unite},
 *             camion: {id, immatriculation} | null, utilisateur: {id, name} | null }>
 * POST /api/stock/mouvements — entrée, sortie ou correction d'inventaire.
 *   Corps : articleId, type, quantite, prixUnitaire? (ENTREE), date?, camionId? (SORTIE),
 *           fournisseur?, pieceJustificative?, commentaire?
 */
import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import {
  ApiError,
  handleApiError,
  optDate,
  optId,
  optNumber,
  optString,
  queryFilter,
  readJsonObject,
  reqNumber,
  requireAuth,
  requireWrite,
} from "@/lib/api";
import { TYPES_MOUVEMENT_STOCK, enregistrerMouvementStock, type TypeMouvementStock } from "@/lib/stock";

export const dynamic = "force-dynamic";

const LIBELLES: Record<TypeMouvementStock, string> = {
  ENTREE: "Entrée en stock",
  SORTIE: "Sortie de stock",
  INVENTAIRE: "Correction d'inventaire",
};

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const where: Prisma.MouvementStockWhereInput = {};
    const articleId = optId(searchParams.get("articleId"), "Article");
    const camionId = optId(searchParams.get("camionId"), "Camion");
    const type = queryFilter(searchParams.get("type"));
    const du = optDate(searchParams.get("du"), "Date de début");
    const au = optDate(searchParams.get("au"), "Date de fin");
    const limit = Math.min(Math.max(Number(searchParams.get("limit")) || 200, 1), 500);

    if (articleId) where.articleId = articleId;
    if (camionId) where.camionId = camionId;
    if (type) {
      if (!(TYPES_MOUVEMENT_STOCK as readonly string[]).includes(type)) throw new ApiError("Type de mouvement invalide");
      where.type = type;
    }
    if (du || au) where.date = { ...(du ? { gte: du } : {}), ...(au ? { lte: au } : {}) };

    const mouvements = await prisma.mouvementStock.findMany({
      where,
      orderBy: [{ date: "desc" }, { id: "desc" }],
      take: limit,
      include: {
        article: { select: { id: true, reference: true, designation: true, unite: true } },
        camion: { select: { id: true, immatriculation: true } },
        reparation: { select: { id: true, reference: true } },
      },
    });

    const userIds = [...new Set(mouvements.map((m) => m.utilisateurId).filter((v): v is number => v !== null))];
    const users = userIds.length
      ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } })
      : [];
    const noms = new Map(users.map((u) => [u.id, u.name]));

    return NextResponse.json(
      mouvements.map((m) => ({
        ...m,
        utilisateur: m.utilisateurId ? { id: m.utilisateurId, name: noms.get(m.utilisateurId) ?? "—" } : null,
      }))
    );
  } catch (error) {
    return handleApiError(error, "GET /api/stock/mouvements", "Erreur lors du chargement des mouvements");
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const body = await readJsonObject(request);
    const articleId = optId(body.articleId, "Article");
    if (!articleId) throw new ApiError("Article obligatoire");
    const type = body.type as TypeMouvementStock;
    if (!TYPES_MOUVEMENT_STOCK.includes(type)) throw new ApiError("Type de mouvement invalide");

    const date = optDate(body.date, "Date");
    if (date && date.getTime() > Date.now() + 5 * 60_000) throw new ApiError("La date ne peut pas être dans le futur");

    const camionId = type === "SORTIE" ? optId(body.camionId, "Camion") : null;
    if (camionId) {
      const existe = await prisma.camion.findUnique({ where: { id: camionId }, select: { id: true } });
      if (!existe) throw new ApiError("Camion introuvable", 404);
    }

    const mouvement = await prisma.$transaction((tx) =>
      enregistrerMouvementStock(tx, {
        articleId,
        type,
        quantite: reqNumber(body.quantite, "Quantité", { min: 0, max: 1_000_000 }),
        prixUnitaire: type === "ENTREE" ? optNumber(body.prixUnitaire, "Prix unitaire", { min: 0, max: 1_000_000_000 }) : null,
        date,
        camionId,
        fournisseur: type === "ENTREE" ? optString(body.fournisseur, 120) : null,
        pieceJustificative: optString(body.pieceJustificative, 80),
        commentaire: optString(body.commentaire, 1000),
        utilisateurId: auth.userId,
      })
    );

    const article = await prisma.articleStock.findUnique({
      where: { id: articleId },
      select: { reference: true, designation: true, unite: true },
    });
    await logHistory(
      "create",
      "stock",
      articleId,
      `${LIBELLES[type]} : ${Math.abs(mouvement.quantite).toLocaleString("fr-FR")} ${article?.unite ?? ""} de ${article?.reference ?? ""} — ${article?.designation ?? ""} (stock : ${mouvement.stockApres.toLocaleString("fr-FR")})`,
      auth.userId
    );

    return NextResponse.json(mouvement, { status: 201 });
  } catch (error) {
    return handleApiError(error, "POST /api/stock/mouvements", "Erreur lors de l'enregistrement du mouvement");
  }
}
