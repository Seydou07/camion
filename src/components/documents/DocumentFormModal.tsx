"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import { Info } from "lucide-react";
import { Button, DetailList, FileDrop, Input, Modal, Select, Textarea, useToast, type PendingFile, type SelectOption } from "@/components/ui";
import { api } from "@/lib/api-client";
import { fetcher } from "@/lib/fetcher";
import { date, dateCourte, joursRestants, toDateInput } from "@/lib/format";
import { CHAUFFEUR_STATUTS, nomComplet, statusOf } from "@/lib/labels";
import {
  categorieConfig,
  cleType,
  entiteTypePourCategorie,
  libelleType,
  TAILLE_MAX_OCTETS,
  tailleFichier,
  TYPES_DOCUMENT,
  TYPES_FICHIER_ACCEPTES,
  typeDocument,
} from "./config";
import { RattachementLabel } from "./parts";
import type { CamionRef, ChauffeurRef, DocCategorie, DocumentItem, ResolveRattachement, VoyageRef } from "./types";

const FORM_ID = "document-form";

export type DocumentFormMode =
  | { kind: "create"; categorie?: DocCategorie; typeKey?: string; entiteId?: number | null; remplace?: DocumentItem }
  | { kind: "edit"; doc: DocumentItem };

interface DocumentFormModalProps {
  mode: DocumentFormMode;
  onClose: () => void;
  onSaved: (doc: DocumentItem) => void;
  documents: DocumentItem[];
  camions: CamionRef[];
  chauffeurs: ChauffeurRef[];
  resolve: ResolveRattachement;
}

type Errors = Partial<Record<"file" | "type" | "entite" | "nom" | "dateExpiration", string>>;

const TYPE_OPTIONS: SelectOption[] = TYPES_DOCUMENT.map((t) => {
  const cat = categorieConfig(t.categorie);
  return {
    value: t.key,
    label: t.value === "autre" ? `Autre document (${cat.label.toLowerCase()})` : t.label,
    description: t.avecExpiration ? `${cat.label} · avec date d'expiration` : cat.label,
  };
});

function premierTypeDe(categorie: DocCategorie): string {
  return TYPES_DOCUMENT.find((t) => t.categorie === categorie)?.key ?? TYPES_DOCUMENT[0].key;
}

