"use client";

import { useMemo, useState } from "react";
import { Button, Input, Modal, SegmentedControl, Select, SummaryRow, Textarea, useToast } from "@/components/ui";
import { api } from "@/lib/api-client";
import { fcfa, toDateTimeLocal } from "@/lib/format";
import { qte, uniteCourte } from "./labels";
import type { Article, CamionOption, TypeMouvement } from "./types";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  articles: Article[];
  camions: CamionOption[];
  /** Article et type présélectionnés (depuis une ligne ou la fiche). */
  initial?: { articleId?: number; type?: TypeMouvement; quantite?: number } | null;
  onSaved: () => void;
}

const TITRES: Record<TypeMouvement, { titre: string; description: string; bouton: string }> = {
  ENTREE: {
    titre: "Entrée en stock",
    description: "Réception de pièces achetées. Le coût moyen est recalculé.",
    bouton: "Enregistrer l'entrée",
  },
  SORTIE: {
    titre: "Sortie de stock",
    description: "Pièces remises à l'atelier ou affectées à un camion.",
    bouton: "Enregistrer la sortie",
  },
  INVENTAIRE: {
    titre: "Correction d'inventaire",
    description: "Saisissez la quantité réellement comptée en magasin.",
    bouton: "Corriger le stock",
  },
};

/** Le formulaire n'est monté qu'à l'ouverture : son état repart toujours de zéro. */
export function MouvementModal(props: Props) {
  return props.isOpen ? <MouvementDialog {...props} /> : null;
}

function prixParDefaut(a: Article | undefined) {
  return a?.coutMoyen ? String(Math.round(a.coutMoyen)) : "";
}

