import type { DossierCarburant, Reparation, Voyage } from "../types";

export interface IndicateursCamion {
  nbVoyages: number;
  nbVoyagesEnCours: number;
  kmParcourus: number;
  coutCarburant: number;
  coutReparations: number;
  fraisRoute: number;
  coutTotal: number;
  /** F CFA par km parcouru (null sans distance connue). */
  coutParKm: number | null;
  /** L/100 km sur les voyages clôturés où les litres sont connus. */
  consommation: number | null;
  litresConsommes: number;
}

/** Statuts de réparation dont le coût est effectivement engagé. */
const REPARATION_ENGAGEE = new Set(["terminee", "en_cours"]);

export function calculerIndicateurs(
  voyages: Voyage[],
  carburants: DossierCarburant[],
  reparations: Reparation[]
): IndicateursCamion {
  let kmParcourus = 0;
  let litres = 0;
  let kmAvecLitres = 0;
  let fraisRoute = 0;
  let nbVoyagesEnCours = 0;

  for (const v of voyages) {
    if (v.statut === "EN_COURS") nbVoyagesEnCours += 1;
    if (v.statut === "ANNULE") continue;
    fraisRoute += (v.coutPeages || 0) + (v.autresCouts || 0);
    if (v.kilometrageArrivee !== null && v.kilometrageArrivee >= v.kilometrageDepart) {
      const distance = v.kilometrageArrivee - v.kilometrageDepart;
      kmParcourus += distance;
      if (v.litresConsommes && v.litresConsommes > 0 && distance > 0) {
        litres += v.litresConsommes;
        kmAvecLitres += distance;
      }
    }
  }

  const coutCarburant = carburants.reduce((s, c) => s + (c.totalDepenses || 0), 0);
  const coutReparations = reparations
    .filter((r) => REPARATION_ENGAGEE.has(r.statut))
    .reduce((s, r) => s + (r.cout || 0), 0);
  const coutTotal = coutCarburant + coutReparations + fraisRoute;

  return {
    nbVoyages: voyages.filter((v) => v.statut !== "ANNULE").length,
    nbVoyagesEnCours,
    kmParcourus,
    coutCarburant,
    coutReparations,
    fraisRoute,
    coutTotal,
    coutParKm: kmParcourus > 0 ? coutTotal / kmParcourus : null,
    consommation: kmAvecLitres > 0 ? (litres / kmAvecLitres) * 100 : null,
    litresConsommes: litres,
  };
}
