/**
 * Contrôles anti-fraude du carburant (côté serveur).
 *
 * Une seule fonction d'analyse (`analyserCarburant`) charge les pleins de la
 * flotte, construit le journal de chaque camion (méthode plein complet à
 * plein complet, cf. ./consommation) et applique les règles ci-dessous. Elle
 * alimente GET /api/carburant/controles, GET /api/carburant/analyse et le
 * retour des routes de saisie (alertes du plein qui vient d'être enregistré).
 *
 * Règles (seuils paramétrables dans /api/parametres, valeurs par défaut) :
 *  - RESERVOIR_DEPASSE     litres > capacité × (1 + 5 %)                        critique
 *  - DOUBLE_PLEIN          pleins à moins de 2 h dont le total > capacité        critique
 *  - COMPTEUR_RECUL        compteur < compteur du plein précédent                critique
 *  - COMPTEUR_ABSENT       plein sans compteur (justifié → info)                 attention
 *  - CONSO_ELEVEE          segment > référence + 15 % (+ 30 % → critique)        attention
 *  - CONSO_BASSE           segment < référence − 30 % (saisie suspecte)          attention
 *  - PRIX_ECART            prix/L à plus de 5 % du prix de référence             critique si plus cher, sinon attention
 *  - MONTANT_INCOHERENT    |litres × prix − montant| > 2 % du montant            critique
 *  - RECU_ABSENT           dépense ou complément sans reçu                       attention
 *  - RECUS_INSUFFISANTS    reçus < dépenses du dossier                           attention
 *  - DEPASSEMENT_PREVISION dépenses d'un voyage > prévision + 10 % (+ 20 % → critique)
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { getBudgetsConsommesFlotte, MOUVEMENTS_REELS } from "./budget-server";
import { previsionDossier } from "./budget";
import {
  consommationReference,
  construireJournal,
  moyennes,
  resoudrePlein,
  TYPES_PLEIN,
  type PleinBrut,
  type Segment,
} from "./consommation";
import { ApiError, optNumber } from "./api";

type Db = Prisma.TransactionClient;

export type Gravite = "info" | "attention" | "critique";

export type CodeControle =
  | "RESERVOIR_DEPASSE"
  | "DOUBLE_PLEIN"
  | "COMPTEUR_RECUL"
  | "COMPTEUR_ABSENT"
  | "CONSO_ELEVEE"
  | "CONSO_BASSE"
  | "PRIX_ECART"
  | "MONTANT_INCOHERENT"
  | "RECU_ABSENT"
  | "RECUS_INSUFFISANTS"
  | "DEPASSEMENT_PREVISION";

export interface AnomalieCarburant {
  /** Clé stable : CODE-mouvement ou CODE-dossier. */
  id: string;
  code: CodeControle;
  gravite: Gravite;
  titre: string;
  message: string;
  date: string;
  camionId: number;
  immatriculation: string;
  dossierId: number;
  dossierReference: string;
  voyageId: number | null;
  mouvementId: number | null;
  /** Montant en jeu (surcoût estimé, montant non justifié…), en francs. */
  montantEnJeu: number | null;
}

/* --------------------------------------------------------------------------
   Seuils
   -------------------------------------------------------------------------- */
export interface SeuilsCarburant {
  /** Tolérance au-delà de la capacité du réservoir (%). */
  toleranceReservoirPct: number;
  /** Fenêtre de détection d'un double plein (heures). */
  doublePleinHeures: number;
  /** Consommation au-dessus de la référence (%). */
  consoHaussePct: number;
  /** Consommation en dessous de la référence (%). */
  consoBaissePct: number;
  /** Écart toléré avec le prix de référence (%). */
  prixEcartPct: number;
  /** Dépassement toléré de la prévision d'un voyage (%). */
  depassementPrevisionPct: number;
  /** Écart toléré entre litres × prix et montant (%). */
  coherenceMontantPct: number;
  /** Consommation de référence de la flotte quand un camion n'a pas d'historique (L/100 km, 0 = aucune). */
  consoReferenceDefaut: number;
  prixDiesel: number | null;
  prixSuper: number | null;
}

