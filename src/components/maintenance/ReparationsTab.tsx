"use client";

import React from "react";
import { Download, Pencil, Plus, Trash2 } from "lucide-react";
import {
  Button,
  DataTable,
  Input,
  Pagination,
  SearchInput,
  SegmentedControl,
  Select,
  TableCard,
  Toolbar,
  usePagination,
} from "@/components/ui";
import type { Column, SelectOption } from "@/components/ui";
import { StatusBadge } from "@/components/common/StatusBadge";
import { date as formatDate, dateCourte, fcfa, nombre, toDateInput } from "@/lib/format";
import { TYPES_REPARATION } from "@/lib/labels";
import { coutEngage, telechargerCsv } from "./plan-utils";
import { STATUTS_REPARATION, libelleType, referenceReparation, totalPieces, type Reparation } from "./types";

type FiltreStatut = "tous" | "en_cours" | "terminee" | "planifiee" | "annulee";

interface ReparationsTabProps {
  reparations: Reparation[];
  loading: boolean;
  canEdit: boolean;
  camionOptions: SelectOption[];
  onNouvelle: () => void;
  onOuvrir: (r: Reparation) => void;
  onModifier: (r: Reparation) => void;
  onSupprimer: (r: Reparation) => void;
}

const TYPE_OPTIONS: SelectOption[] = [
  { value: "", label: "Tous les types" },
  ...Object.entries(TYPES_REPARATION).map(([value, label]) => ({ value, label })),
];

