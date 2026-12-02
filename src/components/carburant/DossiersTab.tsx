"use client";

import { useMemo } from "react";
import { Download } from "lucide-react";
import {
  Badge,
  Button,
  DataTable,
  NativeSelect,
  Pagination,
  SearchInput,
  SegmentedControl,
  TableCard,
  Toolbar,
  usePagination,
  type Column,
} from "@/components/ui";
import { StatusBadge } from "@/components/common/StatusBadge";
import { date, fcfa, pourcent } from "@/lib/format";
import { CARBURANT_STATUTS, nomComplet, statusOf } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { PERIODES } from "./compute";
import { dateCsv, telechargerCsv } from "./csv";
import type { CamionFlotte, DossierRow, Periode } from "./types";

export type FiltreStatut = "tous" | "EN_COURS" | "CLOTURE" | "a_controler";

export interface DossierFilters {
  search: string;
  camionId: string;
  periode: Periode;
  statut: FiltreStatut;
}

interface DossiersTabProps {
  rows: DossierRow[];
  /** Lignes après filtres camion + période + recherche (avant statut), pour les compteurs. */
  baseRows: DossierRow[];
  camions: CamionFlotte[];
  filters: DossierFilters;
  onFiltersChange: (f: DossierFilters) => void;
  onOpen: (row: DossierRow) => void;
  loading: boolean;
}

