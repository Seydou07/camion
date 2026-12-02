"use client";

import { useState } from "react";
import { Checkbox, Input } from "@/components/ui";
import { fcfa, km, litres as fmtLitres, nombre, pourcent } from "@/lib/format";
import type { ChampPlein } from "@/lib/consommation";

/**
 * Bloc de saisie d'un plein, commun aux formulaires (mouvement, plein hors
 * voyage, ticket depuis un voyage) :
 *  - litres / prix au litre / montant : les deux derniers champs saisis
 *    déterminent le troisième, calculé en direct ;
 *  - compteur avec avertissements (recul, distance depuis le dernier relevé) ;
 *  - plein complet (base du calcul de consommation) ;
 *  - justification obligatoire quand le compteur n'est pas relevé.
 */

export interface PleinState {
  litres: string;
  prixLitre: string;
  montant: string;
  kilometrage: string;
  pleinComplet: boolean;
  justification: string;
  /** Champs saisis, du plus récent au plus ancien. */
  ordre: ChampPlein[];
  /** Champ calculé automatiquement (null si les trois sont saisis). */
  auto: ChampPlein | null;
}

export interface PleinContexte {
  /** Capacité du réservoir (L). */
  capacite?: number | null;
  /** Compteur actuel du camion (km). */
  kmActuel?: number | null;
  /** Prix de référence (F/L, paramètres). */
  prixReference?: number | null;
  /** Compteur obligatoire (dépense) : sinon justification requise. */
  compteurObligatoire?: boolean;
  /** Tolérances (paramètres) en %. */
  toleranceReservoirPct?: number;
  prixEcartPct?: number;
  coherencePct?: number;
}

export type ErreursPlein = Partial<Record<ChampPlein | "kilometrage" | "justification", string>>;

const CHAMPS: ChampPlein[] = ["litres", "prixLitre", "montant"];

