/**
 * Plan d'entretien : source unique des échéances (modèle « rappel d'entretien »).
 *
 * Un plan (MaintenancePlanifiee) porte un intervalle en km et/ou en jours.
 * L'échéance est la première atteinte des deux. Le statut affiché n'est PAS
 * stocké : il est calculé à la lecture par `calculerEcheance` à partir du
 * compteur du camion et de la date du jour.
 *
 *  - a_jour       : échéance lointaine
 *  - bientot      : dans le seuil d'alerte (alerts_vidange_seuil_pct de l'intervalle)
 *  - en_retard    : échéance km ou date dépassée
 *  - a_renseigner : plan périodique jamais réalisé (dernier km = 0, aucune date)
 *                   alors que le camion a déjà roulé plus d'un intervalle :
 *                   on demande la dernière réalisation au lieu d'afficher un
 *                   retard absurde de plusieurs dizaines de milliers de km.
 *  - realise / annule : historique.
 *
 * En base, un plan actif a le statut « planifie » (ou « en_retard », valeur
 * historique traitée comme active) ; « realise » et « annule » sont terminaux.
 *
 * Ce module n'importe que des types Prisma : il est utilisable côté client.
 * Les fonctions d'écriture reçoivent le client Prisma (ou la transaction).
 */
import type { Prisma } from "@prisma/client";

type Db = Prisma.TransactionClient;

const JOUR_MS = 24 * 60 * 60 * 1000;

export type StatutEcheance = "a_jour" | "bientot" | "en_retard" | "a_renseigner" | "realise" | "annule";

export const STATUTS_ACTIFS = ["planifie", "en_retard"] as const;

export function estPlanActif(statut: string | null | undefined): boolean {
  return statut === "planifie" || statut === "en_retard";
}

export interface SeuilsMaintenance {
  /** Part de l'intervalle à partir de laquelle l'entretien est « bientôt » dû (0–1). */
  pct: number;
  /** Seuil en jours pour une date limite sans intervalle en jours. */
  jours: number;
}

export const SEUILS_DEFAUT: SeuilsMaintenance = { pct: 0.2, jours: 15 };

/** Seuils à partir de la valeur du paramètre alerts_vidange_seuil_pct (en %). */
export function seuilsDepuisParametre(valeurPct: string | null | undefined): SeuilsMaintenance {
  const n = Number(valeurPct);
  const pct = Number.isFinite(n) && n > 0 ? Math.min(n, 100) / 100 : SEUILS_DEFAUT.pct;
  return { ...SEUILS_DEFAUT, pct };
}

/** Lit les seuils dans les paramètres globaux. */
export async function chargerSeuilsMaintenance(db: Db): Promise<SeuilsMaintenance> {
  const p = await db.parametreGlobal.findUnique({ where: { cle: "alerts_vidange_seuil_pct" } });
  return seuilsDepuisParametre(p?.valeur);
}

export interface PlanPourEcheance {
  statut: string;
  frequenceKilometrage: number | null;
  frequenceJours?: number | null;
  kilometrageDernier: number;
  kilometrageCible: number;
  derniereDate?: Date | string | null;
  dateLimite: Date | string | null;
}

export interface EcheanceCalculee {
  statut: StatutEcheance;
  /** Kilométrage d'échéance (null : pas de critère kilométrique). */
  kilometrageCible: number | null;
  /** Kilomètres restants, négatif si dépassé (null : pas de critère km ou à renseigner). */
  kmRestants: number | null;
  /** Date d'échéance ISO (null : pas de critère de date). */
  dateLimite: string | null;
  joursRestants: number | null;
  /** Critère qui déclenche l'alerte (bientot / en_retard). */
  motif: "km" | "date" | "km_et_date" | null;
  /** Aucune réalisation connue (ni km ni date). */
  jamaisRealise: boolean;
}

const versDate = (v: Date | string | null | undefined): Date | null => {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** Jours calendaires entre aujourd'hui et la date (négatif si passée). */
export function joursAvant(date: Date, now: Date = new Date()): number {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const t = new Date(now);
  t.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - t.getTime()) / JOUR_MS);
}

