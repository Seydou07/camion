"use client";

import { Download } from "lucide-react";
import { Badge, Button, DataTable, Progress, TableCard, Toolbar, type Column } from "@/components/ui";
import { dateCourte, fcfa, km, litres, nombre, pourcent } from "@/lib/format";
import { cn } from "@/lib/utils";
import { telechargerCsv, dateCsv } from "./csv";
import type { AnalyseCamionApi, SeuilsCarburant } from "./types";

interface CamionsTabProps {
  rows: AnalyseCamionApi[];
  seuils: SeuilsCarburant | undefined;
  loading: boolean;
  /** Ouvre le journal carburant du camion. */
  onSelectCamion: (camionId: number) => void;
}

/**
 * Consommation réelle (plein complet à plein complet) comparée à la référence
 * du camion, coût au km, budget annuel et dernier plein.
 */
export function CamionsTab({ rows, seuils, loading, onSelectCamion }: CamionsTabProps) {
  const annee = new Date().getFullYear();

  const exporter = () => {
    telechargerCsv(
      `carburant_par_camion_${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "Camion",
        "Consommation (L/100 km)",
        "Référence (L/100 km)",
        "Écart (%)",
        "Coût au km (F)",
        "Distance analysée (km)",
        "Carburant de l'année (F)",
        "Dotation annuelle (F)",
        "Consommé tous postes (F)",
        "Dernier plein",
        "Capacité réservoir (L)",
        "Anomalies",
      ],
      rows.map((r) => [
        r.camion.immatriculation,
        r.consommation,
        r.reference,
        r.ecartReferencePct,
        r.coutKm,
        r.distance || null,
        r.carburantAnnee,
        r.camion.dotationAnnuelle,
        r.camion.budgetConsomme,
        dateCsv(r.dernierPlein?.date),
        r.camion.capaciteReservoir,
        r.nbAnomalies,
      ])
    );
  };

  const columns: Column<AnalyseCamionApi>[] = [
    {
      key: "camion",
      header: "Camion",
      render: (r) => (
        <div className="min-w-0">
          <p className="whitespace-nowrap font-medium text-slate-900 dark:text-slate-100">{r.camion.immatriculation}</p>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            {[r.camion.marque, r.camion.capaciteReservoir ? `${r.camion.capaciteReservoir} L` : "réservoir ?"].filter(Boolean).join(" · ")}
          </p>
        </div>
      ),
    },
    {
      key: "conso",
      header: "Consommation",
      align: "right",
      render: (r) => {
        const e = r.ecartReferencePct;
        const tone =
          e === null || !seuils
            ? "text-slate-900 dark:text-slate-100"
            : e > seuils.consoHaussePct
              ? "text-red-700 dark:text-red-400"
              : e < -seuils.consoBaissePct
                ? "text-amber-700 dark:text-amber-400"
                : "text-slate-900 dark:text-slate-100";
        return r.consommation === null ? (
          <span className="text-xs text-slate-400" title="Deux pleins complets avec compteur sont nécessaires">
            Pas assez de pleins
          </span>
        ) : (
          <div className="whitespace-nowrap">
            <p className={cn("tabular font-medium", tone)}>{nombre(r.consommation, 1)} L/100</p>
            <p className="tabular text-xs text-slate-500 dark:text-slate-400">
              {r.reference !== null ? `réf. ${nombre(r.reference, 1)}${e !== null ? ` (${e > 0 ? "+" : ""}${pourcent(e)})` : ""}` : "sans référence"}
            </p>
          </div>
        );
      },
    },
    {
      key: "coutKm",
      header: "Coût au km",
      align: "right",
      hideBelow: "sm",
      render: (r) =>
        r.coutKm === null ? (
          <span className="text-slate-400">—</span>
        ) : (
          <div className="whitespace-nowrap">
            <p className="tabular">{nombre(r.coutKm)} F</p>
            <p className="tabular text-xs text-slate-500 dark:text-slate-400">sur {km(r.distance)}</p>
          </div>
        ),
    },
    {
      key: "budget",
      header: `Budget ${annee}`,
      className: "min-w-[9rem]",
      hideBelow: "md",
      render: (r) => {
        const dotation = r.camion.dotationAnnuelle && r.camion.dotationAnnuelle > 0 ? r.camion.dotationAnnuelle : null;
        const pct = dotation ? (r.camion.budgetConsomme / dotation) * 100 : null;
        return dotation === null ? (
          <div className="whitespace-nowrap">
            <p className="text-xs text-slate-400">Sans plafond</p>
            <p className="tabular text-xs text-slate-500 dark:text-slate-400">carburant {fcfa(r.carburantAnnee)}</p>
          </div>
        ) : (
          <div className="space-y-1">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span
                className={cn(
                  "tabular font-medium",
                  pct! >= 100 ? "text-red-700 dark:text-red-400" : pct! >= 80 ? "text-amber-700 dark:text-amber-400" : "text-slate-600 dark:text-slate-300"
                )}
              >
                {pourcent(pct)}
              </span>
              <span className="tabular text-slate-500 dark:text-slate-400">{fcfa(dotation)}</span>
            </div>
            <Progress value={r.camion.budgetConsomme} max={dotation} />
            <p className="tabular text-xs text-slate-500 dark:text-slate-400">dont carburant {fcfa(r.carburantAnnee)}</p>
          </div>
        );
      },
    },
    {
      key: "dernier",
      header: "Dernier plein",
      hideBelow: "lg",
      render: (r) =>
        r.dernierPlein ? (
          <div className="whitespace-nowrap">
            <p className="tabular">{dateCourte(r.dernierPlein.date)}</p>
            <p className="tabular text-xs text-slate-500 dark:text-slate-400">
              {[litres(r.dernierPlein.litres), r.dernierPlein.kilometrage ? km(r.dernierPlein.kilometrage) : null].filter(Boolean).join(" · ")}
            </p>
          </div>
        ) : (
          <span className="text-xs text-slate-400">Aucun</span>
        ),
    },
    {
      key: "controle",
      header: "Anomalies",
      align: "right",
      render: (r) =>
        r.nbAnomalies === 0 ? (
          <span className="text-xs text-slate-400">—</span>
        ) : (
          <Badge tone={r.nbCritiques > 0 ? "danger" : "warning"}>
            {r.nbCritiques > 0 ? `${r.nbCritiques} critique${r.nbCritiques > 1 ? "s" : ""}` : r.nbAnomalies}
          </Badge>
        ),
    },
  ];

  return (
    <TableCard>
      <Toolbar>
        <p className="text-[13px] text-slate-500 dark:text-slate-400">
          Consommation : moyenne des 5 derniers segments de plein complet à plein complet. Référence : médiane des 5 derniers segments valides.
          Cliquez sur un camion pour son journal carburant.
        </p>
        <Button type="button" variant="secondary" size="sm" icon={<Download />} onClick={exporter} disabled={rows.length === 0} className="sm:ml-auto">
          Exporter
        </Button>
      </Toolbar>
      <DataTable
        columns={columns}
        data={rows}
        loading={loading}
        rowKey={(r) => r.camion.id}
        onRowClick={(r) => onSelectCamion(r.camion.id)}
        emptyMessage="Aucun camion"
      />
    </TableCard>
  );
}
