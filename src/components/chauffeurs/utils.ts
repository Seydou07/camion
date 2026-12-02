import { date, joursRestants } from "@/lib/format";
import { CHAUFFEUR_STATUTS, nomComplet, statusOf } from "@/lib/labels";
import type { Chauffeur, VoyageEnCours } from "./types";

/** Statuts acceptés par l'API (STATUTS_CHAUFFEUR dans src/lib/api.ts). */
export const STATUTS_EDITABLES = ["actif", "inactif"] as const;

/* --------------------------------------------------------------------------
   Téléphone
   -------------------------------------------------------------------------- */

/**
 * Valide et normalise un numéro de téléphone.
 * - Burkina Faso : 8 chiffres, avec ou sans indicatif +226 / 00226 / 226,
 *   séparateurs tolérés (espaces, points, tirets). Résultat : « +226 70 12 34 56 ».
 * - Autre pays : « + » suivi de 8 à 15 chiffres (chauffeurs en transit), conservé tel quel.
 * Renvoie `null` pour un champ vide, `{ error }` si le format est invalide.
 */
export function normaliserTelephone(saisie: string): { value: string | null; error?: string } {
  const brut = saisie.trim();
  if (!brut) return { value: null };
  const compact = brut.replace(/[\s.\-()]/g, "");

  let local = compact;
  if (local.startsWith("+226")) local = local.slice(4);
  else if (local.startsWith("00226")) local = local.slice(5);
  else if (local.startsWith("226") && local.length === 11) local = local.slice(3);

  if (/^\d{8}$/.test(local)) {
    return { value: `+226 ${local.replace(/(\d{2})(?=\d)/g, "$1 ")}` };
  }
  if (/^\+(?!226)\d{8,15}$/.test(compact) || /^00(?!226)\d{8,15}$/.test(compact)) {
    return { value: compact.startsWith("00") ? `+${compact.slice(2)}` : compact };
  }
  return { value: null, error: "Numéro invalide : 8 chiffres, avec ou sans +226 (ex. 70 12 34 56)." };
}

/** Lien tel: à partir d'un numéro affiché. */
export function telHref(telephone: string): string {
  const compact = telephone.replace(/[^\d+]/g, "");
  return /^\d{8}$/.test(compact) ? `tel:+226${compact}` : `tel:${compact}`;
}

/* --------------------------------------------------------------------------
   Rôle et affichage
   -------------------------------------------------------------------------- */

export function nomChauffeur(c: { prenom?: string | null; nom?: string | null } | null | undefined): string {
  return nomComplet(c) || "—";
}

export function libelleCamion(c: { immatriculation: string; marque?: string | null; modele?: string | null }): string {
  const detail = [c.marque, c.modele].filter(Boolean).join(" ");
  return detail ? `${c.immatriculation} · ${detail}` : c.immatriculation;
}

/** CNIB expirée ou expirant dans les `seuil` jours. */
export function cnibAEcheance(c: Chauffeur, seuil = 30): boolean {
  const j = joursRestants(c.dateExpirationCnib);
  return j !== null && j <= seuil;
}

/* --------------------------------------------------------------------------
   Export CSV (séparateur « ; » et BOM pour ouverture directe dans Excel fr)
   -------------------------------------------------------------------------- */

function cellule(valeur: string | number | null | undefined): string {
  let texte = valeur === null || valeur === undefined ? "" : String(valeur);
  // Neutralise les formules (injection CSV) : =, +, -, @, tabulation en tête de cellule.
  texte = texte.replace(/^([=+\-@]|\s)/, "'$1");
  return /[";\n\r]/.test(texte) ? `"${texte.replace(/"/g, '""')}"` : texte;
}

/** Numéro burkinabè sans indicatif (évite qu'Excel lise « +226 … » comme une formule). */
function telephoneCsv(telephone: string | null): string {
  if (!telephone) return "";
  const local = normaliserTelephone(telephone);
  return local.value?.startsWith("+226 ") ? local.value.slice(5) : telephone;
}

export function exporterChauffeursCsv(chauffeurs: Chauffeur[], enVoyage: Map<number, VoyageEnCours>) {
  const entetes = [
    "Nom",
    "Prénom",
    "Rôle",
    "Téléphone",
    "Statut",
    "Camion",
    "Titulaire",
    "Apprentis",
    "N° CNIB",
    "Expiration CNIB",
    "N° permis",
    "Voyage en cours",
  ];
  const lignes = chauffeurs.map((c) => [
    c.nom,
    c.prenom,
    c.estApprenti ? "Apprenti" : "Titulaire",
    telephoneCsv(c.telephone),
    statusOf(CHAUFFEUR_STATUTS, c.statut).label,
    c.camion?.immatriculation,
    c.titulaire ? nomComplet(c.titulaire) : "",
    c.estApprenti ? "" : c.apprentis.map((a) => nomComplet(a)).join(", "),
    c.numeroCnib,
    c.dateExpirationCnib ? date(c.dateExpirationCnib) : "",
    c.numeroPermis,
    enVoyage.get(c.id)?.numeroVoyage ?? "",
  ]);

  const contenu = [entetes, ...lignes].map((l) => l.map(cellule).join(";")).join("\r\n");
  const blob = new Blob(["﻿" + contenu], { type: "text/csv;charset=utf-8" });
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = `chauffeurs-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
