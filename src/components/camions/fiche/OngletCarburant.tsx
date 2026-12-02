"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { JournalCarburant } from "@/components/carburant/JournalCarburant";
import { DataTable, Pagination, SummaryRow, TableCard, usePagination, type Column } from "@/components/ui";
import { StatusBadge } from "@/components/common/StatusBadge";
import { dateCourte, fcfa, litres } from "@/lib/format";
import { CARBURANT_STATUTS, nomComplet } from "@/lib/labels";
import type { DossierCarburant } from "../types";

interface Props {
  dossiers: DossierCarburant[];
  chargement: boolean;
  erreur?: string;
}

function litresDossier(d: DossierCarburant): number | null {
  const mouvements = (d.mouvements ?? []).filter((m) => m.typeOperation === "DEPENSE" && m.litres);
  if (mouvements.length === 0) return null;
  return mouvements.reduce((s, m) => s + (m.litres || 0), 0);
}

export function OngletCarburant({ dossiers, chargement, erreur }: Props) {
  const { pageItems, paginationProps } = usePagination(dossiers, 10);
  // Camion de la page /camions/[id] (à défaut, celui des dossiers).
  const params = useParams<{ id?: string }>();
  const camionId = Number(params?.id) || dossiers[0]?.camionId || null;

  const totaux = dossiers.reduce(
    (acc, d) => {
      acc.prevision += d.montantPrevision || 0;
      acc.complements += d.totalComplements || 0;
      acc.depenses += d.totalDepenses || 0;
      acc.litres += litresDossier(d) ?? 0;
      return acc;
    },
    { prevision: 0, complements: 0, depenses: 0, litres: 0 }
  );

  const columns: Column<DossierCarburant>[] = [
    {
      key: "date",
      header: "Ouvert le",
      render: (d) => <span className="whitespace-nowrap">{dateCourte(d.createdAt)}</span>,
    },
    {
      key: "voyage",
      header: "Voyage",
      render: (d) =>
        d.voyage ? (
          <div className="min-w-0">
            <p className="whitespace-nowrap font-medium text-slate-900 dark:text-slate-100">{d.voyage.numeroVoyage}</p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">{d.voyage.destination}</p>
          </div>
        ) : (
          <span className="text-slate-400">Hors voyage</span>
        ),
    },
    {
      key: "chauffeur",
      header: "Chauffeur",
      hideBelow: "lg",
      render: (d) => nomComplet(d.chauffeur) || <span className="text-slate-400">—</span>,
    },
    {
      key: "prevu",
      header: "Prévu",
      align: "right",
      hideBelow: "md",
      render: (d) => <span className="tabular whitespace-nowrap">{fcfa(d.montantPrevision + d.totalComplements)}</span>,
    },
    {
      key: "depense",
      header: "Dépensé",
      align: "right",
      render: (d) => <span className="tabular whitespace-nowrap font-medium">{fcfa(d.totalDepenses)}</span>,
    },
    {
      key: "litres",
      header: "Litres",
      align: "right",
      hideBelow: "sm",
      render: (d) => <span className="tabular whitespace-nowrap">{litres(litresDossier(d))}</span>,
    },
    {
      key: "statut",
      header: "Statut",
      render: (d) => <StatusBadge map={CARBURANT_STATUTS} value={d.statut} />,
    },
  ];

  return (
    <div className="space-y-6">
      {camionId && (
        <section className="space-y-3">
          <div>
            <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Journal carburant</h2>
            <p className="text-[13px] text-slate-500 dark:text-slate-400">
              Chaque plein, la consommation de plein complet à plein complet et les alertes de contrôle
            </p>
          </div>
          <JournalCarburant camionId={camionId} />
        </section>
      )}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <TableCard className="lg:col-span-2">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Dossiers carburant</h2>
              <p className="text-[13px] text-slate-500 dark:text-slate-400">Prévisions, compléments et dépenses par voyage</p>
            </div>
            <Link href="/carburant" className="shrink-0 text-[13px] font-medium text-brand-700 hover:underline dark:text-brand-300">
              Module Carburant
            </Link>
          </div>
          <DataTable
            columns={columns}
            data={pageItems}
            loading={chargement}
            emptyMessage={erreur ? "Dossiers indisponibles" : "Aucun dossier carburant"}
            emptyDescription={erreur}
          />
          {dossiers.length > 10 && <Pagination {...paginationProps} />}
        </TableCard>

        <div className="h-fit rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:p-5">
          <h2 className="mb-2 text-[15px] font-semibold text-slate-900 dark:text-slate-100">Cumul</h2>
          <SummaryRow label="Dossiers" value={dossiers.length} />
          <SummaryRow label="Prévisions" value={fcfa(totaux.prevision)} />
          <SummaryRow label="Compléments" value={fcfa(totaux.complements)} />
          <SummaryRow label="Litres achetés" value={litres(totaux.litres || null)} />
          <SummaryRow label="Dépenses" value={fcfa(totaux.depenses)} emphasis />
        </div>
      </div>
    </div>
  );
}
