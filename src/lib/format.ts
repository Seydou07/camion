/**
 * Formatage des nombres, montants et dates (locale fr, franc CFA).
 * Utilisable côté client et côté serveur (journal, PDF).
 * Les valeurs absentes ou invalides renvoient « — » au lieu de « NaN » ou
 * « Invalid Date ».
 */

const nf0 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

const EMPTY = "—";

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function toDate(value: unknown): Date | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value as string);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** 1 250 000 F */
export function fcfa(value: unknown): string {
  const n = toNumber(value);
  return n === null ? EMPTY : `${nf0.format(n)} F`;
}

/** Variante tolérante pour les messages du journal : 0 F si absent. */
export function formatMontant(n: number | null | undefined): string {
  return `${nf0.format(Math.round(n || 0))} F`;
}

/** 1,3 M F · 450 k F · 900 F */
export function fcfaCompact(value: unknown): string {
  const n = toNumber(value);
  if (n === null) return EMPTY;
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${nf1.format(n / 1_000_000)} M F`;
  if (abs >= 10_000) return `${nf0.format(n / 1_000)} k F`;
  return `${nf0.format(n)} F`;
}

export function nombre(value: unknown, decimals: 0 | 1 | 2 = 0): string {
  const n = toNumber(value);
  if (n === null) return EMPTY;
  return (decimals === 0 ? nf0 : decimals === 1 ? nf1 : nf2).format(n);
}

export function km(value: unknown): string {
  const n = toNumber(value);
  return n === null ? EMPTY : `${nf0.format(n)} km`;
}

export function litres(value: unknown): string {
  const n = toNumber(value);
  return n === null ? EMPTY : `${nf1.format(n)} L`;
}

export function pourcent(value: unknown, decimals: 0 | 1 = 0): string {
  const n = toNumber(value);
  return n === null ? EMPTY : `${(decimals ? nf1 : nf0).format(n)} %`;
}

/** Prénom + nom sans espaces superflus. */
export function nomComplet(prenom?: string | null, nom?: string | null): string {
  return [prenom, nom]
    .map((v) => (v || "").trim())
    .filter(Boolean)
    .join(" ");
}

/** 12/11/2026 */
export function date(value: unknown): string {
  const d = toDate(value);
  return d ? d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" }) : EMPTY;
}

/** 12 nov. 2026 */
export function dateCourte(value: unknown): string {
  const d = toDate(value);
  return d ? d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : EMPTY;
}

/** 12 novembre 2026 */
export function dateLongue(value: unknown): string {
  const d = toDate(value);
  return d ? d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : EMPTY;
}

/** 12/11/2026 14:30 */
export function dateHeure(value: unknown): string {
  const d = toDate(value);
  if (!d) return EMPTY;
  return `${date(d)} ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
}

/** Nombre de jours entiers entre aujourd'hui et la date (négatif si passée). */
export function joursRestants(value: unknown): number | null {
  const d = toDate(value);
  if (!d) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(d);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

/** « dans 12 j » · « aujourd'hui » · « il y a 3 j » */
export function echeance(value: unknown): string {
  const j = joursRestants(value);
  if (j === null) return EMPTY;
  if (j === 0) return "aujourd'hui";
  if (j === 1) return "demain";
  if (j === -1) return "hier";
  return j > 0 ? `dans ${j} j` : `il y a ${-j} j`;
}

/** Tonalité d'une échéance : dépassée, proche (≤ seuil), lointaine. */
export function toneEcheance(value: unknown, seuilJours = 30): "danger" | "warning" | "neutral" {
  const j = joursRestants(value);
  if (j === null) return "neutral";
  if (j < 0) return "danger";
  if (j <= seuilJours) return "warning";
  return "neutral";
}

/** Durée lisible entre deux dates : « 2 j 5 h », « 3 h 20 ». */
export function duree(debut: unknown, fin: unknown = new Date()): string {
  const a = toDate(debut);
  const b = toDate(fin);
  if (!a || !b) return EMPTY;
  const minutes = Math.max(0, Math.round((b.getTime() - a.getTime()) / 60_000));
  const jours = Math.floor(minutes / 1440);
  const heures = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  if (jours > 0) return `${jours} j ${heures} h`;
  if (heures > 0) return `${heures} h ${mins.toString().padStart(2, "0")}`;
  return `${mins} min`;
}

/** Valeur pour <input type="datetime-local"> à l'heure locale (et non UTC). */
export function toDateTimeLocal(value: unknown = new Date()): string {
  const d = toDate(value) ?? new Date();
  const offset = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 16);
}

/** Valeur pour <input type="date"> à l'heure locale. */
export function toDateInput(value: unknown): string {
  const d = toDate(value);
  if (!d) return "";
  const offset = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 10);
}

/** Variation en % entre deux valeurs (null si la base est nulle). */
export function variation(actuel: number, precedent: number): number | null {
  if (!precedent) return null;
  return ((actuel - precedent) / precedent) * 100;
}