function MouvementDialog({ onClose, articles, camions, initial, onSaved }: Props) {
  const toast = useToast();
  const articleInitial = articles.find((a) => a.id === initial?.articleId);
  const [type, setType] = useState<TypeMouvement>(initial?.type ?? "ENTREE");
  const [articleId, setArticleId] = useState(initial?.articleId ? String(initial.articleId) : "");
  const [quantite, setQuantite] = useState(initial?.quantite ? String(initial.quantite) : "");
  const [prixUnitaire, setPrixUnitaire] = useState(prixParDefaut(articleInitial));
  const [camionId, setCamionId] = useState("");
  const [fournisseur, setFournisseur] = useState(articleInitial?.fournisseur ?? "");
  const [pieceJustificative, setPieceJustificative] = useState("");
  const [commentaire, setCommentaire] = useState("");
  const [date, setDate] = useState(() => toDateTimeLocal());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const article = useMemo(() => articles.find((a) => String(a.id) === articleId), [articles, articleId]);

  const choisirArticle = (value: string) => {
    const choisi = articles.find((a) => String(a.id) === value);
    setArticleId(value);
    setErrors((e) => ({ ...e, article: "" }));
    // Pré-remplit le prix et le fournisseur à partir de l'article choisi
    setPrixUnitaire(prixParDefaut(choisi));
    setFournisseur(choisi?.fournisseur ?? "");
  };

  const q = Number(quantite);
  const apercu = useMemo(() => {
    if (!article || !quantite || !Number.isFinite(q)) return null;
    if (type === "ENTREE") {
      const pu = Number(prixUnitaire) || 0;
      const base = Math.max(article.quantite, 0);
      const cmp = base + q > 0 ? (base * article.coutMoyen + q * pu) / (base + q) : pu;
      return { apres: article.quantite + q, montant: q * pu, cmp };
    }
    if (type === "SORTIE") return { apres: article.quantite - q, montant: q * article.coutMoyen, cmp: article.coutMoyen };
    return { apres: q, montant: (q - article.quantite) * article.coutMoyen, cmp: article.coutMoyen };
  }, [article, quantite, q, type, prixUnitaire]);

  const valider = () => {
    const e: Record<string, string> = {};
    if (!article) e.article = "Choisissez un article.";
    if (quantite === "" || !Number.isFinite(q) || q < 0 || (type !== "INVENTAIRE" && q === 0)) {
      e.quantite = type === "INVENTAIRE" ? "Indiquez la quantité comptée." : "La quantité doit être supérieure à 0.";
    } else if (article && type === "SORTIE" && q > article.quantite) {
      e.quantite = `Stock insuffisant : ${qte(article.quantite, article.unite)} disponible(s).`;
    } else if (article && type === "INVENTAIRE" && q === article.quantite) {
      e.quantite = "La quantité comptée est égale au stock théorique : aucune correction nécessaire.";
    }
    if (type === "ENTREE" && (prixUnitaire === "" || Number(prixUnitaire) < 0)) e.prix = "Indiquez le prix d'achat unitaire.";
    if (type === "INVENTAIRE" && !commentaire.trim()) e.commentaire = "Expliquez l'écart (casse, perte, erreur de saisie…).";
    if (date && new Date(date).getTime() > Date.now() + 5 * 60_000) e.date = "La date ne peut pas être dans le futur.";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const enregistrer = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!valider() || !article) return;
    setSaving(true);
    try {
      await api.post("/api/stock/mouvements", {
        articleId: article.id,
        type,
        quantite: q,
        prixUnitaire: type === "ENTREE" ? Number(prixUnitaire) : undefined,
        camionId: type === "SORTIE" ? camionId || null : undefined,
        fournisseur: type === "ENTREE" ? fournisseur : undefined,
        pieceJustificative,
        commentaire,
        date: date ? new Date(date).toISOString() : undefined,
      });
      toast.success(TITRES[type].titre + " enregistrée", `${article.designation} : stock ${qte(apercu?.apres ?? 0, article.unite)}`);
      onSaved();
      onClose();
    } catch (error) {
      toast.error("Mouvement refusé", (error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const unite = article ? uniteCourte(article.unite) : undefined;
  const textes = TITRES[type];

  return (
    <Modal
      isOpen
      onClose={onClose}
      preventClose={saving}
      title={textes.titre}
      description={textes.description}
      footer={
        <>
          <Button variant="secondary" type="button" onClick={onClose} disabled={saving}>
            Annuler
          </Button>
          <Button type="submit" form="mouvement-form" loading={saving}>
            {textes.bouton}
          </Button>
        </>
      }
    >
      <form id="mouvement-form" onSubmit={enregistrer} className="space-y-4" noValidate>
        <SegmentedControl
          value={type}
          onChange={(v) => {
            setType(v);
            setErrors({});
          }}
          options={[
            { value: "ENTREE", label: "Entrée" },
            { value: "SORTIE", label: "Sortie" },
            { value: "INVENTAIRE", label: "Inventaire" },
          ]}
          className="w-full [&>button]:flex-1 [&>button]:justify-center"
        />

        <Select
          label="Article *"
          value={articleId}
          onChange={choisirArticle}
          error={errors.article || undefined}
          placeholder="Choisir un article"
          options={articles
            .filter((a) => a.actif)
            .map((a) => ({
              value: String(a.id),
              label: `${a.reference} · ${a.designation}`,
              description: `En stock : ${qte(a.quantite, a.unite)}`,
            }))}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label={type === "INVENTAIRE" ? "Quantité comptée *" : "Quantité *"}
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            suffix={unite}
            value={quantite}
            onChange={(e) => setQuantite(e.target.value)}
            error={errors.quantite || undefined}
            hint={article && type !== "ENTREE" ? `Stock théorique : ${qte(article.quantite, article.unite)}` : undefined}
          />
          {type === "ENTREE" ? (
            <Input
              label="Prix d'achat unitaire *"
              type="number"
              inputMode="decimal"
              min={0}
              suffix="F"
              value={prixUnitaire}
              onChange={(e) => setPrixUnitaire(e.target.value)}
              error={errors.prix || undefined}
            />
          ) : type === "SORTIE" ? (
            <Select
              label="Camion destinataire"
              value={camionId}
              onChange={setCamionId}
              placeholder="Atelier (sans affectation)"
              options={[{ value: "", label: "Atelier (sans affectation)" }, ...camions.map((c) => ({ value: String(c.id), label: c.immatriculation, description: c.marque }))]}
            />
          ) : (
            <Input label="Date" type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} error={errors.date || undefined} />
          )}
        </div>

        {type === "ENTREE" && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="Fournisseur" value={fournisseur} onChange={(e) => setFournisseur(e.target.value)} />
            <Input label="N° facture / bon de livraison" value={pieceJustificative} onChange={(e) => setPieceJustificative(e.target.value)} />
          </div>
        )}
        {type === "SORTIE" && (
          <Input label="N° bon de sortie / ordre de réparation" value={pieceJustificative} onChange={(e) => setPieceJustificative(e.target.value)} />
        )}
        {type !== "INVENTAIRE" && (
          <Input label="Date" type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} error={errors.date || undefined} />
        )}

        <Textarea
          label={type === "INVENTAIRE" ? "Motif de l'écart *" : "Commentaire"}
          value={commentaire}
          onChange={(e) => setCommentaire(e.target.value)}
          error={errors.commentaire || undefined}
          rows={2}
        />

        {article && apercu && (
          <div className="rounded-lg bg-slate-50 px-4 py-3 dark:bg-slate-800/60">
            <SummaryRow label="Stock actuel" value={qte(article.quantite, article.unite)} />
            <SummaryRow
              label="Stock après opération"
              value={qte(apercu.apres, article.unite)}
              tone={apercu.apres < 0 ? "danger" : apercu.apres <= article.seuilAlerte ? undefined : "success"}
            />
            {type === "ENTREE" && <SummaryRow label="Nouveau coût moyen" value={fcfa(apercu.cmp)} />}
            <SummaryRow
              emphasis
              label={type === "ENTREE" ? "Montant de l'achat" : type === "SORTIE" ? "Valeur sortie (au coût moyen)" : "Écart valorisé"}
              value={fcfa(apercu.montant)}
              tone={type === "INVENTAIRE" && apercu.montant < 0 ? "danger" : undefined}
            />
          </div>
        )}
      </form>
    </Modal>
  );
}
