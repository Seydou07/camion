"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { Button, Input, Modal, SegmentedControl, Select, Textarea, useToast } from "@/components/ui";
import { api } from "@/lib/api-client";
import { fetcher } from "@/lib/fetcher";
import { fcfa, toDateTimeLocal } from "@/lib/format";
import { statusOf, CARBURANT_STATUTS, nomComplet } from "@/lib/labels";
import { PREFIXE_JUSTIFICATION_CLIENT, estDansLeFutur, prixReference, resumeAlertes, seuilsSaisie, TYPES_MOUVEMENT } from "./compute";
import { lireNombre, PleinFields, usePlein, validerPlein, valeursPlein, type ErreursPlein } from "./PleinFields";
import { ReceiptsField, televerserRecus, validerMontantsRecus, type ReceiptDraft } from "./ReceiptsField";
import type { Anomalie, CamionFlotte, CarteCarburant, ChauffeurOption, DossierRow, MouvementCarburant, Parametres, TypeMouvement } from "./types";

interface MouvementModalProps {
  onClose: () => void;
  onSaved: (dossierId: number) => void;
  rows: DossierRow[];
  camions: CamionFlotte[];
  parametres?: Parametres;
  /** Dossier imposé (ouverture depuis la fiche d'un dossier). */
  dossierId?: number;
  typeInitial?: TypeMouvement;
  /** Mouvement à corriger (mode modification : le type ne change pas). */
  mouvement?: MouvementCarburant;
}

const FORM_ID = "form-mouvement-carburant";
const TYPES: TypeMouvement[] = ["DEPENSE", "COMPLEMENT", "PREVISION", "AJUSTEMENT"];

type Errors = ErreursPlein & Partial<Record<"dossier" | "date" | "montantSimple", string>>;

/** Commentaire saisi sans la ligne de justification du compteur (stockée en tête). */
function separerCommentaire(c: string | null | undefined): { justification: string; commentaire: string } {
  if (!c) return { justification: "", commentaire: "" };
  if (!c.startsWith(PREFIXE_JUSTIFICATION_CLIENT)) return { justification: "", commentaire: c };
  const [premiere, ...reste] = c.split("\n");
  return { justification: premiere.slice(PREFIXE_JUSTIFICATION_CLIENT.length).trim(), commentaire: reste.join("\n") };
}

