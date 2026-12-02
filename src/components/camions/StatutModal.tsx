"use client";

import { useState } from "react";
import { Button, Modal, useToast } from "@/components/ui";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import type { CamionStatut } from "./types";
import { STATUTS_MODIFIABLES, libelleStatut } from "./utils";

interface StatutModalProps {
  camion: { id: number; immatriculation: string; statut: string };
  enVoyage: boolean;
  onClose: () => void;
  onSaved: () => void;
}

export function StatutModal({ camion, enVoyage, onClose, onSaved }: StatutModalProps) {
  const toast = useToast();
  const [statut, setStatut] = useState<CamionStatut>(
    STATUTS_MODIFIABLES.some((s) => s.value === camion.statut) ? (camion.statut as CamionStatut) : "en_service"
  );
  const [saving, setSaving] = useState(false);
  const inchange = statut === camion.statut;

  const enregistrer = async (event: React.FormEvent) => {
    event.preventDefault();
    if (inchange) return onClose();
    setSaving(true);
    try {
      await api.put(`/api/camions/${camion.id}`, { statut });
      toast.success("Statut mis à jour", `${camion.immatriculation} : ${libelleStatut(statut)}`);
      onSaved();
    } catch (err) {
      toast.error("Statut non modifié", err instanceof Error ? err.message : undefined);
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="sm"
      preventClose={saving}
      title={`Changer le statut de ${camion.immatriculation}`}
      description={`Statut actuel : ${libelleStatut(camion.statut)}`}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Annuler
          </Button>
          <Button type="submit" form="statut-form" loading={saving} disabled={inchange}>
            Appliquer le statut
          </Button>
        </>
      }
    >
      <form id="statut-form" onSubmit={enregistrer} className="space-y-2">
        <fieldset className="space-y-2">
          <legend className="sr-only">Nouveau statut</legend>
          {STATUTS_MODIFIABLES.map((option) => {
            const actif = option.value === statut;
            return (
              <label
                key={option.value}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors",
                  actif
                    ? "border-brand-600 bg-brand-50 dark:border-brand-500 dark:bg-brand-950"
                    : "border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600"
                )}
              >
                <input
                  type="radio"
                  name="statut"
                  value={option.value}
                  checked={actif}
                  onChange={() => setStatut(option.value)}
                  className="mt-0.5 size-4 shrink-0 accent-brand-700"
                />
                <span>
                  <span className="block text-sm font-medium text-slate-900 dark:text-slate-100">{option.label}</span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400">{option.description}</span>
                </span>
              </label>
            );
          })}
        </fieldset>
        {enVoyage && (
          <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800 dark:bg-sky-950/50 dark:text-sky-300">
            Un voyage est en cours : le camion reste affiché « En voyage » jusqu&apos;à sa clôture, sauf s&apos;il
            est déclaré en panne ou hors service.
          </p>
        )}
      </form>
    </Modal>
  );
}
