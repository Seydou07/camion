import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import {
  ApiError,
  STATUTS_MAINTENANCE,
  handleApiError,
  optDate,
  optEnum,
  optInt,
  optString,
  parseId,
  readJsonObject,
  reqInt,
  reqString,
  requireWrite,
} from "@/lib/api";
import {
  STATUTS_ACTIFS,
  echeanceDuCycle,
  estPlanActif,
  realiserPlan,
  synchroniserVidangeCamion,
} from "@/lib/maintenance";

type Ctx = { params: Promise<{ id: string }> };

const pasDansLeFutur = (d: Date | null, label: string) => {
  // Tolérance d'un jour (fuseaux horaires des saisies « date seule »).
  if (d && d.getTime() > Date.now() + 24 * 3600 * 1000) throw new ApiError(`${label} ne peut pas être dans le futur`);
  return d;
};

// PUT /api/maintenances-planifiees/[id] — modifier, annuler ou réaliser un plan
export async function PUT(request: NextRequest, { params }: Ctx) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const maintenanceId = parseId((await params).id);
    const body = await readJsonObject(request);
    const statutDemande = optEnum(body.statut, STATUTS_MAINTENANCE, "Statut");

    const { updated, previousStatut, suivant } = await prisma.$transaction(async (tx) => {
      const current = await tx.maintenancePlanifiee.findUnique({
        where: { id: maintenanceId },
        include: { camion: { select: { kilometrageActuel: true } } },
      });
      if (!current) throw new ApiError("Planification introuvable", 404);
      const kmActuel = current.camion.kilometrageActuel;

      const has = (k: string) => body[k] !== undefined;
      const type = has("type") ? reqString(body.type, "Type", 50) : current.type;
      const frequenceKilometrage = has("frequenceKilometrage")
        ? optInt(body.frequenceKilometrage, "Intervalle (km)", { min: 1, max: 1_000_000 })
        : current.frequenceKilometrage;
      const frequenceJours = has("frequenceJours")
        ? optInt(body.frequenceJours, "Intervalle (jours)", { min: 1, max: 3650 })
        : current.frequenceJours;
      const kilometrageDernier = has("kilometrageDernier")
        ? reqInt(body.kilometrageDernier, "Kilométrage de la dernière réalisation", { min: 0 })
        : current.kilometrageDernier;
      const derniereDate = has("derniereDate")
        ? pasDansLeFutur(optDate(body.derniereDate, "Date de la dernière réalisation"), "La date de la dernière réalisation")
        : current.derniereDate;
      if (has("kilometrageDernier") && kilometrageDernier > kmActuel) {
        throw new ApiError("La dernière réalisation ne peut pas dépasser le compteur du camion");
      }

      const ech = echeanceDuCycle(
        { frequenceKilometrage, frequenceJours },
        { kilometrage: kilometrageDernier, date: derniereDate },
        {
          kilometrageCible: has("kilometrageCible")
            ? optInt(body.kilometrageCible, "Échéance kilométrique", { min: 0 })
            : current.kilometrageCible,
          dateLimite: has("dateLimite") ? optDate(body.dateLimite, "Date limite") : current.dateLimite,
        }
      );

      const base = statutDemande ?? current.statut;
      const actif = estPlanActif(base);
      if (actif && ech.kilometrageCible <= 0 && !ech.dateLimite) {
        throw new ApiError("Indiquez un intervalle (km ou jours), une échéance kilométrique ou une date limite");
      }
      // Réactivation : un seul plan actif par camion et par type.
      if (actif && !estPlanActif(current.statut) && type !== "autre") {
        const autre = await tx.maintenancePlanifiee.findFirst({
          where: { camionId: current.camionId, type, statut: { in: [...STATUTS_ACTIFS] }, id: { not: current.id } },
          select: { id: true },
        });
        if (autre) throw new ApiError("Ce camion a déjà un plan actif pour ce type d'entretien", 409);
      }

      const result = await tx.maintenancePlanifiee.update({
        where: { id: maintenanceId },
        data: {
          type,
          // Les traces « Réalisé le … » (historique) sont conservées.
          description: has("description")
            ? [
                optString(body.description, 5000),
                ...(current.description ?? "").split("\n").filter((l) => l.startsWith("Réalisé le ")),
              ]
                .filter(Boolean)
                .join("\n") || null
            : current.description,
          frequenceKilometrage,
          frequenceJours,
          kilometrageDernier,
          derniereDate,
          kilometrageCible: ech.kilometrageCible,
          dateLimite: ech.dateLimite,
          // « realise » passe par realiserPlan ci-dessous (cycle suivant).
          statut:
            base === "annule" ? "annule" : base === "realise" ? (estPlanActif(current.statut) ? "planifie" : "realise") : "planifie",
        },
      });

      let cycleSuivant = null;
      if (base === "realise" && estPlanActif(current.statut)) {
        const kmRealisation =
          optInt(body.kilometrageRealisation, "Kilométrage de réalisation", { min: 0 }) ?? kmActuel;
        if (kmRealisation > kmActuel) throw new ApiError("Le kilométrage de réalisation dépasse le compteur du camion");
        const dateRealisation =
          pasDansLeFutur(optDate(body.dateRealisation, "Date de réalisation"), "La date de réalisation") ?? new Date();
        cycleSuivant = await realiserPlan(tx, result, { kilometrage: kmRealisation, date: dateRealisation });
      } else if (type === "vidange" || current.type === "vidange") {
        await synchroniserVidangeCamion(tx, current.camionId);
      }

      const final = await tx.maintenancePlanifiee.findUniqueOrThrow({ where: { id: maintenanceId } });
      return { updated: final, previousStatut: current.statut, suivant: cycleSuivant };
    });

    await logHistory(
      "update",
      "maintenance",
      maintenanceId,
      `Maintenance ${updated.type} ${updated.statut !== previousStatut ? "→ " + updated.statut : "modifiée"}`,
      auth.userId
    );

    return NextResponse.json({ ...updated, cycleSuivant: suivant });
  } catch (error) {
    return handleApiError(error, "PUT /api/maintenances-planifiees/[id]", "Erreur lors de la modification de la planification");
  }
}

