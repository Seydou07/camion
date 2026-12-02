/**
 * Contrôles et signalements côté serveur.
 *
 *  - `lireInspectionPayload` valide une check-list envoyée par le client ;
 *  - `creerInspection` enregistre le contrôle et crée un signalement par
 *    point en défaut (dans la transaction de l'appelant) ;
 *  - `resoudreSignalementsReparation` passe à « résolu » les signalements
 *    liés à une réparation terminée.
 *
 * Toutes les fonctions prennent un client de transaction : le contrôle, ses
 * signalements et l'opération métier (départ, clôture) sont tout ou rien.
 */
import type { Prisma } from "@prisma/client";
import { ApiError, optString } from "./api";
import { enregistrerReleve } from "./compteur";
import {
  CHECKLIST_STANDARD,
  LIBELLES_TYPE_INSPECTION,
  RESULTATS_POINT,
  estGravite,
  graviteMax,
  pointControle,
  type Gravite,
  type ResultatControle,
  type ResultatPoint,
  type TypeInspection,
} from "./inspection";

type Db = Prisma.TransactionClient;

/** Champs renvoyés pour un contrôle (listes et fiches). */
export const INSPECTION_SELECT = {
  id: true,
  camionId: true,
  voyageId: true,
  chauffeurId: true,
  type: true,
  date: true,
  kilometrage: true,
  resultats: true,
  conforme: true,
  notes: true,
  createdAt: true,
  camion: { select: { id: true, immatriculation: true } },
  voyage: { select: { id: true, numeroVoyage: true } },
  chauffeur: { select: { id: true, nom: true, prenom: true } },
  signalements: {
    select: { id: true, titre: true, gravite: true, statut: true },
    orderBy: { id: "asc" },
  },
} satisfies Prisma.InspectionSelect;

/** Champs renvoyés pour un signalement (listes). */
export const SIGNALEMENT_INCLUDE = {
  camion: { select: { id: true, immatriculation: true, marque: true, modele: true, statut: true, kilometrageActuel: true } },
  voyage: { select: { id: true, numeroVoyage: true, destination: true } },
  chauffeur: { select: { id: true, nom: true, prenom: true } },
  inspection: { select: { id: true, type: true, date: true } },
  reparation: { select: { id: true, type: true, garage: true, statut: true, date: true, dateFin: true, cout: true } },
} satisfies Prisma.SignalementInclude;

/** Statuts d'un signalement encore à traiter. */
export const STATUTS_ACTIFS = ["ouvert", "en_cours"];

/* ==========================================================================
   Validation d'une check-list
   ========================================================================== */

export interface InspectionLue {
  resultats: ResultatControle[];
  notes: string | null;
}

/**
 * Valide `{ resultats: [{ code, resultat, commentaire?, gravite? }], notes? }`.
 * Les codes doivent appartenir à la check-list standard ; le libellé est
 * toujours repris du référentiel (jamais du client). Renvoie null si absent.
 */
export function lireInspectionPayload(raw: unknown, label = "Contrôle"): InspectionLue | null {
  if (raw === undefined || raw === null || raw === false) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) throw new ApiError(`${label} : format invalide`);
  const body = raw as Record<string, unknown>;
  if (!Array.isArray(body.resultats) || body.resultats.length === 0) {
    throw new ApiError(`${label} : aucun point renseigné`);
  }
  if (body.resultats.length > CHECKLIST_STANDARD.length) throw new ApiError(`${label} : trop de points`);

  const vus = new Set<string>();
  const resultats = body.resultats.map((r): ResultatControle => {
    const ligne = (r ?? {}) as Record<string, unknown>;
    const code = typeof ligne.code === "string" ? ligne.code : "";
    const point = pointControle(code);
    if (!point) throw new ApiError(`${label} : point de contrôle inconnu (${code.slice(0, 40)})`);
    if (vus.has(code)) throw new ApiError(`${label} : point « ${point.libelle} » en double`);
    vus.add(code);
    if (!(RESULTATS_POINT as readonly string[]).includes(String(ligne.resultat))) {
      throw new ApiError(`${label} : résultat invalide pour « ${point.libelle} » (ok, defaut ou na)`);
    }
    const resultat = ligne.resultat as ResultatPoint;
    if (ligne.gravite !== undefined && ligne.gravite !== null && !estGravite(ligne.gravite)) {
      throw new ApiError(`${label} : gravité invalide pour « ${point.libelle} »`);
    }
    return {
      code,
      libelle: point.libelle,
      resultat,
      commentaire: optString(ligne.commentaire, 1000),
      gravite: resultat === "defaut" ? ((ligne.gravite as Gravite | undefined) ?? point.gravite) : null,
    };
  });

  return { resultats, notes: optString(body.notes, 2000) };
}

/** Défauts critiques d'une check-list validée. */
export function defautsCritiques(inspection: InspectionLue | null): ResultatControle[] {
  return (inspection?.resultats ?? []).filter((r) => r.resultat === "defaut" && r.gravite === "critique");
}

/* ==========================================================================
   Création d'un contrôle et de ses signalements
   ========================================================================== */

