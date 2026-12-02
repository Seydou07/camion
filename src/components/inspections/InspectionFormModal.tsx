"use client";

import { useState } from "react";
import { Button, Checkbox, Input, Modal, Select, Textarea, useToast } from "@/components/ui";
import { Notice } from "@/components/voyages/Notice";
import { api } from "@/lib/api-client";
import { km, toDateTimeLocal } from "@/lib/format";
import { TYPES_INSPECTION, LIBELLES_TYPE_INSPECTION, bilanSaisie, saisieVierge, versPayload, type TypeInspection } from "@/lib/inspection";
import { ChecklistControle } from "./ChecklistControle";
import { SignalementsOuvertsCamion } from "./InspectionResume";

const FORM_ID = "inspection-form";

interface InspectionFormModalProps {
  camion: { id: number; immatriculation: string; kilometrageActuel: number; chauffeurId?: number | null };
  onClose: () => void;
  onSaved: () => void;
}

/** Contrôle d'un camion hors voyage (contrôle périodique, retour d'atelier…). À monter à l'ouverture. */
export function InspectionFormModal({ camion, onClose, onSaved }: InspectionFormModalProps) {
  const toast = useToast();
  const [type, setType] = useState<TypeInspection>("periodique");
  const [date, setDate] = useState(() => toDateTimeLocal());
  const [kilometrage, setKilometrage] = useState(String(camion.kilometrageActuel || ""));
  const [saisie, setSaisie] = useState(saisieVierge);
  const [notes, setNotes] = useState("");
  const [immobiliser, setImmobiliser] = useState(false);
  const [tentative, setTentative] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [erreurServeur, setErreurServeur] = useState<string | null>(null);
  const bilan = bilanSaisie(saisie);
  const kmN = kilometrage.trim() === "" ? null : Number(kilometrage.replace(/\s/g, ""));
  const erreurKm = kmN !== null && (!Number.isInteger(kmN) || kmN < 0) ? "Nombre entier positif attendu." : undefined;

  const enregistrer = async (event: React.FormEvent) => {
    event.preventDefault();
    setTentative(true);
    setErreurServeur(null);
    if (!bilan.complet || erreurKm || !date) return;
    setEnvoi(true);
    try {
      await api.post("/api/inspections", {
        camionId: camion.id,
        chauffeurId: camion.chauffeurId ?? null,
        type,
        date: new Date(date).toISOString(),
        kilometrage: kmN,
        immobiliser: bilan.critiques.length > 0 && immobiliser,
        ...versPayload(saisie, notes),
      });
      toast.success(
        "Contrôle enregistré",
        bilan.defauts.length > 0 ? `${bilan.defauts.length} défaut(s) signalé(s)` : "Aucun défaut relevé"
      );
      onSaved();
    } catch (e) {
      setErreurServeur(e instanceof Error ? e.message : "Le contrôle n'a pas pu être enregistré.");
      setEnvoi(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      preventClose={envoi}
      size="lg"
      title={`Contrôler ${camion.immatriculation}`}
      description="Chaque point en défaut crée un signalement suivi jusqu'à sa réparation."
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={envoi}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={envoi}>
            Enregistrer le contrôle
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={enregistrer} noValidate className="space-y-5">
        {erreurServeur && <Notice tone="danger" title="Enregistrement impossible">{erreurServeur}</Notice>}
        <SignalementsOuvertsCamion camionId={camion.id} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Select
            label="Type de contrôle"
            options={TYPES_INSPECTION.map((t) => ({ value: t, label: LIBELLES_TYPE_INSPECTION[t] }))}
            value={type}
            onChange={(v) => setType(v as TypeInspection)}
          />
          <Input label="Date *" type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} error={tentative && !date ? "Indiquez la date." : undefined} />
          <Input
            label="Kilométrage"
            inputMode="numeric"
            suffix="km"
            value={kilometrage}
            onChange={(e) => setKilometrage(e.target.value)}
            error={tentative ? erreurKm : undefined}
            hint={`Compteur : ${km(camion.kilometrageActuel)}`}
          />
        </div>
        <ChecklistControle value={saisie} onChange={setSaisie} montrerManquants={tentative} disabled={envoi} />
        {tentative && !bilan.complet && (
          <p className="text-xs text-red-600 dark:text-red-400">
            {bilan.total - bilan.renseignes} point(s) non renseigné(s) : marquez-les OK, Défaut ou N/A.
          </p>
        )}
        <Textarea label="Remarques" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={2000} />
        {bilan.critiques.length > 0 && (
          <Notice tone="danger" title={`Défaut critique : ${bilan.critiques.map((c) => c.libelle).join(", ")}`}>
            <Checkbox
              checked={immobiliser}
              onChange={(e) => setImmobiliser(e.target.checked)}
              label="Immobiliser le camion"
              description="Son statut passe à « En panne » jusqu'à la réparation."
            />
          </Notice>
        )}
      </form>
    </Modal>
  );
}
