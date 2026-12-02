"use client";

import Link from "next/link";
import useSWR from "swr";
import { Pencil, Phone, Trash2 } from "lucide-react";
import { Button, DetailList, Drawer, Section, Skeleton } from "@/components/ui";
import { StatusBadge } from "@/components/common/StatusBadge";
import { fetcher } from "@/lib/fetcher";
import { dateCourte, echeance, toneEcheance } from "@/lib/format";
import { CHAUFFEUR_STATUTS, VOYAGE_STATUTS } from "@/lib/labels";
import type { Chauffeur, PersonneRef, VoyageEnCours, VoyageResume } from "./types";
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
  // Camion de référence pour retrouver les voyages : le sien, ou celui de son titulaire.
  const titulaire = chauffeur.titulaireId ? chauffeurs.find((c) => c.id === chauffeur.titulaireId) : undefined;
  const camionRef = chauffeur.camion ?? titulaire?.camion ?? null;

  const { data: voyagesCamion, isLoading: voyagesLoading } = useSWR<VoyageResume[]>(
    camionRef ? `/api/voyages?camionId=${camionRef.id}` : null,
    fetcher
  );
  const derniersVoyages = (Array.isArray(voyagesCamion) ? voyagesCamion : [])
    .filter((v) => v.chauffeur?.id === chauffeur.id || v.apprentis.some((a) => a.id === chauffeur.id))
    .slice(0, 5);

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

        <Section title="Derniers voyages" description={camionRef ? `Sur le camion ${camionRef.immatriculation}` : undefined}>
          {!camionRef ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">Aucun camion de référence : historique indisponible.</p>
          ) : voyagesLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : derniersVoyages.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">Aucun voyage enregistré.</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {derniersVoyages.map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                      {v.numeroVoyage} <span className="font-normal text-slate-500">vers {v.destination}</span>
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {dateCourte(v.dateDebut)}
                      {v.chauffeur?.id !== chauffeur.id ? " · comme apprenti" : ""}
                    </p>
                  </div>
                  <StatusBadge map={VOYAGE_STATUTS} value={v.statut} />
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
