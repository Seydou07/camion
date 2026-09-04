/** Configuration partagée du module Documents */

export type DocCategorie = "vehicule" | "chauffeur" | "voyage" | "entreprise";
export type DocEntiteType = "CAMION" | "CHAUFFEUR" | "VOYAGE" | "GLOBAL";

export interface DocTypeConfig {
  value: string;
  label: string;
  avecExpiration: boolean;
}

export const TYPES_VEHICULE: DocTypeConfig[] = [
  { value: "carte_grise", label: "Carte grise", avecExpiration: false },
  { value: "assurance", label: "Assurance", avecExpiration: true },
  { value: "visite_technique", label: "Visite technique", avecExpiration: true },
  { value: "tvm", label: "TVM", avecExpiration: true },
  { value: "facture", label: "Facture / Achat", avecExpiration: false },
  { value: "autre", label: "Autre", avecExpiration: false },
];

export const TYPES_CHAUFFEUR: DocTypeConfig[] = [
  { value: "permis", label: "Permis de conduire", avecExpiration: true },
  { value: "cnib", label: "CNIB", avecExpiration: false },
  { value: "visite_medicale", label: "Visite médicale", avecExpiration: true },
  { value: "contrat", label: "Contrat de travail", avecExpiration: false },
  { value: "autre", label: "Autre", avecExpiration: false },
];

export const TYPES_VOYAGE: DocTypeConfig[] = [
  { value: "fiche_voyage", label: "Fiche de voyage", avecExpiration: false },
  { value: "bon_livraison", label: "Bon de livraison", avecExpiration: false },
  { value: "autre", label: "Autre", avecExpiration: false },
];

export const TYPES_ENTREPRISE: DocTypeConfig[] = [
  { value: "licence_transport", label: "Licence de transport", avecExpiration: true },
  { value: "registre_commerce", label: "Registre de commerce", avecExpiration: false },
  { value: "agrement", label: "Agrément", avecExpiration: true },
  { value: "assurance_flotte", label: "Assurance flotte", avecExpiration: true },
  { value: "autre", label: "Autre", avecExpiration: false },
];

export function typesPourCategorie(categorie: DocCategorie): DocTypeConfig[] {
  switch (categorie) {
    case "vehicule":
      return TYPES_VEHICULE;
    case "chauffeur":
      return TYPES_CHAUFFEUR;
    case "voyage":
      return TYPES_VOYAGE;
    case "entreprise":
      return TYPES_ENTREPRISE;
    default:
      return TYPES_VEHICULE;
  }
}

export function entiteTypePourCategorie(categorie: DocCategorie): DocEntiteType {
  switch (categorie) {
    case "vehicule":
      return "CAMION";
    case "chauffeur":
      return "CHAUFFEUR";
    case "voyage":
      return "VOYAGE";
    default:
      return "GLOBAL";
  }
}

/** Statut d'un document selon sa date d'expiration */
export type DocStatutKey = "valide" | "proche" | "expire" | "sans_echeance";

export interface DocStatut {
  key: DocStatutKey;
  label: string;
  badgeClass: string;
  dotClass: string;
}

const SEUIL_JOURS_PROCHE = 30;

export function statutDocument(dateExpiration?: string | Date | null): DocStatut {
  if (!dateExpiration) {
    return {
      key: "sans_echeance",
      label: "Sans échéance",
      badgeClass:
        "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400",
      dotClass: "bg-slate-300 dark:bg-slate-600",
    };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const exp = new Date(dateExpiration);
  exp.setHours(0, 0, 0, 0);

  const joursRestants = Math.ceil((exp.getTime() - today.getTime()) / (1000 * 3600 * 24));

  if (joursRestants < 0) {
    return {
      key: "expire",
      label: `Expiré (${Math.abs(joursRestants)} j)`,
      badgeClass: "bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300",
      dotClass: "bg-red-500",
    };
  }

  if (joursRestants <= SEUIL_JOURS_PROCHE) {
    return {
      key: "proche",
      label:
        joursRestants === 0
          ? "Dernier jour"
          : `Expire dans ${joursRestants} j`,
      badgeClass:
        "bg-orange-50 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300",
      dotClass: "bg-orange-500",
    };
  }

  return {
    key: "valide",
    label: `Valide`,
    badgeClass:
      "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
    dotClass: "bg-emerald-500",
  };
}
