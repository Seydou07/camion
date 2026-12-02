import type { Prisma } from "@prisma/client";
import { ApiError } from "./api";

/**
 * Règles d'affectation des voyages :
 *  - un camion ne peut avoir qu'un seul voyage EN_COURS ;
 *  - un chauffeur (titulaire ou apprenti) ne peut être que sur un seul voyage EN_COURS ;
 *  - le chauffeur ne peut pas être aussi apprenti du même voyage.
 */
export async function verifierDisponibilite(
  tx: Prisma.TransactionClient,
  opts: {
    camionId?: number;
    chauffeurId?: number | null;
    apprentiIds?: number[];
    excludeVoyageId?: number;
  }
) {
  const exclude = opts.excludeVoyageId ? { id: { not: opts.excludeVoyageId } } : {};

  if (opts.camionId) {
    const actif = await tx.voyage.findFirst({
      where: { camionId: opts.camionId, statut: "EN_COURS", ...exclude },
      select: { numeroVoyage: true },
    });
    if (actif) {
      throw new ApiError(
        `Ce camion est déjà en voyage (${actif.numeroVoyage}). Clôturez-le avant d'en créer un nouveau.`,
        409
      );
    }
  }

  const apprentis = opts.apprentiIds ?? [];
  if (opts.chauffeurId && apprentis.includes(opts.chauffeurId)) {
    throw new ApiError("Le chauffeur ne peut pas être aussi apprenti du même voyage");
  }

  const personnes = [...apprentis, ...(opts.chauffeurId ? [opts.chauffeurId] : [])];
  if (personnes.length === 0) return;

  const trouves = await tx.chauffeur.findMany({
    where: { id: { in: personnes } },
    select: { id: true, nom: true, prenom: true, statut: true },
  });
  if (trouves.length !== new Set(personnes).size) {
    throw new ApiError("Chauffeur ou apprenti introuvable", 404);
  }
  const inactif = trouves.find((c) => c.statut !== "actif");
  if (inactif) {
    throw new ApiError(`${inactif.prenom ?? ""} ${inactif.nom} est inactif`.trim());
  }

  const conflit = await tx.voyage.findFirst({
    where: {
      statut: "EN_COURS",
      ...exclude,
      OR: [
        { chauffeurId: { in: personnes } },
        { apprentis: { some: { id: { in: personnes } } } },
      ],
    },
    select: {
      numeroVoyage: true,
      chauffeurId: true,
      apprentis: { select: { id: true } },
    },
  });
  if (conflit) {
    const ids = new Set([conflit.chauffeurId, ...conflit.apprentis.map((a) => a.id)]);
    const qui = trouves.find((c) => ids.has(c.id));
    throw new ApiError(
      `${qui ? `${qui.prenom ?? ""} ${qui.nom}`.trim() : "Un membre de l'équipage"} est déjà affecté au voyage en cours ${conflit.numeroVoyage}.`,
      409
    );
  }
}

/** Numéro de voyage suivant (VOY-0001...), basé sur le plus grand numéro existant. */
export async function prochainNumeroVoyage(tx: Prisma.TransactionClient): Promise<string> {
  const derniers = await tx.voyage.findMany({
    where: { numeroVoyage: { startsWith: "VOY-" } },
    select: { numeroVoyage: true },
    orderBy: { id: "desc" },
    take: 50,
  });
  let max = 0;
  for (const v of derniers) {
    const n = parseInt(v.numeroVoyage.slice(4), 10);
    if (Number.isInteger(n) && n > max) max = n;
  }
  // Correctif : l'ancien calcul (count + 1) produisait un doublon (erreur 500)
  // dès qu'un voyage avait été supprimé.
  if (max === 0) max = await tx.voyage.count();
  return `VOY-${(max + 1).toString().padStart(4, "0")}`;
}
