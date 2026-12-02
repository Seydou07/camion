import { km, nombre } from "@/lib/format";
import { ORDRE_ECHEANCE, estPlanActif, type StatutEcheance } from "@/lib/maintenance";
import type { MaintenancePlanifiee, Reparation } from "./types";

export type Urgence = StatutEcheance;

export interface PlanLigne extends MaintenancePlanifiee {
  /** Kilomètres restants (null : pas de critère km, ou réalisation à renseigner). */
  kmRestants: number | null;
  jours: number | null;
  urgence: Urgence;
}

export function estActive(statut: string): boolean {
  return estPlanActif(statut);
}

/** Le statut d'échéance est calculé par le serveur ; repli prudent si absent. */
export function enrichirPlan(m: MaintenancePlanifiee): PlanLigne {
  const e = m.echeance;
  const urgence: Urgence = e?.statut ?? (estActive(m.statut) ? "a_jour" : m.statut === "annule" ? "annule" : "realise");
  return { ...m, kmRestants: e?.kmRestants ?? null, jours: e?.joursRestants ?? null, urgence };
}

/** Les plus urgentes d'abord, puis par kilomètres restants. */
export function trierPlan(a: PlanLigne, b: PlanLigne): number {
  return (
    ORDRE_ECHEANCE[a.urgence] - ORDRE_ECHEANCE[b.urgence] ||
    (a.kmRestants ?? Number.MAX_SAFE_INTEGER) - (b.kmRestants ?? Number.MAX_SAFE_INTEGER)
  );
}

export const estTerminee = (u: Urgence) => u === "realise" || u === "annule";

/** « Tous les 5 000 km ou 180 jours » */
export function libelleIntervalle(p: Pick<MaintenancePlanifiee, "frequenceKilometrage" | "frequenceJours">): string | null {
  const parties: string[] = [];
  if (p.frequenceKilometrage) parties.push(`${nombre(p.frequenceKilometrage)} km`);
  if (p.frequenceJours) parties.push(`${nombre(p.frequenceJours)} jours`);
  return parties.length ? `Tous les ${parties.join(" ou ")}` : null;
}

/** Texte court du reste : « dans 1 200 km », « en retard de 300 km ». */
export function libelleReste(l: Pick<PlanLigne, "kmRestants" | "jours" | "urgence">): string {
  if (l.urgence === "a_renseigner") return "Dernière réalisation à renseigner";
  if (estTerminee(l.urgence)) return "—";
  const parties: string[] = [];
  if (l.kmRestants !== null) {
    parties.push(l.kmRestants <= 0 ? `en retard de ${km(-l.kmRestants)}` : `dans ${km(l.kmRestants)}`);
  }
  if (l.jours !== null) {
    parties.push(l.jours < 0 ? `en retard de ${nombre(-l.jours)} j` : l.jours === 0 ? "aujourd'hui" : `dans ${nombre(l.jours)} j`);
  }
  return parties.join(" · ") || "—";
}

export function estDuMois(value: string, ref = new Date()): boolean {
  const d = new Date(value);
  return d.getFullYear() === ref.getFullYear() && d.getMonth() === ref.getMonth();
}

/** Coût engagé : une réparation annulée ne compte pas. */
export function coutEngage(r: Reparation): number {
  return r.statut === "annulee" ? 0 : r.cout || 0;
}

/** Export CSV (séparateur « ; », BOM UTF-8 : s'ouvre correctement dans Excel en français). */
export function telechargerCsv(nom: string, entetes: string[], lignes: (string | number)[][]) {
  const echapper = (v: string | number) => {
    const s = typeof v === "number" ? String(v).replace(".", ",") : v;
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const contenu = [entetes, ...lignes].map((l) => l.map(echapper).join(";")).join("\r\n");
  const blob = new Blob(["﻿" + contenu], { type: "text/csv;charset=utf-8" });
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
