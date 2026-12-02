"use client";

import React from "react";
import { Button, Input, Modal, useToast } from "@/components/ui";
import { api } from "@/lib/api-client";
import { km as formatKm, toDateInput } from "@/lib/format";
import { libelleIntervalle } from "./plan-utils";
import { libelleType } from "./types";

/** Plan d'entretien minimal pour la saisie de la dernière réalisation. */
export interface PlanARenseigner {
  id: number;
  type: string;
  frequenceKilometrage: number | null;
  frequenceJours: number | null;
  kilometrageDernier: number;
  derniereDate: string | null;
  immatriculation?: string;
  kilometrageActuel: number;
}

interface Props {
  plan: PlanARenseigner | null;
  onClose: () => void;
  onSaved: () => void;
}

const FORM_ID = "form-derniere-realisation";

/**
 * « Saisir la dernière réalisation » : initialise le cycle en cours d'un plan
 * (PATCH /api/maintenances-planifiees/[id]) sans créer de réparation.
 */
export function DerniereRealisationModal({ plan, onClose, onSaved }: Props) {
  if (!plan) return null;
  return <Formulaire plan={plan} onClose={onClose} onSaved={onSaved} />;
}

function Formulaire({ plan, onClose, onSaved }: { plan: PlanARenseigner; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [kmSaisi, setKm] = React.useState(plan.kilometrageDernier > 0 ? String(plan.kilometrageDernier) : "");
  const [date, setDate] = React.useState(toDateInput(plan.derniereDate));
  const [errors, setErrors] = React.useState<{ km?: string; date?: string }>({});
  const [submitting, setSubmitting] = React.useState(false);

  const kmNum = kmSaisi.trim() === "" ? null : Number(kmSaisi.replace(/\s/g, ""));
  const prochaine = kmNum !== null && plan.frequenceKilometrage ? kmNum + plan.frequenceKilometrage : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const err: { km?: string; date?: string } = {};
    if (kmNum === null && !date) err.km = "Indiquez au moins le kilométrage ou la date.";
    else if (kmNum !== null && (!Number.isInteger(kmNum) || kmNum < 0)) err.km = "Nombre entier positif.";
    else if (kmNum !== null && kmNum > plan.kilometrageActuel)
      err.km = `Ne peut pas dépasser le compteur (${formatKm(plan.kilometrageActuel)}).`;
    if (date && new Date(date).getTime() > Date.now()) err.date = "La date ne peut pas être dans le futur.";
    if (Object.keys(err).length) {
      setErrors(err);
      return;
    }
    setSubmitting(true);
    try {
      await api.patch(`/api/maintenances-planifiees/${plan.id}`, {
        kilometrageDernier: kmNum ?? 0,
        derniereDate: date || null,
      });
      toast.success("Dernière réalisation enregistrée", "L'échéance a été recalculée.");
      onSaved();
    } catch (error) {
      toast.error("Enregistrement impossible", error instanceof Error ? error.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const intervalle = libelleIntervalle(plan);

  return (
    <Modal
      isOpen
      onClose={onClose}
      preventClose={submitting}
      title={`Saisir la dernière ${libelleType(plan.type).toLowerCase()}`}
      description={[plan.immatriculation, intervalle].filter(Boolean).join(" · ") || undefined}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={submitting}>
            Enregistrer
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={submit} noValidate className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label="Kilométrage"
          type="number"
          inputMode="numeric"
          min={0}
          suffix="km"
          value={kmSaisi}
          onChange={(e) => {
            setKm(e.target.value);
            setErrors((p) => ({ ...p, km: undefined }));
          }}
          error={errors.km}
          hint={`Compteur actuel : ${formatKm(plan.kilometrageActuel)}`}
        />
        <Input
          label="Date"
          type="date"
          value={date}
          max={toDateInput(new Date())}
          onChange={(e) => {
            setDate(e.target.value);
            setErrors((p) => ({ ...p, date: undefined }));
          }}
          error={errors.date}
          hint="Facultative si l'intervalle est en km"
        />
        <p className="text-[13px] text-slate-600 dark:text-slate-400 sm:col-span-2">
          Aucune réparation n&apos;est créée : seule la référence du cycle en cours est corrigée.
          {prochaine !== null && <> Prochaine échéance : {formatKm(prochaine)}.</>}
        </p>
      </form>
    </Modal>
  );
}
