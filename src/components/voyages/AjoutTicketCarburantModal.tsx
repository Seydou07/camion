"use client";

import { useState } from "react";
import useSWR from "swr";
import { Button, FileDrop, Input, Modal, Section, Select, Textarea, useToast } from "@/components/ui";
import { api, uploadReceipt } from "@/lib/api-client";
import { fetcher } from "@/lib/fetcher";
import { fcfa, km, toDateTimeLocal } from "@/lib/format";
import { prixReference, resumeAlertes, seuilsSaisie } from "@/components/carburant/compute";
import { lireNombre as lireSaisie, PleinFields, usePlein, validerPlein, valeursPlein, type ErreursPlein } from "@/components/carburant/PleinFields";
import type { Anomalie, CarteCarburant, Parametres } from "@/components/carburant/types";
import { Notice } from "./Notice";
import type { MouvementCarburant, Voyage } from "./types";
import { AIDE_RECU, TYPES_RECU, usePendingFiles } from "./usePendingFiles";
import { messageErreur } from "./utils";

const FORM_ID = "ticket-carburant-form";

interface AjoutTicketCarburantModalProps {
  voyage: Voyage;
  onClose: () => void;
  onAdded: () => void;
}

/** Camion tel que renvoyé par GET /api/camions/[id] (champs utiles ici). */
interface CamionTicket {
  id: number;
  kilometrageActuel: number;
  capaciteReservoir: number | null;
  carburant: string | null;
}

/**
 * Enregistre un plein (ticket carburant) pendant le voyage. À monter à l'ouverture.
 * Litres / prix / montant se complètent, le compteur est obligatoire (ou justifié),
 * et les contrôles anti-fraude du plein sont renvoyés par l'API.
 */
export function AjoutTicketCarburantModal({ voyage, onClose, onAdded }: AjoutTicketCarburantModalProps) {
  const toast = useToast();
  const recus = usePendingFiles();
  const plein = usePlein();
  const [date, setDate] = useState(() => toDateTimeLocal());
  const [station, setStation] = useState("");
  const [numeroTicket, setNumeroTicket] = useState("");
  const [carteId, setCarteId] = useState("");
  const [commentaire, setCommentaire] = useState("");
  // Limite des dates futures, figée à l'ouverture (rendu pur).
  const [limiteFutur] = useState(() => Date.now() + 60 * 60 * 1000);
  const [tentative, setTentative] = useState(false);
  const [etape, setEtape] = useState<"saisie" | "envoi" | "enregistrement">("saisie");
  const [erreurServeur, setErreurServeur] = useState<string | null>(null);

  const camionQ = useSWR<CamionTicket>(`/api/camions/${voyage.camionId}`, fetcher);
  const parametresQ = useSWR<Parametres>("/api/parametres", fetcher);
  const cartesQ = useSWR<CarteCarburant[]>("/api/cartes-carburant?statut=actif", fetcher);
  const parametres = parametresQ.data && typeof parametresQ.data === "object" ? parametresQ.data : undefined;
  const camion = camionQ.data;
  const reference = prixReference(voyage.typeCarburant ?? camion?.carburant, parametres);
  const seuils = seuilsSaisie(parametres);
  const cartes = Array.isArray(cartesQ.data) ? cartesQ.data : [];
  const carte = cartes.find((c) => String(c.id) === carteId);

  // Prix de référence proposé dès que les paramètres sont chargés.
  const [prixPropose, setPrixPropose] = useState<number | null>(null);
  if (reference !== null && reference !== prixPropose) {
    setPrixPropose(reference);
    plein.definirPrix(reference);
  }

  const submitting = etape !== "saisie";
  const dossierId = voyage.carburant?.id;
  const v = valeursPlein(plein.etat);

  const erreurs: ErreursPlein & { date?: string } = validerPlein(
    plein.etat,
    { ...seuils, compteurObligatoire: true },
    { litresRequis: true }
  );
  if (!date) erreurs.date = "Indiquez la date du plein.";
  else if (new Date(date).getTime() < new Date(voyage.dateDebut).getTime() - 60_000)
    erreurs.date = "Le plein ne peut pas précéder le départ du voyage.";
  else if (new Date(date).getTime() > limiteFutur) erreurs.date = "La date est dans le futur.";
  const kmSaisi = lireSaisie(plein.etat.kilometrage);
  if (!erreurs.kilometrage && kmSaisi !== null && kmSaisi > 0 && kmSaisi < voyage.kilometrageDepart) {
    erreurs.kilometrage = `Inférieur au kilométrage de départ (${km(voyage.kilometrageDepart)}).`;
  }
  const visibles = tentative ? erreurs : {};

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
      const res = await api.post<MouvementCarburant & { alertes?: Anomalie[] }>(`/api/carburant/${dossierId}/mouvements`, {
        typeOperation: "DEPENSE",
        ...v,
        dateOperation: new Date(date).toISOString(),
        stationService: station.trim() || null,
        numeroTicket: numeroTicket.trim() || null,
        carteCarburantId: carteId ? Number(carteId) : null,
        chauffeurId: voyage.chauffeurId,
        commentaire: commentaire.trim() || null,
        receipts,
      });
      const alertes = resumeAlertes(res.alertes);
      if (alertes) {
        toast[alertes.critique ? "error" : "info"](`Ticket enregistré avec ${res.alertes!.length} alerte${res.alertes!.length > 1 ? "s" : ""}`, alertes.texte);
      } else {
        toast.success("Ticket carburant enregistré", `${fcfa(v.montant)} sur le voyage ${voyage.numeroVoyage}`);
      }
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
      size="lg"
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
          <div className="space-y-4">
            <Input
              label="Date et heure *"
              type="datetime-local"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              error={visibles.date}
              className="sm:max-w-xs"
            />
            <PleinFields
              etat={plein.etat}
              onSaisir={plein.saisir}
              onChange={plein.set}
              contexte={{
                ...seuils,
                capacite: camion?.capaciteReservoir,
                kmActuel: camion?.kilometrageActuel ?? voyage.kilometrageDepart,
                prixReference: reference,
                compteurObligatoire: true,
              }}
              erreurs={visibles}
              disabled={submitting}
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Station-service"
                placeholder="Ex. Total Ouaga 2000"
                value={station}
                onChange={(e) => setStation(e.target.value)}
                maxLength={150}
              />
              <Input label="N° de ticket" value={numeroTicket} onChange={(e) => setNumeroTicket(e.target.value)} maxLength={100} />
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
                    <span className="text-red-700 dark:text-red-400">Solde insuffisant ({fcfa(carte.solde)}).</span>
                  ) : carte ? (
                    `Le montant sera débité de la carte (solde ${fcfa(carte.solde)}).`
                  ) : undefined
                }
              />
            </div>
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
          maxLength={1500}
        />
      </form>
    </Modal>
  );
}
