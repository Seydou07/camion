"use client";

import React from "react";
import useSWR from "swr";
import { AlertTriangle, CalendarClock, Plus, Wallet, Wrench } from "lucide-react";
import { Button, ConfirmModal, PageHeader, StatCard, Tabs, useToast } from "@/components/ui";
import type { SelectOption } from "@/components/ui";
import { useCanEdit } from "@/hooks/useRole";
import { api } from "@/lib/api-client";
import { fetcher } from "@/lib/fetcher";
import { fcfa, fcfaCompact, km } from "@/lib/format";
import MaintenanceFormModal from "./MaintenanceFormModal";
import MaintenanceDetailModal from "./MaintenanceDetailModal";
import PlanificationFormModal from "./PlanificationFormModal";
import { PlanEntretienTab } from "./PlanEntretienTab";
import { ReparationsTab } from "./ReparationsTab";
import { AlertesTab } from "./AlertesTab";
import { coutEngage, enrichirPlan, estDuMois, trierPlan, type PlanLigne } from "./plan-utils";
import { DerniereRealisationModal, type PlanARenseigner } from "./DerniereRealisationModal";
import {
  libelleType,
  referenceReparation,
  type Alerte,
  type AlertesResponse,
  type CamionLite,
  type CarteCarburantLite,
  type MaintenancePlanifiee,
  type Reparation,
  type ReparationPrefill,
} from "./types";

type Onglet = "plan" | "reparations" | "alertes";

type Suppression = { kind: "reparation"; item: Reparation } | { kind: "plan"; item: PlanLigne };

const asArray = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

