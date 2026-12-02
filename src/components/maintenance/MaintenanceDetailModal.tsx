"use client";

import { Pencil, Trash2 } from "lucide-react";
import { Button, DetailList, Drawer, Section, SummaryRow } from "@/components/ui";
import { StatusBadge } from "@/components/common/StatusBadge";
import { dateCourte, duree, fcfa, km, nombre } from "@/lib/format";
import {
  STATUTS_REPARATION,
  libelleSource,
  libelleType,
  referenceReparation,
  totalPieces,
  type Reparation,
} from "./types";

interface MaintenanceDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  reparation: Reparation | null;
  onEdit?: (reparation: Reparation) => void;
  onDelete?: (reparation: Reparation) => void;
}

/** Fiche d'une réparation, en panneau latéral depuis l'historique. */
export default function MaintenanceDetailModal({ isOpen, onClose, reparation, onEdit, onDelete }: MaintenanceDetailModalProps) {
  if (!reparation) return null;
  const pieces = reparation.piecesChangees ?? [];
  const montantPieces = totalPieces(pieces);

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title={`Réparation ${referenceReparation(reparation)}`}
      description={`${reparation.camion?.immatriculation ?? "Camion"} · ${libelleType(reparation.type)}`}
      headerAction={<StatusBadge map={STATUTS_REPARATION} value={reparation.statut} />}
      footer={
        onEdit || onDelete ? (
          <>
            {onDelete && (
              <Button type="button" variant="ghost" icon={<Trash2 />} onClick={() => onDelete(reparation)} className="mr-auto text-red-700 dark:text-red-400">
                Supprimer
              </Button>
            )}
            {onEdit && (
              <Button type="button" icon={<Pencil />} onClick={() => onEdit(reparation)}>
                Modifier
              </Button>
            )}
          </>
        ) : undefined
      }
    >
      <div className="space-y-6">
        <DetailList
          items={[
            { label: "Camion", value: reparation.camion?.immatriculation },
            { label: "Type", value: libelleType(reparation.type) },
            { label: "Garage ou prestataire", value: reparation.garage },
            { label: "Kilométrage", value: reparation.kilometrage ? km(reparation.kilometrage) : null },
            { label: "Début", value: dateCourte(reparation.date) },
            {
              label: "Fin",
              value: reparation.dateFin ? `${dateCourte(reparation.dateFin)} (${duree(reparation.date, reparation.dateFin)})` : null,
            },
            { label: "Description", value: <span className="whitespace-pre-wrap font-normal">{reparation.description}</span>, full: true },
          ]}
        />

        <Section title="Pièces changées" description={pieces.length ? undefined : "Aucune pièce enregistrée."}>
          {pieces.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                  <tr>
                    <th scope="col" className="px-3 py-2 text-left font-medium">Désignation</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Qté</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Prix unitaire</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pieces.map((p, i) => (
                    <tr key={p.id ?? i}>
                      <td className="px-3 py-2 text-slate-800 dark:text-slate-200">
                        {p.nom}
                        <span className="block text-xs text-slate-500 dark:text-slate-400">{libelleSource(p.sourcePaiement)}</span>
                      </td>
                      <td className="tabular px-3 py-2 text-right">{nombre(p.quantite)}</td>
                      <td className="tabular whitespace-nowrap px-3 py-2 text-right">{fcfa(p.prixUnitaire)}</td>
                      <td className="tabular whitespace-nowrap px-3 py-2 text-right font-medium text-slate-900 dark:text-slate-100">
                        {fcfa(p.quantite * p.prixUnitaire)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>

        <Section title="Coût">
          <div className="rounded-lg border border-slate-200 px-4 py-2 dark:border-slate-800">
            <SummaryRow label="Pièces" value={fcfa(montantPieces)} />
            <SummaryRow
              label={
                <>
                  Main d&apos;œuvre
                  {reparation.mainOeuvreCout > 0 && (
                    <span className="ml-1 text-xs text-slate-500">({libelleSource(reparation.mainOeuvreSource).toLowerCase()})</span>
                  )}
                </>
              }
              value={fcfa(reparation.mainOeuvreCout)}
            />
            <SummaryRow label="Coût total" value={fcfa(reparation.cout)} emphasis />
          </div>
          {reparation.statut === "annulee" && (
            <p className="text-xs text-slate-500 dark:text-slate-400">Réparation annulée : ce montant n&apos;est pas imputé au budget.</p>
          )}
        </Section>
      </div>
    </Drawer>
  );
}
