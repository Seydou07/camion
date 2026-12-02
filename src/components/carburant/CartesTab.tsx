"use client";

import { useState } from "react";
import useSWR from "swr";
import { CreditCard, Plus, RefreshCw, Wallet } from "lucide-react";
import { Badge, Button, EmptyState, Input, Modal, Skeleton, useToast } from "@/components/ui";
import { api } from "@/lib/api-client";
import { fetcher } from "@/lib/fetcher";
import { dateCourte, fcfa } from "@/lib/format";
import { cn } from "@/lib/utils";
import { lireNombre } from "./PleinFields";
import type { CarteCarburant } from "./types";

const STATUTS: Record<string, { label: string; tone: "success" | "neutral" | "danger" }> = {
  actif: { label: "Active", tone: "success" },
  inactif: { label: "Inactive", tone: "neutral" },
  bloque: { label: "Bloquée", tone: "danger" },
};

export const CLE_CARTES = "/api/cartes-carburant?operations=1";

/** Cartes carburant : solde, dernières opérations, création et rechargement. */
export function CartesTab({ canEdit }: { canEdit: boolean }) {
  const { data, error, isLoading, mutate } = useSWR<CarteCarburant[]>(CLE_CARTES, fetcher);
  const [creation, setCreation] = useState(false);
  const [recharge, setRecharge] = useState<CarteCarburant | null>(null);
  const cartes = Array.isArray(data) ? data : [];
  const total = cartes.filter((c) => c.statut === "actif").reduce((s, c) => s + c.solde, 0);

  if (error && !data) {
    return (
      <EmptyState
        title="Les cartes carburant n'ont pas pu être chargées"
        description={error instanceof Error ? error.message : undefined}
        action={
          <Button type="button" variant="secondary" icon={<RefreshCw />} onClick={() => mutate()}>
            Réessayer
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[13px] text-slate-500 dark:text-slate-400">
          {cartes.length} carte{cartes.length > 1 ? "s" : ""} · solde disponible sur les cartes actives{" "}
          <span className="tabular font-medium text-slate-900 dark:text-slate-100">{fcfa(total)}</span>. Un plein payé par carte débite son solde ;
          sa suppression le recrédite.
        </p>
        {canEdit && (
          <Button type="button" icon={<Plus />} onClick={() => setCreation(true)} className="shrink-0">
            Nouvelle carte
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-48 w-full rounded-xl" />
          ))}
        </div>
      ) : cartes.length === 0 ? (
        <EmptyState
          icon={<CreditCard />}
          title="Aucune carte carburant"
          description="Enregistrez les cartes prépayées des stations pour suivre leur solde et les pleins qu'elles paient."
          action={
            canEdit ? (
              <Button type="button" icon={<Plus />} onClick={() => setCreation(true)}>
                Nouvelle carte
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {cartes.map((c) => {
            const statut = STATUTS[c.statut] ?? { label: c.statut, tone: "neutral" as const };
            const ops = c.operations ?? [];
            return (
              <div key={c.id} className="flex flex-col rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900 dark:text-slate-100">{c.numeroCarte}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Créée le {dateCourte(c.createdAt)}</p>
                  </div>
                  <Badge tone={statut.tone}>{statut.label}</Badge>
                </div>
                <div className="px-4 py-3">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Solde</p>
                  <p className={cn("tabular text-2xl font-semibold", c.solde <= 0 ? "text-red-700 dark:text-red-400" : "text-slate-900 dark:text-white")}>
                    {fcfa(c.solde)}
                  </p>
                </div>
                <div className="flex-1 border-t border-slate-100 px-4 py-2 dark:border-slate-800">
                  <p className="py-1 text-xs font-medium text-slate-500 dark:text-slate-400">Dernières opérations</p>
                  {ops.length === 0 ? (
                    <p className="py-2 text-[13px] text-slate-400">Aucune opération</p>
                  ) : (
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                      {ops.slice(0, 5).map((o, i) => (
                        <li key={i} className="flex items-start justify-between gap-3 py-1.5 text-[13px]">
                          <div className="min-w-0">
                            <p className="truncate text-slate-700 dark:text-slate-300">{o.libelle}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {[dateCourte(o.date), o.camion].filter(Boolean).join(" · ")}
                            </p>
                          </div>
                          <span
                            className={cn(
                              "tabular shrink-0 font-medium",
                              o.sens === "credit" ? "text-emerald-700 dark:text-emerald-400" : "text-slate-900 dark:text-slate-100"
                            )}
                          >
                            {o.montant === null ? "—" : `${o.sens === "credit" ? "+" : "−"}${fcfa(o.montant)}`}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {canEdit && c.statut === "actif" && (
                  <div className="border-t border-slate-200 px-4 py-2.5 dark:border-slate-800">
                    <Button type="button" variant="secondary" size="sm" icon={<Wallet />} onClick={() => setRecharge(c)}>
                      Recharger
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {creation && <CarteModal onClose={() => setCreation(false)} onSaved={() => void mutate()} />}
      {recharge && <RechargeModal carte={recharge} onClose={() => setRecharge(null)} onSaved={() => void mutate()} />}
    </div>
  );
}

function CarteModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [numero, setNumero] = useState("");
  const [solde, setSolde] = useState("");
  const [erreurs, setErreurs] = useState<{ numero?: string; solde?: string }>({});
  const [envoi, setEnvoi] = useState(false);

  const soumettre = async (e: React.FormEvent) => {
    e.preventDefault();
    const s = solde.trim() ? lireNombre(solde) : 0;
    const err: typeof erreurs = {};
    if (!numero.trim()) err.numero = "Numéro obligatoire";
    if (s === null || s < 0) err.solde = "Montant invalide";
    setErreurs(err);
    if (Object.keys(err).length > 0) return;
    setEnvoi(true);
    try {
      await api.post("/api/cartes-carburant", { numeroCarte: numero.trim(), solde: s });
      toast.success("Carte enregistrée", `${numero.trim()} · solde ${fcfa(s)}`);
      onSaved();
      onClose();
    } catch (error) {
      toast.error("La carte n'a pas été enregistrée", error instanceof Error ? error.message : undefined);
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      preventClose={envoi}
      size="sm"
      title="Nouvelle carte carburant"
      description="Carte prépayée d'une compagnie pétrolière."
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={envoi}>
            Annuler
          </Button>
          <Button type="submit" form="form-carte-carburant" loading={envoi}>
            Enregistrer la carte
          </Button>
        </>
      }
    >
      <form id="form-carte-carburant" onSubmit={soumettre} noValidate className="space-y-4">
        <Input label="Numéro de carte *" value={numero} maxLength={50} onChange={(e) => setNumero(e.target.value)} error={erreurs.numero} />
        <Input
          label="Solde initial"
          inputMode="numeric"
          suffix="F"
          className="tabular"
          value={solde}
          onChange={(e) => setSolde(e.target.value)}
          error={erreurs.solde}
          hint="Montant chargé sur la carte à sa remise."
        />
      </form>
    </Modal>
  );
}

function RechargeModal({ carte, onClose, onSaved }: { carte: CarteCarburant; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [montant, setMontant] = useState("");
  const [erreur, setErreur] = useState<string | undefined>();
  const [envoi, setEnvoi] = useState(false);
  const m = lireNombre(montant);

  const soumettre = async (e: React.FormEvent) => {
    e.preventDefault();
    if (m === null || m <= 0) {
      setErreur("Saisissez un montant supérieur à 0");
      return;
    }
    setEnvoi(true);
    try {
      const maj = await api.patch<CarteCarburant>(`/api/cartes-carburant/${carte.id}`, { montant: m });
      toast.success("Carte rechargée", `${carte.numeroCarte} · nouveau solde ${fcfa(maj.solde)}`);
      onSaved();
      onClose();
    } catch (error) {
      toast.error("Le rechargement a échoué", error instanceof Error ? error.message : undefined);
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      preventClose={envoi}
      size="sm"
      title={`Recharger la carte ${carte.numeroCarte}`}
      description={`Solde actuel : ${fcfa(carte.solde)}`}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={envoi}>
            Annuler
          </Button>
          <Button type="submit" form="form-recharge-carte" loading={envoi}>
            Recharger
          </Button>
        </>
      }
    >
      <form id="form-recharge-carte" onSubmit={soumettre} noValidate className="space-y-4">
        <Input
          label="Montant du rechargement *"
          inputMode="numeric"
          suffix="F"
          className="tabular"
          value={montant}
          onChange={(e) => setMontant(e.target.value)}
          error={erreur}
          hint={m && m > 0 ? `Nouveau solde : ${fcfa(carte.solde + m)}` : "Le rechargement est inscrit au journal."}
        />
      </form>
    </Modal>
  );
}
