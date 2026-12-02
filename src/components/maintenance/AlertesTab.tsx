"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, History, Wrench } from "lucide-react";
import { Button, DataTable, SegmentedControl, TableCard, Toolbar } from "@/components/ui";
import type { Column } from "@/components/ui";
import { StatusBadge } from "@/components/common/StatusBadge";
import { ALERTE_SEVERITES, ALERTE_TYPES, type Alerte, type AlerteSeverite } from "./types";

type Filtre = "toutes" | AlerteSeverite;

interface AlertesTabProps {
  alertes: Alerte[];
  loading: boolean;
  canEdit: boolean;
  onVidange: (alerte: Alerte) => void;
}

export function AlertesTab({ alertes, loading, canEdit, onVidange }: AlertesTabProps) {
  const [filtre, setFiltre] = React.useState<Filtre>("toutes");
  const visibles = filtre === "toutes" ? alertes : alertes.filter((a) => a.severity === filtre);
  const compte = (s: AlerteSeverite) => alertes.filter((a) => a.severity === s).length;

  const columns: Column<Alerte>[] = [
    {
      key: "severite",
      header: "Priorité",
      render: (a) => <StatusBadge map={ALERTE_SEVERITES} value={a.severity} />,
    },
    {
      key: "camion",
      header: "Camion",
      render: (a) => <span className="whitespace-nowrap font-medium text-slate-900 dark:text-slate-100">{a.immatriculation}</span>,
    },
    { key: "type", header: "Objet", hideBelow: "sm", render: (a) => ALERTE_TYPES[a.type] ?? a.type },
    { key: "message", header: "Situation", render: (a) => a.message },
    {
      key: "action",
      header: <span className="sr-only">Action</span>,
      align: "right",
      render: (a) =>
        (a.type === "vidange" || a.type === "entretien") && canEdit ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            icon={a.statutEcheance === "a_renseigner" ? <History /> : <Wrench />}
            onClick={() => onVidange(a)}
          >
            {a.statutEcheance === "a_renseigner"
              ? "Saisir la dernière réalisation"
              : a.type === "vidange"
                ? "Enregistrer la vidange"
                : "Enregistrer l'entretien"}
          </Button>
        ) : (
          <Link
            href={`/camions/${a.camionId}`}
            className="inline-flex items-center gap-1 whitespace-nowrap text-[13px] font-medium text-brand-700 hover:underline dark:text-brand-300"
          >
            Fiche camion
            <ArrowRight className="size-3.5" />
          </Link>
        ),
    },
  ];

  return (
    <TableCard>
      <Toolbar>
        <SegmentedControl<Filtre>
          value={filtre}
          onChange={setFiltre}
          options={[
            { value: "toutes", label: "Toutes", count: alertes.length },
            { value: "critique", label: "Critiques", count: compte("critique") },
            { value: "haute", label: "Hautes", count: compte("haute") },
            { value: "moyenne", label: "À surveiller", count: compte("moyenne") },
          ]}
        />
        <p className="text-[13px] text-slate-500 dark:text-slate-400 sm:ml-auto">
          Plan d&apos;entretien, assurances, visites techniques et CNIB, selon les seuils des paramètres.
        </p>
      </Toolbar>
      <DataTable
        columns={columns}
        data={visibles}
        loading={loading}
        rowKey={(a, i) => `${a.camionId}-${a.type}-${i}`}
        emptyMessage="Aucune alerte"
        emptyDescription="Aucune échéance de vidange, d'assurance ou de visite technique à signaler."
      />
    </TableCard>
  );
}
