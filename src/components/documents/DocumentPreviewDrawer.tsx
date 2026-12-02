"use client";

import { useState } from "react";
import { Archive, ArchiveRestore, Download, ExternalLink, FileText, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { Button, DetailList, Drawer, Section } from "@/components/ui";
import { date, dateHeure } from "@/lib/format";
import {
  categorieConfig,
  estImage,
  estPdf,
  libelleType,
  lienTelechargement,
  SUPPRESSION_DISPONIBLE,
  tailleFichier,
} from "./config";
import { EcheanceBadge, libelleEcheance, RattachementLabel } from "./parts";
import type { DocumentItem, ResolveRattachement } from "./types";

interface DocumentPreviewDrawerProps {
  doc: DocumentItem | null;
  onClose: () => void;
  resolve: ResolveRattachement;
  canEdit: boolean;
  busy: boolean;
  onEdit: (doc: DocumentItem) => void;
  onReplace: (doc: DocumentItem) => void;
  onArchive: (doc: DocumentItem) => void;
  onRestore: (doc: DocumentItem) => void;
  onDelete: (doc: DocumentItem) => void;
}

export function DocumentPreviewDrawer({
  doc,
  onClose,
  resolve,
  canEdit,
  busy,
  onEdit,
  onReplace,
  onArchive,
  onRestore,
  onDelete,
}: DocumentPreviewDrawerProps) {
  if (!doc) return null;
  const archived = doc.statut === "archive";
  const categorie = categorieConfig(doc.categorie);

  return (
    <Drawer
      isOpen
      onClose={onClose}
      title={doc.nom}
      description={`${libelleType(doc.categorie, doc.type)} · ${categorie.label}`}
      headerAction={<EcheanceBadge doc={doc} />}
      footer={
        <>
          {canEdit && SUPPRESSION_DISPONIBLE && (
            <Button type="button" variant="ghost" icon={<Trash2 />} onClick={() => onDelete(doc)} className="mr-auto text-red-700 hover:bg-red-50 hover:text-red-800 dark:text-red-400 dark:hover:bg-red-950/50">
              Supprimer
            </Button>
          )}
          {canEdit &&
            (archived ? (
              <Button type="button" variant="secondary" icon={<ArchiveRestore />} loading={busy} onClick={() => onRestore(doc)}>
                Restaurer
              </Button>
            ) : (
              <>
                <Button type="button" variant="secondary" icon={<Archive />} loading={busy} onClick={() => onArchive(doc)}>
                  Archiver
                </Button>
                <Button type="button" variant="secondary" icon={<Pencil />} onClick={() => onEdit(doc)}>
                  Modifier
                </Button>
                <Button type="button" variant="secondary" icon={<RefreshCw />} onClick={() => onReplace(doc)}>
                  Remplacer
                </Button>
              </>
            ))}
          <a
            href={lienTelechargement(doc)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-brand-700 px-4 text-sm font-medium text-white transition-colors hover:bg-brand-800 dark:bg-brand-600 dark:hover:bg-brand-500"
          >
            <Download className="size-4" />
            Télécharger
          </a>
        </>
      }
    >
      <div className="space-y-6">
        {/* key : réinitialise l'état de chargement quand on passe d'un document à l'autre */}
        <FilePreview key={doc.id} doc={doc} />

        <Section title="Informations">
          <DetailList
            items={[
              { label: "Type", value: libelleType(doc.categorie, doc.type) },
              { label: "Catégorie", value: categorie.label },
              {
                label: categorie.entiteLabel ?? "Rattachement",
                value: <RattachementLabel value={resolve(doc)} />,
              },
              { label: "Référence", value: doc.reference },
              {
                label: "Échéance",
                value: doc.dateExpiration ? (
                  <>
                    {date(doc.dateExpiration)}
                    {!archived && (
                      <span className="ml-1.5 font-normal text-slate-500 dark:text-slate-400">
                        ({libelleEcheance(doc.dateExpiration).toLowerCase()})
                      </span>
                    )}
                  </>
                ) : (
                  "Sans échéance"
                ),
              },
              { label: "Statut", value: archived ? "Archivé" : "Actif" },
              { label: "Ajouté le", value: dateHeure(doc.createdAt) },
              { label: "Dernière modification", value: dateHeure(doc.updatedAt) },
              { label: "Notes", value: doc.notes ? <span className="whitespace-pre-line font-normal">{doc.notes}</span> : null, full: true },
            ]}
          />
        </Section>

        <Section title="Fichier">
          <DetailList
            items={[
              { label: "Nom du fichier", value: doc.nomFichier, full: true },
              { label: "Format", value: estPdf(doc) ? "PDF" : estImage(doc) ? "Image" : doc.mimeType },
              { label: "Taille", value: tailleFichier(doc.tailleOctets) },
            ]}
          />
        </Section>
      </div>
    </Drawer>
  );
}

function FilePreview({ doc }: { doc: DocumentItem }) {
  const [failed, setFailed] = useState(false);
  const image = estImage(doc);
  const pdf = estPdf(doc);

  const openLink = (
    <a
      href={doc.cheminFichier}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1.5 text-[13px] font-medium text-brand-700 hover:underline dark:text-brand-300"
    >
      <ExternalLink className="size-3.5" />
      Ouvrir dans un nouvel onglet
    </a>
  );

  if (image && !failed) {
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
          {/* eslint-disable-next-line @next/next/no-img-element -- fichier distant (Supabase Storage), dimensions inconnues */}
          <img
            src={doc.cheminFichier}
            alt={doc.nom}
            loading="lazy"
            onError={() => setFailed(true)}
            className="max-h-[60dvh] w-auto max-w-full object-contain"
          />
        </div>
        {openLink}
      </div>
    );
  }

  if (pdf) {
    return (
      <div className="space-y-2">
        <iframe
          src={`${doc.cheminFichier}#view=FitH`}
          title={`Aperçu de ${doc.nom}`}
          className="h-[60dvh] w-full rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950"
        />
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Sur téléphone, l&apos;aperçu peut ne pas s&apos;afficher : ouvrez le fichier directement.
        </p>
        {openLink}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-slate-300 px-6 py-10 text-center dark:border-slate-700">
      <FileText className="size-6 text-slate-400" />
      <p className="text-sm text-slate-600 dark:text-slate-400">
        {failed ? "L'aperçu n'a pas pu être chargé." : "Aperçu indisponible pour ce format."}
      </p>
      {openLink}
    </div>
  );
}
