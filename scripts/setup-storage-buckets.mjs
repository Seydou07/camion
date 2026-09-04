// Crée (si nécessaire) les buckets Supabase Storage utilisés par l'application.
//
// Le code référence deux buckets publics :
//   - "documents" : documents administratifs (véhicules, chauffeurs, voyages, entreprise)
//                   + photos des camions
//   - "receipts"  : reçus carburant / péage attachés aux voyages
//
// Usage :
//   node --env-file=.env scripts/setup-storage-buckets.mjs
//
// La création d'un bucket nécessite en général la clé "service_role" (pas la
// clé "anon" publique). Si vous ne l'avez pas dans votre .env, récupérez-la
// dans Supabase : Project Settings → API → service_role secret, puis relancez :
//   SUPABASE_SERVICE_ROLE_KEY=... node --env-file=.env scripts/setup-storage-buckets.mjs
//
// Si la création échoue malgré tout (permissions RLS strictes sur
// storage.buckets), créez les buckets manuellement dans le Dashboard Supabase :
// Storage → New bucket → nom exact "documents" puis "receipts" → Public bucket : ON.

import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const key = serviceKey || anonKey;

if (!supabaseUrl || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL et une clé Supabase (anon ou service_role) sont requis dans l'environnement.");
  process.exit(1);
}

if (!serviceKey) {
  console.warn(
    "Aucune SUPABASE_SERVICE_ROLE_KEY fournie : tentative avec la clé anon. " +
    "Si la création échoue avec une erreur de permission, relancez avec la clé service_role."
  );
}

const supabase = createClient(supabaseUrl, key);

const BUCKETS = [
  {
    name: "documents",
    public: true,
    fileSizeLimit: "8MB",
    allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
  },
  {
    name: "receipts",
    public: true,
    fileSizeLimit: "8MB",
    allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
  },
];

async function main() {
  const { data: existing, error: listError } = await supabase.storage.listBuckets();
  if (listError) {
    console.error("Impossible de lister les buckets existants :", listError.message);
    process.exit(1);
  }
  const existingNames = new Set((existing || []).map((b) => b.name));

  for (const bucket of BUCKETS) {
    if (existingNames.has(bucket.name)) {
      console.log(`✓ Bucket "${bucket.name}" déjà présent — rien à faire.`);
      continue;
    }

    const { error } = await supabase.storage.createBucket(bucket.name, {
      public: bucket.public,
      fileSizeLimit: bucket.fileSizeLimit,
      allowedMimeTypes: bucket.allowedMimeTypes,
    });

    if (error) {
      console.error(`✗ Échec de création du bucket "${bucket.name}" : ${error.message}`);
      console.error(
        "  → Si l'erreur mentionne des permissions, utilisez la clé service_role " +
        "(SUPABASE_SERVICE_ROLE_KEY) ou créez le bucket manuellement dans le Dashboard Supabase."
      );
    } else {
      console.log(`✓ Bucket "${bucket.name}" créé avec succès (public).`);
    }
  }
}

main();
