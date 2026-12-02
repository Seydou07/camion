/**
 * Calculs métier du module Camions (échéances, vidange, statut, export).
 * Fonctions pures, sans dépendance à React.
 */
import { date as fmtDate, joursRestants, nombre, toneEcheance } from "@/lib/format";
import type { StatutEcheance } from "@/lib/maintenance";
import { CAMION_STATUTS, REPARATION_STATUTS, nomComplet, statusOf, type StatusInfo } from "@/lib/labels";
import type { CamionBase, CamionStatut, CamionStatutAffiche, CamionListItem } from "./types";

/** Statuts modifiables à la main (« En voyage » découle d'un voyage en cours). */
export const STATUTS_MODIFIABLES: { value: CamionStatut; label: string; description: string }[] = [
  { value: "en_service", label: "Disponible", description: "Prêt à partir en voyage" },
  { value: "en_attente", label: "En attente", description: "Immobilisé temporairement (chargement, papiers…)" },
  { value: "en_panne", label: "En panne", description: "Immobilisé pour réparation" },
  { value: "hors_service", label: "Hors service", description: "Retiré de l'exploitation" },
];

export const TRANSMISSIONS = ["Manuelle", "Automatique"] as const;

/**
 * Table des statuts de réparation alignée sur l'API (`STATUTS_REPARATION` :
 * terminee, en_cours, planifiee, annulee). `@/lib/labels` ne connaît que
 * « annule » et ignore « planifiee » : on complète localement.
 */
export const REPARATION_STATUTS_API: Record<string, StatusInfo> = {
  ...REPARATION_STATUTS,
  planifiee: { label: "Planifiée", tone: "info" },
  annulee: { label: "Annulée", tone: "neutral" },
};

/**
 * Statut affiché. Un voyage en cours fait passer un camion disponible ou en
 * attente à « En voyage » ; une panne ou une mise hors service reste visible.
 */
export function statutAffiche(camion: Pick<CamionBase, "id" | "statut">, enVoyage: Set<number>): CamionStatutAffiche {
  const statut = (camion.statut as CamionStatut) || "en_service";
  if (enVoyage.has(camion.id) && (statut === "en_service" || statut === "en_attente")) return "en_mission";
  return statut;
}

export function libelleStatut(statut: string): string {
  return statusOf(CAMION_STATUTS, statut).label;
}

/* --------------------------------------------------------------------------
   Valeurs de remplissage
   -------------------------------------------------------------------------- */
const VALEURS_VIDES = new Set(["non specifie", "non specifiee", "non renseigne", "non renseignee", "inconnu", "n/a", "na", "-", "—", "?"]);

/** « Non spécifié » et assimilés sont des valeurs de remplissage : traitées comme vides. */
export function valeurRenseignee(value: string | null | undefined): string | null {
  const v = (value ?? "").trim();
  if (!v) return null;
  const cle = v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return VALEURS_VIDES.has(cle) ? null : v;
}

/** « Mercedes Actros » sans les valeurs de remplissage ; chaîne vide si rien. */
export function marqueModele(c: Pick<CamionBase, "marque" | "modele">): string {
  return [valeurRenseignee(c.marque), valeurRenseignee(c.modele)].filter(Boolean).join(" ");
}

/* --------------------------------------------------------------------------
   Vidange : lue dans le plan d'entretien (source unique)
   -------------------------------------------------------------------------- */
export interface VidangeInfo {
  statut: StatutEcheance | "non_planifiee";
  /** Kilométrage auquel la prochaine vidange est due. */
  prochaineKm: number | null;
  /** Kilomètres restants (négatif si dépassée). */
  resteKm: number | null;
  dateLimite: string | null;
  joursRestants: number | null;
  intervalle: string | null;
  tone: "danger" | "warning" | "neutral";
}

export function vidangeInfo(camion: Pick<CamionBase, "planVidange">): VidangeInfo {
  const p = camion.planVidange;
  if (!p) {
    return { statut: "non_planifiee", prochaineKm: null, resteKm: null, dateLimite: null, joursRestants: null, intervalle: null, tone: "neutral" };
  }
  const e = p.echeance;
  const intervalle = [p.frequenceKilometrage ? `${nombre(p.frequenceKilometrage)} km` : null, p.frequenceJours ? `${nombre(p.frequenceJours)} jours` : null]
    .filter(Boolean)
    .join(" ou ");
  return {
    statut: e.statut,
    prochaineKm: e.statut === "a_renseigner" ? null : e.kilometrageCible,
    resteKm: e.kmRestants,
    dateLimite: e.dateLimite,
    joursRestants: e.joursRestants,
    intervalle: intervalle || null,
    tone: e.statut === "en_retard" ? "danger" : e.statut === "bientot" || e.statut === "a_renseigner" ? "warning" : "neutral",
  };
}

