import type { Prisma } from "@prisma/client";
import { ApiError, STATUTS_CHAUFFEUR, optDate, optEnum, optString, reqString } from "./api";

/** Champs modifiables d'un chauffeur (liste blanche). */
export function lireChampsChauffeur(body: Record<string, unknown>, partiel: boolean) {
  const has = (k: string) => body[k] !== undefined;
  const data: Prisma.ChauffeurUncheckedUpdateInput = {};
  if (!partiel || has("nom")) data.nom = reqString(body.nom, "Le nom", 100);
  if (has("prenom")) data.prenom = optString(body.prenom, 100);
  if (has("telephone")) data.telephone = optString(body.telephone, 50);
  if (has("numeroPermis")) data.numeroPermis = optString(body.numeroPermis, 50);
  if (has("numeroCnib")) data.numeroCnib = optString(body.numeroCnib, 50);
  if (has("dateExpirationCnib"))
    data.dateExpirationCnib = optDate(body.dateExpirationCnib, "Expiration CNIB");
  if (!partiel || has("statut")) data.statut = optEnum(body.statut, STATUTS_CHAUFFEUR, "Statut", "actif");
  if (has("estApprenti")) data.estApprenti = body.estApprenti === true || body.estApprenti === "true";
  return data;
}

/** Le titulaire doit exister, être différent du chauffeur et ne pas créer de cycle. */
export async function verifierTitulaire(
  tx: Prisma.TransactionClient,
  titulaireId: number,
  chauffeurId: number | null
) {
  if (chauffeurId !== null && titulaireId === chauffeurId) {
    throw new ApiError("Un chauffeur ne peut pas être son propre titulaire");
  }
  const titulaire = await tx.chauffeur.findUnique({
    where: { id: titulaireId },
    select: { id: true, titulaireId: true },
  });
  if (!titulaire) throw new ApiError("Titulaire introuvable", 404);
  if (chauffeurId !== null && titulaire.titulaireId === chauffeurId) {
    throw new ApiError("Relation titulaire/apprenti circulaire");
  }
}
