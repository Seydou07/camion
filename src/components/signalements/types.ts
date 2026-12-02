/**
 * Types des réponses de /api/signalements, /api/inspections et /api/chronologie.
 * Les dates arrivent en chaînes ISO.
 */
import type { ResultatControle } from "@/lib/inspection";

export interface PersonneLite {
  id: number;
  nom: string;
  prenom?: string | null;
}

export interface Signalement {
  id: number;
  camionId: number;
  voyageId: number | null;
  inspectionId: number | null;
  chauffeurId: number | null;
  reparationId: number | null;
  titre: string;
  description: string | null;
  categorie: string;
  gravite: string;
  statut: string;
  source: string;
  kilometrage: number | null;
  dateSignalement: string;
  dateResolution: string | null;
  noteResolution: string | null;
  createdAt: string;
  updatedAt: string;
  camion: {
    id: number;
    immatriculation: string;
    marque?: string | null;
    modele?: string | null;
    statut: string;
    kilometrageActuel: number;
  };
  voyage: { id: number; numeroVoyage: string; destination: string } | null;
  chauffeur: PersonneLite | null;
  inspection: { id: number; type: string; date: string } | null;
  reparation: {
    id: number;
    type: string;
    garage: string;
    statut: string;
    date: string;
    dateFin: string | null;
    cout: number;
  } | null;
}

export interface EvenementSignalement {
  date: string;
  titre: string;
  detail?: string | null;
  auteur?: string | null;
  tone: "neutral" | "success" | "warning" | "danger" | "info";
}

export interface SignalementDetail extends Signalement {
  chronologie: EvenementSignalement[];
}

export interface StatsSignalements {
  ouverts: number;
  enCours: number;
  critiques: number;
  resolusMois: number;
  delaiMoyenJours: number | null;
  nbResolus90: number;
  plusAncienActif: string | null;
  camionsImmobilises: number;
}

/** Élément de GET /api/inspections (et des fiches voyage / chauffeur). */
export interface Inspection {
  id: number;
  camionId: number;
  voyageId: number | null;
  chauffeurId: number | null;
  type: string;
  date: string;
  kilometrage: number | null;
  resultats: ResultatControle[] | unknown;
  conforme: boolean;
  notes: string | null;
  createdAt: string;
  camion?: { id: number; immatriculation: string };
  voyage?: { id: number; numeroVoyage: string } | null;
  chauffeur?: PersonneLite | null;
  signalements: { id: number; titre: string; gravite: string; statut: string }[];
}

/** Camion de GET /api/camions (champs utilisés). */
export interface CamionLite {
  id: number;
  immatriculation: string;
  marque?: string | null;
  modele?: string | null;
  statut: string;
  kilometrageActuel: number;
  chauffeurId: number | null;
}

export type TypeEvenement =
  | "voyage"
  | "carburant"
  | "reparation"
  | "entretien"
  | "inspection"
  | "signalement"
  | "compteur"
  | "stock"
  | "affectation"
  | "document";

export interface EvenementChronologie {
  id: string;
  type: TypeEvenement;
  date: string;
  titre: string;
  detail: string | null;
  montant: number | null;
  lien: string | null;
  tone: "neutral" | "success" | "warning" | "danger" | "info";
}

export interface ReponseChronologie {
  camionId: number;
  evenements: EvenementChronologie[];
  tronque: boolean;
}
