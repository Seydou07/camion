/**
 * Compteur kilométrique : source unique de vérité.
 *
 * Chaque saisie de kilométrage (départ / arrivée de voyage, plein, atelier,
 * inspection, saisie manuelle) passe par `enregistrerReleve`, qui :
 *  - conserve le relevé dans l'historique (ReleveCompteur) avec sa source ;
 *  - fait avancer Camion.kilometrageActuel si le relevé est plus grand ;
 *  - signale (anomalie = true) un relevé inférieur au compteur, sans le
 *    appliquer : un compteur ne recule jamais, sauf correction administrateur.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

type Db = Prisma.TransactionClient;

export const SOURCES_RELEVE = [
  "voyage_depart",
  "voyage_arrivee",
  "carburant",
  "reparation",
  "inspection",
  "signalement",
  "manuel",
  "correction",
  "initial",
] as const;
export type SourceReleve = (typeof SOURCES_RELEVE)[number];

export interface ReleveInput {
  camionId: number;
  kilometrage: number | null | undefined;
  source: SourceReleve;
  sourceId?: number | null;
  date?: Date | null;
  utilisateurId?: number | null;
  commentaire?: string | null;
}

/** Enregistre un relevé et fait avancer le compteur. Renvoie le relevé (ou null si ignoré). */
export async function enregistrerReleve(db: Db, input: ReleveInput) {
  const km = input.kilometrage;
  if (km === null || km === undefined || !Number.isFinite(km) || km <= 0) return null;

  const camion = await db.camion.findUnique({ where: { id: input.camionId }, select: { kilometrageActuel: true } });
  if (!camion) return null;

  // Même source déjà relevée (ex. modification d'un plein) : on met à jour au lieu de dupliquer.
  if (input.sourceId) {
    await db.releveCompteur.deleteMany({ where: { camionId: input.camionId, source: input.source, sourceId: input.sourceId } });
  }

  const anomalie = km < camion.kilometrageActuel;
  const releve = await db.releveCompteur.create({
    data: {
      camionId: input.camionId,
      kilometrage: Math.round(km),
      source: input.source,
      sourceId: input.sourceId ?? null,
      date: input.date ?? new Date(),
      anomalie,
      utilisateurId: input.utilisateurId ?? null,
      commentaire: anomalie
        ? `Inférieur au compteur (${camion.kilometrageActuel.toLocaleString("fr-FR")} km) : non appliqué`
        : (input.commentaire ?? null),
    },
  });

  if (!anomalie && km > camion.kilometrageActuel) {
    await db.camion.updateMany({
      where: { id: input.camionId, kilometrageActuel: { lt: km } },
      data: { kilometrageActuel: Math.round(km) },
    });
  }
  return releve;
}

/**
 * Correction administrateur : fixe le compteur à une valeur (y compris
 * inférieure) et l'historise comme « correction ».
 */
export async function corrigerCompteur(db: Db, camionId: number, km: number, utilisateurId: number, motif: string) {
  await db.camion.update({ where: { id: camionId }, data: { kilometrageActuel: Math.round(km) } });
  return db.releveCompteur.create({
    data: { camionId, kilometrage: Math.round(km), source: "correction", utilisateurId, commentaire: motif },
  });
}

/** Supprime les relevés liés à une source supprimée (voyage, plein, réparation). */
export async function supprimerRelevesSource(db: Db, source: SourceReleve, sourceId: number) {
  await db.releveCompteur.deleteMany({ where: { source, sourceId } });
}

/** Historique du compteur d'un camion, le plus récent d'abord. */
export function historiqueCompteur(camionId: number, take = 200) {
  return prisma.releveCompteur.findMany({
    where: { camionId, annule: false },
    orderBy: [{ date: "desc" }, { id: "desc" }],
    take,
  });
}
