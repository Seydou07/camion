"use client";

import { FileText, Route } from "lucide-react";
import { Button, DataTable, Pagination, TableCard, usePagination, type Column } from "@/components/ui";
import { StatusBadge } from "@/components/common/StatusBadge";
import { dateCourte, duree, km, litres } from "@/lib/format";
import { VOYAGE_STATUTS, nomComplet } from "@/lib/labels";
import type { Voyage } from "../types";

interface Props {
  voyages: Voyage[];
  chargement: boolean;
  erreur?: string;
  peutDemarrer: boolean;
  onDemarrer: () => void;
}

export function OngletVoyages({ voyages, chargement, erreur, peutDemarrer, onDemarrer }: Props) {
  const { pageItems, paginationProps } = usePagination(voyages, 10);

  const columns: Column<Voyage>[] = [
    {
      key: "numero",
      header: "Voyage",
      render: (v) => (
        <div className="min-w-0">
          <p className="whitespace-nowrap font-medium text-slate-900 dark:text-slate-100">{v.numeroVoyage}</p>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">{v.destination}</p>
        </div>
      ),
    },
    {
      key: "chauffeur",
      header: "Chauffeur",
      hideBelow: "md",
      render: (v) => nomComplet(v.chauffeur) || <span className="text-slate-400">—</span>,
    },
    {
      key: "depart",
      header: "Départ",
      hideBelow: "sm",
      render: (v) => <span className="whitespace-nowrap">{dateCourte(v.dateDebut)}</span>,
    },
    {
      key: "duree",
      header: "Durée",
      hideBelow: "lg",
      render: (v) => <span className="whitespace-nowrap">{duree(v.dateDebut, v.dateFin ?? undefined)}</span>,
    },
    {
      key: "distance",
      header: "Distance",
      align: "right",
      render: (v) => (
        <span className="tabular whitespace-nowrap">
          {v.kilometrageArrivee !== null ? km(v.kilometrageArrivee - v.kilometrageDepart) : "—"}
        </span>
      ),
    },
    {
      key: "litres",
      header: "Carburant",
      align: "right",
      hideBelow: "md",
      render: (v) => <span className="tabular whitespace-nowrap">{litres(v.litresConsommes)}</span>,
    },
    {
      key: "statut",
      header: "Statut",
      render: (v) => (
        <span className="inline-flex items-center gap-1.5">
          <StatusBadge map={VOYAGE_STATUTS} value={v.statut} />
          {v.panneEnRoute && <span className="text-xs text-red-700 dark:text-red-400">Panne</span>}
        </span>
      ),
    },
    {
      key: "fiche",
      header: <span className="sr-only">Fiche</span>,
      align: "right",
      className: "w-px",
      render: (v) => (
        <a
          href={`/api/voyages/${v.id}/fiche`}
          target="_blank"
          rel="noreferrer"
          title="Fiche de voyage (PDF)"
          aria-label={`Fiche du voyage ${v.numeroVoyage}`}
          onClick={(e) => e.stopPropagation()}
          className="inline-flex size-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <FileText className="size-4" />
        </a>
      ),
    },
  ];

  return (
    <TableCard>
      <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Voyages</h2>
          <p className="text-[13px] text-slate-500 dark:text-slate-400">Du plus récent au plus ancien</p>
        </div>
        {peutDemarrer && (
          <Button type="button" variant="secondary" icon={<Route className="size-4" />} onClick={onDemarrer}>
            Démarrer un voyage
          </Button>
        )}
      </div>
      <DataTable
        columns={columns}
        data={pageItems}
        loading={chargement}
        emptyMessage={erreur ? "Voyages indisponibles" : "Aucun voyage pour ce camion"}
        emptyDescription={erreur}
      />
      {voyages.length > 10 && <Pagination {...paginationProps} />}
    </TableCard>
  );
}
