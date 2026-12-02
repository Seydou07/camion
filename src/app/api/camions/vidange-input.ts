import { ApiError, optDate, optInt } from "@/lib/api";
import type { PlanVidangeInput } from "@/lib/maintenance";

const vide = (v: unknown) => v === undefined || v === null || v === "";

/**
 * Champs « Entretien » du formulaire camion, appliqués au plan de vidange :
 *  - frequenceVidange (km) : vide = inchangée ;
 *  - frequenceVidangeJours : vide = pas d'intervalle en jours ;
 *  - dernierKilometrageVidange / dateDerniereVidange : dernière vidange connue,
 *    absents = inchangés.
 */
export function lirePlanVidange(body: Record<string, unknown>): PlanVidangeInput {
  const input: PlanVidangeInput = {};
  if (!vide(body.frequenceVidange)) {
    input.frequenceKilometrage = optInt(body.frequenceVidange, "Intervalle de vidange (km)", { min: 1, max: 200_000 });
  }
  if (body.frequenceVidangeJours !== undefined) {
    input.frequenceJours = optInt(body.frequenceVidangeJours, "Intervalle de vidange (jours)", { min: 1, max: 3650 });
  }
  if (!vide(body.dernierKilometrageVidange)) {
    input.kilometrageDernier = optInt(body.dernierKilometrageVidange, "Kilométrage de la dernière vidange", { min: 0 });
  }
  if (body.dateDerniereVidange !== undefined) {
    const d = optDate(body.dateDerniereVidange, "Date de la dernière vidange");
    if (d && d.getTime() > Date.now() + 24 * 3600 * 1000) {
      throw new ApiError("La date de la dernière vidange ne peut pas être dans le futur");
    }
    input.derniereDate = d;
  }
  return input;
}

export const aDesChampsVidange = (input: PlanVidangeInput) => Object.keys(input).length > 0;
