"use client";

import useSWR from "swr";
import { Download, RefreshCw } from "lucide-react";
import { Badge, Button, DataTable, EmptyState, Pagination, Skeleton, usePagination, type Column } from "@/components/ui";
import { fetcher } from "@/lib/fetcher";
import { dateCourte, dateHeure, fcfa, km, litres, nombre, pourcent } from "@/lib/format";
import { cn } from "@/lib/utils";
import { GRAVITES, LIBELLES_CONTROLE } from "./compute";
import { dateCsv, telechargerCsv } from "./csv";
import type { AnalyseCamionApi, AnalyseResponse, LigneJournal, SeuilsCarburant } from "./types";

interface JournalCarburantProps {
  camionId: number;
  /** Ouvre le dossier carburant d'un plein. */
  onOpenDossier?: (dossierId: number) => void;
  /** Masque la synthèse (déjà affichée par le parent). */
  sansSynthese?: boolean;
  /** Bouton d'action à droite de la synthèse (ex. « Plein hors voyage »). */
  action?: React.ReactNode;
}

/** Clé SWR du journal d'un camion (à revalider après une saisie). */
export const cleJournal = (camionId: number) => `/api/carburant/analyse?camionId=${camionId}`;

function toneConso(l: LigneJournal, seuils: SeuilsCarburant): string {
  const e = l.segment?.ecartPct;
  if (e === null || e === undefined) return "text-slate-900 dark:text-slate-100";
  if (e > seuils.consoHaussePct) return "text-red-700 dark:text-red-400";
  if (e < -seuils.consoBaissePct) return "text-amber-700 dark:text-amber-400";
  return "text-emerald-700 dark:text-emerald-400";
}

/**
 * Journal carburant d'un camion : chaque plein (tous dossiers confondus) avec
 * le compteur, la distance depuis le plein précédent, la consommation du
 * segment (plein complet à plein complet) et les alertes anti-fraude.
 */
