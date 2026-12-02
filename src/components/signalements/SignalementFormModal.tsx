"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { Button, Checkbox, Input, Modal, Select, Textarea, useToast, type SelectOption } from "@/components/ui";
import { Notice } from "@/components/voyages/Notice";
import { api } from "@/lib/api-client";
import { fetcher } from "@/lib/fetcher";
import { km, toDateTimeLocal } from "@/lib/format";
import {
  CATEGORIES_SIGNALEMENT,
  CATEGORIE_LABELS,
  GRAVITES,
  GRAVITE_INFO,
  SOURCE_SIGNALEMENT_LABELS,
  type Gravite,
} from "@/lib/inspection";
import { CAMION_STATUTS, nomComplet, statusOf } from "@/lib/labels";
import type { CamionLite, PersonneLite, Signalement } from "./types";

const FORM_ID = "signalement-form";

interface SignalementFormModalProps {
  onClose: () => void;
  onCreated: (s: Signalement) => void;
  /** Camion imposé (fiche camion, fiche voyage). */
  camionId?: number;
  voyageId?: number;
  chauffeurId?: number | null;
}

type Champ = "camionId" | "titre" | "kilometrage" | "date";

function messageErreur(e: unknown, defaut: string) {
  return e instanceof Error && e.message ? e.message : defaut;
}

