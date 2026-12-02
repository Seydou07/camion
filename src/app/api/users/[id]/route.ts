import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import { ApiError, handleApiError, invaliderCacheUtilisateur, parseId, readJsonObject, requireAdmin } from "@/lib/api";
import {
  BCRYPT_ROUNDS,
  PUBLIC_USER_FIELDS,
  lireEmail,
  lireMotDePasse,
  lireNom,
  lireRole,
} from "@/lib/user-input";

export const dynamic = "force-dynamic";

// GET /api/users/[id] (administrateur uniquement)
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdmin();
    if (auth instanceof NextResponse) return auth;

    const { id } = await params;
    const user = await prisma.user.findUnique({
      where: { id: parseId(id) },
      select: PUBLIC_USER_FIELDS,
    });
    if (!user) {
      return NextResponse.json({ error: "Utilisateur non trouvé" }, { status: 404 });
    }
    return NextResponse.json(user);
  } catch (error) {
    return handleApiError(error, "GET /api/users/[id]", "Erreur lors de la récupération de l'utilisateur");
  }
}

// PUT /api/users/[id] (administrateur ; protège le dernier admin et son propre rôle)
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdmin();
    if (auth instanceof NextResponse) return auth;

    const { id } = await params;
    const userId = parseId(id);
    const body = await readJsonObject(request);

    const updateData: Prisma.UserUpdateInput = {};
    if (body.name !== undefined) updateData.name = lireNom(body.name);
    if (body.email !== undefined) updateData.email = lireEmail(body.email);
    const passwordChange = body.password !== undefined && body.password !== null && body.password !== "";
    if (passwordChange) {
      updateData.password = await bcrypt.hash(lireMotDePasse(body.password), BCRYPT_ROUNDS);
      // Réinitialisé par un administrateur pour quelqu'un d'autre : mot de passe provisoire.
      updateData.doitChangerMotDePasse = userId !== auth.userId;
      // Débloque le compte ; pour quelqu'un d'autre, ses sessions ouvertes deviennent invalides.
      updateData.tentativesEchouees = 0;
      updateData.bloqueJusqua = null;
      if (userId !== auth.userId) updateData.motDePasseModifieLe = new Date();
    }
    const newRole = body.role !== undefined ? lireRole(body.role, "utilisateur") : undefined;

    const user = await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({ where: { id: userId }, select: { role: true } });
      if (!existing) throw new ApiError("Utilisateur non trouvé", 404);

      if (newRole !== undefined && newRole !== existing.role) {
        if (userId === auth.userId) {
          throw new ApiError("Vous ne pouvez pas modifier votre propre rôle.");
        }
        if (existing.role === "admin") {
          const adminCount = await tx.user.count({ where: { role: "admin" } });
          if (adminCount <= 1) {
            throw new ApiError("Impossible de retirer le rôle administrateur du dernier admin.");
          }
        }
        updateData.role = newRole;
      }

      if (typeof updateData.email === "string") {
        const doublon = await tx.user.findFirst({
          where: { email: { equals: updateData.email, mode: "insensitive" }, id: { not: userId } },
          select: { id: true },
        });
        if (doublon) throw new ApiError("Cet email est déjà utilisé", 409);
      }

      return tx.user.update({
        where: { id: userId },
        data: updateData,
        select: PUBLIC_USER_FIELDS,
      });
    });

    invaliderCacheUtilisateur(user.id);
    await logHistory("update", "user", user.id, `Modification de l'utilisateur ${user.name}`, auth.userId);
    if (passwordChange) {
      await logHistory("update", "user", user.id, `Changement du mot de passe de ${user.name}`, auth.userId);
    }

    return NextResponse.json(user);
  } catch (error) {
    return handleApiError(error, "PUT /api/users/[id]", "Erreur lors de la modification de l'utilisateur");
  }
}

// DELETE /api/users/[id] (administrateur ; ni soi-même, ni le dernier admin)
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdmin();
    if (auth instanceof NextResponse) return auth;

    const { id } = await params;
    const userId = parseId(id);

    if (userId === auth.userId) {
      return NextResponse.json(
        { error: "Vous ne pouvez pas supprimer votre propre compte." },
        { status: 400 }
      );
    }

    const userToDelete = await prisma.$transaction(async (tx) => {
      const u = await tx.user.findUnique({ where: { id: userId }, select: { name: true, role: true } });
      if (!u) throw new ApiError("Utilisateur non trouvé", 404);
      if (u.role === "admin") {
        const adminCount = await tx.user.count({ where: { role: "admin" } });
        if (adminCount <= 1) throw new ApiError("Impossible de supprimer le dernier administrateur.");
      }
      await tx.user.delete({ where: { id: userId } });
      return u;
    });

    invaliderCacheUtilisateur(userId);
    await logHistory("delete", "user", userId, `Suppression de l'utilisateur ${userToDelete.name}`, auth.userId);

    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/users/[id]", "Erreur lors de la suppression de l'utilisateur");
  }
}
