"use client";

import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { Gauge } from "lucide-react";
import {
  Button,
  Checkbox,
  DataTable,
  Input,
  Modal,
  Pagination,
  TableCard,
  Textarea,
  usePagination,
  useToast,
  type Column,
} from "@/components/ui";
import { useIsAdmin } from "@/hooks/useRole";
import { api } from "@/lib/api-client";
import { fetcher } from "@/lib/fetcher";
import { dateCourte, km, nombre, toDateInput } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Relevé renvoyé par GET /api/camions/[id]/compteur. */
interface Releve {
  id: number;
  date: string;
  kilometrage: number;
  source: string;
  sourceId: number | null;
  /** Numéro de voyage ou référence de réparation. */
  reference: string | null;
  anomalie: boolean;
  commentaire: string | null;
  ecart: number | null;
  utilisateur: { id: number; name: string } | null;
}

interface HistoriqueCompteur {
  kilometrageActuel: number;
  anomalies: number;
  releves: Releve[];
}

const LIBELLES_SOURCE: Record<string, string> = {
  voyage_depart: "Départ voyage",
  voyage_arrivee: "Arrivée voyage",
  carburant: "Plein",
  reparation: "Atelier",
  inspection: "Inspection",
  signalement: "Signalement",
  manuel: "Manuel",
  correction: "Correction",
  initial: "Compteur initial",
};

function libelleSource(r: Releve): string {
  const base = LIBELLES_SOURCE[r.source] ?? "Autre";
  return r.reference ? `${base} ${r.reference}` : base;
}

function lienSource(r: Releve): string | null {
  if ((r.source === "voyage_depart" || r.source === "voyage_arrivee") && r.sourceId) return `/voyages/${r.sourceId}`;
  return null;
}

interface Props {
  camionId: number;
  immatriculation: string;
  canEdit: boolean;
  /** Appelé après un relevé (le compteur affiché dans la fiche change). */
  onChange: () => void;
}

export function OngletCompteur({ camionId, immatriculation, canEdit, onChange }: Props) {
  const { data, error, isLoading, mutate } = useSWR<HistoriqueCompteur>(`/api/camions/${camionId}/compteur`, fetcher);
  const [saisie, setSaisie] = useState(false);
  const releves = data?.releves ?? [];
  const { pageItems, paginationProps } = usePagination(releves, 20);

  const colonnes: Column<Releve>[] = [
    {
      key: "date",
      header: "Date",
      render: (r) => <span className="whitespace-nowrap">{dateCourte(r.date)}</span>,
    },
    {
      key: "km",
      header: "Kilométrage",
      align: "right",
      render: (r) => (
        <span className={cn("tabular whitespace-nowrap", r.anomalie ? "text-amber-700 dark:text-amber-400" : "font-medium text-slate-900 dark:text-slate-100")}>
          {km(r.kilometrage)}
        </span>
      ),
    },
    {
      key: "source",
      header: "Source",
      render: (r) => {
        const lien = lienSource(r);
        return (
          <div className="min-w-0 max-w-[16rem]">
            {lien ? (
              <Link href={lien} className="whitespace-nowrap text-brand-700 hover:underline dark:text-brand-300">
                {libelleSource(r)}
              </Link>
            ) : (
              <span className="whitespace-nowrap">{libelleSource(r)}</span>
            )}
            {r.anomalie && <p className="text-xs text-amber-700 dark:text-amber-400">Inférieur au compteur, non appliqué</p>}
            {!r.anomalie && r.commentaire && (
              <p className="truncate text-xs text-slate-500 dark:text-slate-400" title={r.commentaire}>
                {r.commentaire}
              </p>
            )}
          </div>
        );
      },
    },
    {
      key: "ecart",
      header: "Écart",
      align: "right",
      hideBelow: "sm",
      render: (r) =>
        r.ecart === null ? (
          <span className="text-slate-400">—</span>
        ) : (
          <span
            className={cn(
              "tabular whitespace-nowrap",
              r.ecart < 0 ? "text-amber-700 dark:text-amber-400" : "text-slate-600 dark:text-slate-300"
            )}
          >
            {r.ecart > 0 ? "+" : r.ecart < 0 ? "−" : ""}
            {nombre(Math.abs(r.ecart))} km
          </span>
        ),
    },
    {
      key: "auteur",
      header: "Saisi par",
      hideBelow: "md",
      render: (r) => <span className="whitespace-nowrap text-slate-600 dark:text-slate-300">{r.utilisateur?.name ?? "—"}</span>,
    },
  ];

  return (
    <div className="space-y-4">
      <TableCard>
        <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Historique du compteur</h2>
            <p className="text-[13px] text-slate-500 dark:text-slate-400">
              {data ? (
                <>
                  Compteur actuel <span className="tabular text-slate-800 dark:text-slate-200">{km(data.kilometrageActuel)}</span>
                  {data.anomalies > 0 && (
                    <span className="text-amber-700 dark:text-amber-400">
                      {" "}
                      · {data.anomalies} relevé{data.anomalies > 1 ? "s" : ""} incohérent{data.anomalies > 1 ? "s" : ""}
                    </span>
                  )}
                </>
              ) : (
                "Chaque saisie de kilométrage, avec sa source"
              )}
            </p>
          </div>
          {canEdit && (
            <Button type="button" variant="secondary" icon={<Gauge className="size-4" />} onClick={() => setSaisie(true)}>
              Nouveau relevé
            </Button>
          )}
        </div>
        <DataTable
          columns={colonnes}
          data={pageItems}
          loading={isLoading}
          rowKey={(r) => r.id}
          rowClassName={(r) => (r.anomalie ? "bg-amber-50/60 dark:bg-amber-950/20" : "")}
          emptyMessage={error ? "Historique indisponible" : "Aucun relevé enregistré"}
          emptyDescription={error instanceof Error ? error.message : "Les voyages, pleins et réparations alimentent cet historique."}
        />
        {releves.length > 20 && <Pagination {...paginationProps} />}
      </TableCard>

      {saisie && data && (
        <NouveauReleveModal
          camionId={camionId}
          immatriculation={immatriculation}
          kilometrageActuel={data.kilometrageActuel}
          onClose={() => setSaisie(false)}
          onSaved={() => {
            setSaisie(false);
            void mutate();
            onChange();
          }}
        />
      )}
    </div>
  );
}

