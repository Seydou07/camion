"use client";

import { useState } from "react";
import { Button, FileDrop, Input, Modal, Select, Textarea, useToast, type PendingFile } from "@/components/ui";
import { api, uploadReceipt } from "@/lib/api-client";
import { fcfa, km, nombre, toDateTimeLocal } from "@/lib/format";
import { estDansLeFutur, prixReference } from "./compute";
import type { CamionFlotte, DossierCarburant, Parametres } from "./types";

interface TicketModalProps {
  camions: CamionFlotte[];
  parametres?: Parametres;
  onClose: () => void;
  onSaved: (dossierId: number) => void;
}

const FORM_ID = "form-ticket-carburant";
type Errors = Partial<Record<"camion" | "kilometrage" | "montant" | "litres" | "prixLitre" | "date", string>>;

/**
 * Plein hors voyage (POST /api/carburant) : crée un dossier clôturé
 * avec une seule dépense et, si fourni, un reçu du même montant.
 */
export function TicketModal({ camions, parametres, onClose, onSaved }: TicketModalProps) {
  const toast = useToast();
  const [camionId, setCamionId] = useState("");
  const [kilometrage, setKilometrage] = useState("");
  const [litres, setLitres] = useState("");
  const [prixLitre, setPrixLitre] = useState("");
  const [montant, setMontant] = useState("");
  const [montantManuel, setMontantManuel] = useState(false);
  const [date, setDate] = useState(() => toDateTimeLocal(new Date()));
  const [station, setStation] = useState("");
  const [ticket, setTicket] = useState("");
  const [commentaire, setCommentaire] = useState("");
  const [recu, setRecu] = useState<PendingFile[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);

  const camion = camions.find((c) => String(c.id) === camionId);
  const reference = camion ? prixReference(camion.carburant, parametres) : null;
  const restant = camion?.dotationAnnuelle && camion.dotationAnnuelle > 0 ? camion.dotationAnnuelle - (camion.budgetConsomme || 0) : null;
  const montantNum = montant === "" ? null : Number(montant);

  const majCalcul = (l: string, p: string) => {
    if (montantManuel) return;
    const nl = Number(l);
    const np = Number(p);
    setMontant(l !== "" && p !== "" && nl > 0 && np > 0 ? String(Math.round(nl * np)) : "");
  };

  const valider = () => {
    const e: Errors = {};
    if (!camion) e.camion = "Choisissez le camion";
    const k = Number(kilometrage);
    if (kilometrage === "" || !Number.isInteger(k) || k < 1) e.kilometrage = "Relevé du compteur requis";
    if (montantNum === null || !(montantNum > 0)) e.montant = "Saisissez un montant supérieur à 0";
    if (litres !== "" && !(Number(litres) > 0)) e.litres = "Quantité invalide";
    if (prixLitre !== "" && !(Number(prixLitre) > 0)) e.prixLitre = "Prix invalide";
    if (!date || Number.isNaN(new Date(date).getTime())) e.date = "Date invalide";
    else if (estDansLeFutur(date)) e.date = "La date ne peut pas être dans le futur";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting || !valider() || !camion) return;
    setSubmitting(true);
    try {
      const piece = recu[0] ? await uploadReceipt(recu[0].file) : null;
      const dossier = await api.post<DossierCarburant>("/api/carburant", {
        camionId: camion.id,
        chauffeurId: camion.chauffeurId ?? undefined,
        kilometrage: Number(kilometrage),
        litres: litres === "" ? undefined : Number(litres),
        prixLitre: prixLitre === "" ? undefined : Number(prixLitre),
        montant: montantNum,
        date: new Date(date).toISOString(),
        stationService: station.trim() || undefined,
        numeroTicket: ticket.trim() || undefined,
        commentaire: commentaire.trim() || undefined,
        ...(piece ? { recuUrl: piece.url, recuName: piece.fileName ?? recu[0].name, recuMimeType: piece.mimeType, recuSize: piece.size } : {}),
      });
      toast.success("Plein enregistré", `${fcfa(montantNum)} · ${camion.immatriculation}`);
      onSaved(dossier.id);
      onClose();
    } catch (error) {
      toast.error("Le plein n'a pas été enregistré", error instanceof Error ? error.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      preventClose={submitting}
      size="lg"
      title="Plein hors voyage"
      description="Achat de carburant sans voyage associé : un dossier clôturé est créé avec cette dépense."
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={submitting}>
            Enregistrer le plein
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label="Camion *"
            placeholder="Choisir un camion"
            options={camions.map((c) => ({
              value: String(c.id),
              label: c.immatriculation,
              description: [c.marque, c.carburant].filter(Boolean).join(" · "),
            }))}
            value={camionId}
            onChange={setCamionId}
            error={errors.camion}
            hint={camion ? (restant !== null ? `Budget restant : ${fcfa(restant)}` : "Pas de dotation annuelle") : undefined}
          />
          <Input
            label="Date *"
            type="datetime-local"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            error={errors.date}
          />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Input
            label="Litres"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            suffix="L"
            className="tabular"
            value={litres}
            onChange={(e) => {
              setLitres(e.target.value);
              majCalcul(e.target.value, prixLitre);
            }}
            error={errors.litres}
          />
          <Input
            label="Prix au litre"
            type="number"
            inputMode="decimal"
            min={0}
            step="1"
            suffix="F/L"
            className="tabular"
            value={prixLitre}
            onChange={(e) => {
              setPrixLitre(e.target.value);
              majCalcul(litres, e.target.value);
            }}
            error={errors.prixLitre}
            hint={reference ? `Référence : ${nombre(reference)} F/L` : undefined}
          />
          <Input
            label="Montant *"
            type="number"
            inputMode="numeric"
            min={0}
            step="1"
            suffix="F"
            className="tabular"
            value={montant}
            onChange={(e) => {
              setMontant(e.target.value);
              setMontantManuel(e.target.value !== "");
            }}
            error={errors.montant}
            hint={
              restant !== null && montantNum !== null && montantNum > restant ? (
                <span className="text-amber-700 dark:text-amber-400">Dépasse le budget restant : l&apos;opération sera refusée.</span>
              ) : undefined
            }
          />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Input
            label="Kilométrage *"
            type="number"
            inputMode="numeric"
            min={1}
            step="1"
            suffix="km"
            className="tabular"
            value={kilometrage}
            onChange={(e) => setKilometrage(e.target.value)}
            error={errors.kilometrage}
            hint={camion ? `Compteur actuel : ${km(camion.kilometrageActuel)}` : undefined}
          />
          <Input label="Station-service" value={station} maxLength={150} onChange={(e) => setStation(e.target.value)} />
          <Input label="N° de ticket" value={ticket} maxLength={100} onChange={(e) => setTicket(e.target.value)} />
        </div>
        <FileDrop
          files={recu}
          onAdd={(files) => setRecu(files.slice(0, 1))}
          onRemove={() => {
            if (recu[0]) URL.revokeObjectURL(recu[0].preview);
            setRecu([]);
          }}
          multiple={false}
          label="Joindre le reçu"
          hint="Photo (JPEG, PNG, WebP) ou PDF, 8 Mo maximum. Le reçu est enregistré pour le montant du plein."
          accept="image/jpeg,image/png,image/webp,application/pdf"
          disabled={submitting}
        />
        <Textarea label="Commentaire" rows={2} maxLength={2000} value={commentaire} onChange={(e) => setCommentaire(e.target.value)} />
      </form>
    </Modal>
  );
}