export function ReparationsTab({
  reparations,
  loading,
  canEdit,
  camionOptions,
  onNouvelle,
  onOuvrir,
  onModifier,
  onSupprimer,
}: ReparationsTabProps) {
  const [statut, setStatut] = React.useState<FiltreStatut>("tous");
  const [type, setType] = React.useState("");
  const [camionId, setCamionId] = React.useState("");
  const [du, setDu] = React.useState("");
  const [au, setAu] = React.useState("");
  const [search, setSearch] = React.useState("");

  const sansStatut = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return reparations.filter((r) => {
      const jour = toDateInput(r.date);
      if (type && r.type !== type) return false;
      if (camionId && String(r.camionId) !== camionId) return false;
      if (du && jour < du) return false;
      if (au && jour > au) return false;
      if (!q) return true;
      return [r.camion?.immatriculation, r.garage, r.reference, r.description, libelleType(r.type)]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [reparations, type, camionId, du, au, search]);

  const visibles = statut === "tous" ? sansStatut : sansStatut.filter((r) => r.statut === statut);
  const compte = (s: FiltreStatut) => (s === "tous" ? sansStatut.length : sansStatut.filter((r) => r.statut === s).length);
  const totalVisible = visibles.reduce((s, r) => s + coutEngage(r), 0);
  const filtresActifs = !!(type || camionId || du || au || search || statut !== "tous");

  const { pageItems, paginationProps } = usePagination(visibles, 20, [statut, type, camionId, du, au, search]);

  const exporter = () => {
    telechargerCsv(
      `reparations_${toDateInput(new Date())}.csv`,
      ["Date", "Référence", "Camion", "Type", "Garage", "Kilométrage", "Pièces (F)", "Main d'œuvre (F)", "Total (F)", "Statut", "Description"],
      visibles.map((r) => [
        formatDate(r.date),
        referenceReparation(r),
        r.camion?.immatriculation ?? "",
        libelleType(r.type),
        r.garage,
        r.kilometrage || "",
        totalPieces(r.piecesChangees ?? []),
        r.mainOeuvreCout || 0,
        r.cout || 0,
        STATUTS_REPARATION[r.statut]?.label ?? r.statut,
        r.description.replace(/\s+/g, " "),
      ])
    );
  };

  const reinitialiser = () => {
    setStatut("tous");
    setType("");
    setCamionId("");
    setDu("");
    setAu("");
    setSearch("");
  };

  const columns: Column<Reparation>[] = [
    {
      key: "date",
      header: "Date",
      render: (r) => (
        <div className="whitespace-nowrap">
          <p className="text-slate-900 dark:text-slate-100">{dateCourte(r.date)}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{referenceReparation(r)}</p>
        </div>
      ),
    },
    {
      key: "camion",
      header: "Camion",
      render: (r) => <span className="whitespace-nowrap font-medium text-slate-900 dark:text-slate-100">{r.camion?.immatriculation ?? "—"}</span>,
    },
    { key: "type", header: "Type", render: (r) => libelleType(r.type) },
    {
      key: "garage",
      header: "Garage",
      hideBelow: "lg",
      render: (r) => <span className="block max-w-[12rem] truncate" title={r.garage}>{r.garage}</span>,
    },
    {
      key: "pieces",
      header: "Pièces",
      align: "right",
      hideBelow: "md",
      render: (r) => {
        const n = r.piecesChangees?.length ?? 0;
        return (
          <div className="whitespace-nowrap">
            <p className="tabular">{fcfa(totalPieces(r.piecesChangees ?? []))}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{n === 0 ? "aucune" : `${nombre(n)} ligne${n > 1 ? "s" : ""}`}</p>
          </div>
        );
      },
    },
    {
      key: "mainOeuvre",
      header: "Main d'œuvre",
      align: "right",
      hideBelow: "md",
      render: (r) => <span className="tabular whitespace-nowrap">{fcfa(r.mainOeuvreCout)}</span>,
    },
    {
      key: "total",
      header: "Total",
      align: "right",
      render: (r) => (
        <span className={r.statut === "annulee" ? "tabular whitespace-nowrap text-slate-400 line-through" : "tabular whitespace-nowrap font-medium text-slate-900 dark:text-slate-100"}>
          {fcfa(r.cout)}
        </span>
      ),
    },
    { key: "statut", header: "Statut", hideBelow: "sm", render: (r) => <StatusBadge map={STATUTS_REPARATION} value={r.statut} /> },
  ];

  if (canEdit) {
    columns.push({
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      align: "right",
      render: (r) => (
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button type="button" variant="ghost" size="icon" aria-label="Modifier" icon={<Pencil />} onClick={() => onModifier(r)} />
          <Button type="button" variant="ghost" size="icon" aria-label="Supprimer" icon={<Trash2 />} onClick={() => onSupprimer(r)} />
        </div>
      ),
    });
  }

  return (
    <TableCard>
      <Toolbar>
        <SegmentedControl<FiltreStatut>
          value={statut}
          onChange={setStatut}
          options={[
            { value: "tous", label: "Toutes", count: compte("tous") },
            { value: "en_cours", label: "En cours", count: compte("en_cours") },
            { value: "terminee", label: "Terminées", count: compte("terminee") },
            { value: "planifiee", label: "Planifiées", count: compte("planifiee") },
            { value: "annulee", label: "Annulées", count: compte("annulee") },
          ]}
        />
        <SearchInput value={search} onChange={setSearch} placeholder="Camion, garage, référence" className="sm:w-64" />
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <Button type="button" variant="secondary" icon={<Download />} onClick={exporter} disabled={visibles.length === 0}>
            Exporter en CSV
          </Button>
          {canEdit && (
            <Button type="button" icon={<Plus />} onClick={onNouvelle}>
              Nouvelle réparation
            </Button>
          )}
        </div>
      </Toolbar>
      <div className="grid grid-cols-1 gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800 sm:grid-cols-2 lg:grid-cols-4">
        <Select value={camionId} onChange={setCamionId} options={[{ value: "", label: "Tous les camions" }, ...camionOptions]} placeholder="Tous les camions" />
        <Select value={type} onChange={setType} options={TYPE_OPTIONS} placeholder="Tous les types" />
        <Input type="date" aria-label="Du" value={du} max={au || undefined} onChange={(e) => setDu(e.target.value)} />
        <Input type="date" aria-label="Au" value={au} min={du || undefined} onChange={(e) => setAu(e.target.value)} />
      </div>
      {!loading && visibles.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2 text-[13px] text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
          <span>
            {nombre(visibles.length)} réparation{visibles.length > 1 ? "s" : ""} · coût engagé{" "}
            <span className="tabular font-medium text-slate-900 dark:text-slate-100">{fcfa(totalVisible)}</span>
          </span>
          {filtresActifs && (
            <button type="button" onClick={reinitialiser} className="cursor-pointer text-brand-700 hover:underline dark:text-brand-300">
              Réinitialiser les filtres
            </button>
          )}
        </div>
      )}
      <DataTable
        columns={columns}
        data={pageItems}
        loading={loading}
        onRowClick={onOuvrir}
        rowKey={(r) => r.id}
        emptyMessage={filtresActifs ? "Aucune réparation pour ces filtres" : "Aucune réparation enregistrée"}
        emptyAction={
          filtresActifs ? (
            <Button type="button" variant="secondary" size="sm" onClick={reinitialiser}>
              Réinitialiser les filtres
            </Button>
          ) : undefined
        }
      />
      <Pagination {...paginationProps} />
    </TableCard>
  );
}