export function MaintenanceView() {
  const toast = useToast();
  const canEdit = useCanEdit();
  const [onglet, setOnglet] = React.useState<Onglet>("plan");

  const { data: repData, isLoading: repLoading, mutate: mutateRep } = useSWR<Reparation[]>("/api/reparations", fetcher);
  const { data: planData, isLoading: planLoading, mutate: mutatePlan } = useSWR<MaintenancePlanifiee[]>("/api/maintenances-planifiees", fetcher);
  const { data: alertesData, isLoading: alertesLoading, mutate: mutateAlertes } = useSWR<AlertesResponse>("/api/alertes", fetcher);
  const { data: camionsData, mutate: mutateCamions } = useSWR<CamionLite[]>("/api/camions", fetcher);
  const { data: cartesData } = useSWR<CarteCarburantLite[]>(canEdit ? "/api/cartes-carburant" : null, fetcher);

  const reparations = asArray<Reparation>(repData);
  const camions = asArray<CamionLite>(camionsData);
  const cartes = asArray<CarteCarburantLite>(cartesData);
  const alertes = asArray<Alerte>(alertesData?.alerts);
  const plan = React.useMemo(() => asArray<MaintenancePlanifiee>(planData).map(enrichirPlan).sort(trierPlan), [planData]);

  const camionOptions: SelectOption[] = React.useMemo(
    () =>
      [...camions]
        .sort((a, b) => a.immatriculation.localeCompare(b.immatriculation))
        .map((c) => ({ value: String(c.id), label: c.immatriculation })),
    [camions]
  );

  /* ------------------------------ Indicateurs ------------------------------ */
  const enRetard = plan.filter((l) => l.urgence === "en_retard").length;
  const aPrevoir = plan.filter((l) => l.urgence === "bientot").length;
  const aRenseigner = plan.filter((l) => l.urgence === "a_renseigner").length;
  const enCours = reparations.filter((r) => r.statut === "en_cours");
  const reparationsDuMois = reparations.filter((r) => estDuMois(r.date) && r.statut !== "annulee");
  const coutMois = reparationsDuMois.reduce((s, r) => s + coutEngage(r), 0);
  const nbAlertesCritiques = alertesData?.totalCritique ?? 0;

  /* ------------------------------- Fenêtres -------------------------------- */
  const [form, setForm] = React.useState<{ open: boolean; initial: Reparation | null; prefill?: ReparationPrefill }>({ open: false, initial: null });
  const [planForm, setPlanForm] = React.useState<{ open: boolean; initial: MaintenancePlanifiee | null }>({ open: false, initial: null });
  const [detail, setDetail] = React.useState<Reparation | null>(null);
  const [saisieDerniere, setSaisieDerniere] = React.useState<PlanARenseigner | null>(null);
  const [suppression, setSuppression] = React.useState<Suppression | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const rafraichir = () => {
    mutateRep();
    mutatePlan();
    mutateAlertes();
    mutateCamions();
  };

  const ouvrirNouvelle = (prefill?: ReparationPrefill) => setForm({ open: true, initial: null, prefill });
  const ouvrirModification = (r: Reparation) => {
    setDetail(null);
    setForm({ open: true, initial: r });
  };

  const realiser = (l: PlanLigne) =>
    ouvrirNouvelle({
      camionId: l.camionId,
      type: l.type,
      kilometrage: l.camion?.kilometrageActuel || l.kilometrageCible,
      description: `${libelleType(l.type)} planifiée${l.echeance?.kilometrageCible ? ` (échéance ${km(l.echeance.kilometrageCible)})` : ""}${
        l.description ? ` : ${l.description.split("\n")[0]}` : ""
      }`,
      maintenancePlanifieeId: l.id,
    });

  const saisirDerniere = (l: PlanLigne) =>
    setSaisieDerniere({
      id: l.id,
      type: l.type,
      frequenceKilometrage: l.frequenceKilometrage,
      frequenceJours: l.frequenceJours,
      kilometrageDernier: l.kilometrageDernier,
      derniereDate: l.derniereDate,
      immatriculation: l.camion?.immatriculation,
      kilometrageActuel: l.camion?.kilometrageActuel ?? 0,
    });

  /** Alerte d'entretien : saisie de la dernière réalisation ou réparation liée au plan. */
  const entretienDepuisAlerte = (a: Alerte) => {
    const ligne = a.maintenanceId ? plan.find((l) => l.id === a.maintenanceId) : undefined;
    if (ligne?.urgence === "a_renseigner") return saisirDerniere(ligne);
    if (ligne) return realiser(ligne);
    const c = camions.find((x) => x.id === a.camionId);
    ouvrirNouvelle({ camionId: a.camionId, type: "vidange", kilometrage: c?.kilometrageActuel ?? undefined, description: "Vidange moteur" });
  };

  const onReparationEnregistree = (saved?: Reparation) => {
    const prefill = form.prefill;
    const edition = !!form.initial;
    setForm({ open: false, initial: null });
    rafraichir();
    if (edition) toast.success("Réparation modifiée");
    else if (prefill && saved?.statut === "terminee")
      toast.success("Réparation enregistrée", "L'entretien planifié est clôturé et, s'il est périodique, le cycle suivant est programmé.");
    else toast.success("Réparation enregistrée");
  };

  const confirmerSuppression = async () => {
    if (!suppression) return;
    setDeleting(true);
    try {
      if (suppression.kind === "reparation") {
        await api.delete(`/api/reparations?id=${suppression.item.id}`);
        toast.success("Réparation supprimée", "Le budget du véhicule a été recalculé.");
        setDetail(null);
      } else {
        await api.delete(`/api/maintenances-planifiees/${suppression.item.id}`);
        toast.success("Planification supprimée");
      }
      rafraichir();
      setSuppression(null);
    } catch (err) {
      toast.error("Suppression impossible", err instanceof Error ? err.message : undefined);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Maintenance"
        description="Plan d'entretien de la flotte, historique des réparations et échéances réglementaires."
        actions={
          canEdit ? (
            <>
              <Button type="button" variant="secondary" icon={<CalendarClock />} onClick={() => setPlanForm({ open: true, initial: null })}>
                Planifier un entretien
              </Button>
              <Button type="button" icon={<Plus />} onClick={() => ouvrirNouvelle()}>
                Nouvelle réparation
              </Button>
            </>
          ) : undefined
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          title="Entretiens en retard"
          value={enRetard}
          tone={enRetard > 0 ? "danger" : "neutral"}
          icon={<AlertTriangle />}
          subtitle={enRetard > 0 ? "échéance km ou date dépassée" : "aucun retard"}
          loading={planLoading}
          onClick={() => setOnglet("plan")}
        />
        <StatCard
          title="Bientôt dus"
          value={aPrevoir}
          tone={aPrevoir > 0 ? "warning" : "neutral"}
          icon={<CalendarClock />}
          subtitle={aRenseigner > 0 ? `${aRenseigner} dernière${aRenseigner > 1 ? "s" : ""} réalisation${aRenseigner > 1 ? "s" : ""} à renseigner` : "dans le seuil d'alerte"}
          loading={planLoading}
          onClick={() => setOnglet("plan")}
        />
        <StatCard
          title="Réparations en cours"
          value={enCours.length}
          icon={<Wrench />}
          subtitle={enCours.length ? `${fcfaCompact(enCours.reduce((s, r) => s + r.cout, 0))} engagés` : "aucun camion immobilisé"}
          loading={repLoading}
          onClick={() => setOnglet("reparations")}
        />
        <StatCard
          title="Coût des réparations du mois"
          value={fcfaCompact(coutMois)}
          fullValue={fcfa(coutMois)}
          icon={<Wallet />}
          subtitle={`${reparationsDuMois.length} intervention${reparationsDuMois.length > 1 ? "s" : ""}`}
          loading={repLoading}
          onClick={() => setOnglet("reparations")}
        />
      </div>

      <div className="space-y-4">
        <Tabs<Onglet>
          value={onglet}
          onChange={setOnglet}
          tabs={[
            { value: "plan", label: "Plan d'entretien", count: enRetard + aPrevoir + aRenseigner || undefined },
            { value: "reparations", label: "Réparations", count: reparations.length || undefined },
            { value: "alertes", label: "Alertes", count: nbAlertesCritiques || alertes.length || undefined },
          ]}
        />

        {onglet === "plan" && (
          <PlanEntretienTab
            lignes={plan}
            loading={planLoading}
            canEdit={canEdit}
            camionOptions={camionOptions}
            onPlanifier={() => setPlanForm({ open: true, initial: null })}
            onRealiser={realiser}
            onSaisirDerniere={saisirDerniere}
            onModifier={(l) => setPlanForm({ open: true, initial: l })}
            onSupprimer={(l) => setSuppression({ kind: "plan", item: l })}
          />
        )}
        {onglet === "reparations" && (
          <ReparationsTab
            reparations={reparations}
            loading={repLoading}
            canEdit={canEdit}
            camionOptions={camionOptions}
            onNouvelle={() => ouvrirNouvelle()}
            onOuvrir={setDetail}
            onModifier={ouvrirModification}
            onSupprimer={(r) => setSuppression({ kind: "reparation", item: r })}
          />
        )}
        {onglet === "alertes" && (
          <AlertesTab alertes={alertes} loading={alertesLoading} canEdit={canEdit} onVidange={entretienDepuisAlerte} />
        )}
      </div>

      <MaintenanceFormModal
        isOpen={form.open}
        onClose={() => setForm({ open: false, initial: null })}
        onSuccess={onReparationEnregistree}
        initialData={form.initial}
        prefill={form.prefill}
        camions={camions}
        cartesCarburant={cartes}
      />

      <PlanificationFormModal
        isOpen={planForm.open}
        onClose={() => setPlanForm({ open: false, initial: null })}
        onSuccess={() => {
          toast.success(planForm.initial ? "Planification modifiée" : "Entretien planifié");
          setPlanForm({ open: false, initial: null });
          mutatePlan();
        }}
        initialData={planForm.initial}
        camions={camions}
      />

      <DerniereRealisationModal
        plan={saisieDerniere}
        onClose={() => setSaisieDerniere(null)}
        onSaved={() => {
          setSaisieDerniere(null);
          rafraichir();
        }}
      />

      <MaintenanceDetailModal
        isOpen={!!detail}
        onClose={() => setDetail(null)}
        reparation={detail}
        onEdit={canEdit ? ouvrirModification : undefined}
        onDelete={canEdit ? (r) => setSuppression({ kind: "reparation", item: r }) : undefined}
      />

      <ConfirmModal
        isOpen={!!suppression}
        onClose={() => setSuppression(null)}
        onConfirm={confirmerSuppression}
        loading={deleting}
        confirmLabel="Supprimer"
        title={suppression?.kind === "plan" ? "Supprimer cette planification ?" : "Supprimer cette réparation ?"}
        message={
          suppression?.kind === "reparation" ? (
            <>
              La réparation {referenceReparation(suppression.item)} du {suppression.item.camion?.immatriculation ?? "camion"} (
              {fcfa(suppression.item.cout)}) et ses pièces seront supprimées. Le budget du véhicule est recalculé et un
              éventuel débit de carte carburant est remboursé.
            </>
          ) : suppression?.kind === "plan" ? (
            <>
              Le plan {libelleType(suppression.item.type).toLowerCase()} de {suppression.item.camion?.immatriculation} ne sera plus
              suivi. Pour l&apos;interrompre en gardant l&apos;historique, préférez « Modifier » puis l&apos;état « Annulé ».
            </>
          ) : null
        }
      />
    </div>
  );
}
