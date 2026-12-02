"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button, Card, CardHeader, EmptyState } from "@/components/ui";
import { InspectionResume } from "@/components/inspections/InspectionResume";
import { GraviteBadge, StatutSignalementBadge, libelleCategorie, libelleSource } from "@/components/signalements/badges";
import { SignalementDrawer } from "@/components/signalements/SignalementDrawer";
import { SignalementFormModal } from "@/components/signalements/SignalementFormModal";
import { useCanEdit } from "@/hooks/useRole";
import { dateHeure } from "@/lib/format";
import type { Voyage } from "./types";

/** Fiche voyage : contrôles de départ / retour et signalements rattachés. */
export function ControlesVoyage({ voyage, onChanged }: { voyage: Voyage; onChanged: () => void }) {
  const canEdit = useCanEdit();
  const [ouvert, setOuvert] = useState<number | null>(null);
  const [creation, setCreation] = useState(false);
  const inspections = voyage.inspections ?? [];
  const signalements = voyage.signalements ?? [];
  const depart = inspections.find((i) => i.type === "depart");
  const retour = inspections.find((i) => i.type === "retour");
  const autres = inspections.filter((i) => i !== depart && i !== retour);
  const enCours = voyage.statut === "EN_COURS";

  return (
    <>
      <Card>
        <CardHeader title="Contrôles" description="Check-list du camion au départ et au retour." />
        <div className="space-y-3 p-5">
          {depart ? (
            <InspectionResume inspection={depart} />
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400">Aucun contrôle au départ enregistré pour ce voyage.</p>
          )}
          {retour ? (
            <InspectionResume inspection={retour} />
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {enCours ? "Le contrôle au retour se fait à la clôture du voyage." : "Aucun contrôle au retour enregistré."}
            </p>
          )}
          {autres.map((i) => (
            <InspectionResume key={i.id} inspection={i} />
          ))}
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Signalements"
          description={
            signalements.length > 0
              ? `${signalements.length} défaut${signalements.length > 1 ? "s" : ""} relevé${signalements.length > 1 ? "s" : ""} pendant ce voyage`
              : undefined
          }
          action={
            canEdit ? (
              <Button type="button" size="sm" variant="secondary" icon={<Plus />} onClick={() => setCreation(true)}>
                Signaler un défaut
              </Button>
            ) : undefined
          }
        />
        {signalements.length === 0 ? (
          <EmptyState title="Aucun signalement" description="Les défauts relevés aux contrôles ou déclarés en route apparaissent ici." />
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {signalements.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => setOuvert(s.id)}
                  className="flex w-full cursor-pointer flex-col gap-2 px-5 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{s.titre}</p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {libelleCategorie(s.categorie)} · {libelleSource(s.source)} · {dateHeure(s.dateSignalement)}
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

      {ouvert !== null && <SignalementDrawer id={ouvert} onClose={() => setOuvert(null)} onChanged={onChanged} />}
      {creation && (
        <SignalementFormModal
          camionId={voyage.camionId}
          voyageId={voyage.id}
          chauffeurId={voyage.chauffeurId}
          onClose={() => setCreation(false)}
          onCreated={() => {
            setCreation(false);
            onChanged();
          }}
        />
      )}
    </>
  );
}
