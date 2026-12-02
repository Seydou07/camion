"use client";

import { useState } from "react";
import { Button, FileDrop, Input, Modal, Section, Textarea, useToast } from "@/components/ui";
import { api, uploadReceipt } from "@/lib/api-client";
import { fcfa, km, nombre, toDateTimeLocal } from "@/lib/format";
import { Notice } from "./Notice";
import type { MouvementCarburant, Voyage } from "./types";
import { AIDE_RECU, TYPES_RECU, usePendingFiles } from "./usePendingFiles";
import { lireNombre, messageErreur } from "./utils";

const FORM_ID = "ticket-carburant-form";

interface AjoutTicketCarburantModalProps {
  voyage: Voyage;
  onClose: () => void;
  onAdded: () => void;
}

type Champ = "montant" | "date" | "litres" | "kilometrage";

/** Enregistre un plein (ticket carburant) pendant le voyage. À monter à l'ouverture. */
export function AjoutTicketCarburantModal({ voyage, onClose, onAdded }: AjoutTicketCarburantModalProps) {
  const toast = useToast();
  const recus = usePendingFiles();
  const [montant, setMontant] = useState("");
  const [date, setDate] = useState(() => toDateTimeLocal());
  const [station, setStation] = useState("");
  const [numeroTicket, setNumeroTicket] = useState("");
  const [litres, setLitres] = useState("");
  const [kilometrage, setKilometrage] = useState("");
  const [commentaire, setCommentaire] = useState("");
  // Limite des dates futures, figée à l'ouverture (rendu pur).
  const [limiteFutur] = useState(() => Date.now() + 60 * 60 * 1000);
  const [tentative, setTentative] = useState(false);
  const [etape, setEtape] = useState<"saisie" | "envoi" | "enregistrement">("saisie");
  const [erreurServeur, setErreurServeur] = useState<string | null>(null);

  const submitting = etape !== "saisie";
  const dossierId = voyage.carburant?.id;

  const montantN = lireNombre(montant);
  const litresN = lireNombre(litres);
  const kmN = lireNombre(kilometrage);
  const prixLitre = Number.isFinite(montantN) && Number.isFinite(litresN) && litresN > 0 ? montantN / litresN : null;

  const erreurs: Partial<Record<Champ, string>> = {};
  if (!Number.isFinite(montantN) || montantN <= 0) erreurs.montant = "Indiquez le montant payé.";
  if (!date) erreurs.date = "Indiquez la date du plein.";
  else if (new Date(date).getTime() < new Date(voyage.dateDebut).getTime() - 60_000)
    erreurs.date = "Le plein ne peut pas précéder le départ du voyage.";
  else if (new Date(date).getTime() > limiteFutur) erreurs.date = "La date est dans le futur.";
  if (litres.trim() && (!Number.isFinite(litresN) || litresN <= 0)) erreurs.litres = "Nombre de litres invalide.";
  if (kilometrage.trim()) {
    if (!Number.isInteger(kmN) || kmN < 0) erreurs.kilometrage = "Nombre entier attendu.";
    else if (kmN < voyage.kilometrageDepart)
      erreurs.kilometrage = `Inférieur au kilométrage de départ (${km(voyage.kilometrageDepart)}).`;
  }
  const erreur = (champ: Champ) => (tentative ? erreurs[champ] : undefined);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setTentative(true);
    setErreurServeur(null);
    if (!dossierId || Object.keys(erreurs).length > 0) return;

    try {
      setEtape("envoi");
      const receipts = [];
      for (const f of recus.files) {
        const r = await uploadReceipt(f.file);
        receipts.push({ url: r.url, fileName: r.fileName ?? f.name, mimeType: r.mimeType, size: r.size });
      }
      setEtape("enregistrement");
      await api.post<MouvementCarburant>(`/api/carburant/${dossierId}/mouvements`, {
        typeOperation: "DEPENSE",
        montant: montantN,
        dateOperation: new Date(date).toISOString(),
        stationService: station.trim() || null,
        numeroTicket: numeroTicket.trim() || null,
        litres: Number.isFinite(litresN) ? litresN : null,
        prixLitre: prixLitre !== null ? Math.round(prixLitre * 100) / 100 : null,
        kilometrage: Number.isFinite(kmN) ? kmN : null,
        commentaire: commentaire.trim() || null,
        receipts,
      });
      toast.success("Ticket carburant enregistré", `${fcfa(montantN)} sur le voyage ${voyage.numeroVoyage}`);
      onAdded();
    } catch (error) {
      setErreurServeur(messageErreur(error, "Le ticket n'a pas pu être enregistré."));
      setEtape("saisie");
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      preventClose={submitting}
      title="Ajouter un ticket carburant"
      description={`Voyage ${voyage.numeroVoyage} · ${voyage.destination}`}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={submitting} disabled={!dossierId}>
            {etape === "envoi" ? "Envoi des reçus…" : "Enregistrer le ticket"}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={onSubmit} noValidate className="space-y-6">
        {!dossierId && (
          <Notice tone="warning" title="Dossier carburant absent">
            Ce voyage n&apos;a pas de dossier carburant : le ticket ne peut pas être enregistré.
          </Notice>
        )}
        {erreurServeur && <Notice tone="danger" title="Enregistrement impossible">{erreurServeur}</Notice>}

        <Section title="Plein">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Montant payé *"
              inputMode="decimal"
              suffix="F CFA"
              value={montant}
              onChange={(e) => setMontant(e.target.value)}
              error={erreur("montant")}
            />
            <Input
              label="Date et heure *"
              type="datetime-local"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              error={erreur("date")}
            />
            <Input
              label="Litres"
              inputMode="decimal"
              suffix="L"
              value={litres}
              onChange={(e) => setLitres(e.target.value)}
              error={erreur("litres")}
              hint={prixLitre !== null ? `Soit ${nombre(prixLitre)} F le litre` : "Facultatif, pour suivre la consommation."}
            />
            <Input
              label="Kilométrage au compteur"
              inputMode="numeric"
              suffix="km"
              value={kilometrage}
              onChange={(e) => setKilometrage(e.target.value)}
              error={erreur("kilometrage")}
              hint={`Départ : ${km(voyage.kilometrageDepart)}`}
            />
            <Input
              label="Station-service"
              placeholder="Ex. Total Ouaga 2000"
              value={station}
              onChange={(e) => setStation(e.target.value)}
              maxLength={150}
            />
            <Input
              label="N° de ticket"
              value={numeroTicket}
              onChange={(e) => setNumeroTicket(e.target.value)}
              maxLength={100}
            />
          </div>
        </Section>

        <Section title="Reçus" description="Photo ou scan du ticket de caisse.">
          <FileDrop
            files={recus.files}
            onAdd={recus.add}
            onRemove={recus.remove}
            label="Joindre un reçu"
            hint={AIDE_RECU}
            accept={TYPES_RECU}
            disabled={submitting}
          />
          {recus.rejet && <p className="text-xs text-red-600 dark:text-red-400">{recus.rejet}</p>}
        </Section>

        <Textarea
          label="Commentaire"
          value={commentaire}
          onChange={(e) => setCommentaire(e.target.value)}
          rows={2}
          maxLength={2000}
        />
      </form>
    </Modal>
  );
}
