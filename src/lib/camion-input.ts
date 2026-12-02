import type { Prisma } from "@prisma/client";
import {
  STATUTS_CAMION,
  optDate,
  optEnum,
  optInt,
  optNumber,
  optString,
  reqDate,
  reqNumber,
  reqString,
} from "./api";

/** Champs modifiables d'un camion (liste blanche : pas d'assignation de masse). */
export function lireChampsCamion(body: Record<string, unknown>, partiel: boolean) {
  const has = (k: string) => body[k] !== undefined;
  const data: Prisma.CamionUncheckedUpdateInput = {};

  if (!partiel || has("immatriculation"))
    data.immatriculation = reqString(body.immatriculation, "Immatriculation", 30).toUpperCase();
  if (!partiel || has("marque")) data.marque = reqString(body.marque, "Marque", 100);
  if (!partiel || has("capaciteTonnes"))
    data.capaciteTonnes = reqNumber(body.capaciteTonnes, "Capacité (tonnes)", { min: 0, max: 200 });
  if (!partiel || has("dateMiseService"))
    data.dateMiseService = reqDate(body.dateMiseService, "Date de mise en service");

  if (has("modele")) data.modele = optString(body.modele, 100);
  if (has("statut")) data.statut = optEnum(body.statut, STATUTS_CAMION, "Statut", "en_service");
  if (has("prochaineVisite")) data.prochaineVisite = optDate(body.prochaineVisite, "Prochaine visite");
  if (has("annee")) data.annee = optInt(body.annee, "Année", { min: 1950, max: 2100 });
  if (has("numeroChassis")) data.numeroChassis = optString(body.numeroChassis, 50);
  if (has("couleur")) data.couleur = optString(body.couleur, 50);
  if (has("carburant")) data.carburant = optString(body.carburant, 30) || "Diesel";
  if (has("capaciteReservoir"))
    data.capaciteReservoir = optInt(body.capaciteReservoir, "Capacité réservoir", { min: 0, max: 5000 });
  if (has("transmission")) data.transmission = optString(body.transmission, 30) || "Manuelle";
  if (has("dotationAnnuelle"))
    data.dotationAnnuelle = optNumber(body.dotationAnnuelle, "Dotation annuelle", { min: 0 });
  // Pas de champ dédié dans le formulaire : n'écrase la valeur que si elle est envoyée
  // et non vide (le seuil global des Paramètres sert de valeur par défaut).
  if (has("frequenceVidange") && body.frequenceVidange !== "" && body.frequenceVidange !== null)
    data.frequenceVidange = optInt(body.frequenceVidange, "Fréquence de vidange", { min: 1, max: 200000 });
  if (has("echeanceAssurance"))
    data.echeanceAssurance = optDate(body.echeanceAssurance, "Échéance assurance");
  if (has("dateDebutAssurance"))
    data.dateDebutAssurance = optDate(body.dateDebutAssurance, "Début assurance");
  if (has("dateDebutVisiteTechnique"))
    data.dateDebutVisiteTechnique = optDate(body.dateDebutVisiteTechnique, "Début visite technique");
  if (has("dateExpirationCarteGrise"))
    data.dateExpirationCarteGrise = optDate(body.dateExpirationCarteGrise, "Expiration carte grise");
  if (has("numeroPoliceAssurance"))
    data.numeroPoliceAssurance = optString(body.numeroPoliceAssurance, 100);
  if (has("compagnieAssurance")) data.compagnieAssurance = optString(body.compagnieAssurance, 100);
  if (has("notes")) data.notes = optString(body.notes, 5000);
  return data;
}

