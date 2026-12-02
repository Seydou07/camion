"use client";

import { useState } from "react";
import useSWR from "swr";
import { Button, Input, Modal, Progress, SummaryRow, useToast } from "@/components/ui";
import { api } from "@/lib/api-client";
import { fetcher } from "@/lib/fetcher";
import { fcfa, pourcent } from "@/lib/format";
import type { CamionListItem } from "./types";
import { parseNombre } from "./utils";

const CLE = "budget_annuel_global";

interface BudgetFlotteModalProps {
  camions: CamionListItem[];
  canEdit: boolean;
  onClose: () => void;
}

/** Synthèse du budget annuel de la flotte et saisie du budget global. */
export function BudgetFlotteModal({ camions, canEdit, onClose }: BudgetFlotteModalProps) {
  const toast = useToast();
  const { data, mutate, isLoading } = useSWR<{ cle: string; valeur: string | null }>(`/api/parametres?cle=${CLE}`, fetcher);
  const budgetGlobal = data?.valeur ? Number(data.valeur) : 0;
  const [saisie, setSaisie] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string>();
  const [saving, setSaving] = useState(false);

  const alloue = camions.reduce((s, c) => s + (c.dotationAnnuelle || 0), 0);
  const consomme = camions.reduce((s, c) => s + (c.budgetConsomme || 0), 0);
  const nonAlloue = budgetGlobal - alloue;

  const enregistrer = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saisie === null) return;
    const montant = parseNombre(saisie);
    if (montant === null || Number.isNaN(montant) || montant < 0) {
      setErreur("Montant positif attendu.");
      return;
    }
    setSaving(true);
    try {
      await api.post("/api/parametres", { cle: CLE, valeur: String(montant), description: "Budget annuel total pour la flotte" });
      await mutate();
      toast.success("Budget de la flotte mis à jour", fcfa(montant));
      setSaisie(null);
    } catch (err) {
      toast.error("Budget non enregistré", err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="md"
      preventClose={saving}
      title="Budget de la flotte"
      description={`Exercice ${new Date().getFullYear()}`}
      footer={
        saisie !== null ? (
          <>
            <Button type="button" variant="secondary" onClick={() => setSaisie(null)} disabled={saving}>
              Annuler
            </Button>
            <Button type="submit" form="budget-flotte-form" loading={saving}>
              Enregistrer le budget
            </Button>
          </>
        ) : (
          <>
            <Button type="button" variant="secondary" onClick={onClose}>
              Fermer
            </Button>
            {canEdit && (
              <Button type="button" onClick={() => setSaisie(budgetGlobal ? String(budgetGlobal) : "")} disabled={isLoading}>
                Modifier le budget global
              </Button>
            )}
          </>
        )
      }
    >
      {saisie !== null ? (
        <form id="budget-flotte-form" onSubmit={enregistrer} noValidate>
          <Input
            label="Budget annuel global *"
            inputMode="numeric"
            suffix="F CFA"
            value={saisie}
            error={erreur}
            hint={`Dotations déjà réparties entre les camions : ${fcfa(alloue)}`}
            onChange={(e) => {
              setSaisie(e.target.value);
              setErreur(undefined);
            }}
            autoFocus
          />
        </form>
      ) : (
        <div className="space-y-4">
          <div>
            <SummaryRow label="Budget global" value={isLoading ? "…" : budgetGlobal ? fcfa(budgetGlobal) : "Non défini"} />
            <SummaryRow label="Réparti entre les camions" value={fcfa(alloue)} />
            <SummaryRow
              label="Reste à répartir"
              value={budgetGlobal ? fcfa(nonAlloue) : "—"}
              tone={budgetGlobal && nonAlloue < 0 ? "danger" : undefined}
            />
            <SummaryRow label="Consommé à ce jour" value={fcfa(consomme)} emphasis />
          </div>
          {alloue > 0 && (
            <div className="space-y-1.5">
              <Progress value={consomme} max={alloue} />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {pourcent((consomme / alloue) * 100)} des dotations consommées
              </p>
            </div>
          )}
          {budgetGlobal > 0 && nonAlloue < 0 && (
            <p className="text-xs text-red-700 dark:text-red-400">
              Les dotations des camions dépassent le budget global de {fcfa(-nonAlloue)}.
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}