/** Clés de /api/parametres et valeurs par défaut. */
export const PARAMETRES_CARBURANT: Record<
  Exclude<keyof SeuilsCarburant, "prixDiesel" | "prixSuper">,
  { cle: string; defaut: number; min: number; max: number }
> = {
  toleranceReservoirPct: { cle: "carburant_tolerance_reservoir_pct", defaut: 5, min: 0, max: 50 },
  doublePleinHeures: { cle: "carburant_double_plein_heures", defaut: 2, min: 0, max: 48 },
  consoHaussePct: { cle: "carburant_conso_hausse_pct", defaut: 15, min: 1, max: 200 },
  consoBaissePct: { cle: "carburant_conso_baisse_pct", defaut: 30, min: 1, max: 90 },
  prixEcartPct: { cle: "carburant_prix_ecart_pct", defaut: 5, min: 0, max: 100 },
  depassementPrevisionPct: { cle: "carburant_depassement_prevision_pct", defaut: 10, min: 0, max: 200 },
  coherenceMontantPct: { cle: "carburant_coherence_montant_pct", defaut: 2, min: 0, max: 50 },
  consoReferenceDefaut: { cle: "carburant_conso_reference_defaut", defaut: 0, min: 0, max: 150 },
};

export async function lireSeuils(db: Db = prisma): Promise<SeuilsCarburant> {
  const cles = [...Object.values(PARAMETRES_CARBURANT).map((p) => p.cle), "prix_litre_diesel", "prix_litre_super91"];
  const lignes = await db.parametreGlobal.findMany({ where: { cle: { in: cles } }, select: { cle: true, valeur: true } });
  const map = new Map(lignes.map((l) => [l.cle, Number(l.valeur)]));
  const lire = (k: keyof typeof PARAMETRES_CARBURANT) => {
    const p = PARAMETRES_CARBURANT[k];
    const v = map.get(p.cle);
    return v !== undefined && Number.isFinite(v) && v >= p.min && v <= p.max ? v : p.defaut;
  };
  const prix = (cle: string) => {
    const v = map.get(cle);
    return v !== undefined && Number.isFinite(v) && v > 0 ? v : null;
  };
  return {
    toleranceReservoirPct: lire("toleranceReservoirPct"),
    doublePleinHeures: lire("doublePleinHeures"),
    consoHaussePct: lire("consoHaussePct"),
    consoBaissePct: lire("consoBaissePct"),
    prixEcartPct: lire("prixEcartPct"),
    depassementPrevisionPct: lire("depassementPrevisionPct"),
    coherenceMontantPct: lire("coherenceMontantPct"),
    consoReferenceDefaut: lire("consoReferenceDefaut"),
    prixDiesel: prix("prix_litre_diesel"),
    prixSuper: prix("prix_litre_super91"),
  };
}

export function prixReferenceCarburant(type: string | null | undefined, seuils: SeuilsCarburant): number | null {
  return (type ?? "").toLowerCase().includes("super") ? seuils.prixSuper : seuils.prixDiesel;
}

/* --------------------------------------------------------------------------
   Saisie d'un plein : validation commune aux routes
   -------------------------------------------------------------------------- */
/** Préfixe du commentaire quand le compteur n'a pas pu être relevé. */
export const PREFIXE_JUSTIFICATION = "Compteur non relevé :";

export interface PleinSaisi {
  litres: number | null;
  prixLitre: number | null;
  montant: number | null;
  /** Champ calculé à partir des deux autres. */
  calcule: "litres" | "prixLitre" | "montant" | null;
}

/**
 * Litres, prix au litre, montant : deux suffisent, le troisième est calculé ;
 * si les trois sont fournis et divergent de plus du seuil, la saisie est refusée.
 */