/** Texte court de l'état de la vidange (cellules, bandeau, CSV). */
export function libelleVidange(v: VidangeInfo): string {
  switch (v.statut) {
    case "non_planifiee":
      return "Non planifiée";
    case "a_renseigner":
      return "Dernière vidange à renseigner";
    default: {
      const kmTxt =
        v.resteKm === null ? null : v.resteKm <= 0 ? `dépassée de ${nombre(-v.resteKm)} km` : `dans ${nombre(v.resteKm)} km`;
      const jTxt =
        v.joursRestants === null
          ? null
          : v.joursRestants < 0
            ? `dépassée de ${nombre(-v.joursRestants)} j`
            : v.joursRestants === 0
              ? "aujourd'hui"
              : `dans ${nombre(v.joursRestants)} j`;
      const parties =
        v.statut === "en_retard"
          ? [v.resteKm !== null && v.resteKm <= 0 ? kmTxt : null, v.joursRestants !== null && v.joursRestants < 0 ? jTxt : null]
          : [kmTxt, jTxt];
      return parties.filter(Boolean).join(" · ") || "—";
    }
  }
}

/* --------------------------------------------------------------------------
   Échéances administratives
   -------------------------------------------------------------------------- */
export type EcheanceType = "assurance" | "visite" | "carte_grise";

export interface Echeance {
  type: EcheanceType;
  label: string;
  date: string | null;
  jours: number | null;
  tone: "danger" | "warning" | "neutral";
}

export function echeancesAdministratives(
  camion: Pick<CamionBase, "echeanceAssurance" | "prochaineVisite" | "dateExpirationCarteGrise">
): Echeance[] {
  const items: { type: EcheanceType; label: string; date: string | null }[] = [
    { type: "assurance", label: "Assurance", date: camion.echeanceAssurance },
    { type: "visite", label: "Visite technique", date: camion.prochaineVisite },
    { type: "carte_grise", label: "Carte grise", date: camion.dateExpirationCarteGrise },
  ];
  return items.map((i) => ({ ...i, jours: joursRestants(i.date), tone: toneEcheance(i.date) }));
}

/** Échéance administrative la plus proche (ou la plus dépassée). */
export function prochaineEcheance(
  camion: Pick<CamionBase, "echeanceAssurance" | "prochaineVisite" | "dateExpirationCarteGrise">
): Echeance | null {
  const datees = echeancesAdministratives(camion).filter((e) => e.jours !== null);
  if (datees.length === 0) return null;
  return datees.reduce((a, b) => ((a.jours as number) <= (b.jours as number) ? a : b));
}

/** Vrai si une échéance administrative tombe dans les `jours` prochains (ou est dépassée). */
export function aEcheanceProche(
  camion: Pick<CamionBase, "echeanceAssurance" | "prochaineVisite" | "dateExpirationCarteGrise">,
  jours = 30
): boolean {
  const e = prochaineEcheance(camion);
  return !!e && e.jours !== null && e.jours <= jours;
}

/* --------------------------------------------------------------------------
   Budget
   -------------------------------------------------------------------------- */
export function budgetPourcent(consomme: number | null | undefined, dotation: number | null | undefined): number | null {
  if (!dotation || dotation <= 0) return null;
  return ((consomme || 0) / dotation) * 100;
}

/* --------------------------------------------------------------------------
   Saisie
   -------------------------------------------------------------------------- */
/** « 12 500,5 » → 12500.5 ; chaîne vide → null ; invalide → NaN. */
export function parseNombre(value: string): number | null {
  const clean = value.replace(/[\s  ]/g, "").replace(",", ".");
  if (clean === "") return null;
  return Number(clean);
}

/** Normalise une immatriculation : majuscules, espaces simples. */
export function normaliserImmatriculation(value: string): string {
  return value.toUpperCase().replace(/\s+/g, " ").trim();
}

/* --------------------------------------------------------------------------
   Export CSV (séparateur « ; » et BOM pour Excel en français)
   -------------------------------------------------------------------------- */
function cellule(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function exporterCamionsCsv(camions: CamionListItem[], enVoyage: Set<number>) {
  const entetes = [
    "Immatriculation",
    "Marque",
    "Modèle",
    "Année",
    "Statut",
    "Chauffeur titulaire",
    "Kilométrage",
    "Prochaine vidange (km)",
    "Km restants avant vidange",
    "État de la vidange",
    "Fin assurance",
    "Fin visite technique",
    "Expiration carte grise",
    "Dotation annuelle (F)",
    "Budget consommé (F)",
  ];
  const lignes = camions.map((c) => {
    const v = vidangeInfo(c);
    return [
      c.immatriculation,
      valeurRenseignee(c.marque),
      valeurRenseignee(c.modele),
      c.annee,
      libelleStatut(statutAffiche(c, enVoyage)),
      nomComplet(c.chauffeur),
      c.kilometrageActuel,
      v.prochaineKm,
      v.statut === "a_renseigner" ? null : v.resteKm,
      libelleVidange(v),
      c.echeanceAssurance ? fmtDate(c.echeanceAssurance) : "",
      c.prochaineVisite ? fmtDate(c.prochaineVisite) : "",
      c.dateExpirationCarteGrise ? fmtDate(c.dateExpirationCarteGrise) : "",
      c.dotationAnnuelle !== null ? Math.round(c.dotationAnnuelle) : "",
      Math.round(c.budgetConsomme || 0),
    ].map(cellule);
  });
  const csv = "﻿" + [entetes.map(cellule), ...lignes].map((l) => l.join(";")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = `camions-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
