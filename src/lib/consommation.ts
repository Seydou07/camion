/**
 * Consommation de carburant, méthode « plein complet à plein complet »
 * (celle de Fleetio et des cartes carburant) :
 *
 *  - les pleins d'un camion sont triés par date puis compteur, tous dossiers
 *    confondus (voyage ou hors voyage) ;
 *  - un segment va d'un plein complet avec compteur au plein complet suivant
 *    avec compteur : distance = écart de compteur, litres = somme des litres
 *    des pleins postérieurs au premier jusqu'au second inclus (les pleins
 *    partiels intermédiaires s'ajoutent au plein complet suivant) ;
 *  - un plein partiel n'a pas de consommation propre ;
 *  - il faut deux pleins complets avec compteur pour un premier chiffre.
 *
 * Fonctions pures, utilisables côté serveur (contrôles) et côté client
 * (formulaires), sans dépendance à Prisma.
 */

/** Types de mouvements correspondant à du carburant réellement mis dans le réservoir. */
export const TYPES_PLEIN = ["DEPENSE", "COMPLEMENT"] as const;

/** Bornes de plausibilité d'un segment (L/100 km) pour le calcul de la référence. */
export const CONSO_PLAUSIBLE = { min: 5, max: 150 } as const;

/** Nombre de segments valides retenus pour la référence (médiane). */
export const SEGMENTS_REFERENCE = 5;

export interface PleinBrut {
  id: number;
  carburantId: number;
  date: Date | string;
  kilometrage: number | null;
  litres: number | null;
  montant: number;
  pleinComplet: boolean;
}

export interface Segment {
  /** Plein complet de départ. */
  debutId: number;
  /** Plein complet de fin (porte le segment). */
  finId: number;
  /** Pleins inclus dans le calcul (partiels intermédiaires + plein de fin). */
  pleinIds: number[];
  distance: number;
  litres: number;
  montant: number;
  /** L/100 km. */
  l100: number;
  /** F/km. */
  coutKm: number;
  date: string;
  /** Dans les bornes de plausibilité : retenu pour la référence et les moyennes. */
  valide: boolean;
}

export interface LigneJournal<P extends PleinBrut = PleinBrut> {
  plein: P;
  /** Écart avec le compteur du plein précédent (tous pleins, null si inconnu). */
  kmDepuisPrecedent: number | null;
  /** Segment clos par ce plein (plein complet uniquement). */
  segment: Segment | null;
  /** Pourquoi ce plein complet ne clôt pas de segment (pour l'affichage). */
  raisonSansSegment: string | null;
}

export interface Journal<P extends PleinBrut = PleinBrut> {
  /** Du plus ancien au plus récent. */
  lignes: LigneJournal<P>[];
  segments: Segment[];
}

const t = (d: Date | string) => (d instanceof Date ? d.getTime() : new Date(d).getTime());

/** Tri canonique : date, puis compteur, puis identifiant. */
export function trierPleins<P extends PleinBrut>(pleins: P[]): P[] {
  return [...pleins].sort(
    (a, b) =>
      t(a.date) - t(b.date) ||
      (a.kilometrage ?? Number.MAX_SAFE_INTEGER) - (b.kilometrage ?? Number.MAX_SAFE_INTEGER) ||
      a.id - b.id
  );
}

/** Construit le journal d'un camion (pleins d'un seul camion). */
export function construireJournal<P extends PleinBrut>(pleins: P[]): Journal<P> {
  const tries = trierPleins(pleins);
  const lignes: LigneJournal<P>[] = [];
  const segments: Segment[] = [];

  let ancre: P | null = null; // dernier plein complet avec compteur
  let litresAcc = 0;
  let montantAcc = 0;
  let idsAcc: number[] = [];
  let litresInconnus = false;
  let dernierKm: number | null = null;

  for (const p of tries) {
    const kmDepuisPrecedent =
      p.kilometrage !== null && dernierKm !== null ? p.kilometrage - dernierKm : null;
    if (p.kilometrage !== null) dernierKm = p.kilometrage;

    if (ancre) {
      if (p.litres === null || !(p.litres > 0)) litresInconnus = true;
      else litresAcc += p.litres;
      montantAcc += p.montant || 0;
      idsAcc.push(p.id);
    }

    let segment: Segment | null = null;
    let raison: string | null = !p.pleinComplet && ancre ? "Plein partiel : ses litres comptent dans le segment du plein complet suivant." : null;

    if (p.pleinComplet) {
      if (p.kilometrage === null) {
        raison = "Plein complet sans compteur : la consommation repart du prochain plein complet relevé.";
        ancre = null;
      } else if (!ancre) {
        raison = "Premier plein complet relevé : point de départ du calcul.";
        ancre = p;
      } else {
        const distance = p.kilometrage - (ancre.kilometrage ?? 0);
        if (distance <= 0) {
          // Relevé incohérent : il ne sert pas de point de départ ; ses litres
          // restent comptés dans le segment suivant (comme un plein partiel).
          lignes.push({
            plein: p,
            kmDepuisPrecedent,
            segment: null,
            raisonSansSegment: "Compteur inférieur ou égal au plein complet précédent : relevé ignoré pour la consommation.",
          });
          continue;
        } else if (litresInconnus || litresAcc <= 0) {
          raison = "Litres non renseignés sur un plein du segment : consommation non calculable.";
        } else {
          const l100 = (litresAcc / distance) * 100;
          segment = {
            debutId: ancre.id,
            finId: p.id,
            pleinIds: idsAcc,
            distance,
            litres: litresAcc,
            montant: montantAcc,
            l100,
            coutKm: montantAcc / distance,
            date: new Date(t(p.date)).toISOString(),
            valide: l100 >= CONSO_PLAUSIBLE.min && l100 <= CONSO_PLAUSIBLE.max,
          };
          segments.push(segment);
        }
        ancre = p;
      }
      litresAcc = 0;
      montantAcc = 0;
      idsAcc = [];
      litresInconnus = false;
    }

    lignes.push({ plein: p, kmDepuisPrecedent, segment, raisonSansSegment: raison });
  }

  return { lignes, segments };
}