export function MouvementModal({ onClose, onSaved, rows, camions, parametres, dossierId, typeInitial = "DEPENSE", mouvement }: MouvementModalProps) {
  const toast = useToast();
  const edition = !!mouvement;
  const initial = separerCommentaire(mouvement?.commentaire);
  const [selectedId, setSelectedId] = useState(dossierId ? String(dossierId) : mouvement ? String(mouvement.carburantId) : "");
  const [type, setType] = useState<TypeMouvement>(mouvement?.typeOperation ?? typeInitial);
  const plein = usePlein({
    litres: mouvement?.litres ? String(mouvement.litres) : "",
    prixLitre: mouvement?.prixLitre ? String(mouvement.prixLitre) : "",
    montant: mouvement ? String(mouvement.montant) : "",
    kilometrage: mouvement?.kilometrage ? String(mouvement.kilometrage) : "",
    pleinComplet: mouvement?.pleinComplet ?? true,
    justification: initial.justification,
  });
  const [montantSimple, setMontantSimple] = useState(mouvement ? String(mouvement.montant) : "");
  const [date, setDate] = useState(() => toDateTimeLocal(mouvement ? new Date(mouvement.dateOperation) : new Date()));
  const [station, setStation] = useState(mouvement?.stationService ?? "");
  const [ticket, setTicket] = useState(mouvement?.numeroTicket ?? "");
  const [commentaire, setCommentaire] = useState(initial.commentaire);
  const [chauffeurId, setChauffeurId] = useState(mouvement?.chauffeurId ? String(mouvement.chauffeurId) : "");
  const [carteId, setCarteId] = useState(mouvement?.carteCarburantId ? String(mouvement.carteCarburantId) : "");
  const [recus, setRecus] = useState<ReceiptDraft[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [recuErrors, setRecuErrors] = useState<Record<number, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);

  const chauffeursQ = useSWR<ChauffeurOption[]>("/api/chauffeurs", fetcher);
  const cartesQ = useSWR<CarteCarburant[]>("/api/cartes-carburant?statut=actif", fetcher);

  const row = rows.find((r) => String(r.dossier.id) === selectedId) ?? null;
  const camion = row ? camions.find((c) => c.id === row.dossier.camionId) : undefined;
  const estPlein = type === "DEPENSE" || type === "COMPLEMENT";
  const estReel = type !== "PREVISION";
  const reference = row ? prixReference(row.dossier.voyage?.typeCarburant ?? camion?.carburant, parametres) : null;
  const seuils = seuilsSaisie(parametres);
  const v = valeursPlein(plein.etat);
  const montantNum = estPlein ? v.montant : lireNombre(montantSimple);

  // Prix de référence proposé dès que le dossier est connu.
  const [prixPropose, setPrixPropose] = useState<number | null>(null);
  if (!edition && reference !== null && reference !== prixPropose) {
    setPrixPropose(reference);
    plein.definirPrix(reference);
  }

  const options = useMemo(
    () =>
      [...rows]
        .sort((a, b) => Number(b.dossier.statut === "EN_COURS") - Number(a.dossier.statut === "EN_COURS"))
        .map((r) => ({
          value: String(r.dossier.id),
          label: `${r.reference} · ${r.dossier.camion?.immatriculation ?? "—"}`,
          description: [r.dossier.voyage?.destination, statusOf(CARBURANT_STATUTS, r.dossier.statut).label].filter(Boolean).join(" · "),
        })),
    [rows]
  );

  const chauffeurDefaut = row?.dossier.chauffeurId ?? camion?.chauffeurId ?? null;
  const optionsChauffeurs = (Array.isArray(chauffeursQ.data) ? chauffeursQ.data : [])
    .filter((c) => c.statut !== "inactif" || String(c.id) === chauffeurId)
    .map((c) => ({ value: String(c.id), label: nomComplet(c) || `Chauffeur ${c.id}` }));
  const cartes = Array.isArray(cartesQ.data) ? cartesQ.data : [];
  const carte = cartes.find((c) => String(c.id) === carteId);
  const soldeDisponible = carte ? carte.solde + (mouvement?.carteCarburantId === carte.id ? mouvement.montant : 0) : null;

  const restantBudget =
    camion?.dotationAnnuelle && camion.dotationAnnuelle > 0 ? camion.dotationAnnuelle - (camion.budgetConsomme || 0) : null;
  const ajout = montantNum !== null ? montantNum - (mouvement?.montant ?? 0) : null;
  const depasseBudget = estReel && restantBudget !== null && ajout !== null && ajout > restantBudget;

  const valider = (): boolean => {
    const e: Errors = {};
    if (!selectedId) e.dossier = "Choisissez le dossier concerné";
    if (estPlein) {
      Object.assign(e, validerPlein(plein.etat, { ...seuils, compteurObligatoire: type === "DEPENSE" }, { litresRequis: type === "DEPENSE" }));
    } else if (montantNum === null || (type === "PREVISION" ? montantNum <= 0 : montantNum === 0)) {
      e.montantSimple = type === "AJUSTEMENT" ? "Saisissez un montant non nul (négatif pour une réduction)" : "Saisissez un montant supérieur à 0";
    }
    if (!date || Number.isNaN(new Date(date).getTime())) e.date = "Date invalide";
    else if (estDansLeFutur(date) && estReel) e.date = "Une dépense ne peut pas être datée dans le futur";
    const re = estPlein && !edition ? validerMontantsRecus(recus, montantNum) : {};
    setErrors(e);
    setRecuErrors(re);
    return Object.keys(e).length === 0 && Object.keys(re).length === 0;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting || !valider() || !row) return;
    setSubmitting(true);
    try {
      const pieces =
        estPlein && !edition && recus.length > 0
          ? await (async () => {
              setProgress(`Envoi des reçus (0/${recus.length})`);
              return televerserRecus(recus, montantNum, (n) => setProgress(`Envoi des reçus (${n}/${recus.length})`));
            })()
          : [];
      setProgress("Enregistrement");
      const corps = {
        typeOperation: type,
        dateOperation: new Date(date).toISOString(),
        commentaire: commentaire.trim() || null,
        ...(estPlein
          ? {
              ...v,
              stationService: station.trim() || null,
              numeroTicket: ticket.trim() || null,
              chauffeurId: chauffeurId ? Number(chauffeurId) : null,
              carteCarburantId: carteId ? Number(carteId) : null,
              receipts: pieces.length > 0 ? pieces : undefined,
            }
          : { montant: montantNum }),
      };
      const res = edition
        ? await api.put<{ alertes?: Anomalie[] }>(`/api/carburant/${row.dossier.id}/mouvements/${mouvement.id}`, corps)
        : await api.post<{ alertes?: Anomalie[] }>(`/api/carburant/${row.dossier.id}/mouvements`, corps);
      const alertes = resumeAlertes(res.alertes);
      const titre = edition ? "Mouvement modifié" : "Mouvement enregistré";
      if (alertes) {
        toast[alertes.critique ? "error" : "info"](`${titre} avec ${res.alertes!.length} alerte${res.alertes!.length > 1 ? "s" : ""}`, alertes.texte);
      } else {
        toast.success(titre, `${TYPES_MOUVEMENT[type].label} de ${fcfa(montantNum)} · ${row.reference}`);
      }
      onSaved(row.dossier.id);
      onClose();
    } catch (error) {
      toast.error(edition ? "Le mouvement n'a pas été modifié" : "Le mouvement n'a pas été enregistré", error instanceof Error ? error.message : undefined);
    } finally {
      setSubmitting(false);
      setProgress(null);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      preventClose={submitting}
      size="lg"
      title={edition ? `Modifier ${TYPES_MOUVEMENT[type].label.toLowerCase()} du ${new Date(mouvement.dateOperation).toLocaleDateString("fr-FR")}` : "Nouveau mouvement carburant"}
      description={row ? `${row.reference} · ${row.dossier.camion?.immatriculation ?? ""}${row.dossier.voyage ? ` · ${row.dossier.voyage.destination}` : ""}` : "Prévision, dépense, complément ou ajustement d'un dossier"}
      footer={
        <>
          {progress && <span className="mr-auto text-xs text-slate-500 dark:text-slate-400">{progress}…</span>}
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={submitting}>
            {edition ? "Enregistrer les modifications" : "Enregistrer le mouvement"}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={handleSubmit} className="space-y-5" noValidate>
        {!dossierId && !edition && (
          <Select
            label="Dossier *"
            placeholder="Choisir un dossier"
            options={options}
            value={selectedId}
            onChange={(val) => {
              setSelectedId(val);
              setErrors((e) => ({ ...e, dossier: undefined }));
            }}
            error={errors.dossier}
          />
        )}

        {!edition && (
          <div className="space-y-1.5">
            <span className="block text-[13px] font-medium text-slate-700 dark:text-slate-300">Type d&apos;opération</span>
            <SegmentedControl options={TYPES.map((t) => ({ value: t, label: TYPES_MOUVEMENT[t].label }))} value={type} onChange={setType} />
            <p className="text-xs text-slate-500 dark:text-slate-400">{TYPES_MOUVEMENT[type].description}</p>
          </div>
        )}

        {row && (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border border-slate-200 px-4 py-3 text-[13px] dark:border-slate-800 sm:grid-cols-4">
            <Chiffre label="Prévu" value={fcfa(row.prevision)} />
            <Chiffre label="Réel" value={fcfa(row.reel)} />
            <Chiffre label="Reste prévu" value={row.prevision > 0 ? fcfa(row.prevision - row.reel) : "—"} />
            <Chiffre label="Budget camion restant" value={restantBudget !== null ? fcfa(restantBudget) : "Sans plafond"} />
          </dl>
        )}

        <Input
          label="Date de l'opération *"
          type="datetime-local"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          error={errors.date}
          className="sm:max-w-xs"
        />

        {estPlein ? (
          <>
            <PleinFields
              etat={plein.etat}
              onSaisir={plein.saisir}
              onChange={plein.set}
              contexte={{
                ...seuils,
                capacite: camion?.capaciteReservoir,
                kmActuel: camion?.kilometrageActuel,
                prixReference: reference,
                compteurObligatoire: type === "DEPENSE",
              }}
              erreurs={errors}
              disabled={submitting}
            />
            {depasseBudget && (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                Dépasse le budget restant du camion ({fcfa(restantBudget)}) : l&apos;opération sera refusée.
              </p>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input label="Station-service" value={station} maxLength={150} onChange={(e) => setStation(e.target.value)} placeholder="Ex. Total Ouaga 2000" />
              <Input label="N° de ticket" value={ticket} maxLength={100} onChange={(e) => setTicket(e.target.value)} />
              <Select
                label="Chauffeur"
                placeholder={chauffeurDefaut ? "Chauffeur du dossier (par défaut)" : "Non renseigné"}
                options={[{ value: "", label: "Par défaut (chauffeur du voyage ou titulaire)" }, ...optionsChauffeurs]}
                value={chauffeurId}
                onChange={setChauffeurId}
              />
              <Select
                label="Payé par carte carburant"
                placeholder="Non (espèces ou bon)"
                options={[
                  { value: "", label: "Non (espèces ou bon)" },
                  ...cartes.map((c) => ({ value: String(c.id), label: c.numeroCarte, description: `Solde ${fcfa(c.solde)}` })),
                ]}
                value={carteId}
                onChange={setCarteId}
                hint={
                  carte && montantNum !== null && soldeDisponible !== null && montantNum > soldeDisponible ? (
                    <span className="text-red-700 dark:text-red-400">Solde insuffisant ({fcfa(soldeDisponible)}) : l&apos;opération sera refusée.</span>
                  ) : carte ? (
                    `Le montant sera débité de la carte (solde ${fcfa(soldeDisponible)}).`
                  ) : undefined
                }
              />
            </div>
            {!edition && (
              <ReceiptsField drafts={recus} onChange={setRecus} montantParDefaut={montantNum ?? undefined} errors={recuErrors} disabled={submitting} />
            )}
          </>
        ) : (
          <Input
            label="Montant *"
            inputMode="numeric"
            suffix="F"
            className="tabular sm:max-w-xs"
            value={montantSimple}
            onChange={(e) => setMontantSimple(e.target.value)}
            error={errors.montantSimple}
            hint={
              depasseBudget ? (
                <span className="text-amber-700 dark:text-amber-400">Dépasse le budget restant du camion ({fcfa(restantBudget)}) : l&apos;opération sera refusée.</span>
              ) : type === "AJUSTEMENT" ? (
                "Montant négatif pour réduire les dépenses du dossier."
              ) : undefined
            }
          />
        )}

        <Textarea label="Commentaire" rows={2} maxLength={1500} value={commentaire} onChange={(e) => setCommentaire(e.target.value)} />
      </form>
    </Modal>
  );
}

function Chiffre({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="tabular truncate font-medium text-slate-900 dark:text-slate-100">{value}</dd>
    </div>
  );
}
