"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { Fuel, Plus, RefreshCw } from "lucide-react";
import { Button, EmptyState, PageHeader, Tabs } from "@/components/ui";
import { useCanEdit } from "@/hooks/useRole";
import { fetcher } from "@/lib/fetcher";
import { nomComplet } from "@/lib/labels";
import { bornesPeriode, buildBudgets, buildRows, dansPeriode, prixReference } from "./compute";
import { BudgetsTab } from "./BudgetsTab";
import { CarburantStats } from "./CarburantStats";
import { ControlesTab } from "./ControlesTab";
import { DossierDrawer } from "./DossierDrawer";
import { DossiersTab, type DossierFilters } from "./DossiersTab";
import { MouvementModal } from "./MouvementModal";
import { RecuModal } from "./RecuModal";
import { TicketModal } from "./TicketModal";
import type { CamionFlotte, DossierCarburant, DossierRow, Parametres } from "./types";

type Onglet = "dossiers" | "camions" | "controles";

const normaliser = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

export function CarburantView() {
  const canEdit = useCanEdit();
  const [onglet, setOnglet] = useState<Onglet>("dossiers");
  const [filters, setFilters] = useState<DossierFilters>({ search: "", camionId: "", periode: "tout", statut: "tous" });
  const [openId, setOpenId] = useState<number | null>(null);
  const [mouvementFor, setMouvementFor] = useState<{ dossierId?: number } | null>(null);
  const [ticketOpen, setTicketOpen] = useState(false);
  const [recuFor, setRecuFor] = useState<{ dossierId: number; mouvementId: number } | null>(null);

  const dossiersQ = useSWR<DossierCarburant[]>("/api/carburant", fetcher);
  const camionsQ = useSWR<CamionFlotte[]>("/api/camions", fetcher);
  const parametresQ = useSWR<Parametres>("/api/parametres", fetcher);

  const dossiers = useMemo(() => (Array.isArray(dossiersQ.data) ? dossiersQ.data : []), [dossiersQ.data]);
  const camions = useMemo(
    () => (Array.isArray(camionsQ.data) ? [...camionsQ.data].sort((a, b) => a.immatriculation.localeCompare(b.immatriculation)) : []),
    [camionsQ.data]
  );
  const parametres = parametresQ.data && typeof parametresQ.data === "object" ? parametresQ.data : undefined;
  const loading = dossiersQ.isLoading;

  const allRows = useMemo(() => buildRows(dossiers, camions, parametres), [dossiers, camions, parametres]);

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
        return baseRows.filter((r) => r.anomalies.length > 0);
      default:
        return baseRows;
    }
  }, [baseRows, filters.statut]);

  const budgets = useMemo(() => buildBudgets(camions, allRows), [camions, allRows]);
  const nbAnomalies = periodRows.reduce((s, r) => s + r.anomalies.length, 0);
  const sansPrixReference = !!parametres && prixReference("Diesel", parametres) === null && prixReference("Super 91", parametres) === null;

  const openRow = openId !== null ? (allRows.find((r) => r.dossier.id === openId) ?? null) : null;
  const recuRow = recuFor ? allRows.find((r) => r.dossier.id === recuFor.dossierId) : undefined;
  const recuMouvement = recuRow?.dossier.mouvements.find((m) => m.id === recuFor?.mouvementId);

  const rafraichir = async () => {
    await Promise.all([dossiersQ.mutate(), camionsQ.mutate()]);
  };

  const ouvrir = (row: DossierRow) => setOpenId(row.dossier.id);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Carburant"
        description="Prévisions, dépenses et justificatifs par voyage, budget annuel par camion."
        actions={
          canEdit && (
            <>
              <Button type="button" variant="secondary" icon={<Fuel />} onClick={() => setTicketOpen(true)}>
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
            allRows={allRows}
            periodRows={periodRows}
            periode={filters.periode}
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
                { value: "controles", label: "Contrôles", count: nbAnomalies },
              ]}
            />

            {onglet === "dossiers" && (
              <DossiersTab
                rows={filteredRows}
                baseRows={baseRows}
                camions={camions}
                filters={filters}
                onFiltersChange={setFilters}
                onOpen={ouvrir}
                loading={loading}
              />
            )}
            {onglet === "camions" && (
              <BudgetsTab
                rows={budgets}
                loading={camionsQ.isLoading || loading}
                onSelectCamion={(id) => {
                  setFilters((f) => ({ ...f, camionId: String(id), statut: "tous" }));
                  setOnglet("dossiers");
                }}
              />
            )}
            {onglet === "controles" && (
              <ControlesTab rows={periodRows} loading={loading} onOpen={ouvrir} sansPrixReference={sansPrixReference} />
            )}
          </div>
        </>
      )}

      {openRow && !mouvementFor && !recuFor && (
        <DossierDrawer
          row={openRow}
          canEdit={canEdit}
          onClose={() => setOpenId(null)}
          onAddMouvement={(dossierId) => setMouvementFor({ dossierId })}
          onAddRecu={(row, mouvement) => setRecuFor({ dossierId: row.dossier.id, mouvementId: mouvement.id })}
        />
      )}

      {mouvementFor && (
        <MouvementModal
          rows={allRows}
          camions={camions}
          parametres={parametres}
          dossierId={mouvementFor.dossierId}
          onClose={() => setMouvementFor(null)}
          onSaved={() => void rafraichir()}
        />
      )}

      {ticketOpen && (
        <TicketModal
          camions={camions}
          parametres={parametres}
          onClose={() => setTicketOpen(false)}
          onSaved={(id) => {
            void rafraichir();
            setOpenId(id);
          }}
        />
      )}

      {recuFor && recuRow && recuMouvement && (
        <RecuModal
          dossierId={recuRow.dossier.id}
          reference={recuRow.reference}
          mouvement={recuMouvement}
          onClose={() => setRecuFor(null)}
          onSaved={() => void dossiersQ.mutate()}
        />
      )}
    </div>
  );
}
