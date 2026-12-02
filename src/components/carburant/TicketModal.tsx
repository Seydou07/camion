"use client";

import { useState } from "react";
import useSWR from "swr";
import { Button, FileDrop, Input, Modal, Select, Textarea, useToast, type PendingFile } from "@/components/ui";
import { api, uploadReceipt } from "@/lib/api-client";
import { fetcher } from "@/lib/fetcher";
import { fcfa, toDateTimeLocal } from "@/lib/format";
import { nomComplet } from "@/lib/labels";
import { estDansLeFutur, prixReference, resumeAlertes, seuilsSaisie } from "./compute";
import { PleinFields, usePlein, validerPlein, valeursPlein, type ErreursPlein } from "./PleinFields";
import type { Anomalie, CamionFlotte, CarteCarburant, ChauffeurOption, DossierCarburant, Parametres } from "./types";

interface TicketModalProps {
  camions: CamionFlotte[];
  parametres?: Parametres;
  /** Camion présélectionné (journal d'un camion). */
  camionId?: number;
  onClose: () => void;
  onSaved: (dossierId: number) => void;
}

const FORM_ID = "form-ticket-carburant";
type Errors = ErreursPlein & Partial<Record<"camion" | "date", string>>;

/**
 * Plein hors voyage (POST /api/carburant) : crée un dossier clôturé
 * avec une seule dépense et, si fourni, un reçu du même montant.
 */
export function TicketModal({ camions, parametres, camionId: camionInitial, onClose, onSaved }: TicketModalProps) {
  const toast = useToast();
  const [camionId, setCamionId] = useState(camionInitial ? String(camionInitial) : "");
  const plein = usePlein();
  const [date, setDate] = useState(() => toDateTimeLocal(new Date()));
  const [station, setStation] = useState("");
  const [ticket, setTicket] = useState("");
  const [chauffeurId, setChauffeurId] = useState("");
  const [carteId, setCarteId] = useState("");
  const [commentaire, setCommentaire] = useState("");
  const [recu, setRecu] = useState<PendingFile[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);

  const chauffeursQ = useSWR<ChauffeurOption[]>("/api/chauffeurs", fetcher);
  const cartesQ = useSWR<CarteCarburant[]>("/api/cartes-carburant?statut=actif", fetcher);

  const camion = camions.find((c) => String(c.id) === camionId);
  const reference = camion ? prixReference(camion.carburant, parametres) : null;
  const seuils = seuilsSaisie(parametres);
  const restant = camion?.dotationAnnuelle && camion.dotationAnnuelle > 0 ? camion.dotationAnnuelle - (camion.budgetConsomme || 0) : null;
  const v = valeursPlein(plein.etat);
  const cartes = Array.isArray(cartesQ.data) ? cartesQ.data : [];
  const carte = cartes.find((c) => String(c.id) === carteId);
  const chauffeurs = Array.isArray(chauffeursQ.data) ? chauffeursQ.data : [];
  const titulaire = camion?.chauffeurId ? chauffeurs.find((c) => c.id === camion.chauffeurId) : undefined;

  // Prix de référence proposé dès que le camion (donc le type de carburant) est connu.
  const [prixPropose, setPrixPropose] = useState<number | null>(null);
  if (reference !== null && reference !== prixPropose) {
    setPrixPropose(reference);
    plein.definirPrix(reference);
  }

  const valider = () => {
    const e: Errors = { ...validerPlein(plein.etat, { ...seuils, compteurObligatoire: true }, { litresRequis: true }) };
    if (!camion) e.camion = "Choisissez le camion";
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
      const dossier = await api.post<DossierCarburant & { alertes?: Anomalie[] }>("/api/carburant", {
        camionId: camion.id,
        chauffeurId: chauffeurId ? Number(chauffeurId) : null,
        carteCarburantId: carteId ? Number(carteId) : null,
        ...v,
        date: new Date(date).toISOString(),
        stationService: station.trim() || undefined,
        numeroTicket: ticket.trim() || undefined,
        commentaire: commentaire.trim() || undefined,
        ...(piece ? { recuUrl: piece.url, recuName: piece.fileName ?? recu[0].name, recuMimeType: piece.mimeType, recuSize: piece.size } : {}),
      });
      const alertes = resumeAlertes(dossier.alertes);
      if (alertes) {
        toast[alertes.critique ? "error" : "info"](`Plein enregistré avec ${dossier.alertes!.length} alerte${dossier.alertes!.length > 1 ? "s" : ""}`, alertes.texte);
      } else {
        toast.success("Plein enregistré", `${fcfa(v.montant)} · ${camion.immatriculation}`);
      }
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
              description: [c.marque, c.carburant, c.capaciteReservoir ? `${c.capaciteReservoir} L` : null].filter(Boolean).join(" · "),
            }))}
            value={camionId}
            onChange={setCamionId}
            error={errors.camion}
            hint={camion ? (restant !== null ? `Budget restant : ${fcfa(restant)}` : "Pas de dotation annuelle") : undefined}
          />
          <Input label="Date *" type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} error={errors.date} />
        </div>

        <PleinFields
          etat={plein.etat}
          onSaisir={plein.saisir}
          onChange={plein.set}
          contexte={{
            ...seuils,
            capacite: camion?.capaciteReservoir,
            kmActuel: camion?.kilometrageActuel,
            prixReference: reference,
            compteurObligatoire: true,
          }}
          erreurs={errors}
          disabled={submitting}
        />
        {restant !== null && v.montant !== null && v.montant > restant && (
          <p className="text-xs text-amber-700 dark:text-amber-400">Dépasse le budget restant du camion ({fcfa(restant)}) : l&apos;opération sera refusée.</p>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="Station-service" value={station} maxLength={150} onChange={(e) => setStation(e.target.value)} placeholder="Ex. Total Ouaga 2000" />
          <Input label="N° de ticket" value={ticket} maxLength={100} onChange={(e) => setTicket(e.target.value)} />
          <Select
            label="Chauffeur"
            options={[
              { value: "", label: titulaire ? `Titulaire : ${nomComplet(titulaire)}` : "Titulaire du camion (par défaut)" },
              ...chauffeurs.filter((c) => c.statut !== "inactif").map((c) => ({ value: String(c.id), label: nomComplet(c) || `Chauffeur ${c.id}` })),
            ]}
            value={chauffeurId}
            onChange={setChauffeurId}
          />
          <Select
            label="Payé par carte carburant"
            options={[
              { value: "", label: "Non (espèces ou bon)" },
              ...cartes.map((c) => ({ value: String(c.id), label: c.numeroCarte, description: `Solde ${fcfa(c.solde)}` })),
            ]}
            value={carteId}
            onChange={setCarteId}
            hint={
              carte && v.montant !== null && v.montant > carte.solde ? (
                <span className="text-red-700 dark:text-red-400">Solde insuffisant ({fcfa(carte.solde)}) : l&apos;opération sera refusée.</span>
              ) : carte ? (
                `Le montant sera débité de la carte (solde ${fcfa(carte.solde)}).`
              ) : undefined
            }
          />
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
        <Textarea label="Commentaire" rows={2} maxLength={1500} value={commentaire} onChange={(e) => setCommentaire(e.target.value)} />
      </form>
    </Modal>
  );
}
