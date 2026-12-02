"use client";

import Link from "next/link";
import { FileImage, FileText } from "lucide-react";
import { cn } from "@/lib/utils";
import { date, echeance, joursRestants, toneEcheance } from "@/lib/format";
import { Badge } from "@/components/ui";
import { estImage, SEUIL_RENOUVELLEMENT } from "./config";
import type { DocumentItem, Rattachement } from "./types";

const toneText = {
  danger: "text-red-700 dark:text-red-400",
  warning: "text-amber-700 dark:text-amber-400",
  neutral: "text-slate-500 dark:text-slate-400",
} as const;

/** Date d'échéance + délai coloré (« dans 12 j », « il y a 3 j »). */
export function Echeance({ value, archived = false }: { value: string | null; archived?: boolean }) {
  if (!value) return <span className="text-slate-400 dark:text-slate-500">Sans échéance</span>;
  const tone = archived ? "neutral" : toneEcheance(value, SEUIL_RENOUVELLEMENT);
  return (
    <span className="block whitespace-nowrap">
      <span className="tabular block text-slate-800 dark:text-slate-200">{date(value)}</span>
      {!archived && <span className={cn("block text-xs", toneText[tone])}>{libelleEcheance(value)}</span>}
    </span>
  );
}

/** « Expiré il y a 3 j », « Expire dans 12 j », « Expire aujourd'hui ». */
export function libelleEcheance(value: string | null): string {
  const j = joursRestants(value);
  if (j === null) return "Sans échéance";
  if (j < 0) return `Expiré ${echeance(value)}`;
  return `Expire ${echeance(value)}`;
}

/** Badge d'état pour la fiche (Drawer). */
export function EcheanceBadge({ doc }: { doc: Pick<DocumentItem, "dateExpiration" | "statut"> }) {
  if (doc.statut === "archive") return <Badge tone="neutral">Archivé</Badge>;
  if (!doc.dateExpiration) return <Badge tone="neutral">Sans échéance</Badge>;
  const tone = toneEcheance(doc.dateExpiration, SEUIL_RENOUVELLEMENT);
  return (
    <Badge tone={tone === "neutral" ? "success" : tone} dot>
      {tone === "neutral" ? "Valide" : libelleEcheance(doc.dateExpiration)}
    </Badge>
  );
}

export function DocIcon({ doc, className }: { doc: Pick<DocumentItem, "mimeType" | "cheminFichier">; className?: string }) {
  const Icon = estImage(doc) ? FileImage : FileText;
  return (
    <span
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400",
        className
      )}
    >
      <Icon className="size-4" />
    </span>
  );
}

/** Lien vers l'entité rattachée (camion, chauffeur, voyage). */
export function RattachementLabel({ value, compact = false }: { value: Rattachement | null; compact?: boolean }) {
  if (!value) return <span className="text-slate-400 dark:text-slate-500">Non rattaché</span>;
  const label = value.href ? (
    <Link
      href={value.href}
      onClick={(e) => e.stopPropagation()}
      className="font-medium text-slate-800 hover:text-brand-700 hover:underline dark:text-slate-200 dark:hover:text-brand-300"
    >
      {value.label}
    </Link>
  ) : (
    <span className="font-medium text-slate-800 dark:text-slate-200">{value.label}</span>
  );
  if (compact || !value.detail) return label;
  return (
    <span className="block min-w-0">
      <span className="block truncate">{label}</span>
      <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{value.detail}</span>
    </span>
  );
}
