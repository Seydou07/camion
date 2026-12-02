"use client";

import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { Wrench } from "lucide-react";
import { Button, DataTable, Pagination, TableCard, usePagination, useToast, type Column } from "@/components/ui";
import { StatusBadge } from "@/components/common/StatusBadge";
import MaintenanceFormModal from "@/components/maintenance/MaintenanceFormModal";
import type { CarteCarburantLite } from "@/components/maintenance/types";
import { fetcher } from "@/lib/fetcher";
import { cn } from "@/lib/utils";
import { dateCourte, echeance, fcfa, km, nombre, toneEcheance } from "@/lib/format";
import { MAINTENANCE_STATUTS, TYPES_REPARATION, humanize } from "@/lib/labels";
import { toneText } from "../cells";
import type { CamionDetail, MaintenancePlanifiee, Reparation } from "../types";
import { REPARATION_STATUTS_API } from "../utils";

interface Props {
  camion: CamionDetail;
  reparations: Reparation[];
  chargement: boolean;
  erreur?: string;
  canEdit: boolean;
  onChange: () => void;
}

const typeLabel = (t: string) => TYPES_REPARATION[t] ?? humanize(t);

function TitreCarte({ titre, description, action }: { titre: string; description: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">{titre}</h2>
        <p className="text-[13px] text-slate-500 dark:text-slate-400">{description}</p>
      </div>
      {action}
    </div>
  );
}

export function OngletMaintenance({ camion, reparations, chargement, erreur, canEdit, onChange }: Props) {
  const toast = useToast();
  const [saisieOuverte, setSaisieOuverte] = useState(false);

  const plans = useSWR<MaintenancePlanifiee[]>(`/api/maintenances-planifiees?camionId=${camion.id}`, fetcher);
  const cartes = useSWR<CarteCarburantLite[]>(saisieOuverte ? "/api/cartes-carburant" : null, fetcher);

  const planListe = Array.isArray(plans.data) ? plans.data : [];
  const { pageItems, paginationProps } = usePagination(reparations, 10);

  const colonnesPlan: Column<MaintenancePlanifiee>[] = [
    {
      key: "type",
      header: "Entretien",
      render: (m) => (
        <div className="min-w-0">
          <p className="font-medium text-slate-900 dark:text-slate-100">{typeLabel(m.type)}</p>
          {m.description && <p className="truncate text-xs text-slate-500 dark:text-slate-400">{m.description}</p>}
        </div>
      ),
    },
    {
      key: "cible",
      header: "Échéance (km)",
      align: "right",
      render: (m) => {
        const reste = m.kilometrageCible - camion.kilometrageActuel;
        const tone = m.statut === "realise" ? "neutral" : reste < 0 ? "danger" : reste < 1000 ? "warning" : "neutral";
        return (
          <span className="tabular inline-flex flex-col items-end leading-tight">
            <span className="whitespace-nowrap">{km(m.kilometrageCible)}</span>
            {m.statut !== "realise" && (
              <span className={cn("text-xs", toneText[tone])}>
                {reste < 0 ? `dépassé de ${nombre(-reste)} km` : `dans ${nombre(reste)} km`}
              </span>
            )}
          </span>
        );
      },
    },
    {
      key: "date",
      header: "Date limite",
      hideBelow: "sm",
      render: (m) =>
        m.dateLimite ? (
          <span className="inline-flex flex-col leading-tight">
            <span className="whitespace-nowrap">{dateCourte(m.dateLimite)}</span>
            {m.statut !== "realise" && (
              <span className={cn("text-xs", toneText[toneEcheance(m.dateLimite)])}>{echeance(m.dateLimite)}</span>
            )}
          </span>
        ) : (
          <span className="text-slate-400">—</span>
        ),
    },
    {
      key: "statut",
      header: "Statut",
      render: (m) => <StatusBadge map={MAINTENANCE_STATUTS} value={m.statut} />,
    },
  ];

  const colonnesReparation: Column<Reparation>[] = [
    {
      key: "date",
      header: "Date",
      render: (r) => <span className="whitespace-nowrap">{dateCourte(r.date)}</span>,
    },
    {
      key: "intervention",
      header: "Intervention",
      render: (r) => (
        <div className="min-w-0 max-w-xs">
          <p className="font-medium text-slate-900 dark:text-slate-100">{typeLabel(r.type)}</p>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400" title={r.description}>
            {r.garage}
            {r.description ? ` · ${r.description}` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "km",
      header: "Compteur",
      align: "right",
      hideBelow: "md",
      render: (r) => <span className="tabular whitespace-nowrap">{r.kilometrage ? km(r.kilometrage) : "—"}</span>,
    },
    {
      key: "cout",
      header: "Coût",
      align: "right",
      render: (r) => <span className="tabular whitespace-nowrap font-medium">{fcfa(r.cout)}</span>,
    },
    {
      key: "statut",
      header: "Statut",
      hideBelow: "sm",
      render: (r) => <StatusBadge map={REPARATION_STATUTS_API} value={r.statut} />,
    },
  ];

  return (
    <div className="space-y-6">
      <TableCard>
        <TitreCarte
          titre="Entretien planifié"
          description="Échéances au kilométrage ou à date"
          action={
            <Link href="/maintenance" className="shrink-0 text-[13px] font-medium text-brand-700 hover:underline dark:text-brand-300">
              Gérer le plan d&apos;entretien
            </Link>
          }
        />
        <DataTable
          columns={colonnesPlan}
          data={planListe}
          loading={plans.isLoading}
          emptyMessage={plans.error ? "Plan d'entretien indisponible" : "Aucun entretien planifié"}
          emptyDescription={plans.error instanceof Error ? plans.error.message : undefined}
        />
      </TableCard>

      <TableCard>
        <TitreCarte
          titre="Réparations"
          description={`${reparations.length} intervention${reparations.length > 1 ? "s" : ""} enregistrée${reparations.length > 1 ? "s" : ""}`}
          action={
            canEdit ? (
              <Button type="button" variant="secondary" icon={<Wrench className="size-4" />} onClick={() => setSaisieOuverte(true)}>
                Enregistrer une intervention
              </Button>
            ) : undefined
          }
        />
        <DataTable
          columns={colonnesReparation}
          data={pageItems}
          loading={chargement}
          emptyMessage={erreur ? "Réparations indisponibles" : "Aucune réparation enregistrée"}
          emptyDescription={erreur}
        />
        {reparations.length > 10 && <Pagination {...paginationProps} />}
      </TableCard>

      <MaintenanceFormModal
        isOpen={saisieOuverte}
        onClose={() => setSaisieOuverte(false)}
        onSuccess={() => {
          setSaisieOuverte(false);
          toast.success("Intervention enregistrée", camion.immatriculation);
          void plans.mutate();
          onChange();
        }}
        prefill={{ camionId: camion.id, kilometrage: camion.kilometrageActuel }}
        camions={[camion]}
        cartesCarburant={Array.isArray(cartes.data) ? cartes.data : []}
      />
    </div>
  );
}
