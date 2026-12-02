import { Prisma } from "@prisma/client";
import { enregistrerReleve, type ReleveInput } from "./compteur";
import { STATUTS_ACTIFS, estPlanActif, planVidangeActif, realiserPlan } from "./maintenance";
import { prisma } from "./prisma";
import {
  calculBudgetConsomme,
  calculImpactBudgetReparation,
  formatBudgetError,
  getYearDateRange,
} from "./budget";
import { ApiError } from "./api";

/** Client Prisma utilisable aussi bien hors transaction qu'à l'intérieur. */
export type Db = Prisma.TransactionClient;

/** Types de mouvements qui consomment réellement le budget (les PREVISIONS non). */
export const MOUVEMENTS_REELS = ["DEPENSE", "COMPLEMENT", "AJUSTEMENT"] as const;

/**
 * Budget consommé par un camion sur l'année civile :
 * carburant réel (hors prévisions) + péages/autres frais des voyages clôturés
 * dans l'année + part des réparations imputée au budget véhicule.
 */
export async function getBudgetConsommeCamion(
  camionId: number,
  year?: number,
  db: Db = prisma
) {
  const dateFilter = getYearDateRange(year);

  const [fuelAgg, reparations, voyagesAgg] = await Promise.all([
    db.mouvementCarburant.aggregate({
      where: {
        carburant: { camionId },
        dateOperation: dateFilter,
        typeOperation: { in: [...MOUVEMENTS_REELS] },
      },
      _sum: { montant: true },
    }),
    db.reparation.findMany({
      where: { camionId, date: dateFilter, statut: { notIn: ["annulee", "annule"] } },
      select: {
        mainOeuvreCout: true,
        mainOeuvreSource: true,
        piecesChangees: {
          select: { quantite: true, prixUnitaire: true, sourcePaiement: true },
        },
      },
    }),
    // Correctif : auparavant les frais de TOUS les voyages clôturés (toutes années)
    // étaient imputés au budget de l'année en cours.
    db.voyage.aggregate({
      where: { camionId, statut: "CLOTURE", dateFin: dateFilter },
      _sum: { coutPeages: true, autresCouts: true },
    }),
  ]);

  const fuelTotal = fuelAgg._sum.montant || 0;
  const extrasVoyages =
    (voyagesAgg._sum.coutPeages || 0) + (voyagesAgg._sum.autresCouts || 0);
  return calculBudgetConsomme(fuelTotal + extrasVoyages, reparations);
}

/**
 * Même calcul que getBudgetConsommeCamion, pour toute la flotte en 3 requêtes.
 * Retourne une Map camionId → budget consommé (année civile).
 */
export async function getBudgetsConsommesFlotte(
  year?: number,
  db: Db = prisma
): Promise<Map<number, number>> {
  const dateFilter = getYearDateRange(year);
  const [mouvements, reparations, voyages] = await Promise.all([
    db.mouvementCarburant.findMany({
      where: { dateOperation: dateFilter, typeOperation: { in: [...MOUVEMENTS_REELS] } },
      select: { montant: true, carburant: { select: { camionId: true } } },
    }),
    db.reparation.findMany({
      where: { date: dateFilter, statut: { notIn: ["annulee", "annule"] } },
      select: {
        camionId: true,
        mainOeuvreCout: true,
        mainOeuvreSource: true,
        piecesChangees: {
          select: { quantite: true, prixUnitaire: true, sourcePaiement: true },
        },
      },
    }),
    db.voyage.groupBy({
      by: ["camionId"],
      where: { statut: "CLOTURE", dateFin: dateFilter },
      _sum: { coutPeages: true, autresCouts: true },
    }),
  ]);

  const totals = new Map<number, number>();
  const add = (id: number, v: number) => totals.set(id, (totals.get(id) || 0) + v);
  for (const m of mouvements) add(m.carburant.camionId, m.montant);
  for (const r of reparations) add(r.camionId, calculImpactBudgetReparation(r));
  for (const v of voyages) add(v.camionId, (v._sum.coutPeages || 0) + (v._sum.autresCouts || 0));
  return totals;
}