export function DossiersTab({ rows, baseRows, camions, filters, onFiltersChange, onOpen, loading }: DossiersTabProps) {
  const { pageItems, paginationProps } = usePagination(rows, 20, [filters.search, filters.camionId, filters.periode, filters.statut]);
  const set = <K extends keyof DossierFilters>(key: K, value: DossierFilters[K]) => onFiltersChange({ ...filters, [key]: value });

  const counts = useMemo(
    () => ({
      tous: baseRows.length,
      EN_COURS: baseRows.filter((r) => r.dossier.statut === "EN_COURS").length,
      CLOTURE: baseRows.filter((r) => r.dossier.statut !== "EN_COURS").length,
      a_controler: baseRows.filter((r) => r.anomalies.some((a) => a.gravite !== "info")).length,
    }),
    [baseRows]
  );

  const exporter = () => {
    telechargerCsv(
      `carburant_dossiers_${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "Référence",
        "Date",
        "Camion",
        "Chauffeur",
        "Destination",
        "Statut",
        "Prévision (F)",
        "Dépenses (F)",
        "Compléments (F)",
        "Ajustements (F)",
        "Total réel (F)",
        "Écart (F)",
        "Écart (%)",
        "Reçus (F)",
        "Non justifié (F)",
        "Mouvements sans reçu",
        "Litres",
        "Distance (km)",
        "Coût au km (F)",
        "Points de contrôle",
      ],
      rows.map((r) => [
        r.reference,
        dateCsv(r.dateRef),
        r.dossier.camion?.immatriculation,
        nomComplet(r.dossier.chauffeur),
        r.dossier.voyage?.destination,
        statusOf(CARBURANT_STATUTS, r.dossier.statut).label,
        r.prevision,
        r.depenses,
        r.complements,
        r.ajustements,
        r.reel,
        r.ecart,
        r.ecartPct,
        r.recus,
        r.nonJustifie,
        r.mouvementsSansRecu,
        r.litres || null,
        r.distance,
        r.coutKm,
        r.anomalies.map((a) => a.titre).join(" / "),
      ])
    );
  };

  const columns: Column<DossierRow>[] = [
    {
      key: "reference",
      header: "Dossier",
      render: (r) => (
        <div className="min-w-0">
          <p className="font-medium text-slate-900 dark:text-slate-100">{r.reference}</p>
          <p className="max-w-[14rem] truncate text-xs text-slate-500 dark:text-slate-400">
            {r.dossier.voyage?.destination ?? "Hors voyage"}
          </p>
        </div>
      ),
    },
    {
      key: "date",
      header: "Date",
      hideBelow: "md",
      className: "whitespace-nowrap",
      render: (r) => <span className="tabular">{date(r.dateRef)}</span>,
    },
    {
      key: "camion",
      header: "Camion",
      render: (r) => (
        <div className="min-w-0">
          <p className="whitespace-nowrap text-slate-900 dark:text-slate-100">{r.dossier.camion?.immatriculation ?? "—"}</p>
          <p className="max-w-[10rem] truncate text-xs text-slate-500 dark:text-slate-400">{nomComplet(r.dossier.chauffeur) || "Sans chauffeur"}</p>
        </div>
      ),
    },
    {
      key: "prevision",
      header: "Prévu",
      align: "right",
      hideBelow: "lg",
      render: (r) => <span className="tabular whitespace-nowrap">{r.prevision > 0 ? fcfa(r.prevision) : "—"}</span>,
    },
    {
      key: "reel",
      header: "Réel",
      align: "right",
      render: (r) => <span className="tabular whitespace-nowrap font-medium text-slate-900 dark:text-slate-100">{fcfa(r.reel)}</span>,
    },
    {
      key: "ecart",
      header: "Écart",
      align: "right",
      hideBelow: "sm",
      render: (r) =>
        r.ecart === null || r.reel === 0 ? (
          <span className="text-slate-400">—</span>
        ) : (
          <span
            className={cn(
              "tabular whitespace-nowrap",
              r.ecartPct !== null && r.ecartPct > 10
                ? "text-red-700 dark:text-red-400"
                : r.ecart > 0
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-emerald-700 dark:text-emerald-400"
            )}
            title={fcfa(r.ecart)}
          >
            {r.ecart > 0 ? "+" : ""}
            {pourcent(r.ecartPct, 1)}
          </span>
        ),
    },
    {
      key: "recus",
      header: "Non justifié",
      align: "right",
      hideBelow: "md",
      render: (r) =>
        r.reel === 0 ? (
          <span className="text-slate-400">—</span>
        ) : (
          <span className={cn("tabular whitespace-nowrap", r.nonJustifie > 1 ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400")}>
            {r.nonJustifie > 1 ? fcfa(r.nonJustifie) : "Justifié"}
          </span>
        ),
    },
    {
      key: "statut",
      header: "Statut",
      hideBelow: "sm",
      render: (r) => <StatusBadge map={CARBURANT_STATUTS} value={r.dossier.statut} />,
    },
    {
      key: "controle",
      header: "Contrôle",
      align: "right",
      render: (r) => {
        const points = r.anomalies.filter((a) => a.gravite !== "info");
        return points.length === 0 ? (
          <span className="text-xs text-slate-400">—</span>
        ) : (
          <Badge tone={points.some((a) => a.gravite === "critique") ? "danger" : "warning"}>
            {points.length} point{points.length > 1 ? "s" : ""}
          </Badge>
        );
      },
    },
  ];

  return (
    <TableCard>
      <Toolbar>
        <SearchInput
          value={filters.search}
          onChange={(v) => set("search", v)}
          placeholder="Voyage, destination, camion, chauffeur"
          className="sm:w-72"
        />
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <NativeSelect
            aria-label="Camion"
            value={filters.camionId}
            onChange={(v) => set("camionId", v)}
            options={[{ value: "", label: "Tous les camions" }, ...camions.map((c) => ({ value: String(c.id), label: c.immatriculation }))]}
          />
          <NativeSelect
            aria-label="Période"
            value={filters.periode}
            onChange={(v) => set("periode", v as Periode)}
            options={PERIODES}
          />
        </div>
        <SegmentedControl
          value={filters.statut}
          onChange={(v) => set("statut", v)}
          options={[
            { value: "tous", label: "Tous", count: counts.tous },
            { value: "EN_COURS", label: "Ouverts", count: counts.EN_COURS },
            { value: "CLOTURE", label: "Clôturés", count: counts.CLOTURE },
            { value: "a_controler", label: "À contrôler", count: counts.a_controler },
          ]}
        />
        <Button type="button" variant="secondary" size="sm" icon={<Download />} onClick={exporter} disabled={rows.length === 0} className="sm:ml-auto">
          Exporter
        </Button>
      </Toolbar>
      <DataTable
        columns={columns}
        data={pageItems}
        loading={loading}
        onRowClick={onOpen}
        rowKey={(r) => r.dossier.id}
        emptyMessage="Aucun dossier carburant"
        emptyDescription="Modifiez les filtres ou la période. Un dossier est créé automatiquement à chaque nouveau voyage."
      />
      <Pagination {...paginationProps} />
    </TableCard>
  );
}