/** Déclarer un défaut ou une panne (remonté par un chauffeur, l'atelier ou pendant un voyage). À monter à l'ouverture. */
export function SignalementFormModal({ onClose, onCreated, camionId: camionImpose, voyageId, chauffeurId: chauffeurInitial }: SignalementFormModalProps) {
  const toast = useToast();
  const { data: camionsData } = useSWR<CamionLite[]>("/api/camions", fetcher);
  const { data: chauffeursData } = useSWR<(PersonneLite & { statut: string; estApprenti: boolean })[]>("/api/chauffeurs", fetcher);
  const camions = useMemo(() => (Array.isArray(camionsData) ? camionsData : []), [camionsData]);
  const chauffeurs = Array.isArray(chauffeursData) ? chauffeursData : [];

  const [camionId, setCamionId] = useState(camionImpose ? String(camionImpose) : "");
  const [titre, setTitre] = useState("");
  const [description, setDescription] = useState("");
  const [categorie, setCategorie] = useState("autre");
  const [gravite, setGravite] = useState<Gravite>("mineure");
  const [source, setSource] = useState(voyageId ? "voyage" : "chauffeur");
  const [chauffeurId, setChauffeurId] = useState(chauffeurInitial ? String(chauffeurInitial) : "");
  const [kilometrage, setKilometrage] = useState("");
  const [date, setDate] = useState(() => toDateTimeLocal());
  const [immobiliser, setImmobiliser] = useState(false);
  const [limiteFutur] = useState(() => Date.now() + 60 * 60 * 1000);
  const [tentative, setTentative] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [erreurServeur, setErreurServeur] = useState<string | null>(null);

  const camion = camions.find((c) => String(c.id) === camionId);
  const camionOptions: SelectOption[] = camions.map((c) => ({
    value: String(c.id),
    label: [c.immatriculation, [c.marque, c.modele].filter(Boolean).join(" ")].filter(Boolean).join(" · "),
    description: `${km(c.kilometrageActuel)} · ${statusOf(CAMION_STATUTS, c.statut).label}`,
  }));

  const kmN = kilometrage.trim() === "" ? null : Number(kilometrage.replace(/\s/g, ""));
  const erreurs: Partial<Record<Champ, string>> = {};
  if (!camionId) erreurs.camionId = "Choisissez le camion.";
  if (!titre.trim()) erreurs.titre = "Décrivez le défaut en quelques mots.";
  if (kmN !== null && (!Number.isInteger(kmN) || kmN < 0)) erreurs.kilometrage = "Nombre entier positif attendu.";
  if (!date) erreurs.date = "Indiquez la date.";
  else if (new Date(date).getTime() > limiteFutur) erreurs.date = "La date est dans le futur.";
  const erreur = (c: Champ) => (tentative ? erreurs[c] : undefined);

  const enregistrer = async (event: React.FormEvent) => {
    event.preventDefault();
    setTentative(true);
    setErreurServeur(null);
    if (Object.keys(erreurs).length > 0) return;
    setEnvoi(true);
    try {
      const s = await api.post<Signalement>("/api/signalements", {
        camionId: Number(camionId),
        voyageId: voyageId ?? null,
        chauffeurId: chauffeurId ? Number(chauffeurId) : null,
        titre: titre.trim(),
        description: description.trim() || null,
        categorie,
        gravite,
        source,
        kilometrage: kmN,
        dateSignalement: new Date(date).toISOString(),
        immobiliser: gravite === "critique" && immobiliser,
      });
      toast.success("Signalement enregistré", `${s.titre} · ${s.camion.immatriculation}`);
      onCreated(s);
    } catch (e) {
      setErreurServeur(messageErreur(e, "Le signalement n'a pas pu être enregistré."));
      setEnvoi(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      preventClose={envoi}
      size="lg"
      title="Nouveau signalement"
      description="Un défaut ou une panne constaté sur un camion, suivi jusqu'à sa réparation."
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={envoi}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={envoi}>
            Enregistrer le signalement
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={enregistrer} noValidate className="space-y-5">
        {erreurServeur && <Notice tone="danger" title="Enregistrement impossible">{erreurServeur}</Notice>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {!camionImpose && (
            <Select
              label="Camion *"
              placeholder="Choisir un camion"
              options={camionOptions}
              value={camionId}
              onChange={setCamionId}
              error={erreur("camionId")}
              className="sm:col-span-2"
            />
          )}
          <div className="sm:col-span-2">
            <Input
              label="Défaut constaté *"
              placeholder="Ex. Fuite d'huile sous le moteur"
              value={titre}
              onChange={(e) => setTitre(e.target.value)}
              error={erreur("titre")}
              maxLength={200}
            />
          </div>
          <div className="sm:col-span-2">
            <Textarea
              label="Description"
              placeholder="Circonstances, symptômes, ce qui a déjà été fait"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              maxLength={5000}
            />
          </div>
          <Select
            label="Catégorie"
            options={CATEGORIES_SIGNALEMENT.map((c) => ({ value: c, label: CATEGORIE_LABELS[c] }))}
            value={categorie}
            onChange={setCategorie}
          />
          <Select
            label="Gravité"
            options={GRAVITES.map((g) => ({ value: g, label: GRAVITE_INFO[g].label, description: GRAVITE_INFO[g].aide }))}
            value={gravite}
            onChange={(v) => setGravite(v as Gravite)}
          />
          <Select
            label="Remonté par"
            options={(["chauffeur", "atelier", "voyage"] as const).map((s) => ({ value: s, label: SOURCE_SIGNALEMENT_LABELS[s] }))}
            value={source}
            onChange={setSource}
          />
          <Select
            label="Chauffeur concerné"
            placeholder="Aucun"
            options={chauffeurs.map((c) => ({ value: String(c.id), label: nomComplet(c) || c.nom, description: c.estApprenti ? "Apprenti" : undefined }))}
            value={chauffeurId}
            onChange={setChauffeurId}
          />
          <Input
            label="Date du constat *"
            type="datetime-local"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            error={erreur("date")}
          />
          <Input
            label="Kilométrage"
            inputMode="numeric"
            suffix="km"
            value={kilometrage}
            onChange={(e) => setKilometrage(e.target.value)}
            error={erreur("kilometrage")}
            hint={camion ? `Compteur enregistré : ${km(camion.kilometrageActuel)}` : "Facultatif"}
          />
        </div>
        {gravite === "critique" && (
          <Notice tone="danger" title="Défaut critique">
            <div className="space-y-2">
              <p>Le camion ne devrait pas rouler avant réparation.</p>
              <Checkbox
                checked={immobiliser}
                onChange={(e) => setImmobiliser(e.target.checked)}
                label="Immobiliser le camion"
                description="Son statut passe à « En panne » jusqu'à la réparation."
              />
            </div>
          </Notice>
        )}
      </form>
    </Modal>
  );
}
