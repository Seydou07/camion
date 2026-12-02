import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { canonicalStorageUrl, signerChemin } from "@/lib/storage";
import { handleApiError, randomStorageName, requireWrite, validateUpload } from "@/lib/api";

const TYPES_RECU = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const MAX_SIZE = 8 * 1024 * 1024;

// POST /api/uploads/receipts - téléverse un reçu (image ou PDF) et renvoie son URL
export async function POST(request: NextRequest) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const formData = await request.formData();
    const file = await validateUpload(formData.get("file"), TYPES_RECU, MAX_SIZE);

    // Nom de stockage aléatoire : aucune donnée fournie par le client dans le chemin.
    const storageName = randomStorageName(file.extension);

    const { error } = await supabase.storage.from("receipts").upload(storageName, file.buffer, {
      contentType: file.mimeType,
      cacheControl: "3600",
      upsert: false,
    });

    if (error) {
      console.error("Erreur Supabase Storage:", error);
      return NextResponse.json({ error: "Échec du téléversement du reçu" }, { status: 502 });
    }

    // Bucket privé : on renvoie une URL signée (aperçu immédiat). Renvoyée telle quelle
    // lors de l'enregistrement du mouvement, elle est normalisée côté serveur (safeFileUrl).
    const ref = { bucket: "receipts" as const, path: storageName };
    const url = (await signerChemin(ref)) ?? canonicalStorageUrl(ref);

    return NextResponse.json({
      url,
      fileName: file.originalName,
      mimeType: file.mimeType,
      size: file.size,
    });
  } catch (error) {
    return handleApiError(error, "POST /api/uploads/receipts", "Erreur lors du téléversement du reçu");
  }
}
