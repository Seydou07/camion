/**
 * Contrôles (inspections) et signalements : référentiel partagé client / serveur.
 *
 * Chaîne de suivi : Contrôle (check-list) → Signalement (défaut) → Réparation.
 * Chaque point en défaut d'un contrôle devient un signalement suivi jusqu'à sa
 * résolution. Ce fichier ne dépend ni de Prisma ni de Next : il est importé
 * par les formulaires comme par les routes API.
 */

/* ==========================================================================
   Énumérations
   ========================================================================== */

export const RESULTATS_POINT = ["ok", "defaut", "na"] as const;
export type ResultatPoint = (typeof RESULTATS_POINT)[number];

export const TYPES_INSPECTION = ["depart", "retour", "periodique"] as const;
export type TypeInspection = (typeof TYPES_INSPECTION)[number];

export const GRAVITES = ["mineure", "majeure", "critique"] as const;
export type Gravite = (typeof GRAVITES)[number];

export const STATUTS_SIGNALEMENT = ["ouvert", "en_cours", "resolu", "ignore"] as const;
export type StatutSignalement = (typeof STATUTS_SIGNALEMENT)[number];

export const SOURCES_SIGNALEMENT = ["inspection", "chauffeur", "voyage", "atelier"] as const;
export type SourceSignalement = (typeof SOURCES_SIGNALEMENT)[number];

export const CATEGORIES_SIGNALEMENT = [
  "moteur",
  "freinage",
  "pneumatique",
  "electricite",
  "carrosserie",
  "eclairage",
  "documents",
  "securite",
  "autre",
] as const;
export type CategorieSignalement = (typeof CATEGORIES_SIGNALEMENT)[number];

/* ==========================================================================
   Libellés (tonalités alignées sur les badges : rouge = danger, ambre = attention…)
   ========================================================================== */

type Tone = "neutral" | "success" | "warning" | "danger" | "info" | "brand";

export const LIBELLES_TYPE_INSPECTION: Record<TypeInspection, string> = {
  depart: "Contrôle au départ",
  retour: "Contrôle au retour",
  periodique: "Contrôle périodique",
};

export const GRAVITE_INFO: Record<Gravite, { label: string; tone: Tone; aide: string }> = {
  mineure: { label: "Mineure", tone: "neutral", aide: "N'empêche pas de rouler, à corriger au prochain passage à l'atelier." },
  majeure: { label: "Majeure", tone: "warning", aide: "À réparer rapidement, le camion peut encore rouler avec prudence." },
  critique: { label: "Critique", tone: "danger", aide: "Danger ou infraction : le camion ne doit pas partir." },
};

export const STATUT_SIGNALEMENT_INFO: Record<StatutSignalement, { label: string; tone: Tone }> = {
  ouvert: { label: "Ouvert", tone: "warning" },
  en_cours: { label: "En réparation", tone: "info" },
  resolu: { label: "Résolu", tone: "success" },
  ignore: { label: "Classé sans suite", tone: "neutral" },
};

export const SOURCE_SIGNALEMENT_LABELS: Record<SourceSignalement, string> = {
  inspection: "Contrôle",
  chauffeur: "Chauffeur",
  voyage: "Voyage",
  atelier: "Atelier",
};

export const CATEGORIE_LABELS: Record<CategorieSignalement, string> = {
  moteur: "Moteur et niveaux",
  freinage: "Freinage",
  pneumatique: "Pneumatiques",
  electricite: "Électricité",
  carrosserie: "Carrosserie et cabine",
  eclairage: "Éclairage",
  documents: "Documents",
  securite: "Sécurité et chargement",
  autre: "Autre",
};

/** Type de réparation (TYPES_REPARATION) déduit de la catégorie d'un signalement. */
export const TYPE_REPARATION_PAR_CATEGORIE: Record<CategorieSignalement, string> = {
  moteur: "mecanique",
  freinage: "freinage",
  pneumatique: "pneus",
  electricite: "electricite",
  carrosserie: "carrosserie",
  eclairage: "electricite",
  documents: "autre",
  securite: "autre",
  autre: "autre",
};

/** Ordre de tri : critique d'abord. */
export const RANG_GRAVITE: Record<Gravite, number> = { critique: 0, majeure: 1, mineure: 2 };

export function graviteMax(a: Gravite, b: Gravite): Gravite {
  return RANG_GRAVITE[a] <= RANG_GRAVITE[b] ? a : b;
}

export function estGravite(v: unknown): v is Gravite {
  return typeof v === "string" && (GRAVITES as readonly string[]).includes(v);
}

export function estCategorie(v: unknown): v is CategorieSignalement {
  return typeof v === "string" && (CATEGORIES_SIGNALEMENT as readonly string[]).includes(v);
}

