"use client";

import { useState } from "react";
import Link from "next/link";
import useSWR, { useSWRConfig } from "swr";
import { CheckCircle2, CircleSlash, Lock, RotateCcw, Wrench } from "lucide-react";
import {
  Button,
  ConfirmModal,
  DetailList,
  Drawer,
  Modal,
  NativeSelect,
  Section,
  Skeleton,
  Textarea,
  useToast,
} from "@/components/ui";
import { StatusBadge } from "@/components/common/StatusBadge";
import MaintenanceFormModal from "@/components/maintenance/MaintenanceFormModal";
import type { CamionLite as CamionMaintenance, CarteCarburantLite } from "@/components/maintenance/types";
import { Notice } from "@/components/voyages/Notice";
import { useCanEdit } from "@/hooks/useRole";
import { api } from "@/lib/api-client";
import { fetcher } from "@/lib/fetcher";
import { dateHeure, duree, fcfa, km } from "@/lib/format";
import {
  GRAVITES,
  GRAVITE_INFO,
  TYPE_REPARATION_PAR_CATEGORIE,
  type CategorieSignalement,
} from "@/lib/inspection";
import { CAMION_STATUTS, REPARATION_STATUTS, nomComplet, TYPES_REPARATION } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { libelleTypeInspection } from "@/components/inspections/InspectionResume";
import { GraviteBadge, StatutSignalementBadge, estActif, libelleCategorie, libelleSource } from "./badges";
import type { EvenementSignalement, Signalement, SignalementDetail } from "./types";

type Action = null | "resolu" | "ignore" | "ouvert" | "reparation" | "immobiliser" | "delier";

function messageErreur(e: unknown, defaut: string) {
  return e instanceof Error && e.message ? e.message : defaut;
}

