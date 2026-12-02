"use client";

import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { ExternalLink, Upload } from "lucide-react";
import {
  Button,
  DataTable,
  FileDrop,
  Input,
  Modal,
  Select,
  TableCard,
  useToast,
  type Column,
  type PendingFile,
} from "@/components/ui";
import { api } from "@/lib/api-client";
import { fetcher } from "@/lib/fetcher";
import { cn } from "@/lib/utils";
import { dateCourte, echeance, toneEcheance } from "@/lib/format";
import { TYPES_VEHICULE } from "@/lib/documents";
import { humanize } from "@/lib/labels";
import { toneText } from "../cells";
import type { DocumentCamion } from "../types";

const typeLabel = (t: string) => TYPES_VEHICULE.find((x) => x.value === t)?.label ?? humanize(t);

interface Props {
  camionId: number;
  immatriculation: string;
}

export function OngletDocuments({ camionId, immatriculation }: Props) {
  const [ajoutOuvert, setAjoutOuvert] = useState(false);
  const { data, error, isLoading, mutate } = useSWR<DocumentCamion[]>(
    `/api/documents?entiteType=CAMION&entiteId=${camionId}`,
    fetcher
  );
  const documents = Array.isArray(data) ? data : [];

  const columns: Column<DocumentCamion>[] = [
    {
      key: "nom",
      header: "Document",
      render: (d) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-slate-900 dark:text-slate-100">{d.nom}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{typeLabel(d.type)}</p>
        </div>
      ),
    },
    {
      key: "reference",
      header: "Référence",
      hideBelow: "md",
      render: (d) => d.reference || <span className="text-slate-400">—</span>,
    },
    {
      key: "expiration",
      header: "Expiration",
      render: (d) =>
        d.dateExpiration ? (
          <span className="inline-flex flex-col leading-tight">
            <span className="whitespace-nowrap">{dateCourte(d.dateExpiration)}</span>
            <span className={cn("text-xs", toneText[toneEcheance(d.dateExpiration)])}>{echeance(d.dateExpiration)}</span>
          </span>
        ) : (
          <span className="text-slate-400">Sans échéance</span>
        ),
    },
    {
      key: "ajout",
      header: "Ajouté le",
      hideBelow: "sm",
      render: (d) => <span className="whitespace-nowrap">{dateCourte(d.createdAt)}</span>,
    },
    {
      key: "ouvrir",
      header: <span className="sr-only">Ouvrir</span>,
      align: "right",
      className: "w-px",
      render: (d) => (
        <a
          href={d.cheminFichier}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] font-medium text-brand-700 hover:underline dark:text-brand-300"
        >
          Ouvrir <ExternalLink className="size-3.5" />
        </a>
      ),
    },
  ];

  return (
    <TableCard>
      <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Documents du véhicule</h2>
          <p className="text-[13px] text-slate-500 dark:text-slate-400">
            Carte grise, assurance, visite technique, factures.{" "}
            <Link href="/documents" className="text-brand-700 hover:underline dark:text-brand-300">
              Tous les documents
            </Link>
          </p>
        </div>
        <Button type="button" variant="secondary" icon={<Upload className="size-4" />} onClick={() => setAjoutOuvert(true)}>
          Ajouter un document
        </Button>
      </div>
      <DataTable
        columns={columns}
        data={documents}
        loading={isLoading}
        emptyMessage={error ? "Documents indisponibles" : "Aucun document pour ce camion"}
        emptyDescription={error instanceof Error ? error.message : "Ajoutez la carte grise et l'attestation d'assurance."}
      />
      {ajoutOuvert && (
        <AjoutDocumentModal
          camionId={camionId}
          immatriculation={immatriculation}
          onClose={() => setAjoutOuvert(false)}
          onSaved={() => {
            setAjoutOuvert(false);
            void mutate();
          }}
        />
      )}
    </TableCard>
  );
}

/* --------------------------------------------------------------------------
   Ajout d'un document rattaché au camion
   -------------------------------------------------------------------------- */
