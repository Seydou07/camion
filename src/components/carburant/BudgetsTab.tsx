"use client";

import { Download } from "lucide-react";
import { Badge, Button, DataTable, Progress, TableCard, Toolbar, type Column } from "@/components/ui";
import { StatusBadge } from "@/components/common/StatusBadge";
import { fcfa, km, nombre, pourcent } from "@/lib/format";
import { CAMION_STATUTS } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { telechargerCsv } from "./csv";
import type { BudgetCamionRow } from "./compute";

interface BudgetsTabProps {
  rows: BudgetCamionRow[];
  loading: boolean;
  /** Ouvre l'onglet Dossiers filtré sur ce camion. */
  onSelectCamion: (camionId: number) => void;
}

export function BudgetsTab({ rows, loading, onSelectCamion }: BudgetsTabProps) {
  const annee = new Date().getFullYear();

  const exporter = () => {
    telechargerCsv(
      `carburant_budgets_${annee}.csv`,
      [
        "Camion",
        "Dotation annuelle (F)",
        "Consommé tous postes (F)",
        "Dont carburant (F)",
        "Restant (F)",
        "Utilisation (%)",
        "Dossiers",
        "Dossiers ouverts",
        "Distance (km)",
        "Coût au km (F)",
        "Consommation (L/100 km)",
        "Points de contrôle",
      ],
      rows.map((r) => [
        r.camion.immatriculation,
        r.dotation,
        r.consomme,
        r.carburantAnnee,
        r.restant,
        r.pct,
        r.nbDossiers,
        r.ouverts,
        r.distance || null,
        r.coutKm,
        r.consommation,
        r.anomalies,
      ])
    );
  };

  const columns: Column<BudgetCamionRow>[] = [
    {
      key: "camion",
      header: "Camion",
      render: (r) => (
        <div className="min-w-0">
          <p className="whitespace-nowrap font-medium text-slate-900 dark:text-slate-100">{r.camion.immatriculation}</p>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            {[r.camion.marque, r.camion.modele].filter(Boolean).join(" ")}
          </p>
        </div>
      ),
    },
    {
      key: "statut",
      header: "État",
      hideBelow: "lg",
      render: (r) => <StatusBadge map={CAMION_STATUTS} value={r.camion.statut} />,
    },
    {
      key: "dotation",
      header: "Dotation",
      align: "right",
      hideBelow: "md",
      render: (r) => <span className="tabular whitespace-nowrap">{r.dotation ? fcfa(r.dotation) : "Non définie"}</span>,
    },
    {
      key: "consomme",
      header: "Consommé",
      align: "right",
      render: (r) => (
        <div className="whitespace-nowrap">
          <p className="tabular text-slate-900 dark:text-slate-100">{fcfa(r.consomme)}</p>
          <p className="tabular text-xs text-slate-500 dark:text-slate-400">dont carburant {fcfa(r.carburantAnnee)}</p>
        </div>
      ),
    },
    {
      key: "restant",
      header: "Restant",
      align: "right",
      hideBelow: "sm",
      render: (r) =>
        r.restant === null ? (
          <span className="text-slate-400">—</span>
        ) : (
          <span className={cn("tabular whitespace-nowrap", r.restant < 0 ? "text-red-700 dark:text-red-400" : "text-slate-900 dark:text-slate-100")}>
            {fcfa(r.restant)}
          </span>
        ),
    },
    {
      key: "utilisation",
      header: "Utilisation",
      className: "min-w-[9rem]",
      render: (r) =>
        r.pct === null ? (
          <span className="text-xs text-slate-400">Sans plafond</span>
        ) : (
          <div className="space-y-1">
            <span
              className={cn(
                "tabular text-xs font-medium",
                r.pct >= 100 ? "text-red-700 dark:text-red-400" : r.pct >= 80 ? "text-amber-700 dark:text-amber-400" : "text-slate-600 dark:text-slate-300"
              )}
            >
              {pourcent(r.pct)}
            </span>
            <Progress value={r.consomme} max={r.dotation ?? 0} />
          </div>
        ),
    },
    {
      key: "coutKm",
      header: "Coût au km",
      align: "right",
      hideBelow: "lg",
      render: (r) =>
        r.coutKm === null ? (
          <span className="text-slate-400">—</span>
        ) : (
          <div className="whitespace-nowrap">
            <p className="tabular">{nombre(r.coutKm)} F/km</p>
            <p className="tabular text-xs text-slate-500 dark:text-slate-400">
              {r.consommation !== null ? `${nombre(r.consommation, 1)} L/100 km · ` : ""}
              {km(r.distance)}
            </p>
          </div>
        ),
    },
    {
      key: "dossiers",
      header: "Dossiers",
      align: "right",
      hideBelow: "md",
      render: (r) => (
        <span className="tabular whitespace-nowrap">
          {r.nbDossiers}
          {r.ouverts > 0 && <span className="text-xs text-slate-500 dark:text-slate-400"> ({r.ouverts} ouvert{r.ouverts > 1 ? "s" : ""})</span>}
        </span>
      ),
    },
    {
      key: "controle",
      header: "Contrôle",
      align: "right",
      render: (r) =>
        r.anomalies > 0 ? <Badge tone="warning">{r.anomalies}</Badge> : <span className="text-xs text-slate-400">—</span>,
    },
  ];

  return (
    <TableCard>
      <Toolbar>
        <p className="text-[13px] text-slate-500 dark:text-slate-400">
          Budget annuel {annee} : le consommé inclut carburant, frais de voyage et réparations imputées au véhicule.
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
