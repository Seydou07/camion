"use client";

import React from "react";
import useSWR from "swr";
import { Plus, Trash2 } from "lucide-react";
import {
  Button,
  Divider,
  Input,
  Modal,
  NativeSelect,
  Section,
  Select,
  SummaryRow,
  Textarea,
  useToast,
} from "@/components/ui";
import type { SelectOption } from "@/components/ui";
import { api } from "@/lib/api-client";
import { fetcher } from "@/lib/fetcher";
import { nombre } from "@/lib/format";
import { fcfa, km as formatKm, toDateInput } from "@/lib/format";
import { TYPES_REPARATION } from "@/lib/labels";
import {
  SOURCES_PAIEMENT,
  STATUTS_REPARATION,
  libelleType,
  type CamionLite,
  type CarteCarburantLite,
  type Reparation,
  type ReparationPrefill,
} from "./types";

interface MaintenanceFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Appelé après un enregistrement réussi (la fenêtre ne se ferme pas d'elle-même). */
  onSuccess: (reparation?: Reparation) => void;
  /** Réparation à modifier. Absent : création. */
  initialData?: Reparation | null;
  /** Préremplissage d'une nouvelle réparation (alerte, plan d'entretien, voyage). */
  prefill?: ReparationPrefill;
  camions: CamionLite[];
  cartesCarburant: CarteCarburantLite[];
}

interface LignePiece {
  key: number;
  /** Article du stock prélevé ("" = achat direct). */
  articleId: string;
  nom: string;
  quantite: string;
  prixUnitaire: string;
  sourcePaiement: string;
}

interface ArticleStockLite {
  id: number;
  reference: string;
  designation: string;
  unite: string;
  quantite: number;
  coutMoyen: number;
}

interface FormState {
  camionId: string;
  reference: string;
  type: string;
  statut: string;
  garage: string;
  description: string;
  date: string;
  dateFin: string;
  kilometrage: string;
  mainOeuvreCout: string;
  mainOeuvreSource: string;
  carteCarburantId: string;
}

type Errors = Partial<Record<keyof FormState | "pieces", string>> & { lignes?: Record<number, string> };

const FORM_ID = "form-reparation";

const STATUT_OPTIONS: SelectOption[] = ["en_cours", "terminee", "planifiee", "annulee"].map((value) => ({
  value,
  label: STATUTS_REPARATION[value].label,
  description:
    value === "terminee"
      ? "Clôt l'entretien planifié du même type"
      : value === "annulee"
        ? "Aucun impact sur le budget"
        : undefined,
}));

const SOURCE_OPTIONS: SelectOption[] = Object.entries(SOURCES_PAIEMENT).map(([value, label]) => ({ value, label }));

