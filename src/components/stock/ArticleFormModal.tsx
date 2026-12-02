"use client";

import { useState } from "react";
import { Button, Input, Modal, Select, Textarea, useToast } from "@/components/ui";
import { api } from "@/lib/api-client";
import { fcfa } from "@/lib/format";
import { CATEGORIES, UNITES } from "./labels";
import type { Article } from "./types";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  article?: Article | null;
  onSaved: () => void;
}

interface FormState {
  reference: string;
  designation: string;
  categorie: string;
  unite: string;
  seuilAlerte: string;
  emplacement: string;
  fournisseur: string;
  notes: string;
  stockInitial: string;
  prixInitial: string;
}

const VIDE: FormState = {
  reference: "",
  designation: "",
  categorie: "autre",
  unite: "piece",
  seuilAlerte: "",
  emplacement: "",
  fournisseur: "",
  notes: "",
  stockInitial: "",
  prixInitial: "",
};

/** Le formulaire n'est monté qu'à l'ouverture : son état repart toujours de l'article. */
export function ArticleFormModal(props: Props) {
  return props.isOpen ? <ArticleDialog {...props} /> : null;
}

function etatInitial(article?: Article | null): FormState {
  if (!article) return VIDE;
  return {
    ...VIDE,
    reference: article.reference,
    designation: article.designation,
    categorie: article.categorie,
    unite: article.unite,
    seuilAlerte: article.seuilAlerte ? String(article.seuilAlerte) : "",
    emplacement: article.emplacement ?? "",
    fournisseur: article.fournisseur ?? "",
    notes: article.notes ?? "",
  };
}

function ArticleDialog({ onClose, article, onSaved }: Props) {
  const toast = useToast();
  const edition = !!article;
  const [form, setForm] = useState<FormState>(() => etatInitial(article));
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [saving, setSaving] = useState(false);

  const set = (key: keyof FormState) => (value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const valider = () => {
    const e: typeof errors = {};
    if (!form.reference.trim()) e.reference = "Indiquez une référence (code interne ou référence fabricant).";
    if (!form.designation.trim()) e.designation = "Indiquez la désignation de l'article.";
    if (form.seuilAlerte && Number(form.seuilAlerte) < 0) e.seuilAlerte = "Le seuil ne peut pas être négatif.";
    if (!edition && Number(form.stockInitial) > 0 && !(Number(form.prixInitial) >= 0 && form.prixInitial !== "")) {
      e.prixInitial = "Indiquez le prix d'achat unitaire pour valoriser le stock initial.";
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const enregistrer = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!valider()) return;
    setSaving(true);
    try {
      const payload = {
        reference: form.reference,
        designation: form.designation,
        categorie: form.categorie,
        unite: form.unite,
        seuilAlerte: form.seuilAlerte || 0,
        emplacement: form.emplacement,
        fournisseur: form.fournisseur,
        notes: form.notes,
        ...(edition ? {} : { stockInitial: form.stockInitial || 0, prixInitial: form.prixInitial || 0 }),
      };
      if (edition && article) await api.put(`/api/stock/articles/${article.id}`, payload);
      else await api.post("/api/stock/articles", payload);
      toast.success(edition ? "Article mis à jour" : "Article créé");
      onSaved();
      onClose();
    } catch (error) {
      toast.error("Enregistrement impossible", (error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const valeurInitiale = Number(form.stockInitial || 0) * Number(form.prixInitial || 0);

  return (
    <Modal
      isOpen
      onClose={onClose}
      preventClose={saving}
      size="lg"
      title={edition ? `Modifier ${article?.reference}` : "Nouvel article"}
      description={edition ? "La quantité en stock se corrige par un inventaire, pas ici." : "Pièce, consommable ou lubrifiant tenu en magasin."}
      footer={
        <>
          <Button variant="secondary" type="button" onClick={onClose} disabled={saving}>
            Annuler
          </Button>
          <Button type="submit" form="article-form" loading={saving}>
            {edition ? "Enregistrer" : "Créer l'article"}
          </Button>
        </>
      }
    >
      <form id="article-form" onSubmit={enregistrer} className="space-y-5" noValidate>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <Input
            label="Référence *"
            value={form.reference}
            onChange={(e) => set("reference")(e.target.value.toUpperCase())}
            error={errors.reference}
            placeholder="FH-1234"
            autoComplete="off"
          />
          <Input
            label="Désignation *"
            value={form.designation}
            onChange={(e) => set("designation")(e.target.value)}
            error={errors.designation}
            placeholder="Filtre à huile moteur"
          />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Select label="Catégorie" value={form.categorie} onChange={set("categorie")} options={CATEGORIES} />
          <Select label="Unité" value={form.unite} onChange={set("unite")} options={UNITES.map((u) => ({ value: u.value, label: u.label }))} />
          <Input
            label="Seuil d'alerte"
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            value={form.seuilAlerte}
            onChange={(e) => set("seuilAlerte")(e.target.value)}
            error={errors.seuilAlerte}
            hint="Alerte quand le stock descend à ce niveau."
          />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="Fournisseur habituel" value={form.fournisseur} onChange={(e) => set("fournisseur")(e.target.value)} />
          <Input label="Emplacement" value={form.emplacement} onChange={(e) => set("emplacement")(e.target.value)} placeholder="Magasin A, étagère 3" />
        </div>

        {!edition && (
          <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Stock initial</p>
            <p className="mt-0.5 text-xs text-slate-500">Facultatif. Enregistré comme une première entrée en stock.</p>
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Quantité en magasin"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={form.stockInitial}
                onChange={(e) => set("stockInitial")(e.target.value)}
              />
              <Input
                label="Prix d'achat unitaire"
                type="number"
                inputMode="decimal"
                min={0}
                suffix="F CFA"
                value={form.prixInitial}
                onChange={(e) => set("prixInitial")(e.target.value)}
                error={errors.prixInitial}
                hint={valeurInitiale > 0 ? `Valeur du stock initial : ${fcfa(valeurInitiale)}` : undefined}
              />
            </div>
          </div>
        )}

        <Textarea label="Notes" value={form.notes} onChange={(e) => set("notes")(e.target.value)} rows={2} placeholder="Compatibilité, équivalences…" />
      </form>
    </Modal>
  );
}
