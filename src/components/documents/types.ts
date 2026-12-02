import type { DocCategorie, DocEntiteType } from "@/lib/documents";

export type { DocCategorie, DocEntiteType };

/** Document tel que renvoyé par GET /api/documents (dates sérialisées en ISO). */
export interface DocumentItem {
  id: number;
  nom: string;
  type: string;
  categorie: DocCategorie;
  entiteType: DocEntiteType;
  entiteId: number | null;
  reference: string | null;
  dateExpiration: string | null;
  notes: string | null;
  cheminFichier: string;
  nomFichier: string | null;
  mimeType: string | null;
  tailleOctets: number | null;
  statut: "actif" | "archive";
  createdAt: string;
  updatedAt: string;
}

/** Sous-ensembles des réponses /api/camions, /api/chauffeurs, /api/voyages utiles ici. */
export interface CamionRef {
  id: number;
  immatriculation: string;
  marque: string;
  modele?: string | null;
}

export interface ChauffeurRef {
  id: number;
  nom: string;
  prenom?: string | null;
  statut?: string | null;
}

export interface VoyageRef {
  id: number;
  numeroVoyage: string;
  destination: string;
  dateDebut: string;
  statut: string;
  camion?: { id: number; immatriculation: string } | null;
}

/** État d'échéance d'un document actif. */
export type EtatEcheance = "expire" | "proche" | "valide" | "sans_echeance";

/** Entité de rattachement résolue pour l'affichage. */
export interface Rattachement {
  label: string;
  detail?: string;
  href?: string;
}

/** Résolution des rattachements (camion, chauffeur, voyage). */
export type ResolveRattachement = (doc: Pick<DocumentItem, "entiteType" | "entiteId">) => Rattachement | null;
