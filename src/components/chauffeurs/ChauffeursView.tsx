"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { Download, IdCard, Pencil, Plus, Route, Trash2, UserCheck, Users, X } from "lucide-react";
import {
  Button,
  ConfirmModal,
  DataTable,
  PageHeader,
  Pagination,
  SearchInput,
  SegmentedControl,
  StatCard,
  TableCard,
  Tabs,
  Toolbar,
  usePagination,
  useToast,
} from "@/components/ui";
import type { Column } from "@/components/ui";
import { StatusBadge } from "@/components/common/StatusBadge";
import { useCanEdit, useIsAdmin } from "@/hooks/useRole";
import { api } from "@/lib/api-client";
import { fetcher } from "@/lib/fetcher";
import { date, echeance, toneEcheance } from "@/lib/format";
import { CHAUFFEUR_STATUTS } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { ChauffeurDrawer } from "./ChauffeurDrawer";
import { ChauffeurFormModal } from "./ChauffeurFormModal";
import type { CamionOption, Chauffeur, VoyageEnCours, VoyageResume } from "./types";
import { cnibAEcheance, exporterChauffeursCsv, nomChauffeur, telHref } from "./utils";

type Onglet = "titulaires" | "apprentis";
type FiltreStatut = "tous" | "actif" | "inactif";
type Focus = "aucun" | "en_voyage" | "cnib";

const FOCUS_LIBELLES: Record<Exclude<Focus, "aucun">, string> = {
  en_voyage: "En voyage",
  cnib: "CNIB expirée ou à renouveler sous 30 jours",
};

const toneTexte = {
  danger: "text-red-700 dark:text-red-400",
  warning: "text-amber-700 dark:text-amber-400",
  neutral: "text-slate-500 dark:text-slate-400",
} as const;

