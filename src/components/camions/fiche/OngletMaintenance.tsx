"use client";

import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { CheckCircle2, History, Wrench } from "lucide-react";
import { Button, DataTable, Pagination, TableCard, usePagination, useToast, type Column } from "@/components/ui";
import { StatusBadge } from "@/components/common/StatusBadge";
import MaintenanceFormModal from "@/components/maintenance/MaintenanceFormModal";
import { DerniereRealisationModal, type PlanARenseigner } from "@/components/maintenance/DerniereRealisationModal";
import { enrichirPlan, estTerminee, libelleIntervalle, libelleReste, trierPlan, type PlanLigne } from "@/components/maintenance/plan-utils";
import type { CarteCarburantLite, MaintenancePlanifiee, ReparationPrefill } from "@/components/maintenance/types";
import { fetcher } from "@/lib/fetcher";
import { cn } from "@/lib/utils";
import { dateCourte, fcfa, km } from "@/lib/format";
import { MAINTENANCE_STATUTS, TYPES_REPARATION, humanize } from "@/lib/labels";
import type { CamionDetail, Reparation } from "../types";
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
  const [prefill, setPrefill] = useState<ReparationPrefill>({ camionId: camion.id, kilometrage: camion.kilometrageActuel });
  const [saisieDerniere, setSaisieDerniere] = useState<PlanARenseigner | null>(null);

  const plans = useSWR<MaintenancePlanifiee[]>(`/api/maintenances-planifiees?camionId=${camion.id}`, fetcher);
  const cartes = useSWR<CarteCarburantLite[]>(saisieOuverte ? "/api/cartes-carburant" : null, fetcher);

  // Plans actifs d'abord (par urgence), puis l'historique des cycles réalisés.
  const planListe = (Array.isArray(plans.data) ? plans.data : []).map(enrichirPlan).sort(trierPlan);

  const ouvrirIntervention = (p?: PlanLigne) => {
    setPrefill(
      p
        ? {
            camionId: camion.id,
            type: p.type,
            kilometrage: camion.kilometrageActuel,
            description: `${typeLabel(p.type)} planifiée${p.description ? ` : ${p.description.split("\n")[0]}` : ""}`,
            maintenancePlanifieeId: p.id,
          }
        : { camionId: camion.id, kilometrage: camion.kilometrageActuel }
    );
    setSaisieOuverte(true);
  };
  const { pageItems, paginationProps } = usePagination(reparations, 10);

  const colonnesPlan: Column<PlanLigne>[] = [
    {
      key: "type",
      header: "Entretien",
      render: (m) => (
        <div className="min-w-0 max-w-[14rem]">
          <p className="font-medium text-slate-900 dark:text-slate-100">{typeLabel(m.type)}</p>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            {estTerminee(m.urgence)
              ? (m.description ?? "").split("\n").find((l) => l.startsWith("Réalisé le ")) ?? "Clôturé"
              : (libelleIntervalle(m) ?? m.description ?? "Ponctuel")}
          </p>
        </div>
      ),
    },
    {
      key: "derniere",
      header: "Dernière réalisation",
      hideBelow: "md",
      render: (m) =>
        m.echeance?.jamaisRealise ? (
          <span className="text-slate-400">Non renseignée</span>
        ) : (
          <span className="inline-flex flex-col leading-tight">
            <span className="tabular whitespace-nowrap">{m.kilometrageDernier > 0 ? km(m.kilometrageDernier) : "—"}</span>
            {m.derniereDate && <span className="text-xs text-slate-500 dark:text-slate-400">le {dateCourte(m.derniereDate)}</span>}
          </span>
        ),
    },
    {
      key: "echeance",
      header: "Échéance",
      align: "right",
      render: (m) => {
        if (estTerminee(m.urgence)) return <span className="text-slate-400">—</span>;
        const tone =
          m.urgence === "en_retard"
            ? "text-red-700 dark:text-red-400"
            : m.urgence === "bientot" || m.urgence === "a_renseigner"
              ? "text-amber-700 dark:text-amber-400"
              : "text-slate-500 dark:text-slate-400";
        return (
          <span className="tabular inline-flex flex-col items-end leading-tight">
            {m.urgence !== "a_renseigner" && (
              <span className="whitespace-nowrap">
                {[m.echeance?.kilometrageCible ? km(m.echeance.kilometrageCible) : null, m.dateLimite ? dateCourte(m.dateLimite) : null]
                  .filter(Boolean)
                  .join(" ou ")}
              </span>
            )}
            <span className={cn("whitespace-nowrap text-xs", tone)}>
              {m.urgence === "a_renseigner" ? "À renseigner" : libelleReste(m)}
            </span>
          </span>
        );
      },
    },
    {
      key: "statut",
      header: "Statut",
      hideBelow: "sm",
      render: (m) => <StatusBadge map={MAINTENANCE_STATUTS} value={m.urgence} />,
    },
  ];

  if (canEdit) {
    colonnesPlan.push({
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      align: "right",
      render: (m) =>
        estTerminee(m.urgence) ? null : m.urgence === "a_renseigner" ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            icon={<History />}
            onClick={() =>
              setSaisieDerniere({ ...m, immatriculation: camion.immatriculation, kilometrageActuel: camion.kilometrageActuel })
            }
          >
            Saisir
          </Button>
        ) : (
          <Button type="button" variant="ghost" size="sm" icon={<CheckCircle2 />} onClick={() => ouvrirIntervention(m)}>
            <span className="hidden md:inline">Marquer réalisée</span>
            <span className="md:hidden">Réalisée</span>
          </Button>
        ),
    });
  }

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
          titre="Plan d'entretien"
          description="Échéance au premier terme atteint : kilomètres ou jours"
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
          rowKey={(m) => m.id}
          rowClassName={(m) => (estTerminee(m.urgence) ? "opacity-70" : m.urgence === "en_retard" ? "bg-red-50/40 dark:bg-red-950/10" : "")}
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
              <Button type="button" variant="secondary" icon={<Wrench className="size-4" />} onClick={() => ouvrirIntervention()}>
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
        prefill={prefill}
        camions={[camion]}
        cartesCarburant={Array.isArray(cartes.data) ? cartes.data : []}
      />

      <DerniereRealisationModal
        plan={saisieDerniere}
        onClose={() => setSaisieDerniere(null)}
        onSaved={() => {
          setSaisieDerniere(null);
          void plans.mutate();
          onChange();
        }}
      />
    </div>
  );
}