export function resoudreSaisiePlein(body: Record<string, unknown>, seuils: SeuilsCarburant): PleinSaisi {
  const litres = optNumber(body.litres, "Litres", { min: 0, max: 100_000 });
  const prixLitre = optNumber(body.prixLitre, "Prix du litre", { min: 0, max: 100_000 });
  const montant = optNumber(body.montant, "Montant", { min: 0, max: 100_000_000 });
  const r = resoudrePlein({ litres, prixLitre, montant });
  if (r.ecartPct !== null && r.ecartPct > seuils.coherenceMontantPct) {
    const attendu = Math.round((r.litres ?? 0) * (r.prixLitre ?? 0));
    throw new ApiError(
      `Litres, prix au litre et montant incohérents : ${fmt(r.litres, 2)} L × ${fmt(r.prixLitre, 2)} F = ${fmt(attendu)} F, ` +
        `montant saisi ${fmt(r.montant)} F (écart ${fmt(r.ecartPct, 1)} %, tolérance ${fmt(seuils.coherenceMontantPct, 1)} %).`
    );
  }
  return { litres: r.litres, prixLitre: r.prixLitre, montant: r.montant, calcule: r.calcule };
}

/** Compteur obligatoire pour une dépense, sauf justification (stockée dans le commentaire). */
export function commentaireAvecJustification(
  typeOperation: string,
  kilometrage: number | null,
  justification: string | null,
  commentaire: string | null
): string | null {
  if (typeOperation !== "DEPENSE" || kilometrage !== null) return commentaire;
  if (!justification) {
    throw new ApiError("Relevé du compteur obligatoire pour une dépense (ou indiquez pourquoi il n'a pas été relevé).");
  }
  if (commentaire?.startsWith(PREFIXE_JUSTIFICATION)) return commentaire;
  return [`${PREFIXE_JUSTIFICATION} ${justification}`, commentaire].filter(Boolean).join("\n").slice(0, 2000);
}

/* --------------------------------------------------------------------------
   Analyse
   -------------------------------------------------------------------------- */
export interface CamionAnalyse {
  id: number;
  immatriculation: string;
  marque: string;
  modele: string | null;
  statut: string;
  carburant: string;
  capaciteReservoir: number | null;
  kilometrageActuel: number;
  dotationAnnuelle: number | null;
  /** Budget consommé de l'année civile (tous postes). */
  budgetConsomme: number;
}

export interface AlerteLigne {
  code: CodeControle;
  gravite: Gravite;
  titre: string;
  message: string;
}

export interface LigneJournalApi {
  mouvementId: number;
  dossierId: number;
  dossierReference: string;
  voyageId: number | null;
  typeOperation: string;
  date: string;
  stationService: string | null;
  numeroTicket: string | null;
  kilometrage: number | null;
  kmDepuisPrecedent: number | null;
  litres: number | null;
  prixLitre: number | null;
  montant: number;
  pleinComplet: boolean;
  chauffeur: string | null;
  carte: string | null;
  nbRecus: number;
  commentaire: string | null;
  segment: {
    distance: number;
    litres: number;
    l100: number;
    coutKm: number;
    valide: boolean;
    reference: number | null;
    ecartPct: number | null;
  } | null;
  raisonSansSegment: string | null;
  alertes: AlerteLigne[];
}

export interface AnalyseCamion {
  camion: CamionAnalyse;
  /** Consommation moyenne (segments valides, L/100 km). */
  consommation: number | null;
  /** Consommation de référence : médiane des 5 derniers segments valides, sinon paramètre flotte. */
  reference: number | null;
  referenceSource: "historique" | "parametre" | null;
  /** Écart consommation / référence (%). */
  ecartReferencePct: number | null;
  coutKm: number | null;
  distance: number;
  nbSegments: number;
  nbPleins: number;
  dernierPlein: { date: string; kilometrage: number | null; litres: number | null; montant: number; station: string | null } | null;
  /** Carburant réel de l'année civile. */
  carburantAnnee: number;
  anomalies: AnomalieCarburant[];
  /** Du plus récent au plus ancien (seulement si demandé). */
  lignes?: LigneJournalApi[];
}

export interface IndicateursFlotte {
  /** Fenêtre glissante (jours) des segments retenus. */
  jours: number;
  l100: number | null;
  coutKm: number | null;
  distance: number;
  litres: number;
  nbSegments: number;
}

export interface AnalyseFlotte {
  seuils: SeuilsCarburant;
  /** Consommation et coût au km de la flotte (segments valides terminés dans la fenêtre). */
  flotte: IndicateursFlotte;
  camions: AnalyseCamion[];
  anomalies: AnomalieCarburant[];
}

