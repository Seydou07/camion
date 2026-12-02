"use client";

import { useMemo, useState } from "react";
import { Button, Input, Modal, SegmentedControl, Select, Textarea, useToast } from "@/components/ui";
import { api } from "@/lib/api-client";
import { fcfa, km, nombre, toDateTimeLocal } from "@/lib/format";
import { statusOf, CARBURANT_STATUTS } from "@/lib/labels";
import { estDansLeFutur, prixReference, TYPES_MOUVEMENT } from "./compute";
import { ReceiptsField, televerserRecus, validerMontantsRecus, type ReceiptDraft } from "./ReceiptsField";
import type { CamionFlotte, DossierRow, Parametres, TypeMouvement } from "./types";

interface MouvementModalProps {
  onClose: () => void;
  onSaved: (dossierId: number) => void;
  rows: DossierRow[];
  camions: CamionFlotte[];
  parametres?: Parametres;
  /** Dossier imposé (ouverture depuis la fiche d'un dossier). */
  dossierId?: number;
  typeInitial?: TypeMouvement;
}

const FORM_ID = "form-mouvement-carburant";
const TYPES: TypeMouvement[] = ["DEPENSE", "COMPLEMENT", "PREVISION", "AJUSTEMENT"];

type Errors = Partial<Record<"dossier" | "montant" | "date" | "kilometrage" | "litres" | "prixLitre", string>>;

