"use client";

import React from "react";
import { Button, Input, Modal, Select, Textarea, useToast } from "@/components/ui";
import type { SelectOption } from "@/components/ui";
import { api } from "@/lib/api-client";
import { km as formatKm, toDateInput } from "@/lib/format";
import { TYPES_REPARATION } from "@/lib/labels";
import { estActive } from "./plan-utils";
import { libelleType, type CamionLite, type MaintenancePlanifiee } from "./types";

interface PlanificationFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  initialData?: MaintenancePlanifiee | null;
  camions: CamionLite[];
}

interface FormState {
  camionId: string;
  type: string;
  frequenceKilometrage: string;
  frequenceJours: string;
  kilometrageDernier: string;
  derniereDate: string;
  kilometrageCible: string;
  dateLimite: string;
  description: string;
  actif: string;
}

type Errors = Partial<Record<keyof FormState, string>>;

const FORM_ID = "form-planification";

const estFutur = (d: string) => new Date(d).getTime() > Date.now();

const FREQUENCES_SUGGEREES: Record<string, number> = { vidange: 10000, pneus: 60000, freinage: 30000 };

/** Consignes du plan, sans les traces automatiques « Réalisé le … ». */
const consignes = (d: string | null | undefined) =>
  (d ?? "")
    .split("\n")
    .filter((l) => !l.startsWith("Réalisé le "))
    .join("\n");

export default function PlanificationFormModal(props: PlanificationFormModalProps) {
  if (!props.isOpen) return null;
  return <PlanificationForm {...props} />;
}

