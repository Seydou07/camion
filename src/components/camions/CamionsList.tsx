"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { ChevronRight, Download, Pencil, Plus, Wallet } from "lucide-react";
import {
  Button,
  Card,
  Checkbox,
  DataTable,
  EmptyState,
  PageHeader,
  Pagination,
  SearchInput,
  SegmentedControl,
  Skeleton,
  StatCard,
  TableCard,
  Toolbar,
  usePagination,
  useToast,
  type Column,
} from "@/components/ui";
import { StatusBadge } from "@/components/common/StatusBadge";
import { useCanEdit } from "@/hooks/useRole";
import { fetcher } from "@/lib/fetcher";
import { km } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CAMION_STATUTS, nomComplet } from "@/lib/labels";
import { BudgetFlotteModal } from "./BudgetFlotteModal";
import { BudgetCellule, EcheanceCellule, VehiculeVignette, VidangeCellule, toneText } from "./cells";
import { CamionFormModal } from "./CamionFormModal";
import { useCamionsEnVoyage } from "./hooks";
import type { CamionListItem, CamionStatutAffiche } from "./types";
import { aEcheanceProche, exporterCamionsCsv, libelleVidange, marqueModele, prochaineEcheance, statutAffiche, vidangeInfo } from "./utils";

type FiltreStatut = "tous" | "en_service" | "en_mission" | "immobilises" | "hors_service";
type Vue = "tableau" | "cartes";

type Ligne = CamionListItem & { statutAffiche: CamionStatutAffiche };

function correspondFiltre(statut: CamionStatutAffiche, filtre: FiltreStatut) {
  if (filtre === "tous") return true;
  if (filtre === "immobilises") return statut === "en_panne" || statut === "en_attente";
  return statut === filtre;
}

