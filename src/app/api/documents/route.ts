import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { supabase } from "@/lib/supabase";
import { logHistory } from "@/lib/history";
import { canWrite, hasRole } from "@/lib/rbac";

// GET /api/documents?categorie=&entiteType=&entiteId=&type=&statut=&search=
export async function GET(request: NextRequest) {
  try {
    const permitted = await hasRole(["admin", "gestionnaire"]);
    if (!permitted.ok) {
      return NextResponse.json({ error: "Non autorisé" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const categorie = searchParams.get("categorie");
    const entiteType = searchParams.get("entiteType");
    const entiteId = searchParams.get("entiteId");
    const type = searchParams.get("type");
    const statut = searchParams.get("statut") || "actif";
    const search = searchParams.get("search");

    const where: Record<string, unknown> = {};
    if (categorie && categorie !== "tous") where.categorie = categorie;
    if (entiteType && entiteType !== "tous") where.entiteType = entiteType;
    if (entiteId && entiteId !== "tous") where.entiteId = parseInt(entiteId);
    if (type && type !== "tous") where.type = type;
    if (statut && statut !== "tous") where.statut = statut;
    if (search) {
      where.OR = [
        { nom: { contains: search } },
        { reference: { contains: search } },
      ];
    }

    const documents = await prisma.document.findMany({
      where,
      orderBy: [{ statut: "asc" }, { createdAt: "desc" }],
    });

    return NextResponse.json(documents);
  } catch (error) {
    console.error("Erreur GET /api/documents:", error);
    return NextResponse.json(
      { error: "Erreur lors de la récupération des documents" },
      { status: 500 }
    );
  }
}

// POST /api/documents - Upload multipart (fichier + métadonnées)
export async function POST(request: NextRequest) {
  try {
    const canEdit = await canWrite();
    if (!canEdit) {
      return NextResponse.json({ error: "Non autorisé : opération réservée aux administrateurs et gestionnaires" }, { status: 403 });
    }

    const formData = await request.formData();
    const upload = formData.get("file");

    if (!upload || typeof (upload as File).arrayBuffer !== "function") {
      return NextResponse.json({ error: "Aucun fichier reçu" }, { status: 400 });
    }

    const file = upload as File;
    const supportedTypes = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
    if (!supportedTypes.includes(file.type)) {
      return NextResponse.json(
        { error: "Format non pris en charge (JPG, PNG, WEBP ou PDF)" },
        { status: 400 }
      );
    }

    const MAX_SIZE = 8 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      return NextResponse.json(
        { error: "Fichier trop volumineux (maximum 8 Mo)" },
        { status: 400 }
      );
    }

    const nom = (formData.get("nom") as string)?.trim();
    const type = formData.get("type") as string;
    const categorie = formData.get("categorie") as string;
    const entiteTypeRaw = formData.get("entiteType") as string | null;
    const entiteIdRaw = formData.get("entiteId") as string | null;
    const reference = (formData.get("reference") as string)?.trim() || null;
    const dateExpirationRaw = formData.get("dateExpiration") as string | null;
    const notes = (formData.get("notes") as string)?.trim() || null;

    if (!nom || !type || !categorie || !entiteTypeRaw) {
      return NextResponse.json(
        { error: "Nom, type et catégorie sont requis" },
        { status: 400 }
      );
    }

    const entiteId =
      entiteIdRaw && entiteIdRaw !== "null" ? parseInt(entiteIdRaw) : null;

    // Téléversement vers Supabase Storage
    const safeName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    const path = `${categorie}/${safeName}`;
    const buffer = await file.arrayBuffer();

    const { data: uploadData, error: uploadError } = await supabase.storage
      .from("documents")
      .upload(path, buffer, {
        contentType: file.type,
        cacheControl: "3600",
        upsert: false,
      });

    if (uploadError || !uploadData) {
      console.error("Erreur Supabase Storage:", uploadError);
      return NextResponse.json(
        {
          error:
            "Échec du téléversement du fichier. Vérifiez le bucket 'documents' dans Supabase Storage.",
        },
        { status: 500 }
      );
    }

    const {
      data: { publicUrl },
    } = supabase.storage.from("documents").getPublicUrl(path);

    // Remplacement : archive l'ancien document actif du même type pour la même entité
    if (type !== "autre" && entiteTypeRaw !== "GLOBAL") {
      await prisma.document.updateMany({
        where: {
          type,
          categorie,
          entiteType: entiteTypeRaw,
          entiteId,
          statut: "actif",
        },
        data: { statut: "archive" },
      });
    }

    const dateExpiration = dateExpirationRaw ? new Date(dateExpirationRaw) : null;

    const document = await prisma.document.create({
      data: {
        nom,
        type,
        categorie,
        entiteType: entiteTypeRaw,
        entiteId,
        reference,
        dateExpiration,
        notes,
        cheminFichier: publicUrl,
        nomFichier: file.name,
        mimeType: file.type,
        tailleOctets: file.size,
      },
    });

    await logHistory(
      "create",
      "document",
      document.id,
      `Document « ${nom} » ajouté (${categorie})`
    );

    return NextResponse.json(document, { status: 201 });
  } catch (error) {
    console.error("Erreur POST /api/documents:", error);
    return NextResponse.json(
      { error: "Erreur lors de l'ajout du document" },
      { status: 500 }
    );
  }
}