function normaliser(texte: string): string {
  return texte.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function ChauffeursView() {
  const toast = useToast();
  const canEdit = useCanEdit();
  const isAdmin = useIsAdmin();

  const { data, error, isLoading, mutate } = useSWR<Chauffeur[]>("/api/chauffeurs", fetcher);
  const { data: camionsData, mutate: mutateCamions } = useSWR<CamionOption[]>("/api/camions", fetcher);
  const { data: voyagesData } = useSWR<VoyageResume[]>("/api/voyages?statut=EN_COURS", fetcher);

  const chauffeurs = useMemo(() => (Array.isArray(data) ? data : []), [data]);
  const camions = Array.isArray(camionsData) ? camionsData : [];

  const [onglet, setOnglet] = useState<Onglet>("titulaires");
  const [recherche, setRecherche] = useState("");
  const [filtreStatut, setFiltreStatut] = useState<FiltreStatut>("tous");
  const [focus, setFocus] = useState<Focus>("aucun");

  const [selectionId, setSelectionId] = useState<number | null>(null);
  const [formulaire, setFormulaire] = useState<{ chauffeur: Chauffeur | null } | null>(null);
  const [aSupprimer, setASupprimer] = useState<Chauffeur | null>(null);
  const [suppression, setSuppression] = useState(false);

  // Voyages en cours par chauffeur (conducteur ou apprenti).
  const enVoyage = useMemo(() => {
    const map = new Map<number, VoyageEnCours>();
    for (const v of Array.isArray(voyagesData) ? voyagesData : []) {
      if (v.statut !== "EN_COURS") continue;
      const info = { id: v.id, numeroVoyage: v.numeroVoyage, destination: v.destination };
      if (v.chauffeur) map.set(v.chauffeur.id, info);
      for (const a of v.apprentis ?? []) map.set(a.id, info);
    }
    for (const c of chauffeurs) {
      const va = c.voyagesApprenti?.[0];
      if (va && !map.has(c.id)) map.set(c.id, { id: va.id, numeroVoyage: va.numeroVoyage });
    }
    return map;
  }, [voyagesData, chauffeurs]);

  const titulaires = useMemo(() => chauffeurs.filter((c) => !c.estApprenti), [chauffeurs]);
  const apprentis = useMemo(() => chauffeurs.filter((c) => c.estApprenti), [chauffeurs]);

  const stats = useMemo(() => {
    const cnib = chauffeurs.filter((c) => cnibAEcheance(c));
    return {
      actifs: chauffeurs.filter((c) => c.statut === "actif").length,
      enVoyage: chauffeurs.filter((c) => enVoyage.has(c.id)).length,
      apprentis: apprentis.length,
      apprentisLibres: apprentis.filter((a) => !a.titulaireId).length,
      cnib: cnib.length,
      cnibExpirees: cnib.filter((c) => toneEcheance(c.dateExpirationCnib) === "danger").length,
    };
  }, [chauffeurs, apprentis, enVoyage]);

  const lignes = useMemo(() => {
    const q = normaliser(recherche.trim());
    return (onglet === "titulaires" ? titulaires : apprentis).filter((c) => {
      if (filtreStatut !== "tous" && c.statut !== filtreStatut) return false;
      if (focus === "en_voyage" && !enVoyage.has(c.id)) return false;
      if (focus === "cnib" && !cnibAEcheance(c)) return false;
      if (!q) return true;
      const cible = [c.nom, c.prenom, c.telephone, c.numeroCnib, c.numeroPermis, c.camion?.immatriculation, c.titulaire?.nom]
        .filter(Boolean)
        .join(" ");
      const chiffres = q.replace(/\D/g, "");
      return normaliser(cible).includes(q) || (chiffres.length >= 3 && (c.telephone ?? "").replace(/\D/g, "").includes(chiffres));
    });
  }, [onglet, titulaires, apprentis, filtreStatut, focus, recherche, enVoyage]);

  const { pageItems, paginationProps } = usePagination(lignes, 20, [onglet, filtreStatut, focus, recherche]);

  const selection = selectionId !== null ? chauffeurs.find((c) => c.id === selectionId) : undefined;

  const rafraichir = () => {
    void mutate();
    void mutateCamions();
  };

  async function confirmerSuppression() {
    if (!aSupprimer) return;
    setSuppression(true);
    try {
      await api.delete(`/api/chauffeurs/${aSupprimer.id}`);
      toast.success("Chauffeur supprimé", nomChauffeur(aSupprimer));
      if (selectionId === aSupprimer.id) setSelectionId(null);
      setASupprimer(null);
      rafraichir();
    } catch (err) {
      toast.error("Suppression impossible", err instanceof Error ? err.message : undefined);
    } finally {
      setSuppression(false);
    }
  }

  function basculerFocus(valeur: Exclude<Focus, "aucun">) {
    setFocus((f) => (f === valeur ? "aucun" : valeur));
  }

  /* ----------------------------------------------------------------------
     Colonnes
     ---------------------------------------------------------------------- */
  const colonneNom: Column<Chauffeur> = {
    key: "nom",
    header: "Nom",
    render: (c) => <span className="font-medium text-slate-900 dark:text-slate-100">{nomChauffeur(c)}</span>,
  };
  const colonneTelephone: Column<Chauffeur> = {
    key: "telephone",
    header: "Téléphone",
    render: (c) =>
      c.telephone ? (
        <a
          href={telHref(c.telephone)}
          onClick={(e) => e.stopPropagation()}
          className="tabular whitespace-nowrap text-brand-700 hover:underline dark:text-brand-300"
        >
          {c.telephone}
        </a>
      ) : (
        <span className="text-slate-400">—</span>
      ),
  };
  const colonneStatut: Column<Chauffeur> = {
    key: "statut",
    header: "Statut",
    render: (c) => <StatusBadge map={CHAUFFEUR_STATUTS} value={c.statut} />,
  };
  const colonneCnib: Column<Chauffeur> = {
    key: "cnib",
    header: "CNIB",
    hideBelow: "md",
    render: (c) => {
      const tone = toneEcheance(c.dateExpirationCnib);
      return (
        <div className="leading-tight">
          <span className="block text-slate-700 dark:text-slate-300">{c.numeroCnib || "—"}</span>
          {c.dateExpirationCnib && (
            <span className={cn("tabular text-xs", toneTexte[tone])} title={`Expire le ${date(c.dateExpirationCnib)}`}>
              {tone === "danger" ? "Expirée " : "Expire "}
              {echeance(c.dateExpirationCnib)}
            </span>
          )}
        </div>
      );
    },
  };
  const colonnePermis: Column<Chauffeur> = {
    key: "permis",
    header: "Permis",
    hideBelow: "lg",
    render: (c) => c.numeroPermis || <span className="text-slate-400">—</span>,
  };
  const colonneVoyage: Column<Chauffeur> = {
    key: "voyage",
    header: "Voyage",
    hideBelow: "sm",
    render: (c) => {
      const v = enVoyage.get(c.id);
      return v ? (
        <span className="whitespace-nowrap text-sky-700 dark:text-sky-300" title={v.destination ? `Vers ${v.destination}` : undefined}>
          En route · {v.numeroVoyage}
        </span>
      ) : (
        <span className="text-slate-400">Disponible</span>
      );
    },
  };
  const colonneActions: Column<Chauffeur> = {
    key: "actions",
    header: <span className="sr-only">Actions</span>,
    align: "right",
    render: (c) => (
      <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
        {canEdit && (
          <Button type="button" variant="ghost" size="icon" aria-label={`Modifier ${nomChauffeur(c)}`} title="Modifier" onClick={() => setFormulaire({ chauffeur: c })}>
            <Pencil />
          </Button>
        )}
        {isAdmin && (
          <Button type="button" variant="ghost" size="icon" aria-label={`Supprimer ${nomChauffeur(c)}`} title="Supprimer" onClick={() => setASupprimer(c)}>
            <Trash2 />
          </Button>
        )}
      </div>
    ),
  };

  const colonnesTitulaires: Column<Chauffeur>[] = [
    colonneNom,
    colonneTelephone,
    {
      key: "camion",
      header: "Camion",
      render: (c) => (c.camion ? <span className="whitespace-nowrap">{c.camion.immatriculation}</span> : <span className="text-slate-400">Aucun</span>),
    },
    colonneStatut,
    colonneCnib,
    colonnePermis,
    {
      key: "apprentis",
      header: "Apprentis",
      align: "right",
      hideBelow: "lg",
      render: (c) => (
        <span className="tabular" title={c.apprentis.map((a) => nomChauffeur(a)).join(", ") || undefined}>
          {c.apprentis.length || <span className="text-slate-400">0</span>}
        </span>
      ),
    },
    colonneVoyage,
    ...(canEdit || isAdmin ? [colonneActions] : []),
  ];

  const colonnesApprentis: Column<Chauffeur>[] = [
    colonneNom,
    colonneTelephone,
    {
      key: "titulaire",
      header: "Titulaire",
      render: (c) =>
        c.titulaire ? (
          <span className="whitespace-nowrap">{nomChauffeur(c.titulaire)}</span>
        ) : (
          <span className="text-amber-700 dark:text-amber-400">Non rattaché</span>
        ),
    },
    colonneStatut,
    colonneCnib,
    colonnePermis,
    colonneVoyage,
    ...(canEdit || isAdmin ? [colonneActions] : []),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Chauffeurs"
        description="Titulaires, apprentis, pièces d'identité et affectations."
        actions={
          <>
            <Button
              type="button"
              variant="secondary"
              icon={<Download />}
              onClick={() => exporterChauffeursCsv(lignes, enVoyage)}
              disabled={lignes.length === 0}
            >
              Exporter
            </Button>
            {canEdit && (
              <Button type="button" icon={<Plus />} onClick={() => setFormulaire({ chauffeur: null })}>
                {onglet === "apprentis" ? "Nouvel apprenti" : "Nouveau chauffeur"}
              </Button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          title="Actifs"
          value={stats.actifs}
          subtitle={`sur ${chauffeurs.length} enregistrés`}
          icon={<UserCheck />}
          loading={isLoading}
        />
        <StatCard
          title="En voyage"
          value={stats.enVoyage}
          subtitle={focus === "en_voyage" ? "Filtre appliqué" : "Voir la liste"}
          icon={<Route />}
          tone={stats.enVoyage > 0 ? "brand" : "neutral"}
          onClick={() => basculerFocus("en_voyage")}
          loading={isLoading}
          className={cn(focus === "en_voyage" && "border-brand-600 dark:border-brand-500")}
        />
        <StatCard
          title="Apprentis"
          value={stats.apprentis}
          subtitle={stats.apprentisLibres > 0 ? `${stats.apprentisLibres} sans titulaire` : "Tous rattachés"}
          icon={<Users />}
          onClick={() => setOnglet("apprentis")}
          loading={isLoading}
        />
        <StatCard
          title="CNIB à renouveler"
          value={stats.cnib}
          subtitle={stats.cnibExpirees > 0 ? `dont ${stats.cnibExpirees} expirée${stats.cnibExpirees > 1 ? "s" : ""}` : "Sous 30 jours"}
          icon={<IdCard />}
          tone={stats.cnibExpirees > 0 ? "danger" : stats.cnib > 0 ? "warning" : "neutral"}
          onClick={() => basculerFocus("cnib")}
          loading={isLoading}
          className={cn(focus === "cnib" && "border-brand-600 dark:border-brand-500")}
        />
      </div>

      <TableCard>
        <Tabs<Onglet>
          className="px-4 pt-3"
          tabs={[
            { value: "titulaires", label: "Titulaires", count: titulaires.length },
            { value: "apprentis", label: "Apprentis", count: apprentis.length },
          ]}
          value={onglet}
          onChange={setOnglet}
        />
        <Toolbar>
          <SearchInput
            value={recherche}
            onChange={setRecherche}
            placeholder="Nom, téléphone, CNIB, camion"
            className="sm:max-w-xs"
          />
          <SegmentedControl<FiltreStatut>
            options={[
              { value: "tous", label: "Tous" },
              { value: "actif", label: "Actifs" },
              { value: "inactif", label: "Inactifs" },
            ]}
            value={filtreStatut}
            onChange={setFiltreStatut}
          />
          {focus !== "aucun" && (
            <button
              type="button"
              onClick={() => setFocus("aucun")}
              className="inline-flex self-start items-center gap-1.5 rounded-md bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-800 ring-1 ring-inset ring-brand-200 hover:bg-brand-100 dark:bg-brand-950 dark:text-brand-300 dark:ring-brand-900"
            >
              {FOCUS_LIBELLES[focus]}
              <X className="size-3.5" aria-label="Retirer le filtre" />
            </button>
          )}
        </Toolbar>
        <DataTable<Chauffeur>
          columns={onglet === "titulaires" ? colonnesTitulaires : colonnesApprentis}
          data={pageItems}
          loading={isLoading}
          onRowClick={(c) => setSelectionId(c.id)}
          emptyMessage={
            error
              ? "Impossible de charger les chauffeurs"
              : recherche || filtreStatut !== "tous" || focus !== "aucun"
                ? "Aucun chauffeur ne correspond aux filtres"
                : onglet === "apprentis"
                  ? "Aucun apprenti enregistré"
                  : "Aucun chauffeur enregistré"
          }
          emptyDescription={error ? (error instanceof Error ? error.message : undefined) : undefined}
          emptyAction={
            error ? (
              <Button type="button" variant="secondary" onClick={() => void mutate()}>
                Réessayer
              </Button>
            ) : undefined
          }
        />
        <Pagination {...paginationProps} />
      </TableCard>

      {selection && (
        <ChauffeurDrawer
          key={selection.id}
          chauffeur={selection}
          chauffeurs={chauffeurs}
          voyageEnCours={enVoyage.get(selection.id)}
          canEdit={canEdit}
          canDelete={isAdmin}
          onClose={() => setSelectionId(null)}
          onEdit={() => setFormulaire({ chauffeur: selection })}
          onDelete={() => setASupprimer(selection)}
          onSelect={setSelectionId}
        />
      )}

      {formulaire && (
        <ChauffeurFormModal
          key={formulaire.chauffeur?.id ?? "nouveau"}
          chauffeur={formulaire.chauffeur}
          roleInitial={onglet === "apprentis" ? "apprenti" : "titulaire"}
          chauffeurs={chauffeurs}
          camions={camions}
          onClose={() => setFormulaire(null)}
          onSaved={rafraichir}
        />
      )}

      <ConfirmModal
        isOpen={aSupprimer !== null}
        onClose={() => !suppression && setASupprimer(null)}
        onConfirm={confirmerSuppression}
        loading={suppression}
        title="Supprimer ce chauffeur ?"
        confirmLabel="Supprimer définitivement"
        message={
          aSupprimer && (
            <>
              <p>
                <span className="font-medium text-slate-900 dark:text-slate-100">{nomChauffeur(aSupprimer)}</span> sera retiré de la
                liste.
                {aSupprimer.camion ? ` Le camion ${aSupprimer.camion.immatriculation} sera libéré.` : ""}
                {aSupprimer.apprentis.length > 0
                  ? ` ${aSupprimer.apprentis.length} apprenti${aSupprimer.apprentis.length > 1 ? "s" : ""} perdront leur titulaire.`
                  : ""}
              </p>
              <p className="mt-2">
                Un chauffeur ayant déjà effectué des voyages ne peut pas être supprimé : passez-le plutôt au statut « Inactif ».
              </p>
            </>
          )
        }
      />
    </div>
  );
}
