/**
 * Règles de gestion du stock de pièces.
 *
 * - Le stock d'un article n'est JAMAIS modifié directement : uniquement par un
 *   mouvement (ENTREE, SORTIE, INVENTAIRE), ce qui garantit la traçabilité.
 * - Valorisation au coût moyen pondéré (CMP) : recalculé à chaque entrée,
 *   inchangé par les sorties (qui sortent au CMP du moment).
 * - Une sortie ne peut pas rendre le stock négatif.
 * - La ligne de l'article est verrouillée (SELECT … FOR UPDATE) pendant le
 *   calcul : deux sorties simultanées ne peuvent pas consommer la même pièce.
 */
import type { Prisma } from "@prisma/client";
import { ApiError } from "./api";

export const CATEGORIES_STOCK = [
  "filtration",
  "lubrifiant",
  "pneumatique",
  "freinage",
  "electricite",
  "moteur",
  "transmission",
  "suspension",
  "carrosserie",
  "autre",
] as const;

export const UNITES_STOCK = ["piece", "litre", "kg", "jeu", "metre"] as const;

export const TYPES_MOUVEMENT_STOCK = ["ENTREE", "SORTIE", "INVENTAIRE"] as const;
export type TypeMouvementStock = (typeof TYPES_MOUVEMENT_STOCK)[number];

const EPSILON = 1e-9;

