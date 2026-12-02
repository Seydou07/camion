"use client";

import { useMemo, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Fuel, Plus, RefreshCw } from "lucide-react";
import { Button, EmptyState, PageHeader, Tabs } from "@/components/ui";
import { useCanEdit } from "@/hooks/useRole";
import { fetcher } from "@/lib/fetcher";
import { nomComplet } from "@/lib/labels";
import { bornesPeriode, buildRows, dansPeriode, prixReference } from "./compute";
import { CamionsTab } from "./CamionsTab";
import { CarburantStats } from "./CarburantStats";
import { CartesTab, CLE_CARTES } from "./CartesTab";
import { ControlesTab } from "./ControlesTab";
import { DossierDrawer } from "./DossierDrawer";
import { DossiersTab, type DossierFilters } from "./DossiersTab";
import { JournalCamionDrawer } from "./JournalCamionDrawer";
import { MouvementModal } from "./MouvementModal";
import { RecuModal } from "./RecuModal";
import { TicketModal } from "./TicketModal";
import type { AnalyseResponse, CamionFlotte, ControlesResponse, DossierCarburant, DossierRow, MouvementCarburant, Parametres } from "./types";

type Onglet = "dossiers" | "camions" | "controles" | "cartes";

const normaliser = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

export function CarburantView() {
  const canEdit = useCanEdit();
  const { mutate: mutateGlobal } = useSWRConfig();
  const [onglet, setOnglet] = useState<Onglet>("dossiers");
  const [filters, setFilters] = useState<DossierFilters>({ search: "", camionId: "", periode: "tout", statut: "tous" });
  const [openId, setOpenId] = useState<number | null>(null);
  const [journalId, setJournalId] = useState<number | null>(null);
  const [mouvementFor, setMouvementFor] = useState<{ dossierId?: number; mouvement?: MouvementCarburant } | null>(null);
  const [ticketFor, setTicketFor] = useState<{ camionId?: number } | null>(null);
  const [recuFor, setRecuFor] = useState<{ dossierId: number; mouvementId: number } | null>(null);

  const dossiersQ = useSWR<DossierCarburant[]>("/api/carburant", fetcher);
  const camionsQ = useSWR<CamionFlotte[]>("/api/camions", fetcher);
  const parametresQ = useSWR<Parametres>("/api/parametres", fetcher);
  const controlesQ = useSWR<ControlesResponse>("/api/carburant/controles", fetcher);
  const analyseQ = useSWR<AnalyseResponse>("/api/carburant/analyse", fetcher);

  const dossiers = useMemo(() => (Array.isArray(dossiersQ.data) ? dossiersQ.data : []), [dossiersQ.data]);
  const camions = useMemo(
    () => (Array.isArray(camionsQ.data) ? [...camionsQ.data].sort((a, b) => a.immatriculation.localeCompare(b.immatriculation)) : []),
    [camionsQ.data]
  );
  const parametres = parametresQ.data && typeof parametresQ.data === "object" ? parametresQ.data : undefined;
  const loading = dossiersQ.isLoading;

  const allRows = useMemo(() => buildRows(dossiers, controlesQ.data?.anomalies), [dossiers, controlesQ.data]);

  const periodRows = useMemo(() => {
    const bornes = bornesPeriode(filters.periode);
    return allRows.filter(
      (r) => (!filters.camionId || String(r.dossier.camionId) === filters.camionId) && dansPeriode(r.dateRef, bornes)
    );
  }, [allRows, filters.camionId, filters.periode]);

  const baseRows = useMemo(() => {
    const q = normaliser(filters.search.trim());
    if (!q) return periodRows;
    return periodRows.filter((r) =>
      normaliser(
        [r.reference, r.dossier.voyage?.destination, r.dossier.camion?.immatriculation, nomComplet(r.dossier.chauffeur)].filter(Boolean).join(" ")
      ).includes(q)
    );
  }, [periodRows, filters.search]);

  const filteredRows = useMemo(() => {
    switch (filters.statut) {
      case "EN_COURS":
        return baseRows.filter((r) => r.dossier.statut === "EN_COURS");
      case "CLOTURE":
        return baseRows.filter((r) => r.dossier.statut !== "EN_COURS");
      case "a_controler":
        return baseRows.filter((r) => r.anomalies.some((a) => a.gravite !== "info"));
      default:
        return baseRows;
    }
  }, [baseRows, filters.statut]);

  const analyseCamions = useMemo(() => analyseQ.data?.camions ?? [], [analyseQ.data]);
  const nbCritiques = controlesQ.data?.resume.critique ?? 0;
  const sansPrixReference = !!parametres && prixReference("Diesel", parametres) === null && prixReference("Super 91", parametres) === null;

  const openRow = openId !== null ? (allRows.find((r) => r.dossier.id === openId) ?? null) : null;
  const recuRow = recuFor ? allRows.find((r) => r.dossier.id === recuFor.dossierId) : undefined;
  const recuMouvement = recuRow?.dossier.mouvements.find((m) => m.id === recuFor?.mouvementId);
  const journalCamion = journalId !== null ? camions.find((c) => c.id === journalId) : undefined;

  // Après une saisie : dossiers, compteurs, budgets, contrôles, journaux et cartes.
  const rafraichir = async () => {
    await Promise.all([
      dossiersQ.mutate(),
      camionsQ.mutate(),
      mutateGlobal((key) => typeof key === "string" && (key.startsWith("/api/carburant/") || key === CLE_CARTES || key.startsWith("/api/cartes-carburant"))),
    ]);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Carburant"
        description="Pleins, consommation réelle, contrôles anti-fraude et cartes carburant."
        actions={
          canEdit && (
            <>
              <Button type="button" variant="secondary" icon={<Fuel />} onClick={() => setTicketFor({})}>
                Plein hors voyage
              </Button>
              <Button type="button" icon={<Plus />} onClick={() => setMouvementFor({})} disabled={dossiers.length === 0}>
                Nouveau mouvement
              </Button>
            </>
          )
        }
      />

      {dossiersQ.error && !dossiersQ.data ? (
        <EmptyState
          title="Les dossiers carburant n'ont pas pu être chargés"
          description={dossiersQ.error instanceof Error ? dossiersQ.error.message : "Vérifiez votre connexion puis réessayez."}
          action={
            <Button type="button" variant="secondary" icon={<RefreshCw />} onClick={() => dossiersQ.mutate()}>
              Réessayer
            </Button>
          }
        />
      ) : (
        <>
          <CarburantStats
            dossiers={dossiers}
            analyse={analyseQ.data}
            anomalies={controlesQ.data?.anomalies}
            loading={loading}
            onShowControles={() => setOnglet("controles")}
          />

          <div className="space-y-4">
            <Tabs
              value={onglet}
              onChange={setOnglet}
              tabs={[
                { value: "dossiers", label: "Dossiers", count: filteredRows.length },
                { value: "camions", label: "Par camion", count: camions.length },
                { value: "controles", label: "Contrôles", count: nbCritiques || undefined },
                { value: "cartes", label: "Cartes" },
              ]}
            />

            {onglet === "dossiers" && (
              <DossiersTab
                rows={filteredRows}
                baseRows={baseRows}
                camions={camions}
                filters={filters}
                onFiltersChange={setFilters}
                onOpen={(row: DossierRow) => setOpenId(row.dossier.id)}
                loading={loading}
              />
            )}
            {onglet === "camions" && (
              <CamionsTab rows={analyseCamions} seuils={analyseQ.data?.seuils} loading={analyseQ.isLoading} onSelectCamion={setJournalId} />
            )}
            {onglet === "controles" && <ControlesTab camions={camions} onOpen={setOpenId} sansPrixReference={sansPrixReference} />}
            {onglet === "cartes" && <CartesTab canEdit={canEdit} />}
          </div>
        </>
      )}

      {journalCamion && openId === null && !ticketFor && (
        <JournalCamionDrawer
          camion={journalCamion}
          canEdit={canEdit}
          onClose={() => setJournalId(null)}
          onOpenDossier={setOpenId}
          onAddPlein={(camionId) => setTicketFor({ camionId })}
        />
      )}

      {openRow && !mouvementFor && !recuFor && (
        <DossierDrawer
          row={openRow}
          canEdit={canEdit}
          onClose={() => setOpenId(null)}
          onAddMouvement={(dossierId) => setMouvementFor({ dossierId })}
          onEditMouvement={(mouvement) => setMouvementFor({ dossierId: mouvement.carburantId, mouvement })}
          onAddRecu={(row, mouvement) => setRecuFor({ dossierId: row.dossier.id, mouvementId: mouvement.id })}
          onChanged={() => void rafraichir()}
        />
      )}

      {mouvementFor && (
        <MouvementModal
          rows={allRows}
          camions={camions}
          parametres={parametres}
          dossierId={mouvementFor.dossierId}
          mouvement={mouvementFor.mouvement}
          onClose={() => setMouvementFor(null)}
          onSaved={() => void rafraichir()}
        />
      )}

      {ticketFor && (
        <TicketModal
          camions={camions}
          parametres={parametres}
          camionId={ticketFor.camionId}
          onClose={() => setTicketFor(null)}
          onSaved={(id) => {
            void rafraichir();
            if (!ticketFor.camionId) setOpenId(id);
          }}
        />
      )}

      {recuFor && recuRow && recuMouvement && (
        <RecuModal
          dossierId={recuRow.dossier.id}
          reference={recuRow.reference}
          mouvement={recuMouvement}
          onClose={() => setRecuFor(null)}
          onSaved={() => void rafraichir()}
        />
      )}
    </div>
  );
}
