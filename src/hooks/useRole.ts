"use client";

import { useSession } from "next-auth/react";
import type { Role } from "@/lib/rbac";

/** Rôle de l'utilisateur connecté (côté client, pour l'affichage uniquement). */
export function useRole(): Role | undefined {
  const { data } = useSession();
  return (data?.user as { role?: Role } | undefined)?.role;
}

/** Vrai si l'utilisateur peut créer, modifier ou supprimer. Les API revérifient. */
export function useCanEdit(): boolean {
  const role = useRole();
  return role === "admin" || role === "gestionnaire";
}

export function useIsAdmin(): boolean {
  return useRole() === "admin";
}
