/**
 * Calcul des rapports d'exploitation (partagé par /api/rapports, /api/rapports/pdf).
 * Le PDF appelait auparavant /api/rapports via fetch(origin) : cela échouait une fois
 * l'API authentifiée, et l'origine (en-tête Host) pouvait être falsifiée (SSRF).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { calculBudgetConsomme } from "./budget";
import { ApiError } from "./api";

export interface RapportParams {
  annee: number;
  mois: number | null;
  camionIds: number[];
  types: string[];
  /** Période personnalisée (?du=&au=, dates ISO, bornes incluses) : prioritaire sur annee/mois. */
  du: Date | null;
  au: Date | null;
}

/** Filtre de dates commun (API JSON, PDF, Excel). */
export function filtreDatesRapport({ annee, mois, du, au }: RapportParams): Prisma.DateTimeFilter {
  if (du || au) {
    return {
      ...(du ? { gte: du } : {}),
      ...(au ? { lt: new Date(au.getTime() + 24 * 3600 * 1000) } : {}),
    };
  }
  if (mois) return { gte: new Date(annee, mois - 1, 1), lt: new Date(annee, mois, 1) };
  return { gte: new Date(annee, 0, 1), lt: new Date(annee + 1, 0, 1) };
}

/** Valide les paramètres de query string (annee, mois, camionIds, types). */
export function lireParametresRapport(searchParams: URLSearchParams): RapportParams {
  const anneeRaw = searchParams.get("annee");
  const annee = anneeRaw ? parseInt(anneeRaw, 10) : new Date().getFullYear();
  if (!Number.isInteger(annee) || annee < 2000 || annee > 2100) {
    throw new ApiError("Année invalide");
  }
  const moisRaw = searchParams.get("mois");
  let mois: number | null = null;
  if (moisRaw && moisRaw !== "tous") {
    mois = parseInt(moisRaw, 10);
    if (!Number.isInteger(mois) || mois < 1 || mois > 12) throw new ApiError("Mois invalide");
  }
  const camionIdsRaw = searchParams.get("camionIds");
  const camionIds = camionIdsRaw
    ? camionIdsRaw
        .split(",")
        .slice(0, 500)
        .map((v) => parseInt(v, 10))
        .filter((n) => Number.isInteger(n) && n > 0)
    : [];
  const typesRaw = searchParams.get("types");
  const types = typesRaw
    ? typesRaw.split(",").map((t) => t.trim().toLowerCase()).slice(0, 10)
    : ["carburant", "maintenance"];
  const lireJour = (cle: string) => {
    const v = searchParams.get(cle);
    if (!v) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new ApiError(`Paramètre ${cle} invalide (AAAA-MM-JJ)`);
    const d = new Date(`${v}T00:00:00`);
    if (Number.isNaN(d.getTime())) throw new ApiError(`Paramètre ${cle} invalide`);
    return d;
  };
  const du = lireJour("du");
  const au = lireJour("au");
  if (du && au && au < du) throw new ApiError("La date de fin doit suivre la date de début");
  if (du && au && au.getTime() - du.getTime() > 3 * 366 * 24 * 3600 * 1000) {
    throw new ApiError("Période limitée à 3 ans");
  }
  // Les graphiques mensuels portent sur l'année de début de la période personnalisée.
  return { annee: du ? du.getFullYear() : annee, mois, camionIds, types, du, au };
}