/** Nombre saisi (virgule acceptée, espaces ignorés) ; null si vide ou invalide. */
export function lireNombre(texte: string): number | null {
  const t = texte.replace(/\s/g, "").replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const enTexte = (n: number, decimales: number) => String(Math.round(n * 10 ** decimales) / 10 ** decimales);

function calculer(champ: ChampPlein, v: Pick<PleinState, ChampPlein>): string {
  const l = lireNombre(v.litres);
  const p = lireNombre(v.prixLitre);
  const m = lireNombre(v.montant);
  if (champ === "montant" && l && p && l > 0 && p > 0) return enTexte(l * p, 0);
  if (champ === "litres" && m && p && m > 0 && p > 0) return enTexte(m / p, 2);
  if (champ === "prixLitre" && m && l && m > 0 && l > 0) return enTexte(m / l, 2);
  return "";
}

export function etatPleinInitial(init: Partial<Omit<PleinState, "ordre" | "auto">> = {}): PleinState {
  const base = {
    litres: init.litres ?? "",
    prixLitre: init.prixLitre ?? "",
    montant: init.montant ?? "",
  };
  const ordre = (["litres", "prixLitre", "montant"] as ChampPlein[]).filter((c) => base[c] !== "");
  const etat: PleinState = {
    ...base,
    kilometrage: init.kilometrage ?? "",
    pleinComplet: init.pleinComplet ?? true,
    justification: init.justification ?? "",
    ordre,
    auto: null,
  };
  // Modification d'un plein cohérent : le montant est considéré comme calculé.
  if (ordre.length === 3 && (ecartCoherence(etat) ?? 0) <= 0.5) {
    return { ...etat, ordre: ["litres", "prixLitre"], auto: "montant" };
  }
  return etat;
}

/**
 * Applique la règle « deux valeurs saisies → la troisième calculée » :
 * les deux champs non vides saisis le plus récemment servent de base.
 */
function appliquer(s: PleinState, champModifie: ChampPlein | null): PleinState {
  const ordre = champModifie ? [champModifie, ...s.ordre.filter((c) => c !== champModifie)] : s.ordre;
  const sources = ordre.filter((c) => s[c].trim() !== "").slice(0, 2);
  if (sources.length === 2) {
    const cible = CHAMPS.find((c) => !sources.includes(c))!;
    const valeur = calculer(cible, s);
    if (valeur !== "") return { ...s, [cible]: valeur, auto: cible, ordre: ordre.filter((c) => c !== cible) };
  }
  // Base incomplète : la valeur calculée auparavant n'a plus de sens.
  if (s.auto && s.auto !== champModifie) return { ...s, [s.auto]: "", auto: null, ordre };
  return { ...s, auto: s.auto === champModifie ? null : s.auto, ordre };
}

/** État et saisie croisée litres / prix / montant. */
export function usePlein(init?: Partial<Omit<PleinState, "ordre" | "auto">>) {
  const [etat, setEtat] = useState<PleinState>(() => etatPleinInitial(init));

  const saisir = (champ: ChampPlein, texte: string) =>
    setEtat((s) => appliquer({ ...s, [champ]: texte, auto: s.auto === champ ? null : s.auto }, champ));

  const set = (patch: Partial<Pick<PleinState, "kilometrage" | "pleinComplet" | "justification">>) => setEtat((s) => ({ ...s, ...patch }));

  /** Propose le prix de référence s'il n'a pas été saisi (choix ou changement de camion). */
  const definirPrix = (prix: number | null) => {
    if (prix === null) return;
    setEtat((s) => (s.prixLitre === "" || s.auto === "prixLitre" ? appliquer({ ...s, prixLitre: String(prix), auto: null }, "prixLitre") : s));
  };

  return { etat, saisir, set, definirPrix };
}

/** Valeurs numériques prêtes pour l'API. */
export function valeursPlein(s: PleinState) {
  const k = lireNombre(s.kilometrage);
  return {
    litres: lireNombre(s.litres),
    prixLitre: lireNombre(s.prixLitre),
    montant: lireNombre(s.montant),
    kilometrage: k !== null && k > 0 ? Math.round(k) : null,
    pleinComplet: s.pleinComplet,
    justificationCompteur: s.justification.trim() || null,
  };
}

/** Écart (%) entre litres × prix et montant quand les trois ont été saisis à la main. */
function ecartCoherence(s: PleinState): number | null {
  if (s.auto !== null) return null;
  const l = lireNombre(s.litres);
  const p = lireNombre(s.prixLitre);
  const m = lireNombre(s.montant);
  if (!l || !p || !m || l <= 0 || p <= 0 || m <= 0) return null;
  return (Math.abs(l * p - m) / m) * 100;
}

/** Validation avant envoi (mêmes règles que le serveur). */
export function validerPlein(
  s: PleinState,
  ctx: PleinContexte,
  options: { litresRequis?: boolean } = {}
): ErreursPlein {
  const e: ErreursPlein = {};
  const l = lireNombre(s.litres);
  const p = lireNombre(s.prixLitre);
  const m = lireNombre(s.montant);
  if (s.litres.trim() && (l === null || l <= 0)) e.litres = "Quantité invalide";
  if (s.prixLitre.trim() && (p === null || p <= 0)) e.prixLitre = "Prix invalide";
  if (m === null || m <= 0) e.montant = "Saisissez le montant, ou les litres et le prix au litre";
  if (options.litresRequis && !e.litres && (l === null || l <= 0)) e.litres = "Indiquez les litres (ou le montant et le prix au litre)";
  const ecart = ecartCoherence(s);
  if (ecart !== null && ecart > (ctx.coherencePct ?? 2)) {
    e.montant = `Incohérent : ${nombre(l, 2)} L × ${nombre(p, 2)} F = ${fcfa(Math.round((l ?? 0) * (p ?? 0)))}`;
  }
  const k = lireNombre(s.kilometrage);
  if (s.kilometrage.trim() && (k === null || !Number.isInteger(k) || k < 0)) e.kilometrage = "Nombre entier attendu";
  if (ctx.compteurObligatoire && !s.kilometrage.trim() && !s.justification.trim()) {
    e.justification = "Relevez le compteur ou expliquez pourquoi il n'a pas été relevé";
  }
  return e;
}

interface PleinFieldsProps {
  etat: PleinState;
  onSaisir: (champ: ChampPlein, texte: string) => void;
  onChange: (patch: Partial<Pick<PleinState, "kilometrage" | "pleinComplet" | "justification">>) => void;
  contexte: PleinContexte;
  erreurs?: ErreursPlein;
  disabled?: boolean;
}

const avertissement = (texte: React.ReactNode, tone: "danger" | "warning" = "warning") => (
  <span className={tone === "danger" ? "text-red-700 dark:text-red-400" : "text-amber-700 dark:text-amber-400"}>{texte}</span>
);

export function PleinFields({ etat, onSaisir, onChange, contexte, erreurs = {}, disabled }: PleinFieldsProps) {
  const l = lireNombre(etat.litres);
  const p = lireNombre(etat.prixLitre);
  const k = lireNombre(etat.kilometrage);
  const cap = contexte.capacite && contexte.capacite > 0 ? contexte.capacite : null;
  const tolerance = contexte.toleranceReservoirPct ?? 5;
  const depasseReservoir = cap !== null && l !== null && l > cap * (1 + tolerance / 100);
  const ref = contexte.prixReference ?? null;
  const ecartPrix = ref && p && p > 0 ? ((p - ref) / ref) * 100 : null;
  const prixHorsNorme = ecartPrix !== null && Math.abs(ecartPrix) > (contexte.prixEcartPct ?? 5);
  const kmActuel = contexte.kmActuel && contexte.kmActuel > 0 ? contexte.kmActuel : null;
  const recul = k !== null && k > 0 && kmActuel !== null && k < kmActuel;
  const calcule = "Calculé automatiquement";

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Input
          label="Litres"
          inputMode="decimal"
          suffix="L"
          className="tabular"
          value={etat.litres}
          disabled={disabled}
          onChange={(e) => onSaisir("litres", e.target.value)}
          error={erreurs.litres}
          hint={
            depasseReservoir
              ? avertissement(`Dépasse la capacité du réservoir (${fmtLitres(cap)}) : sera signalé`, "danger")
              : etat.auto === "litres"
                ? calcule
                : cap
                  ? `Réservoir : ${fmtLitres(cap)}`
                  : undefined
          }
        />
        <Input
          label="Prix au litre"
          inputMode="decimal"
          suffix="F/L"
          className="tabular"
          value={etat.prixLitre}
          disabled={disabled}
          onChange={(e) => onSaisir("prixLitre", e.target.value)}
          error={erreurs.prixLitre}
          hint={
            prixHorsNorme
              ? avertissement(
                  `${ecartPrix! > 0 ? "+" : ""}${pourcent(ecartPrix, 1)} par rapport à la référence (${nombre(ref)} F/L)`,
                  ecartPrix! > 0 ? "danger" : "warning"
                )
              : etat.auto === "prixLitre"
                ? calcule
                : ref
                  ? `Référence : ${nombre(ref)} F/L`
                  : undefined
          }
        />
        <Input
          label="Montant *"
          inputMode="numeric"
          suffix="F"
          className="tabular"
          value={etat.montant}
          disabled={disabled}
          onChange={(e) => onSaisir("montant", e.target.value)}
          error={erreurs.montant}
          hint={etat.auto === "montant" ? calcule : undefined}
        />
      </div>
      <p className="-mt-1 text-xs text-slate-500 dark:text-slate-400">
        Saisissez deux valeurs parmi litres, prix au litre et montant : la troisième est calculée.
      </p>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label={contexte.compteurObligatoire ? "Compteur kilométrique *" : "Compteur kilométrique"}
          inputMode="numeric"
          suffix="km"
          className="tabular"
          value={etat.kilometrage}
          disabled={disabled}
          onChange={(e) => onChange({ kilometrage: e.target.value })}
          error={erreurs.kilometrage}
          hint={
            recul
              ? avertissement(`En recul de ${km(kmActuel! - k!)} sur le compteur actuel (${km(kmActuel)}) : sera signalé`, "danger")
              : k !== null && k > 0 && kmActuel !== null
                ? `+${km(k - kmActuel)} depuis le dernier relevé (${km(kmActuel)})`
                : kmActuel !== null
                  ? `Compteur actuel : ${km(kmActuel)}`
                  : undefined
          }
        />
        <div className="sm:pt-6">
          <Checkbox
            checked={etat.pleinComplet}
            disabled={disabled}
            onChange={(e) => onChange({ pleinComplet: e.target.checked })}
            label="Plein complet"
            description="Réservoir rempli à ras : la consommation se calcule d'un plein complet au suivant."
          />
        </div>
      </div>

      {contexte.compteurObligatoire && !etat.kilometrage.trim() && (
        <Input
          label="Pourquoi le compteur n'a pas été relevé ? *"
          value={etat.justification}
          maxLength={300}
          disabled={disabled}
          onChange={(e) => onChange({ justification: e.target.value })}
          error={erreurs.justification}
          placeholder="Ex. compteur en panne"
          hint="Sans compteur, la consommation de ce plein ne peut pas être contrôlée."
        />
      )}
    </div>
  );
}
