import { cn } from "@/lib/utils";
import { date, echeance, km } from "@/lib/format";
import type { CamionBase } from "../types";
import { echeancesAdministratives, libelleVidange, vidangeInfo } from "../utils";

type Tone = "danger" | "warning" | "neutral";

const cadre: Record<Tone, string> = {
  danger: "border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/40",
  warning: "border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40",
  neutral: "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900",
};

const texte: Record<Tone, string> = {
  danger: "text-red-700 dark:text-red-400",
  warning: "text-amber-800 dark:text-amber-300",
  neutral: "text-slate-900 dark:text-white",
};

function Tuile({ label, valeur, detail, tone }: { label: string; valeur: string; detail: string; tone: Tone }) {
  return (
    <div className={cn("min-w-0 rounded-xl border px-4 py-3", cadre[tone])}>
      <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
      <p className={cn("tabular mt-0.5 truncate text-[15px] font-semibold", texte[tone])}>{valeur}</p>
      <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">{detail}</p>
    </div>
  );
}

/** Bandeau des échéances : assurance, visite technique, carte grise, vidange (plan d'entretien). */
export function BandeauEcheances({ camion }: { camion: CamionBase }) {
  const admin = echeancesAdministratives(camion);
  const vidange = vidangeInfo(camion);

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {admin.map((e) => (
        <Tuile
          key={e.type}
          label={e.label}
          tone={e.tone}
          valeur={
            e.jours === null
              ? e.type === "carte_grise"
                ? "Sans expiration"
                : "Non renseignée"
              : e.jours < 0
                ? `Expirée ${echeance(e.date)}`
                : `Expire ${echeance(e.date)}`
          }
          detail={e.date ? `le ${date(e.date)}` : "aucune date saisie"}
        />
      ))}
      <Tuile
        label="Vidange"
        tone={vidange.tone}
        valeur={
          vidange.statut === "non_planifiee"
            ? "Non planifiée"
            : vidange.statut === "a_renseigner"
              ? "À renseigner"
              : libelleVidange(vidange).replace(/^./, (c) => c.toUpperCase())
        }
        detail={
          vidange.statut === "non_planifiee"
            ? "aucun plan de vidange"
            : vidange.statut === "a_renseigner"
              ? "dernière vidange inconnue"
              : [vidange.prochaineKm !== null ? `à ${km(vidange.prochaineKm)}` : null, vidange.dateLimite ? `le ${date(vidange.dateLimite)}` : null]
                  .filter(Boolean)
                  .join(" ou ")
        }
      />
    </div>
  );
}
