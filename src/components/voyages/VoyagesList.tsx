"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Plus } from "lucide-react";
import {
  Button,
  DataTable,
  NativeSelect,
  PageHeader,
  Pagination,
  SearchInput,
  SegmentedControl,
  StatCard,
  TableCard,
  Toolbar,
  usePagination,
  useToast,
  type Column,
} from "@/components/ui";
import { StatusBadge } from "@/components/common/StatusBadge";
import { useCanEdit } from "@/hooks/useRole";
import { date, duree, fcfa, fcfaCompact, km, nombre, variation } from "@/lib/format";
import { VOYAGE_STATUTS, nomComplet } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { ClotureVoyageModal } from "./ClotureVoyageModal";
import { telechargerCsv } from "./csv";
import { useVoyages } from "./hooks";
import { Notice } from "./Notice";
import type { Voyage } from "./types";
import { VoyageFormModal } from "./VoyageFormModal";
import {
  PERIODES,
  bilanVoyage,
  bornesPeriode,
  correspondRecherche,
  dansPeriode,
  distance,
  estEnCours,
  type Periode,
} from "./utils";

type FiltreStatut = "tous" | "EN_COURS" | "CLOTURE";

export function VoyagesList() {
  const router = useRouter();
  const toast = useToast();
  const canEdit = useCanEdit();
  const { voyages, isLoading, error, mutate } = useVoyages();

  const [recherche, setRecherche] = useState("");
  const [statut, setStatut] = useState<FiltreStatut>("tous");
  const [camionId, setCamionId] = useState("tous");
  const [periode, setPeriode] = useState<Periode>("tout");
  // « /voyages?nouveau=1&camionId=12 » ouvre directement le formulaire (tableau de bord, fiche camion).
  const [demandeInitiale] = useState(() => {
    if (typeof window === "undefined") return { ouvrir: false, camionId: undefined as string | undefined };
    const params = new URLSearchParams(window.location.search);
    return { ouvrir: params.get("nouveau") === "1", camionId: params.get("camionId") ?? undefined };
  });
  const [creation, setCreation] = useState(demandeInitiale.ouvrir);
  const [aCloturer, setACloturer] = useState<Voyage | null>(null);

  /* ------------------------------ Indicateurs ------------------------------ */
  const stats = useMemo(() => {
    const mois = bornesPeriode("mois");
    const moisDernier = bornesPeriode("mois_dernier");
    const enCours = voyages.filter(estEnCours);
    const plusAncien = enCours.reduce<Voyage | null>(
      (old, v) => (!old || new Date(v.dateDebut) < new Date(old.dateDebut) ? v : old),
      null
    );
    const departsMois = voyages.filter((v) => dansPeriode(v.dateDebut, mois)).length;
    const departsMoisDernier = voyages.filter((v) => dansPeriode(v.dateDebut, moisDernier)).length;
    const clotures = voyages.filter((v) => dansPeriode(v.dateFin, mois));
    const kmMois = clotures.reduce((s, v) => s + (distance(v) ?? 0), 0);
    const carburantSur = (bornes: [Date, Date] | null) =>
      voyages.reduce(
        (s, v) =>
          s +
          (v.carburant?.mouvements ?? [])
            .filter((m) => m.typeOperation !== "PREVISION" && dansPeriode(m.dateOperation, bornes))
            .reduce((t, m) => t + (m.montant || 0), 0),
        0
      );
    return {
      enCours: enCours.length,
      plusAncien,
      departsMois,
      variationDeparts: variation(departsMois, departsMoisDernier),
      kmMois,
      nbClotures: clotures.length,
      carburantMois: carburantSur(mois),
      carburantMoisDernier: carburantSur(moisDernier),
    };
  }, [voyages]);

  /* -------------------------------- Filtres -------------------------------- */
  const camionOptions = useMemo(() => {
    const vus = new Map<number, string>();
    for (const v of voyages) if (v.camion) vus.set(v.camion.id, v.camion.immatriculation);
    return [
      { value: "tous", label: "Tous les camions" },
      ...[...vus.entries()]
        .sort((a, b) => a[1].localeCompare(b[1]))
        .map(([id, immat]) => ({ value: String(id), label: immat })),
    ];
  }, [voyages]);

  // Filtres hors statut : servent aux compteurs du contrôle segmenté.
  const avantStatut = useMemo(() => {
    const bornes = bornesPeriode(periode);
    return voyages.filter(
      (v) =>
        (camionId === "tous" || String(v.camionId) === camionId) &&
        // Un voyage encore en route reste visible quelle que soit la période.
        (estEnCours(v) || dansPeriode(v.dateDebut, bornes)) &&
        correspondRecherche(v, recherche)
    );
  }, [voyages, camionId, periode, recherche]);

  const filtres = useMemo(
    () => (statut === "tous" ? avantStatut : avantStatut.filter((v) => v.statut === statut)),
    [avantStatut, statut]
  );

  const { pageItems, paginationProps } = usePagination(filtres, 20, [recherche, statut, camionId, periode]);

  const filtresActifs = recherche.trim() !== "" || statut !== "tous" || camionId !== "tous" || periode !== "tout";

  const exporter = () => {
    if (filtres.length === 0) {
      toast.info("Aucun voyage à exporter avec ces filtres.");
      return;
    }
    telechargerCsv(filtres);
    toast.success(`${filtres.length} voyage${filtres.length > 1 ? "s" : ""} exporté${filtres.length > 1 ? "s" : ""}`);
  };

  /* -------------------------------- Colonnes ------------------------------- */
  const columns: Column<Voyage>[] = [
    {
      key: "numero",
      header: "N° voyage",
      render: (v) => <span className="whitespace-nowrap font-medium text-slate-900 dark:text-slate-100">{v.numeroVoyage}</span>,
    },
    {
      key: "depart",
      header: "Départ",
      hideBelow: "sm",
      render: (v) => <span className="tabular whitespace-nowrap">{date(v.dateDebut)}</span>,
    },
    {
      key: "camion",
      header: "Camion",
      render: (v) => (
        <div className="min-w-0">
          <p className="whitespace-nowrap font-medium text-slate-800 dark:text-slate-200">{v.camion?.immatriculation ?? "—"}</p>
          {v.camion?.marque && <p className="text-xs text-slate-500 dark:text-slate-400">{v.camion.marque}</p>}
        </div>
      ),
    },
    {
      key: "chauffeur",
      header: "Chauffeur",
      hideBelow: "md",
      render: (v) => {
        const n = v.apprentis?.length ?? 0;
        return (
          <div className="min-w-0">
            <p className="whitespace-nowrap">{nomComplet(v.chauffeur) || <span className="text-slate-400">Non assigné</span>}</p>
            {n > 0 && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                + {n} apprenti{n > 1 ? "s" : ""}
              </p>
            )}
          </div>
        );
      },
    },
    {
      key: "destination",
      header: "Destination",
      render: (v) => (
        <span className="block max-w-[11rem] truncate sm:max-w-[16rem]" title={v.destination}>
          {v.destination}
        </span>
      ),
    },
    {
      key: "duree",
      header: "Durée",
      hideBelow: "lg",
      align: "right",
      render: (v) => (
        <span className={cn("tabular whitespace-nowrap", estEnCours(v) && "text-sky-700 dark:text-sky-400")}>
          {duree(v.dateDebut, v.dateFin ?? new Date())}
        </span>
      ),
    },
    {
      key: "distance",
      header: "Distance",
      hideBelow: "md",
      align: "right",
      render: (v) => <span className="tabular whitespace-nowrap">{km(distance(v))}</span>,
    },
    {
      key: "carburant",
      header: "Carburant / prévision",
      hideBelow: "lg",
      align: "right",
      render: (v) => {
        const b = bilanVoyage(v);
        const depasse = b.ecartCarburant !== null && b.ecartCarburant > 0;
        return (
          <div className="tabular whitespace-nowrap">
            <p className={cn(depasse && "font-medium text-red-700 dark:text-red-400")}>{fcfa(b.carburant)}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {b.prevision > 0 ? `sur ${fcfa(b.prevision)}` : "sans prévision"}
            </p>
          </div>
        );
      },
    },
    {
      key: "statut",
      header: "Statut",
      render: (v) => <StatusBadge map={VOYAGE_STATUTS} value={v.statut} />,
    },
    {
      key: "action",
      header: <span className="sr-only">Action</span>,
      align: "right",
      render: (v) =>
        canEdit && estEnCours(v) ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={(e) => {
              e.stopPropagation();
              setACloturer(v);
            }}
          >
            Clôturer
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Voyages"
        description="Départs, retours et coûts de chaque mission."
        actions={
          <>
            <Button type="button" variant="secondary" icon={<Download />} onClick={exporter} disabled={isLoading}>
              Exporter (CSV)
            </Button>
            {canEdit && (
              <Button type="button" icon={<Plus />} onClick={() => setCreation(true)}>
                Nouveau voyage
              </Button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <StatCard
          title="En route"
          value={nombre(stats.enCours)}
          loading={isLoading}
          tone={stats.enCours > 0 ? "brand" : "neutral"}
          subtitle={stats.plusAncien ? `Plus ancien : ${duree(stats.plusAncien.dateDebut)}` : "Aucun camion sur la route"}
          onClick={() => {
            setStatut("EN_COURS");
            setPeriode("tout");
          }}
        />
        <StatCard
          title="Départs ce mois"
          value={nombre(stats.departsMois)}
          loading={isLoading}
          change={
            stats.variationDeparts !== null
              ? { value: stats.variationDeparts, isPositive: stats.variationDeparts >= 0 }
              : undefined
          }
          subtitle="vs mois dernier"
          onClick={() => {
            setPeriode("mois");
            setStatut("tous");
          }}
        />
        <StatCard
          title="Kilomètres ce mois"
          value={km(stats.kmMois)}
          loading={isLoading}
          subtitle={`${stats.nbClotures} voyage${stats.nbClotures > 1 ? "s" : ""} clôturé${stats.nbClotures > 1 ? "s" : ""}`}
        />
        <StatCard
          title="Carburant ce mois"
          value={fcfaCompact(stats.carburantMois)}
          fullValue={fcfa(stats.carburantMois)}
          loading={isLoading}
          subtitle={`Mois dernier : ${fcfaCompact(stats.carburantMoisDernier)}`}
        />
      </div>

      {error && (
        <Notice
          tone="danger"
          title="Les voyages n'ont pas pu être chargés"
          action={
            <Button type="button" size="sm" variant="secondary" onClick={() => mutate()}>
              Réessayer
            </Button>
          }
        >
          {error.message}
        </Notice>
      )}

      <TableCard>
        <Toolbar>
          <SearchInput
            value={recherche}
            onChange={setRecherche}
            placeholder="N°, destination, camion, chauffeur"
            aria-label="Rechercher un voyage"
          />
          <SegmentedControl<FiltreStatut>
            value={statut}
            onChange={setStatut}
            options={[
              { value: "tous", label: "Tous", count: avantStatut.length },
              { value: "EN_COURS", label: "En route", count: avantStatut.filter(estEnCours).length },
              { value: "CLOTURE", label: "Clôturés", count: avantStatut.filter((v) => v.statut === "CLOTURE").length },
            ]}
          />
          <div className="grid grid-cols-2 gap-3 sm:ml-auto sm:flex sm:items-center">
            <div className="min-w-0 sm:w-44 [&>div]:w-full">
              <NativeSelect
                aria-label="Filtrer par camion"
                options={camionOptions}
                value={camionId}
                onChange={setCamionId}
              />
            </div>
            <div className="min-w-0 sm:w-44 [&>div]:w-full">
              <NativeSelect
                aria-label="Filtrer par période de départ"
                options={PERIODES}
                value={periode}
                onChange={(value) => setPeriode(value as Periode)}
              />
            </div>
          </div>
        </Toolbar>
        <DataTable
          columns={columns}
          data={pageItems}
          loading={isLoading}
          onRowClick={(v) => router.push(`/voyages/${v.id}`)}
          emptyMessage={filtresActifs ? "Aucun voyage ne correspond aux filtres" : "Aucun voyage enregistré"}
          emptyDescription={
            filtresActifs ? "Modifiez la recherche ou élargissez la période." : "Démarrez un voyage pour suivre ses frais et son kilométrage."
          }
          emptyAction={
            filtresActifs ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setRecherche("");
                  setStatut("tous");
                  setCamionId("tous");
                  setPeriode("tout");
                }}
              >
                Effacer les filtres
              </Button>
            ) : canEdit ? (
              <Button type="button" size="sm" icon={<Plus />} onClick={() => setCreation(true)}>
                Nouveau voyage
              </Button>
            ) : undefined
          }
        />
        <Pagination {...paginationProps} />
      </TableCard>

      {creation && canEdit && (
        <VoyageFormModal
          voyages={voyages}
          camionInitial={demandeInitiale.camionId}
          onClose={() => {
            setCreation(false);
            if (demandeInitiale.ouvrir) router.replace("/voyages");
          }}
          onCreated={() => {
            setCreation(false);
            mutate();
          }}
        />
      )}

      {aCloturer && (
        <ClotureVoyageModal
          voyage={aCloturer}
          onClose={() => setACloturer(null)}
          onClosed={() => {
            setACloturer(null);
            mutate();
          }}
        />
      )}
    </div>
  );
}
