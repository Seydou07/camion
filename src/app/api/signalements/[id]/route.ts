import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import {
  ApiError,
  STATUTS_REPARATION_ANNULEE,
  handleApiError,
  optEnum,
  optId,
  optString,
  parseId,
  readJsonObject,
  requireAuth,
  requireWrite,
} from "@/lib/api";
import {
  GRAVITE_INFO,
  SOURCE_SIGNALEMENT_LABELS,
  STATUT_SIGNALEMENT_INFO,
  STATUTS_SIGNALEMENT,
  GRAVITES,
  LIBELLES_TYPE_INSPECTION,
  type Gravite,
  type SourceSignalement,
  type StatutSignalement,
  type TypeInspection,
} from "@/lib/inspection";
import { SIGNALEMENT_INCLUDE } from "@/lib/signalements";
import { nomComplet } from "@/lib/format";
import { REPARATION_STATUTS, statusOf } from "@/lib/labels";

export const dynamic = "force-dynamic";

/** Transitions autorisées (une réouverture est toujours possible). */
const TRANSITIONS: Record<StatutSignalement, StatutSignalement[]> = {
  ouvert: ["en_cours", "resolu", "ignore"],
  en_cours: ["ouvert", "resolu", "ignore"],
  resolu: ["ouvert"],
  ignore: ["ouvert"],
};

const libStatut = (s: string) => STATUT_SIGNALEMENT_INFO[s as StatutSignalement]?.label ?? s;
const libGravite = (g: string) => GRAVITE_INFO[g as Gravite]?.label ?? g;

interface EvenementSignalement {
  date: string;
  titre: string;
  detail?: string | null;
  auteur?: string | null;
  tone: "neutral" | "success" | "warning" | "danger" | "info";
}

// GET /api/signalements/[id] — fiche détaillée et chronologie du signalement.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;
    const { id: idParam } = await params;
    const id = parseId(idParam);

    const signalement = await prisma.signalement.findUnique({
      where: { id },
      include: {
        ...SIGNALEMENT_INCLUDE,
        inspection: { select: { id: true, type: true, date: true, kilometrage: true, conforme: true } },
      },
    });
    if (!signalement) return NextResponse.json({ error: "Signalement introuvable" }, { status: 404 });

    const [journal, auteurCreation] = await Promise.all([
      prisma.historyLog.findMany({
        where: { entity: "signalement", entityId: id, action: "update" },
        include: { user: { select: { name: true } } },
        orderBy: { createdAt: "asc" },
        take: 200,
      }),
      signalement.utilisateurId
        ? prisma.user.findUnique({ where: { id: signalement.utilisateurId }, select: { name: true } })
        : null,
    ]);

    const evenements: EvenementSignalement[] = [];
    const origine =
      signalement.inspection
        ? `${LIBELLES_TYPE_INSPECTION[signalement.inspection.type as TypeInspection] ?? "Contrôle"}${signalement.voyage ? ` · voyage ${signalement.voyage.numeroVoyage}` : ""}`
        : `Source : ${SOURCE_SIGNALEMENT_LABELS[signalement.source as SourceSignalement] ?? signalement.source}${signalement.voyage ? ` · voyage ${signalement.voyage.numeroVoyage}` : ""}`;
    evenements.push({
      date: signalement.dateSignalement.toISOString(),
      titre: `Signalé (${libGravite(signalement.gravite).toLowerCase()})`,
      detail: [origine, signalement.chauffeur ? `par ${nomComplet(signalement.chauffeur.prenom, signalement.chauffeur.nom)}` : null]
        .filter(Boolean)
        .join(" "),
      auteur: auteurCreation?.name ?? null,
      tone: signalement.gravite === "critique" ? "danger" : "warning",
    });
    if (signalement.reparation) {
      evenements.push({
        date: signalement.reparation.date.toISOString(),
        titre: "Réparation enregistrée",
        detail: `${signalement.reparation.garage || signalement.reparation.type} · ${(statusOf(REPARATION_STATUTS, signalement.reparation.statut).label).toLowerCase()}`,
        tone: "info",
      });
    }
    for (const log of journal) {
      evenements.push({
        date: log.createdAt.toISOString(),
        titre: "Mise à jour",
        detail: log.details?.startsWith(`${signalement.titre} — `)
          ? log.details.slice(signalement.titre.length + 3)
          : log.details,
        auteur: log.user?.name ?? null,
        tone: /Résolu/.test(log.details ?? "") ? "success" : "neutral",
      });
    }
    // Résolution automatique (réparation terminée) : aucune entrée de journal à cette date.
    if (signalement.dateResolution) {
      const t = signalement.dateResolution.getTime();
      const journalise = journal.some((l) => Math.abs(l.createdAt.getTime() - t) < 10_000);
      if (!journalise) {
        evenements.push({
          date: signalement.dateResolution.toISOString(),
          titre: signalement.statut === "ignore" ? "Classé sans suite" : "Résolu",
          detail: signalement.noteResolution,
          tone: signalement.statut === "ignore" ? "neutral" : "success",
        });
      }
    }
    evenements.sort((a, b) => a.date.localeCompare(b.date));

    return NextResponse.json({ ...signalement, chronologie: evenements });
  } catch (error) {
    return handleApiError(error, "GET /api/signalements/[id]", "Erreur lors de la récupération du signalement");
  }
}

