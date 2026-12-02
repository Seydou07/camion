import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { supabase } from "@/lib/supabase";
import { logHistory } from "@/lib/history";
import { canonicalStorageUrl, parseStorageRef, signerChemin, supprimerFichier } from "@/lib/storage";
import {
  handleApiError,
  parseId,
  randomStorageName,
  requireWrite,
  validateUpload,
} from "@/lib/api";

const TYPES_IMAGE = ["image/jpeg", "image/png", "image/webp"];
const MAX_SIZE = 8 * 1024 * 1024;

// POST /api/camions/[id]/photo - téléverse la photo du véhicule
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const { id: idParam } = await params;
    const id = parseId(idParam);

    const camion = await prisma.camion.findUnique({ where: { id } });
    if (!camion) {
      return NextResponse.json({ error: "Camion introuvable" }, { status: 404 });
    }

    const formData = await request.formData();
    const file = await validateUpload(formData.get("file"), TYPES_IMAGE, MAX_SIZE);

    const prefix = `photos/camion-${id}/`;
    const path = `${prefix}${randomStorageName(file.extension)}`;

    const { error: uploadError } = await supabase.storage
      .from("documents")
      .upload(path, file.buffer, {
        contentType: file.mimeType,
        cacheControl: "3600",
        upsert: false,
      });

    if (uploadError) {
      console.error("Erreur Supabase Storage:", uploadError);
      return NextResponse.json(
        { error: "Échec du téléversement de la photo" },
        { status: 502 }
      );
    }

    const ref = { bucket: "documents" as const, path };
    await prisma.camion.update({
      where: { id },
      data: { photo: canonicalStorageUrl(ref) },
    });

    // Supprime l'ancienne photo APRÈS l'enregistrement de la nouvelle
    // (évite de perdre la photo si l'upload échoue), uniquement dans le préfixe du camion.
    const ancienne = parseStorageRef(camion.photo);
    if (ancienne && ancienne.bucket === "documents" && ancienne.path.startsWith(prefix)) {
      await supprimerFichier(ancienne);
    }

    await logHistory("update", "camion", id, `Photo du camion ${camion.immatriculation} mise à jour`, auth.userId);

    // Bucket privé : URL signée de courte durée.
    return NextResponse.json({ photo: (await signerChemin(ref)) ?? canonicalStorageUrl(ref) });
  } catch (error) {
    return handleApiError(error, "POST /api/camions/[id]/photo", "Erreur lors du téléversement de la photo");
  }
}
