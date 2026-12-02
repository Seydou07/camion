/**
 * Types du module Voyages, alignés sur les réponses de :
 * - GET /api/voyages et GET /api/voyages/[id]
 * - GET /api/camions, GET /api/chauffeurs, GET /api/alertes
 * - PUT /api/voyages/[id] (action « terminer »)
 * Les dates arrivent en chaînes ISO (sérialisation JSON).
 */

import type { Inspection, Signalement } from "@/components/signalements/types";

export type VoyageStatut = "EN_COURS" | "CLOTURE" | "ANNULE";
export type TypeMouvement = "PREVISION" | "COMPLEMENT" | "DEPENSE" | "AJUSTEMENT";

export interface PersonneLite {
  id: number;
  nom: string;
  prenom?: string | null;
}

export interface RecuCarburant {
  id: number;
  cheminImage: string;
  nomFichier?: string | null;
  mimeType?: string | null;
  tailleOctets?: number | null;
  montantRecu: number;
}

export interface MouvementCarburant {
  id: number;
  carburantId: number;
  dateOperation: string;
  typeOperation: TypeMouvement | string;
  montant: number;
  stationService?: string | null;
  numeroTicket?: string | null;
  kilometrage?: number | null;
  litres?: number | null;
  prixLitre?: number | null;
  commentaire?: string | null;
  recus?: RecuCarburant[];
}

export interface DossierCarburant {
  id: number;
  montantPrevision: number;
  totalComplements: number;
  totalDepenses: number;
  totalRecuValide: number;
  statut: string;
  mouvements?: MouvementCarburant[];
}

export interface VoyageCamion {
  id: number;
  immatriculation: string;
  marque?: string | null;
  /** Présent uniquement dans GET /api/voyages/[id]. */
  modele?: string | null;
  budgetConsomme?: number | null;
  budgetRestant?: number | null;
  dotationAnnuelle?: number | null;
}

export interface Voyage {
  id: number;
  numeroVoyage: string;
  camionId: number;
  chauffeurId: number | null;
  dateDebut: string;
  dateFin: string | null;
  kilometrageDepart: number;
  kilometrageArrivee: number | null;
  montantPrevisionCarburant: number;
  typeCarburant: string | null;
  litresConsommes: number | null;
  coutCarburantReel: number | null;
  coutPeages: number;
  autresCouts: number;
  panneEnRoute: boolean;
  notesRetour: string | null;
  observations: string | null;
  statut: VoyageStatut | string;
  destination: string;
  createdAt: string;
  updatedAt: string;
  camion?: VoyageCamion | null;
  chauffeur?: PersonneLite | null;
  apprentis?: PersonneLite[];
  carburant?: DossierCarburant | null;
  /** Présents uniquement dans GET /api/voyages/[id]. */
  inspections?: Inspection[];
  signalements?: Signalement[];
}

/** Camion tel que renvoyé par GET /api/camions (champs utiles ici). */
export interface CamionOption {
  id: number;
  immatriculation: string;
  marque: string;
  modele?: string | null;
  statut: string;
  kilometrageActuel: number;
  chauffeurId: number | null;
  carburant?: string | null;
  dotationAnnuelle?: number | null;
  budgetConsomme?: number | null;
  chauffeur?: PersonneLite | null;
}

/** Chauffeur tel que renvoyé par GET /api/chauffeurs. */
export interface ChauffeurOption extends PersonneLite {
  statut: string;
  telephone?: string | null;
  estApprenti: boolean;
  titulaireId?: number | null;
  apprentis?: PersonneLite[];
  voyagesApprenti?: { id: number; numeroVoyage: string }[];
}

export interface AlerteMaintenance {
  camionId: number;
  immatriculation: string;
  type: "vidange" | "assurance" | "visite";
  severity: "critique" | "haute" | "moyenne";
  message: string;
}

/** Réponse de PUT /api/voyages/[id] avec action « terminer ». */
export interface ClotureResultat {
  id: number;
  statut: "CLOTURE";
  kilometrageDepart: number;
  kilometrageArrivee: number;
  distanceParcourue: number;
  synthese: {
    litresConsommes: number | null;
    prixLitre: number | null;
    coutCarburant: number;
    coutPeages: number;
    autresCouts: number;
    coutPanne: number;
    totalReel: number;
    budgetPrevision: number;
    ecartBudget: number | null;
    consommationMoyenne: number | null;
  };
}

/** Réparation (GET /api/reparations) — utilisée pour retrouver la panne en route. */
export interface ReparationVoyage {
  id: number;
  camionId: number;
  date: string;
  type: string;
  garage: string | null;
  description: string;
  cout: number;
  kilometrage: number | null;
  mainOeuvreCout: number | null;
  /** Renseignée avec le N° de voyage par la clôture (API récente). */
  reference?: string | null;
  piecesChangees?: { id: number; nom: string; quantite: number; prixUnitaire: number }[];
}

/** Document (GET /api/documents) — reçus de péage rattachés au voyage. */
export interface DocumentVoyage {
  id: number;
  nom: string;
  type: string;
  cheminFichier: string;
  nomFichier?: string | null;
  mimeType?: string | null;
  createdAt: string;
}

/** Pièce jointe téléversée, au format attendu par PUT /api/voyages/[id]. */
export interface RecuClotureUpload {
  url: string;
  nomFichier: string;
  mimeType: string;
  tailleOctets: string;
}
