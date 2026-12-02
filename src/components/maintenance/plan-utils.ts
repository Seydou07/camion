import { joursRestants } from "@/lib/format";
import type { MaintenancePlanifiee, Reparation } from "./types";

/** Seuils « à prévoir » : échéance dans 30 jours ou 1 000 km. */
export const SEUIL_JOURS = 30;
export const SEUIL_KM = 1000;

export type Urgence = "retard" | "proche" | "normal" | "termine";

export interface PlanLigne extends MaintenancePlanifiee {
  kmRestants: number;
  jours: number | null;
  urgence: Urgence;
}

export function estActive(statut: string): boolean {
  return statut === "planifie" || statut === "en_retard";
}

export function enrichirPlan(m: MaintenancePlanifiee): PlanLigne {
  const kmActuel = m.camion?.kilometrageActuel ?? 0;
  const kmRestants = m.kilometrageCible - kmActuel;
  const jours = m.dateLimite ? joursRestants(m.dateLimite) : null;
  let urgence: Urgence = "normal";
  if (!estActive(m.statut)) urgence = "termine";
  else if (m.statut === "en_retard" || kmRestants <= 0 || (jours !== null && jours < 0)) urgence = "retard";
  else if (kmRestants <= SEUIL_KM || (jours !== null && jours <= SEUIL_JOURS)) urgence = "proche";
  return { ...m, kmRestants, jours, urgence };
}

const ordreUrgence: Record<Urgence, number> = { retard: 0, proche: 1, normal: 2, termine: 3 };

/** Les plus urgentes d'abord, puis par kilomètres restants. */
export function trierPlan(a: PlanLigne, b: PlanLigne): number {
  return ordreUrgence[a.urgence] - ordreUrgence[b.urgence] || a.kmRestants - b.kmRestants;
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
