"use client";

import Link from "next/link";
import useSWR from "swr";
import { Pencil, Phone, Trash2 } from "lucide-react";
import { Badge, Button, DetailList, Drawer, Section, Skeleton } from "@/components/ui";
import { StatusBadge } from "@/components/common/StatusBadge";
import { fetcher } from "@/lib/fetcher";
import { dateCourte, echeance, toneEcheance } from "@/lib/format";
import { CHAUFFEUR_STATUTS, VOYAGE_STATUTS } from "@/lib/labels";
import { GraviteBadge, StatutSignalementBadge } from "@/components/signalements/badges";
import type { Chauffeur, ChauffeurDetail, PersonneRef, VoyageEnCours } from "./types";
import { libelleCamion, nomChauffeur, telHref } from "./utils";

interface ChauffeurDrawerProps {
  chauffeur: Chauffeur;
  chauffeurs: Chauffeur[];
  voyageEnCours: VoyageEnCours | undefined;
  canEdit: boolean;
  canDelete: boolean;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onSelect: (id: number) => void;
}

const toneTexte = {
  danger: "text-red-700 dark:text-red-400",
  warning: "text-amber-700 dark:text-amber-400",
  neutral: "text-slate-500 dark:text-slate-400",
} as const;

export function ChauffeurDrawer({
  chauffeur,
  chauffeurs,
  voyageEnCours,
  canEdit,
  canDelete,
  onClose,
  onEdit,
  onDelete,
  onSelect,
}: ChauffeurDrawerProps) {
  const titulaire = chauffeur.titulaireId ? chauffeurs.find((c) => c.id === chauffeur.titulaireId) : undefined;

  // Fiche complète : affectations, voyages (conducteur et apprenti), signalements.
  const { data: detail, isLoading: detailLoading } = useSWR<ChauffeurDetail>(`/api/chauffeurs/${chauffeur.id}`, fetcher);
  const affectations = detail?.affectations ?? [];
  const voyages = [
    ...(detail?.voyages ?? []).map((v) => ({ ...v, role: "conducteur" as const })),
    ...(detail?.voyagesApprenti ?? []).map((v) => ({ ...v, role: "apprenti" as const })),
  ]
    .sort((a, b) => b.dateDebut.localeCompare(a.dateDebut))
    .slice(0, 10);
  const signalements = detail?.signalements ?? [];

  const tone = toneEcheance(chauffeur.dateExpirationCnib);

  return (
    <Drawer
      isOpen
      onClose={onClose}
      size="md"
      title={nomChauffeur(chauffeur)}
      description={chauffeur.estApprenti ? "Apprenti" : "Chauffeur titulaire"}
      headerAction={<StatusBadge map={CHAUFFEUR_STATUTS} value={chauffeur.statut} />}
      footer={
        canEdit || canDelete ? (
          <>
            {canDelete && (
              <Button type="button" variant="ghost" icon={<Trash2 />} onClick={onDelete} className="mr-auto text-red-600 hover:text-red-700 dark:text-red-400">
                Supprimer
              </Button>
            )}
            {canEdit && (
              <Button type="button" variant="secondary" icon={<Pencil />} onClick={onEdit}>
                Modifier
              </Button>
            )}
          </>
        ) : undefined
      }
    >
      <div className="space-y-7">
        {voyageEnCours && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm dark:border-sky-900 dark:bg-sky-950/40">
            <span className="text-sky-800 dark:text-sky-300">
              En voyage : <span className="font-medium">{voyageEnCours.numeroVoyage}</span>
              {voyageEnCours.destination ? ` vers ${voyageEnCours.destination}` : ""}
            </span>
          </div>
        )}

        <Section title="Identité et pièces">
          <DetailList
            items={[
              {
                label: "Téléphone",
                value: chauffeur.telephone ? (
                  <a href={telHref(chauffeur.telephone)} className="inline-flex items-center gap-1.5 text-brand-700 hover:underline dark:text-brand-300">
                    <Phone className="size-3.5" />
                    {chauffeur.telephone}
                  </a>
                ) : null,
              },
              { label: "N° de permis", value: chauffeur.numeroPermis },
              { label: "N° CNIB", value: chauffeur.numeroCnib },
              {
                label: "Expiration CNIB",
                value: chauffeur.dateExpirationCnib ? (
                  <span>
                    {dateCourte(chauffeur.dateExpirationCnib)}{" "}
                    <span className={`font-normal ${toneTexte[tone]}`}>({echeance(chauffeur.dateExpirationCnib)})</span>
                  </span>
                ) : null,
              },
              { label: "Enregistré le", value: dateCourte(chauffeur.createdAt) },
            ]}
          />
        </Section>

        <Section title="Affectation">
          {chauffeur.estApprenti ? (
            <DetailList
              columns={1}
              items={[
                {
                  label: "Titulaire",
                  value: chauffeur.titulaire ? <LienPersonne personne={chauffeur.titulaire} onSelect={onSelect} /> : "Pas encore rattaché",
                },
                {
                  label: "Camion du titulaire",
                  value: titulaire?.camion ? <LienCamion camion={titulaire.camion} /> : null,
                },
              ]}
            />
          ) : (
            <DetailList
              columns={1}
              items={[
                { label: "Camion affecté", value: chauffeur.camion ? <LienCamion camion={chauffeur.camion} /> : "Aucun camion" },
                {
                  label: `Apprentis (${chauffeur.apprentis.length})`,
                  value:
                    chauffeur.apprentis.length > 0 ? (
                      <span className="flex flex-wrap gap-x-3 gap-y-1">
                        {chauffeur.apprentis.map((a) => (
                          <LienPersonne key={a.id} personne={a} onSelect={onSelect} />
                        ))}
                      </span>
                    ) : (
                      "Aucun apprenti"
                    ),
                },
              ]}
            />
          )}
        </Section>

        <Section title="Affectations" description="Historique des camions et titulaires.">
          {detailLoading ? (
            <Skeleton className="h-16 w-full" />
          ) : affectations.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">Aucune affectation enregistrée.</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {affectations.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate text-slate-900 dark:text-slate-100">
                      {a.role === "apprenti" ? (
                        <>
                          Apprenti de{" "}
                          {a.titulaire ? <LienPersonne personne={a.titulaire} onSelect={onSelect} /> : "—"}
                          {a.camion ? <span className="text-slate-500"> · {a.camion.immatriculation}</span> : null}
                        </>
                      ) : (
                        <>Titulaire de {a.camion ? <LienCamion camion={a.camion} /> : "—"}</>
                      )}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Du {dateCourte(a.debut)} {a.fin ? `au ${dateCourte(a.fin)}` : "à aujourd'hui"}
                      {a.motif ? ` · ${a.motif}` : ""}
                    </p>
                  </div>
                  {!a.fin && <Badge tone="success">Actuelle</Badge>}
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Voyages" description="Comme conducteur et comme apprenti.">
          {detailLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : voyages.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">Aucun voyage enregistré.</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {voyages.map((v) => (
                <li key={`${v.role}-${v.id}`}>
                  <Link
                    href={`/voyages/${v.id}`}
                    className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                        {v.numeroVoyage} <span className="font-normal text-slate-500">vers {v.destination}</span>
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {dateCourte(v.dateDebut)}
                        {v.camion ? ` · ${v.camion.immatriculation}` : ""}
                        {v.role === "apprenti" ? ` · comme apprenti${v.chauffeur ? ` de ${nomChauffeur(v.chauffeur)}` : ""}` : " · conducteur"}
                      </p>
                    </div>
                    <StatusBadge map={VOYAGE_STATUTS} value={v.statut} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Signalements remontés" description="Défauts relevés lors de ses contrôles ou déclarés par lui.">
          {detailLoading ? (
            <Skeleton className="h-10 w-full" />
          ) : signalements.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">Aucun signalement.</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {signalements.slice(0, 10).map((sg) => (
                <li key={sg.id}>
                  <Link
                    href={`/signalements?id=${sg.id}`}
                    className="flex flex-col gap-1.5 px-3 py-2.5 text-sm transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-slate-900 dark:text-slate-100">{sg.titre}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {sg.camion.immatriculation} · {dateCourte(sg.dateSignalement)}
                      </p>
                    </div>
                    <span className="flex shrink-0 gap-1.5">
                      <GraviteBadge gravite={sg.gravite} />
                      <StatutSignalementBadge statut={sg.statut} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </Drawer>
  );
}

function LienPersonne({ personne, onSelect }: { personne: PersonneRef; onSelect: (id: number) => void }) {
  return (
    <button type="button" onClick={() => onSelect(personne.id)} className="text-brand-700 hover:underline dark:text-brand-300">
      {nomChauffeur(personne)}
    </button>
  );
}

function LienCamion({ camion }: { camion: { id: number; immatriculation: string; marque?: string | null; modele?: string | null } }) {
  return (
    <Link href={`/camions/${camion.id}`} className="text-brand-700 hover:underline dark:text-brand-300">
      {libelleCamion(camion)}
    </Link>
  );
}
