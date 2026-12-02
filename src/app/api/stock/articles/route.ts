/**
 * GET  /api/stock/articles — liste des articles avec indicateurs.
 *   Query : search, categorie, etat (rupture | bas | ok), actif (true | false | tous)
 *   Réponse : Array<ArticleStock & { valeur: number; etat: "rupture"|"bas"|"ok";
 *             sortiesMois: number; derniereEntree: string | null }>
 * POST /api/stock/articles — création (admin / gestionnaire).
 *   Corps : reference, designation, categorie, unite, seuilAlerte, emplacement,
 *           fournisseur, notes, stockInitial?, prixInitial?
 *   Le stock initial éventuel est enregistré comme une ENTREE (traçabilité).
 */
import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import {
  handleApiError,
  optEnum,
  optNumber,
  optString,
  queryFilter,
  readJsonObject,
  reqString,
  requireAuth,
  requireWrite,
} from "@/lib/api";
import { CATEGORIES_STOCK, UNITES_STOCK, enregistrerMouvementStock, etatStock } from "@/lib/stock";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const search = queryFilter(searchParams.get("search"));
    const categorie = queryFilter(searchParams.get("categorie"));
    const etat = queryFilter(searchParams.get("etat"));
    const actif = searchParams.get("actif") ?? "true";

    const where: Prisma.ArticleStockWhereInput = {};
    if (actif === "true") where.actif = true;
    else if (actif === "false") where.actif = false;
    if (categorie) where.categorie = categorie;
    if (search) {
      where.OR = [
        { reference: { contains: search, mode: "insensitive" } },
        { designation: { contains: search, mode: "insensitive" } },
        { fournisseur: { contains: search, mode: "insensitive" } },
        { emplacement: { contains: search, mode: "insensitive" } },
      ];
    }

    const debutMois = new Date();
    debutMois.setDate(1);
    debutMois.setHours(0, 0, 0, 0);

    const [articles, sorties, entrees] = await Promise.all([
      prisma.articleStock.findMany({ where, orderBy: { designation: "asc" } }),
      prisma.mouvementStock.groupBy({
        by: ["articleId"],
        where: { type: "SORTIE", date: { gte: debutMois } },
        _sum: { quantite: true },
      }),
      prisma.mouvementStock.groupBy({
        by: ["articleId"],
        where: { type: "ENTREE" },
        _max: { date: true },
      }),
    ]);

    const sortiesParArticle = new Map(sorties.map((s) => [s.articleId, Math.abs(s._sum.quantite ?? 0)]));
    const derniereEntree = new Map(entrees.map((e) => [e.articleId, e._max.date]));

    const resultat = articles
      .map((a) => ({
        ...a,
        valeur: Math.round(a.quantite * a.coutMoyen),
        etat: etatStock(a.quantite, a.seuilAlerte),
        sortiesMois: sortiesParArticle.get(a.id) ?? 0,
        derniereEntree: derniereEntree.get(a.id) ?? null,
      }))
      .filter((a) => !etat || a.etat === etat);

    return NextResponse.json(resultat);
  } catch (error) {
    return handleApiError(error, "GET /api/stock/articles", "Erreur lors du chargement du stock");
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const body = await readJsonObject(request);
    const reference = reqString(body.reference, "Référence", 60).toUpperCase().replace(/\s+/g, "-");
    const stockInitial = optNumber(body.stockInitial, "Stock initial", { min: 0, max: 1_000_000 }) ?? 0;
    const prixInitial = optNumber(body.prixInitial, "Prix unitaire", { min: 0, max: 1_000_000_000 }) ?? 0;

    const article = await prisma.$transaction(async (tx) => {
      const cree = await tx.articleStock.create({
        data: {
          reference,
          designation: reqString(body.designation, "Désignation", 160),
          categorie: optEnum(body.categorie, CATEGORIES_STOCK, "Catégorie", "autre"),
          unite: optEnum(body.unite, UNITES_STOCK, "Unité", "piece"),
          seuilAlerte: optNumber(body.seuilAlerte, "Seuil d'alerte", { min: 0, max: 1_000_000 }) ?? 0,
          emplacement: optString(body.emplacement, 80),
          fournisseur: optString(body.fournisseur, 120),
          notes: optString(body.notes, 2000),
        },
      });
      if (stockInitial > 0) {
        await enregistrerMouvementStock(tx, {
          articleId: cree.id,
          type: "ENTREE",
          quantite: stockInitial,
          prixUnitaire: prixInitial,
          commentaire: "Stock initial",
          utilisateurId: auth.userId,
        });
      }
      return tx.articleStock.findUniqueOrThrow({ where: { id: cree.id } });
    });

    await logHistory("create", "stock", article.id, `Création de l'article ${article.reference} — ${article.designation}`, auth.userId);
    return NextResponse.json(article, { status: 201 });
  } catch (error) {
    return handleApiError(error, "POST /api/stock/articles", "Erreur lors de la création de l'article");
  }
}