/**
 * PATCH /api/signalements/[id]
 *  { statut?, motif?, note?, gravite?, reparationId?, immobiliser? }
 *  - statut : ouvert → en_cours → resolu, ou ignore (motif obligatoire) ; réouverture possible ;
 *  - reparationId : lie une réparation du même camion (en_cours, ou resolu si elle est terminée) ;
 *    null délie (le signalement redevient ouvert) ;
 *  - immobiliser : passe le camion « en panne » (action explicite).
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;
    const { id: idParam } = await params;
    const id = parseId(idParam);
    const body = await readJsonObject(request);

    const statutDemande = optEnum(body.statut, STATUTS_SIGNALEMENT, "Statut");
    const gravite = optEnum(body.gravite, GRAVITES, "Gravité");
    const note = optString(body.note ?? body.motif, 2000);
    const changeReparation = body.reparationId !== undefined;
    const reparationId = changeReparation ? optId(body.reparationId, "Réparation") : null;
    const immobiliser = body.immobiliser === true;

    const { signalement, changements } = await prisma.$transaction(async (tx) => {
      const existant = await tx.signalement.findUnique({ where: { id } });
      if (!existant) throw new ApiError("Signalement introuvable", 404);

      const data: Prisma.SignalementUncheckedUpdateInput = {};
      const changements: string[] = [];
      let statut = existant.statut as StatutSignalement;

      if (changeReparation && reparationId !== existant.reparationId) {
        if (reparationId) {
          const rep = await tx.reparation.findUnique({
            where: { id: reparationId },
            select: { id: true, camionId: true, statut: true, dateFin: true, type: true, garage: true },
          });
          if (!rep) throw new ApiError("Réparation introuvable", 404);
          if (rep.camionId !== existant.camionId) throw new ApiError("Cette réparation concerne un autre camion");
          if (STATUTS_REPARATION_ANNULEE.includes(rep.statut)) throw new ApiError("Cette réparation est annulée");
          data.reparationId = rep.id;
          changements.push(`Réparation liée : ${rep.garage || rep.type}`);
          if (rep.statut === "terminee") {
            statut = "resolu";
            data.dateResolution = rep.dateFin ?? new Date();
            data.noteResolution = note ?? `Réparation terminée (${rep.garage || rep.type}).`;
          } else if (statut === "ouvert" || statut === "resolu" || statut === "ignore") {
            statut = "en_cours";
            data.dateResolution = null;
          }
        } else {
          data.reparationId = null;
          changements.push("Réparation déliée");
          if (statut === "en_cours") statut = "ouvert";
        }
      }

      if (statutDemande && statutDemande !== statut) {
        const avant = statut;
        if (!changeReparation && !TRANSITIONS[avant].includes(statutDemande)) {
          throw new ApiError(`Passage impossible de « ${libStatut(avant)} » à « ${libStatut(statutDemande)} »`, 409);
        }
        if (statutDemande === "ignore" && !note) {
          throw new ApiError("Indiquez le motif pour classer ce signalement sans suite");
        }
        statut = statutDemande;
        if (statut === "resolu" || statut === "ignore") {
          data.dateResolution = new Date();
          data.noteResolution = note;
        } else {
          data.dateResolution = null;
          data.noteResolution = null;
        }
      }
      if (statut !== existant.statut) {
        data.statut = statut;
        changements.unshift(`Statut : ${libStatut(existant.statut)} → ${libStatut(statut)}`);
        if (note && (statut === "resolu" || statut === "ignore")) changements.push(`${statut === "ignore" ? "Motif" : "Note"} : ${note}`);
      } else if (note) {
        changements.push(`Note : ${note}`);
      }

      if (gravite && gravite !== existant.gravite) {
        data.gravite = gravite;
        changements.push(`Gravité : ${libGravite(existant.gravite)} → ${libGravite(gravite)}`);
      }

      if (immobiliser) {
        await tx.camion.update({ where: { id: existant.camionId }, data: { statut: "en_panne" } });
        changements.push("Camion immobilisé (en panne)");
      }

      if (changements.length === 0) throw new ApiError("Aucune modification");

      const signalement = await tx.signalement.update({ where: { id }, data, include: SIGNALEMENT_INCLUDE });
      return { signalement, changements };
    });

    await logHistory("update", "signalement", id, `${signalement.titre} — ${changements.join(". ")}`, auth.userId);
    return NextResponse.json(signalement);
  } catch (error) {
    return handleApiError(error, "PATCH /api/signalements/[id]", "Erreur lors de la mise à jour du signalement");
  }
}
