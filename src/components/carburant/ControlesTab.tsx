"use client";

import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import {
  Badge,
  Button,
  DataTable,
  Pagination,
  SegmentedControl,
  TableCard,
  Toolbar,
  usePagination,
  type Column,
} from "@/components/ui";
import { date, fcfa } from "@/lib/format";
import { SEUILS } from "./compute";
import { dateCsv, telechargerCsv } from "./csv";
import type { Anomalie, AnomalieType, DossierRow } from "./types";

interface ControleRow extends Anomalie {
  row: DossierRow;
}

const TYPES: { value: AnomalieType; label: string; regle: string }[] = [
  { value: "depassement", label: "Dépassements", regle: `Dépense réelle supérieure de plus de ${SEUILS.depassement * 100} % à la prévision` },
  { value: "recus_insuffisants", label: "Reçus insuffisants", regle: "Montant des reçus inférieur aux dépenses du dossier" },
  { value: "sans_recu", label: "Sans reçu", regle: "Dépense, complément ou ajustement enregistré sans justificatif" },
  { value: "prix_litre", label: "Prix au litre", regle: `Prix payé à plus de ${SEUILS.prixLitre * 100} % du prix de référence (Paramètres)` },
  { value: "cout_km", label: "Consommation", regle: `Coût au km supérieur de plus de ${SEUILS.coutKm * 100} % à la moyenne des autres voyages du camion` },
];

interface ControlesTabProps {
  rows: DossierRow[];
  loading: boolean;
  onOpen: (row: DossierRow) => void;
  /** Vrai si les prix de référence ne sont pas renseignés dans les paramètres. */
  sansPrixReference: boolean;
}

export function ControlesTab({ rows, loading, onOpen, sansPrixReference }: ControlesTabProps) {
  const [type, setType] = useState<AnomalieType | "tous">("tous");

  const all = useMemo<ControleRow[]>(
    () =>
      rows
        .flatMap((row) => row.anomalies.map((a) => ({ ...a, row })))
        .sort((a, b) => Number(b.gravite === "danger") - Number(a.gravite === "danger") || b.date.localeCompare(a.date)),
    [rows]
  );
  const filtered = useMemo(() => (type === "tous" ? all : all.filter((a) => a.type === type)), [all, type]);
  const { pageItems, paginationProps } = usePagination(filtered, 20, [type]);

  const exporter = () => {
    telechargerCsv(
      `carburant_controles_${new Date().toISOString().slice(0, 10)}.csv`,
      ["Gravité", "Contrôle", "Dossier", "Camion", "Date", "Détail", "Montant en jeu (F)"],
      filtered.map((a) => [
        a.gravite === "danger" ? "À traiter" : "À vérifier",
        a.titre,
        a.row.reference,
        a.row.dossier.camion?.immatriculation,
        dateCsv(a.date),
        a.detail,
        a.montant,
      ])
    );
  };

  const columns: Column<ControleRow>[] = [
    {
      key: "gravite",
      header: "Gravité",
      render: (a) => <Badge tone={a.gravite} dot>{a.gravite === "danger" ? "À traiter" : "À vérifier"}</Badge>,
    },
    {
      key: "controle",
      header: "Contrôle",
      render: (a) => (
        <div className="min-w-0 max-w-md">
          <p className="font-medium text-slate-900 dark:text-slate-100">{a.titre}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{a.detail}</p>
        </div>
      ),
    },
    {
      key: "dossier",
      header: "Dossier",
      render: (a) => (
        <div className="whitespace-nowrap">
          <p className="text-slate-900 dark:text-slate-100">{a.row.reference}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{a.row.dossier.camion?.immatriculation ?? "—"}</p>
        </div>
      ),
    },
    {
      key: "date",
      header: "Date",
      hideBelow: "md",
      render: (a) => <span className="tabular whitespace-nowrap">{date(a.date)}</span>,
    },
    {
      key: "montant",
      header: "Montant en jeu",
      align: "right",
      hideBelow: "sm",
      render: (a) => <span className="tabular whitespace-nowrap">{a.montant !== null ? fcfa(Math.abs(a.montant)) : "—"}</span>,
    },
  ];

  const regle = type === "tous" ? null : TYPES.find((t) => t.value === type)?.regle;

  return (
    <TableCard>
      <Toolbar>
        <SegmentedControl
          value={type}
          onChange={setType}
          options={[
            { value: "tous", label: "Tous", count: all.length },
            ...TYPES.map((t) => ({ value: t.value, label: t.label, count: all.filter((a) => a.type === t.value).length })),
          ]}
        />
        <Button type="button" variant="secondary" size="sm" icon={<Download />} onClick={exporter} disabled={filtered.length === 0} className="sm:ml-auto">
          Exporter
        </Button>
      </Toolbar>
      {(regle || sansPrixReference) && (
        <div className="space-y-1 border-b border-slate-200 px-4 py-2.5 text-[13px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
          {regle && <p>Règle : {regle}.</p>}
          {sansPrixReference && (type === "tous" || type === "prix_litre") && (
            <p className="text-amber-700 dark:text-amber-400">
              Prix de référence du gasoil et du super non renseignés dans les paramètres : le contrôle du prix au litre est inactif.
            </p>
          )}
        </div>
      )}
      <DataTable
        columns={columns}
        data={pageItems}
        loading={loading}
        rowKey={(a) => a.key}
        onRowClick={(a) => onOpen(a.row)}
        emptyMessage="Aucun écart détecté"
        emptyDescription="Les dossiers de la période sélectionnée respectent les règles de contrôle."
      />
      <Pagination {...paginationProps} />
    </TableCard>
  );
}
