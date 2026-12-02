/**
 * Calculs du module carburant côté client : synthèse d'un dossier et périodes.
 * Les contrôles anti-fraude et la consommation sont calculés par le serveur
 * (src/lib/controles-carburant.ts). Fonctions pures, testables sans React.
 */
import type {
  Anomalie,
  CodeControle,
  DossierCarburant,
  DossierMetrics,
  DossierRow,
  Gravite,
  MouvementCarburant,
  Parametres,
  Periode,
  TypeMouvement,
} from "./types";

/** Mouvements qui consomment le budget (mêmes règles que l'API, budget-server.MOUVEMENTS_REELS). */
export const TYPES_REELS: TypeMouvement[] = ["DEPENSE", "COMPLEMENT", "AJUSTEMENT"];

export const TYPES_MOUVEMENT: Record<TypeMouvement, { label: string; description: string }> = {
  PREVISION: { label: "Prévision", description: "Montant prévu, sans impact sur le budget" },
  COMPLEMENT: { label: "Complément", description: "Carburant ajouté en cours de route" },
  DEPENSE: { label: "Dépense", description: "Plein ou achat réel à la station" },
  AJUSTEMENT: { label: "Ajustement", description: "Régularisation comptable" },
};

const isReel = (m: MouvementCarburant) => TYPES_REELS.includes(m.typeOperation);

export function referenceDossier(d: DossierCarburant): string {
  return d.voyage?.numeroVoyage ?? `CARB-${String(d.id).padStart(5, "0")}`;
}

/** Prix au litre effectif d'un mouvement (saisi, sinon déduit). */
export function prixLitreEffectif(m: MouvementCarburant): number | null {
  if (m.prixLitre && m.prixLitre > 0) return m.prixLitre;
  if (m.litres && m.litres > 0 && m.montant > 0) return m.montant / m.litres;
  return null;
}

export function computeMetrics(d: DossierCarburant): DossierMetrics {
  const somme = (t: TypeMouvement) =>
    d.mouvements.filter((m) => m.typeOperation === t).reduce((s, m) => s + (m.montant || 0), 0);

  // Prévision = prévision du voyage + mouvements PREVISION (même règle que le serveur,
  // cf. previsionDossier) ; montantPrevision du dossier inclut déjà les PREVISION.
  const previsionInitiale = d.voyage?.montantPrevisionCarburant ?? 0;
  const previsionsAjoutees = somme("PREVISION");
  const prevision = previsionInitiale + previsionsAjoutees;
  const depenses = somme("DEPENSE");
  const complements = somme("COMPLEMENT");
  const ajustements = somme("AJUSTEMENT");
  const reel = depenses + complements + ajustements;

  const reels = d.mouvements.filter(isReel);
  const recusList = d.mouvements.flatMap((m) => m.recus ?? []);
  const recus = recusList.reduce((s, r) => s + (r.montantRecu || 0), 0);
  const litres = reels.reduce((s, m) => s + (m.litres || 0), 0);

  const v = d.voyage;
  const distance =
    v && v.kilometrageArrivee !== null && v.kilometrageArrivee > v.kilometrageDepart
      ? v.kilometrageArrivee - v.kilometrageDepart
      : null;

  const ecart = prevision > 0 ? reel - prevision : null;
  const dates = d.mouvements.map((m) => m.dateOperation).sort();

  return {
    prevision,
    previsionInitiale,
    previsionsAjoutees,
    depenses,
    complements,
    ajustements,
    reel,
    ecart,
    ecartPct: ecart !== null && prevision > 0 ? (ecart / prevision) * 100 : null,
    recus,
    nbRecus: recusList.length,
    nonJustifie: Math.max(0, reel - recus),
    mouvementsSansRecu: reels.filter((m) => m.montant > 0 && (m.recus?.length ?? 0) === 0).length,
    litres,
    distance,
    coutKm: distance && reel > 0 ? reel / distance : null,
    consommation: distance && litres > 0 ? (litres / distance) * 100 : null,
    dateRef: v?.dateDebut ?? d.createdAt,
    derniereOperation: dates.length ? dates[dates.length - 1] : null,
  };
}

/** Prix de référence (paramètres) selon le type de carburant. */
export function prixReference(typeCarburant: string | null | undefined, parametres: Parametres | undefined): number | null {
  if (!parametres) return null;
  const estSuper = (typeCarburant ?? "").toLowerCase().includes("super");
  const valeur = Number(parametres[estSuper ? "prix_litre_super91" : "prix_litre_diesel"]);
  return Number.isFinite(valeur) && valeur > 0 ? valeur : null;
}

/**
 * Construit les lignes (dossier + synthèse). Les anomalies viennent du serveur
 * (GET /api/carburant/controles), regroupées par dossier.
 */
export function buildRows(dossiers: DossierCarburant[], anomalies: Anomalie[] | undefined): DossierRow[] {
  const parDossier = new Map<number, Anomalie[]>();
  for (const a of anomalies ?? []) parDossier.set(a.dossierId, [...(parDossier.get(a.dossierId) ?? []), a]);
  return dossiers.map((dossier) => ({
    dossier,
    reference: referenceDossier(dossier),
    ...computeMetrics(dossier),
    anomalies: parDossier.get(dossier.id) ?? [],
  }));
}

