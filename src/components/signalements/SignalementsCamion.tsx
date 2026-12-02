"use client";

import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { ClipboardCheck, Plus } from "lucide-react";
import { Button, Card, CardHeader, EmptyState, SegmentedControl, Skeleton } from "@/components/ui";
import { InspectionFormModal } from "@/components/inspections/InspectionFormModal";
import { InspectionResume } from "@/components/inspections/InspectionResume";
import { useCanEdit } from "@/hooks/useRole";
import { fetcher } from "@/lib/fetcher";
import { dateCourte, duree, km } from "@/lib/format";
import { RANG_GRAVITE, type Gravite } from "@/lib/inspection";
import { GraviteBadge, StatutSignalementBadge, estActif, libelleCategorie, libelleSource } from "./badges";
import { SignalementDrawer } from "./SignalementDrawer";
import { SignalementFormModal } from "./SignalementFormModal";
import type { CamionLite, Inspection, Signalement } from "./types";

type Filtre = "actifs" | "tous";

/**
 * Onglet « Signalements » de la fiche camion : défauts du camion (à traiter
 * d'abord), contrôles récents, déclaration d'un défaut ou d'un contrôle.
 */
export function SignalementsCamion({ camionId }: { camionId: number }) {
  const canEdit = useCanEdit();
  const { mutate: mutateGlobal } = useSWRConfig();
  const sigKey = `/api/signalements?camionId=${camionId}`;
  const inspKey = `/api/inspections?camionId=${camionId}&limit=5`;
  const { data: sigData, isLoading: sigLoading, mutate: mutateSig } = useSWR<Signalement[]>(sigKey, fetcher);
  const { data: inspData, isLoading: inspLoading, mutate: mutateInsp } = useSWR<Inspection[]>(inspKey, fetcher);
  const { data: camion } = useSWR<CamionLite>(`/api/camions/${camionId}`, fetcher);

  const [filtre, setFiltre] = useState<Filtre>("actifs");
  const [ouvert, setOuvert] = useState<number | null>(null);
  const [modal, setModal] = useState<null | "signalement" | "controle">(null);

  const signalements = Array.isArray(sigData) ? sigData : [];
  const inspections = Array.isArray(inspData) ? inspData : [];
  const actifs = signalements.filter((s) => estActif(s.statut));
  const liste = (filtre === "actifs" ? actifs : signalements)
    .slice()
    .sort((a, b) =>
      filtre === "actifs"
        ? RANG_GRAVITE[a.gravite as Gravite] - RANG_GRAVITE[b.gravite as Gravite] || a.dateSignalement.localeCompare(b.dateSignalement)
        : b.dateSignalement.localeCompare(a.dateSignalement)
    );

  const rafraichir = () => {
    mutateSig();
    mutateInsp();
    mutateGlobal(`/api/camions/${camionId}`);
    mutateGlobal((k) => typeof k === "string" && k.startsWith("/api/chronologie"));
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Signalements"
          description={
            actifs.length > 0
              ? `${actifs.length} défaut${actifs.length > 1 ? "s" : ""} à traiter`
              : "Aucun défaut en attente sur ce camion"
          }
          action={
            canEdit ? (
              <Button type="button" size="sm" icon={<Plus />} onClick={() => setModal("signalement")}>
                Nouveau signalement
              </Button>
            ) : undefined
          }
        />
        <div className="border-b border-slate-200 px-5 py-3 dark:border-slate-800">
          <SegmentedControl<Filtre>
            value={filtre}
            onChange={setFiltre}
            options={[
              { value: "actifs", label: "À traiter", count: actifs.length },
              { value: "tous", label: "Historique", count: signalements.length },
            ]}
          />
        </div>
        {sigLoading ? (
          <div className="space-y-2 p-5">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : liste.length === 0 ? (
          <EmptyState
            title={filtre === "actifs" ? "Aucun défaut à traiter" : "Aucun signalement"}
            description="Les défauts relevés aux contrôles de départ et de retour apparaissent ici."
          />
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {liste.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => setOuvert(s.id)}
                  className="flex w-full cursor-pointer flex-col gap-2 px-5 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{s.titre}</p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {[
                        libelleCategorie(s.categorie),
                        libelleSource(s.source),
                        dateCourte(s.dateSignalement),
                        estActif(s.statut) ? `ouvert depuis ${duree(s.dateSignalement)}` : null,
                        s.kilometrage ? km(s.kilometrage) : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <GraviteBadge gravite={s.gravite} />
                    <StatutSignalementBadge statut={s.statut} />
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Contrôles récents"
          description="Check-lists de départ, de retour et contrôles périodiques."
          action={
            canEdit && camion ? (
              <Button type="button" size="sm" variant="secondary" icon={<ClipboardCheck />} onClick={() => setModal("controle")}>
                Contrôler le camion
              </Button>
            ) : undefined
          }
        />
        <div className="space-y-3 p-5">
          {inspLoading ? (
            <Skeleton className="h-20 w-full" />
          ) : inspections.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">Aucun contrôle enregistré pour ce camion.</p>
          ) : (
            inspections.map((i) => (
              <InspectionResume
                key={i.id}
                inspection={i}
                titre={i.voyage ? `${i.type === "depart" ? "Départ" : i.type === "retour" ? "Retour" : "Contrôle"} · ${i.voyage.numeroVoyage}` : undefined}
              />
            ))
          )}
        </div>
      </Card>

      {ouvert !== null && <SignalementDrawer id={ouvert} onClose={() => setOuvert(null)} onChanged={rafraichir} />}
      {modal === "signalement" && (
        <SignalementFormModal
          camionId={camionId}
          chauffeurId={camion?.chauffeurId ?? null}
          onClose={() => setModal(null)}
          onCreated={(s) => {
            setModal(null);
            rafraichir();
            setOuvert(s.id);
          }}
        />
      )}
      {modal === "controle" && camion && (
        <InspectionFormModal
          camion={camion}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            rafraichir();
          }}
        />
      )}
    </div>
  );
}
