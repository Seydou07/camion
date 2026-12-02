"use client";

import { RefreshCw } from "lucide-react";
import { Button, Card, CardHeader } from "@/components/ui";
import { categorieConfig, etatEcheance, libelleType, SEUIL_RENOUVELLEMENT } from "./config";
import { Echeance, RattachementLabel } from "./parts";
import type { DocumentItem, ResolveRattachement } from "./types";

const MAX_LIGNES = 5;

interface RenewalPanelProps {
  documents: DocumentItem[];
  resolve: ResolveRattachement;
  canEdit: boolean;
  onOpen: (doc: DocumentItem) => void;
  onReplace: (doc: DocumentItem) => void;
  onShowAll: () => void;
}

/** Documents actifs expirés ou arrivant à échéance, du plus urgent au moins urgent. */
export function RenewalPanel({ documents, resolve, canEdit, onOpen, onReplace, onShowAll }: RenewalPanelProps) {
  if (documents.length === 0) return null;
  const expires = documents.filter((d) => etatEcheance(d) === "expire").length;
  const visibles = documents.slice(0, MAX_LIGNES);

  const description =
    expires > 0
      ? `${expires} expiré${expires > 1 ? "s" : ""}, ${documents.length - expires} arrivant à échéance sous ${SEUIL_RENOUVELLEMENT} jours`
      : `${documents.length} document${documents.length > 1 ? "s arrivent" : " arrive"} à échéance sous ${SEUIL_RENOUVELLEMENT} jours`;

  return (
    <Card>
      <CardHeader
        title="À renouveler"
        description={description}
        action={
          documents.length > MAX_LIGNES ? (
            <Button type="button" variant="ghost" size="sm" onClick={onShowAll}>
              Tout afficher ({documents.length})
            </Button>
          ) : undefined
        }
      />
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {visibles.map((doc) => (
          <li key={doc.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
            <button
              type="button"
              onClick={() => onOpen(doc)}
              className="min-w-0 flex-1 cursor-pointer text-left"
            >
              <span className="block truncate text-sm font-medium text-slate-900 dark:text-slate-100">{doc.nom}</span>
              <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                {libelleType(doc.categorie, doc.type)} · {categorieConfig(doc.categorie).label}
              </span>
            </button>
            <span className="hidden min-w-0 max-w-[12rem] text-sm sm:block">
              <RattachementLabel value={resolve(doc)} compact />
            </span>
            <span className="w-28 shrink-0 text-right text-sm">
              <Echeance value={doc.dateExpiration} />
            </span>
            {canEdit && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={<RefreshCw />}
                onClick={() => onReplace(doc)}
                aria-label={`Remplacer ${doc.nom}`}
                className="hidden sm:inline-flex"
              >
                Remplacer
              </Button>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