/** Médiane (null si liste vide). */
export function mediane(valeurs: number[]): number | null {
  if (valeurs.length === 0) return null;
  const v = [...valeurs].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/**
 * Consommation de référence : médiane des `SEGMENTS_REFERENCE` derniers
 * segments valides (antérieurs à `avant` si fourni, pour ne pas juger un
 * segment avec lui-même).
 */
export function consommationReference(segments: Segment[], avant?: Segment): number | null {
  const valides = segments.filter((s) => s.valide);
  const index = avant ? valides.indexOf(avant) : -1;
  const base = index >= 0 ? valides.slice(0, index) : avant ? valides.filter((s) => t(s.date) < t(avant.date)) : valides;
  return mediane(base.slice(-SEGMENTS_REFERENCE).map((s) => s.l100));
}

/** Moyennes pondérées (litres / distance) sur des segments valides. */
export function moyennes(segments: Segment[]): { l100: number | null; coutKm: number | null; distance: number; litres: number } {
  const valides = segments.filter((s) => s.valide);
  const distance = valides.reduce((s, x) => s + x.distance, 0);
  const litres = valides.reduce((s, x) => s + x.litres, 0);
  const montant = valides.reduce((s, x) => s + x.montant, 0);
  return {
    l100: distance > 0 ? (litres / distance) * 100 : null,
    coutKm: distance > 0 ? montant / distance : null,
    distance,
    litres,
  };
}

/* --------------------------------------------------------------------------
   Litres / prix au litre / montant : deux valeurs suffisent, la troisième
   est calculée ; trois valeurs doivent être cohérentes.
   -------------------------------------------------------------------------- */
export type ChampPlein = "litres" | "prixLitre" | "montant";

export interface TriplePlein {
  litres: number | null;
  prixLitre: number | null;
  montant: number | null;
}

export interface ResolutionPlein extends TriplePlein {
  /** Champ déduit des deux autres (null si rien n'a été calculé). */
  calcule: ChampPlein | null;
  /** Écart relatif entre litres × prix et montant quand les trois sont fournis (en %). */
  ecartPct: number | null;
}

const arrondi = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;
const positif = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;

/** Complète le triplet (montant arrondi au franc, litres et prix au centième). */
export function resoudrePlein(v: TriplePlein): ResolutionPlein {
  const { litres, prixLitre, montant } = v;
  if (positif(litres) && positif(prixLitre) && positif(montant)) {
    return { litres, prixLitre, montant, calcule: null, ecartPct: (Math.abs(litres * prixLitre - montant) / montant) * 100 };
  }
  if (positif(litres) && positif(prixLitre)) {
    return { litres, prixLitre, montant: Math.round(litres * prixLitre), calcule: "montant", ecartPct: null };
  }
  if (positif(montant) && positif(prixLitre)) {
    return { litres: arrondi(montant / prixLitre, 2), prixLitre, montant, calcule: "litres", ecartPct: null };
  }
  if (positif(montant) && positif(litres)) {
    return { litres, prixLitre: arrondi(montant / litres, 2), montant, calcule: "prixLitre", ecartPct: null };
  }
  return { litres: positif(litres) ? litres : null, prixLitre: positif(prixLitre) ? prixLitre : null, montant: positif(montant) ? montant : null, calcule: null, ecartPct: null };
}
