"use client";

import { FileDrop, Input, type PendingFile } from "@/components/ui";
import { uploadReceipt } from "@/lib/api-client";

export interface ReceiptDraft {
  pending: PendingFile;
  /** Montant porté sur le reçu, saisi par l'utilisateur (vide = montant par défaut). */
  montant: string;
}

interface ReceiptsFieldProps {
  drafts: ReceiptDraft[];
  onChange: (drafts: ReceiptDraft[]) => void;
  /** Montant proposé quand un seul reçu est joint. */
  montantParDefaut?: number;
  errors?: Record<number, string>;
  disabled?: boolean;
  label?: string;
}

/** Dépôt de reçus avec, pour chacun, le montant qui y figure (sert au contrôle des justificatifs). */
export function ReceiptsField({ drafts, onChange, montantParDefaut, errors, disabled, label }: ReceiptsFieldProps) {
  return (
    <div className="space-y-3">
      <FileDrop
        files={drafts.map((d) => d.pending)}
        onAdd={(files) => onChange([...drafts, ...files.map((pending) => ({ pending, montant: "" }))])}
        onRemove={(index) => {
          URL.revokeObjectURL(drafts[index]?.pending.preview ?? "");
          onChange(drafts.filter((_, i) => i !== index));
        }}
        label={label ?? "Joindre les reçus"}
        hint="Photo (JPEG, PNG, WebP) ou PDF, 8 Mo maximum par fichier"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        disabled={disabled}
      />
      {drafts.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-slate-500 dark:text-slate-400">Montant inscrit sur chaque reçu</p>
          {drafts.map((d, index) => (
            <div key={`${d.pending.name}-${index}`} className="grid grid-cols-1 items-start gap-2 sm:grid-cols-[1fr_11rem] sm:items-center">
              <span className="truncate text-[13px] text-slate-700 dark:text-slate-300">{d.pending.name}</span>
              <Input
                aria-label={`Montant du reçu ${d.pending.name}`}
                type="number"
                inputMode="numeric"
                min={0}
                step="1"
                suffix="F"
                className="tabular text-right"
                placeholder={drafts.length === 1 && montantParDefaut ? String(Math.round(montantParDefaut)) : "0"}
                value={d.montant}
                disabled={disabled}
                error={errors?.[index]}
                onChange={(e) => onChange(drafts.map((x, i) => (i === index ? { ...x, montant: e.target.value } : x)))}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Valide les montants des reçus ; renvoie les erreurs par index. */
export function validerMontantsRecus(drafts: ReceiptDraft[], montantParDefaut: number | null): Record<number, string> {
  const errors: Record<number, string> = {};
  drafts.forEach((d, index) => {
    if (d.montant === "") {
      if (!(drafts.length === 1 && montantParDefaut && montantParDefaut > 0)) errors[index] = "Montant requis";
      return;
    }
    const n = Number(d.montant);
    if (!Number.isFinite(n) || n < 0) errors[index] = "Montant invalide";
  });
  return errors;
}

export function montantRecu(d: ReceiptDraft, montantParDefaut: number | null): number {
  return d.montant === "" ? Math.round(montantParDefaut ?? 0) : Number(d.montant);
}

export interface UploadedReceipt {
  url: string;
  fileName: string;
  mimeType: string;
  size: number;
  montantRecu: number;
}

/** Téléverse les reçus un par un (connexion lente : pas d'envois parallèles). */
export async function televerserRecus(
  drafts: ReceiptDraft[],
  montantParDefaut: number | null,
  onProgress?: (done: number) => void
): Promise<UploadedReceipt[]> {
  const result: UploadedReceipt[] = [];
  for (const d of drafts) {
    const up = await uploadReceipt(d.pending.file);
    result.push({
      url: up.url,
      fileName: up.fileName ?? d.pending.name,
      mimeType: up.mimeType,
      size: up.size,
      montantRecu: montantRecu(d, montantParDefaut),
    });
    onProgress?.(result.length);
  }
  return result;
}
