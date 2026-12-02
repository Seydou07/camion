"use client";

import { Truck } from "lucide-react";
import { Progress } from "@/components/ui";
import { cn } from "@/lib/utils";
import { echeance, km, pourcent } from "@/lib/format";
import type { CamionBase } from "./types";
import { budgetPourcent, libelleVidange, prochaineEcheance, vidangeInfo } from "./utils";

export const toneText = {
  danger: "text-red-700 dark:text-red-400",
  warning: "text-amber-700 dark:text-amber-400",
  neutral: "text-slate-700 dark:text-slate-300",
} as const;

/** Vignette du véhicule : photo si disponible, sinon pictogramme discret. */
export function VehiculeVignette({ photo, className }: { photo: string | null; className?: string }) {
  return (
    <span
      className={cn(
        "flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400",
        className
      )}
    >
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- URL Supabase publique, domaine non déclaré pour next/image
        <img src={photo} alt="" className="size-full object-cover" loading="lazy" />
      ) : (
        <Truck className="size-4" />
      )}
    </span>
  );
}

/** État de la vidange lu dans le plan d'entretien : « dans 2 300 km », « dépassée de 450 km », « À renseigner ». */
export function VidangeCellule({ camion, compact }: { camion: CamionBase; compact?: boolean }) {
  const v = vidangeInfo(camion);
  if (v.statut === "non_planifiee") return <span className="whitespace-nowrap text-slate-400">Non planifiée</span>;
  if (v.statut === "a_renseigner") {
    return (
      <span className="inline-flex flex-col items-end leading-tight">
        <span className={cn("whitespace-nowrap font-medium", toneText.warning)}>À renseigner</span>
        {!compact && <span className="whitespace-nowrap text-xs text-slate-500">dernière vidange inconnue</span>}
      </span>
    );
  }
  return (
    <span className="tabular inline-flex flex-col items-end leading-tight">
      <span className={cn("whitespace-nowrap font-medium", toneText[v.tone])}>{libelleVidange(v)}</span>
      {!compact && v.prochaineKm !== null && <span className="whitespace-nowrap text-xs text-slate-500">à {km(v.prochaineKm)}</span>}
    </span>
  );
}

/** Échéance administrative la plus proche. */
export function EcheanceCellule({ camion }: { camion: CamionBase }) {
  const e = prochaineEcheance(camion);
  if (!e) return <span className="text-slate-400">Non renseignée</span>;
  return (
    <span className="inline-flex flex-col leading-tight">
      <span className={cn("font-medium", toneText[e.tone])}>{echeance(e.date)}</span>
      <span className="text-xs text-slate-500">{e.label}</span>
    </span>
  );
}

/** Budget consommé sur la dotation annuelle. */
export function BudgetCellule({ consomme, dotation }: { consomme: number; dotation: number | null }) {
  const pct = budgetPourcent(consomme, dotation);
  if (pct === null) return <span className="text-slate-400">Sans dotation</span>;
  return (
    <div className="flex min-w-28 items-center gap-2">
      <Progress value={pct} className="flex-1" />
      <span
        className={cn(
          "tabular w-11 text-right text-xs",
          pct >= 100 ? toneText.danger : pct >= 80 ? toneText.warning : "text-slate-500"
        )}
      >
        {pourcent(pct)}
      </span>
    </div>
  );
}