function normaliser(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function CamionsList() {
  const router = useRouter();
  const toast = useToast();
  const canEdit = useCanEdit();

  const { data, error, isLoading, mutate } = useSWR<CamionListItem[]>("/api/camions", fetcher);
  const { enVoyage } = useCamionsEnVoyage();

  const [recherche, setRecherche] = useState("");
  const [filtre, setFiltre] = useState<FiltreStatut>("tous");
  const [echeancesSeules, setEcheancesSeules] = useState(false);
  const [vue, setVue] = useState<Vue>("tableau");
  const [formulaire, setFormulaire] = useState<{ camion: CamionListItem | null } | null>(null);
  const [budgetOuvert, setBudgetOuvert] = useState(false);

  const lignes: Ligne[] = useMemo(
    () => (Array.isArray(data) ? data : []).map((c) => ({ ...c, statutAffiche: statutAffiche(c, enVoyage) })),
    [data, enVoyage]
  );

  const stats = useMemo(() => {
    const count = (fn: (l: Ligne) => boolean) => lignes.filter(fn).length;
    const enPanne = count((l) => l.statutAffiche === "en_panne");
    const enAttente = count((l) => l.statutAffiche === "en_attente");
    const echeances = lignes.filter((l) => aEcheanceProche(l));
    const depassees = echeances.filter((l) => (prochaineEcheance(l)?.jours ?? 0) < 0).length;
    return {
      total: lignes.length,
      disponibles: count((l) => l.statutAffiche === "en_service"),
      enVoyage: count((l) => l.statutAffiche === "en_mission"),
      horsService: count((l) => l.statutAffiche === "hors_service"),
      enPanne,
      enAttente,
      echeances: echeances.length,
      depassees,
    };
  }, [lignes]);

  const filtres = useMemo(() => {
    const q = normaliser(recherche.trim());
    return lignes.filter((l) => {
      if (!correspondFiltre(l.statutAffiche, filtre)) return false;
      if (echeancesSeules && !aEcheanceProche(l)) return false;
      if (!q) return true;
      const texte = normaliser(
        [l.immatriculation, l.immatriculation.replace(/\s/g, ""), marqueModele(l), l.numeroChassis, nomComplet(l.chauffeur)]
          .filter(Boolean)
          .join(" ")
      );
      return texte.includes(q);
    });
  }, [lignes, recherche, filtre, echeancesSeules]);

  const { pageItems, paginationProps } = usePagination(filtres, 20, [recherche, filtre, echeancesSeules]);

  const ouvrir = (c: CamionListItem) => router.push(`/camions/${c.id}`);

  const exporter = () => {
    if (filtres.length === 0) {
      toast.info("Aucun camion à exporter");
      return;
    }
    try {
      exporterCamionsCsv(filtres, enVoyage);
    } catch {
      toast.error("Export impossible", "Le fichier CSV n'a pas pu être généré.");
    }
  };

  const columns: Column<Ligne>[] = [
    {
      key: "vehicule",
      header: "Véhicule",
      render: (c) => (
        <div className="flex min-w-0 items-center gap-3">
          <VehiculeVignette photo={c.photo} />
          <div className="min-w-0">
            <p className="whitespace-nowrap font-medium text-slate-900 dark:text-slate-100">{c.immatriculation}</p>
            {marqueModele(c) && (
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">{marqueModele(c)}</p>
            )}
            {/* Colonne vidange masquée sous lg : l'alerte reste visible sous l'immatriculation. */}
            {vidangeInfo(c).tone !== "neutral" && (
              <p className={cn("whitespace-nowrap text-xs lg:hidden", toneText[vidangeInfo(c).tone])}>
                Vidange {vidangeInfo(c).statut === "a_renseigner" ? "à renseigner" : libelleVidange(vidangeInfo(c))}
              </p>
            )}
          </div>
        </div>
      ),
    },
    {
      key: "statut",
      header: "Statut",
      render: (c) => <StatusBadge map={CAMION_STATUTS} value={c.statutAffiche} />,
    },
    {
      key: "chauffeur",
      header: "Chauffeur titulaire",
      hideBelow: "md",
      render: (c) =>
        c.chauffeur ? (
          <span className="whitespace-nowrap">{nomComplet(c.chauffeur)}</span>
        ) : (
          <span className="text-slate-400">Non affecté</span>
        ),
    },
    {
      key: "km",
      header: "Kilométrage",
      align: "right",
      hideBelow: "sm",
      render: (c) => <span className="tabular whitespace-nowrap">{km(c.kilometrageActuel)}</span>,
    },
    {
      key: "vidange",
      header: "Prochaine vidange",
      align: "right",
      hideBelow: "lg",
      render: (c) => <VidangeCellule camion={c} />,
    },
    {
      key: "echeance",
      header: "Prochaine échéance",
      hideBelow: "md",
      render: (c) => <EcheanceCellule camion={c} />,
    },
    {
      key: "budget",
      header: "Budget consommé",
      hideBelow: "xl",
      render: (c) => <BudgetCellule consomme={c.budgetConsomme} dotation={c.dotationAnnuelle} />,
    },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      align: "right",
      className: "w-px",
      render: (c) => (
        <div className="flex items-center justify-end gap-1">
          {canEdit && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Modifier ${c.immatriculation}`}
              title="Modifier"
              icon={<Pencil className="size-4" />}
              onClick={(e) => {
                e.stopPropagation();
                setFormulaire({ camion: c });
              }}
            />
          )}
          <ChevronRight className="size-4 text-slate-300 dark:text-slate-600" aria-hidden />
        </div>
      ),
    },
  ];

  const optionsStatut: { value: FiltreStatut; label: string; count: number }[] = [
    { value: "tous", label: "Tous", count: stats.total },
    { value: "en_service", label: "Disponibles", count: stats.disponibles },
    { value: "en_mission", label: "En voyage", count: stats.enVoyage },
    { value: "immobilises", label: "Immobilisés", count: stats.enPanne + stats.enAttente },
    { value: "hors_service", label: "Hors service", count: stats.horsService },
  ];

  const filtreActif = recherche || filtre !== "tous" || echeancesSeules;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Camions"
        description="Disponibilité, entretien et échéances administratives de la flotte."
        actions={
          <>
            <Button type="button" variant="secondary" icon={<Wallet className="size-4" />} onClick={() => setBudgetOuvert(true)}>
              Budget de la flotte
            </Button>
            <Button type="button" variant="secondary" icon={<Download className="size-4" />} onClick={exporter} disabled={isLoading}>
              Exporter
            </Button>
            {canEdit && (
              <Button type="button" icon={<Plus className="size-4" />} onClick={() => setFormulaire({ camion: null })}>
                Ajouter un camion
              </Button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        <StatCard
          title="Camions"
          value={stats.total}
          loading={isLoading}
          subtitle={stats.horsService ? `dont ${stats.horsService} hors service` : "dans la flotte"}
          onClick={() => setFiltre("tous")}
        />
        <StatCard
          title="Disponibles"
          value={stats.disponibles}
          loading={isLoading}
          tone="success"
          subtitle="prêts à partir"
          onClick={() => setFiltre("en_service")}
        />
        <StatCard
          title="En voyage"
          value={stats.enVoyage}
          loading={isLoading}
          tone="brand"
          subtitle="voyage en cours"
          onClick={() => setFiltre("en_mission")}
        />
        <StatCard
          title="Immobilisés"
          value={stats.enPanne + stats.enAttente}
          loading={isLoading}
          tone={stats.enPanne > 0 ? "danger" : "neutral"}
          subtitle={`${stats.enPanne} en panne · ${stats.enAttente} en attente`}
          onClick={() => setFiltre("immobilises")}
        />
        <StatCard
          title="Échéances à 30 jours"
          value={stats.echeances}
          loading={isLoading}
          tone={stats.depassees > 0 ? "danger" : stats.echeances > 0 ? "warning" : "neutral"}
          subtitle={stats.depassees ? `dont ${stats.depassees} dépassée${stats.depassees > 1 ? "s" : ""}` : "assurance, visite, carte grise"}
          onClick={() => setEcheancesSeules(true)}
          className="col-span-2 lg:col-span-1"
        />
      </div>

      <TableCard>
        <Toolbar>
          <SearchInput
            value={recherche}
            onChange={setRecherche}
            placeholder="Immatriculation, marque, chauffeur…"
            aria-label="Rechercher un camion"
          />
          <SegmentedControl options={optionsStatut} value={filtre} onChange={setFiltre} />
          <Checkbox
            label="Échéances proches"
            checked={echeancesSeules}
            onChange={(e) => setEcheancesSeules(e.target.checked)}
          />
          <SegmentedControl<Vue>
            className="sm:ml-auto"
            options={[
              { value: "tableau", label: "Tableau" },
              { value: "cartes", label: "Cartes" },
            ]}
            value={vue}
            onChange={setVue}
          />
        </Toolbar>

        {error ? (
          <EmptyState
            title="Impossible de charger les camions"
            description={error instanceof Error ? error.message : "Vérifiez votre connexion puis réessayez."}
            action={
              <Button type="button" variant="secondary" onClick={() => mutate()}>
                Réessayer
              </Button>
            }
          />
        ) : vue === "tableau" ? (
          <DataTable
            columns={columns}
            data={pageItems}
            loading={isLoading}
            onRowClick={ouvrir}
            emptyMessage={filtreActif ? "Aucun camion ne correspond aux filtres" : "Aucun camion enregistré"}
            emptyDescription={filtreActif ? "Modifiez la recherche ou les filtres." : undefined}
            emptyAction={
              !filtreActif && canEdit ? (
                <Button type="button" icon={<Plus className="size-4" />} onClick={() => setFormulaire({ camion: null })}>
                  Ajouter un camion
                </Button>
              ) : undefined
            }
          />
        ) : (
          <CartesCamions lignes={pageItems} loading={isLoading} onOpen={ouvrir} filtreActif={!!filtreActif} />
        )}

        {!error && filtres.length > 0 && <Pagination {...paginationProps} />}
      </TableCard>

      {formulaire && (
        <CamionFormModal
          camion={formulaire.camion}
          onClose={() => setFormulaire(null)}
          onSaved={(id) => {
            const creation = !formulaire.camion;
            setFormulaire(null);
            void mutate();
            if (creation) router.push(`/camions/${id}`);
          }}
        />
      )}

      {budgetOuvert && <BudgetFlotteModal camions={lignes} canEdit={canEdit} onClose={() => setBudgetOuvert(false)} />}
    </div>
  );
}

/* --------------------------------------------------------------------------
   Vue en cartes (lecture rapide sur téléphone)
   -------------------------------------------------------------------------- */
function CartesCamions({
  lignes,
  loading,
  onOpen,
  filtreActif,
}: {
  lignes: Ligne[];
  loading: boolean;
  onOpen: (c: CamionListItem) => void;
  filtreActif: boolean;
}) {
  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-44 w-full rounded-xl" />
        ))}
      </div>
    );
  }
  if (lignes.length === 0) {
    return (
      <EmptyState
        title={filtreActif ? "Aucun camion ne correspond aux filtres" : "Aucun camion enregistré"}
        description={filtreActif ? "Modifiez la recherche ou les filtres." : undefined}
      />
    );
  }
  return (
    <ul className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
      {lignes.map((c) => (
        <li key={c.id}>
          <Card
            role="link"
            tabIndex={0}
            onClick={() => onOpen(c)}
            onKeyDown={(e) => {
              if (e.key === "Enter") onOpen(c);
            }}
            className="h-full p-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/30"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <VehiculeVignette photo={c.photo} className="size-10" />
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 dark:text-slate-100">{c.immatriculation}</p>
                  {marqueModele(c) && (
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">{marqueModele(c)}</p>
                  )}
                </div>
              </div>
              <StatusBadge map={CAMION_STATUTS} value={c.statutAffiche} />
            </div>

            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500 dark:text-slate-400">Chauffeur</dt>
                <dd className="truncate text-right text-slate-800 dark:text-slate-200">
                  {nomComplet(c.chauffeur) || <span className="text-slate-400">Non affecté</span>}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500 dark:text-slate-400">Compteur</dt>
                <dd className="tabular text-slate-800 dark:text-slate-200">{km(c.kilometrageActuel)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500 dark:text-slate-400">Vidange</dt>
                <dd className="text-right">
                  <VidangeCellule camion={c} compact />
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-slate-500 dark:text-slate-400">Échéance</dt>
                <dd className="text-right [&>span]:items-end">
                  <EcheanceCellule camion={c} />
                </dd>
              </div>
            </dl>

            <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
              <p className="mb-1.5 text-xs text-slate-500 dark:text-slate-400">Budget annuel consommé</p>
              <BudgetCellule consomme={c.budgetConsomme} dotation={c.dotationAnnuelle} />
            </div>
          </Card>
        </li>
      ))}
    </ul>
  );
}