export function DocumentFormModal({ mode, onClose, onSaved, documents, camions, chauffeurs, resolve }: DocumentFormModalProps) {
  const toast = useToast();
  const editing = mode.kind === "edit" ? mode.doc : null;
  const remplace = mode.kind === "create" ? mode.remplace : undefined;

  const [typeKey, setTypeKey] = useState<string>(() => {
    if (mode.kind === "edit") return cleType(mode.doc.categorie, mode.doc.type);
    if (mode.typeKey) return mode.typeKey;
    return premierTypeDe(mode.categorie ?? "vehicule");
  });
  const [entiteId, setEntiteId] = useState<string>(() => {
    const id = mode.kind === "edit" ? mode.doc.entiteId : mode.entiteId;
    return id != null ? String(id) : "";
  });
  const [nom, setNom] = useState(editing?.nom ?? "");
  const [nomTouched, setNomTouched] = useState(!!editing);
  const [reference, setReference] = useState(editing?.reference ?? "");
  const [dateExpiration, setDateExpiration] = useState(toDateInput(editing?.dateExpiration));
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);

  const typeDoc = typeDocument(typeKey.split(":")[0], typeKey.split(":")[1]);
  const categorie: DocCategorie = editing?.categorie ?? typeDoc?.categorie ?? "entreprise";
  const catCfg = categorieConfig(categorie);
  const expirationRequise = !!typeDoc?.avecExpiration;

  // Les voyages ne sont chargés que si le type choisi les concerne.
  const voyagesSwr = useSWR<VoyageRef[]>(!editing && categorie === "voyage" ? "/api/voyages" : null, fetcher);
  const voyages = useMemo(() => (Array.isArray(voyagesSwr.data) ? voyagesSwr.data : []), [voyagesSwr.data]);

  // Libère les aperçus locaux à la fermeture.
  const filesRef = useRef(files);
  useEffect(() => {
    filesRef.current = files;
  }, [files]);
  useEffect(() => () => filesRef.current.forEach((f) => URL.revokeObjectURL(f.preview)), []);

  const entiteOptions: SelectOption[] = useMemo(() => {
    if (categorie === "vehicule")
      return camions.map((c) => ({
        value: String(c.id),
        label: c.immatriculation,
        description: [c.marque, c.modele].filter(Boolean).join(" ") || undefined,
      }));
    if (categorie === "chauffeur")
      return chauffeurs.map((c) => ({
        value: String(c.id),
        label: nomComplet(c) || c.nom,
        description: c.statut ? statusOf(CHAUFFEUR_STATUTS, c.statut).label : undefined,
      }));
    if (categorie === "voyage")
      return voyages.map((v) => ({
        value: String(v.id),
        label: v.numeroVoyage,
        description: [v.destination, dateCourte(v.dateDebut), v.camion?.immatriculation].filter(Boolean).join(" · "),
      }));
    return [];
  }, [categorie, camions, chauffeurs, voyages]);

  const entiteLabel = entiteOptions.find((o) => o.value === entiteId)?.label;
  const nomAuto = typeDoc ? [typeDoc.value === "autre" ? "" : typeDoc.label, entiteLabel].filter(Boolean).join(" – ") : "";
  const nomAffiche = nomTouched ? nom : nomAuto;

  // L'API archive automatiquement le document actif du même type pour la même entité.
  const documentRemplace = useMemo(() => {
    if (editing || !typeDoc || typeDoc.value === "autre" || categorie === "entreprise" || !entiteId) return null;
    return (
      documents.find(
        (d) =>
          d.statut === "actif" &&
          d.categorie === categorie &&
          d.type === typeDoc.value &&
          d.entiteType === entiteTypePourCategorie(categorie) &&
          d.entiteId === Number(entiteId)
      ) ?? null
    );
  }, [editing, typeDoc, categorie, entiteId, documents]);

  const joursAvantExpiration = joursRestants(dateExpiration);
  const dateHint =
    joursAvantExpiration !== null && joursAvantExpiration < 0
      ? "Cette date est déjà passée : le document sera classé comme expiré."
      : expirationRequise
        ? "Sert aux alertes de renouvellement."
        : "Facultative pour ce type de document.";

  const clearError = (key: keyof Errors) => setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));

  const ajouterFichier = (added: PendingFile[]) => {
    const [first, ...rest] = added;
    rest.forEach((f) => URL.revokeObjectURL(f.preview));
    if (!first) return;
    if (!TYPES_FICHIER_ACCEPTES.includes(first.file.type)) {
      URL.revokeObjectURL(first.preview);
      setErrors((e) => ({ ...e, file: "Format non accepté : choisissez une photo (JPG, PNG, WebP) ou un PDF." }));
      return;
    }
    if (first.file.size > TAILLE_MAX_OCTETS) {
      URL.revokeObjectURL(first.preview);
      setErrors((e) => ({ ...e, file: `Fichier trop lourd (${tailleFichier(first.file.size)}) : 8 Mo maximum.` }));
      return;
    }
    files.forEach((f) => URL.revokeObjectURL(f.preview));
    setFiles([first]);
    clearError("file");
  };

  const retirerFichier = () => {
    files.forEach((f) => URL.revokeObjectURL(f.preview));
    setFiles([]);
  };

  const changerType = (key: string) => {
    const next = TYPES_DOCUMENT.find((t) => t.key === key);
    if (next && next.categorie !== categorie) setEntiteId("");
    setTypeKey(key);
    clearError("type");
    clearError("dateExpiration");
  };

  const valider = (): Errors => {
    const e: Errors = {};
    if (!editing && files.length === 0) e.file = "Ajoutez la photo ou le PDF du document.";
    if (!editing && !typeDoc) e.type = "Choisissez le type de document.";
    if (!editing && categorie !== "entreprise" && !entiteId) e.entite = `Choisissez le ${catCfg.entiteLabel?.toLowerCase()} concerné.`;
    if (!nomAffiche.trim()) e.nom = "Le nom est obligatoire.";
    else if (nomAffiche.trim().length > 200) e.nom = "200 caractères maximum.";
    if (expirationRequise && !dateExpiration) e.dateExpiration = "La date d'expiration est obligatoire pour ce type de document.";
    else if (dateExpiration && joursAvantExpiration === null) e.dateExpiration = "Date invalide.";
    return e;
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const e = valider();
    setErrors(e);
    if (Object.values(e).some(Boolean)) return;

    setSaving(true);
    try {
      let saved: DocumentItem;
      if (editing) {
        saved = await api.put<DocumentItem>(`/api/documents/${editing.id}`, {
          nom: nomAffiche.trim(),
          reference: reference.trim() || null,
          dateExpiration: dateExpiration || null,
          notes: notes.trim() || null,
        });
        toast.success("Document modifié");
      } else {
        const fd = new FormData();
        fd.append("file", files[0].file);
        fd.append("nom", nomAffiche.trim());
        fd.append("type", typeDoc!.value);
        fd.append("categorie", categorie);
        fd.append("entiteType", entiteTypePourCategorie(categorie));
        if (categorie !== "entreprise") fd.append("entiteId", entiteId);
        if (reference.trim()) fd.append("reference", reference.trim());
        if (dateExpiration) fd.append("dateExpiration", dateExpiration);
        if (notes.trim()) fd.append("notes", notes.trim());
        saved = await api.post<DocumentItem>("/api/documents", fd);
        toast.success(
          "Document ajouté",
          documentRemplace ? `« ${documentRemplace.nom} » a été archivé.` : undefined
        );
      }
      onSaved(saved);
    } catch (err) {
      toast.error(editing ? "Modification impossible" : "Ajout impossible", err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const title = editing ? "Modifier le document" : remplace ? "Remplacer le document" : "Ajouter un document";
  const description = editing
    ? `${libelleType(editing.categorie, editing.type)} · ${catCfg.label}`
    : remplace
      ? `Nouvelle version de « ${remplace.nom} » ; l'ancienne sera archivée.`
      : "Photo prise au téléphone ou fichier PDF.";

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={title}
      description={description}
      size="lg"
      preventClose={saving}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={saving}>
            {editing ? "Enregistrer" : "Ajouter le document"}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={submit} noValidate className="space-y-5">
        {editing ? (
          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/40">
            <DetailList
              items={[
                { label: "Type", value: libelleType(editing.categorie, editing.type) },
                { label: catCfg.entiteLabel ?? "Rattachement", value: <RattachementLabel value={resolve(editing)} compact /> },
                { label: "Fichier", value: editing.nomFichier ?? "—", full: true },
              ]}
            />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pour changer le fichier, utilisez « Remplacer » : un nouveau document est créé et celui-ci est archivé.
            </p>
          </div>
        ) : (
          <>
            <div className="space-y-1.5">
              <p className="text-[13px] font-medium text-slate-700 dark:text-slate-300">
                Fichier<span className="ml-0.5 text-red-600">*</span>
              </p>
              <FileDrop
                files={files}
                onAdd={ajouterFichier}
                onRemove={retirerFichier}
                multiple={false}
                accept={TYPES_FICHIER_ACCEPTES.join(",")}
                label={files.length ? "Choisir un autre fichier" : "Photographier ou choisir un fichier"}
                hint="JPG, PNG, WebP ou PDF, 8 Mo maximum"
                disabled={saving}
              />
              {errors.file && <p className="text-xs text-red-600 dark:text-red-400">{errors.file}</p>}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Select
                label="Type de document *"
                value={typeKey}
                onChange={changerType}
                options={TYPE_OPTIONS}
                error={errors.type}
                disabled={!!remplace}
                hint={`Catégorie : ${catCfg.label}`}
              />
              {categorie !== "entreprise" ? (
                <Select
                  label={`${catCfg.entiteLabel} *`}
                  value={entiteId}
                  onChange={(v) => {
                    setEntiteId(v);
                    clearError("entite");
                  }}
                  options={entiteOptions}
                  placeholder={
                    categorie === "voyage" && voyagesSwr.isLoading
                      ? "Chargement des voyages…"
                      : `Choisir un ${catCfg.entiteLabel?.toLowerCase()}`
                  }
                  disabled={!!remplace || (categorie === "voyage" && voyagesSwr.isLoading)}
                  error={errors.entite}
                />
              ) : (
                <div className="hidden sm:block" />
              )}
            </div>

            {documentRemplace && (
              <div className="flex gap-3 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-[13px] text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200">
                <Info className="mt-px size-4 shrink-0" />
                <p>
                  Le document actif « {documentRemplace.nom} »
                  {documentRemplace.dateExpiration ? ` (échéance ${date(documentRemplace.dateExpiration)})` : ""} sera archivé
                  automatiquement. Il restera consultable dans les archives.
                </p>
              </div>
            )}
          </>
        )}

        <Input
          label="Nom du document *"
          value={nomAffiche}
          onChange={(e) => {
            setNom(e.target.value);
            setNomTouched(true);
            clearError("nom");
          }}
          maxLength={200}
          placeholder="Ex. : Assurance 2027 – 11 BF 2345"
          error={errors.nom}
          hint={!nomTouched && !editing ? "Proposé à partir du type et du rattachement." : undefined}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Référence"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            maxLength={100}
            placeholder="N° de police, de permis, de quittance"
          />
          <Input
            label={expirationRequise ? "Date d'expiration *" : "Date d'expiration"}
            type="date"
            value={dateExpiration}
            onChange={(e) => {
              setDateExpiration(e.target.value);
              clearError("dateExpiration");
            }}
            error={errors.dateExpiration}
            hint={dateHint}
          />
        </div>

        <Textarea label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={5000} />
      </form>
    </Modal>
  );
}