export async function calculerRapport(params: RapportParams) {
  const { annee, camionIds, types } = params;
  const showCarburant = types.includes("carburant");
  const showMaintenance = types.includes("maintenance");

  // ========================================================
  // 1. FILTRE TEMPOREL ET CAMION
  // ========================================================
  const dateFilter = filtreDatesRapport(params);

  // Correctif : seules les opérations réelles comptent (les PREVISIONS étaient additionnées).
  const whereCarburant: Prisma.MouvementCarburantWhereInput = {
    dateOperation: dateFilter,
    typeOperation: { in: ["DEPENSE", "COMPLEMENT", "AJUSTEMENT"] },
  };
  // Les réparations annulées ne sont pas des dépenses.
  const whereReparation: Prisma.ReparationWhereInput = {
    date: dateFilter,
    statut: { notIn: ["annulee", "annule"] },
  };

  if (camionIds.length > 0) {
    whereCarburant.carburant = { camionId: { in: camionIds } };
    whereReparation.camionId = { in: camionIds };
  }

  // ========================================================
  // 2. RÉCUPÉRATION DE TOUTES LES DONNÉES EN 1 SEUL PASSAGE (OPTIMISATION)
  // ========================================================

  // Fetch TOUS les mouvements carburants en une requête
  const mouvementsCarburant = await prisma.mouvementCarburant.findMany({
    where: whereCarburant,
    include: { carburant: { select: { camionId: true } } },
  });

  // Fetch TOUTES les réparations en une requête
  const reparations = await prisma.reparation.findMany({
    where: whereReparation,
    include: { piecesChangees: true },
  });

  // Fetch TOUS les voyages de la période (consommation réelle)
  const voyages = await prisma.voyage.findMany({
    where: {
      dateDebut: dateFilter,
      ...(camionIds.length > 0 ? { camionId: { in: camionIds } } : {}),
    },
    select: {
      camionId: true,
      numeroVoyage: true,
      destination: true,
      statut: true,
      typeCarburant: true,
      kilometrageDepart: true,
      kilometrageArrivee: true,
      montantPrevisionCarburant: true,
      litresConsommes: true,
      coutCarburantReel: true,
    },
  });

  // Fetch TOUS les camions en une requête
  const camions = await prisma.camion.findMany({
    include: { chauffeur: true },
    where: camionIds.length > 0 ? { id: { in: camionIds } } : {},
  });

  // Coût carburant total
  const coutCarburant = showCarburant
    ? mouvementsCarburant.reduce((sum, m) => sum + m.montant, 0)
    : 0;

  // Coût réparations total
  const coutReparations = showMaintenance
    ? reparations.reduce((sum, r) => sum + r.cout, 0)
    : 0;

  // Coût Total Exploitation
  const coutTotalExploitation = coutCarburant + coutReparations;

  // Camions en service
  const totalCamions = camions.length;
  const camionsEnService = camions.filter((c) => c.statut === "en_service").length;

  // Nombre d'alertes de maintenance (en retard)
  const nbAlertesMaintenance = await prisma.maintenancePlanifiee.count({
    where: {
      statut: "en_retard",
      ...(camionIds.length > 0 ? { camionId: { in: camionIds } } : {}),
    },
  });

  // ========================================================
  // 3. ÉVOLUTION MENSUELLE DES DÉPENSES (Carburant vs Maintenance)
  // ========================================================
  const evolutionMensuelle = [];
  const moisLabels = [
    "Jan", "Fév", "Mar", "Avr", "Mai", "Juin",
    "Juil", "Aoû", "Sep", "Oct", "Nov", "Déc"
  ];

  // Créer un index pour grouper les mouvements et réparations par mois
  const mouvementsParMois: Record<number, { montant: number; litres: number }[]> = {};
  const reparationsParMois: Record<number, number[]> = {};

  for (let i = 0; i < 12; i++) {
    mouvementsParMois[i] = [];
    reparationsParMois[i] = [];
  }

  // Grouper les mouvements par mois
  mouvementsCarburant.forEach((m) => {
    const moisM = m.dateOperation.getMonth();
    if (m.dateOperation.getFullYear() === annee) {
      mouvementsParMois[moisM].push({ montant: m.montant, litres: m.litres || 0 });
    }
  });

  // Grouper les réparations par mois
  reparations.forEach((r) => {
    const moisR = r.date.getMonth();
    if (r.date.getFullYear() === annee) {
      reparationsParMois[moisR].push(r.cout);
    }
  });

  for (let i = 0; i < 12; i++) {
    const carbMois = showCarburant ? mouvementsParMois[i].reduce((a, m) => a + m.montant, 0) : 0;
    const repMois = showMaintenance ? reparationsParMois[i].reduce((a, b) => a + b, 0) : 0;

    evolutionMensuelle.push({
      name: moisLabels[i],
      "Carburant": carbMois,
      "Maintenance": repMois,
    });
  }

  // ========================================================
  // 4. COMPARATIF PAR CAMION (TRÈS OPTIMISÉ : NO MORE N+1)
  // ========================================================

  // Créer des index par camionId pour grouper les données rapidement
  const mouvementsParCamionId: Record<number, typeof mouvementsCarburant> = {};
  const reparationsParCamionId: Record<number, typeof reparations> = {};
  const voyagesParCamionId: Record<number, typeof voyages> = {};

  camions.forEach((c) => {
    mouvementsParCamionId[c.id] = [];
    reparationsParCamionId[c.id] = [];
    voyagesParCamionId[c.id] = [];
  });

  mouvementsCarburant.forEach((m) => {
    const camionId = m.carburant.camionId;
    if (mouvementsParCamionId[camionId]) {
      mouvementsParCamionId[camionId].push(m);
    }
  });

  reparations.forEach((r) => {
    if (reparationsParCamionId[r.camionId]) {
      reparationsParCamionId[r.camionId].push(r);
    }
  });

  voyages.forEach((v) => {
    if (voyagesParCamionId[v.camionId]) {
      voyagesParCamionId[v.camionId].push(v);
    }
  });

  const comparatifCamions = camions.map((camion) => {
    const mMoisCamion = mouvementsParCamionId[camion.id] || [];
    const rCamion = reparationsParCamionId[camion.id] || [];
    const vCamion = voyagesParCamionId[camion.id] || [];

    const carbC = showCarburant ? mMoisCamion.reduce((sum, m) => sum + m.montant, 0) : 0;
    const repC = showMaintenance ? rCamion.reduce((sum, r) => sum + r.cout, 0) : 0;
    const coutTotalC = carbC + repC;

    // Litres achetés (tickets / mouvements)
    const litresAchetes = showCarburant
      ? mMoisCamion.reduce((sum, m) => sum + (m.litres || 0), 0)
      : 0;

    // Consommation réelle issue des voyages clôturés
    let litresConsommesVoyages = 0;
    let kmParcourus = 0;
    vCamion.forEach((v) => {
      litresConsommesVoyages += v.litresConsommes || 0;
      const km = (v.kilometrageArrivee ?? 0) - v.kilometrageDepart;
      if (km > 0) kmParcourus += km;
    });
    const consoMoyenne =
      kmParcourus > 0 && litresConsommesVoyages > 0
        ? Math.round((litresConsommesVoyages / kmParcourus) * 1000) / 10
        : 0;

    const budgetConsomme = calculBudgetConsomme(carbC, rCamion);

    return {
      id: camion.id,
      immatriculation: camion.immatriculation,
      marque: camion.marque,
      statut: camion.statut,
      capacite: camion.capaciteTonnes,
      dotationAnnuelle: camion.dotationAnnuelle || 0,
      budgetConsomme,
      chauffeurNom: camion.chauffeur
        ? `${camion.chauffeur.prenom || ""} ${camion.chauffeur.nom}`
        : "Non assigné",
      kilometrage: camion.kilometrageActuel,
      carburant: carbC,
      litres: litresAchetes,
      reparation: repC,
      coutTotal: coutTotalC,
      nbVoyages: vCamion.length,
      litresConsommes: litresConsommesVoyages,
      kmParcourus,
      consoMoyenne,
    };
  });

  // ========================================================
  // 5. RÉPARTITION DES DÉPENSES
  // ========================================================
  const repartitionCharges = [
    ...(showCarburant && coutCarburant > 0 ? [{ name: "Carburant", value: coutCarburant }] : []),
    ...(showMaintenance && coutReparations > 0 ? [{ name: "Maintenance", value: coutReparations }] : []),
  ];

  // ========================================================
  // 6. FRÉQUENCE CARBURANT ET MAINTENANCE (OPTIMISÉ)
  // ========================================================
  const frequenceCarburant = [];
  const frequenceMaintenance = [];

  for (let i = 0; i < 12; i++) {
    const nMois = showCarburant ? mouvementsParMois[i].length : 0;
    const montantMois = showCarburant ? mouvementsParMois[i].reduce((a, m) => a + m.montant, 0) : 0;
    const litresMois = showCarburant ? mouvementsParMois[i].reduce((a, m) => a + (m.litres || 0), 0) : 0;
    frequenceCarburant.push({
      name: moisLabels[i],
      pleins: nMois,
      litres: litresMois,
      montant: montantMois,
    });

    const nRMois = showMaintenance ? reparationsParMois[i].length : 0;
    const montantRMois = showMaintenance ? reparationsParMois[i].reduce((a, b) => a + b, 0) : 0;
    frequenceMaintenance.push({
      name: moisLabels[i],
      interventions: nRMois,
      montant: montantRMois,
    });
  }

  // ========================================================
  // 7. BUDGET GLOBAL
  // ========================================================
  let budgetGlobal = 0;
  try {
    const budgetParam = await prisma.parametreGlobal.findUnique({
      where: { cle: "budget_annuel_global" },
    });
    if (budgetParam) {
      budgetGlobal = parseFloat(budgetParam.valeur);
    }
  } catch (e) {
    console.error("Erreur budget:", e);
  }

  const budgetConsommeGlobal = coutCarburant + coutReparations;
  const budgetRestantGlobal = budgetGlobal - budgetConsommeGlobal;

  // ========================================================
  // 8. STATISTIQUES VOYAGES (consommation réelle)
  // ========================================================
  const voyagesTermines = voyages.filter((v) => v.statut === "CLOTURE");
  const statsVoyages = {
    nombre: voyages.length,
    nombreTermines: voyagesTermines.length,
    litresAchetesTotal: mouvementsCarburant.reduce((sum, m) => sum + (m.litres || 0), 0),
    litresConsommesTotal: voyages.reduce((sum, v) => sum + (v.litresConsommes || 0), 0),
    budgetPrevisionTotal: voyages.reduce((sum, v) => sum + v.montantPrevisionCarburant, 0),
    coutReelTotal: voyages.reduce((sum, v) => sum + (v.coutCarburantReel || 0), 0),
  };

  const dotationTotale = camions.reduce((sum, c) => sum + (c.dotationAnnuelle || 0), 0);

  const budgetParVehicule = comparatifCamions.map((c) => ({
    immatriculation: c.immatriculation,
    dotation: c.dotationAnnuelle,
    consomme: c.budgetConsomme,
  }));

  return {
    coutCarburant,
    coutReparations,
    coutTotalExploitation,
    totalCamions,
    camionsEnService,
    nbAlertesMaintenance,
    evolutionMensuelle,
    comparatifCamions,
    repartitionCharges,
    frequenceCarburant,
    frequenceMaintenance,
    budgetGlobal,
    budgetConsommeGlobal,
    budgetRestantGlobal,
    dotationTotale,
    budgetParVehicule,
    statsVoyages,
  };
}

export type RapportData = Awaited<ReturnType<typeof calculerRapport>>;
