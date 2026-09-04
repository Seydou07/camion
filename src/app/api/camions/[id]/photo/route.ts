import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { supabase } from "@/lib/supabase";
import { logHistory } from "@/lib/history";
import { canWrite } from "@/lib/rbac";

// POST /api/camions/[id]/photo - téléverse la photo du véhicule
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const canEdit = await canWrite();
    if (!canEdit) {
      return NextResponse.json({ error: "Non autorisé : opération réservée aux administrateurs et gestionnaires" }, { status: 403 });
    }

    const { id: idParam } = await params;
    const id = parseInt(idParam);
    if (isNaN(id)) {
      return NextResponse.json({ error: "ID invalide" }, { status: 400 });
    }

    const camion = await prisma.camion.findUnique({ where: { id } });
    if (!camion) {
      return NextResponse.json({ error: "Camion introuvable" }, { status: 404 });
    }

    const formData = await request.formData();
    const upload = formData.get("file");
    if (!upload || typeof (upload as File).arrayBuffer !== "function") {
      return NextResponse.json({ error: "Aucun fichier reçu" }, { status: 400 });
    }

    const file = upload as File;
    const supportedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!supportedTypes.includes(file.type)) {
      return NextResponse.json(
        { error: "Format d'image non pris en charge (JPG, PNG, WEBP)" },
        { status: 400 }
      );
    }

    const MAX_SIZE = 8 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      return NextResponse.json(
        { error: "Image trop volumineuse (maximum 8 Mo)" },
        { status: 400 }
      );
    }

    // Supprime l'ancienne photo du storage si présente
    if (camion.photo) {
      const prefix = `photos/camion-${id}/`;
      const oldPath = camion.photo.split(`/storage/v1/object/public/documents/`)[1];
      if (oldPath && oldPath.startsWith(prefix)) {
        await supabase.storage.from("documents").remove([oldPath]);
      }
    }

    const ext = file.name.includes(".") ? file.name.split(".").pop()!.replace(/[^a-zA-Z0-9]/g, "") : "jpg";
    const path = `photos/camion-${id}/${Date.now()}.${ext}`;
    const buffer = await file.arrayBuffer();

    const { error: uploadError } = await supabase.storage
      .from("documents")
      .upload(path, buffer, {
        contentType: file.type,
        cacheControl: "3600",
        upsert: false,
      });

    if (uploadError) {
      console.error("Erreur Supabase Storage:", uploadError);
      return NextResponse.json(
        { error: "Échec du téléversement. Vérifiez le bucket 'documents' dans Supabase Storage." },
        { status: 500 }
      );
    }

    const {
      data: { publicUrl },
    } = supabase.storage.from("documents").getPublicUrl(path);

    const camionMisAJour = await prisma.camion.update({
      where: { id },
      data: { photo: publicUrl },
    });

    await logHistory("update", "camion", id, `Photo du camion ${camion.immatriculation} mise à jour`);

    return NextResponse.json({ photo: camionMisAJour.photo });
  } catch (error) {
    console.error("Erreur POST /api/camions/[id]/photo:", error);
    return NextResponse.json(
      { error: "Erreur lors du téléversement de la photo" },
      { status: 500 }
    );
  }
}
