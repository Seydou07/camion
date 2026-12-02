import type { StatusInfo } from "@/lib/labels";
import { nombre } from "@/lib/format";
import type { Article, EtatStock, TypeMouvement } from "./types";

export const CATEGORIES: { value: string; label: string }[] = [
  { value: "filtration", label: "Filtration" },
  { value: "lubrifiant", label: "Lubrifiants" },
  { value: "pneumatique", label: "Pneumatiques" },
  { value: "freinage", label: "Freinage" },
  { value: "electricite", label: "Électricité" },
  { value: "moteur", label: "Moteur" },
  { value: "transmission", label: "Transmission" },
  { value: "suspension", label: "Suspension" },
  { value: "carrosserie", label: "Carrosserie" },
  { value: "autre", label: "Autre" },
];

export const UNITES: { value: string; label: string; court: string }[] = [
  { value: "piece", label: "Pièce", court: "pce" },
  { value: "litre", label: "Litre", court: "L" },
  { value: "kg", label: "Kilogramme", court: "kg" },
  { value: "jeu", label: "Jeu", court: "jeu" },
  { value: "metre", label: "Mètre", court: "m" },
];

export const ETATS: Record<EtatStock, StatusInfo> = {
  rupture: { label: "Rupture", tone: "danger" },
  bas: { label: "Sous le seuil", tone: "warning" },
  ok: { label: "En stock", tone: "success" },
};

export const TYPES_MOUVEMENT: Record<TypeMouvement, StatusInfo> = {
  ENTREE: { label: "Entrée", tone: "success" },
  SORTIE: { label: "Sortie", tone: "info" },
  INVENTAIRE: { label: "Inventaire", tone: "neutral" },
};

export function categorieLabel(value: string) {
  return CATEGORIES.find((c) => c.value === value)?.label ?? value;
}

export function uniteCourte(value: string) {
  return UNITES.find((u) => u.value === value)?.court ?? value;
}

/** « 12 pce », « 3,5 L » */
export function qte(quantite: number, unite: string) {
  return `${nombre(quantite, 2)} ${uniteCourte(unite)}`;
}

/**
 * Quantité à commander : on remonte au double du seuil (stock cible), au
 * minimum le seuil lui-même. Sans seuil défini, rien n'est suggéré.
 */
export function quantiteSuggeree(article: Pick<Article, "quantite" | "seuilAlerte">) {
  if (article.seuilAlerte <= 0) return 0;
  const cible = article.seuilAlerte * 2;
  return Math.max(Math.ceil(cible - article.quantite), Math.ceil(article.seuilAlerte));
}
