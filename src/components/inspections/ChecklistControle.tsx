"use client";

import { CheckCheck, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/lib/utils";
import {
  CHECKLIST_STANDARD,
  GRAVITES,
  GRAVITE_INFO,
  GROUPES_CONTROLE,
  bilanSaisie,
  saisieVierge,
  type Gravite,
  type PointControle,
  type ResultatPoint,
  type SaisieControle,
  type SaisiePoint,
} from "@/lib/inspection";

interface ChecklistControleProps {
  value: SaisieControle;
  onChange: (value: SaisieControle) => void;
  /** Affiche les points non renseignés en erreur (après une tentative d'envoi). */
  montrerManquants?: boolean;
  disabled?: boolean;
}

const BOUTONS: { valeur: ResultatPoint; libelle: string; actif: string }[] = [
  {
    valeur: "ok",
    libelle: "OK",
    actif: "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-600",
  },
  {
    valeur: "defaut",
    libelle: "Défaut",
    actif: "border-red-600 bg-red-600 text-white dark:border-red-500 dark:bg-red-600",
  },
  {
    valeur: "na",
    libelle: "N/A",
    actif: "border-slate-500 bg-slate-500 text-white dark:border-slate-500 dark:bg-slate-600",
  },
];

const TONS_GRAVITE: Record<Gravite, string> = {
  mineure: "border-slate-500 bg-slate-600 text-white",
  majeure: "border-amber-500 bg-amber-500 text-white dark:bg-amber-600",
  critique: "border-red-600 bg-red-600 text-white",
};

/**
 * Check-list compacte : OK / Défaut / Non applicable par point, avec gravité
 * et commentaire pour chaque défaut. « Tout est conforme » renseigne d'un
 * clic les points restants ; il ne reste qu'à marquer les défauts.
 */
export function ChecklistControle({ value, onChange, montrerManquants, disabled }: ChecklistControleProps) {
  const bilan = bilanSaisie(value);

  const maj = (code: string, patch: Partial<SaisiePoint>) =>
    onChange({ ...value, [code]: { ...value[code], ...patch } });

  const toutConforme = () =>
    onChange(
      Object.fromEntries(
        CHECKLIST_STANDARD.map((p) => [p.code, value[p.code]?.resultat ? value[p.code] : { ...value[p.code], resultat: "ok" }])
      ) as SaisieControle
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 dark:border-slate-800 dark:bg-slate-800/40 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[13px] text-slate-700 dark:text-slate-300">
          <span className="tabular font-medium">
            {bilan.renseignes} / {bilan.total}
          </span>{" "}
          points renseignés
          {bilan.defauts.length > 0 && (
            <>
              {" · "}
              <span className="font-medium text-red-700 dark:text-red-400">
                {bilan.defauts.length} défaut{bilan.defauts.length > 1 ? "s" : ""}
              </span>
            </>
          )}
        </p>
        <div className="flex gap-2">
          {bilan.renseignes > 0 && (
            <Button type="button" size="sm" variant="ghost" icon={<RotateCcw />} onClick={() => onChange(saisieVierge())} disabled={disabled}>
              Effacer
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="secondary"
            icon={<CheckCheck />}
            onClick={toutConforme}
            disabled={disabled || bilan.complet}
          >
            {bilan.renseignes === 0 ? "Tout est conforme" : "Le reste est conforme"}
          </Button>
        </div>
      </div>

      {GROUPES_CONTROLE.map((groupe) => {
        const points = CHECKLIST_STANDARD.filter((p) => p.groupe === groupe);
        return (
          <fieldset key={groupe} className="space-y-1">
            <legend className="mb-1 text-[13px] font-semibold text-slate-900 dark:text-slate-100">{groupe}</legend>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {points.map((p) => (
                <LignePoint
                  key={p.code}
                  point={p}
                  saisie={value[p.code]}
                  manquant={!!montrerManquants && !value[p.code]?.resultat}
                  disabled={disabled}
                  onChange={(patch) => maj(p.code, patch)}
                />
              ))}
            </ul>
          </fieldset>
        );
      })}
    </div>
  );
}

function LignePoint({
  point,
  saisie,
  manquant,
  disabled,
  onChange,
}: {
  point: PointControle;
  saisie: SaisiePoint | undefined;
  manquant: boolean;
  disabled?: boolean;
  onChange: (patch: Partial<SaisiePoint>) => void;
}) {
  const resultat = saisie?.resultat ?? null;
  const enDefaut = resultat === "defaut";
  return (
    <li className={cn("px-3 py-2", enDefaut && "bg-red-50/60 dark:bg-red-950/20", manquant && "bg-amber-50/70 dark:bg-amber-950/20")}>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-slate-800 dark:text-slate-200">{point.libelle}</p>
          {point.aide && <p className="text-xs text-slate-500 dark:text-slate-400">{point.aide}</p>}
        </div>
        <div role="radiogroup" aria-label={point.libelle} className="flex shrink-0 gap-1">
          {BOUTONS.map((b) => {
            const actif = resultat === b.valeur;
            return (
              <button
                key={b.valeur}
                type="button"
                role="radio"
                aria-checked={actif}
                disabled={disabled}
                onClick={() => onChange({ resultat: actif ? null : b.valeur })}
                className={cn(
                  "h-8 min-w-[2.75rem] cursor-pointer rounded-md border px-2 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                  actif
                    ? b.actif
                    : "border-slate-300 bg-white text-slate-600 hover:border-slate-400 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-500"
                )}
              >
                {b.libelle}
              </button>
            );
          })}
        </div>
      </div>
      {enDefaut && saisie && (
        <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
          <div role="radiogroup" aria-label={`Gravité : ${point.libelle}`} className="flex shrink-0 gap-1">
            {GRAVITES.map((g) => {
              const actif = saisie.gravite === g;
              return (
                <button
                  key={g}
                  type="button"
                  role="radio"
                  aria-checked={actif}
                  title={GRAVITE_INFO[g].aide}
                  disabled={disabled}
                  onClick={() => onChange({ gravite: g })}
                  className={cn(
                    "h-7 cursor-pointer rounded-md border px-2 text-xs font-medium transition-colors",
                    actif
                      ? TONS_GRAVITE[g]
                      : "border-slate-300 bg-white text-slate-600 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  )}
                >
                  {GRAVITE_INFO[g].label}
                </button>
              );
            })}
          </div>
          <input
            type="text"
            value={saisie.commentaire}
            onChange={(e) => onChange({ commentaire: e.target.value })}
            placeholder="Précisez le défaut (facultatif)"
            maxLength={1000}
            disabled={disabled}
            aria-label={`Commentaire : ${point.libelle}`}
            className="h-8 w-full min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2.5 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>
      )}
    </li>
  );
}
