/**
 * GET /api/dashboard — indicateurs clés pour le responsable logistique.
 * Accès : tout utilisateur connecté (lecture). ~14 requêtes exécutées en parallèle.
 * Montants en F CFA ; dates en ISO 8601 ; mois calendaire courant (heure serveur).
 *
 * Forme de la réponse :
 * {
 *   genereLe: string,                       // ISO
 *   periode: { debutMois: string, debutMoisSuivant: string, debutMoisPrecedent: string },
 *   camions: {
 *     total: number,
 *     parStatut: Record<string, number>     // ex. { en_service: 8, en_mission: 2, en_attente: 0, en_panne: 1, hors_service: 0 }
 *   },
 *   voyages: {
 *     enCours: number,
 *     enCoursListe: Array<{ id, numeroVoyage, destination, dateDebut, kilometrageDepart,
 *                           camion: { id, immatriculation }, chauffeur: { id, nom, prenom } | null }>,
 *     ceMois: number,                       // voyages démarrés ce mois
 *     cloturesCeMois: number,               // voyages clôturés ce mois
 *     kmCeMois: number                      // km parcourus (voyages clôturés ce mois)
 *   },
 *   carburant: {
 *     depensesCeMois: number,               // DEPENSE + COMPLEMENT + AJUSTEMENT (hors prévisions)
 *     depensesMoisPrecedent: number,
 *     variationPct: number | null,          // null si mois précédent = 0
 *     litresCeMois: number
 *   },
 *   reparations: { depensesCeMois: number, nombreCeMois: number },   // hors réparations annulées
 *   echeances: {
 *     seuilJours: 30,
 *     total: number,
 *     expirees: number,
 *     items: Array<{
 *       type: "assurance" | "visite_technique" | "carte_grise" | "cnib" | "document",
 *       entiteType: "CAMION" | "CHAUFFEUR" | "VOYAGE" | "GLOBAL",
 *       entiteId: number | null,
 *       libelle: string,                    // ex. "Assurance — 7727 G8 03"
 *       date: string,                       // ISO
 *       joursRestants: number,              // négatif si expiré
 *       expire: boolean,
 *       documentId?: number,
 *       documentType?: string
 *     }>                                    // triés par date croissante (expirés d'abord)
 *   },
 *   signalements: { ouverts, critiques, items: Array<{ id, titre, gravite, statut, dateSignalement, camion: { id, immatriculation } }> },
 *   maintenance: {
 *     total: number,
 *     enRetard: number,
 *     items: Array<{
 *       id: number,                         // plan d'entretien (source unique, vidanges comprises)
 *       source: "planifiee",
 *       statutEcheance: "en_retard" | "bientot",
 *       camionId: number, immatriculation: string, type: string, statut: string,
 *       kilometrageActuel: number, kilometrageCible: number, kmRestants: number,
 *       dateLimite: string | null, joursRestants: number | null,
 *       motif: "km" | "date" | "km_et_date"
 *     }>,
 *     aRenseigner: number,                  // plans périodiques dont la dernière réalisation est à saisir
 *     aRenseignerItems: Array<{ id, camionId, immatriculation, type }>
 *   },
 *   budget: {
 *     annee: number,
 *     budgetGlobal: number,                 // paramètre budget_annuel_global (0 si absent)
 *     dotationTotale: number,
 *     consommeTotal: number,
 *     restantTotal: number,
 *     parCamion: Array<{ camionId, immatriculation, dotation: number, consomme: number,
 *                        restant: number, pourcentage: number | null, alerte: boolean }>
 *   }
 * }
 */
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, requireAuth } from "@/lib/api";
import { calculerAlerteBudget } from "@/lib/budget";
import { MOUVEMENTS_REELS, getBudgetsConsommesFlotte } from "@/lib/budget-server";
import { ORDRE_ECHEANCE, STATUTS_ACTIFS, calculerEcheance, seuilsDepuisParametre, type StatutEcheance } from "@/lib/maintenance";

export const dynamic = "force-dynamic";

const SEUIL_JOURS = 30;
const JOUR_MS = 24 * 3600 * 1000;

type Echeance = {
  type: "assurance" | "visite_technique" | "carte_grise" | "cnib" | "document";
  entiteType: "CAMION" | "CHAUFFEUR" | "VOYAGE" | "GLOBAL";
  entiteId: number | null;
  libelle: string;
  date: string;
  joursRestants: number;
  expire: boolean;
  documentId?: number;
  documentType?: string;
};

