import { Building2, Route, Truck, UserRound, type LucideIcon } from "lucide-react";
import { joursRestants } from "@/lib/format";
import { entiteTypePourCategorie, typesPourCategorie, type DocTypeConfig } from "@/lib/documents";
import type { DocCategorie, DocEntiteType, DocumentItem, EtatEcheance } from "./types";

/** Seuil (jours) à partir duquel un document est « à renouveler ». */
export const SEUIL_RENOUVELLEMENT = 30;

/** Fichiers acceptés par POST /api/documents (8 Mo maximum). */
export const TYPES_FICHIER_ACCEPTES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
export const TAILLE_MAX_OCTETS = 8 * 1024 * 1024;

/**
 * La suppression définitive n'existe pas encore côté API (pas de DELETE sur
 * /api/documents/[id]). Passer à `true` dès que la route est disponible.
 */
export const SUPPRESSION_DISPONIBLE = false;

export interface CategorieConfig {
  value: DocCategorie;
  label: string;
  /** Libellé de l'entité attendue (« Camion », « Chauffeur »…), null pour l'entreprise. */
  entiteLabel: string | null;
  entiteType: DocEntiteType;
  icon: LucideIcon;
}

export const CATEGORIES: CategorieConfig[] = [
  { value: "vehicule", label: "Véhicules", entiteLabel: "Camion", entiteType: "CAMION", icon: Truck },
  { value: "chauffeur", label: "Chauffeurs", entiteLabel: "Chauffeur", entiteType: "CHAUFFEUR", icon: UserRound },
  { value: "voyage", label: "Voyages", entiteLabel: "Voyage", entiteType: "VOYAGE", icon: Route },
  { value: "entreprise", label: "Entreprise", entiteLabel: null, entiteType: "GLOBAL", icon: Building2 },
];

export function categorieConfig(categorie: DocCategorie): CategorieConfig {
  return CATEGORIES.find((c) => c.value === categorie) ?? CATEGORIES[3];
}

/** Type de document qualifié par sa catégorie (« autre » existe dans chaque catégorie). */
export interface TypeDocument extends DocTypeConfig {
  categorie: DocCategorie;
  /** Clé unique « categorie:type ». */
  key: string;
}

export const TYPES_DOCUMENT: TypeDocument[] = CATEGORIES.flatMap((c) =>
  typesPourCategorie(c.value).map((t) => ({ ...t, categorie: c.value, key: cleType(c.value, t.value) }))
);

export function cleType(categorie: string, type: string): string {
  return `${categorie}:${type}`;
}

export function typeDocument(categorie: string, type: string): TypeDocument | undefined {
  return TYPES_DOCUMENT.find((t) => t.key === cleType(categorie, type));
}

export function libelleType(categorie: string, type: string): string {
  return typeDocument(categorie, type)?.label ?? type.replace(/_/g, " ");
}

export { entiteTypePourCategorie };

/** État d'échéance, calculé avec la même règle que `toneEcheance` (≤ 30 j). */
export function etatEcheance(doc: Pick<DocumentItem, "dateExpiration">): EtatEcheance {
  const j = joursRestants(doc.dateExpiration);
  if (j === null) return "sans_echeance";
  if (j < 0) return "expire";
  if (j <= SEUIL_RENOUVELLEMENT) return "proche";
  return "valide";
}

export const ETATS_ECHEANCE: { value: EtatEcheance; label: string }[] = [
  { value: "expire", label: "Expirés" },
  { value: "proche", label: `Expirent sous ${SEUIL_RENOUVELLEMENT} j` },
  { value: "valide", label: "Valides" },
  { value: "sans_echeance", label: "Sans échéance" },
];

/** 245 Ko · 1,2 Mo */
export function tailleFichier(octets: number | null | undefined): string {
  if (!octets || octets <= 0) return "—";
  if (octets < 1024 * 1024) return `${Math.max(1, Math.round(octets / 1024)).toLocaleString("fr-FR")} Ko`;
  return `${(octets / (1024 * 1024)).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mo`;
}

export function estImage(doc: Pick<DocumentItem, "mimeType" | "cheminFichier">): boolean {
  if (doc.mimeType) return doc.mimeType.startsWith("image/");
  return /\.(jpe?g|png|webp)$/i.test(doc.cheminFichier);
}

export function estPdf(doc: Pick<DocumentItem, "mimeType" | "cheminFichier">): boolean {
  if (doc.mimeType) return doc.mimeType === "application/pdf";
  return /\.pdf$/i.test(doc.cheminFichier);
}

/**
 * Lien de téléchargement. Les fichiers sont servis par Supabase Storage
 * (autre origine) : l'attribut `download` est ignoré, on utilise donc le
 * paramètre `download` de Supabase qui force l'en-tête Content-Disposition.
 */
export function lienTelechargement(doc: Pick<DocumentItem, "cheminFichier" | "nomFichier" | "nom">): string {
  const nom = doc.nomFichier || doc.nom;
  try {
    const url = new URL(doc.cheminFichier);
    url.searchParams.set("download", nom);
    return url.toString();
  } catch {
    return doc.cheminFichier;
  }
}