const fmt = (n: number | null | undefined, d = 0) =>
  n === null || n === undefined || !Number.isFinite(n)
    ? "—"
    : new Intl.NumberFormat("fr-FR", { maximumFractionDigits: d }).format(n).replace(/[  ]/g, " ");

export function referenceDossier(d: { id: number; voyage: { numeroVoyage: string } | null }): string {
  return d.voyage?.numeroVoyage ?? `CARB-${String(d.id).padStart(5, "0")}`;
}

const MIN_SEGMENTS_REFERENCE = 2;
/** Fenêtre des indicateurs de flotte (consommation, coût au km). */
const JOURS_INDICATEURS = 90;

interface PleinAnalyse extends PleinBrut {
  typeOperation: string;
  stationService: string | null;
  numeroTicket: string | null;
  prixLitre: number | null;
  commentaire: string | null;
  chauffeurId: number | null;
  carteCarburantId: number | null;
  nbRecus: number;
  dossier: DossierCharge;
}

type DossierCharge = Awaited<ReturnType<typeof chargerDossiers>>[number];

function chargerDossiers(db: Db, camionIds?: number[]) {
  return db.carburant.findMany({
    where: camionIds ? { camionId: { in: camionIds } } : {},
    select: {
      id: true,
      camionId: true,
      statut: true,
      createdAt: true,
      voyage: { select: { id: true, numeroVoyage: true, montantPrevisionCarburant: true, typeCarburant: true, statut: true, dateDebut: true } },
      mouvements: {
        select: {
          id: true,
          dateOperation: true,
          typeOperation: true,
          montant: true,
          stationService: true,
          numeroTicket: true,
          kilometrage: true,
          litres: true,
          prixLitre: true,
          pleinComplet: true,
          chauffeurId: true,
          carteCarburantId: true,
          commentaire: true,
          recus: { select: { montantRecu: true } },
        },
      },
    },
  });
}

/**
 * Analyse complète (journal, consommation, référence, anomalies) des camions
 * demandés (tous par défaut).
 */
