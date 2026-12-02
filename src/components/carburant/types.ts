/**
 * Types du module carburant, alignés sur les réponses de :
 * - GET /api/carburant et GET /api/carburant/[id] (dossier + voyage + camion + chauffeur + mouvements + reçus)
 * - GET /api/camions (camion enrichi : budgetConsomme recalculé sur l'année civile)
 * - GET /api/parametres (table clé → valeur)
 */

export type TypeMouvement = "PREVISION" | "COMPLEMENT" | "DEPENSE" | "AJUSTEMENT";

export interface RecuCarburant {
  id: number;
  mouvementId: number;
  cheminImage: string;
  nomFichier: string | null;
  mimeType: string | null;
  tailleOctets: number | null;
  montantRecu: number;
  dateRecu: string;
  commentaire: string | null;
  createdAt: string;
}

export interface MouvementCarburant {
  id: number;
  carburantId: number;
  dateOperation: string;
  typeOperation: TypeMouvement;
  montant: number;
  stationService: string | null;
  numeroTicket: string | null;
  kilometrage: number | null;
  litres: number | null;
  prixLitre: number | null;
  commentaire: string | null;
  utilisateurId: number | null;
  createdAt: string;
  recus: RecuCarburant[];
}

export interface VoyageCarburant {
  id: number;
  numeroVoyage: string;
  destination: string;
  statut: string;
  dateDebut: string;
  dateFin: string | null;
  kilometrageDepart: number;
  kilometrageArrivee: number | null;
  montantPrevisionCarburant: number;
  typeCarburant: string | null;
  litresConsommes: number | null;
  coutCarburantReel: number | null;
}

export interface CamionDossier {
  id: number;
  immatriculation: string;
  marque: string;
  modele: string | null;
  budgetConsomme: number;
  dotationAnnuelle: number | null;
}

export interface DossierCarburant {
  id: number;
  voyageId: number | null;
  camionId: number;
  chauffeurId: number | null;
  montantPrevision: number;
  totalComplements: number;
  totalDepenses: number;
  totalRecuValide: number;
  statut: string;
  createdAt: string;
  updatedAt: string;
  voyage: VoyageCarburant | null;
  camion: CamionDossier | null;
  chauffeur: { id: number; nom: string; prenom: string | null } | null;
  mouvements: MouvementCarburant[];
}

export interface CamionFlotte {
  id: number;
  immatriculation: string;
  marque: string;
  modele: string | null;
  statut: string;
  carburant: string | null;
  kilometrageActuel: number;
  chauffeurId: number | null;
  capaciteReservoir: number | null;
  dotationAnnuelle: number | null;
  /** Recalculé par l'API sur l'année civile (carburant réel + frais de voyage + réparations imputées). */
  budgetConsomme: number;
  alerteBudget?: boolean;
}

export type Parametres = Record<string, string>;

/** Chiffres dérivés d'un dossier (calculés côté client depuis les mouvements). */
export interface DossierMetrics {
  /** Prévision initiale (voyage) + prévisions saisies en mouvement. */
  prevision: number;
  previsionInitiale: number;
  previsionsAjoutees: number;
  depenses: number;
  complements: number;
  ajustements: number;
  /** Dépenses + compléments + ajustements : ce qui consomme réellement le budget. */
  reel: number;
  /** Écart réel − prévision (null sans prévision). */
  ecart: number | null;
  ecartPct: number | null;
  /** Somme des montants portés sur les reçus. */
  recus: number;
  nbRecus: number;
  /** Part du réel non couverte par un reçu. */
  nonJustifie: number;
  mouvementsSansRecu: number;
  litres: number;
  distance: number | null;
  coutKm: number | null;
  /** L/100 km, seulement si des litres ont été saisis. */
  consommation: number | null;
  /** Date de référence : début du voyage ou ouverture du dossier. */
  dateRef: string;
  derniereOperation: string | null;
}

export interface DossierRow extends DossierMetrics {
  dossier: DossierCarburant;
  reference: string;
  anomalies: Anomalie[];
}

export type AnomalieType = "depassement" | "recus_insuffisants" | "sans_recu" | "prix_litre" | "cout_km";

export interface Anomalie {
  key: string;
  type: AnomalieType;
  gravite: "danger" | "warning";
  dossierId: number;
  mouvementId?: number;
  titre: string;
  detail: string;
  /** Montant en jeu (dépassement, montant non justifié…). */
  montant: number | null;
  date: string;
}

export type Periode = "mois" | "mois_precedent" | "trimestre" | "annee" | "tout";
