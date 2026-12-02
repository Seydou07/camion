/**
 * Périodes de rapport.
 * L'API /api/rapports ne connaît que (annee) ou (annee + mois) : une période de
 * plusieurs mois est reconstituée côté client à partir d'un appel par mois.
 */

export type PresetPeriode = "mois" | "mois_precedent" | "trimestre" | "annee" | "personnalisee";

export interface MoisRef {
  annee: number;
  /** 1 à 12 */
  mois: number;
}

export interface Periode {
  preset: PresetPeriode;
  debut: MoisRef;
  fin: MoisRef;
}

export const PRESETS: { value: PresetPeriode; label: string }[] = [
  { value: "mois", label: "Ce mois" },
  { value: "mois_precedent", label: "Mois précédent" },
  { value: "trimestre", label: "Ce trimestre" },
  { value: "annee", label: "Cette année" },
  { value: "personnalisee", label: "Personnalisée" },
];

/** Au-delà, la période est refusée (une requête par mois). */
export const MAX_MOIS = 24;

const MOIS_LONGS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const MOIS_COURTS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

export function moisCourant(ref = new Date()): MoisRef {
  return { annee: ref.getFullYear(), mois: ref.getMonth() + 1 };
}

export function decaler(m: MoisRef, delta: number): MoisRef {
  const index = m.annee * 12 + (m.mois - 1) + delta;
  return { annee: Math.floor(index / 12), mois: (index % 12) + 1 };
}

const indexMois = (m: MoisRef) => m.annee * 12 + m.mois - 1;

export function periodeDepuisPreset(preset: PresetPeriode, ref = new Date()): Periode {
  const courant = moisCourant(ref);
  switch (preset) {
    case "mois_precedent": {
      const p = decaler(courant, -1);
      return { preset, debut: p, fin: p };
    }
    case "trimestre": {
      const premier = Math.floor((courant.mois - 1) / 3) * 3 + 1;
      return { preset, debut: { annee: courant.annee, mois: premier }, fin: { annee: courant.annee, mois: premier + 2 } };
    }
    case "annee":
      return { preset, debut: { annee: courant.annee, mois: 1 }, fin: { annee: courant.annee, mois: 12 } };
    case "personnalisee":
      return { preset, debut: decaler(courant, -2), fin: courant };
    default:
      return { preset: "mois", debut: courant, fin: courant };
  }
}

/** Liste des mois couverts (bornes incluses). */
export function moisDeLaPeriode(p: Periode): MoisRef[] {
  const a = indexMois(p.debut);
  const b = indexMois(p.fin);
  const liste: MoisRef[] = [];
  for (let i = Math.min(a, b); i <= Math.max(a, b); i++) liste.push({ annee: Math.floor(i / 12), mois: (i % 12) + 1 });
  return liste;
}

/** Vrai si la période correspond exactement à une année civile (un seul appel API). */
export function estAnneeComplete(p: Periode): boolean {
  return p.debut.annee === p.fin.annee && p.debut.mois === 1 && p.fin.mois === 12;
}

export function libelleMois(m: MoisRef, court = false): string {
  return `${(court ? MOIS_COURTS : MOIS_LONGS)[m.mois - 1]} ${m.annee}`;
}

export function libellePeriode(p: Periode): string {
  if (estAnneeComplete(p)) return `année ${p.debut.annee}`;
  const mois = moisDeLaPeriode(p);
  if (mois.length === 1) return libelleMois(mois[0]);
  if (p.preset === "trimestre") return `${Math.floor((p.debut.mois - 1) / 3) + 1}e trimestre ${p.debut.annee}`;
  const debut = mois[0];
  const fin = mois[mois.length - 1];
  return debut.annee === fin.annee
    ? `${MOIS_LONGS[debut.mois - 1]} à ${libelleMois(fin)}`
    : `${libelleMois(debut)} à ${libelleMois(fin)}`;
}

/** Valeur pour <input type="month">. */
export function versInputMois(m: MoisRef): string {
  return `${m.annee}-${String(m.mois).padStart(2, "0")}`;
}

export function depuisInputMois(value: string): MoisRef | null {
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (!match) return null;
  const mois = Number(match[2]);
  return mois >= 1 && mois <= 12 ? { annee: Number(match[1]), mois } : null;
}

/**
 * Paramètres attendus par /api/rapports/pdf et /api/rapports/excel.
 * Ces routes n'acceptent qu'un mois ou une année entière : une période de
 * plusieurs mois est exportée sur l'année civile de fin (voir `exportApproximatif`).
 */
export function parametresExport(p: Periode, camionIds: string[]): URLSearchParams {
  const q = new URLSearchParams();
  const mois = moisDeLaPeriode(p);
  if (mois.length === 1) q.set("mois", String(mois[0].mois));
  q.set("annee", String(mois.length === 1 ? mois[0].annee : p.fin.annee));
  if (camionIds.length) q.set("camionIds", camionIds.join(","));
  q.set("types", "carburant,maintenance");
  return q;
}

export function exportApproximatif(p: Periode): boolean {
  return moisDeLaPeriode(p).length > 1 && !estAnneeComplete(p);
}
