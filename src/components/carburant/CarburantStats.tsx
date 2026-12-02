"use client";

import { useMemo } from "react";
import { Fuel, Receipt, Scale, Wallet } from "lucide-react";
import { StatCard } from "@/components/ui";
import { fcfa, fcfaCompact, pourcent, variation } from "@/lib/format";
import { cn } from "@/lib/utils";
import { bornesPeriode, depensesSur, PERIODES } from "./compute";
import type { DossierCarburant, DossierRow, Periode } from "./types";

interface CarburantStatsProps {
  /** Tous les dossiers (pour les dépenses mensuelles et les prévisions engagées). */
  dossiers: DossierCarburant[];
  allRows: DossierRow[];
  /** Dossiers filtrés par camion et période (écart, justificatifs). */
  periodRows: DossierRow[];
  periode: Periode;
  loading: boolean;
  onShowControles: () => void;
}

export function CarburantStats({ dossiers, allRows, periodRows, periode, loading, onShowControles }: CarburantStatsProps) {
  const stats = useMemo(() => {
    const now = new Date();
    const mois = bornesPeriode("mois", now)!;
    const precedent = bornesPeriode("mois_precedent", now)!;
    const depMois = depensesSur(dossiers, mois);
    const depPrec = depensesSur(dossiers, precedent);

    const ouverts = allRows.filter((r) => r.dossier.statut === "EN_COURS");
    const engage = ouverts.reduce((s, r) => s + r.prevision, 0);
    const resteEngage = ouverts.reduce((s, r) => s + Math.max(0, r.prevision - r.reel), 0);

    const comparables = periodRows.filter((r) => r.prevision > 0 && r.reel > 0);
    const prevu = comparables.reduce((s, r) => s + r.prevision, 0);
    const reel = comparables.reduce((s, r) => s + r.reel, 0);

    return {
      depMois,
      depPrec,
      variationMois: variation(depMois, depPrec),
      moisPrecedent: precedent.debut.toLocaleDateString("fr-FR", { month: "long" }),
      engage,
      resteEngage,
      nbOuverts: ouverts.length,
      ecart: reel - prevu,
      ecartPct: prevu > 0 ? ((reel - prevu) / prevu) * 100 : null,
      nbComparables: comparables.length,
      nonJustifie: periodRows.reduce((s, r) => s + r.nonJustifie, 0),
      sansRecu: periodRows.reduce((s, r) => s + r.mouvementsSansRecu, 0),
      dossiersNonJustifies: periodRows.filter((r) => r.nonJustifie > 1).length,
    };
  }, [dossiers, allRows, periodRows]);

  const libellePeriode = PERIODES.find((p) => p.value === periode)?.label.toLowerCase() ?? "";

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <StatCard
        title="Dépenses du mois"
        icon={<Fuel />}
        loading={loading}
        value={fcfaCompact(stats.depMois)}
        fullValue={fcfa(stats.depMois)}
        subtitle={
          stats.variationMois === null ? (
            `Aucune dépense en ${stats.moisPrecedent}`
          ) : (
            <span>
              <span
                className={cn(
                  "tabular font-medium",
                  stats.variationMois > 0 ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"
                )}
              >
                {stats.variationMois > 0 ? "+" : ""}
                {pourcent(stats.variationMois)}
              </span>{" "}
              par rapport à {stats.moisPrecedent}
            </span>
          )
        }
      />
      <StatCard
        title="Prévisions engagées"
        icon={<Wallet />}
        loading={loading}
        value={fcfaCompact(stats.engage)}
        fullValue={fcfa(stats.engage)}
        subtitle={`${stats.nbOuverts} dossier${stats.nbOuverts > 1 ? "s" : ""} ouvert${stats.nbOuverts > 1 ? "s" : ""} · reste ${fcfaCompact(stats.resteEngage)}`}
      />
      <StatCard
        title="Écart prévision / réel"
        icon={<Scale />}
        loading={loading}
        tone={stats.nbComparables === 0 ? "neutral" : stats.ecart > 0 ? ((stats.ecartPct ?? 0) > 10 ? "danger" : "warning") : "success"}
        value={stats.nbComparables === 0 ? "—" : `${stats.ecart > 0 ? "+" : ""}${fcfaCompact(stats.ecart)}`}
        fullValue={stats.nbComparables ? fcfa(stats.ecart) : undefined}
        subtitle={
          stats.nbComparables === 0
            ? `Aucun dossier comparable, ${libellePeriode}`
            : `${stats.ecart > 0 ? "+" : ""}${pourcent(stats.ecartPct, 1)} sur ${stats.nbComparables} dossier${stats.nbComparables > 1 ? "s" : ""}, ${libellePeriode}`
        }
      />
      <StatCard
        title="Dépenses non justifiées"
        icon={<Receipt />}
        loading={loading}
        tone={stats.nonJustifie > 1 ? "danger" : "success"}
        value={fcfaCompact(stats.nonJustifie)}
        fullValue={fcfa(stats.nonJustifie)}
        onClick={onShowControles}
        subtitle={`${stats.dossiersNonJustifies} dossier${stats.dossiersNonJustifies > 1 ? "s" : ""} · ${stats.sansRecu} mouvement${stats.sansRecu > 1 ? "s" : ""} sans reçu`}
      />
    </div>
  );
}