const toNum = (v: string) => {
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

export default function MaintenanceFormModal(props: MaintenanceFormModalProps) {
  if (!props.isOpen) return null;
  // Monté à chaque ouverture : l'état initial est recalculé à partir des props.
  return <ReparationForm {...props} />;
}

function etatInitial(initialData: Reparation | null | undefined, prefill: ReparationPrefill | undefined, camions: CamionLite[]): FormState {
  if (initialData) {
    return {
      camionId: String(initialData.camionId),
      reference: initialData.reference ?? "",
      type: initialData.type || "mecanique",
      statut: initialData.statut || "terminee",
      garage: initialData.garage ?? "",
      description: initialData.description ?? "",
      date: toDateInput(initialData.date) || toDateInput(new Date()),
      dateFin: toDateInput(initialData.dateFin),
      kilometrage: initialData.kilometrage ? String(initialData.kilometrage) : "",
      mainOeuvreCout: initialData.mainOeuvreCout ? String(initialData.mainOeuvreCout) : "",
      mainOeuvreSource: initialData.mainOeuvreSource ?? "budget_vehicule",
      carteCarburantId: initialData.carteCarburantId ? String(initialData.carteCarburantId) : "",
    };
  }
  const camionId = prefill?.camionId ? String(prefill.camionId) : "";
  const kmCamion = camions.find((c) => String(c.id) === camionId)?.kilometrageActuel;
  const kmInitial = prefill?.kilometrage ?? kmCamion;
  return {
    camionId,
    reference: "",
    type: prefill?.type || "mecanique",
    statut: prefill ? "terminee" : "en_cours",
    garage: "",
    description: prefill?.description ?? "",
    date: toDateInput(new Date()),
    dateFin: "",
    kilometrage: kmInitial ? String(kmInitial) : "",
    mainOeuvreCout: "",
    mainOeuvreSource: "budget_vehicule",
    carteCarburantId: "",
  };
}

function ReparationForm({ onClose, onSuccess, initialData, prefill, camions, cartesCarburant }: MaintenanceFormModalProps) {
  const toast = useToast();
  const nextKey = React.useRef(1);
  const newLigne = React.useCallback(
    (p?: Partial<LignePiece>): LignePiece => ({
      key: nextKey.current++,
      articleId: p?.articleId ?? "",
      nom: p?.nom ?? "",
      quantite: p?.quantite ?? "1",
      prixUnitaire: p?.prixUnitaire ?? "",
      sourcePaiement: p?.sourcePaiement ?? "budget_vehicule",
    }),
    []
  );

  const [form, setForm] = React.useState<FormState>(() => etatInitial(initialData, prefill, camions));
  const [pieces, setPieces] = React.useState<LignePiece[]>(() =>
    initialData?.piecesChangees?.length
      ? initialData.piecesChangees.map((p, i) => ({
          key: -(i + 1),
          articleId: p.articleId ? String(p.articleId) : "",
          nom: p.nom,
          quantite: String(p.quantite || 1),
          prixUnitaire: String(p.prixUnitaire ?? 0),
          sourcePaiement: p.sourcePaiement ?? "budget_vehicule",
        }))
      : [{ key: 0, articleId: "", nom: "", quantite: "1", prixUnitaire: "", sourcePaiement: "budget_vehicule" }]
  );
  const [errors, setErrors] = React.useState<Errors>({});
  const [submitting, setSubmitting] = React.useState(false);

  const isEdit = !!initialData;
  /** Plan d'entretien réalisé par cette réparation (« Marquer réalisée »). */
  const planLie = !isEdit ? (prefill?.maintenancePlanifieeId ?? null) : null;

  // Articles du magasin : une pièce prise en stock en sort automatiquement.
  const { data: articlesStock } = useSWR<ArticleStockLite[]>("/api/stock/articles?actif=true", fetcher);
  const articles = articlesStock ?? [];
  const articleOptions: SelectOption[] = [
    { value: "", label: "Achat direct (hors stock)" },
    ...articles.map((a) => ({
      value: String(a.id),
      label: `${a.reference} · ${a.designation}`,
      description: `En stock : ${nombre(a.quantite, 2)}`,
      disabled: a.quantite <= 0,
    })),
  ];
  // Quantités déjà prélevées par cette réparation (en modification) : elles restent disponibles.
  const dejaPreleve = (articleId: string) =>
    (initialData?.piecesChangees ?? [])
      .filter((p) => String(p.articleId ?? "") === articleId)
      .reduce((s, p) => s + (p.quantite || 0), 0);

  const choisirArticle = (key: number, value: string) => {
    const article = articles.find((a) => String(a.id) === value);
    setPieces((prev) =>
      prev.map((p) =>
        p.key === key
          ? {
              ...p,
              articleId: value,
              nom: article ? article.designation : p.nom,
              prixUnitaire: article ? String(Math.round(article.coutMoyen)) : p.prixUnitaire,
            }
          : p
      )
    );
  };
  const camion = camions.find((c) => String(c.id) === form.camionId);

  const set = <K extends keyof FormState>(field: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const onCamionChange = async (value: string) => {
    set("camionId", value);
    if (!value) return;
    const local = camions.find((c) => String(c.id) === value)?.kilometrageActuel;
    if (typeof local === "number") {
      setForm((prev) => ({ ...prev, kilometrage: local ? String(local) : prev.kilometrage }));
      return;
    }
    try {
      const c = await api.get<CamionLite>(`/api/camions/${value}`);
      if (c?.kilometrageActuel) setForm((prev) => ({ ...prev, kilometrage: String(c.kilometrageActuel) }));
    } catch {
      // Le kilométrage reste à saisir manuellement.
    }
  };

  const updatePiece = (key: number, field: keyof Omit<LignePiece, "key">, value: string) => {
    setPieces((prev) => prev.map((p) => (p.key === key ? { ...p, [field]: value } : p)));
    if (errors.lignes?.[key]) {
      setErrors((prev) => {
        const lignes = { ...prev.lignes };
        delete lignes[key];
        return { ...prev, lignes };
      });
    }
  };

  /* ---------------------------- Totaux en direct --------------------------- */
  const lignesRemplies = pieces.filter((p) => p.nom.trim() !== "");
  const totalPiecesValue = lignesRemplies.reduce((s, p) => s + toNum(p.quantite) * toNum(p.prixUnitaire), 0);
  const mainOeuvre = toNum(form.mainOeuvreCout);
  const total = totalPiecesValue + mainOeuvre;

  const parSource: Record<string, number> = {};
  if (mainOeuvre > 0) parSource[form.mainOeuvreSource] = (parSource[form.mainOeuvreSource] ?? 0) + mainOeuvre;
  for (const p of lignesRemplies) {
    const montant = toNum(p.quantite) * toNum(p.prixUnitaire);
    if (montant > 0) parSource[p.sourcePaiement] = (parSource[p.sourcePaiement] ?? 0) + montant;
  }
  const montantCarte = parSource.carte_carburant ?? 0;
  const carteRequise = montantCarte > 0 && form.statut !== "annulee";

  /* ------------------------------- Validation ------------------------------ */
  const valider = (): Errors => {
    const e: Errors = {};
    if (!form.camionId) e.camionId = "Choisissez le camion.";
    if (!form.type) e.type = "Choisissez le type d'intervention.";
    if (!form.garage.trim()) e.garage = "Indiquez le garage ou le prestataire.";
    if (!form.description.trim()) e.description = "Décrivez l'intervention.";
    if (!form.date) e.date = "Indiquez la date de début.";
    if (form.dateFin && form.date && form.dateFin < form.date) e.dateFin = "La date de fin précède la date de début.";
    if (form.kilometrage && (!Number.isInteger(toNum(form.kilometrage)) || toNum(form.kilometrage) < 0)) {
      e.kilometrage = "Kilométrage entier et positif attendu.";
    }
    if (form.mainOeuvreCout && toNum(form.mainOeuvreCout) < 0) e.mainOeuvreCout = "Montant positif attendu.";
    const lignes: Record<number, string> = {};
    for (const p of pieces) {
      const vide = !p.nom.trim() && !p.prixUnitaire && (p.quantite === "" || p.quantite === "1");
      if (vide) continue;
      if (!p.nom.trim()) lignes[p.key] = "Désignation manquante.";
      else if (!Number.isInteger(toNum(p.quantite)) || toNum(p.quantite) < 1) lignes[p.key] = "Quantité entière d'au moins 1.";
      else if (p.prixUnitaire === "" || toNum(p.prixUnitaire) < 0) lignes[p.key] = "Prix unitaire manquant.";
      else if (p.articleId) {
        const article = articles.find((a) => String(a.id) === p.articleId);
        const disponible = (article?.quantite ?? 0) + dejaPreleve(p.articleId);
        const demande = pieces.filter((x) => x.articleId === p.articleId).reduce((s, x) => s + toNum(x.quantite), 0);
        if (article && demande > disponible) lignes[p.key] = `Stock insuffisant : ${nombre(disponible, 2)} disponible(s).`;
      }
    }
    if (Object.keys(lignes).length) e.lignes = lignes;
    if (carteRequise && !form.carteCarburantId) e.carteCarburantId = "Choisissez la carte carburant débitée.";
    return e;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const e = valider();
    if (Object.keys(e).length > 0) {
      setErrors(e);
      toast.error("Formulaire incomplet", "Corrigez les champs signalés.");
      return;
    }
    setSubmitting(true);
    const payload = {
      camionId: Number(form.camionId),
      reference: form.reference.trim() || null,
      type: form.type,
      statut: form.statut,
      garage: form.garage.trim(),
      description: form.description.trim(),
      date: form.date,
      dateFin: form.dateFin || null,
      kilometrage: form.kilometrage ? Math.round(toNum(form.kilometrage)) : 0,
      mainOeuvreCout: mainOeuvre,
      mainOeuvreSource: form.mainOeuvreSource,
      carteCarburantId: carteRequise ? Number(form.carteCarburantId) : null,
      ...(planLie ? { maintenancePlanifieeId: planLie } : {}),
      piecesChangees: lignesRemplies.map((p) => ({
        nom: p.nom.trim(),
        quantite: Math.round(toNum(p.quantite)),
        prixUnitaire: toNum(p.prixUnitaire),
        sourcePaiement: p.sourcePaiement,
        articleId: p.articleId ? Number(p.articleId) : null,
      })),
    };
    try {
      const saved = isEdit
        ? await api.put<Reparation>(`/api/reparations/${initialData!.id}`, payload)
        : await api.post<Reparation>("/api/reparations", payload);
      onSuccess(saved);
    } catch (err) {
      toast.error("Enregistrement impossible", err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  /* -------------------------------- Options -------------------------------- */
  const camionOptions: SelectOption[] = camions.map((c) => ({
    value: String(c.id),
    label: c.immatriculation,
    description: [c.marque, c.modele].filter(Boolean).join(" ") || undefined,
  }));
  const typeOptions: SelectOption[] = Object.entries(TYPES_REPARATION).map(([value, label]) => ({ value, label }));
  if (form.type && !TYPES_REPARATION[form.type]) typeOptions.push({ value: form.type, label: libelleType(form.type) });
  const carteOptions: SelectOption[] = cartesCarburant.map((c) => ({
    value: String(c.id),
    label: c.numeroCarte,
    description: `Solde : ${fcfa(c.solde)}${c.statut && c.statut !== "actif" ? ` · ${c.statut}` : ""}`,
    disabled: !!c.statut && c.statut !== "actif" && String(c.id) !== form.carteCarburantId,
  }));

  const kmActuel = camion?.kilometrageActuel;
  const titre = isEdit ? `Modifier la réparation ${initialData!.reference || ""}`.trim() : "Nouvelle réparation";

  return (
    <Modal
      isOpen
      onClose={onClose}
      preventClose={submitting}
      size="xl"
      title={titre}
      description={
        isEdit
          ? "Les montants sont recalculés et le budget du véhicule est mis à jour."
          : "Pièces, main d'œuvre et kilométrage au moment de l'intervention."
      }
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={submitting}>
            {isEdit ? "Enregistrer les modifications" : "Enregistrer la réparation"}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={handleSubmit} noValidate className="space-y-6">
        <Section title="Intervention">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Camion *"
              placeholder="Choisir un camion"
              value={form.camionId}
              onChange={onCamionChange}
              options={camionOptions}
              error={errors.camionId}
              disabled={isEdit}
              hint={isEdit ? "Le camion d'une réparation enregistrée ne peut pas être changé." : undefined}
            />
            <Select
              label="Type d'intervention *"
              value={form.type}
              onChange={(v) => set("type", v)}
              options={typeOptions}
              error={errors.type}
            />
            <Input
              label="Garage ou prestataire *"
              value={form.garage}
              onChange={(e) => set("garage", e.target.value)}
              error={errors.garage}
              placeholder="Ex. Garage Ouédraogo, Ouaga 2000"
              maxLength={200}
            />
            <Input
              label="Référence"
              value={form.reference}
              onChange={(e) => set("reference", e.target.value)}
              placeholder="N° de facture ou de bon"
              hint="Facultatif"
              maxLength={100}
            />
            <div className="sm:col-span-2">
              <Textarea
                label="Description *"
                value={form.description}
                onChange={(e) => set("description", e.target.value)}
                error={errors.description}
                placeholder="Travaux réalisés, panne constatée…"
                rows={3}
                maxLength={5000}
              />
            </div>
          </div>
        </Section>

        <Divider />

        <Section title="Dates, kilométrage et statut">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Input label="Date de début *" type="date" value={form.date} onChange={(e) => set("date", e.target.value)} error={errors.date} />
            <Input
              label="Date de fin"
              type="date"
              value={form.dateFin}
              min={form.date || undefined}
              onChange={(e) => set("dateFin", e.target.value)}
              error={errors.dateFin}
            />
            <Input
              label="Kilométrage"
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              suffix="km"
              value={form.kilometrage}
              onChange={(e) => set("kilometrage", e.target.value)}
              error={errors.kilometrage}
              hint={typeof kmActuel === "number" ? `Compteur actuel : ${formatKm(kmActuel)}` : undefined}
            />
            <Select
              label="Statut *"
              value={form.statut}
              onChange={(v) => set("statut", v)}
              options={STATUT_OPTIONS}
              hint={
                planLie
                  ? form.statut === "terminee"
                    ? "Clôt l'entretien planifié et programme le cycle suivant."
                    : "L'entretien planifié sera clôturé quand la réparation sera terminée."
                  : undefined
              }
            />
          </div>
        </Section>

        <Divider />

        <Section
          title="Pièces changées"
          description={
            articles.length > 0
              ? "Choisissez un article du magasin pour le sortir du stock automatiquement. Les lignes sans désignation sont ignorées."
              : "Les lignes sans désignation sont ignorées."
          }
          action={
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon={<Plus />}
              onClick={() => setPieces((prev) => [...prev, newLigne()])}
            >
              Ajouter une pièce
            </Button>
          }
        >
          <div className="space-y-3">
            <div className="hidden grid-cols-12 gap-2 px-0.5 text-xs font-medium text-slate-500 dark:text-slate-400 sm:grid">
              <span className="col-span-4">Désignation</span>
              <span className="col-span-1 text-right">Qté</span>
              <span className="col-span-2 text-right">Prix unitaire</span>
              <span className="col-span-2 text-right">Total</span>
              <span className="col-span-2">Payé par</span>
              <span className="col-span-1" />
            </div>
            {pieces.map((p, index) => {
              const ligneTotal = toNum(p.quantite) * toNum(p.prixUnitaire);
              const err = errors.lignes?.[p.key];
              return (
                <div
                  key={p.key}
                  className="rounded-lg border border-slate-200 p-3 dark:border-slate-800 sm:border-0 sm:p-0"
                >
                  {articles.length > 0 && (
                    <div className="mb-2">
                      <Select
                        value={p.articleId}
                        onChange={(v) => choisirArticle(p.key, v)}
                        options={articleOptions}
                        placeholder="Achat direct (hors stock)"
                        searchable
                      />
                    </div>
                  )}
                  <div className="grid grid-cols-12 items-center gap-2">
                    <div className="col-span-12 sm:col-span-4">
                      <Input
                        aria-label={`Désignation de la pièce ${index + 1}`}
                        value={p.nom}
                        onChange={(e) => updatePiece(p.key, "nom", e.target.value)}
                        placeholder="Ex. Filtre à huile"
                        maxLength={200}
                      />
                    </div>
                    <div className="col-span-3 sm:col-span-1">
                      <Input
                        aria-label="Quantité"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        step={1}
                        value={p.quantite}
                        onChange={(e) => updatePiece(p.key, "quantite", e.target.value)}
                        className="text-right tabular"
                      />
                    </div>
                    <div className="col-span-5 sm:col-span-2">
                      <Input
                        aria-label="Prix unitaire"
                        type="number"
                        inputMode="decimal"
                        min={0}
                        value={p.prixUnitaire}
                        onChange={(e) => updatePiece(p.key, "prixUnitaire", e.target.value)}
                        placeholder="0"
                        suffix="F"
                        className="text-right tabular"
                      />
                    </div>
                    <p className="tabular col-span-4 text-right text-sm font-medium text-slate-900 dark:text-slate-100 sm:col-span-2">
                      {fcfa(ligneTotal)}
                    </p>
                    <div className="col-span-10 sm:col-span-2">
                      <NativeSelect
                        aria-label="Payé par"
                        value={p.sourcePaiement}
                        onChange={(v) => updatePiece(p.key, "sourcePaiement", v)}
                        options={SOURCE_OPTIONS}
                        className="w-full"
                      />
                    </div>
                    <div className="col-span-2 flex justify-end sm:col-span-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Retirer la pièce ${index + 1}`}
                        onClick={() =>
                          setPieces((prev) => (prev.length > 1 ? prev.filter((x) => x.key !== p.key) : [newLigne()]))
                        }
                        icon={<Trash2 />}
                      />
                    </div>
                  </div>
                  {err && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{err}</p>}
                </div>
              );
            })}
          </div>
        </Section>

        <Divider />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Section title="Main d'œuvre">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Montant"
                type="number"
                inputMode="decimal"
                min={0}
                suffix="F"
                value={form.mainOeuvreCout}
                onChange={(e) => set("mainOeuvreCout", e.target.value)}
                error={errors.mainOeuvreCout}
                placeholder="0"
              />
              <Select
                label="Payé par"
                value={form.mainOeuvreSource}
                onChange={(v) => set("mainOeuvreSource", v)}
                options={SOURCE_OPTIONS}
              />
              {carteRequise && (
                <div className="sm:col-span-2">
                  <Select
                    label="Carte carburant débitée *"
                    placeholder="Choisir la carte"
                    value={form.carteCarburantId}
                    onChange={(v) => set("carteCarburantId", v)}
                    options={carteOptions}
                    error={errors.carteCarburantId}
                    hint={`${fcfa(montantCarte)} seront débités de cette carte.`}
                  />
                </div>
              )}
            </div>
          </Section>

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/40">
            <SummaryRow label={`Pièces (${lignesRemplies.length})`} value={fcfa(totalPiecesValue)} />
            <SummaryRow label="Main d'œuvre" value={fcfa(mainOeuvre)} />
            {Object.entries(parSource).length > 1 &&
              Object.entries(parSource).map(([source, montant]) => (
                <SummaryRow key={source} label={<span className="pl-3">dont {SOURCES_PAIEMENT[source]?.toLowerCase() ?? source}</span>} value={fcfa(montant)} />
              ))}
            <SummaryRow label="Coût total" value={fcfa(total)} emphasis />
            {form.statut === "annulee" && (
              <p className="pt-1 text-xs text-slate-500 dark:text-slate-400">Réparation annulée : aucun montant n&apos;est imputé.</p>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}