function PlanificationForm({ onClose, onSuccess, initialData, camions }: PlanificationFormModalProps) {
  const toast = useToast();
  const isEdit = !!initialData;
  const [form, setForm] = React.useState<FormState>(() =>
    initialData
      ? {
          camionId: String(initialData.camionId),
          type: initialData.type,
          frequenceKilometrage: initialData.frequenceKilometrage ? String(initialData.frequenceKilometrage) : "",
          frequenceJours: initialData.frequenceJours ? String(initialData.frequenceJours) : "",
          kilometrageDernier: initialData.kilometrageDernier > 0 ? String(initialData.kilometrageDernier) : "",
          derniereDate: toDateInput(initialData.derniereDate),
          kilometrageCible: !initialData.frequenceKilometrage && initialData.kilometrageCible > 0 ? String(initialData.kilometrageCible) : "",
          dateLimite: !initialData.frequenceJours ? toDateInput(initialData.dateLimite) : "",
          description: consignes(initialData.description),
          actif: estActive(initialData.statut) ? "oui" : initialData.statut,
        }
      : {
          camionId: "",
          type: "vidange",
          frequenceKilometrage: String(FREQUENCES_SUGGEREES.vidange),
          frequenceJours: "",
          kilometrageDernier: "",
          derniereDate: "",
          kilometrageCible: "",
          dateLimite: "",
          description: "",
          actif: "oui",
        }
  );
  const [errors, setErrors] = React.useState<Errors>({});
  const [submitting, setSubmitting] = React.useState(false);

  const set = (field: keyof FormState, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const camion = camions.find((c) => String(c.id) === form.camionId);
  const kmCamion = camion?.kilometrageActuel ?? null;
  const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(/\s/g, "")));
  const freqKm = num(form.frequenceKilometrage);
  const freqJours = num(form.frequenceJours);
  const dernierSaisi = num(form.kilometrageDernier);
  // Sans saisie, le suivi démarre au compteur actuel (création) ou garde la valeur existante.
  const dernier = dernierSaisi ?? (isEdit ? initialData!.kilometrageDernier : (kmCamion ?? 0));
  const prochaineKm = freqKm && freqKm > 0 ? dernier + freqKm : null;

  const onTypeChange = (value: string) => {
    setForm((prev) => ({
      ...prev,
      type: value,
      frequenceKilometrage: prev.frequenceKilometrage || (FREQUENCES_SUGGEREES[value] ? String(FREQUENCES_SUGGEREES[value]) : ""),
    }));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const e: Errors = {};
    const entier = (v: number | null) => v === null || (Number.isInteger(v) && v >= 0);
    if (!form.camionId) e.camionId = "Choisissez le camion.";
    if (!form.type) e.type = "Choisissez le type d'entretien.";
    if (!entier(freqKm) || freqKm === 0) e.frequenceKilometrage = "Nombre entier positif.";
    if (!entier(freqJours) || freqJours === 0) e.frequenceJours = "Nombre entier de jours.";
    if (!entier(dernierSaisi)) e.kilometrageDernier = "Nombre entier positif.";
    else if (dernierSaisi !== null && kmCamion !== null && dernierSaisi > kmCamion)
      e.kilometrageDernier = `Ne peut pas dépasser le compteur (${formatKm(kmCamion)}).`;
    if (form.derniereDate && estFutur(form.derniereDate)) e.derniereDate = "Date dans le futur.";
    const cible = num(form.kilometrageCible);
    if (!freqKm && !freqJours && !cible && !form.dateLimite)
      e.frequenceKilometrage = "Indiquez un intervalle (km ou jours), ou une échéance ponctuelle.";
    if (!freqKm && cible !== null && cible <= dernier) e.kilometrageCible = "L'échéance doit dépasser la dernière réalisation.";
    if (Object.keys(e).length) {
      setErrors(e);
      return;
    }
    setSubmitting(true);
    const payload: Record<string, unknown> = {
      camionId: Number(form.camionId),
      type: form.type,
      frequenceKilometrage: freqKm,
      frequenceJours: freqJours,
      derniereDate: form.derniereDate || null,
      kilometrageCible: freqKm ? null : cible,
      dateLimite: freqJours ? null : form.dateLimite || null,
      description: form.description.trim() || null,
    };
    if (dernierSaisi !== null) payload.kilometrageDernier = dernierSaisi;
    if (isEdit) payload.statut = form.actif === "oui" ? "planifie" : form.actif;
    try {
      if (isEdit) await api.put(`/api/maintenances-planifiees/${initialData!.id}`, payload);
      else await api.post("/api/maintenances-planifiees", payload);
      onSuccess();
    } catch (err) {
      toast.error("Enregistrement impossible", err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const camionOptions: SelectOption[] = camions.map((c) => ({
    value: String(c.id),
    label: c.immatriculation,
    description: typeof c.kilometrageActuel === "number" ? `Compteur : ${formatKm(c.kilometrageActuel)}` : undefined,
  }));
  const typeOptions: SelectOption[] = Object.entries(TYPES_REPARATION)
    .filter(([value]) => value !== "panne_route")
    .map(([value, label]) => ({ value, label }));
  if (form.type && !typeOptions.some((o) => o.value === form.type)) typeOptions.push({ value: form.type, label: libelleType(form.type) });

  return (
    <Modal
      isOpen
      onClose={onClose}
      preventClose={submitting}
      size="lg"
      title={isEdit ? `Modifier le plan ${libelleType(initialData!.type).toLowerCase()}` : "Planifier un entretien"}
      description="L'échéance est atteinte au premier des deux termes : kilomètres ou jours depuis la dernière réalisation."
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={submitting}>
            {isEdit ? "Enregistrer les modifications" : "Planifier"}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={handleSubmit} noValidate className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Select
          label="Camion *"
          placeholder="Choisir un camion"
          value={form.camionId}
          onChange={(v) => set("camionId", v)}
          options={camionOptions}
          error={errors.camionId}
          disabled={isEdit}
        />
        <Select label="Type d'entretien *" value={form.type} onChange={onTypeChange} options={typeOptions} error={errors.type} />
        <Input
          label="Intervalle en kilomètres"
          type="number"
          inputMode="numeric"
          min={1}
          suffix="km"
          value={form.frequenceKilometrage}
          onChange={(e) => set("frequenceKilometrage", e.target.value)}
          error={errors.frequenceKilometrage}
          hint={prochaineKm !== null ? `Prochaine échéance : ${formatKm(prochaineKm)}` : "Le cycle suivant est programmé à chaque réalisation."}
        />
        <Input
          label="Intervalle en jours"
          type="number"
          inputMode="numeric"
          min={1}
          suffix="jours"
          value={form.frequenceJours}
          onChange={(e) => set("frequenceJours", e.target.value)}
          error={errors.frequenceJours}
          hint="Facultatif. Ex. 180 pour une vidange au moins tous les six mois."
        />
        <Input
          label="Dernière réalisation"
          type="number"
          inputMode="numeric"
          min={0}
          suffix="km"
          value={form.kilometrageDernier}
          placeholder={!isEdit && kmCamion !== null ? String(kmCamion) : undefined}
          onChange={(e) => set("kilometrageDernier", e.target.value)}
          error={errors.kilometrageDernier}
          hint={kmCamion !== null ? `Compteur actuel : ${formatKm(kmCamion)}${!isEdit ? " (valeur par défaut)" : ""}` : undefined}
        />
        <Input
          label="Date de la dernière réalisation"
          type="date"
          value={form.derniereDate}
          max={toDateInput(new Date())}
          onChange={(e) => set("derniereDate", e.target.value)}
          error={errors.derniereDate}
        />
        {!freqKm && (
          <Input
            label="Échéance ponctuelle"
            type="number"
            inputMode="numeric"
            min={0}
            suffix="km"
            value={form.kilometrageCible}
            onChange={(e) => set("kilometrageCible", e.target.value)}
            error={errors.kilometrageCible}
            hint="Pour un entretien unique, sans intervalle."
          />
        )}
        {!freqJours && (
          <Input
            label="Date limite"
            type="date"
            value={form.dateLimite}
            onChange={(e) => set("dateLimite", e.target.value)}
            hint="Facultative"
          />
        )}
        {isEdit && (
          <Select
            label="État"
            value={form.actif}
            onChange={(v) => set("actif", v)}
            options={[
              { value: "oui", label: "Actif" },
              { value: "realise", label: "Réalisé (sans réparation enregistrée)" },
              { value: "annule", label: "Annulé" },
            ]}
          />
        )}
        <div className="sm:col-span-2">
          <Textarea
            label="Consignes"
            value={form.description}
            onChange={(e) => set("description", e.target.value)}
            rows={2}
            placeholder="Ex. huile 15W40, contrôler les plaquettes"
            maxLength={5000}
          />
        </div>
      </form>
    </Modal>
  );
}
