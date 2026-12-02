"use client";

import React from "react";
import { CalendarPlus, CheckCircle2, Pencil, Trash2 } from "lucide-react";
import {
  Button,
  DataTable,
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
import { dateCourte, echeance, km, nombre } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { PlanLigne } from "./plan-utils";
import { STATUTS_PLANIFICATION, libelleType } from "./types";

type Filtre = "actives" | "retard" | "proche" | "terminees" | "toutes";

interface PlanEntretienTabProps {
  lignes: PlanLigne[];
  loading: boolean;
  canEdit: boolean;
  camionOptions: SelectOption[];
  onPlanifier: () => void;
  onRealiser: (ligne: PlanLigne) => void;
  onModifier: (ligne: PlanLigne) => void;
  onSupprimer: (ligne: PlanLigne) => void;
}

export function PlanEntretienTab({
  lignes,
  loading,
  canEdit,
  camionOptions,
  onPlanifier,
  onRealiser,
  onModifier,
  onSupprimer,
}: PlanEntretienTabProps) {
  const [filtre, setFiltre] = React.useState<Filtre>("actives");
  const [camionId, setCamionId] = React.useState("");
  const [search, setSearch] = React.useState("");

  const parCamion = camionId ? lignes.filter((l) => String(l.camionId) === camionId) : lignes;
  const compte = (f: Filtre) => parCamion.filter((l) => correspond(l, f)).length;

  const visibles = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return parCamion.filter(
      (l) =>
        correspond(l, filtre) &&
        (!q ||
          l.camion?.immatriculation?.toLowerCase().includes(q) ||
          libelleType(l.type).toLowerCase().includes(q) ||
          (l.description ?? "").toLowerCase().includes(q))
    );
  }, [parCamion, filtre, search]);

  const { pageItems, paginationProps } = usePagination(visibles, 20, [filtre, camionId, search]);

  const columns: Column<PlanLigne>[] = [
    {
      key: "camion",
      header: "Camion",
      render: (l) => (
        <div className="min-w-0">
          <p className="font-medium text-slate-900 dark:text-slate-100">{l.camion?.immatriculation}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">Compteur {km(l.camion?.kilometrageActuel)}</p>
        </div>
      ),
    },
    {
      key: "type",
      header: "Entretien",
      render: (l) => (
        <div className="min-w-0 max-w-[16rem]">
          <p className="text-slate-900 dark:text-slate-100">{libelleType(l.type)}</p>
          {l.frequenceKilometrage ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">Tous les {nombre(l.frequenceKilometrage)} km</p>
          ) : l.description ? (
            <p className="truncate text-xs text-slate-500 dark:text-slate-400" title={l.description}>{l.description}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: "echeance",
      header: "Échéance",
      render: (l) => (
        <div className="whitespace-nowrap">
          <p className="tabular">{km(l.kilometrageCible)}</p>
          {l.dateLimite && (
            <p className={cn("text-xs", l.jours !== null && l.jours < 0 ? "text-red-700 dark:text-red-400" : "text-slate-500 dark:text-slate-400")}>
              au plus tard le {dateCourte(l.dateLimite)}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "restant",
      header: "Reste",
      align: "right",
      render: (l) => {
        if (l.urgence === "termine") return <span className="text-slate-400">—</span>;
        const depasse = l.kmRestants <= 0;
        return (
          <div className="whitespace-nowrap">
            <p
              className={cn(
                "tabular font-medium",
                depasse ? "text-red-700 dark:text-red-400" : l.urgence === "proche" ? "text-amber-700 dark:text-amber-400" : "text-slate-900 dark:text-slate-100"
              )}
            >
              {depasse ? `dépassé de ${km(-l.kmRestants)}` : km(l.kmRestants)}
            </p>
            {l.dateLimite && <p className="text-xs text-slate-500 dark:text-slate-400">{echeance(l.dateLimite)}</p>}
          </div>
        );
      },
    },
    {
      key: "statut",
      header: "Statut",
      hideBelow: "sm",
      render: (l) =>
        l.urgence === "proche" ? (
          <StatusBadge map={{ proche: { label: "À prévoir", tone: "warning" } }} value="proche" />
        ) : (
          <StatusBadge map={STATUTS_PLANIFICATION} value={l.statut} />
        ),
    },
  ];

  if (canEdit) {
    columns.push({
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      align: "right",
      render: (l) => (
        <div className="flex items-center justify-end gap-1">
          {l.urgence !== "termine" && (
            <Button type="button" variant="ghost" size="sm" icon={<CheckCircle2 />} onClick={() => onRealiser(l)}>
              <span className="hidden md:inline">Marquer réalisée</span>
              <span className="md:hidden">Réalisée</span>
            </Button>
          )}
          <Button type="button" variant="ghost" size="icon" aria-label="Modifier la planification" icon={<Pencil />} onClick={() => onModifier(l)} />
          <Button type="button" variant="ghost" size="icon" aria-label="Supprimer la planification" icon={<Trash2 />} onClick={() => onSupprimer(l)} />
        </div>
      ),
    });
  }

  return (
    <TableCard>
      <Toolbar>
        <SegmentedControl<Filtre>
          value={filtre}
          onChange={setFiltre}
          options={[
            { value: "actives", label: "À réaliser", count: compte("actives") },
            { value: "retard", label: "En retard", count: compte("retard") },
            { value: "proche", label: "À prévoir", count: compte("proche") },
            { value: "terminees", label: "Clôturées" },
            { value: "toutes", label: "Toutes" },
          ]}
        />
        <div className="w-full sm:w-52">
          <Select
            value={camionId}
            onChange={setCamionId}
            options={[{ value: "", label: "Tous les camions" }, ...camionOptions]}
            placeholder="Tous les camions"
          />
        </div>
        <SearchInput value={search} onChange={setSearch} placeholder="Rechercher" className="sm:w-56" />
        {canEdit && (
          <Button type="button" variant="secondary" icon={<CalendarPlus />} onClick={onPlanifier} className="sm:ml-auto">
            Planifier un entretien
          </Button>
        )}
      </Toolbar>
      <DataTable
        columns={columns}
        data={pageItems}
        loading={loading}
        rowKey={(l) => l.id}
        rowClassName={(l) => (l.urgence === "retard" ? "bg-red-50/40 dark:bg-red-950/10" : "")}
        emptyMessage={filtre === "actives" ? "Aucun entretien à réaliser" : "Aucun entretien pour ce filtre"}
        emptyDescription={
          filtre === "actives" && canEdit ? "Planifiez les vidanges et révisions pour être alerté avant l'échéance." : undefined
        }
      />
      <Pagination {...paginationProps} />
    </TableCard>
  );
}

function correspond(l: PlanLigne, f: Filtre): boolean {
  switch (f) {
    case "actives":
      return l.urgence !== "termine";
    case "retard":
      return l.urgence === "retard";
    case "proche":
      return l.urgence === "proche";
    case "terminees":
      return l.urgence === "termine";
    default:
      return true;
  }
}
