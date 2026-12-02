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
  /** D'où vient la consommation affichée. */
  sourceConsommation: "pleins" | "voyages" | null;
  /** Nombre de segments plein complet → plein complet utilisés. */
  segments: number;
  litresConsommes: number;
}

/** Statuts de réparation dont le coût est effectivement engagé. */
const REPARATION_ENGAGEE = new Set(["terminee", "en_cours"]);

/** Résultat de /api/carburant/analyse pour le camion (méthode plein complet → plein complet). */
export interface AnalyseCarburantCamion {
  consommation: number | null;
  distance: number;
  nbSegments: number;
}

export function calculerIndicateurs(
  voyages: Voyage[],
  carburants: DossierCarburant[],
  reparations: Reparation[],
  analyse?: AnalyseCarburantCamion | null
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

  // Même règle que l'écran Carburant : la consommation vient des pleins
  // (plein complet → plein complet) ; les voyages ne servent que de repli.
  // La distance retenue est la plus complète des deux sources.
  const distanceConnue = Math.max(kmParcourus, analyse?.distance ?? 0);
  const consoPleins = analyse && analyse.nbSegments > 0 ? analyse.consommation : null;

  return {
    nbVoyages: voyages.filter((v) => v.statut !== "ANNULE").length,
    nbVoyagesEnCours,
    kmParcourus: distanceConnue,
    coutCarburant,
    coutReparations,
    fraisRoute,
    coutTotal,
    coutParKm: distanceConnue > 0 ? coutTotal / distanceConnue : null,
    consommation: consoPleins ?? (kmAvecLitres > 0 ? (litres / kmAvecLitres) * 100 : null),
    sourceConsommation: consoPleins !== null ? "pleins" : kmAvecLitres > 0 ? "voyages" : null,
    segments: analyse?.nbSegments ?? 0,
    litresConsommes: litres,
  };
}
