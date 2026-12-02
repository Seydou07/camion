/**
 * Utilitaires partagés par les routes API (src/app/api/**) :
 *  - authentification / autorisation (le proxy ne protège QUE les pages, pas /api) ;
 *  - validation des entrées (identifiants, nombres, dates, énumérations, URLs de fichiers) ;
 *  - gestion d'erreurs uniforme qui ne divulgue jamais les détails internes.
 *
 * Usage type dans une route :
 *
 *   const auth = await requireWrite();
 *   if (auth instanceof NextResponse) return auth;
 *   ...
 *   } catch (error) {
 *     return handleApiError(error, "POST /api/camions", "Erreur lors de la création");
 *   }
 */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { Prisma } from "@prisma/client";
import { authOptions } from "./auth";
import { prisma } from "./prisma";
import { ROLES, type Role } from "./rbac";
import { canonicalStorageUrl, parseStorageRef } from "./storage";

// ---------------------------------------------------------------------------
// Authentification / autorisation
// ---------------------------------------------------------------------------

export interface AuthContext {
  userId: number;
  role: Role;
  name: string;
  /** Mot de passe provisoire : seules les routes du compte restent accessibles. */
  doitChangerMotDePasse: boolean;
}

const MSG_NON_CONNECTE = "Authentification requise";
const MSG_ECRITURE =
  "Non autorisé : opération réservée aux administrateurs et gestionnaires";
const MSG_ADMIN =
  "Non autorisé : seuls les administrateurs peuvent effectuer cette opération";

/**
 * Cache court des comptes relus en base : évite une requête SQL à chaque appel
 * d'API. Vidé dès qu'un compte est modifié ou supprimé (invaliderCacheUtilisateur).
 */
const CACHE_UTILISATEUR_MS = 30_000;
const cacheUtilisateurs = new Map<number, { ctx: AuthContext | null; versionMotDePasse: number; expire: number }>();

/** À appeler après toute modification ou suppression d'un compte. */
export function invaliderCacheUtilisateur(userId?: number) {
  if (userId === undefined) cacheUtilisateurs.clear();
  else cacheUtilisateurs.delete(userId);
}

/**
 * Vérifie la session ET relit l'utilisateur en base (cache de 30 s, vidé à chaque
 * modification de compte) : un compte supprimé ou rétrogradé perd ses droits
 * immédiatement, même si son JWT est encore valide.
 */
export async function getAuthContext(): Promise<AuthContext | null> {
  try {
    const session = await getServerSession(authOptions);
    const rawId = (session?.user as { id?: string } | undefined)?.id;
    const versionSession = session?.user?.versionMotDePasse ?? 0;
    const userId = rawId ? Number(rawId) : NaN;
    if (!Number.isInteger(userId) || userId <= 0) return null;

    const enCache = cacheUtilisateurs.get(userId);
    if (enCache && enCache.expire > Date.now()) {
      return enCache.ctx && enCache.versionMotDePasse === versionSession ? enCache.ctx : null;
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, name: true, doitChangerMotDePasse: true, motDePasseModifieLe: true },
    });
    const versionCompte = user?.motDePasseModifieLe?.getTime() ?? 0;
    const ctx = user && (ROLES.ALL as string[]).includes(user.role)
      ? { userId: user.id, role: user.role as Role, name: user.name, doitChangerMotDePasse: user.doitChangerMotDePasse }
      : null;
    cacheUtilisateurs.set(userId, { ctx, versionMotDePasse: versionCompte, expire: Date.now() + CACHE_UTILISATEUR_MS });
    // Session ouverte avant le dernier changement de mot de passe : invalide
    // (déconnecte les autres appareils et une éventuelle session volée).
    return versionSession === versionCompte ? ctx : null;
  } catch (error) {
    console.error("Erreur de vérification de session:", error);
    return null;
  }
}

/** Tout utilisateur connecté (lecture). */
export async function requireAuth(): Promise<AuthContext | NextResponse> {
  return requireRoles(ROLES.ALL);
}

/** admin + gestionnaire (création / modification / suppression). */
export async function requireWrite(): Promise<AuthContext | NextResponse> {
  return requireRoles(ROLES.WRITE, MSG_ECRITURE);
}