/* ==========================================================================
   Check-list standard d'un camion poids lourd
   Points adaptés au terrain (routes dégradées, chaleur, poussière, contrôles
   routiers) : chaque point est noté OK / défaut / non applicable.
   ========================================================================== */

export interface PointControle {
  code: string;
  libelle: string;
  /** Précision affichée sous le libellé. */
  aide?: string;
  groupe: string;
  /** Catégorie du signalement créé si le point est en défaut. */
  categorie: CategorieSignalement;
  /** Gravité proposée par défaut (modifiable à la saisie). */
  gravite: Gravite;
}

export const GROUPES_CONTROLE = [
  "Pneumatiques et roues",
  "Freinage",
  "Éclairage et visibilité",
  "Moteur et niveaux",
  "Équipements de sécurité",
  "Chargement",
  "Documents à bord",
] as const;

export const CHECKLIST_STANDARD: PointControle[] = [
  // Pneumatiques et roues
  { code: "pneus_avant", libelle: "Pneus avant", aide: "Usure, pression, entailles, hernies", groupe: "Pneumatiques et roues", categorie: "pneumatique", gravite: "majeure" },
  { code: "pneus_arriere", libelle: "Pneus arrière et jumelés", aide: "Usure, pression, cailloux entre jumelés", groupe: "Pneumatiques et roues", categorie: "pneumatique", gravite: "majeure" },
  { code: "ecrous_roues", libelle: "Écrous de roues", aide: "Présents et serrés", groupe: "Pneumatiques et roues", categorie: "pneumatique", gravite: "critique" },
  { code: "roue_secours", libelle: "Roue de secours, cric et clé", groupe: "Pneumatiques et roues", categorie: "pneumatique", gravite: "mineure" },

  // Freinage
  { code: "freins_service", libelle: "Freins", aide: "Pédale ferme, freinage droit", groupe: "Freinage", categorie: "freinage", gravite: "critique" },
  { code: "frein_parc", libelle: "Frein de stationnement", groupe: "Freinage", categorie: "freinage", gravite: "majeure" },
  { code: "circuit_air", libelle: "Pression d'air et circuit de freinage", aide: "Manomètre, fuite d'air audible", groupe: "Freinage", categorie: "freinage", gravite: "critique" },
  { code: "liquide_frein", libelle: "Liquide de frein", aide: "Niveau entre mini et maxi", groupe: "Freinage", categorie: "freinage", gravite: "majeure" },

  // Éclairage et visibilité
  { code: "phares", libelle: "Phares et feux de position", groupe: "Éclairage et visibilité", categorie: "eclairage", gravite: "majeure" },
  { code: "feux_stop", libelle: "Feux stop", groupe: "Éclairage et visibilité", categorie: "eclairage", gravite: "majeure" },
  { code: "clignotants", libelle: "Clignotants et feux de détresse", groupe: "Éclairage et visibilité", categorie: "eclairage", gravite: "majeure" },
  { code: "retroviseurs", libelle: "Rétroviseurs", aide: "Présents, fixés, non cassés", groupe: "Éclairage et visibilité", categorie: "carrosserie", gravite: "majeure" },
  { code: "pare_brise", libelle: "Pare-brise et essuie-glaces", groupe: "Éclairage et visibilité", categorie: "carrosserie", gravite: "mineure" },

  // Moteur et niveaux
  { code: "huile_moteur", libelle: "Niveau d'huile moteur", groupe: "Moteur et niveaux", categorie: "moteur", gravite: "majeure" },
  { code: "liquide_refroidissement", libelle: "Niveau d'eau de refroidissement", groupe: "Moteur et niveaux", categorie: "moteur", gravite: "majeure" },
  { code: "fuites", libelle: "Fuites sous le véhicule", aide: "Huile, gasoil, eau", groupe: "Moteur et niveaux", categorie: "moteur", gravite: "majeure" },
  { code: "batterie", libelle: "Batterie", aide: "Fixation, cosses propres et serrées", groupe: "Moteur et niveaux", categorie: "electricite", gravite: "mineure" },
  { code: "voyants", libelle: "Voyants du tableau de bord", aide: "Aucun voyant d'alerte allumé moteur tournant", groupe: "Moteur et niveaux", categorie: "moteur", gravite: "majeure" },

  // Équipements de sécurité
  { code: "ceinture", libelle: "Ceinture de sécurité", groupe: "Équipements de sécurité", categorie: "securite", gravite: "majeure" },
  { code: "klaxon", libelle: "Klaxon", groupe: "Équipements de sécurité", categorie: "electricite", gravite: "mineure" },
  { code: "extincteur", libelle: "Extincteur", aide: "Présent, chargé, date valide", groupe: "Équipements de sécurité", categorie: "securite", gravite: "majeure" },
  { code: "triangle", libelle: "Triangle de présignalisation", groupe: "Équipements de sécurité", categorie: "securite", gravite: "mineure" },
  { code: "trousse_secours", libelle: "Trousse de secours", groupe: "Équipements de sécurité", categorie: "securite", gravite: "mineure" },

  // Chargement
  { code: "arrimage", libelle: "Bâche, sangles et arrimage", aide: "Bâche sans déchirure, sangles en bon état", groupe: "Chargement", categorie: "securite", gravite: "majeure" },

  // Documents à bord
  { code: "carte_grise", libelle: "Carte grise", groupe: "Documents à bord", categorie: "documents", gravite: "majeure" },
  { code: "assurance", libelle: "Attestation d'assurance", aide: "Valide à la date du voyage", groupe: "Documents à bord", categorie: "documents", gravite: "critique" },
  { code: "visite_technique", libelle: "Visite technique", aide: "Valide à la date du voyage", groupe: "Documents à bord", categorie: "documents", gravite: "critique" },
  { code: "permis", libelle: "Permis du chauffeur", aide: "Catégorie poids lourd, valide", groupe: "Documents à bord", categorie: "documents", gravite: "critique" },
];

