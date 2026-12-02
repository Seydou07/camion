import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import { handleApiError, queryFilter, readJsonObject, requireAdmin } from "@/lib/api";
import {
  BCRYPT_ROUNDS,
  PUBLIC_USER_FIELDS,
  lireEmail,
  lireMotDePasse,
  lireNom,
  lireRole,
} from "@/lib/user-input";

export const dynamic = "force-dynamic";

// GET /api/users - liste des comptes (administrateur uniquement)
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdmin();
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const search = queryFilter(searchParams.get("search"));

    const where: Prisma.UserWhereInput = {};
    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { email: { contains: search, mode: "insensitive" } },
      ];
    }

    const users = await prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      select: PUBLIC_USER_FIELDS,
    });

    return NextResponse.json(users);
  } catch (error) {
    return handleApiError(error, "GET /api/users", "Erreur lors de la récupération des utilisateurs");
  }
}

// POST /api/users - création d'un compte (administrateur uniquement)
export async function POST(request: NextRequest) {
  try {
    const auth = await requireAdmin();
    if (auth instanceof NextResponse) return auth;

    const body = await readJsonObject(request);

    if (!body.name || !body.email || !body.password) {
      return NextResponse.json(
        { error: "Nom, email et mot de passe sont obligatoires" },
        { status: 400 }
      );
    }

    const name = lireNom(body.name);
    const email = lireEmail(body.email);
    const password = lireMotDePasse(body.password);
    // Rôle par défaut le moins privilégié (lecture seule) ; valeur inconnue → 400.
    const role = lireRole(body.role, "utilisateur");

    const existingUser = await prisma.user.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
      select: { id: true },
    });
    if (existingUser) {
      return NextResponse.json({ error: "Cet email est déjà utilisé" }, { status: 409 });
    }

    const hashedPassword = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const user = await prisma.user.create({
      // Mot de passe provisoire : la personne choisit le sien à sa première connexion.
      data: { name, email, password: hashedPassword, role, doitChangerMotDePasse: true },
      select: PUBLIC_USER_FIELDS,
    });

    await logHistory("create", "user", user.id, `Création de l'utilisateur ${name} (${role})`, auth.userId);

    return NextResponse.json(user, { status: 201 });
  } catch (error) {
    return handleApiError(error, "POST /api/users", "Erreur lors de la création de l'utilisateur");
  }
}
