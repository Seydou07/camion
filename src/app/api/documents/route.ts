import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { signerUrlsStockage } from "@/lib/storage";
import { supabase } from "@/lib/supabase";
import { logHistory } from "@/lib/history";
import {
  ApiError,
  CATEGORIES_DOCUMENT,
  ENTITES_DOCUMENT,
  handleApiError,
  optDate,
  optEnum,
  optId,
  optString,
  queryFilter,
  randomStorageName,
  requireRoles,
  requireWrite,
  validateUpload,
} from "@/lib/api";
import { ROLES } from "@/lib/rbac";
import { canonicalStorageUrl } from "@/lib/storage";
import { entiteTypePourCategorie, typesPourCategorie } from "@/lib/documents";

export const dynamic = "force-dynamic";

const TYPES_FICHIER = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const MAX_SIZE = 8 * 1024 * 1024;

// GET /api/documents?categorie=&entiteType=&entiteId=&type=&statut=&search=
// Réservé admin/gestionnaire : contient des pièces personnelles (CNIB, permis, contrats).
export async function GET(request: NextRequest) {
  try {
    const auth = await requireRoles(ROLES.WRITE);
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const categorie = queryFilter(searchParams.get("categorie"));
    const entiteType = queryFilter(searchParams.get("entiteType"));
    const entiteId = optId(searchParams.get("entiteId"), "entiteId");
    const type = queryFilter(searchParams.get("type"));
    const statut = queryFilter(searchParams.get("statut") || "actif");
    const search = queryFilter(searchParams.get("search"));

    const where: Prisma.DocumentWhereInput = {};
    if (categorie) where.categorie = categorie;
    if (entiteType) where.entiteType = entiteType;
    if (entiteId) where.entiteId = entiteId;
    if (type) where.type = type;
    if (statut) where.statut = statut;
    if (search) {
      where.OR = [
        { nom: { contains: search, mode: "insensitive" } },
        { reference: { contains: search, mode: "insensitive" } },
      ];
    }

    const documents = await prisma.document.findMany({
      where,
      orderBy: [{ statut: "asc" }, { createdAt: "desc" }],
    });

    return NextResponse.json(await signerUrlsStockage(documents));
  } catch (error) {
    return handleApiError(error, "GET /api/documents", "Erreur lors de la récupération des documents");
  }
}

// POST /api/documents - Upload multipart (fichier + métadonnées)
export async function POST(request: NextRequest) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const formData = await request.formData();
    const file = await validateUpload(formData.get("file"), TYPES_FICHIER, MAX_SIZE);

    const field = (k: string) => {
      const v = formData.get(k);
      return typeof v === "string" ? v : null;
    };

    const nom = optString(field("nom"), 200);
    const type = optString(field("type"), 50);
    const categorieRaw = field("categorie");
    const entiteTypeRaw = field("entiteType");

    if (!nom || !type || !categorieRaw || !entiteTypeRaw) {
      return NextResponse.json(
        { error: "Nom, type et catégorie sont requis" },
        { status: 400 }
      );
    }
    if (!/^[a-z0-9_]+$/.test(type)) {
      return NextResponse.json({ error: "Type de document invalide" }, { status: 400 });
    }

    // La catégorie sert de préfixe de chemin dans le stockage : énumération stricte
    // (empêche toute traversée de répertoire du type "../").
    const categorie = optEnum(categorieRaw, CATEGORIES_DOCUMENT, "Catégorie", "entreprise");
    const entiteType = optEnum(entiteTypeRaw, ENTITES_DOCUMENT, "Type d'entité", "GLOBAL");
    const entiteIdRaw = field("entiteId");
    const entiteId = entiteIdRaw && entiteIdRaw !== "null" ? optId(entiteIdRaw, "entiteId") : null;
    // Cohérence catégorie / type d'entité / type de document (config partagée lib/documents)
    if (entiteType !== entiteTypePourCategorie(categorie)) {
      throw new ApiError("Type d'entité incohérent avec la catégorie");
    }
    if (!typesPourCategorie(categorie).some((t) => t.value === type)) {
      throw new ApiError("Type de document non valide pour cette catégorie");
    }
    if (categorie !== "entreprise") {
      if (!entiteId) throw new ApiError("entiteId est obligatoire pour cette catégorie");
      const existe =
        entiteType === "CAMION"
          ? await prisma.camion.count({ where: { id: entiteId } })
          : entiteType === "CHAUFFEUR"
            ? await prisma.chauffeur.count({ where: { id: entiteId } })
            : await prisma.voyage.count({ where: { id: entiteId } });
      if (!existe) throw new ApiError("Entité liée introuvable", 404);
    } else if (entiteId) {
      throw new ApiError("Un document d'entreprise ne doit pas être lié à une entité");
    }
    const reference = optString(field("reference"), 100);
    const dateExpiration = optDate(field("dateExpiration"), "Date d'expiration");
    const notes = optString(field("notes"), 5000);

    const path = `${categorie}/${randomStorageName(file.extension)}`;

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
        { error: "Échec du téléversement du fichier" },
        { status: 502 }
      );
    }

    // Référence stable en base ; servie uniquement via URL signée (bucket privé).
    const cheminFichier = canonicalStorageUrl({ bucket: "documents", path });

    const document = await prisma.$transaction(async (tx) => {
      // Remplacement : archive l'ancien document actif du même type pour la même entité
      // Jamais avec entiteId null : sinon TOUS les documents de ce type seraient archivés.
      if (type !== "autre" && entiteType !== "GLOBAL" && entiteId !== null) {
        await tx.document.updateMany({
          where: { type, categorie, entiteType, entiteId, statut: "actif" },
          data: { statut: "archive" },
        });
      }

      return tx.document.create({
        data: {
          nom,
          type,
          categorie,
          entiteType,
          entiteId,
          reference,
          dateExpiration,
          notes,
          cheminFichier,
          nomFichier: file.originalName,
          mimeType: file.mimeType,
          tailleOctets: file.size,
        },
      });
    });

    await logHistory("create", "document", document.id, `Document « ${nom} » ajouté (${categorie})`, auth.userId);

    return NextResponse.json(await signerUrlsStockage(document), { status: 201 });
  } catch (error) {
    return handleApiError(error, "POST /api/documents", "Erreur lors de l'ajout du document");
  }
}