const FORM_ID = "form-releve-compteur";

function NouveauReleveModal({
  camionId,
  immatriculation,
  kilometrageActuel,
  onClose,
  onSaved,
}: {
  camionId: number;
  immatriculation: string;
  kilometrageActuel: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const isAdmin = useIsAdmin();
  const [kmSaisi, setKm] = useState("");
  const [date, setDate] = useState(toDateInput(new Date()));
  const [commentaire, setCommentaire] = useState("");
  const [correction, setCorrection] = useState(false);
  const [errors, setErrors] = useState<{ km?: string; date?: string; motif?: string }>({});
  const [envoi, setEnvoi] = useState(false);

  const valeur = kmSaisi.trim() === "" ? null : Number(kmSaisi.replace(/\s/g, ""));
  const inferieur = valeur !== null && Number.isFinite(valeur) && valeur < kilometrageActuel;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const err: typeof errors = {};
    if (valeur === null) err.km = "Indiquez le kilométrage relevé.";
    else if (!Number.isInteger(valeur) || valeur < 0) err.km = "Nombre entier positif.";
    if (!correction && date && new Date(date).getTime() > Date.now()) err.date = "La date ne peut pas être dans le futur.";
    if (correction && !commentaire.trim()) err.motif = "Le motif est obligatoire pour une correction.";
    if (Object.keys(err).length) {
      setErrors(err);
      return;
    }
    setEnvoi(true);
    try {
      const releve = await api.post<{ anomalie?: boolean }>(
        `/api/camions/${camionId}/compteur`,
        correction
          ? { correction: true, kilometrage: valeur, motif: commentaire.trim() }
          : { kilometrage: valeur, date: date || null, commentaire: commentaire.trim() || null }
      );
      if (correction) toast.success("Compteur corrigé", `${immatriculation} : ${km(valeur)}`);
      else if (releve?.anomalie)
        toast.info("Relevé enregistré, non appliqué", "Il est inférieur au compteur actuel et apparaît en ambre dans l'historique.");
      else toast.success("Relevé enregistré", `${immatriculation} : ${km(valeur)}`);
      onSaved();
    } catch (error) {
      toast.error("Relevé non enregistré", error instanceof Error ? error.message : undefined);
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      preventClose={envoi}
      title={`Nouveau relevé pour ${immatriculation}`}
      description={`Compteur actuel : ${km(kilometrageActuel)}`}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={envoi}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={envoi}>
            {correction ? "Corriger le compteur" : "Enregistrer le relevé"}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={submit} noValidate className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label="Kilométrage relevé *"
          type="number"
          inputMode="numeric"
          min={0}
          suffix="km"
          value={kmSaisi}
          onChange={(e) => {
            setKm(e.target.value);
            setErrors((p) => ({ ...p, km: undefined }));
          }}
          error={errors.km}
          hint={
            inferieur && !correction
              ? "Inférieur au compteur : le relevé sera conservé mais signalé, sans modifier le compteur."
              : undefined
          }
        />
        {!correction && (
          <Input
            label="Date du relevé"
            type="date"
            value={date}
            max={toDateInput(new Date())}
            onChange={(e) => {
              setDate(e.target.value);
              setErrors((p) => ({ ...p, date: undefined }));
            }}
            error={errors.date}
          />
        )}
        {isAdmin && (
          <div className="sm:col-span-2">
            <Checkbox
              checked={correction}
              onChange={(e) => setCorrection(e.target.checked)}
              label="Correction du compteur (administrateur)"
              description="Fixe le compteur à cette valeur, même inférieure. La correction et son motif sont historisés."
            />
          </div>
        )}
        <div className="sm:col-span-2">
          <Textarea
            label={correction ? "Motif de la correction *" : "Commentaire"}
            rows={2}
            maxLength={500}
            value={commentaire}
            onChange={(e) => {
              setCommentaire(e.target.value);
              setErrors((p) => ({ ...p, motif: undefined }));
            }}
            error={errors.motif}
            placeholder={correction ? "Ex. compteur remplacé au garage" : "Ex. relevé au retour du chargement"}
          />
        </div>
      </form>
    </Modal>
  );
}
