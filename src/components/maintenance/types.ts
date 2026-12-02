/**
 * Types des réponses API utilisées par le module maintenance.
 * Les dates arrivent sérialisées en chaînes ISO.
 */
import { MAINTENANCE_STATUTS, REPARATION_STATUTS, TYPES_REPARATION, humanize, type StatusInfo } from "@/lib/labels";
import type { StatutEcheance } from "@/lib/maintenance";

export interface CamionLite {
  id: number;
  immatriculation: string;
  marque?: string | null;
  modele?: string | null;
  kilometrageActuel?: number | null;
}

export interface CarteCarburantLite {
  id: number;
  numeroCarte: string;
  solde: number;
  statut?: string;
}

export interface PieceChangee {
  id?: number;
  nom: string;
  quantite: number;
  prixUnitaire: number;
  sourcePaiement: string | null;
  /** Article du stock dont la pièce a été prélevée. */
  articleId?: number | null;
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
  carteCarburantId: number | null;
  reference: string | null;
  statut: string;
  camion?: CamionLite;
  piecesChangees: PieceChangee[];
}

/** Échéance calculée par le serveur (src/lib/maintenance.ts, calculerEcheance). */
export interface EcheancePlan {
  statut: StatutEcheance;
  kilometrageCible: number | null;
  kmRestants: number | null;
  dateLimite: string | null;
  joursRestants: number | null;
  motif: "km" | "date" | "km_et_date" | null;
  jamaisRealise: boolean;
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
  statutEcheance: StatutEcheance;
  echeance: EcheancePlan;
  camion: CamionLite & { kilometrageActuel: number };
}

export type AlerteType = "vidange" | "entretien" | "assurance" | "visite" | "cnib";
export type AlerteSeverite = "critique" | "haute" | "moyenne";

export interface Alerte {
  camionId: number;
  immatriculation: string;
  type: AlerteType;
  severity: AlerteSeverite;
  message: string;
  /** Plan d'entretien concerné (vidange / entretien). */
  maintenanceId?: number;
  statutEcheance?: StatutEcheance;
}

export interface AlertesResponse {
  alerts: Alerte[];
  totalCritique: number;
  totalHaute: number;
  total: number;
}

/** Préremplissage du formulaire de réparation (alerte, plan d'entretien, voyage). */
export interface ReparationPrefill {
  camionId?: number | string;
  type?: string;
  kilometrage?: number | string;
  description?: string;
  /** Plan d'entretien précis que la réparation réalise. */
  maintenancePlanifieeId?: number;
}

/* --------------------------------------------------------------------------
   Libellés
   L'API utilise « annulee » / « planifiee » pour les réparations et « annule »
   pour les planifications : on complète les tables de @/lib/labels sans les
   modifier.
   -------------------------------------------------------------------------- */
export const STATUTS_REPARATION: Record<string, StatusInfo> = {
  ...REPARATION_STATUTS,
  planifiee: { label: "Planifiée", tone: "info" },
  annulee: { label: "Annulée", tone: "neutral" },
};

export const STATUTS_PLANIFICATION: Record<string, StatusInfo> = {
  ...MAINTENANCE_STATUTS,
  annule: { label: "Annulée", tone: "neutral" },
};

export const SOURCES_PAIEMENT: Record<string, string> = {
  budget_vehicule: "Budget du véhicule",
  carte_carburant: "Carte carburant",
  especes: "Espèces",
};

export const ALERTE_TYPES: Record<AlerteType, string> = {
  vidange: "Vidange",
  entretien: "Entretien",
  cnib: "CNIB",
  assurance: "Assurance",
  visite: "Visite technique",
};

export const ALERTE_SEVERITES: Record<AlerteSeverite, StatusInfo> = {
  critique: { label: "Critique", tone: "danger" },
  haute: { label: "Haute", tone: "warning" },
  moyenne: { label: "À surveiller", tone: "neutral" },
};

export function libelleType(type: string | null | undefined): string {
  if (!type) return "—";
  return TYPES_REPARATION[type] ?? TYPES_REPARATION[type.toLowerCase()] ?? humanize(type);
}

export function libelleSource(source: string | null | undefined): string {
  if (!source) return "Non précisée";
  return SOURCES_PAIEMENT[source] ?? humanize(source);
}

export function referenceReparation(r: Pick<Reparation, "id" | "reference">): string {
  return r.reference?.trim() || `REP-${String(r.id).padStart(4, "0")}`;
}

export function totalPieces(pieces: Pick<PieceChangee, "quantite" | "prixUnitaire">[]): number {
  return pieces.reduce((sum, p) => sum + (Number(p.quantite) || 0) * (Number(p.prixUnitaire) || 0), 0);
}