export interface CreerInspectionOptions {
  camionId: number;
  type: TypeInspection;
  inspection: InspectionLue;
  voyageId?: number | null;
  /** Numéro de voyage, pour la description des signalements. */
  numeroVoyage?: string | null;
  chauffeurId?: number | null;
  date?: Date | null;
  kilometrage?: number | null;
  utilisateurId?: number | null;
  /**
   * Historise le kilométrage dans le compteur (source « inspection »).
   * Faux quand le relevé est déjà fait par l'opération (départ / arrivée de voyage).
   */
  enregistrerCompteur?: boolean;
}

export interface SignalementCree {
  id: number;
  titre: string;
  gravite: string;
  /** Faux si un signalement ouvert existait déjà pour ce défaut (mis à jour). */
  nouveau: boolean;
}

/**
 * Enregistre le contrôle puis, pour chaque point en défaut, un signalement
 * (source « inspection »). Un défaut déjà signalé et non résolu sur le même
 * camion n'est pas dupliqué : le signalement existant est complété (gravité
 * relevée au besoin, nouvelle constatation ajoutée à la description).
 */
export async function creerInspection(db: Db, opts: CreerInspectionOptions) {
  const date = opts.date ?? new Date();
  const defauts = opts.inspection.resultats.filter((r) => r.resultat === "defaut");

  const inspection = await db.inspection.create({
    data: {
      camionId: opts.camionId,
      voyageId: opts.voyageId ?? null,
      chauffeurId: opts.chauffeurId ?? null,
      type: opts.type,
      date,
      kilometrage: opts.kilometrage && opts.kilometrage > 0 ? Math.round(opts.kilometrage) : null,
      resultats: opts.inspection.resultats as unknown as Prisma.InputJsonValue,
      conforme: defauts.length === 0,
      notes: opts.inspection.notes,
      utilisateurId: opts.utilisateurId ?? null,
    },
  });

  if (opts.enregistrerCompteur !== false && opts.kilometrage) {
    await enregistrerReleve(db, {
      camionId: opts.camionId,
      kilometrage: opts.kilometrage,
      source: "inspection",
      sourceId: inspection.id,
      date,
      utilisateurId: opts.utilisateurId ?? null,
    });
  }

  const contexte = `${LIBELLES_TYPE_INSPECTION[opts.type]}${opts.numeroVoyage ? ` du voyage ${opts.numeroVoyage}` : ""} le ${date.toLocaleDateString("fr-FR")}`;
  const signalements: SignalementCree[] = [];

  for (const d of defauts) {
    const point = pointControle(d.code)!;
    const gravite: Gravite = d.gravite ?? point.gravite;
    const constat = `Relevé au ${contexte.charAt(0).toLowerCase()}${contexte.slice(1)}${d.commentaire ? ` : ${d.commentaire}` : "."}`;

    const existant = await db.signalement.findFirst({
      where: { camionId: opts.camionId, titre: point.libelle, statut: { in: STATUTS_ACTIFS } },
      orderBy: { dateSignalement: "desc" },
    });

    if (existant) {
      const g = estGravite(existant.gravite) ? graviteMax(existant.gravite, gravite) : gravite;
      await db.signalement.update({
        where: { id: existant.id },
        data: {
          gravite: g,
          description: [existant.description, `Constaté à nouveau. ${constat}`].filter(Boolean).join("\n").slice(0, 5000),
          kilometrage: inspection.kilometrage ?? existant.kilometrage,
        },
      });
      signalements.push({ id: existant.id, titre: point.libelle, gravite: g, nouveau: false });
      continue;
    }

    const s = await db.signalement.create({
      data: {
        camionId: opts.camionId,
        voyageId: opts.voyageId ?? null,
        inspectionId: inspection.id,
        chauffeurId: opts.chauffeurId ?? null,
        titre: point.libelle,
        description: constat,
        categorie: point.categorie,
        gravite,
        statut: "ouvert",
        source: "inspection",
        kilometrage: inspection.kilometrage,
        dateSignalement: date,
        utilisateurId: opts.utilisateurId ?? null,
      },
    });
    signalements.push({ id: s.id, titre: s.titre, gravite: s.gravite, nouveau: true });
  }

  return { inspection, signalements };
}

/* ==========================================================================
   Réparations liées
   ========================================================================== */

/**
 * Une réparation passe « terminée » : ses signalements encore actifs passent
 * « résolu » (date = fin de la réparation, sinon maintenant).
 * À appeler dans la transaction qui modifie la réparation.
 */
export async function resoudreSignalementsReparation(db: Db, reparationId: number) {
  const reparation = await db.reparation.findUnique({
    where: { id: reparationId },
    select: { id: true, statut: true, dateFin: true, type: true, garage: true },
  });
  if (!reparation || reparation.statut !== "terminee") return 0;
  const { count } = await db.signalement.updateMany({
    where: { reparationId, statut: { in: STATUTS_ACTIFS } },
    data: {
      statut: "resolu",
      dateResolution: reparation.dateFin ?? new Date(),
      noteResolution: `Réparation terminée (${reparation.garage || reparation.type}).`,
    },
  });
  return count;
}

/**
 * Une réparation est annulée ou supprimée : ses signalements non résolus
 * redeviennent « ouvert » (le défaut n'a pas été corrigé).
 */
export async function libererSignalementsReparation(db: Db, reparationId: number) {
  const { count } = await db.signalement.updateMany({
    where: { reparationId, statut: "en_cours" },
    data: { statut: "ouvert", reparationId: null },
  });
  return count;
}