export function ajouterJours(date: Date, jours: number): Date {
  return new Date(date.getTime() + jours * JOUR_MS);
}

/** Le plan a-t-il un critère kilométrique ? */
export function aCritereKm(plan: Pick<PlanPourEcheance, "frequenceKilometrage" | "kilometrageCible">): boolean {
  return (plan.frequenceKilometrage ?? 0) > 0 || plan.kilometrageCible > 0;
}

/** Statut d'échéance d'un plan, calculé à la lecture. */
export function calculerEcheance(
  plan: PlanPourEcheance,
  kilometrageActuel: number,
  seuils: SeuilsMaintenance = SEUILS_DEFAUT,
  now: Date = new Date()
): EcheanceCalculee {
  const critereKm = aCritereKm(plan);
  const dateLimite = versDate(plan.dateLimite);
  const derniereDate = versDate(plan.derniereDate);
  const freqKm = plan.frequenceKilometrage ?? 0;
  const freqJours = plan.frequenceJours ?? 0;
  const jamaisRealise = plan.kilometrageDernier <= 0 && !derniereDate;

  const base: EcheanceCalculee = {
    statut: "a_jour",
    kilometrageCible: critereKm ? plan.kilometrageCible : null,
    kmRestants: critereKm ? plan.kilometrageCible - kilometrageActuel : null,
    dateLimite: dateLimite ? dateLimite.toISOString() : null,
    joursRestants: dateLimite ? joursAvant(dateLimite, now) : null,
    motif: null,
    jamaisRealise,
  };

  if (plan.statut === "realise" || plan.statut === "annule") {
    return { ...base, statut: plan.statut };
  }

  // Plan périodique jamais réalisé : dernière réalisation à saisir plutôt qu'un retard absurde.
  const periodique = freqKm > 0 || freqJours > 0;
  if (periodique && jamaisRealise) {
    const kmDepasse = freqKm > 0 && kilometrageActuel > freqKm;
    const sansReference = freqKm <= 0 && !dateLimite;
    if (kmDepasse || sansReference) {
      return { ...base, statut: "a_renseigner", kmRestants: null };
    }
  }

  const kmRestants = base.kmRestants;
  const jr = base.joursRestants;
  const retardKm = kmRestants !== null && kmRestants <= 0;
  const retardDate = jr !== null && jr < 0;
  if (retardKm || retardDate) {
    return { ...base, statut: "en_retard", motif: retardKm && retardDate ? "km_et_date" : retardKm ? "km" : "date" };
  }

  const intervalleKm = freqKm > 0 ? freqKm : Math.max(0, plan.kilometrageCible - plan.kilometrageDernier);
  const seuilKm = intervalleKm > 0 ? Math.max(1, Math.ceil(intervalleKm * seuils.pct)) : 500;
  const seuilJours = freqJours > 0 ? Math.max(1, Math.ceil(freqJours * seuils.pct)) : seuils.jours;
  const procheKm = kmRestants !== null && kmRestants <= seuilKm;
  const procheDate = jr !== null && jr <= seuilJours;
  if (procheKm || procheDate) {
    return { ...base, statut: "bientot", motif: procheKm && procheDate ? "km_et_date" : procheKm ? "km" : "date" };
  }
  return base;
}

/** Ordre d'urgence pour les tris (le plus urgent d'abord). */
export const ORDRE_ECHEANCE: Record<StatutEcheance, number> = {
  en_retard: 0,
  a_renseigner: 1,
  bientot: 2,
  a_jour: 3,
  realise: 4,
  annule: 5,
};

/**
 * Compatibilité : statut « stocké » d'une tâche active. Les plans actifs sont
 * désormais conservés « planifie » ; le retard est calculé à la lecture.
 */
export function statutMaintenance(
  statut: string,
  kilometrageActuel: number,
  kilometrageCible: number,
  dateLimite: Date | null,
  now: Date = new Date()
): string {
  if (statut !== "planifie" && statut !== "en_retard") return statut;
  const kmAtteint = kilometrageCible > 0 && kilometrageActuel >= kilometrageCible;
  const dateDepassee = !!dateLimite && dateLimite.getTime() < now.getTime();
  return kmAtteint || dateDepassee ? "en_retard" : "planifie";
}

