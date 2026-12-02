/**
 * GET /api/compte — compte de la personne connectée.
 * PUT /api/compte — changer son mot de passe (et, au besoin, son nom / e-mail).
 *   Corps : { motDePasseActuel, nouveauMotDePasse, email?, name? }
 *   Accessible même avec un mot de passe provisoire (c'est la seule route qui l'est).
 */
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import bcrypt from "bcryptjs";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import { ApiError, handleApiError, invaliderCacheUtilisateur, readJsonObject } from "@/lib/api";
import { BCRYPT_ROUNDS, PUBLIC_USER_FIELDS, lireEmail, lireNom, lireNouveauMotDePasse } from "@/lib/user-input";

export const dynamic = "force-dynamic";

async function utilisateurConnecte(): Promise<number | null> {
  const session = await getServerSession(authOptions);
  const id = Number((session?.user as { id?: string } | undefined)?.id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function GET() {
  try {
    const id = await utilisateurConnecte();
    if (!id) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });
    const compte = await prisma.user.findUnique({
      where: { id },
      select: { ...PUBLIC_USER_FIELDS, motDePasseModifieLe: true },
    });
    if (!compte) return NextResponse.json({ error: "Compte introuvable" }, { status: 404 });
    return NextResponse.json(compte);
  } catch (error) {
    return handleApiError(error, "GET /api/compte", "Erreur lors du chargement du compte");
  }
}

export async function PUT(request: NextRequest) {
  try {
    const id = await utilisateurConnecte();
    if (!id) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

    const body = await readJsonObject(request);
    const compte = await prisma.user.findUnique({ where: { id } });
    if (!compte) return NextResponse.json({ error: "Compte introuvable" }, { status: 404 });

    // Le mot de passe actuel est toujours exigé (protège une session restée ouverte).
    const actuel = typeof body.motDePasseActuel === "string" ? body.motDePasseActuel : "";
    if (!actuel || !(await bcrypt.compare(actuel, compte.password))) {
      throw new ApiError("Mot de passe actuel incorrect", 400);
    }

    const email = body.email !== undefined && body.email !== "" ? lireEmail(body.email) : compte.email;
    const name = body.name !== undefined && body.name !== "" ? lireNom(body.name) : compte.name;
    const nouveau = lireNouveauMotDePasse(body.nouveauMotDePasse, email);
    if (await bcrypt.compare(nouveau, compte.password)) {
      throw new ApiError("Le nouveau mot de passe doit être différent de l'actuel");
    }

    if (email !== compte.email) {
      const pris = await prisma.user.findFirst({
        where: { email: { equals: email, mode: "insensitive" }, NOT: { id } },
        select: { id: true },
      });
      if (pris) throw new ApiError("Cette adresse e-mail est déjà utilisée par un autre compte", 409);
    }

    const misAJour = await prisma.user.update({
      where: { id },
      data: {
        email,
        name,
        password: await bcrypt.hash(nouveau, BCRYPT_ROUNDS),
        doitChangerMotDePasse: false,
        motDePasseModifieLe: new Date(),
      },
      select: PUBLIC_USER_FIELDS,
    });

    invaliderCacheUtilisateur(id);
    const details = [
      compte.doitChangerMotDePasse ? "Mot de passe provisoire remplacé" : "Mot de passe modifié",
      email !== compte.email ? `e-mail : ${compte.email} → ${email}` : null,
      name !== compte.name ? `nom : ${compte.name} → ${name}` : null,
    ]
      .filter(Boolean)
      .join(" ; ");
    await logHistory("update", "user", id, `${details} (par ${name})`, id);

    return NextResponse.json(misAJour);
  } catch (error) {
    return handleApiError(error, "PUT /api/compte", "Erreur lors de la mise à jour du compte");
  }
}