type MaintenanceDue = {
  id: number;
  source: "planifiee";
  statutEcheance: StatutEcheance;
  camionId: number;
  immatriculation: string;
  type: string;
  statut: string;
  kilometrageActuel: number;
  kilometrageCible: number;
  kmRestants: number;
  dateLimite: string | null;
  joursRestants: number | null;
  motif: "km" | "date" | "km_et_date";
};

export async function GET() {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const now = new Date();
    const annee = now.getFullYear();
    const debutMois = new Date(annee, now.getMonth(), 1);
    const debutMoisSuivant = new Date(annee, now.getMonth() + 1, 1);
    const debutMoisPrecedent = new Date(annee, now.getMonth() - 1, 1);
    const limiteEcheance = new Date(now.getTime() + SEUIL_JOURS * JOUR_MS);
    const moisCourant = { gte: debutMois, lt: debutMoisSuivant };

    const [
      camions,
      voyagesEnCours,
      voyagesCeMois,
      voyagesClotures,
      fuelCeMois,
      fuelMoisPrecedent,
      reparationsCeMois,
      chauffeursCnib,
      documentsExp,
      maintenances,
      budgets,
      parametres,
    ] = await Promise.all([
      prisma.camion.findMany({
        select: {
          id: true,
          immatriculation: true,
          statut: true,
          kilometrageActuel: true,
          dotationAnnuelle: true,
          echeanceAssurance: true,
          prochaineVisite: true,
          dateExpirationCarteGrise: true,
        },
        orderBy: { immatriculation: "asc" },
      }),
      prisma.voyage.findMany({
        where: { statut: "EN_COURS" },
        select: {
          id: true,
          numeroVoyage: true,
          destination: true,
          dateDebut: true,
          kilometrageDepart: true,
          camion: { select: { id: true, immatriculation: true } },
          chauffeur: { select: { id: true, nom: true, prenom: true } },
        },
        orderBy: { dateDebut: "asc" },
      }),
      prisma.voyage.count({ where: { dateDebut: moisCourant } }),
      prisma.voyage.findMany({
        where: { statut: "CLOTURE", dateFin: moisCourant },
        select: { kilometrageDepart: true, kilometrageArrivee: true },
      }),
      prisma.mouvementCarburant.aggregate({
        where: { dateOperation: moisCourant, typeOperation: { in: [...MOUVEMENTS_REELS] } },
        _sum: { montant: true, litres: true },
      }),
      prisma.mouvementCarburant.aggregate({
        where: {
          dateOperation: { gte: debutMoisPrecedent, lt: debutMois },
          typeOperation: { in: [...MOUVEMENTS_REELS] },
        },
        _sum: { montant: true },
      }),
      prisma.reparation.aggregate({
        where: { date: moisCourant, statut: { notIn: ["annulee", "annule"] } },
        _sum: { cout: true },
        _count: { _all: true },
      }),
      prisma.chauffeur.findMany({
        where: { statut: "actif", dateExpirationCnib: { not: null, lte: limiteEcheance } },
        select: { id: true, nom: true, prenom: true, dateExpirationCnib: true },
      }),
      prisma.document.findMany({
        where: { statut: "actif", dateExpiration: { not: null, lte: limiteEcheance } },
        select: { id: true, nom: true, type: true, entiteType: true, entiteId: true, dateExpiration: true },
      }),
      prisma.maintenancePlanifiee.findMany({
        where: { statut: { in: [...STATUTS_ACTIFS] } },
        select: {
          id: true,
          camionId: true,
          type: true,
          statut: true,
          kilometrageCible: true,
          kilometrageDernier: true,
          frequenceKilometrage: true,
          frequenceJours: true,
          derniereDate: true,
          dateLimite: true,
        },
      }),
      getBudgetsConsommesFlotte(annee),
      prisma.parametreGlobal.findMany({
        where: { cle: { in: ["budget_annuel_global", "alerts_vidange_seuil_pct"] } },
      }),
    ]);

    const param = new Map(parametres.map((p) => [p.cle, p.valeur]));
    const camionsParId = new Map(camions.map((c) => [c.id, c]));
    const jours = (d: Date) => Math.ceil((d.getTime() - now.getTime()) / JOUR_MS);

    // --- Camions par statut ---
    const parStatut: Record<string, number> = {
      en_service: 0,
      en_mission: 0,
      en_attente: 0,
      en_panne: 0,
      hors_service: 0,
    };
    for (const c of camions) parStatut[c.statut] = (parStatut[c.statut] || 0) + 1;

    // --- Voyages ---
    const kmCeMois = voyagesClotures.reduce((s, v) => {
      const km = (v.kilometrageArrivee ?? v.kilometrageDepart) - v.kilometrageDepart;
      return s + (km > 0 ? km : 0);
    }, 0);

    // --- Carburant ---
    const depensesCeMois = fuelCeMois._sum.montant || 0;
    const depensesMoisPrecedent = fuelMoisPrecedent._sum.montant || 0;
    const variationPct =
      depensesMoisPrecedent > 0
        ? Math.round(((depensesCeMois - depensesMoisPrecedent) / depensesMoisPrecedent) * 1000) / 10
        : null;

    // --- Échéances (30 jours + déjà expirées) ---
    const echeances: Echeance[] = [];
    const ajouter = (e: Omit<Echeance, "joursRestants" | "expire" | "date"> & { d: Date }) => {
      const j = jours(e.d);
      const { d, ...rest } = e;
      echeances.push({ ...rest, date: d.toISOString(), joursRestants: j, expire: j < 0 });
    };
    for (const c of camions) {
      if (c.statut === "hors_service") continue;
      if (c.echeanceAssurance && c.echeanceAssurance <= limiteEcheance)
        ajouter({ type: "assurance", entiteType: "CAMION", entiteId: c.id, libelle: `Assurance — ${c.immatriculation}`, d: c.echeanceAssurance });
      if (c.prochaineVisite && c.prochaineVisite <= limiteEcheance)
        ajouter({ type: "visite_technique", entiteType: "CAMION", entiteId: c.id, libelle: `Visite technique — ${c.immatriculation}`, d: c.prochaineVisite });
      if (c.dateExpirationCarteGrise && c.dateExpirationCarteGrise <= limiteEcheance)
        ajouter({ type: "carte_grise", entiteType: "CAMION", entiteId: c.id, libelle: `Carte grise — ${c.immatriculation}`, d: c.dateExpirationCarteGrise });
    }
    for (const ch of chauffeursCnib) {
      if (ch.dateExpirationCnib)
        ajouter({ type: "cnib", entiteType: "CHAUFFEUR", entiteId: ch.id, libelle: `CNIB — ${`${ch.prenom ?? ""} ${ch.nom}`.trim()}`, d: ch.dateExpirationCnib });
    }
    for (const doc of documentsExp) {
      if (!doc.dateExpiration) continue;
      const cible =
        doc.entiteType === "CAMION" && doc.entiteId
          ? camionsParId.get(doc.entiteId)?.immatriculation
          : null;
      ajouter({
        type: "document",
        entiteType: (["CAMION", "CHAUFFEUR", "VOYAGE"].includes(doc.entiteType) ? doc.entiteType : "GLOBAL") as Echeance["entiteType"],
        entiteId: doc.entiteId,
        libelle: cible ? `${doc.nom} — ${cible}` : doc.nom,
        d: doc.dateExpiration,
        documentId: doc.id,
        documentType: doc.type,
      });
    }
    echeances.sort((a, b) => a.date.localeCompare(b.date));

    // --- Maintenance due : plan d'entretien uniquement (vidanges comprises) ---
    // Statut calculé par calculerEcheance (même règle que /api/alertes et la fiche camion).
    const seuils = seuilsDepuisParametre(param.get("alerts_vidange_seuil_pct"));
    const maint: MaintenanceDue[] = [];
    const aRenseigner: { id: number; camionId: number; immatriculation: string; type: string }[] = [];
    for (const m of maintenances) {
      const c = camionsParId.get(m.camionId);
      if (!c || c.statut === "hors_service") continue;
      const e = calculerEcheance(m, c.kilometrageActuel, seuils, now);
      if (e.statut === "a_renseigner") {
        aRenseigner.push({ id: m.id, camionId: c.id, immatriculation: c.immatriculation, type: m.type });
        continue;
      }
      if (e.statut !== "en_retard" && e.statut !== "bientot") continue;
      maint.push({
        id: m.id,
        source: "planifiee",
        statutEcheance: e.statut,
        camionId: c.id,
        immatriculation: c.immatriculation,
        type: m.type,
        statut: e.statut === "en_retard" ? "en_retard" : "planifie",
        kilometrageActuel: c.kilometrageActuel,
        // Plan à la date seulement : pas d'échéance kilométrique (affiché comme compteur atteint).
        kilometrageCible: e.kilometrageCible ?? c.kilometrageActuel,
        kmRestants: e.kmRestants ?? 0,
        dateLimite: e.dateLimite,
        joursRestants: e.joursRestants,
        motif: e.motif ?? "km",
      });
    }
    maint.sort(
      (a, b) =>
        ORDRE_ECHEANCE[a.statutEcheance] - ORDRE_ECHEANCE[b.statutEcheance] || a.kmRestants - b.kmRestants
    );

    // --- Budget par camion (année civile) ---
    const parCamion = camions.map((c) => {
      const dotation = c.dotationAnnuelle || 0;
      const consomme = budgets.get(c.id) || 0;
      return {
        camionId: c.id,
        immatriculation: c.immatriculation,
        dotation,
        consomme,
        restant: dotation - consomme,
        pourcentage: dotation > 0 ? Math.round((consomme / dotation) * 1000) / 10 : null,
        alerte: calculerAlerteBudget(consomme, dotation),
      };
    });
    const dotationTotale = parCamion.reduce((s, c) => s + c.dotation, 0);
    const consommeTotal = parCamion.reduce((s, c) => s + c.consomme, 0);
    const budgetGlobal = Number(param.get("budget_annuel_global")) || 0;

    // Défauts ouverts (chaîne contrôle → signalement → réparation).
    const ORDRE_GRAVITE: Record<string, number> = { critique: 0, majeure: 1, mineure: 2 };
    const signalementsOuverts = await prisma.signalement.findMany({
      where: { statut: { in: ["ouvert", "en_cours"] } },
      select: {
        id: true,
        titre: true,
        gravite: true,
        statut: true,
        dateSignalement: true,
        camion: { select: { id: true, immatriculation: true } },
      },
      orderBy: { dateSignalement: "desc" },
      take: 200,
    });
    signalementsOuverts.sort(
      (x, y) => (ORDRE_GRAVITE[x.gravite] ?? 3) - (ORDRE_GRAVITE[y.gravite] ?? 3)
    );

    return NextResponse.json(
      {
        genereLe: now.toISOString(),
        signalements: {
          ouverts: signalementsOuverts.length,
          critiques: signalementsOuverts.filter((x) => x.gravite === "critique").length,
          items: signalementsOuverts.slice(0, 8),
        },
        periode: {
          debutMois: debutMois.toISOString(),
          debutMoisSuivant: debutMoisSuivant.toISOString(),
          debutMoisPrecedent: debutMoisPrecedent.toISOString(),
        },
        camions: { total: camions.length, parStatut },
        voyages: {
          enCours: voyagesEnCours.length,
          enCoursListe: voyagesEnCours,
          ceMois: voyagesCeMois,
          cloturesCeMois: voyagesClotures.length,
          kmCeMois,
        },
        carburant: {
          depensesCeMois,
          depensesMoisPrecedent,
          variationPct,
          litresCeMois: fuelCeMois._sum.litres || 0,
        },
        reparations: {
          depensesCeMois: reparationsCeMois._sum.cout || 0,
          nombreCeMois: reparationsCeMois._count._all,
        },
        echeances: {
          seuilJours: SEUIL_JOURS,
          total: echeances.length,
          expirees: echeances.filter((e) => e.expire).length,
          items: echeances,
        },
        maintenance: {
          total: maint.length,
          enRetard: maint.filter((m) => m.statut === "en_retard").length,
          items: maint,
          aRenseigner: aRenseigner.length,
          aRenseignerItems: aRenseigner,
        },
        budget: {
          annee,
          budgetGlobal,
          dotationTotale,
          consommeTotal,
          restantTotal: dotationTotale - consommeTotal,
          parCamion,
        },
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    return handleApiError(error, "GET /api/dashboard", "Erreur lors du chargement du tableau de bord");
  }
}
