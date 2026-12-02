import {
  ApiError,
  SOURCES_PAIEMENT,
  optEnum,
  optId,
  optNumber,
  reqInt,
  reqNumber,
  reqString,
} from "./api";
import { calculImpactBudgetReparation, calculImpactCarteCarburant } from "./budget";

export type PieceInput = {
  nom: string;
  quantite: number;
  prixUnitaire: number;
  sourcePaiement: string | null;
  /** Article du stock dont la pièce est prélevée (null = achat direct). */
  articleId: number | null;
};

/** Valide la liste des pièces (quantités/prix positifs, source de paiement connue). */
export function lirePieces(value: unknown): PieceInput[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new ApiError("piecesChangees : liste attendue");
  if (value.length > 200) throw new ApiError("Trop de pièces (200 maximum)");
  // Les lignes sans nom (lignes vides du formulaire) sont ignorées.
  const lignes = value.filter((raw) => {
    const nom = (raw as Record<string, unknown> | null)?.nom;
    return typeof nom === "string" && nom.trim() !== "";
  });
  return lignes.map((raw, i) => {
    const p = (raw ?? {}) as Record<string, unknown>;
    const label = `Pièce ${i + 1}`;
    return {
      nom: reqString(p.nom, `${label} : nom`, 200),
      quantite: reqInt(p.quantite, `${label} : quantité`, { min: 1, max: 100000 }),
      prixUnitaire: reqNumber(p.prixUnitaire, `${label} : prix unitaire`, { min: 0 }),
      sourcePaiement:
        optEnum(p.sourcePaiement, SOURCES_PAIEMENT, `${label} : source de paiement`) ?? null,
      articleId: optId(p.articleId, `${label} : article du stock`),
    };
  });
}

export function lireMainOeuvre(body: Record<string, unknown>) {
  return {
    mainOeuvreCout: optNumber(body.mainOeuvreCout, "Coût main d'œuvre", { min: 0 }) ?? 0,
    mainOeuvreSource:
      optEnum(body.mainOeuvreSource, SOURCES_PAIEMENT, "Source de paiement main d'œuvre") ?? null,
  };
}

/** Impacts financiers d'une réparation ; une réparation annulée n'impacte rien. */
export function impactsReparation(
  statut: string,
  mainOeuvreCout: number,
  mainOeuvreSource: string | null,
  pieces: { quantite: number; prixUnitaire: number; sourcePaiement: string | null }[]
) {
  if (statut === "annulee" || statut === "annule") return { budget: 0, carte: 0 };
  return {
    budget: calculImpactBudgetReparation({ mainOeuvreCout, mainOeuvreSource, piecesChangees: pieces }),
    carte: calculImpactCarteCarburant(mainOeuvreCout, mainOeuvreSource, pieces),
  };
}

/**
 * Entretien planifié réalisé par cette réparation (bouton « Marquer réalisée »
 * du plan d'entretien). Facultatif : à défaut, le plan actif du même type est clôturé.
 */
export function lireMaintenancePlanifieeId(body: Record<string, unknown>): number | null {
  return optId(body.maintenancePlanifieeId, "Entretien planifié");
}