/** admin uniquement (gestion des comptes, réinitialisation). */
export async function requireAdmin(): Promise<AuthContext | NextResponse> {
  return requireRoles(ROLES.ADMIN_ONLY, MSG_ADMIN);
}

export async function requireRoles(
  roles: Role[],
  forbiddenMessage = "Non autorisé"
): Promise<AuthContext | NextResponse> {
  const ctx = await getAuthContext();
  if (!ctx) {
    return NextResponse.json({ error: MSG_NON_CONNECTE }, { status: 401 });
  }
  if (ctx.doitChangerMotDePasse) {
    return NextResponse.json(
      { error: "Choisissez votre mot de passe avant d'utiliser l'application.", code: "MOT_DE_PASSE_A_CHANGER" },
      { status: 403 }
    );
  }
  if (!roles.includes(ctx.role)) {
    return NextResponse.json({ error: forbiddenMessage }, { status: 403 });
  }
  return ctx;
}

// ---------------------------------------------------------------------------
// Erreurs
// ---------------------------------------------------------------------------

/** Erreur de validation : renvoyée telle quelle au client avec un statut 4xx. */
export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
    this.name = "ApiError";
  }
}

/**
 * Convertit une erreur en réponse JSON sans divulguer de détails internes
 * (messages Prisma, stack, noms de tables...). Le détail part dans les logs serveur.
 */
export function handleApiError(
  error: unknown,
  context: string,
  fallbackMessage = "Erreur interne du serveur"
): NextResponse {
  if (error instanceof ApiError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case "P2002":
        return NextResponse.json(
          { error: "Un enregistrement avec cette valeur existe déjà" },
          { status: 409 }
        );
      case "P2003":
      case "P2014":
        return NextResponse.json(
          { error: "Opération impossible : des données liées existent" },
          { status: 409 }
        );
      case "P2025":
        return NextResponse.json({ error: "Enregistrement introuvable" }, { status: 404 });
    }
  }
  if (error instanceof SyntaxError) {
    return NextResponse.json({ error: "Corps de requête JSON invalide" }, { status: 400 });
  }
  console.error(`Erreur ${context}:`, error);
  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}

// ---------------------------------------------------------------------------
// Validation des entrées
// ---------------------------------------------------------------------------

type Body = Record<string, unknown>;

/** Lit un corps JSON et vérifie qu'il s'agit d'un objet. */
export async function readJsonObject(request: Request): Promise<Body> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ApiError("Corps de requête JSON invalide");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ApiError("Corps de requête invalide : objet JSON attendu");
  }
  return body as Body;
}

/** Identifiant de route ("12") → entier positif, sinon 400. */
export function parseId(value: string | null | undefined, label = "ID"): number {
  if (!value || !/^\d{1,9}$/.test(value)) throw new ApiError(`${label} invalide`);
  const n = Number(value);
  if (n <= 0) throw new ApiError(`${label} invalide`);
  return n;
}

/** Identifiant optionnel issu d'un corps JSON / query string ("aucun", "", null → null). */
export function optId(value: unknown, label = "ID"): number | null {
  if (
    value === undefined ||
    value === null ||
    value === "" ||
    value === "aucun" ||
    value === "aucune" ||
    value === "tous"
  )
    return null;
  return parseId(String(value), label);
}

function isEmpty(v: unknown) {
  return v === undefined || v === null || (typeof v === "string" && v.trim() === "");
}

interface NumOpts {
  min?: number;
  max?: number;
}

/** Nombre optionnel ; valeur invalide → 400 (au lieu d'un NaN silencieux). */
export function optNumber(value: unknown, label: string, opts: NumOpts = {}): number | null {
  if (isEmpty(value)) return null;
  const n = typeof value === "number" ? value : Number(String(value).replace(",", "."));
  if (!Number.isFinite(n)) throw new ApiError(`${label} : nombre invalide`);
  if (opts.min !== undefined && n < opts.min)
    throw new ApiError(`${label} doit être supérieur ou égal à ${opts.min}`);
  if (opts.max !== undefined && n > opts.max)
    throw new ApiError(`${label} doit être inférieur ou égal à ${opts.max}`);
  return n;
}

