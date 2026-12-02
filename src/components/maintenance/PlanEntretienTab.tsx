"use client";

import React from "react";
import { CalendarPlus, CheckCircle2, History, Pencil, Trash2 } from "lucide-react";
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
import { dateCourte, km } from "@/lib/format";
import { cn } from "@/lib/utils";
import { estTerminee, libelleIntervalle, libelleReste, type PlanLigne } from "./plan-utils";
import { STATUTS_PLANIFICATION, libelleType } from "./types";

type Filtre = "actives" | "retard" | "bientot" | "renseigner" | "terminees" | "toutes";

interface PlanEntretienTabProps {
  lignes: PlanLigne[];
  loading: boolean;
  canEdit: boolean;
  camionOptions: SelectOption[];
  onPlanifier: () => void;
  onRealiser: (ligne: PlanLigne) => void;
  onSaisirDerniere: (ligne: PlanLigne) => void;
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
  onSaisirDerniere,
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
          <p className="whitespace-nowrap font-medium text-slate-900 dark:text-slate-100">{l.camion?.immatriculation}</p>
          <p className="whitespace-nowrap text-xs text-slate-500 dark:text-slate-400">Compteur {km(l.camion?.kilometrageActuel)}</p>
        </div>
      ),
    },
    {
      key: "type",
      header: "Entretien",
      render: (l) => {
        const intervalle = libelleIntervalle(l);
        return (
          <div className="min-w-0 max-w-[16rem]">
            <p className="text-slate-900 dark:text-slate-100">{libelleType(l.type)}</p>
            {intervalle ? (
              <p className="whitespace-nowrap text-xs text-slate-500 dark:text-slate-400">{intervalle}</p>
            ) : l.description ? (
              <p className="truncate text-xs text-slate-500 dark:text-slate-400" title={l.description}>{l.description}</p>
            ) : null}
            {!estTerminee(l.urgence) && (
              <p
                className={cn(
                  "whitespace-nowrap text-xs sm:hidden",
                  l.urgence === "en_retard"
                    ? "text-red-700 dark:text-red-400"
                    : l.urgence === "a_jour"
                      ? "text-slate-500 dark:text-slate-400"
                      : "text-amber-700 dark:text-amber-400"
                )}
              >
                {l.urgence === "a_renseigner" ? "À renseigner" : libelleReste(l)}
              </p>
            )}
          </div>
        );
      },
    },
    {
      key: "derniere",
      header: "Dernière réalisation",
      hideBelow: "md",
      render: (l) =>
        l.echeance?.jamaisRealise ? (
          <span className="text-slate-400">Non renseignée</span>
        ) : (
          <div className="whitespace-nowrap">
            <p className="tabular">{l.kilometrageDernier > 0 ? km(l.kilometrageDernier) : "—"}</p>
            {l.derniereDate && <p className="text-xs text-slate-500 dark:text-slate-400">le {dateCourte(l.derniereDate)}</p>}
          </div>
        ),
    },
    {
      key: "echeance",
      header: "Échéance",
      hideBelow: "sm",
      render: (l) =>
        l.urgence === "a_renseigner" ? (
          <span className="text-slate-400">—</span>
        ) : (
          <div className="whitespace-nowrap">
            {l.echeance?.kilometrageCible ? <p className="tabular">{km(l.echeance.kilometrageCible)}</p> : null}
            {l.dateLimite && (
              <p className={cn(l.echeance?.kilometrageCible ? "text-xs text-slate-500 dark:text-slate-400" : "")}>
                {l.echeance?.kilometrageCible ? "ou le " : "le "}
                {dateCourte(l.dateLimite)}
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
        if (estTerminee(l.urgence)) return <span className="text-slate-400">—</span>;
        if (l.urgence === "a_renseigner") {
          return <span className="whitespace-nowrap text-[13px] text-amber-700 dark:text-amber-400">À renseigner</span>;
        }
        return (
          <span
            className={cn(
              "tabular whitespace-nowrap text-[13px] font-medium",
              l.urgence === "en_retard"
                ? "text-red-700 dark:text-red-400"
                : l.urgence === "bientot"
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-slate-900 dark:text-slate-100"
            )}
          >
            {libelleReste(l)}
          </span>
        );
      },
    },
    {
      key: "statut",
      header: "Statut",
      hideBelow: "sm",
      render: (l) => <StatusBadge map={STATUTS_PLANIFICATION} value={l.urgence} />,
    },
  ];

  if (canEdit) {
    columns.push({
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      align: "right",
      render: (l) => (
        <div className="flex items-center justify-end gap-1">
          {l.urgence === "a_renseigner" ? (
            <Button type="button" variant="ghost" size="sm" icon={<History />} onClick={() => onSaisirDerniere(l)}>
              <span className="hidden md:inline">Saisir la dernière réalisation</span>
              <span className="md:hidden">Saisir</span>
            </Button>
          ) : (
            !estTerminee(l.urgence) && (
              <Button type="button" variant="ghost" size="sm" icon={<CheckCircle2 />} onClick={() => onRealiser(l)}>
                <span className="hidden md:inline">Marquer réalisée</span>
                <span className="md:hidden">Réalisée</span>
              </Button>
            )
          )}
          {!estTerminee(l.urgence) && l.urgence !== "a_renseigner" && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Corriger la dernière réalisation"
              title="Corriger la dernière réalisation"
              icon={<History />}
              onClick={() => onSaisirDerniere(l)}
            />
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
            { value: "actives", label: "Actifs", count: compte("actives") },
            { value: "retard", label: "En retard", count: compte("retard") },
            { value: "bientot", label: "Bientôt", count: compte("bientot") },
            { value: "renseigner", label: "À renseigner", count: compte("renseigner") },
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
        rowClassName={(l) => (l.urgence === "en_retard" ? "bg-red-50/40 dark:bg-red-950/10" : "")}
        emptyMessage={filtre === "actives" ? "Aucun plan d'entretien actif" : "Aucun entretien pour ce filtre"}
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
      return !estTerminee(l.urgence);
    case "retard":
      return l.urgence === "en_retard";
    case "bientot":
      return l.urgence === "bientot";
    case "renseigner":
      return l.urgence === "a_renseigner";
    case "terminees":
      return estTerminee(l.urgence);
    default:
      return true;
  }
}