export function MouvementModal({ onClose, onSaved, rows, camions, parametres, dossierId, typeInitial = "DEPENSE" }: MouvementModalProps) {
  const toast = useToast();
  const [selectedId, setSelectedId] = useState(dossierId ? String(dossierId) : "");
  const [type, setType] = useState<TypeMouvement>(typeInitial);
  const [montant, setMontant] = useState("");
  const [montantManuel, setMontantManuel] = useState(false);
  const [date, setDate] = useState(() => toDateTimeLocal(new Date()));
  const [station, setStation] = useState("");
  const [ticket, setTicket] = useState("");
  const [kilometrage, setKilometrage] = useState("");
  const [litres, setLitres] = useState("");
  const [prixLitre, setPrixLitre] = useState("");
  const [commentaire, setCommentaire] = useState("");
  const [recus, setRecus] = useState<ReceiptDraft[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [recuErrors, setRecuErrors] = useState<Record<number, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);

  const row = rows.find((r) => String(r.dossier.id) === selectedId) ?? null;
  const camion = row ? camions.find((c) => c.id === row.dossier.camionId) : undefined;
  const estReel = type !== "PREVISION";
  const montantNum = montant === "" ? null : Number(montant);
  const reference = row ? prixReference(row.dossier.voyage?.typeCarburant ?? camion?.carburant, parametres) : null;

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

  const restantBudget =
    camion?.dotationAnnuelle && camion.dotationAnnuelle > 0 ? camion.dotationAnnuelle - (camion.budgetConsomme || 0) : null;
  const depasseBudget = estReel && restantBudget !== null && montantNum !== null && montantNum > restantBudget;

  // Montant proposé à partir des litres et du prix au litre, tant que l'utilisateur ne l'a pas saisi.
  const majCalcul = (l: string, p: string) => {
    if (montantManuel) return;
    const nl = Number(l);
    const np = Number(p);
    setMontant(l !== "" && p !== "" && nl > 0 && np > 0 ? String(Math.round(nl * np)) : "");
  };

  const valider = (): boolean => {
    const e: Errors = {};
    if (!selectedId) e.dossier = "Choisissez le dossier concerné";
    if (montantNum === null || !Number.isFinite(montantNum) || montantNum <= 0) e.montant = "Saisissez un montant supérieur à 0";
    if (!date || Number.isNaN(new Date(date).getTime())) e.date = "Date invalide";
    else if (estDansLeFutur(date) && estReel) e.date = "Une dépense ne peut pas être datée dans le futur";
    if (estReel) {
      if (kilometrage !== "" && (!Number.isInteger(Number(kilometrage)) || Number(kilometrage) < 0)) e.kilometrage = "Kilométrage invalide";
      if (litres !== "" && !(Number(litres) > 0)) e.litres = "Quantité invalide";
      if (prixLitre !== "" && !(Number(prixLitre) > 0)) e.prixLitre = "Prix invalide";
    }
    const re = estReel ? validerMontantsRecus(recus, montantNum) : {};
    setErrors(e);
    setRecuErrors(re);
    return Object.keys(e).length === 0 && Object.keys(re).length === 0;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting || !valider() || !row) return;
    setSubmitting(true);
    try {
      const pieces = estReel && recus.length > 0
        ? await (async () => {
            setProgress(`Envoi des reçus (0/${recus.length})`);
            return televerserRecus(recus, montantNum, (n) => setProgress(`Envoi des reçus (${n}/${recus.length})`));
          })()
        : [];
      setProgress("Enregistrement");
      await api.post(`/api/carburant/${row.dossier.id}/mouvements`, {
        typeOperation: type,
        montant: montantNum,
        dateOperation: new Date(date).toISOString(),
        commentaire: commentaire.trim() || undefined,
        ...(estReel
          ? {
              stationService: station.trim() || undefined,
              numeroTicket: ticket.trim() || undefined,
              kilometrage: kilometrage === "" ? undefined : Number(kilometrage),
              litres: litres === "" ? undefined : Number(litres),
              prixLitre: prixLitre === "" ? undefined : Number(prixLitre),
              receipts: pieces.length > 0 ? pieces : undefined,
            }
          : {}),
      });
      toast.success("Mouvement enregistré", `${TYPES_MOUVEMENT[type].label} de ${fcfa(montantNum)} · ${row.reference}`);
      onSaved(row.dossier.id);
      onClose();
    } catch (error) {
      toast.error("Le mouvement n'a pas été enregistré", error instanceof Error ? error.message : undefined);
    } finally {
      setSubmitting(false);
      setProgress(null);
    }
  };

  const kmActuel = camion?.kilometrageActuel ?? null;
  const kmBas = kilometrage !== "" && kmActuel !== null && Number(kilometrage) < kmActuel;

  return (
    <Modal
      isOpen
      onClose={onClose}
      preventClose={submitting}
      size="lg"
      title="Nouveau mouvement carburant"
      description={row ? `${row.reference} · ${row.dossier.camion?.immatriculation ?? ""}${row.dossier.voyage ? ` · ${row.dossier.voyage.destination}` : ""}` : "Prévision, dépense, complément ou ajustement d'un dossier"}
      footer={
        <>
          {progress && <span className="mr-auto text-xs text-slate-500 dark:text-slate-400">{progress}…</span>}
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={submitting}>
            Enregistrer le mouvement
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={handleSubmit} className="space-y-5" noValidate>
        {!dossierId && (
          <Select
            label="Dossier *"
            placeholder="Choisir un dossier"
            options={options}
            value={selectedId}
            onChange={(v) => {
              setSelectedId(v);
              setErrors((e) => ({ ...e, dossier: undefined }));
            }}
            error={errors.dossier}
          />
        )}

        <div className="space-y-1.5">
          <span className="block text-[13px] font-medium text-slate-700 dark:text-slate-300">Type d&apos;opération</span>
          <SegmentedControl
            options={TYPES.map((t) => ({ value: t, label: TYPES_MOUVEMENT[t].label }))}
            value={type}
            onChange={setType}
          />
          <p className="text-xs text-slate-500 dark:text-slate-400">{TYPES_MOUVEMENT[type].description}</p>
        </div>

        {row && (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border border-slate-200 px-4 py-3 text-[13px] dark:border-slate-800 sm:grid-cols-4">
            <Chiffre label="Prévu" value={fcfa(row.prevision)} />
            <Chiffre label="Réel" value={fcfa(row.reel)} />
            <Chiffre label="Reste prévu" value={row.prevision > 0 ? fcfa(row.prevision - row.reel) : "—"} />
            <Chiffre label="Budget camion restant" value={restantBudget !== null ? fcfa(restantBudget) : "Sans plafond"} />
          </dl>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
              depasseBudget ? (
                <span className="text-amber-700 dark:text-amber-400">
                  Dépasse le budget restant du camion ({fcfa(restantBudget)}) : l&apos;opération sera refusée.
                </span>
              ) : !montantManuel && montant !== "" ? (
                "Calculé à partir des litres et du prix au litre"
              ) : undefined
            }
          />
          <Input
            label="Date de l'opération *"
            type="datetime-local"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            error={errors.date}
          />
        </div>

        {estReel && (
          <>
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
                label="Kilométrage"
                type="number"
                inputMode="numeric"
                min={0}
                step="1"
                suffix="km"
                className="tabular"
                value={kilometrage}
                onChange={(e) => setKilometrage(e.target.value)}
                error={errors.kilometrage}
                hint={
                  kmBas ? (
                    <span className="text-amber-700 dark:text-amber-400">Inférieur au compteur actuel ({km(kmActuel)})</span>
                  ) : kmActuel ? (
                    `Compteur actuel : ${km(kmActuel)}`
                  ) : undefined
                }
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input label="Station-service" value={station} maxLength={150} onChange={(e) => setStation(e.target.value)} placeholder="Ex. Total Ouaga 2000" />
              <Input label="N° de ticket" value={ticket} maxLength={100} onChange={(e) => setTicket(e.target.value)} />
            </div>
            <ReceiptsField drafts={recus} onChange={setRecus} montantParDefaut={montantNum ?? undefined} errors={recuErrors} disabled={submitting} />
          </>
        )}

        <Textarea label="Commentaire" rows={2} maxLength={2000} value={commentaire} onChange={(e) => setCommentaire(e.target.value)} />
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