/** Fiche d'un signalement : détail, chronologie et actions de suivi. */
export function SignalementDrawer({
  id,
  onClose,
  onChanged,
}: {
  id: number;
  onClose: () => void;
  onChanged?: (s: Signalement) => void;
}) {
  const toast = useToast();
  const canEdit = useCanEdit();
  const { mutate: mutateGlobal } = useSWRConfig();
  const { data, error, isLoading, mutate } = useSWR<SignalementDetail>(`/api/signalements/${id}`, fetcher);
  const [action, setAction] = useState<Action>(null);
  const [note, setNote] = useState("");
  const [tentative, setTentative] = useState(false);
  const [envoi, setEnvoi] = useState(false);

  const { data: camions } = useSWR<CamionMaintenance[]>(action === "reparation" ? "/api/camions" : null, fetcher);
  const { data: cartes } = useSWR<CarteCarburantLite[]>(action === "reparation" ? "/api/cartes-carburant" : null, fetcher);

  const apresMaj = (s: Signalement, message: string, detail?: string) => {
    toast.success(message, detail);
    mutate();
    // Listes et indicateurs qui affichent ce signalement.
    mutateGlobal((key) => typeof key === "string" && (key.startsWith("/api/signalements") || key.startsWith("/api/chronologie") || key.startsWith("/api/voyages/") || key === "/api/camions"));
    onChanged?.(s);
  };

  const patch = async (body: Record<string, unknown>, message: string, detail?: string) => {
    setEnvoi(true);
    try {
      const s = await api.patch<Signalement>(`/api/signalements/${id}`, body);
      apresMaj(s, message, detail);
      setAction(null);
      setNote("");
      setTentative(false);
    } catch (e) {
      toast.error("Mise à jour impossible", messageErreur(e, "Réessayez."));
    } finally {
      setEnvoi(false);
    }
  };

  const s = data;
  const actif = s ? estActif(s.statut) : false;

  const footer =
    s && canEdit ? (
      actif ? (
        <>
          <Button
            type="button"
            variant="ghost"
            icon={<CircleSlash />}
            className="mr-auto"
            onClick={() => setAction("ignore")}
          >
            Classer sans suite
          </Button>
          <Button type="button" variant="secondary" icon={<CheckCircle2 />} onClick={() => setAction("resolu")}>
            Marquer résolu
          </Button>
          {!s.reparation && (
            <Button type="button" icon={<Wrench />} onClick={() => setAction("reparation")}>
              Créer la réparation
            </Button>
          )}
        </>
      ) : (
        <Button type="button" variant="secondary" icon={<RotateCcw />} onClick={() => setAction("ouvert")}>
          Rouvrir
        </Button>
      )
    ) : undefined;

  const typeReparation = s ? TYPE_REPARATION_PAR_CATEGORIE[s.categorie as CategorieSignalement] ?? "autre" : "autre";

  return (
    <>
      <Drawer
        isOpen
        onClose={onClose}
        size="md"
        title={s?.titre ?? "Signalement"}
        description={s ? `${s.camion.immatriculation} · ${libelleCategorie(s.categorie)} · signalé le ${dateHeure(s.dateSignalement)}` : undefined}
        headerAction={s ? <StatutSignalementBadge statut={s.statut} /> : undefined}
        footer={footer}
      >
        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : error || !s ? (
          <Notice tone="danger" title="Signalement introuvable">
            {error?.message ?? "Ce signalement n'existe pas ou a été supprimé."}
          </Notice>
        ) : (
          <div className="space-y-7">
            {actif && s.gravite === "critique" && (
              <Notice
                tone="danger"
                title="Défaut critique"
                action={
                  canEdit && s.camion.statut !== "en_panne" ? (
                    <Button type="button" size="sm" variant="danger" icon={<Lock />} onClick={() => setAction("immobiliser")}>
                      Immobiliser le camion
                    </Button>
                  ) : undefined
                }
              >
                {s.camion.statut === "en_panne"
                  ? "Le camion est immobilisé (en panne) en attendant la réparation."
                  : "Le camion ne devrait pas rouler avant réparation."}
              </Notice>
            )}

            <Section title="Détail">
              <DetailList
                items={[
                  {
                    label: "Camion",
                    value: (
                      <span className="flex flex-wrap items-center gap-2">
                        <Link href={`/camions/${s.camionId}`} className="text-brand-700 hover:underline dark:text-brand-300">
                          {s.camion.immatriculation}
                        </Link>
                        <StatusBadge map={CAMION_STATUTS} value={s.camion.statut} />
                      </span>
                    ),
                  },
                  {
                    label: "Gravité",
                    value:
                      canEdit && actif ? (
                        <div className="max-w-[10rem] [&>div]:w-full">
                          <NativeSelect
                            aria-label="Gravité"
                            value={s.gravite}
                            options={GRAVITES.map((g) => ({ value: g, label: GRAVITE_INFO[g].label }))}
                            onChange={(g) => {
                              if (g !== s.gravite) patch({ gravite: g }, "Gravité modifiée", GRAVITE_INFO[g as keyof typeof GRAVITE_INFO]?.label);
                            }}
                          />
                        </div>
                      ) : (
                        <GraviteBadge gravite={s.gravite} />
                      ),
                  },
                  { label: "Remonté par", value: libelleSource(s.source) },
                  { label: "Chauffeur", value: nomComplet(s.chauffeur) || null },
                  {
                    label: "Voyage",
                    value: s.voyage ? (
                      <Link href={`/voyages/${s.voyage.id}`} className="text-brand-700 hover:underline dark:text-brand-300">
                        {s.voyage.numeroVoyage}
                      </Link>
                    ) : null,
                  },
                  { label: "Kilométrage", value: s.kilometrage ? <span className="tabular">{km(s.kilometrage)}</span> : null },
                  {
                    label: "Origine",
                    value: s.inspection ? `${libelleTypeInspection(s.inspection.type)} du ${dateHeure(s.inspection.date)}` : null,
                  },
                  {
                    label: actif ? "Ouvert depuis" : "Délai de traitement",
                    value: duree(s.dateSignalement, s.dateResolution ?? new Date()),
                  },
                  {
                    label: "Description",
                    value: s.description ? <span className="whitespace-pre-line font-normal">{s.description}</span> : null,
                    full: true,
                  },
                ]}
              />
            </Section>

            <Section
              title="Réparation"
              action={
                canEdit && s.reparation && s.statut === "en_cours" ? (
                  <Button type="button" size="xs" variant="ghost" onClick={() => setAction("delier")}>
                    Délier
                  </Button>
                ) : undefined
              }
            >
              {s.reparation ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-800">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-slate-100">
                      {TYPES_REPARATION[s.reparation.type] ?? s.reparation.type} · {s.reparation.garage}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {dateHeure(s.reparation.date)} · <span className="tabular">{fcfa(s.reparation.cout)}</span>
                    </p>
                  </div>
                  <StatusBadge map={REPARATION_STATUTS} value={s.reparation.statut} />
                </div>
              ) : (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {actif
                    ? "Aucune réparation liée. « Créer la réparation » ouvre un ordre de réparation prérempli ; le signalement sera résolu quand elle sera terminée."
                    : "Aucune réparation liée."}
                </p>
              )}
              {s.noteResolution && !actif && (
                <p className="text-sm text-slate-700 dark:text-slate-300">
                  <span className="text-slate-500 dark:text-slate-400">{s.statut === "ignore" ? "Motif : " : "Note : "}</span>
                  {s.noteResolution}
                </p>
              )}
            </Section>

            <Section title="Chronologie">
              <Chronologie evenements={s.chronologie} />
            </Section>
          </div>
        )}
      </Drawer>

      {s && (action === "resolu" || action === "ignore" || action === "ouvert") && (
        <Modal
          isOpen
          onClose={() => setAction(null)}
          preventClose={envoi}
          size="sm"
          title={action === "resolu" ? "Marquer comme résolu" : action === "ignore" ? "Classer sans suite" : "Rouvrir le signalement"}
          description={s.titre}
          footer={
            <>
              <Button type="button" variant="secondary" onClick={() => setAction(null)} disabled={envoi}>
                Annuler
              </Button>
              <Button
                type="button"
                loading={envoi}
                onClick={() => {
                  setTentative(true);
                  if (action === "ignore" && !note.trim()) return;
                  patch(
                    { statut: action, note: note.trim() || null },
                    action === "resolu" ? "Signalement résolu" : action === "ignore" ? "Signalement classé sans suite" : "Signalement rouvert"
                  );
                }}
              >
                {action === "resolu" ? "Marquer résolu" : action === "ignore" ? "Classer sans suite" : "Rouvrir"}
              </Button>
            </>
          }
        >
          <Textarea
            label={action === "ignore" ? "Motif *" : "Note"}
            placeholder={
              action === "resolu"
                ? "Ce qui a été fait (ex. écrous resserrés sur place)"
                : action === "ignore"
                  ? "Pourquoi ce signalement ne sera pas traité (doublon, erreur de saisie…)"
                  : "Raison de la réouverture"
            }
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            maxLength={2000}
            error={tentative && action === "ignore" && !note.trim() ? "Le motif est obligatoire." : undefined}
          />
        </Modal>
      )}

      {s && (
        <ConfirmModal
          isOpen={action === "immobiliser"}
          onClose={() => setAction(null)}
          onConfirm={() => patch({ immobiliser: true }, "Camion immobilisé", `${s.camion.immatriculation} est maintenant en panne.`)}
          loading={envoi}
          title={`Immobiliser ${s.camion.immatriculation} ?`}
          message="Le statut du camion passe à « En panne » : il ne pourra plus partir en voyage tant que son statut n'aura pas été remis à « Disponible »."
          confirmLabel="Immobiliser"
        />
      )}
      {s && (
        <ConfirmModal
          isOpen={action === "delier"}
          onClose={() => setAction(null)}
          onConfirm={() => patch({ reparationId: null }, "Réparation déliée", "Le signalement redevient ouvert.")}
          loading={envoi}
          variant="warning"
          title="Délier la réparation ?"
          message="Le signalement redevient ouvert. La réparation elle-même n'est pas modifiée."
          confirmLabel="Délier"
        />
      )}

      {s && action === "reparation" && (
        <MaintenanceFormModal
          isOpen
          onClose={() => setAction(null)}
          onSuccess={async (reparation) => {
            setAction(null);
            if (!reparation) return;
            try {
              const lie = await api.patch<Signalement>(`/api/signalements/${id}`, { reparationId: reparation.id });
              apresMaj(
                lie,
                "Réparation créée et liée",
                lie.statut === "resolu" ? "Réparation terminée : signalement résolu." : "Le signalement passe en réparation."
              );
            } catch (e) {
              toast.error("Réparation créée, mais non liée", messageErreur(e, "Liez-la depuis le signalement."));
            }
          }}
          prefill={{
            camionId: s.camionId,
            type: typeReparation,
            kilometrage: s.kilometrage ?? s.camion.kilometrageActuel,
            description: [s.titre, s.description].filter(Boolean).join("\n"),
          }}
          camions={Array.isArray(camions) ? camions : [{ id: s.camion.id, immatriculation: s.camion.immatriculation, kilometrageActuel: s.camion.kilometrageActuel }]}
          cartesCarburant={Array.isArray(cartes) ? cartes : []}
        />
      )}
    </>
  );
}

const pastille: Record<EvenementSignalement["tone"], string> = {
  neutral: "bg-slate-400",
  success: "bg-emerald-500",
  warning: "bg-amber-500",
  danger: "bg-red-500",
  info: "bg-sky-500",
};

function Chronologie({ evenements }: { evenements: EvenementSignalement[] }) {
  if (evenements.length === 0) return <p className="text-sm text-slate-500">Aucun événement.</p>;
  return (
    <ol className="relative space-y-4 border-l border-slate-200 pl-5 dark:border-slate-800">
      {evenements.map((e, i) => (
        <li key={`${e.date}-${i}`} className="relative">
          <span className={cn("absolute -left-[1.6rem] top-1.5 size-2.5 rounded-full ring-4 ring-white dark:ring-slate-900", pastille[e.tone])} />
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{e.titre}</p>
          {e.detail && <p className="text-[13px] text-slate-600 dark:text-slate-400">{e.detail}</p>}
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {dateHeure(e.date)}
            {e.auteur ? ` · ${e.auteur}` : ""}
          </p>
        </li>
      ))}
    </ol>
  );
}

