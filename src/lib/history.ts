import { prisma } from "./prisma";
import { getServerSession } from "next-auth/next";
import { authOptions } from "./auth";

/**
 * Journalise une action. Ne lève jamais d'erreur (l'historique ne doit pas
 * faire échouer l'opération métier).
 * @param userId identifiant de l'auteur s'il est déjà connu (évite une relecture de session)
 */
export async function logHistory(
  action: "create" | "update" | "delete",
  entity: string,
  entityId?: number,
  details?: string,
  userId?: number | null
) {
  try {
    let uid: number | null = userId ?? null;
    if (uid === null) {
      const session = await getServerSession(authOptions);
      const raw = (session?.user as { id?: string } | undefined)?.id;
      const parsed = raw ? parseInt(raw, 10) : NaN;
      uid = Number.isInteger(parsed) ? parsed : null;
    }

    await prisma.historyLog.create({
      data: {
        action,
        entity,
        entityId,
        details: details?.slice(0, 2000),
        userId: uid,
      },
    });
  } catch (error) {
    console.error("Erreur lors de l'historisation :", error);
  }
}