// PATCH /api/maintenances-planifiees/[id] — « Saisir la dernière réalisation »
// { kilometrageDernier, derniereDate } : initialise le cycle en cours sans créer
// de réparation (échéance recalculée = dernière réalisation + intervalles).
export async function PATCH(request: NextRequest, { params }: Ctx) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const maintenanceId = parseId((await params).id);
    const body = await readJsonObject(request);
    const kilometrageDernier = reqInt(body.kilometrageDernier, "Kilométrage de la dernière réalisation", { min: 0 });
    const derniereDate = pasDansLeFutur(
      optDate(body.derniereDate, "Date de la dernière réalisation"),
      "La date de la dernière réalisation"
    );
    if (kilometrageDernier <= 0 && !derniereDate) {
      throw new ApiError("Indiquez le kilométrage ou la date de la dernière réalisation");
    }

    const updated = await prisma.$transaction(async (tx) => {
      const plan = await tx.maintenancePlanifiee.findUnique({
        where: { id: maintenanceId },
        include: { camion: { select: { kilometrageActuel: true } } },
      });
      if (!plan) throw new ApiError("Planification introuvable", 404);
      if (!estPlanActif(plan.statut)) throw new ApiError("Ce plan est clôturé : modifiez le plan actif");
      if (kilometrageDernier > plan.camion.kilometrageActuel) {
        throw new ApiError(
          `La dernière réalisation ne peut pas dépasser le compteur du camion (${plan.camion.kilometrageActuel.toLocaleString("fr-FR")} km)`
        );
      }
      const ech = echeanceDuCycle(
        { frequenceKilometrage: plan.frequenceKilometrage, frequenceJours: plan.frequenceJours },
        { kilometrage: kilometrageDernier, date: derniereDate },
        { kilometrageCible: plan.kilometrageCible, dateLimite: plan.dateLimite }
      );
      const result = await tx.maintenancePlanifiee.update({
        where: { id: maintenanceId },
        data: {
          kilometrageDernier,
          derniereDate,
          kilometrageCible: ech.kilometrageCible,
          dateLimite: ech.dateLimite,
          statut: "planifie",
        },
      });
      if (plan.type === "vidange") await synchroniserVidangeCamion(tx, plan.camionId);
      return result;
    });

    await logHistory(
      "update",
      "maintenance",
      maintenanceId,
      `Dernière réalisation ${updated.type} saisie : ${kilometrageDernier} km${derniereDate ? ` le ${derniereDate.toISOString().slice(0, 10)}` : ""}`,
      auth.userId
    );
    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error, "PATCH /api/maintenances-planifiees/[id]", "Erreur lors de la saisie de la dernière réalisation");
  }
}

// DELETE /api/maintenances-planifiees/[id] — supprimer un plan
export async function DELETE(request: NextRequest, { params }: Ctx) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const maintenanceId = parseId((await params).id);
    const maintenance = await prisma.maintenancePlanifiee.delete({
      where: { id: maintenanceId },
      select: { type: true },
    });
    await logHistory("delete", "maintenance", maintenanceId, `Suppression de la planification ${maintenance.type}`, auth.userId);

    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/maintenances-planifiees/[id]", "Erreur lors de la suppression de la planification");
  }
}