export async function validateBudgetCamion(
  camionId: number,
  montantAjout: number,
  db: Db = prisma
) {
  const camion = await db.camion.findUnique({
    where: { id: camionId },
    select: { dotationAnnuelle: true },
  });

  if (!camion?.dotationAnnuelle) {
    return { ok: true as const };
  }

  const consomme = await getBudgetConsommeCamion(camionId, undefined, db);

  if (consomme + montantAjout > camion.dotationAnnuelle) {
    return {
      ok: false as const,
      error: formatBudgetError(consomme, camion.dotationAnnuelle, montantAjout),
    };
  }

  return { ok: true as const };
}

/** Recalcule et stocke budgetConsomme / budgetRestant (cache dénormalisé). */
export async function recalculerBudgetCamion(camionId: number, db: Db = prisma) {
  const camion = await db.camion.findUnique({
    where: { id: camionId },
    select: { dotationAnnuelle: true },
  });
  if (!camion) return;

  const consomme = await getBudgetConsommeCamion(camionId, undefined, db);
  const dotation = camion.dotationAnnuelle || 0;

  await db.camion.update({
    where: { id: camionId },
    data: {
      budgetConsomme: consomme,
      budgetRestant: dotation - consomme,
    },
  });
}

/**
 * Recalcule les totaux d'un dossier carburant à partir de ses mouvements et
 * reçus (source de vérité), au lieu d'incréments susceptibles de diverger.
 */
export async function recalculerTotauxCarburant(carburantId: number, db: Db = prisma) {
  const [parType, recus, dossier] = await Promise.all([
    db.mouvementCarburant.groupBy({
      by: ["typeOperation"],
      where: { carburantId },
      _sum: { montant: true },
    }),
    db.recuCarburant.aggregate({
      where: { mouvement: { carburantId } },
      _sum: { montantRecu: true },
    }),
    db.carburant.findUnique({
      where: { id: carburantId },
      select: { voyage: { select: { montantPrevisionCarburant: true } } },
    }),
  ]);
  const somme = (t: string) =>
    parType.find((p) => p.typeOperation === t)?._sum.montant || 0;

  return db.carburant.update({
    where: { id: carburantId },
    data: {
      // Prévision = prévision du voyage + mouvements PREVISION (cf. previsionDossier).
      montantPrevision: (dossier?.voyage?.montantPrevisionCarburant || 0) + somme("PREVISION"),
      totalComplements: somme("COMPLEMENT"),
      // Les ajustements (éventuellement négatifs) corrigent les dépenses.
      totalDepenses: somme("DEPENSE") + somme("AJUSTEMENT"),
      totalRecuValide: recus._sum.montantRecu || 0,
    },
  });
}

/**
 * Fait avancer le compteur du camion (jamais de recul) et passe en retard les
 * maintenances planifiées dont la cible kilométrique est atteinte.
 */
export async function avancerKilometrage(
  camionId: number,
  km: number | null | undefined,
  db: Db = prisma,
  releve: Omit<ReleveInput, "camionId" | "kilometrage"> = { source: "manuel" }
) {
  if (km === null || km === undefined || !Number.isFinite(km) || km <= 0) return;
  // Historise le relevé et fait avancer le compteur (jamais de recul).
  await enregistrerReleve(db as Prisma.TransactionClient, { camionId, kilometrage: km, ...releve });
  await db.maintenancePlanifiee.updateMany({
    where: { camionId, statut: "planifie", kilometrageCible: { lte: km } },
    data: { statut: "en_retard" },
  });
}

/**
 * Vidange terminée : garde les champs historiques du camion synchronisés
 * (rétrocompatibilité). La source de vérité est le plan d'entretien
 * (finaliserMaintenancePlanifiee), dont l'intervalle fait foi.
 */
export async function appliquerVidangeSiNecessaire(
  camionId: number,
  type: string,
  statut: string,
  kilometrage: number,
  db: Db = prisma
) {
  if (type !== "vidange" || statut !== "terminee") return;

  const [camion, plan] = await Promise.all([
    db.camion.findUnique({
      where: { id: camionId },
      select: { kilometrageActuel: true, frequenceVidange: true },
    }),
    planVidangeActif(db, camionId),
  ]);
  if (!camion) return;
  const km = kilometrage > 0 ? kilometrage : camion.kilometrageActuel;
  const frequence = plan ? plan.frequenceKilometrage : camion.frequenceVidange;

  await db.camion.update({
    where: { id: camionId },
    data: {
      dernierKilometrageVidange: km,
      frequenceVidange: frequence,
      kilometrageProchaineVidange: frequence ? km + frequence : null,
    },
  });
}

