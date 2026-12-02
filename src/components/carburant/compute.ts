/**
 * Calculs du module carburant : synthèse d'un dossier, contrôles (anomalies),
 * périodes et budgets par camion. Fonctions pures, testables sans React.
 */
import { fcfa, nombre, pourcent } from "@/lib/format";
import type {
  Anomalie,
  CamionFlotte,
  DossierCarburant,
  DossierMetrics,
  DossierRow,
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

/** Seuils de contrôle. */
export const SEUILS = {
  /** Dépassement de la prévision toléré. */
  depassement: 0.1,
  /** Écart toléré entre le prix au litre payé et le prix de référence. */
  prixLitre: 0.05,
  /** Coût au km au-delà duquel un voyage est signalé, par rapport à la moyenne du camion. */
  coutKm: 0.25,
  /** Nombre minimal de voyages comparables pour juger le coût au km. */
  coutKmMinVoyages: 3,
  /** Écart en francs ignoré (arrondis). */
  arrondi: 1,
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

  const previsionInitiale = d.montantPrevision || 0;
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
 * Construit les lignes (dossier + synthèse + anomalies).
 * Le contrôle du coût au km compare chaque voyage à la moyenne des autres voyages du même camion.
 */
export function buildRows(
  dossiers: DossierCarburant[],
  camions: CamionFlotte[],
  parametres: Parametres | undefined
): DossierRow[] {
  const typeParCamion = new Map(camions.map((c) => [c.id, c.carburant]));
  const base = dossiers.map((dossier) => ({ dossier, reference: referenceDossier(dossier), ...computeMetrics(dossier) }));

  const coutsParCamion = new Map<number, { id: number; coutKm: number }[]>();
  for (const r of base) {
    if (r.coutKm === null) continue;
    const list = coutsParCamion.get(r.dossier.camionId) ?? [];
    list.push({ id: r.dossier.id, coutKm: r.coutKm });
    coutsParCamion.set(r.dossier.camionId, list);
  }

  return base.map((r) => {
    const d = r.dossier;
    const anomalies: Anomalie[] = [];
    const ref = r.reference;

    if (r.prevision > 0 && r.reel > r.prevision * (1 + SEUILS.depassement)) {
      anomalies.push({
        key: `dep-${d.id}`,
        type: "depassement",
        gravite: "danger",
        dossierId: d.id,
        titre: "Dépense supérieure à la prévision",
        detail: `${fcfa(r.reel)} dépensés pour ${fcfa(r.prevision)} prévus (+${pourcent(r.ecartPct, 1)})`,
        montant: r.ecart,
        date: r.derniereOperation ?? r.dateRef,
      });
    }

    if (r.nbRecus > 0 && r.reel - r.recus > SEUILS.arrondi) {
      anomalies.push({
        key: `rec-${d.id}`,
        type: "recus_insuffisants",
        gravite: "danger",
        dossierId: d.id,
        titre: "Reçus inférieurs aux dépenses",
        detail: `${fcfa(r.recus)} justifiés sur ${fcfa(r.reel)} dépensés`,
        montant: r.reel - r.recus,
        date: r.derniereOperation ?? r.dateRef,
      });
    }

    const reference = prixReference(d.voyage?.typeCarburant ?? typeParCamion.get(d.camionId), parametres);
    for (const m of d.mouvements) {
      if (!isReel(m) || m.montant <= 0) continue;
      if ((m.recus?.length ?? 0) === 0) {
        anomalies.push({
          key: `sr-${m.id}`,
          type: "sans_recu",
          gravite: "warning",
          dossierId: d.id,
          mouvementId: m.id,
          titre: `${TYPES_MOUVEMENT[m.typeOperation]?.label ?? "Mouvement"} sans reçu`,
          detail: [m.stationService, m.numeroTicket ? `ticket ${m.numeroTicket}` : null].filter(Boolean).join(" · ") || `Opération du ${new Date(m.dateOperation).toLocaleDateString("fr-FR")}`,
          montant: m.montant,
          date: m.dateOperation,
        });
      }
      const prix = prixLitreEffectif(m);
      if (reference && prix && Math.abs(prix - reference) / reference > SEUILS.prixLitre) {
        const ecartPrix = ((prix - reference) / reference) * 100;
        anomalies.push({
          key: `px-${m.id}`,
          type: "prix_litre",
          gravite: prix > reference ? "danger" : "warning",
          dossierId: d.id,
          mouvementId: m.id,
          titre: prix > reference ? "Prix au litre supérieur à la référence" : "Prix au litre inférieur à la référence",
          detail: `${nombre(prix)} F/L payés pour ${nombre(reference)} F/L de référence (${ecartPrix > 0 ? "+" : ""}${pourcent(ecartPrix, 1)})`,
          montant: m.litres ? (prix - reference) * m.litres : null,
          date: m.dateOperation,
        });
      }
    }

    if (r.coutKm !== null) {
      const autres = (coutsParCamion.get(d.camionId) ?? []).filter((c) => c.id !== d.id);
      if (autres.length >= SEUILS.coutKmMinVoyages) {
        const moyenne = autres.reduce((s, c) => s + c.coutKm, 0) / autres.length;
        if (moyenne > 0 && r.coutKm > moyenne * (1 + SEUILS.coutKm)) {
          anomalies.push({
            key: `km-${d.id}`,
            type: "cout_km",
            gravite: "warning",
            dossierId: d.id,
            titre: "Consommation anormale",
            detail: `${nombre(r.coutKm)} F/km sur ${nombre(r.distance)} km, moyenne du camion ${nombre(moyenne)} F/km`,
            montant: r.distance ? (r.coutKm - moyenne) * r.distance : null,
            date: r.derniereOperation ?? r.dateRef,
          });
        }
      }
    }

    return { ...r, reference: ref, anomalies };
  });
}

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

/* --------------------------------------------------------------------------
   Budgets par camion
   -------------------------------------------------------------------------- */
export interface BudgetCamionRow {
  camion: CamionFlotte;
  dotation: number | null;
  /** Budget consommé tous postes (API /api/camions, année civile). */
  consomme: number;
  restant: number | null;
  pct: number | null;
  /** Carburant réel de l'année (mouvements des dossiers). */
  carburantAnnee: number;
  nbDossiers: number;
  ouverts: number;
  distance: number;
  coutKm: number | null;
  consommation: number | null;
  anomalies: number;
}

export function buildBudgets(camions: CamionFlotte[], rows: DossierRow[], now = new Date()): BudgetCamionRow[] {
  const annee = bornesPeriode("annee", now);
  return camions
    .map((camion) => {
      const siens = rows.filter((r) => r.dossier.camionId === camion.id);
      const carburantAnnee = siens.reduce(
        (s, r) => s + r.dossier.mouvements.filter((m) => isReel(m) && dansPeriode(m.dateOperation, annee)).reduce((a, m) => a + m.montant, 0),
        0
      );
      const avecDistance = siens.filter((r) => r.distance && r.reel > 0);
      const distance = avecDistance.reduce((s, r) => s + (r.distance ?? 0), 0);
      const reelVoyages = avecDistance.reduce((s, r) => s + r.reel, 0);
      const avecLitres = avecDistance.filter((r) => r.litres > 0);
      const distLitres = avecLitres.reduce((s, r) => s + (r.distance ?? 0), 0);
      const litres = avecLitres.reduce((s, r) => s + r.litres, 0);
      const dotation = camion.dotationAnnuelle && camion.dotationAnnuelle > 0 ? camion.dotationAnnuelle : null;
      const consomme = camion.budgetConsomme || 0;
      return {
        camion,
        dotation,
        consomme,
        restant: dotation !== null ? dotation - consomme : null,
        pct: dotation ? (consomme / dotation) * 100 : null,
        carburantAnnee,
        nbDossiers: siens.length,
        ouverts: siens.filter((r) => r.dossier.statut === "EN_COURS").length,
        distance,
        coutKm: distance > 0 ? reelVoyages / distance : null,
        consommation: distLitres > 0 ? (litres / distLitres) * 100 : null,
        anomalies: siens.reduce((s, r) => s + r.anomalies.length, 0),
      };
    })
    .sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1) || a.camion.immatriculation.localeCompare(b.camion.immatriculation));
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
