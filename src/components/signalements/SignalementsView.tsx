"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import useSWR from "swr";
import { Plus } from "lucide-react";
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
  type Column,
} from "@/components/ui";
import { Notice } from "@/components/voyages/Notice";
import { useCanEdit } from "@/hooks/useRole";
import { fetcher } from "@/lib/fetcher";
import { dateCourte, duree, nombre } from "@/lib/format";
import { GRAVITES, GRAVITE_INFO, RANG_GRAVITE, type Gravite } from "@/lib/inspection";
import { REPARATION_STATUTS, nomComplet, statusOf } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { GraviteBadge, StatutSignalementBadge, estActif, libelleCategorie, libelleSource } from "./badges";
import { SignalementDrawer } from "./SignalementDrawer";
import { SignalementFormModal } from "./SignalementFormModal";
import type { Signalement, StatsSignalements } from "./types";

type FiltreStatut = "actifs" | "ouvert" | "en_cours" | "resolu" | "ignore" | "tous";

const normaliser = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function lireParametres(p: URLSearchParams) {
  const id = Number(p.get("id"));
  return { id: Number.isInteger(id) && id > 0 ? id : null, camionId: p.get("camionId") ?? "tous", nouveau: p.get("nouveau") === "1" };
}

export function SignalementsView() {
  const router = useRouter();
  const canEdit = useCanEdit();
  const searchParams = useSearchParams();
  const [initial] = useState(() => lireParametres(new URLSearchParams(searchParams.toString())));
  const { data, error, isLoading, mutate } = useSWR<Signalement[]>("/api/signalements", fetcher);
  const { data: stats, isLoading: statsLoading, mutate: mutateStats } = useSWR<StatsSignalements>("/api/signalements/stats", fetcher);
  const signalements = useMemo(() => (Array.isArray(data) ? data : []), [data]);

  const [recherche, setRecherche] = useState("");
  const [statut, setStatut] = useState<FiltreStatut>(initial.id ? "tous" : "actifs");
  const [gravite, setGravite] = useState("tous");
  const [camionId, setCamionId] = useState(initial.camionId);
  const [ouvert, setOuvert] = useState<number | null>(initial.id);
  const [creation, setCreation] = useState(initial.nouveau);

  const camionOptions = useMemo(() => {
    const vus = new Map<number, string>();
    for (const s of signalements) vus.set(s.camionId, s.camion.immatriculation);
    return [
      { value: "tous", label: "Tous les camions" },
      ...[...vus.entries()].sort((a, b) => a[1].localeCompare(b[1])).map(([id, imm]) => ({ value: String(id), label: imm })),
    ];
  }, [signalements]);

  const avantStatut = useMemo(() => {
    const q = normaliser(recherche.trim());
    return signalements.filter(
      (s) =>
        (gravite === "tous" || s.gravite === gravite) &&
        (camionId === "tous" || String(s.camionId) === camionId) &&
        (!q ||
          normaliser([s.titre, s.description, s.camion.immatriculation, s.voyage?.numeroVoyage, nomComplet(s.chauffeur)].filter(Boolean).join(" ")).includes(q))
    );
  }, [signalements, recherche, gravite, camionId]);

  const filtres = useMemo(() => {
    const liste = avantStatut.filter((s) =>
      statut === "tous" ? true : statut === "actifs" ? estActif(s.statut) : s.statut === statut
    );
    // Actifs : critiques d'abord, puis les plus anciens. Sinon : les plus récents.
    return statut === "actifs"
      ? [...liste].sort(
          (a, b) =>
            RANG_GRAVITE[a.gravite as Gravite] - RANG_GRAVITE[b.gravite as Gravite] ||
            a.dateSignalement.localeCompare(b.dateSignalement)
        )
      : liste;
  }, [avantStatut, statut]);

  const { pageItems, paginationProps } = usePagination(filtres, 20, [recherche, statut, gravite, camionId]);
  const compte = (f: (s: Signalement) => boolean) => avantStatut.filter(f).length;
  const filtresActifs = recherche.trim() !== "" || gravite !== "tous" || camionId !== "tous" || statut !== "actifs";

  const rafraichir = () => {
    mutate();
    mutateStats();
  };

  const columns: Column<Signalement>[] = [
    {
      key: "titre",
      header: "Signalement",
      render: (s) => (
        <div className="min-w-0 max-w-xs">
          <p className="truncate font-medium text-slate-900 dark:text-slate-100">{s.titre}</p>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            {libelleCategorie(s.categorie)} · {libelleSource(s.source)}
            {s.voyage ? ` · ${s.voyage.numeroVoyage}` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "camion",
      header: "Camion",
      render: (s) => <span className="whitespace-nowrap">{s.camion.immatriculation}</span>,
    },
    { key: "gravite", header: "Gravité", render: (s) => <GraviteBadge gravite={s.gravite} /> },
    { key: "statut", header: "Statut", render: (s) => <StatutSignalementBadge statut={s.statut} /> },
    {
      key: "date",
      header: "Signalé le",
      hideBelow: "md",
      render: (s) => (
        <div className="whitespace-nowrap">
          <p>{dateCourte(s.dateSignalement)}</p>
          <p className={cn("text-xs", estActif(s.statut) ? "text-slate-500 dark:text-slate-400" : "text-slate-400")}>
            {estActif(s.statut) ? `ouvert depuis ${duree(s.dateSignalement)}` : `traité en ${duree(s.dateSignalement, s.dateResolution)}`}
          </p>
        </div>
      ),
    },
    {
      key: "reparation",
      header: "Réparation",
      hideBelow: "lg",
      render: (s) =>
        s.reparation ? (
          <span className="whitespace-nowrap text-[13px]">
            {s.reparation.garage} · {statusOf(REPARATION_STATUTS, s.reparation.statut).label.toLowerCase()}
          </span>
        ) : (
          <span className="text-slate-400">—</span>
        ),
    },
  ];

  const delai = stats?.delaiMoyenJours;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Signalements"
        description="Défauts relevés aux contrôles ou remontés par les chauffeurs, suivis jusqu'à leur réparation."
        actions={
          canEdit ? (
            <Button type="button" icon={<Plus />} onClick={() => setCreation(true)}>
              Nouveau signalement
            </Button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5 lg:gap-4">
        <StatCard
          title="Ouverts"
          value={nombre(stats?.ouverts ?? 0)}
          loading={statsLoading}
          tone={(stats?.ouverts ?? 0) > 0 ? "warning" : "neutral"}
          subtitle={stats?.plusAncienActif ? `Plus ancien : ${duree(stats.plusAncienActif)}` : "Aucun en attente"}
          onClick={() => setStatut("ouvert")}
        />
        <StatCard
          title="Critiques"
          value={nombre(stats?.critiques ?? 0)}
          loading={statsLoading}
          tone={(stats?.critiques ?? 0) > 0 ? "danger" : "neutral"}
          subtitle={
            (stats?.critiques ?? 0) > 0
              ? `${stats?.camionsImmobilises ?? 0} camion(s) immobilisé(s)`
              : "Aucun défaut critique"
          }
          onClick={() => {
            setStatut("actifs");
            setGravite("critique");
          }}
        />
        <StatCard
          title="En réparation"
          value={nombre(stats?.enCours ?? 0)}
          loading={statsLoading}
          tone={(stats?.enCours ?? 0) > 0 ? "brand" : "neutral"}
          subtitle="Réparation liée en cours"
          onClick={() => setStatut("en_cours")}
        />
        <StatCard
          title="Résolus ce mois"
          value={nombre(stats?.resolusMois ?? 0)}
          loading={statsLoading}
          tone={(stats?.resolusMois ?? 0) > 0 ? "success" : "neutral"}
          onClick={() => setStatut("resolu")}
        />
        <StatCard
          title="Délai moyen de résolution"
          value={delai === null || delai === undefined ? "—" : delai < 1 ? `${nombre(delai * 24)} h` : `${nombre(delai, 1)} j`}
          loading={statsLoading}
          subtitle={stats ? `Sur ${stats.nbResolus90} résolu(s) en 90 jours` : undefined}
          className="col-span-2 lg:col-span-1"
        />
      </div>

      {error && (
        <Notice
          tone="danger"
          title="Les signalements n'ont pas pu être chargés"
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
          <SearchInput value={recherche} onChange={setRecherche} placeholder="Défaut, camion, voyage, chauffeur" aria-label="Rechercher un signalement" />
          <SegmentedControl<FiltreStatut>
            value={statut}
            onChange={setStatut}
            options={[
              { value: "actifs", label: "À traiter", count: compte((s) => estActif(s.statut)) },
              { value: "ouvert", label: "Ouverts", count: compte((s) => s.statut === "ouvert") },
              { value: "en_cours", label: "En réparation", count: compte((s) => s.statut === "en_cours") },
              { value: "resolu", label: "Résolus", count: compte((s) => s.statut === "resolu") },
              { value: "ignore", label: "Sans suite", count: compte((s) => s.statut === "ignore") },
              { value: "tous", label: "Tous" },
            ]}
          />
          <div className="grid grid-cols-2 gap-3 sm:ml-auto sm:flex sm:items-center">
            <div className="min-w-0 sm:w-40 [&>div]:w-full">
              <NativeSelect
                aria-label="Filtrer par gravité"
                value={gravite}
                onChange={setGravite}
                options={[{ value: "tous", label: "Toutes gravités" }, ...GRAVITES.map((g) => ({ value: g, label: GRAVITE_INFO[g].label }))]}
              />
            </div>
            <div className="min-w-0 sm:w-40 [&>div]:w-full">
              <NativeSelect aria-label="Filtrer par camion" value={camionId} onChange={setCamionId} options={camionOptions} />
            </div>
          </div>
        </Toolbar>
        <DataTable
          columns={columns}
          data={pageItems}
          loading={isLoading}
          rowKey={(s) => s.id}
          onRowClick={(s) => setOuvert(s.id)}
          rowClassName={(s) => (estActif(s.statut) && s.gravite === "critique" ? "bg-red-50/50 dark:bg-red-950/20" : "")}
          emptyMessage={filtresActifs ? "Aucun signalement ne correspond aux filtres" : "Aucun défaut en attente"}
          emptyDescription={
            filtresActifs
              ? "Modifiez la recherche ou les filtres."
              : "Les défauts relevés aux contrôles de départ et de retour apparaissent ici."
          }
          emptyAction={
            filtresActifs ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  setRecherche("");
                  setStatut("actifs");
                  setGravite("tous");
                  setCamionId("tous");
                }}
              >
                Effacer les filtres
              </Button>
            ) : undefined
          }
        />
        <Pagination {...paginationProps} />
      </TableCard>

      {ouvert !== null && (
        <SignalementDrawer
          id={ouvert}
          onClose={() => {
            setOuvert(null);
            if (initial.id) router.replace("/signalements");
          }}
          onChanged={rafraichir}
        />
      )}
      {creation && canEdit && (
        <SignalementFormModal
          camionId={camionId !== "tous" && initial.nouveau ? Number(camionId) : undefined}
          onClose={() => setCreation(false)}
          onCreated={(s) => {
            setCreation(false);
            rafraichir();
            setOuvert(s.id);
          }}
        />
      )}
    </div>
  );
}
