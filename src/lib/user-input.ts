import { ApiError, optEnum } from "./api";
import { ROLES, type Role } from "./rbac";
import { verifierPolitique } from "./mot-de-passe";

export const PASSWORD_MIN_LENGTH = 8;
export const BCRYPT_ROUNDS = 12;

/** Champs publics d'un utilisateur : le hash du mot de passe n'est JAMAIS renvoyé. */
export const PUBLIC_USER_FIELDS = {
  id: true,
  name: true,
  email: true,
  role: true,
  createdAt: true,
  doitChangerMotDePasse: true,
  derniereConnexion: true,
} as const;

export function lireEmail(value: unknown): string {
  if (typeof value !== "string") throw new ApiError("Email invalide");
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ApiError("Email invalide");
  }
  return email;
}

export function lireNom(value: unknown): string {
  if (typeof value !== "string" || value.trim().length < 2) {
    throw new ApiError("Le nom doit contenir au moins 2 caractères");
  }
  return value.trim().slice(0, 100);
}

export function lireMotDePasse(value: unknown): string {
  if (typeof value !== "string" || value.length < PASSWORD_MIN_LENGTH) {
    throw new ApiError(`Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères`);
  }
  if (value.length > 128) throw new ApiError("Mot de passe trop long (128 caractères maximum)");
  return value;
}

/** Mot de passe définitif choisi par la personne : politique complète. */
export function lireNouveauMotDePasse(value: unknown, email?: string | null): string {
  if (typeof value !== "string") throw new ApiError("Mot de passe invalide");
  if (value.length > 128) throw new ApiError("Mot de passe trop long (128 caractères maximum)");
  const { valide, erreurs } = verifierPolitique(value, email);
  if (!valide) throw new ApiError(`Mot de passe refusé : ${erreurs.join(" ")}`);
  return value;
}

export function lireRole(value: unknown, fallback: Role): Role {
  return optEnum(value, ROLES.ALL, "Rôle", fallback);
}
