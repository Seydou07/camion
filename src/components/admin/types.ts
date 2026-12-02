/** Types des réponses de /api/users et /api/history. */

export type RoleUtilisateur = "admin" | "gestionnaire" | "utilisateur";

export interface Utilisateur {
  id: number;
  name: string;
  email: string;
  role: string;
  createdAt: string;
  /** Mot de passe provisoire pas encore remplacé par la personne. */
  doitChangerMotDePasse?: boolean;
  derniereConnexion?: string | null;
}

export interface JournalEntree {
  id: number;
  action: string;
  entity: string;
  entityId: number | null;
  details: string | null;
  userId: number | null;
  createdAt: string;
  user: { id: number; name: string; email: string } | null;
}

export interface JournalPage {
  logs: JournalEntree[];
  total: number;
  page: number;
  pageSize: number;
}

/** Valeurs brutes renvoyées par GET /api/parametres (clé → valeur texte). */
export type ParametresMap = Record<string, string>;

export const ROLE_DESCRIPTIONS: Record<RoleUtilisateur, string> = {
  admin: "Accès complet : gestion des comptes, suppressions et paramètres.",
  gestionnaire: "Crée et modifie camions, chauffeurs, voyages, carburant et maintenance. Ne gère pas les comptes.",
  utilisateur: "Consultation uniquement, aucune modification possible.",
};

export const ROLES_ORDONNES: RoleUtilisateur[] = ["admin", "gestionnaire", "utilisateur"];