/** Badge et libellé d'une gravité. */
export const GRAVITES: Record<Gravite, { label: string; tone: "danger" | "warning" | "info" }> = {
  critique: { label: "Critique", tone: "danger" },
  attention: { label: "À vérifier", tone: "warning" },
  info: { label: "Information", tone: "info" },
};

/** Libellé court d'un contrôle (badges des listes). */
export const LIBELLES_CONTROLE: Record<CodeControle, string> = {
  RESERVOIR_DEPASSE: "Réservoir dépassé",
  DOUBLE_PLEIN: "Double plein",
  COMPTEUR_RECUL: "Compteur en recul",
  COMPTEUR_ABSENT: "Sans compteur",
  CONSO_ELEVEE: "Surconsommation",
  CONSO_BASSE: "Sous-consommation",
  PRIX_ECART: "Prix hors norme",
  MONTANT_INCOHERENT: "Montant incohérent",
  RECU_ABSENT: "Sans reçu",
  RECUS_INSUFFISANTS: "Reçus insuffisants",
  DEPASSEMENT_PREVISION: "Prévision dépassée",
};

/* --------------------------------------------------------------------------
   Périodes
   -------------------------------------------------------------------------- */
export const PERIODES: { value: Periode; label: string }[] = [
  { value: "mois", label: "Ce mois" },
  { value: "mois_precedent", label: "Mois précédent" },
  { value: "trimestre", label: "3 derniers mois" },
  { value: "annee", label: "Cette année" },
  { value: "tout", label: "Tout" },
];

export function bornesPeriode(periode: Periode, now = new Date()): { debut: Date; fin: Date } | null {
  const y = now.getFullYear();
  const m = now.getMonth();
  switch (periode) {
    case "mois":
      return { debut: new Date(y, m, 1), fin: new Date(y, m + 1, 1) };
    case "mois_precedent":
      return { debut: new Date(y, m - 1, 1), fin: new Date(y, m, 1) };
    case "trimestre":
      return { debut: new Date(y, m - 2, 1), fin: new Date(y, m + 1, 1) };
    case "annee":
      return { debut: new Date(y, 0, 1), fin: new Date(y + 1, 0, 1) };
    default:
      return null;
  }
}

export function dansPeriode(value: string | null | undefined, bornes: { debut: Date; fin: Date } | null): boolean {
  if (!bornes) return true;
  if (!value) return false;
  const t = new Date(value).getTime();
  return t >= bornes.debut.getTime() && t < bornes.fin.getTime();
}

/** Dépenses réelles (mouvements) sur une plage de dates, tous dossiers confondus. */
export function depensesSur(dossiers: DossierCarburant[], bornes: { debut: Date; fin: Date }): number {
  let total = 0;
  for (const d of dossiers) {
    for (const m of d.mouvements) {
      if (isReel(m) && dansPeriode(m.dateOperation, bornes)) total += m.montant || 0;
    }
  }
  return total;
}

/** Litres achetés (dépenses et compléments) sur une plage de dates. */
export function litresSur(dossiers: DossierCarburant[], bornes: { debut: Date; fin: Date }): number {
  let total = 0;
  for (const d of dossiers) {
    for (const m of d.mouvements) {
      if ((m.typeOperation === "DEPENSE" || m.typeOperation === "COMPLEMENT") && dansPeriode(m.dateOperation, bornes)) total += m.litres || 0;
    }
  }
  return total;
}

/** N'autorise que des liens http(s) ou relatifs (les chemins de reçus proviennent de la base). */
export function lienSur(url: string | null | undefined): string | null {
  if (!url) return null;
  const u = url.trim();
  if (u.startsWith("/") && !u.startsWith("//")) return u;
  try {
    const parsed = new URL(u);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : null;
  } catch {
    return null;
  }
}

/** Vrai si la date saisie dépasse l'instant présent (marge de 5 minutes). */
export function estDansLeFutur(value: string): boolean {
  return new Date(value).getTime() > Date.now() + 5 * 60_000;
}

/** Tolérances de saisie lues dans les paramètres (mêmes valeurs par défaut que le serveur). */
export function seuilsSaisie(parametres: Parametres | undefined) {
  const lire = (cle: string, defaut: number) => {
    const brut = parametres?.[cle];
    const v = brut === undefined || brut === "" ? NaN : Number(brut);
    return Number.isFinite(v) ? v : defaut;
  };
  return {
    toleranceReservoirPct: lire("carburant_tolerance_reservoir_pct", 5),
    prixEcartPct: lire("carburant_prix_ecart_pct", 5),
    coherencePct: lire("carburant_coherence_montant_pct", 2),
  };
}

/** Résumé des alertes renvoyées par l'API après la saisie d'un plein. */
export function resumeAlertes(alertes: Pick<Anomalie, "gravite" | "titre">[] | undefined): { critique: boolean; texte: string } | null {
  if (!alertes || alertes.length === 0) return null;
  return {
    critique: alertes.some((a) => a.gravite === "critique"),
    texte: alertes.map((a) => a.titre).join(" · "),
  };
}

/** Préfixe du commentaire quand le compteur n'a pas été relevé (cf. controles-carburant, côté serveur). */
export const PREFIXE_JUSTIFICATION_CLIENT = "Compteur non relevé :";
