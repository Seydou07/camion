import { getServerSession } from "next-auth/next";
import { authOptions } from "./auth";

export type Role = "admin" | "gestionnaire" | "utilisateur";

const ALL_ROLES: Role[] = ["admin", "gestionnaire", "utilisateur"];
const WRITE_ROLES: Role[] = ["admin", "gestionnaire"]; // Gestionnaire gère tout
const ADMIN_ONLY: Role[] = ["admin"]; // Gestion des utilisateurs / rôles

/** Récupère le rôle de l'utilisateur connecté (ou null si non connecté). */
export async function getSessionRole(): Promise<Role | null> {
  try {
    const session = await getServerSession(authOptions);
    const role = (session?.user as { role?: Role } | undefined)?.role;
    return role && ALL_ROLES.includes(role) ? (role as Role) : null;
  } catch {
    return null;
  }
}

/**
 * Vérifie que l'utilisateur connecté peut effectuer une écriture (create/update/delete).
 * Seuls admin et gestionnaire le peuvent.
 */
export async function canWrite(): Promise<boolean> {
  const role = await getSessionRole();
  return !!role && WRITE_ROLES.includes(role);
}

/**
 * Vérifie que l'utilisateur connecté dispose d'un rôle parmi une liste donnée.
 * Retourne { ok, role } pour un usage simple dans les routes API.
 */
export async function hasRole(roles: Role[]): Promise<{ ok: boolean; role: Role | null }> {
  const role = await getSessionRole();
  if (!role) return { ok: false, role: null };
  return { ok: roles.includes(role), role };
}

/** Les opérations réservées à l'administration (gestion des utilisateurs). */
export async function isAdmin(): Promise<boolean> {
  const role = await getSessionRole();
  return role === "admin";
}

export const ROLES = {
  ALL: ALL_ROLES,
  WRITE: WRITE_ROLES,
  ADMIN_ONLY,
};

export function roleLabel(role?: string | null): string {
  switch (role) {
    case "admin":
      return "Administrateur";
    case "gestionnaire":
      return "Gestionnaire";
    case "utilisateur":
      return "Lecture seule";
    default:
      return "Sans rôle";
  }
}