const POINTS_PAR_CODE = new Map(CHECKLIST_STANDARD.map((p) => [p.code, p]));

export function pointControle(code: string): PointControle | undefined {
  return POINTS_PAR_CODE.get(code);
}

/* ==========================================================================
   Saisie et résultats
   ========================================================================== */

/** Résultat d'un point tel qu'enregistré dans Inspection.resultats (JSON). */
export interface ResultatControle {
  code: string;
  libelle: string;
  resultat: ResultatPoint;
  commentaire?: string | null;
  /** Gravité retenue pour un défaut. */
  gravite?: Gravite | null;
}

/** État de saisie d'un point dans le formulaire. */
export interface SaisiePoint {
  resultat: ResultatPoint | null;
  gravite: Gravite;
  commentaire: string;
}

export type SaisieControle = Record<string, SaisiePoint>;

/** Saisie vierge : aucun point renseigné, gravité par défaut de chaque point. */
export function saisieVierge(points: PointControle[] = CHECKLIST_STANDARD): SaisieControle {
  return Object.fromEntries(points.map((p) => [p.code, { resultat: null, gravite: p.gravite, commentaire: "" }]));
}

/** Corps envoyé à l'API (inspectionDepart, inspectionRetour, POST /api/inspections). */
export interface InspectionPayload {
  resultats: { code: string; resultat: ResultatPoint; commentaire?: string; gravite?: Gravite }[];
  notes?: string | null;
}

export function versPayload(saisie: SaisieControle, notes?: string): InspectionPayload {
  return {
    resultats: CHECKLIST_STANDARD.filter((p) => saisie[p.code]?.resultat).map((p) => {
      const s = saisie[p.code];
      return {
        code: p.code,
        resultat: s.resultat!,
        ...(s.commentaire.trim() ? { commentaire: s.commentaire.trim() } : {}),
        ...(s.resultat === "defaut" ? { gravite: s.gravite } : {}),
      };
    }),
    notes: notes?.trim() || null,
  };
}

export function bilanSaisie(saisie: SaisieControle) {
  const valeurs = CHECKLIST_STANDARD.map((p) => saisie[p.code]);
  const renseignes = valeurs.filter((v) => v?.resultat).length;
  const defauts = CHECKLIST_STANDARD.filter((p) => saisie[p.code]?.resultat === "defaut");
  return {
    total: CHECKLIST_STANDARD.length,
    renseignes,
    complet: renseignes === CHECKLIST_STANDARD.length,
    defauts,
    critiques: defauts.filter((p) => saisie[p.code].gravite === "critique"),
  };
}

/** Lecture tolérante du JSON stocké (anciens enregistrements, valeurs inattendues). */
export function lireResultats(json: unknown): ResultatControle[] {
  if (!Array.isArray(json)) return [];
  return json
    .filter((r): r is Record<string, unknown> => !!r && typeof r === "object")
    .map((r) => ({
      code: String(r.code ?? ""),
      libelle: String(r.libelle ?? pointControle(String(r.code ?? ""))?.libelle ?? r.code ?? ""),
      resultat: (RESULTATS_POINT as readonly string[]).includes(String(r.resultat)) ? (r.resultat as ResultatPoint) : "na",
      commentaire: typeof r.commentaire === "string" ? r.commentaire : null,
      gravite: estGravite(r.gravite) ? r.gravite : null,
    }));
}
