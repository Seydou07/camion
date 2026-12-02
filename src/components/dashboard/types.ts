/** Réponse de GET /api/dashboard (voir l'en-tête de src/app/api/dashboard/route.ts). */
export interface DashboardData {
  genereLe: string;
  camions: { total: number; parStatut: Record<string, number> };
  voyages: {
    enCours: number;
    enCoursListe: {
      id: number;
      numeroVoyage: string;
      destination: string;
      dateDebut: string;
      kilometrageDepart: number;
      camion: { id: number; immatriculation: string };
      chauffeur: { id: number; nom: string; prenom: string | null } | null;
    }[];
    ceMois: number;
    cloturesCeMois: number;
    kmCeMois: number;
  };
  carburant: { depensesCeMois: number; depensesMoisPrecedent: number; variationPct: number | null; litresCeMois: number };
  reparations: { depensesCeMois: number; nombreCeMois: number };
  echeances: {
    seuilJours: number;
    total: number;
    expirees: number;
    items: {
      type: "assurance" | "visite_technique" | "carte_grise" | "cnib" | "document";
      entiteType: "CAMION" | "CHAUFFEUR" | "VOYAGE" | "GLOBAL";
      entiteId: number | null;
      libelle: string;
      date: string;
      joursRestants: number;
      expire: boolean;
      documentId?: number;
    }[];
  };
  signalements?: {
    ouverts: number;
    critiques: number;
    items: {
      id: number;
      titre: string;
      gravite: "mineure" | "majeure" | "critique";
      statut: string;
      dateSignalement: string;
      camion: { id: number; immatriculation: string };
    }[];
  };
  maintenance: {
    total: number;
    enRetard: number;
    aRenseigner: number;
    aRenseignerItems: { id: number; camionId: number; immatriculation: string; type: string }[];
    items: {
      id: number | null;
      source: "planifiee" | "vidange_camion";
      camionId: number;
      immatriculation: string;
      type: string;
      statut: string;
      kilometrageActuel: number;
      kilometrageCible: number;
      kmRestants: number;
      dateLimite: string | null;
      joursRestants: number | null;
      motif: "km" | "date" | "km_et_date";
    }[];
  };
  budget: {
    annee: number;
    budgetGlobal: number;
    dotationTotale: number;
    consommeTotal: number;
    restantTotal: number;
    parCamion: {
      camionId: number;
      immatriculation: string;
      dotation: number;
      consomme: number;
      restant: number;
      pourcentage: number | null;
      alerte: boolean;
    }[];
  };
}
