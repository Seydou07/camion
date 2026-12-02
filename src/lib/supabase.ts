import { createClient } from "@supabase/supabase-js";

/**
 * Client Supabase utilisé UNIQUEMENT côté serveur (routes API) pour le stockage
 * de fichiers. On privilégie la clé service (SUPABASE_SERVICE_ROLE_KEY, jamais
 * exposée au navigateur) afin de pouvoir interdire toute écriture anonyme sur
 * les buckets via les policies Supabase. À défaut, repli sur la clé anonyme
 * (comportement historique, moins sûr).
 */
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabaseKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

if (!supabaseUrl || !supabaseKey) {
  console.warn(
    "Supabase non configuré (NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY) : les téléversements échoueront."
  );
}

export const supabase = createClient(
  supabaseUrl || "http://localhost:54321",
  supabaseKey || "missing-key",
  { auth: { persistSession: false, autoRefreshToken: false } }
);