/* --------------------------------------------------------------------------
   Échéances d'un cycle
   -------------------------------------------------------------------------- */

export interface Intervalles {
  frequenceKilometrage: number | null;
  frequenceJours: number | null;
}

/**
 * Échéance d'un cycle à partir de la dernière réalisation.
 * Sans intervalle, on conserve l'échéance fournie (entretien ponctuel).
 */
export function echeanceDuCycle(
  intervalles: Intervalles,
  dernier: { kilometrage: number; date: Date | null },
  ponctuel: { kilometrageCible?: number | null; dateLimite?: Date | null } = {},
  now: Date = new Date()
): { kilometrageCible: number; dateLimite: Date | null } {
  const freqKm = intervalles.frequenceKilometrage ?? 0;
  const freqJours = intervalles.frequenceJours ?? 0;
  const kilometrageCible = freqKm > 0 ? dernier.kilometrage + freqKm : Math.max(0, ponctuel.kilometrageCible ?? 0);
  let dateLimite: Date | null = ponctuel.dateLimite ?? null;
  if (freqJours > 0) {
    // Sans date de dernière réalisation, le décompte part d'aujourd'hui.
    dateLimite = dernier.date ? ajouterJours(dernier.date, freqJours) : (ponctuel.dateLimite ?? ajouterJours(now, freqJours));
  }
  return { kilometrageCible, dateLimite };
}

/* --------------------------------------------------------------------------
   Écritures (reçoivent la transaction)
   -------------------------------------------------------------------------- */

type PlanRow = Prisma.MaintenancePlanifieeGetPayload<object>;

/** Plan de vidange actif d'un camion (le plus récent s'il y en a plusieurs). */
export function planVidangeActif(db: Db, camionId: number) {
  return db.maintenancePlanifiee.findFirst({
    where: { camionId, type: "vidange", statut: { in: [...STATUTS_ACTIFS] } },
    orderBy: { id: "desc" },
  });
}

/**
 * Recopie le plan de vidange actif dans les champs historiques du camion
 * (frequenceVidange, dernierKilometrageVidange, kilometrageProchaineVidange),
 * conservés pour compatibilité. Aucune lecture métier ne doit s'y fier.
 */
export async function synchroniserVidangeCamion(db: Db, camionId: number) {
  const plan = await planVidangeActif(db, camionId);
  if (!plan) return;
  await db.camion.update({
    where: { id: camionId },
    data: {
      frequenceVidange: plan.frequenceKilometrage,
      dernierKilometrageVidange: plan.kilometrageDernier,
      kilometrageProchaineVidange: plan.frequenceKilometrage ? plan.kilometrageCible : null,
    },
  });
}

export interface RealisationInput {
  kilometrage: number;
  date: Date;
  reparationId?: number | null;
}

const fmtDate = (d: Date) =>
  d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });

/**
 * Clôt un plan (statut « realise », avec la trace de la réalisation) et crée le
 * cycle suivant s'il est périodique : dernière réalisation = km et date de la
 * réalisation, échéance = + intervalles. Renvoie le nouveau cycle (ou null).
 */