export function reqNumber(value: unknown, label: string, opts: NumOpts = {}): number {
  const n = optNumber(value, label, opts);
  if (n === null) throw new ApiError(`${label} est obligatoire`);
  return n;
}

export function optInt(value: unknown, label: string, opts: NumOpts = {}): number | null {
  const n = optNumber(value, label, opts);
  if (n === null) return null;
  if (!Number.isInteger(n)) throw new ApiError(`${label} doit être un nombre entier`);
  if (Math.abs(n) > 2_147_483_647) throw new ApiError(`${label} hors limites`);
  return n;
}

export function reqInt(value: unknown, label: string, opts: NumOpts = {}): number {
  const n = optInt(value, label, opts);
  if (n === null) throw new ApiError(`${label} est obligatoire`);
  return n;
}

/** Date optionnelle ; chaîne non interprétable → 400. Bornes raisonnables 1990–2100. */
export function optDate(value: unknown, label: string): Date | null {
  if (isEmpty(value)) return null;
  if (typeof value !== "string" && typeof value !== "number" && !(value instanceof Date)) {
    throw new ApiError(`${label} : date invalide`);
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new ApiError(`${label} : date invalide`);
  const y = d.getFullYear();
  if (y < 1990 || y > 2100) throw new ApiError(`${label} : date hors limites`);
  return d;
}

export function reqDate(value: unknown, label: string): Date {
  const d = optDate(value, label);
  if (!d) throw new ApiError(`${label} est obligatoire`);
  return d;
}

/** Chaîne optionnelle, rognée et tronquée (évite les champs de plusieurs Mo). */
export function optString(value: unknown, maxLength = 255): string | null {
  if (isEmpty(value)) return null;
  if (typeof value !== "string" && typeof value !== "number") return null;
  return String(value).trim().slice(0, maxLength);
}

export function reqString(value: unknown, label: string, maxLength = 255): string {
  const s = optString(value, maxLength);
  if (!s) throw new ApiError(`${label} est obligatoire`);
  return s;
}

/** Valeur d'énumération ; absente → défaut, inconnue → 400. */
export function optEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  label: string,
  fallback: T
): T;
export function optEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  label: string,
  fallback?: undefined
): T | undefined;
export function optEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  label: string,
  fallback?: T
): T | undefined {
  if (isEmpty(value)) return fallback;
  if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) {
    throw new ApiError(`${label} invalide (valeurs acceptées : ${allowed.join(", ")})`);
  }
  return value as T;
}

/** Liste d'identifiants (["1","2"] ou [1,2]) → entiers uniques ; valeur invalide → 400. */
export function idList(value: unknown, label = "Identifiants", max = 100): number[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new ApiError(`${label} : liste attendue`);
  if (value.length > max) throw new ApiError(`${label} : ${max} éléments maximum`);
  return Array.from(new Set(value.map((v) => parseId(String(v), label))));
}

/** Filtre de query string "tous"/absent → undefined, sinon valeur. */
export function queryFilter(value: string | null): string | undefined {
  if (!value || value === "tous" || value === "all") return undefined;
  return value.slice(0, 100);
}

// ---------------------------------------------------------------------------
// Énumérations métier
// ---------------------------------------------------------------------------

export const STATUTS_CAMION = ["en_service", "en_mission", "en_attente", "en_panne", "hors_service"] as const;
export const STATUTS_CHAUFFEUR = ["actif", "inactif", "conge", "suspendu"] as const;
export const STATUTS_VOYAGE = ["EN_COURS", "CLOTURE", "ANNULE"] as const;
export const STATUTS_CARBURANT = ["EN_COURS", "CLOTURE"] as const;
export const TYPES_MOUVEMENT = ["PREVISION", "COMPLEMENT", "DEPENSE", "AJUSTEMENT"] as const;
// "annule" (nouveau front) et "annulee" (historique) sont tous deux acceptés.
export const STATUTS_REPARATION = ["terminee", "en_cours", "planifiee", "annulee", "annule"] as const;
export const STATUTS_REPARATION_ANNULEE = ["annulee", "annule"];
export const SOURCES_PAIEMENT = ["budget_vehicule", "carte_carburant", "especes"] as const;
export const STATUTS_MAINTENANCE = ["planifie", "en_retard", "realise", "annule"] as const;
export const STATUTS_CARTE = ["actif", "inactif", "bloque"] as const;
export const STATUTS_DOCUMENT = ["actif", "archive"] as const;
export const CATEGORIES_DOCUMENT = ["vehicule", "chauffeur", "voyage", "entreprise"] as const;
export const ENTITES_DOCUMENT = ["CAMION", "CHAUFFEUR", "VOYAGE", "GLOBAL"] as const;

