/**
 * Installation : création du premier compte administrateur.
 *
 * GET  /api/installation — { installe: boolean } (public, ne révèle rien d'autre).
 * POST /api/installation — { name, email, password } ; n'aboutit QUE si la base
 *      ne contient encore aucun compte. Ensuite, la route est définitivement
 *      inopérante (409) : les comptes se créent depuis Utilisateurs.
 *
 * Aucun identifiant par défaut n'existe : la personne qui installe choisit les siens.
 */
import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import { ApiError, handleApiError, readJsonObject } from "@/lib/api";
import { BCRYPT_ROUNDS, lireEmail, lireNom, lireNouveauMotDePasse } from "@/lib/user-input";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const comptes = await prisma.user.count();
    return NextResponse.json({ installe: comptes > 0 });
  } catch (error) {
    return handleApiError(error, "GET /api/installation", "Base de données indisponible");
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await readJsonObject(request);
    const name = lireNom(body.name);
    const email = lireEmail(body.email);
    const password = lireNouveauMotDePasse(body.password, email);
    const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    const admin = await prisma.$transaction(async (tx) => {
      // Verrou : deux installations simultanées ne peuvent pas créer deux admins.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(424242)`;
      const existants = await tx.user.count();
      if (existants > 0) throw new ApiError("L'application est déjà installée. Connectez-vous.", 409);
      return tx.user.create({
        data: { name, email, password: hash, role: "admin", motDePasseModifieLe: new Date() },
        select: { id: true, name: true, email: true },
      });
    });

    await logHistory("create", "user", admin.id, `Installation : création du compte administrateur ${admin.name}`, admin.id);
    return NextResponse.json({ success: true, email: admin.email }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "POST /api/installation", "Erreur lors de l'installation");
  }
}