/**
 * Débite une carte carburant de façon atomique (pas de solde négatif même en
 * cas de requêtes concurrentes). Lève une ApiError (400) si solde insuffisant.
 */
export async function debiterCarteCarburant(
  carteCarburantId: number,
  montant: number,
  db: Db = prisma
) {
  if (montant <= 0) return;

  const carte = await db.carteCarburant.findUnique({
    where: { id: carteCarburantId },
  });

  if (!carte) {
    throw new ApiError("Carte carburant introuvable", 404);
  }
  if (carte.statut !== "actif") {
    throw new ApiError("Carte carburant inactive");
  }

  const res = await db.carteCarburant.updateMany({
    where: { id: carteCarburantId, solde: { gte: montant } },
    data: { solde: { decrement: montant } },
  });

  if (res.count === 0) {
    throw new ApiError(
      `Solde carte insuffisant (${Math.round(carte.solde).toLocaleString("fr-FR")} F disponibles, ${Math.round(montant).toLocaleString("fr-FR")} F requis).`
    );
  }
}

/** Recrédite une carte (modification à la baisse / suppression d'une réparation). */
export async function crediterCarteCarburant(
  carteCarburantId: number,
  montant: number,
  db: Db = prisma
) {
  if (montant <= 0) return;
  await db.carteCarburant.updateMany({
    where: { id: carteCarburantId },
    data: { solde: { increment: montant } },
  });
}

/**
 * Réalisation d'un entretien planifié par une réparation terminée.
 * - `maintenancePlanifieeId` : le plan précis (bouton « Marquer réalisée ») ;
 *   sinon le plan actif du même type, le plus proche de l'échéance.
 * - Enregistre le km et la date de réalisation et crée le cycle suivant
 *   (dernière réalisation = cette réparation, échéance = + intervalles).
 */
export async function finaliserMaintenancePlanifiee(
  camionId: number,
  type: string,
  reparationId: number,
  kilometrage: number,
  db: Db = prisma,
  options: { maintenancePlanifieeId?: number | null; date?: Date | null } = {}
) {
  let plan;
  if (options.maintenancePlanifieeId) {
    plan = await db.maintenancePlanifiee.findUnique({ where: { id: options.maintenancePlanifieeId } });
    if (!plan || plan.camionId !== camionId) {
      throw new ApiError("Entretien planifié introuvable pour ce camion", 404);
    }
    if (!estPlanActif(plan.statut)) {
      throw new ApiError("Cet entretien planifié est déjà clôturé");
    }
  } else {
    plan = await db.maintenancePlanifiee.findFirst({
      where: { camionId, type, statut: { in: [...STATUTS_ACTIFS] } },
      orderBy: { kilometrageCible: "asc" },
    });
  }
  if (!plan) return null;

  const camion = await db.camion.findUnique({ where: { id: camionId }, select: { kilometrageActuel: true } });
  const km = kilometrage > 0 ? kilometrage : (camion?.kilometrageActuel ?? 0);
  return realiserPlan(db, plan, { kilometrage: km, date: options.date ?? new Date(), reparationId });
}

/**
 * Ajoute `utilisateur: { id, name } | null` à chaque mouvement (auteur de la saisie),
 * en une seule requête (pas de relation Prisma sur utilisateurId).
 */
export async function ajouterAuteursMouvements<
  M extends { utilisateurId: number | null },
  D extends { mouvements: M[] }
>(dossiers: D[], db: Db = prisma) {
  const ids = new Set<number>();
  for (const d of dossiers) for (const m of d.mouvements) if (m.utilisateurId) ids.add(m.utilisateurId);
  const users = ids.size
    ? await db.user.findMany({ where: { id: { in: [...ids] } }, select: { id: true, name: true } })
    : [];
  const parId = new Map(users.map((u) => [u.id, u]));
  return dossiers.map((d) => ({
    ...d,
    mouvements: d.mouvements.map((m) => ({
      ...m,
      utilisateur: m.utilisateurId ? parId.get(m.utilisateurId) ?? null : null,
    })),
  }));
}