// ---------------------------------------------------------------------------
// Fichiers
// ---------------------------------------------------------------------------

/**
 * Valide une URL de fichier (reçu, document) envoyée par le client avant de la
 * stocker : seules les URLs du stockage Supabase du projet ou les chemins
 * locaux /uploads/... sont acceptés. Empêche le stockage de liens
 * `javascript:` (XSS) ou vers des sites tiers (hameçonnage).
 */
export function safeFileUrl(value: unknown, label = "URL du fichier"): string {
  if (typeof value !== "string" || value.trim() === "" || value.length > 2048) {
    throw new ApiError(`${label} invalide`);
  }
  const url = value.trim();

  if (url.startsWith("/uploads/")) {
    if (url.includes("..") || url.includes("\\") || url.includes("//")) {
      throw new ApiError(`${label} invalide`);
    }
    return url;
  }

  // URL du stockage Supabase du projet (publique OU signée, ex. renvoyée par
  // /api/uploads/receipts) → normalisée en référence stable sans jeton.
  const ref = parseStorageRef(url);
  if (!ref) {
    throw new ApiError(`${label} : seuls les fichiers téléversés via l'application sont acceptés`);
  }
  return canonicalStorageUrl(ref);
}

const SIGNATURES: Record<string, (b: Uint8Array) => boolean> = {
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) =>
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  "image/webp": (b) =>
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50,
  "application/pdf": (b) =>
    b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46,
};

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export interface ValidatedUpload {
  buffer: ArrayBuffer;
  mimeType: string;
  extension: string;
  originalName: string;
  size: number;
}

/**
 * Valide un fichier multipart : présence, taille, type MIME autorisé ET
 * signature binaire (le type déclaré par le navigateur n'est pas fiable).
 * L'extension est dérivée du type réel, jamais du nom fourni (pas de traversée
 * de répertoire possible via le nom).
 */
export async function validateUpload(
  upload: FormDataEntryValue | null,
  allowed: string[],
  maxBytes: number
): Promise<ValidatedUpload> {
  if (!upload || typeof upload === "string" || typeof upload.arrayBuffer !== "function") {
    throw new ApiError("Aucun fichier reçu");
  }
  const file = upload as File;
  if (file.size === 0) throw new ApiError("Fichier vide");
  if (file.size > maxBytes) {
    throw new ApiError(
      `Fichier trop volumineux (maximum ${Math.round(maxBytes / (1024 * 1024))} Mo)`
    );
  }
  if (!allowed.includes(file.type)) {
    throw new ApiError("Format de fichier non pris en charge");
  }
  const buffer = await file.arrayBuffer();
  const head = new Uint8Array(buffer.slice(0, 16));
  const check = SIGNATURES[file.type];
  if (!check || !check(head)) {
    throw new ApiError("Le contenu du fichier ne correspond pas à son format");
  }
  const originalName = (file.name || "fichier")
    .replace(/[\\/]/g, "_")
    .replace(/[^\p{L}\p{N}._ -]/gu, "_")
    .slice(0, 120);
  return {
    buffer,
    mimeType: file.type,
    extension: EXTENSIONS[file.type],
    originalName,
    size: file.size,
  };
}

/** Nom de stockage aléatoire et sûr (aucune donnée utilisateur dans le chemin). */
export function randomStorageName(extension: string): string {
  return `${Date.now()}-${crypto.randomUUID()}.${extension}`;
}