export async function realiserPlan(db: Db, plan: PlanRow, r: RealisationInput) {
  const trace = `Réalisé le ${fmtDate(r.date)} à ${r.kilometrage.toLocaleString("fr-FR")} km${
    r.reparationId ? ` (réparation #${r.reparationId})` : ""
  }`;
  await db.maintenancePlanifiee.update({
    where: { id: plan.id },
    data: {
      statut: "realise",
      description: plan.description ? `${plan.description}\n${trace}` : trace,
    },
  });

  let suivant: PlanRow | null = null;
  if ((plan.frequenceKilometrage ?? 0) > 0 || (plan.frequenceJours ?? 0) > 0) {
    const ech = echeanceDuCycle(
      { frequenceKilometrage: plan.frequenceKilometrage, frequenceJours: plan.frequenceJours },
      { kilometrage: r.kilometrage, date: r.date }
    );
    suivant = await db.maintenancePlanifiee.create({
      data: {
        camionId: plan.camionId,
        type: plan.type,
        // Les consignes du plan sont reprises, sans les traces des réalisations passées.
        description: (plan.description ?? "").split("\n").filter((l) => !l.startsWith("Réalisé le ")).join("\n") || null,
        frequenceKilometrage: plan.frequenceKilometrage,
        frequenceJours: plan.frequenceJours,
        kilometrageDernier: r.kilometrage,
        derniereDate: r.date,
        kilometrageCible: ech.kilometrageCible,
        dateLimite: ech.dateLimite,
        statut: "planifie",
      },
    });
  }
  if (plan.type === "vidange") await synchroniserVidangeCamion(db, plan.camionId);
  return suivant;
}

export interface PlanVidangeInput {
  frequenceKilometrage?: number | null;
  frequenceJours?: number | null;
  /** Dernière vidange connue (km) ; undefined = inchangée. */
  kilometrageDernier?: number | null;
  /** Date de la dernière vidange ; undefined = inchangée. */
  derniereDate?: Date | null;
}

/**
 * Crée ou met à jour le plan de vidange actif d'un camion depuis la fiche camion,
 * puis synchronise les champs historiques du camion.
 * Sans plan existant, un plan n'est créé que si un intervalle est fourni.
 */
export async function enregistrerPlanVidange(db: Db, camionId: number, input: PlanVidangeInput, kmParDefaut: number) {
  const plan = await planVidangeActif(db, camionId);
  const freqKm = input.frequenceKilometrage !== undefined ? input.frequenceKilometrage : (plan?.frequenceKilometrage ?? null);
  const freqJours = input.frequenceJours !== undefined ? input.frequenceJours : (plan?.frequenceJours ?? null);
  const kmDernier =
    input.kilometrageDernier !== undefined && input.kilometrageDernier !== null
      ? input.kilometrageDernier
      : (plan?.kilometrageDernier ?? kmParDefaut);
  const derniereDate = input.derniereDate !== undefined ? input.derniereDate : (plan?.derniereDate ?? null);

  if (!plan && !(freqKm && freqKm > 0) && !(freqJours && freqJours > 0)) return null;

  const ech = echeanceDuCycle(
    { frequenceKilometrage: freqKm, frequenceJours: freqJours },
    { kilometrage: kmDernier, date: derniereDate },
    { kilometrageCible: plan?.kilometrageCible ?? null, dateLimite: plan?.dateLimite ?? null }
  );
  const data = {
    frequenceKilometrage: freqKm,
    frequenceJours: freqJours,
    kilometrageDernier: kmDernier,
    derniereDate,
    kilometrageCible: ech.kilometrageCible,
    dateLimite: ech.dateLimite,
  };
  const saved = plan
    ? await db.maintenancePlanifiee.update({ where: { id: plan.id }, data: { ...data, statut: "planifie" } })
    : await db.maintenancePlanifiee.create({
        data: { ...data, camionId, type: "vidange", description: "Vidange moteur", statut: "planifie" },
      });
  await synchroniserVidangeCamion(db, camionId);
  return saved;
}

/** Résumé d'un plan pour les réponses API (liste et fiche camion). */
export function resumePlan(
  plan: PlanRow,
  kilometrageActuel: number,
  seuils: SeuilsMaintenance,
  now: Date = new Date()
) {
  return {
    id: plan.id,
    type: plan.type,
    frequenceKilometrage: plan.frequenceKilometrage,
    frequenceJours: plan.frequenceJours,
    kilometrageDernier: plan.kilometrageDernier,
    derniereDate: plan.derniereDate ? plan.derniereDate.toISOString() : null,
    kilometrageCible: plan.kilometrageCible,
    dateLimite: plan.dateLimite ? plan.dateLimite.toISOString() : null,
    statut: plan.statut,
    echeance: calculerEcheance(plan, kilometrageActuel, seuils, now),
  };
}
export type ResumePlan = ReturnType<typeof resumePlan>;
