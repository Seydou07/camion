import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { logHistory } from "@/lib/history";
import { isAdmin, hasRole, ROLES } from "@/lib/rbac";

const VALID_ROLES = new Set(ROLES.ALL);
const PUBLIC_USER_FIELDS = { id: true, name: true, email: true, role: true, createdAt: true } as const;

// GET user by id
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const allowed = await hasRole(["admin", "gestionnaire"]);
    if (!allowed.ok) {
      return NextResponse.json({ error: "Non autorisé" }, { status: 403 });
    }

    const user = await prisma.user.findUnique({
      where: { id: parseInt(id) },
      select: PUBLIC_USER_FIELDS,
    });
    if (!user) {
      return NextResponse.json({ error: "Utilisateur non trouvé" }, { status: 404 });
    }
    return NextResponse.json(user);
  } catch (error) {
    console.error("Erreur GET /api/users/[id]:", error);
    return NextResponse.json(
      { error: "Erreur lors de la récupération de l'utilisateur" },
      { status: 500 }
    );
  }
}

// PUT update user (réservé admin ; empêche de démoter/supprimer le dernier admin)
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    if (!(await isAdmin())) {
      return NextResponse.json(
        { error: "Non autorisé : seuls les administrateurs peuvent gérer les comptes" },
        { status: 403 }
      );
    }

    const userId = parseInt(id);
    const body = await request.json();

    const existing = await prisma.user.findUnique({ where: { id: userId } });
    if (!existing) {
      return NextResponse.json({ error: "Utilisateur non trouvé" }, { status: 404 });
    }

    const { name, email, password, role } = body;
    const updateData: any = {};
    if (name !== undefined) updateData.name = name;
    if (email !== undefined) updateData.email = email;

    // Gestion du rôle : validé + protections
    if (role !== undefined) {
      const newRole = VALID_ROLES.has(role) ? role : "gestionnaire";
      const isAdminUser = existing.role === "admin" || existing.role === "superadmin";

      if (isAdminUser && newRole !== "admin") {
        const adminCount = await prisma.user.count({ where: { role: { in: ["admin", "superadmin"] } } });
        if (adminCount <= 1) {
          return NextResponse.json(
            { error: "Impossible de retirer le rôle administrateur du dernier admin." },
            { status: 400 }
          );
        }
      }

      updateData.role = newRole;
    }

    if (password) {
      updateData.password = await bcrypt.hash(password, 10);
    }

    const user = await prisma.user.update({
      where: { id: userId },
      data: updateData,
      select: PUBLIC_USER_FIELDS,
    });

    await logHistory("update", "user", user.id, `Modification de l'utilisateur ${user.name}`);
    if (body.password) {
      await logHistory("update", "user", user.id, `Changement du mot de passe de ${user.name}`);
    }

    return NextResponse.json(user);
  } catch (error) {
    console.error("Erreur PUT /api/users/[id]:", error);
    return NextResponse.json(
      { error: "Erreur lors de la modification de l'utilisateur" },
      { status: 500 }
    );
  }
}

// DELETE user (réservé admin ; protège le dernier admin)
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    if (!(await isAdmin())) {
      return NextResponse.json(
        { error: "Seul un administrateur peut supprimer des utilisateurs" },
        { status: 403 }
      );
    }

    const userId = parseInt(id);
    const userToDelete = await prisma.user.findUnique({ where: { id: userId } });
    if (!userToDelete) {
      return NextResponse.json({ error: "Utilisateur non trouvé" }, { status: 404 });
    }

    if (userToDelete.role === "admin" || userToDelete.role === "superadmin") {
      const adminCount = await prisma.user.count({ where: { role: { in: ["admin", "superadmin"] } } });
      if (adminCount <= 1) {
        return NextResponse.json(
          { error: "Impossible de supprimer le dernier administrateur." },
          { status: 400 }
        );
      }
    }

    await prisma.user.delete({ where: { id: userId } });

    await logHistory("delete", "user", userId, `Suppression de l'utilisateur ${userToDelete.name}`);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Erreur DELETE /api/users/[id]:", error);
    return NextResponse.json(
      { error: "Erreur lors de la suppression de l'utilisateur" },
      { status: 500 }
    );
  }
}
