"use client";

import { useState } from "react";
import { Button, Modal, SummaryRow, Textarea, useToast } from "@/components/ui";
import { api } from "@/lib/api-client";
import { dateHeure, fcfa } from "@/lib/format";
import { TYPES_MOUVEMENT } from "./compute";
import { ReceiptsField, televerserRecus, validerMontantsRecus, type ReceiptDraft } from "./ReceiptsField";
import type { MouvementCarburant } from "./types";

interface RecuModalProps {
  dossierId: number;
  reference: string;
  mouvement: MouvementCarburant;
  onClose: () => void;
  onSaved: () => void;
}

const FORM_ID = "form-recus-carburant";

/** Ajout de reçus à un mouvement existant. */
export function RecuModal({ dossierId, reference, mouvement, onClose, onSaved }: RecuModalProps) {
  const toast = useToast();
  const [drafts, setDrafts] = useState<ReceiptDraft[]>([]);
  const [commentaire, setCommentaire] = useState("");
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);

  const dejaJustifie = (mouvement.recus ?? []).reduce((s, r) => s + (r.montantRecu || 0), 0);
  const reste = Math.max(0, mouvement.montant - dejaJustifie);
  const saisi = drafts.reduce((s, d, i) => s + (d.montant === "" ? (drafts.length === 1 && i === 0 ? reste : 0) : Number(d.montant) || 0), 0);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    if (drafts.length === 0) {
      setFormError("Ajoutez au moins un reçu");
      return;
    }
    const e = validerMontantsRecus(drafts, reste);
    setErrors(e);
    setFormError(null);
    if (Object.keys(e).length > 0) return;

    setSubmitting(true);
    let enregistres = 0;
    try {
      setProgress(`Envoi des fichiers (0/${drafts.length})`);
      const pieces = await televerserRecus(drafts, reste, (n) => setProgress(`Envoi des fichiers (${n}/${drafts.length})`));
      setProgress("Enregistrement");
      for (const p of pieces) {
        await api.post(`/api/carburant/${dossierId}/mouvements/${mouvement.id}/recus`, {
          cheminImage: p.url,
          montantRecu: p.montantRecu,
          nomFichier: p.fileName,
          mimeType: p.mimeType,
          tailleOctets: p.size,
          commentaire: commentaire.trim() || undefined,
        });
        enregistres += 1;
      }
      toast.success(enregistres > 1 ? `${enregistres} reçus ajoutés` : "Reçu ajouté", reference);
      onSaved();
      onClose();
    } catch (error) {
      const message = error instanceof Error ? error.message : undefined;
      if (enregistres > 0) {
        toast.error(`${enregistres} reçu(s) sur ${drafts.length} enregistré(s)`, message);
        onSaved();
      } else {
        toast.error("Les reçus n'ont pas été ajoutés", message);
      }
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
      title="Ajouter des reçus"
      description={`${TYPES_MOUVEMENT[mouvement.typeOperation]?.label ?? "Mouvement"} du ${dateHeure(mouvement.dateOperation)} · ${reference}`}
      footer={
        <>
          {progress && <span className="mr-auto text-xs text-slate-500 dark:text-slate-400">{progress}…</span>}
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={submitting} disabled={drafts.length === 0}>
            Ajouter les reçus
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div className="rounded-lg border border-slate-200 px-4 py-2 dark:border-slate-800">
          <SummaryRow label="Montant du mouvement" value={fcfa(mouvement.montant)} />
          <SummaryRow label="Déjà justifié" value={fcfa(dejaJustifie)} />
          <SummaryRow label="Reste à justifier" value={fcfa(reste)} emphasis tone={reste > 0 ? "danger" : "success"} />
        </div>

        <ReceiptsField drafts={drafts} onChange={setDrafts} montantParDefaut={reste} errors={errors} disabled={submitting} />
        {formError && <p className="text-xs text-red-600 dark:text-red-400">{formError}</p>}
        {drafts.length > 0 && saisi > reste + 1 && (
          <p className="text-xs text-amber-700 dark:text-amber-400">
            Les reçus saisis ({fcfa(saisi)}) dépassent le reste à justifier ({fcfa(reste)}). Vérifiez les montants.
          </p>
        )}

        <Textarea label="Commentaire" rows={2} maxLength={500} value={commentaire} onChange={(e) => setCommentaire(e.target.value)} />
      </form>
    </Modal>
  );
}
