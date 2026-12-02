/**
 * Libellés et tonalités des statuts métier.
 * Source unique : tous les écrans affichent les statuts via `statusOf()`.
 */
import type { BadgeTone } from "@/components/ui/primitives";

export interface StatusInfo {
  label: string;
  tone: BadgeTone;
}

type StatusMap = Record<string, StatusInfo>;

export const CAMION_STATUTS: StatusMap = {
  en_service: { label: "Disponible", tone: "success" },
  en_mission: { label: "En voyage", tone: "info" },
  en_attente: { label: "En attente", tone: "warning" },
  en_panne: { label: "En panne", tone: "danger" },
  hors_service: { label: "Hors service", tone: "neutral" },
};

export const VOYAGE_STATUTS: StatusMap = {
  EN_COURS: { label: "En route", tone: "info" },
  CLOTURE: { label: "Clôturé", tone: "success" },
  ANNULE: { label: "Annulé", tone: "neutral" },
};

export const CARBURANT_STATUTS: StatusMap = {
  EN_COURS: { label: "Ouvert", tone: "info" },
  CLOTURE: { label: "Clôturé", tone: "success" },
  TERMINE: { label: "Clôturé", tone: "success" },
};

export const REPARATION_STATUTS: StatusMap = {
  planifiee: { label: "Planifiée", tone: "info" },
  en_cours: { label: "En cours", tone: "warning" },
  terminee: { label: "Terminée", tone: "success" },
  annulee: { label: "Annulée", tone: "neutral" },
  annule: { label: "Annulée", tone: "neutral" },
};

/**
 * Plans d'entretien. Statuts stockés : planifie (actif), realise, annule
 * (en_retard : valeur historique). Statuts d'échéance calculés à la lecture
 * (src/lib/maintenance.ts) : a_jour, bientot, en_retard, a_renseigner.
 */
export const MAINTENANCE_STATUTS: StatusMap = {
  planifie: { label: "Planifiée", tone: "info" },
  a_jour: { label: "À jour", tone: "success" },
  bientot: { label: "Bientôt", tone: "warning" },
  en_retard: { label: "En retard", tone: "danger" },
  a_renseigner: { label: "À renseigner", tone: "warning" },
  realise: { label: "Réalisée", tone: "success" },
  annule: { label: "Annulée", tone: "neutral" },
};

export const CHAUFFEUR_STATUTS: StatusMap = {
  actif: { label: "Actif", tone: "success" },
  inactif: { label: "Inactif", tone: "neutral" },
  conge: { label: "En congé", tone: "warning" },
  suspendu: { label: "Suspendu", tone: "danger" },
};

export const DOCUMENT_STATUTS: StatusMap = {
  actif: { label: "Actif", tone: "success" },
  archive: { label: "Archivé", tone: "neutral" },
};

export const ROLES: StatusMap = {
  admin: { label: "Administrateur", tone: "brand" },
  gestionnaire: { label: "Gestionnaire", tone: "info" },
  utilisateur: { label: "Lecture seule", tone: "neutral" },
};

export const TYPES_REPARATION: Record<string, string> = {
  mecanique: "Mécanique",
  pneus: "Pneumatiques",
  vidange: "Vidange",
  carrosserie: "Carrosserie",
  electricite: "Électricité",
  freinage: "Freinage",
  panne_route: "Panne en route",
  autre: "Autre",
};

export const TYPES_CARBURANT = ["Diesel", "Super 91"] as const;

/** Renvoie le libellé et la tonalité d'un statut, avec repli lisible. */
export function statusOf(map: StatusMap, value: string | null | undefined): StatusInfo {
  if (!value) return { label: "—", tone: "neutral" };
  return map[value] ?? map[value.toLowerCase()] ?? map[value.toUpperCase()] ?? { label: humanize(value), tone: "neutral" };
}

/** « en_service » → « En service » */
export function humanize(value: string): string {
  const text = value.replace(/[_-]+/g, " ").toLowerCase().trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Nom complet d'un chauffeur, prénom en premier. */
export function nomComplet(personne?: { prenom?: string | null; nom?: string | null } | null): string {
  if (!personne) return "";
  return [personne.prenom, personne.nom].filter(Boolean).join(" ").trim();
}

/** Initiales pour les avatars. */
export function initiales(personne?: { prenom?: string | null; nom?: string | null; name?: string | null } | null): string {
  if (!personne) return "?";
  const source = personne.name ?? `${personne.prenom ?? ""} ${personne.nom ?? ""}`;
  const parts = source.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
