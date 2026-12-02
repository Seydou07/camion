/** Types des réponses de /api/chauffeurs, /api/camions et /api/voyages utilisés par le module. */
import type { Inspection, Signalement } from "@/components/signalements/types";

export interface PersonneRef {
  id: number;
  nom: string;
  prenom: string | null;
}

export interface CamionRef {
  id: number;
  immatriculation: string;
  marque: string;
  modele: string | null;
}

/** Élément de GET /api/chauffeurs. */
export interface Chauffeur extends PersonneRef {
  telephone: string | null;
  numeroPermis: string | null;
  numeroCnib: string | null;
  dateExpirationCnib: string | null;
  statut: string;
  estApprenti: boolean;
  titulaireId: number | null;
  createdAt: string;
  camion: CamionRef | null;
  titulaire: PersonneRef | null;
  apprentis: PersonneRef[];
  voyagesApprenti: { id: number; numeroVoyage: string }[];
}

/** Élément de GET /api/camions (champs utilisés ici). */
export interface CamionOption extends CamionRef {
  statut: string;
  chauffeurId: number | null;
}

/** Élément de GET /api/voyages (champs utilisés ici). */
export interface VoyageResume {
  id: number;
  numeroVoyage: string;
  destination: string;
  statut: string;
  dateDebut: string;
  dateFin: string | null;
  camion: { id: number; immatriculation: string } | null;
  chauffeur: PersonneRef | null;
  apprentis: PersonneRef[];
}

/** Voyage en cours d'un chauffeur (titulaire ou apprenti). */
export interface VoyageEnCours {
  id: number;
  numeroVoyage: string;
  destination?: string;
}

/** Corps envoyé à POST / PUT /api/chauffeurs. */
export interface ChauffeurPayload {
  nom: string;
  prenom: string | null;
  telephone: string | null;
  numeroPermis: string | null;
  numeroCnib: string | null;
  dateExpirationCnib: string | null;
  statut: string;
  estApprenti: boolean;
  titulaireId: number | null;
  camionId: number | null;
  apprentiIds: number[];
}

/** Voyage dans la fiche détaillée (GET /api/chauffeurs/[id]). */
export interface VoyageChauffeur {
  id: number;
  numeroVoyage: string;
  destination: string;
  statut: string;
  dateDebut: string;
  dateFin: string | null;
  camion: { id: number; immatriculation: string } | null;
  chauffeur?: PersonneRef | null;
}

export interface AffectationChauffeur {
  id: number;
  role: "titulaire" | "apprenti" | string;
  debut: string;
  fin: string | null;
  motif: string | null;
  camion: { id: number; immatriculation: string } | null;
  titulaire: PersonneRef | null;
}

/** GET /api/chauffeurs/[id] (champs utilisés par la fiche). */
export interface ChauffeurDetail {
  id: number;
  voyages: VoyageChauffeur[];
  voyagesApprenti: VoyageChauffeur[];
  affectations: AffectationChauffeur[];
  inspections: Inspection[];
  signalements: Signalement[];
}