export function JournalCarburant({ camionId, onOpenDossier, sansSynthese, action }: JournalCarburantProps) {
  const { data, error, isLoading, mutate } = useSWR<AnalyseResponse>(cleJournal(camionId), fetcher);
  const analyse = data?.camions?.[0];
  const lignes = analyse?.lignes ?? [];
  const { pageItems, paginationProps } = usePagination(lignes, 20, [camionId]);

  if (error && !data) {
    return (
      <EmptyState
        title="Le journal carburant n'a pas pu être chargé"
        description={error instanceof Error ? error.message : "Vérifiez votre connexion puis réessayez."}
        action={
          <Button type="button" variant="secondary" icon={<RefreshCw />} onClick={() => mutate()}>
            Réessayer
          </Button>
        }
      />
    );
  }

  const seuils = data?.seuils;

  const exporter = () => {
    if (!analyse) return;
    telechargerCsv(
      `journal_carburant_${analyse.camion.immatriculation.replace(/\s+/g, "_")}.csv`,
      ["Date", "Station", "Ticket", "Dossier", "Compteur (km)", "Km depuis le plein précédent", "Litres", "Plein", "L/100 km", "Référence L/100 km", "Prix au litre (F)", "Montant (F)", "Chauffeur", "Carte", "Alertes"],
      lignes.map((l) => [
        dateCsv(l.date),
        l.stationService,
        l.numeroTicket,
        l.dossierReference,
        l.kilometrage,
        l.kmDepuisPrecedent,
        l.litres,
        l.pleinComplet ? "Complet" : "Partiel",
        l.segment?.l100,
        l.segment?.reference,
        l.prixLitre,
        l.montant,
        l.chauffeur,
        l.carte,
        l.alertes.map((a) => a.titre).join(" / "),
      ])
    );
  };

  const columns: Column<LigneJournal>[] = [
    {
      key: "date",
      header: "Date",
      render: (l) => (
        <div className="min-w-0">
          <p className="tabular whitespace-nowrap text-slate-900 dark:text-slate-100">{dateHeure(l.date)}</p>
          <p className="max-w-[12rem] truncate text-xs text-slate-500 dark:text-slate-400">
            {[l.stationService, l.dossierReference].filter(Boolean).join(" · ")}
          </p>
        </div>
      ),
    },
    {
      key: "compteur",
      header: "Compteur",
      align: "right",
      render: (l) => (
        <div className="whitespace-nowrap">
          <p className="tabular text-slate-900 dark:text-slate-100">{l.kilometrage ? km(l.kilometrage) : <span className="text-amber-700 dark:text-amber-400">Non relevé</span>}</p>
          {l.kmDepuisPrecedent !== null && (
            <p className={cn("tabular text-xs", l.kmDepuisPrecedent < 0 ? "text-red-700 dark:text-red-400" : "text-slate-500 dark:text-slate-400")}>
              {l.kmDepuisPrecedent >= 0 ? "+" : "−"}
              {km(Math.abs(l.kmDepuisPrecedent))}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "litres",
      header: "Litres",
      align: "right",
      render: (l) => (
        <div className="whitespace-nowrap">
          <p className="tabular text-slate-900 dark:text-slate-100">{litres(l.litres)}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{l.pleinComplet ? "Plein complet" : "Partiel"}</p>
        </div>
      ),
    },
    {
      key: "conso",
      header: "L/100 km",
      align: "right",
      render: (l) =>
        l.segment && seuils ? (
          <div className="whitespace-nowrap" title={`${km(l.segment.distance)} parcourus, ${litres(l.segment.litres)} consommés`}>
            <p className={cn("tabular font-medium", toneConso(l, seuils))}>{nombre(l.segment.l100, 1)}</p>
            <p className="tabular text-xs text-slate-500 dark:text-slate-400">
              {l.segment.ecartPct !== null ? `${l.segment.ecartPct > 0 ? "+" : ""}${pourcent(l.segment.ecartPct)} / réf.` : `sur ${km(l.segment.distance)}`}
            </p>
          </div>
        ) : (
          <span className="text-slate-400" title={l.raisonSansSegment ?? undefined}>
            —
          </span>
        ),
    },
    {
      key: "prix",
      header: "Prix/L",
      align: "right",
      hideBelow: "md",
      render: (l) => <span className="tabular whitespace-nowrap">{l.prixLitre ? `${nombre(l.prixLitre, 1)} F` : "—"}</span>,
    },
    {
      key: "montant",
      header: "Montant",
      align: "right",
      render: (l) => (
        <div className="whitespace-nowrap">
          <p className="tabular text-slate-900 dark:text-slate-100">{fcfa(l.montant)}</p>
          {l.carte && <p className="text-xs text-slate-500 dark:text-slate-400">Carte {l.carte}</p>}
        </div>
      ),
    },
    {
      key: "alertes",
      header: "Alertes",
      className: "min-w-[9rem]",
      render: (l) => {
        const visibles = l.alertes.filter((a) => a.code !== "RECU_ABSENT");
        const sansRecu = l.alertes.some((a) => a.code === "RECU_ABSENT");
        if (visibles.length === 0 && !sansRecu) return <span className="text-xs text-slate-400">—</span>;
        return (
          <div className="flex max-w-[14rem] flex-wrap gap-1">
            {visibles.map((a) => (
              <span key={a.code} title={`${a.titre} : ${a.message}`}>
                <Badge tone={GRAVITES[a.gravite].tone}>{LIBELLES_CONTROLE[a.code]}</Badge>
              </span>
            ))}
            {sansRecu && (
              <span title="Aucun reçu joint à ce plein">
                <Badge tone="neutral">Sans reçu</Badge>
              </span>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      {!sansSynthese && <SyntheseCamion analyse={analyse} seuils={seuils} loading={isLoading} action={action} />}

      {analyse && !analyse.camion.capaciteReservoir && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
          Capacité du réservoir non renseignée : les contrôles « plein supérieur au réservoir » et « double plein » sont inactifs pour ce camion.
          Renseignez-la dans la fiche du camion.
        </p>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[13px] text-slate-500 dark:text-slate-400">
            Consommation calculée d&apos;un plein complet au suivant ; les litres d&apos;un plein partiel comptent dans le segment du plein complet suivant.
          </p>
          <Button type="button" variant="secondary" size="sm" icon={<Download />} onClick={exporter} disabled={lignes.length === 0} className="shrink-0">
            Exporter
          </Button>
        </div>
        <DataTable
          columns={columns}
          data={pageItems}
          loading={isLoading}
          rowKey={(l) => l.mouvementId}
          onRowClick={onOpenDossier ? (l) => onOpenDossier(l.dossierId) : undefined}
          emptyMessage="Aucun plein enregistré"
          emptyDescription="Les dépenses et compléments carburant de ce camion apparaîtront ici, voyage ou hors voyage."
        />
        {lignes.length > 20 && <Pagination {...paginationProps} />}
      </div>
    </div>
  );
}

/** Synthèse consommation / référence / coût au km d'un camion. */
export function SyntheseCamion({
  analyse,
  seuils,
  loading,
  action,
}: {
  analyse: AnalyseCamionApi | undefined;
  seuils: SeuilsCarburant | undefined;
  loading?: boolean;
  action?: React.ReactNode;
}) {
  const ecart = analyse?.ecartReferencePct ?? null;
  const tone =
    ecart === null || !seuils
      ? "text-slate-900 dark:text-white"
      : ecart > seuils.consoHaussePct
        ? "text-red-700 dark:text-red-400"
        : ecart < -seuils.consoBaissePct
          ? "text-amber-700 dark:text-amber-400"
          : "text-slate-900 dark:text-white";
  const items: { label: string; value: React.ReactNode; detail: React.ReactNode; className?: string }[] = analyse
    ? [
        {
          label: "Consommation réelle",
          value: analyse.consommation !== null ? `${nombre(analyse.consommation, 1)} L/100` : "—",
          className: tone,
          detail:
            analyse.consommation === null
              ? "2 pleins complets requis"
              : ecart !== null
                ? `${ecart > 0 ? "+" : ""}${pourcent(ecart, 1)} / référence`
                : "5 derniers segments",
        },
        {
          label: "Référence",
          value: analyse.reference !== null ? `${nombre(analyse.reference, 1)} L/100` : "—",
          detail:
            analyse.referenceSource === "historique"
              ? `Médiane de ${Math.min(5, analyse.nbSegments)} segments`
              : analyse.referenceSource === "parametre"
                ? "Valeur flotte (Paramètres)"
                : "Historique insuffisant",
        },
        {
          label: "Coût au km",
          value: analyse.coutKm !== null ? `${nombre(analyse.coutKm)} F` : "—",
          detail: analyse.distance > 0 ? `${km(analyse.distance)} analysés` : "—",
        },
        {
          label: "Dernier plein",
          value: analyse.dernierPlein ? dateCourte(analyse.dernierPlein.date) : "—",
          detail: analyse.dernierPlein
            ? [litres(analyse.dernierPlein.litres), analyse.dernierPlein.kilometrage ? km(analyse.dernierPlein.kilometrage) : null].filter(Boolean).join(" · ")
            : "Aucun plein",
        },
      ]
    : [];

  return (
    <div className="space-y-3">
      {action && <div className="flex justify-end">{action}</div>}
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 dark:border-slate-800 dark:bg-slate-800 lg:grid-cols-4">
        {loading || !analyse
          ? Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="space-y-2 bg-white p-3 dark:bg-slate-900">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-6 w-24" />
              </div>
            ))
          : items.map((it) => (
              <div key={it.label} className="min-w-0 bg-white p-3 dark:bg-slate-900">
                <dt className="truncate text-xs text-slate-500 dark:text-slate-400">{it.label}</dt>
                <dd className={cn("tabular mt-0.5 truncate text-lg font-semibold", it.className ?? "text-slate-900 dark:text-white")}>{it.value}</dd>
                <dd className="truncate text-xs text-slate-500 dark:text-slate-400">{it.detail}</dd>
              </div>
            ))}
      </dl>
    </div>
  );
}