function AjoutDocumentModal({
  camionId,
  immatriculation,
  onClose,
  onSaved,
}: {
  camionId: number;
  immatriculation: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [type, setType] = useState("carte_grise");
  const [nom, setNom] = useState(`Carte grise ${immatriculation}`);
  const [nomModifie, setNomModifie] = useState(false);
  const [reference, setReference] = useState("");
  const [expiration, setExpiration] = useState("");
  const [fichiers, setFichiers] = useState<PendingFile[]>([]);
  const [erreurs, setErreurs] = useState<{ nom?: string; fichier?: string; expiration?: string }>({});
  const [envoi, setEnvoi] = useState(false);

  const config = TYPES_VEHICULE.find((t) => t.value === type);

  const changerType = (value: string) => {
    setType(value);
    if (!nomModifie) setNom(`${typeLabel(value)} ${immatriculation}`);
    if (!TYPES_VEHICULE.find((t) => t.value === value)?.avecExpiration) setExpiration("");
  };

  const envoyer = async (event: React.FormEvent) => {
    event.preventDefault();
    const e: typeof erreurs = {};
    if (!nom.trim()) e.nom = "Le nom est obligatoire.";
    if (!fichiers[0]) e.fichier = "Sélectionnez un fichier.";
    else if (fichiers[0].file.size > 8 * 1024 * 1024) e.fichier = "Le fichier dépasse 8 Mo.";
    if (expiration && new Date(expiration).getFullYear() < 1990) e.expiration = "Date invalide.";
    setErreurs(e);
    if (Object.keys(e).length) return;

    const form = new FormData();
    form.append("file", fichiers[0].file);
    form.append("nom", nom.trim());
    form.append("type", type);
    form.append("categorie", "vehicule");
    form.append("entiteType", "CAMION");
    form.append("entiteId", String(camionId));
    if (reference.trim()) form.append("reference", reference.trim());
    if (expiration) form.append("dateExpiration", expiration);

    setEnvoi(true);
    try {
      await api.post("/api/documents", form);
      toast.success("Document ajouté", nom.trim());
      onSaved();
    } catch (err) {
      toast.error("Document non ajouté", err instanceof Error ? err.message : undefined);
      setEnvoi(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="md"
      preventClose={envoi}
      title="Ajouter un document"
      description={`Rattaché au camion ${immatriculation}. Un document du même type déjà actif sera archivé.`}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={envoi}>
            Annuler
          </Button>
          <Button type="submit" form="document-camion-form" loading={envoi}>
            Ajouter le document
          </Button>
        </>
      }
    >
      <form id="document-camion-form" onSubmit={envoyer} noValidate className="space-y-4">
        <Select
          label="Type *"
          options={TYPES_VEHICULE.map((t) => ({ value: t.value, label: t.label }))}
          value={type}
          onChange={changerType}
        />
        <Input
          label="Nom *"
          value={nom}
          error={erreurs.nom}
          onChange={(e) => {
            setNom(e.target.value);
            setNomModifie(true);
          }}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="Référence" placeholder="N° de police, de PV…" value={reference} onChange={(e) => setReference(e.target.value)} />
          {config?.avecExpiration && (
            <Input
              label="Date d'expiration"
              type="date"
              value={expiration}
              error={erreurs.expiration}
              onChange={(e) => setExpiration(e.target.value)}
            />
          )}
        </div>
        <div className="space-y-1.5">
          <FileDrop
            files={fichiers}
            onAdd={(f) => {
              setFichiers(f.slice(0, 1));
              setErreurs((prev) => ({ ...prev, fichier: undefined }));
            }}
            onRemove={() => setFichiers([])}
            multiple={false}
            accept="image/jpeg,image/png,image/webp,application/pdf"
            label="Choisir le fichier"
            hint="Photo ou PDF, 8 Mo maximum"
            disabled={envoi}
          />
          {erreurs.fichier && <p className="text-xs text-red-600 dark:text-red-400">{erreurs.fichier}</p>}
        </div>
        {config?.avecExpiration && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            La date d&apos;expiration du document ne met pas à jour l&apos;échéance de la fiche camion : modifiez-la aussi
            dans la fiche si besoin.
          </p>
        )}
      </form>
    </Modal>
  );
}