/** Arrondi à 3 décimales pour éviter les résidus de virgule flottante (0,30000000004). */
export function arrondiQuantite(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export interface MouvementStockInput {
  articleId: number;
  type: TypeMouvementStock;
  /** ENTREE / SORTIE : quantité positive. INVENTAIRE : quantité comptée (absolue). */
  quantite: number;
  /** ENTREE : prix d'achat unitaire. Ignoré pour SORTIE / INVENTAIRE (CMP). */
  prixUnitaire?: number | null;
  date?: Date | null;
  camionId?: number | null;
  reparationId?: number | null;
  fournisseur?: string | null;
  pieceJustificative?: string | null;
  commentaire?: string | null;
  utilisateurId?: number | null;
}

/**
 * Enregistre un mouvement et met à jour l'article, dans la transaction fournie.
 * Renvoie le mouvement créé.
 */
export async function enregistrerMouvementStock(tx: Prisma.TransactionClient, input: MouvementStockInput) {
  const lignes = await tx.$queryRaw<{ id: number; quantite: number; cout_moyen: number; actif: boolean; designation: string }[]>`
    SELECT id, quantite, cout_moyen, actif, designation FROM articles_stock WHERE id = ${input.articleId} FOR UPDATE
  `;
  const article = lignes[0];
  if (!article) throw new ApiError("Article de stock introuvable", 404);
  // Les retours liés à une réparation restent possibles sur un article désactivé.
  if (!article.actif && input.type !== "INVENTAIRE" && !input.reparationId) {
    throw new ApiError(`L'article « ${article.designation} » est désactivé`);
  }

  const stockActuel = Number(article.quantite);
  const coutActuel = Number(article.cout_moyen);
  let delta: number;
  let prixUnitaire = coutActuel;
  let nouveauCout = coutActuel;

  switch (input.type) {
    case "ENTREE": {
      if (!(input.quantite > 0)) throw new ApiError("La quantité reçue doit être supérieure à 0");
      const prix = input.prixUnitaire ?? 0;
      if (prix < 0) throw new ApiError("Le prix unitaire ne peut pas être négatif");
      delta = input.quantite;
      prixUnitaire = prix;
      const base = Math.max(stockActuel, 0);
      nouveauCout = base + delta > EPSILON ? (base * coutActuel + delta * prix) / (base + delta) : prix;
      break;
    }
    case "SORTIE": {
      if (!(input.quantite > 0)) throw new ApiError("La quantité sortie doit être supérieure à 0");
      if (input.quantite > stockActuel + EPSILON) {
        throw new ApiError(
          `Stock insuffisant pour « ${article.designation} » : ${arrondiQuantite(stockActuel)} disponible(s), ${input.quantite} demandé(s)`,
          409
        );
      }
      delta = -input.quantite;
      break;
    }
    case "INVENTAIRE": {
      if (input.quantite < 0) throw new ApiError("La quantité comptée ne peut pas être négative");
      delta = input.quantite - stockActuel;
      if (Math.abs(delta) < EPSILON) throw new ApiError("Le stock compté est identique au stock théorique : rien à corriger");
      break;
    }
  }

  const stockApres = arrondiQuantite(stockActuel + delta);

  await tx.articleStock.update({
    where: { id: input.articleId },
    data: { quantite: stockApres, coutMoyen: Math.round(nouveauCout * 100) / 100 },
  });

  return tx.mouvementStock.create({
    data: {
      articleId: input.articleId,
      type: input.type,
      quantite: arrondiQuantite(delta),
      prixUnitaire: Math.round(prixUnitaire * 100) / 100,
      stockApres,
      date: input.date ?? new Date(),
      camionId: input.camionId ?? null,
      reparationId: input.reparationId ?? null,
      fournisseur: input.fournisseur ?? null,
      pieceJustificative: input.pieceJustificative ?? null,
      commentaire: input.commentaire ?? null,
      utilisateurId: input.utilisateurId ?? null,
    },
  });
}

/** État d'un article par rapport à son seuil. */
export function etatStock(quantite: number, seuil: number): "rupture" | "bas" | "ok" {
  if (quantite <= EPSILON) return "rupture";
  if (seuil > 0 && quantite <= seuil + EPSILON) return "bas";
  return "ok";
}

/**
 * Aligne les sorties de stock d'une réparation sur ses lignes de pièces.
 *
 * Consommation voulue = somme des quantités par article (0 si la réparation est
 * annulée ou supprimée). On compare avec ce qui est déjà sorti pour cette
 * réparation, puis on enregistre la différence : SORTIE si besoin de plus,
 * ENTREE (retour au coût moyen) si moins. Appelé à la création, à la
 * modification et AVANT la suppression d'une réparation.
 */
export async function synchroniserStockReparation(
  tx: Prisma.TransactionClient,
  params: {
    reparationId: number;
    camionId: number;
    pieces: { articleId?: number | null; quantite: number }[];
    annulee: boolean;
    reference?: string | null;
    utilisateurId?: number | null;
  }
) {
  const voulu = new Map<number, number>();
  if (!params.annulee) {
    for (const p of params.pieces) {
      if (p.articleId) voulu.set(p.articleId, (voulu.get(p.articleId) ?? 0) + p.quantite);
    }
  }

  const deja = await tx.mouvementStock.groupBy({
    by: ["articleId"],
    where: { reparationId: params.reparationId },
    _sum: { quantite: true },
  });
  // Les sorties sont négatives : la consommation nette est l'opposé de la somme.
  const consomme = new Map(deja.map((d) => [d.articleId, -(d._sum.quantite ?? 0)]));

  const articles = new Set([...voulu.keys(), ...consomme.keys()]);
  for (const articleId of articles) {
    const delta = arrondiQuantite((voulu.get(articleId) ?? 0) - (consomme.get(articleId) ?? 0));
    if (Math.abs(delta) < EPSILON) continue;
    const justificatif = params.reference ? `Réparation ${params.reference}` : `Réparation n° ${params.reparationId}`;
    if (delta > 0) {
      await enregistrerMouvementStock(tx, {
        articleId,
        type: "SORTIE",
        quantite: delta,
        camionId: params.camionId,
        reparationId: params.reparationId,
        pieceJustificative: justificatif,
        commentaire: "Sortie automatique pour réparation",
        utilisateurId: params.utilisateurId,
      });
    } else {
      const lignes = await tx.articleStock.findUnique({ where: { id: articleId }, select: { coutMoyen: true } });
      await enregistrerMouvementStock(tx, {
        articleId,
        type: "ENTREE",
        quantite: -delta,
        prixUnitaire: lignes?.coutMoyen ?? 0,
        camionId: params.camionId,
        reparationId: params.reparationId,
        pieceJustificative: justificatif,
        commentaire: params.annulee ? "Retour en stock : réparation annulée ou supprimée" : "Retour en stock : pièces retirées de la réparation",
        utilisateurId: params.utilisateurId,
      });
    }
  }
}
