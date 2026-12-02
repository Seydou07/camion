/**
 * Accès aux fichiers stockés dans Supabase Storage via URL SIGNÉES.
 *
 * Les buckets "documents" (CNIB, permis, contrats, photos) et "receipts" (reçus
 * carburant) doivent être PRIVÉS. En base, on conserve une référence stable au
 * format historique `<SUPABASE_URL>/storage/v1/object/public/<bucket>/<chemin>`
 * (compatible avec les lignes existantes) ; elle n'est jamais servie telle quelle :
 * chaque réponse API la remplace par une URL signée de courte durée.
 */
import { supabase } from "./supabase";

export const BUCKETS_PRIVES = ["documents", "receipts"] as const;
export type BucketPrive = (typeof BUCKETS_PRIVES)[number];

/** Durée de validité des URL signées (secondes). */
export const SIGNED_URL_TTL = 60 * 60;

/** Champs JSON contenant une référence de fichier à signer. */
const CHAMPS_FICHIER = new Set(["cheminImage", "cheminFichier", "photo"]);

export interface StorageRef {
  bucket: BucketPrive;
  path: string;
}

function supabaseHost(): string | null {
  try {
    return process.env.NEXT_PUBLIC_SUPABASE_URL
      ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).host
      : null;
  } catch {
    return null;
  }
}

/**
 * Extrait { bucket, path } d'une URL Supabase Storage (publique, signée ou
 * authentifiée) du projet. Retourne null pour toute autre valeur.
 */
export function parseStorageRef(value: unknown): StorageRef | null {
  if (typeof value !== "string" || !value.startsWith("https://")) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const host = supabaseHost();
  if (!host || url.host !== host) return null;
  const m = url.pathname.match(/^\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/(.+)$/);
  if (!m) return null;
  const bucket = m[1] as BucketPrive;
  if (!(BUCKETS_PRIVES as readonly string[]).includes(bucket)) return null;
  const path = decodeURIComponent(m[2]);
  if (path.includes("..") || path.startsWith("/")) return null;
  return { bucket, path };
}

/** Référence stable stockée en base (sans jeton). */
export function canonicalStorageUrl(ref: StorageRef): string {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
  const encoded = ref.path.split("/").map(encodeURIComponent).join("/");
  return `${base}/storage/v1/object/public/${ref.bucket}/${encoded}`;
}

/** URL signée pour un seul fichier (null si échec). */
export async function signerChemin(ref: StorageRef, ttl = SIGNED_URL_TTL): Promise<string | null> {
  const { data, error } = await supabase.storage.from(ref.bucket).createSignedUrl(ref.path, ttl);
  if (error || !data) return null;
  return data.signedUrl;
}

/** Supprime un fichier du stockage (erreurs journalisées, jamais levées). */
export async function supprimerFichier(ref: StorageRef): Promise<void> {
  try {
    const { error } = await supabase.storage.from(ref.bucket).remove([ref.path]);
    if (error) console.error("Suppression stockage échouée:", error);
  } catch (error) {
    console.error("Suppression stockage échouée:", error);
  }
}

function collecter(node: unknown, refs: Map<string, StorageRef>) {
  if (Array.isArray(node)) {
    for (const item of node) collecter(item, refs);
    return;
  }
  if (!node || typeof node !== "object" || node instanceof Date) return;
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    if (CHAMPS_FICHIER.has(k) && typeof v === "string") {
      const ref = parseStorageRef(v);
      if (ref) refs.set(v, ref);
    } else if (v && typeof v === "object") {
      collecter(v, refs);
    }
  }
}

function remplacer(node: unknown, signes: Map<string, string>): unknown {
  if (Array.isArray(node)) return node.map((n) => remplacer(n, signes));
  if (!node || typeof node !== "object" || node instanceof Date) return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    if (CHAMPS_FICHIER.has(k) && typeof v === "string" && signes.has(v)) {
      out[k] = signes.get(v);
    } else if (v && typeof v === "object" && !(v instanceof Date)) {
      out[k] = remplacer(v, signes);
    } else {
      out[k] = v;
    }
  }
  return out;
}

/**
 * Parcourt une réponse (objets/tableaux Prisma) et remplace chaque champ
 * cheminImage / cheminFichier / photo pointant vers le stockage par une URL
 * signée. Un appel groupé par bucket. Le nom des champs ne change pas
 * (compatibilité front). En cas d'échec de signature, la valeur d'origine est conservée.
 */
export async function signerUrlsStockage<T>(data: T, ttl = SIGNED_URL_TTL): Promise<T> {
  const refs = new Map<string, StorageRef>();
  collecter(data, refs);
  if (refs.size === 0) return data;

  const signes = new Map<string, string>();
  for (const bucket of BUCKETS_PRIVES) {
    const entries = [...refs.entries()].filter(([, r]) => r.bucket === bucket);
    if (entries.length === 0) continue;
    try {
      const { data: res, error } = await supabase.storage
        .from(bucket)
        .createSignedUrls(entries.map(([, r]) => r.path), ttl);
      if (error || !res) {
        console.error("Signature d'URL échouée:", error);
        continue;
      }
      res.forEach((item, i) => {
        if (item.signedUrl && !item.error) signes.set(entries[i][0], item.signedUrl);
      });
    } catch (error) {
      console.error("Signature d'URL échouée:", error);
    }
  }
  return remplacer(data, signes) as T;
}
