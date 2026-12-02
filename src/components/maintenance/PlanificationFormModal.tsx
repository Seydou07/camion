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
  kilometrageDernier: string;
  frequenceKilometrage: string;
  kilometrageCible: string;
  dateLimite: string;
  description: string;
  actif: string;
}

type Errors = Partial<Record<keyof FormState, string>>;

const FORM_ID = "form-planification";

const FREQUENCES_SUGGEREES: Record<string, number> = { vidange: 10000, pneus: 60000, freinage: 30000 };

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
          kilometrageDernier: String(initialData.kilometrageDernier ?? ""),
          frequenceKilometrage: initialData.frequenceKilometrage ? String(initialData.frequenceKilometrage) : "",
          kilometrageCible: String(initialData.kilometrageCible),
          dateLimite: toDateInput(initialData.dateLimite),
          description: initialData.description ?? "",
          actif: estActive(initialData.statut) ? "oui" : initialData.statut,
        }
      : {
          camionId: "",
          type: "vidange",
          kilometrageDernier: "",
          frequenceKilometrage: String(FREQUENCES_SUGGEREES.vidange),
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
  const dernier = Number(form.kilometrageDernier) || 0;
  const frequence = Number(form.frequenceKilometrage) || 0;
  const cibleCalculee = frequence > 0 ? dernier + frequence : null;
  const cible = form.kilometrageCible ? Number(form.kilometrageCible) : cibleCalculee;

  const onCamionChange = (value: string) => {
    const c = camions.find((x) => String(x.id) === value);
    setForm((prev) => ({
      ...prev,
      camionId: value,
      kilometrageDernier: prev.kilometrageDernier || (c?.kilometrageActuel ? String(c.kilometrageActuel) : ""),
    }));
    setErrors((prev) => ({ ...prev, camionId: undefined }));
  };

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
    if (!form.camionId) e.camionId = "Choisissez le camion.";
    if (!form.type) e.type = "Choisissez le type d'entretien.";
    if (cible === null || !Number.isFinite(cible)) e.kilometrageCible = "Indiquez l'échéance ou une fréquence.";
    else if (cible < dernier) e.kilometrageCible = "L'échéance doit dépasser le dernier entretien.";
    if (Object.keys(e).length) {
      setErrors(e);
      return;
    }
    setSubmitting(true);
    const payload: Record<string, unknown> = {
      camionId: Number(form.camionId),
      type: form.type,
      kilometrageDernier: dernier,
      frequenceKilometrage: frequence > 0 ? frequence : null,
      kilometrageCible: Math.round(cible as number),
      dateLimite: form.dateLimite || null,
      description: form.description.trim() || null,
    };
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
      title={isEdit ? `Modifier l'entretien ${libelleType(initialData!.type).toLowerCase()}` : "Planifier un entretien"}
      description="L'échéance est atteinte au premier des deux termes : kilométrage ou date limite."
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
          onChange={onCamionChange}
          options={camionOptions}
          error={errors.camionId}
          disabled={isEdit}
        />
        <Select label="Type d'entretien *" value={form.type} onChange={onTypeChange} options={typeOptions} error={errors.type} />
        <Input
          label="Dernier entretien"
          type="number"
          inputMode="numeric"
          min={0}
          suffix="km"
          value={form.kilometrageDernier}
          onChange={(e) => set("kilometrageDernier", e.target.value)}
          hint={camion?.kilometrageActuel ? `Compteur actuel : ${formatKm(camion.kilometrageActuel)}` : undefined}
        />
        <Input
          label="Fréquence"
          type="number"
          inputMode="numeric"
          min={1}
          suffix="km"
          value={form.frequenceKilometrage}
          onChange={(e) => set("frequenceKilometrage", e.target.value)}
          hint="Le cycle suivant est replanifié automatiquement."
        />
        <Input
          label="Échéance kilométrique *"
          type="number"
          inputMode="numeric"
          min={0}
          suffix="km"
          value={form.kilometrageCible}
          placeholder={cibleCalculee ? String(cibleCalculee) : undefined}
          onChange={(e) => set("kilometrageCible", e.target.value)}
          error={errors.kilometrageCible}
          hint={!form.kilometrageCible && cibleCalculee ? `Calculée : ${formatKm(cibleCalculee)}` : undefined}
        />
        <Input label="Date limite" type="date" value={form.dateLimite} onChange={(e) => set("dateLimite", e.target.value)} hint="Facultative" />
        {isEdit && (
          <Select
            label="État"
            value={form.actif}
            onChange={(v) => set("actif", v)}
            options={[
              { value: "oui", label: "À réaliser" },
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
