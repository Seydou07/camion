"use client";

import { useMemo } from "react";
import { Fuel, Gauge, ShieldAlert, Droplets, Route } from "lucide-react";
import { StatCard } from "@/components/ui";
import { fcfa, fcfaCompact, km, litres, nombre, pourcent, variation } from "@/lib/format";
import { cn } from "@/lib/utils";
import { bornesPeriode, depensesSur, litresSur } from "./compute";
import type { Anomalie, DossierCarburant, AnalyseResponse } from "./types";

interface CarburantStatsProps {
  dossiers: DossierCarburant[];
  analyse: AnalyseResponse | undefined;
  /** Toutes les anomalies (GET /api/carburant/controles). */
  anomalies: Anomalie[] | undefined;
  loading: boolean;
  onShowControles: () => void;
}

const JOURS_ANOMALIES = 30;

function Variation({ valeur, inverse = false }: { valeur: number | null; inverse?: boolean }) {
  if (valeur === null) return null;
  const hausse = valeur > 0;
  const mauvais = inverse ? !hausse : hausse;
  return (
    <span className={cn("tabular font-medium", mauvais ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400")}>
      {hausse ? "+" : ""}
      {pourcent(valeur)}
    </span>
  );
}

export function CarburantStats({ dossiers, analyse, anomalies, loading, onShowControles }: CarburantStatsProps) {
  const stats = useMemo(() => {
    const now = new Date();
    const mois = bornesPeriode("mois", now)!;
    const precedent = bornesPeriode("mois_precedent", now)!;
    const depMois = depensesSur(dossiers, mois);
    const depPrec = depensesSur(dossiers, precedent);
    const litMois = litresSur(dossiers, mois);
    const litPrec = litresSur(dossiers, precedent);
    const depuis = now.getTime() - JOURS_ANOMALIES * 86_400_000;
    const recentes = (anomalies ?? []).filter((a) => a.gravite !== "info" && new Date(a.date).getTime() >= depuis);
    return {
      depMois,
      varDep: variation(depMois, depPrec),
      litMois,
      varLit: variation(litMois, litPrec),
      moisPrecedent: precedent.debut.toLocaleDateString("fr-FR", { month: "long" }),
      anomalies: recentes.length,
      critiques: recentes.filter((a) => a.gravite === "critique").length,
    };
  }, [dossiers, anomalies]);

  const flotte = analyse?.flotte;

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <StatCard
        title="Dépenses du mois"
        icon={<Fuel />}
        loading={loading}
        value={fcfaCompact(stats.depMois)}
        fullValue={fcfa(stats.depMois)}
        subtitle={
          stats.varDep === null ? (
            `Aucune dépense en ${stats.moisPrecedent}`
          ) : (
            <span>
              <Variation valeur={stats.varDep} /> par rapport à {stats.moisPrecedent}
            </span>
          )
        }
      />
      <StatCard
        title="Litres du mois"
        icon={<Droplets />}
        loading={loading}
        value={litres(Math.round(stats.litMois))}
        subtitle={
          stats.varLit === null ? (
            `Aucun litre en ${stats.moisPrecedent}`
          ) : (
            <span>
              <Variation valeur={stats.varLit} /> par rapport à {stats.moisPrecedent}
            </span>
          )
        }
      />
      <StatCard
        title="Consommation flotte"
        icon={<Gauge />}
        loading={!analyse}
        value={flotte?.l100 != null ? `${nombre(flotte.l100, 1)} L/100` : "—"}
        subtitle={
          flotte && flotte.nbSegments > 0
            ? `${km(flotte.distance)} · ${flotte.jours} derniers jours`
            : "2 pleins complets par camion requis"
        }
      />
      <StatCard
        title="Coût au km flotte"
        icon={<Route />}
        loading={!analyse}
        value={flotte?.coutKm != null ? `${nombre(flotte.coutKm)} F/km` : "—"}
        subtitle={flotte && flotte.nbSegments > 0 ? `${flotte.nbSegments} segments · ${flotte.jours} jours` : "Aucun segment calculable"}
      />
      <StatCard
        title="Anomalies à traiter"
        icon={<ShieldAlert />}
        loading={!anomalies}
        tone={stats.critiques > 0 ? "danger" : stats.anomalies > 0 ? "warning" : "success"}
        value={nombre(stats.anomalies)}
        onClick={onShowControles}
        subtitle={`dont ${stats.critiques} critique${stats.critiques > 1 ? "s" : ""} · ${JOURS_ANOMALIES} jours`}
      />
    </div>
  );
}
