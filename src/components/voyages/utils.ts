import { nomComplet } from "@/lib/labels";
import type { CamionOption, MouvementCarburant, Voyage } from "./types";

/** Lit un nombre saisi (accepte la virgule décimale). NaN si vide ou invalide. */
export function lireNombre(value: string): number {
  const texte = value.trim().replace(/\s/g, "").replace(",", ".");
  if (texte === "") return NaN;
  const n = Number(texte);
  return Number.isFinite(n) ? n : NaN;
}

/** Nombre saisi ou 0. */
export function lireMontant(value: string): number {
  const n = lireNombre(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function estEnCours(v: Pick<Voyage, "statut">): boolean {
  return v.statut === "EN_COURS";
}

export function distance(v: Pick<Voyage, "kilometrageDepart" | "kilometrageArrivee">): number | null {
  if (v.kilometrageArrivee === null || v.kilometrageArrivee === undefined) return null;
  const d = v.kilometrageArrivee - v.kilometrageDepart;
  return d >= 0 ? d : null;
}

const somme = (mouvements: MouvementCarburant[], type: string) =>
  mouvements.filter((m) => m.typeOperation === type).reduce((s, m) => s + (m.montant || 0), 0);

/**
 * Bilan financier d'un voyage, calculé depuis les mouvements du dossier
 * carburant (source de vérité du budget côté serveur) plutôt que depuis
 * `carburant.totalDepenses`, que la clôture écrase.
 */
export function bilanVoyage(v: Voyage) {
  const mouvements = v.carburant?.mouvements ?? [];
  const aMouvements = mouvements.length > 0;
  const depenses = aMouvements ? somme(mouvements, "DEPENSE") : v.carburant?.totalDepenses ?? 0;
  const complements = aMouvements ? somme(mouvements, "COMPLEMENT") : v.carburant?.totalComplements ?? 0;
  const ajustements = somme(mouvements, "AJUSTEMENT");
  const carburant = depenses + complements + ajustements;
  const peages = v.coutPeages || 0;
  const autres = v.autresCouts || 0;
  const prevision = v.montantPrevisionCarburant || 0;
  const litresTickets = mouvements.reduce((s, m) => s + (m.typeOperation === "PREVISION" ? 0 : m.litres || 0), 0);
  // La clôture crée elle-même un mouvement avec ses litres : la somme des mouvements suffit.
  const litres = litresTickets > 0 ? litresTickets : v.litresConsommes || null;
  const dist = distance(v);
  return {
    prevision,
    depenses,
    complements,
    ajustements,
    carburant,
    peages,
    autres,
    /** Total hors panne (la panne est une réparation, non incluse dans la réponse voyage). */
    totalHorsPanne: carburant + peages + autres,
    ecartCarburant: prevision > 0 ? carburant - prevision : null,
    litres,
    consommation: litres && dist ? (litres / dist) * 100 : null,
    nbTickets: mouvements.filter((m) => m.typeOperation === "DEPENSE").length,
  };
}

/** Somme des tickets carburant (dépenses réelles) déjà enregistrés pendant le voyage. */
export function ticketsDejaSaisis(v: Voyage) {
  const mouvements = (v.carburant?.mouvements ?? []).filter((m) => m.typeOperation !== "PREVISION");
  return {
    montant: mouvements.reduce((s, m) => s + (m.montant || 0), 0),
    litres: mouvements.reduce((s, m) => s + (m.litres || 0), 0),
    nombre: mouvements.length,
  };
}

export function libelleCamion(c?: { immatriculation: string; marque?: string | null; modele?: string | null } | null) {
  if (!c) return "";
  return [c.immatriculation, [c.marque, c.modele].filter(Boolean).join(" ")].filter(Boolean).join(" · ");
}

export function libelleChauffeur(v: Pick<Voyage, "chauffeur">) {
  return nomComplet(v.chauffeur) || "Non assigné";
}

/** Budget restant de l'année pour un camion (null si pas de dotation). */
export function budgetRestantCamion(c?: CamionOption | null): number | null {
  if (!c || !c.dotationAnnuelle) return null;
  return c.dotationAnnuelle - (c.budgetConsomme || 0);
}

/* --------------------------------------------------------------------------
   Périodes
   -------------------------------------------------------------------------- */
export type Periode = "mois" | "mois_dernier" | "trois_mois" | "tout";

export const PERIODES: { value: Periode; label: string }[] = [
  { value: "mois", label: "Ce mois" },
  { value: "mois_dernier", label: "Mois dernier" },
  { value: "trois_mois", label: "3 derniers mois" },
  { value: "tout", label: "Toute la période" },
];

/** Bornes [début, fin[ d'une période, null pour « tout ». */
export function bornesPeriode(periode: Periode, now = new Date()): [Date, Date] | null {
  const y = now.getFullYear();
  const m = now.getMonth();
  switch (periode) {
    case "mois":
      return [new Date(y, m, 1), new Date(y, m + 1, 1)];
    case "mois_dernier":
      return [new Date(y, m - 1, 1), new Date(y, m, 1)];
    case "trois_mois":
      return [new Date(y, m - 2, 1), new Date(y, m + 1, 1)];
    default:
      return null;
  }
}

export function dansPeriode(value: string | null | undefined, bornes: [Date, Date] | null): boolean {
  if (!bornes) return true;
  if (!value) return false;
  const t = new Date(value).getTime();
  return t >= bornes[0].getTime() && t < bornes[1].getTime();
}

/* --------------------------------------------------------------------------
   Recherche
   -------------------------------------------------------------------------- */
export function normaliser(text: string) {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function correspondRecherche(v: Voyage, query: string): boolean {
  if (!query.trim()) return true;
  const cible = normaliser(
    [
      v.numeroVoyage,
      v.destination,
      v.camion?.immatriculation,
      v.camion?.marque,
      nomComplet(v.chauffeur),
      ...(v.apprentis ?? []).map((a) => nomComplet(a)),
    ]
      .filter(Boolean)
      .join(" ")
  );
  return normaliser(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((mot) => cible.includes(mot));
}

/** N'autorise que les liens http(s) ou relatifs pour les pièces jointes. */
export function lienSur(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

export function messageErreur(error: unknown, defaut = "Une erreur est survenue."): string {
  return error instanceof Error && error.message ? error.message : defaut;
}