export async function analyserCarburant(
  options: { camionIds?: number[]; avecLignes?: boolean } = {},
  db: Db = prisma
): Promise<AnalyseFlotte> {
  const { camionIds, avecLignes = false } = options;
  const [seuils, camions, dossiers, budgets] = await Promise.all([
    lireSeuils(db),
    db.camion.findMany({
      where: camionIds ? { id: { in: camionIds } } : {},
      orderBy: { immatriculation: "asc" },
      select: {
        id: true,
        immatriculation: true,
        marque: true,
        modele: true,
        statut: true,
        carburant: true,
        capaciteReservoir: true,
        kilometrageActuel: true,
        dotationAnnuelle: true,
      },
    }),
    chargerDossiers(db, camionIds),
    getBudgetsConsommesFlotte(undefined, db),
  ]);

  // Noms des chauffeurs et numéros de carte (pas de relation Prisma sur le mouvement).
  const chauffeurIds = new Set<number>();
  const carteIds = new Set<number>();
  for (const d of dossiers)
    for (const m of d.mouvements) {
      if (m.chauffeurId) chauffeurIds.add(m.chauffeurId);
      if (m.carteCarburantId) carteIds.add(m.carteCarburantId);
    }
  const [chauffeurs, cartes] = await Promise.all([
    chauffeurIds.size
      ? db.chauffeur.findMany({ where: { id: { in: [...chauffeurIds] } }, select: { id: true, nom: true, prenom: true } })
      : [],
    carteIds.size ? db.carteCarburant.findMany({ where: { id: { in: [...carteIds] } }, select: { id: true, numeroCarte: true } }) : [],
  ]);
  const nomChauffeur = new Map(chauffeurs.map((c) => [c.id, [c.prenom, c.nom].filter(Boolean).join(" ")]));
  const numeroCarte = new Map(cartes.map((c) => [c.id, c.numeroCarte]));

  const debutAnnee = new Date(new Date().getFullYear(), 0, 1).getTime();
  const resultat: AnalyseCamion[] = [];
  const toutes: AnomalieCarburant[] = [];
  const segmentsRecents: Segment[] = [];
  const debutFenetre = Date.now() - JOURS_INDICATEURS * 86_400_000;

  for (const camion of camions) {
    const siens = dossiers.filter((d) => d.camionId === camion.id);
    const anomalies: AnomalieCarburant[] = [];
    const alertesParMouvement = new Map<number, AlerteLigne[]>();

    const ajouter = (
      d: DossierCharge,
      a: Omit<AnomalieCarburant, "id" | "camionId" | "immatriculation" | "dossierId" | "dossierReference" | "voyageId">
    ) => {
      const anomalie: AnomalieCarburant = {
        id: `${a.code}-${a.mouvementId ?? `D${d.id}`}`,
        camionId: camion.id,
        immatriculation: camion.immatriculation,
        dossierId: d.id,
        dossierReference: referenceDossier(d),
        voyageId: d.voyage?.id ?? null,
        ...a,
      };
      anomalies.push(anomalie);
      if (a.mouvementId !== null) {
        const liste = alertesParMouvement.get(a.mouvementId) ?? [];
        liste.push({ code: a.code, gravite: a.gravite, titre: a.titre, message: a.message });
        alertesParMouvement.set(a.mouvementId, liste);
      }
    };

    // ---- Pleins (dépenses et compléments) du camion, tous dossiers confondus
    const pleins: PleinAnalyse[] = siens.flatMap((d) =>
      d.mouvements
        .filter((m) => (TYPES_PLEIN as readonly string[]).includes(m.typeOperation) && m.montant > 0)
        .map((m) => ({
          id: m.id,
          carburantId: d.id,
          date: m.dateOperation,
          kilometrage: m.kilometrage,
          litres: m.litres,
          montant: m.montant,
          pleinComplet: m.pleinComplet,
          typeOperation: m.typeOperation,
          stationService: m.stationService,
          numeroTicket: m.numeroTicket,
          prixLitre: m.prixLitre,
          commentaire: m.commentaire,
          chauffeurId: m.chauffeurId,
          carteCarburantId: m.carteCarburantId,
          nbRecus: m.recus.length,
          dossier: d,
        }))
    );
    const journal = construireJournal(pleins);
    const cap = camion.capaciteReservoir && camion.capaciteReservoir > 0 ? camion.capaciteReservoir : null;
    const prixRefCamion = prixReferenceCarburant(camion.carburant, seuils);

    const referenceSegment = new Map<Segment, number | null>();
    for (const s of journal.segments) {
      const valides = journal.segments.filter((x) => x.valide && x !== s && new Date(x.date) <= new Date(s.date));
      const historique = valides.length >= MIN_SEGMENTS_REFERENCE ? consommationReference(journal.segments, s) : null;
      referenceSegment.set(s, historique ?? (seuils.consoReferenceDefaut > 0 ? seuils.consoReferenceDefaut : null));
    }

    const fenetreMs = seuils.doublePleinHeures * 3_600_000;
    journal.lignes.forEach((ligne, i) => {
      const p = ligne.plein;
      const d = p.dossier;
      const date = new Date(p.date).toISOString();
      const prixRef = prixReferenceCarburant(d.voyage?.typeCarburant ?? camion.carburant, seuils) ?? prixRefCamion;
      const prixEffectif = p.prixLitre && p.prixLitre > 0 ? p.prixLitre : p.litres && p.litres > 0 ? p.montant / p.litres : null;
      const base = { date, mouvementId: p.id };

      // Réservoir
      if (cap && p.litres && p.litres > cap * (1 + seuils.toleranceReservoirPct / 100)) {
        ajouter(d, {
          ...base,
          code: "RESERVOIR_DEPASSE",
          gravite: "critique",
          titre: "Plein supérieur à la capacité du réservoir",
          message: `${fmt(p.litres, 1)} L pour un réservoir de ${fmt(cap)} L (tolérance ${fmt(seuils.toleranceReservoirPct, 1)} %).`,
          montantEnJeu: prixEffectif ? Math.round((p.litres - cap) * prixEffectif) : null,
        });
      }

      // Double plein : pleins du même camion dans la fenêtre précédente
      if (cap && fenetreMs > 0 && p.litres) {
        const tp = new Date(p.date).getTime();
        const voisins = journal.lignes
          .slice(0, i)
          .map((l) => l.plein)
          .filter((q) => tp - new Date(q.date).getTime() <= fenetreMs && tp - new Date(q.date).getTime() >= 0);
        if (voisins.length > 0) {
          const total = voisins.reduce((s, q) => s + (q.litres ?? 0), 0) + p.litres;
          if (total > cap * (1 + seuils.toleranceReservoirPct / 100)) {
            ajouter(d, {
              ...base,
              code: "DOUBLE_PLEIN",
              gravite: "critique",
              titre: "Double plein",
              message: `${voisins.length + 1} pleins en moins de ${fmt(seuils.doublePleinHeures, 1)} h totalisant ${fmt(total, 1)} L pour un réservoir de ${fmt(cap)} L.`,
              montantEnJeu: prixEffectif ? Math.round((total - cap) * prixEffectif) : null,
            });
          }
        }
      }

      // Compteur
      if (p.kilometrage === null) {
        const justifie = !!p.commentaire?.startsWith(PREFIXE_JUSTIFICATION);
        ajouter(d, {
          ...base,
          code: "COMPTEUR_ABSENT",
          gravite: justifie ? "info" : "attention",
          titre: "Plein sans relevé du compteur",
          message: justifie
            ? `Justification : ${p.commentaire!.slice(PREFIXE_JUSTIFICATION.length).split("\n")[0].trim()}`
            : "Sans compteur, la consommation de ce plein ne peut pas être contrôlée.",
          montantEnJeu: null,
        });
      } else if (ligne.kmDepuisPrecedent !== null && ligne.kmDepuisPrecedent < 0) {
        ajouter(d, {
          ...base,
          code: "COMPTEUR_RECUL",
          gravite: "critique",
          titre: "Compteur en recul",
          message: `${fmt(p.kilometrage)} km, soit ${fmt(-ligne.kmDepuisPrecedent)} km de moins qu'au plein précédent.`,
          montantEnJeu: null,
        });
      }

      // Consommation du segment
      const s = ligne.segment;
      const ref = s ? referenceSegment.get(s) ?? null : null;
      if (s && ref) {
        const ecart = ((s.l100 - ref) / ref) * 100;
        const prixMoyen = s.montant / s.litres;
        if (ecart > seuils.consoHaussePct) {
          const exces = s.litres - (ref * s.distance) / 100;
          ajouter(d, {
            ...base,
            code: "CONSO_ELEVEE",
            gravite: ecart > 2 * seuils.consoHaussePct ? "critique" : "attention",
            titre: "Consommation anormalement élevée",
            message: `${fmt(s.l100, 1)} L/100 km sur ${fmt(s.distance)} km pour une référence de ${fmt(ref, 1)} L/100 km (+${fmt(ecart, 0)} %), soit ${fmt(exces, 0)} L de trop.`,
            montantEnJeu: Math.round(exces * prixMoyen),
          });
        } else if (ecart < -seuils.consoBaissePct) {
          ajouter(d, {
            ...base,
            code: "CONSO_BASSE",
            gravite: "attention",
            titre: "Consommation anormalement basse",
            message: `${fmt(s.l100, 1)} L/100 km sur ${fmt(s.distance)} km pour une référence de ${fmt(ref, 1)} L/100 km (${fmt(ecart, 0)} %) : plein non saisi ou compteur erroné ?`,
            montantEnJeu: null,
          });
        }
      }

      // Prix au litre
      if (prixRef && prixEffectif && Math.abs(prixEffectif - prixRef) / prixRef > seuils.prixEcartPct / 100) {
        const plusCher = prixEffectif > prixRef;
        const e = ((prixEffectif - prixRef) / prixRef) * 100;
        ajouter(d, {
          ...base,
          code: "PRIX_ECART",
          gravite: plusCher ? "critique" : "attention",
          titre: plusCher ? "Prix au litre supérieur à la référence" : "Prix au litre inférieur à la référence",
          message: `${fmt(prixEffectif, 2)} F/L payés pour ${fmt(prixRef)} F/L de référence (${e > 0 ? "+" : ""}${fmt(e, 1)} %).`,
          montantEnJeu: p.litres ? Math.round((prixEffectif - prixRef) * p.litres) : null,
        });
      }

      // Cohérence litres × prix / montant
      if (p.litres && p.prixLitre && p.montant > 0) {
        const ecart = (Math.abs(p.litres * p.prixLitre - p.montant) / p.montant) * 100;
        if (ecart > seuils.coherenceMontantPct) {
          ajouter(d, {
            ...base,
            code: "MONTANT_INCOHERENT",
            gravite: "critique",
            titre: "Litres et montant incohérents",
            message: `${fmt(p.litres, 1)} L × ${fmt(p.prixLitre, 2)} F = ${fmt(p.litres * p.prixLitre)} F, montant enregistré ${fmt(p.montant)} F (écart ${fmt(ecart, 1)} %).`,
            montantEnJeu: Math.round(Math.abs(p.litres * p.prixLitre - p.montant)),
          });
        }
      }

      // Reçu
      if (p.nbRecus === 0) {
        ajouter(d, {
          ...base,
          code: "RECU_ABSENT",
          gravite: "attention",
          titre: p.typeOperation === "COMPLEMENT" ? "Complément sans reçu" : "Dépense sans reçu",
          message: [p.stationService, p.numeroTicket ? `ticket ${p.numeroTicket}` : null, `${fmt(p.montant)} F`].filter(Boolean).join(" · "),
          montantEnJeu: p.montant,
        });
      }
    });

    // ---- Contrôles par dossier
    for (const d of siens) {
      const reels = d.mouvements.filter((m) => (MOUVEMENTS_REELS as readonly string[]).includes(m.typeOperation));
      const reel = reels.reduce((s, m) => s + m.montant, 0);
      const derniere = d.mouvements.reduce<Date | null>((acc, m) => (!acc || m.dateOperation > acc ? m.dateOperation : acc), null);
      const dateDossier = (derniere ?? d.voyage?.dateDebut ?? d.createdAt).toISOString();
      const prevision = previsionDossier(d.voyage?.montantPrevisionCarburant ?? 0, d.mouvements);
      if (prevision > 0 && reel > prevision * (1 + seuils.depassementPrevisionPct / 100)) {
        const ecart = ((reel - prevision) / prevision) * 100;
        ajouter(d, {
          date: dateDossier,
          mouvementId: null,
          code: "DEPASSEMENT_PREVISION",
          gravite: ecart > 2 * seuils.depassementPrevisionPct ? "critique" : "attention",
          titre: "Dépenses supérieures à la prévision",
          message: `${fmt(reel)} F dépensés pour ${fmt(prevision)} F prévus (+${fmt(ecart, 1)} %, tolérance ${fmt(seuils.depassementPrevisionPct, 1)} %).`,
          montantEnJeu: Math.round(reel - prevision),
        });
      }
      const recus = d.mouvements.reduce((s, m) => s + m.recus.reduce((a, r) => a + r.montantRecu, 0), 0);
      const nbRecus = d.mouvements.reduce((s, m) => s + m.recus.length, 0);
      if (nbRecus > 0 && reel - recus > 1) {
        ajouter(d, {
          date: dateDossier,
          mouvementId: null,
          code: "RECUS_INSUFFISANTS",
          gravite: "attention",
          titre: "Reçus inférieurs aux dépenses",
          message: `${fmt(recus)} F justifiés sur ${fmt(reel)} F dépensés.`,
          montantEnJeu: Math.round(reel - recus),
        });
      }
    }

    // ---- Synthèse du camion
    segmentsRecents.push(...journal.segments.filter((s) => s.valide && new Date(s.date).getTime() >= debutFenetre));
    const m = moyennes(journal.segments);
    const valides = journal.segments.filter((s) => s.valide);
    const reference =
      valides.length >= MIN_SEGMENTS_REFERENCE
        ? consommationReference(journal.segments)
        : seuils.consoReferenceDefaut > 0
          ? seuils.consoReferenceDefaut
          : null;
    const referenceSource = valides.length >= MIN_SEGMENTS_REFERENCE ? "historique" : reference ? "parametre" : null;
    // Consommation « réelle » affichée : moyenne des 5 derniers segments valides (tendance récente).
    const recents = moyennes(valides.slice(-5));
    const dernier = journal.lignes.length ? journal.lignes[journal.lignes.length - 1].plein : null;
    const carburantAnnee = siens.reduce(
      (s, d) =>
        s +
        d.mouvements
          .filter((x) => (MOUVEMENTS_REELS as readonly string[]).includes(x.typeOperation) && x.dateOperation.getTime() >= debutAnnee)
          .reduce((a, x) => a + x.montant, 0),
      0
    );

    anomalies.sort((a, b) => b.date.localeCompare(a.date));
    toutes.push(...anomalies);

    const analyse: AnalyseCamion = {
      camion: { ...camion, budgetConsomme: budgets.get(camion.id) ?? 0 },
      consommation: recents.l100,
      reference,
      referenceSource,
      ecartReferencePct: recents.l100 !== null && reference ? ((recents.l100 - reference) / reference) * 100 : null,
      coutKm: m.coutKm,
      distance: m.distance,
      nbSegments: valides.length,
      nbPleins: pleins.length,
      dernierPlein: dernier
        ? {
            date: new Date(dernier.date).toISOString(),
            kilometrage: dernier.kilometrage,
            litres: dernier.litres,
            montant: dernier.montant,
            station: dernier.stationService,
          }
        : null,
      carburantAnnee,
      anomalies,
    };

    if (avecLignes) {
      analyse.lignes = journal.lignes
        .map((l): LigneJournalApi => {
          const p = l.plein;
          const ref = l.segment ? referenceSegment.get(l.segment) ?? null : null;
          return {
            mouvementId: p.id,
            dossierId: p.dossier.id,
            dossierReference: referenceDossier(p.dossier),
            voyageId: p.dossier.voyage?.id ?? null,
            typeOperation: p.typeOperation,
            date: new Date(p.date).toISOString(),
            stationService: p.stationService,
            numeroTicket: p.numeroTicket,
            kilometrage: p.kilometrage,
            kmDepuisPrecedent: l.kmDepuisPrecedent,
            litres: p.litres,
            prixLitre: p.prixLitre ?? (p.litres && p.litres > 0 ? Math.round((p.montant / p.litres) * 100) / 100 : null),
            montant: p.montant,
            pleinComplet: p.pleinComplet,
            chauffeur: p.chauffeurId ? nomChauffeur.get(p.chauffeurId) ?? null : null,
            carte: p.carteCarburantId ? numeroCarte.get(p.carteCarburantId) ?? null : null,
            nbRecus: p.nbRecus,
            commentaire: p.commentaire,
            segment: l.segment
              ? {
                  distance: l.segment.distance,
                  litres: l.segment.litres,
                  l100: l.segment.l100,
                  coutKm: l.segment.coutKm,
                  valide: l.segment.valide,
                  reference: ref,
                  ecartPct: ref ? ((l.segment.l100 - ref) / ref) * 100 : null,
                }
              : null,
            raisonSansSegment: l.raisonSansSegment,
            alertes: alertesParMouvement.get(p.id) ?? [],
          };
        })
        .reverse();
    }

    resultat.push(analyse);
  }

  const ordre: Record<Gravite, number> = { critique: 0, attention: 1, info: 2 };
  toutes.sort((a, b) => ordre[a.gravite] - ordre[b.gravite] || b.date.localeCompare(a.date));
  const f = moyennes(segmentsRecents);
  return {
    seuils,
    flotte: { jours: JOURS_INDICATEURS, l100: f.l100, coutKm: f.coutKm, distance: f.distance, litres: f.litres, nbSegments: segmentsRecents.length },
    camions: resultat,
    anomalies: toutes,
  };
}

/** Alertes du mouvement qui vient d'être saisi (retournées par les routes de saisie). */
export async function alertesMouvement(camionId: number, mouvementId: number): Promise<AnomalieCarburant[]> {
  try {
    const { anomalies } = await analyserCarburant({ camionIds: [camionId] });
    return anomalies.filter((a) => a.mouvementId === mouvementId && a.code !== "RECU_ABSENT");
  } catch (error) {
    console.error("Contrôles carburant après saisie :", error);
    return [];
  }
}
