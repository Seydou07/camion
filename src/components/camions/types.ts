import type { EcheancePlan } from "@/components/maintenance/types";

/**
 * Types du module Camions, calqués sur les réponses JSON de l'API
 * (les dates Prisma arrivent sérialisées en chaînes ISO).
 */

export type CamionStatut = "en_service" | "en_attente" | "en_panne" | "hors_service";

/** Statut affiché : « en_mission » est déduit d'un voyage en cours. */
export type CamionStatutAffiche = CamionStatut | "en_mission";

export interface ChauffeurLite {
  id: number;
  nom: string;
  prenom: string | null;
  telephone?: string | null;
  statut?: string;
  estApprenti?: boolean;
  camion?: { id: number; immatriculation: string } | null;
}

/** Champs communs à la liste et à la fiche. */
export interface CamionBase {
  id: number;
  immatriculation: string;
  marque: string;
  modele: string | null;
  capaciteTonnes: number;
  statut: string;
  dateMiseService: string;
  prochaineVisite: string | null;
  createdAt: string;
  chauffeurId: number | null;
  kilometrageActuel: number;
  annee: number | null;
  capaciteReservoir: number | null;
  carburant: string;
  compagnieAssurance: string | null;
  couleur: string | null;
  dotationAnnuelle: number | null;
  echeanceAssurance: string | null;
  frequenceVidange: number | null;
  notes: string | null;
  numeroChassis: string | null;
  numeroPoliceAssurance: string | null;
  transmission: string | null;
  dernierKilometrageVidange: number;
  budgetConsomme: number;
  budgetRestant: number;
  photo: string | null;
  dateDebutVisiteTechnique: string | null;
  dateDebutAssurance: string | null;
  dateExpirationCarteGrise: string | null;
  /** Plan de vidange actif : source unique de la vidange (GET liste et fiche). */
  planVidange?: PlanVidange | null;
}

/** Plan de vidange actif, avec son échéance calculée par le serveur. */
export interface PlanVidange {
  id: number;
  type: string;
  frequenceKilometrage: number | null;
  frequenceJours: number | null;
  kilometrageDernier: number;
  derniereDate: string | null;
  kilometrageCible: number;
  dateLimite: string | null;
  statut: string;
  echeance: EcheancePlan;
}

/** Élément de GET /api/camions. */
export interface CamionListItem extends CamionBase {
  chauffeur: ChauffeurLite | null;
  _count: { reparations: number; carburants: number; maintenancesPlanifiees: number };
  alerteVisite: boolean;
  alerteVidange: boolean;
  alerteAssurance: boolean;
  alerteBudget: boolean;
}

export interface PieceChangee {
  id: number;
  nom: string;
  quantite: number;
  prixUnitaire: number;
  sourcePaiement: string | null;
}

export interface Reparation {
  id: number;
  camionId: number;
  date: string;
  dateFin: string | null;
  type: string;
  garage: string;
  description: string;
  cout: number;
  kilometrage: number;
  mainOeuvreCout: number;
  mainOeuvreSource: string | null;
  reference: string | null;
  statut: string;
  piecesChangees?: PieceChangee[];
}

export interface MaintenancePlanifiee {
  id: number;
  camionId: number;
  type: string;
  description: string | null;
  frequenceKilometrage: number | null;
  frequenceJours: number | null;
  kilometrageDernier: number;
  derniereDate: string | null;
  kilometrageCible: number;
  dateLimite: string | null;
  statut: string;
  echeance?: EcheancePlan;
}

export interface MouvementCarburant {
  id: number;
  dateOperation: string;
  typeOperation: string;
  montant: number;
  stationService: string | null;
  litres: number | null;
  prixLitre: number | null;
  kilometrage: number | null;
}

export interface DossierCarburant {
  id: number;
  voyageId: number | null;
  camionId: number;
  montantPrevision: number;
  totalComplements: number;
  totalDepenses: number;
  totalRecuValide: number;
  statut: string;
  createdAt: string;
  voyage?: { id: number; numeroVoyage: string; destination: string } | null;
  chauffeur?: { id: number; nom: string; prenom: string | null } | null;
  mouvements?: MouvementCarburant[];
}

export interface Voyage {
  id: number;
  numeroVoyage: string;
  camionId: number;
  dateDebut: string;
  dateFin: string | null;
  kilometrageDepart: number;
  kilometrageArrivee: number | null;
  litresConsommes: number | null;
  coutCarburantReel: number | null;
  coutPeages: number;
  autresCouts: number;
  panneEnRoute: boolean;
  statut: string;
  destination: string;
  chauffeur: { id: number; nom: string; prenom: string | null } | null;
}

export interface DocumentCamion {
  id: number;
  nom: string;
  type: string;
  reference: string | null;
  dateExpiration: string | null;
  cheminFichier: string;
  nomFichier: string | null;
  mimeType: string | null;
  statut: string;
  createdAt: string;
}

/** GET /api/camions/[id]. */
export interface CamionDetail extends CamionBase {
  chauffeur: (ChauffeurLite & { apprentis?: { id: number; nom: string; prenom: string | null }[] }) | null;
  reparations: Reparation[];
  maintenancesPlanifiees: MaintenancePlanifiee[];
  recentCarburants: DossierCarburant[];
  counts: { carburants: number; reparations: number; reparationsMois: number };
  stats: { budgetCarburantConsomme: number; budgetMaintenanceConsomme: number };
  resume: {
    mois: { reparationsTotal: number };
    annee: { reparationsTotal: number; nbInterventions: number };
  };
}

/** Valeurs du formulaire (chaînes, converties à l'envoi). */
export interface CamionFormValues {
  immatriculation: string;
  marque: string;
  modele: string;
  annee: string;
  numeroChassis: string;
  couleur: string;
  chauffeurId: string;
  statut: CamionStatut;
  capaciteTonnes: string;
  carburant: string;
  capaciteReservoir: string;
  transmission: string;
  dateMiseService: string;
  kilometrageActuel: string;
  compagnieAssurance: string;
  numeroPoliceAssurance: string;
  dateDebutAssurance: string;
  echeanceAssurance: string;
  dateDebutVisiteTechnique: string;
  prochaineVisite: string;
  dateExpirationCarteGrise: string;
  frequenceVidange: string;
  frequenceVidangeJours: string;
  dernierKilometrageVidange: string;
  dateDerniereVidange: string;
  dotationAnnuelle: string;
  notes: string;
}

export type CamionFormErrors = Partial<Record<keyof CamionFormValues, string>>;
