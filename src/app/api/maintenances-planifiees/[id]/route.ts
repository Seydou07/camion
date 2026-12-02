import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import { appliquerVidangeSiNecessaire } from "@/lib/budget-server";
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
import { statutMaintenance } from "@/lib/maintenance";

// PUT /api/maintenances-planifiees/[id] - Modifier ou réaliser une planification
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const { id } = await params;
    const maintenanceId = parseId(id);
    const body = await readJsonObject(request);

    const statutDemande = optEnum(body.statut, STATUTS_MAINTENANCE, "Statut");

    const { updated, previousStatut } = await prisma.$transaction(async (tx) => {
      const current = await tx.maintenancePlanifiee.findUnique({
        where: { id: maintenanceId },
        include: { camion: { select: { kilometrageActuel: true } } },
      });
      if (!current) throw new ApiError("Planification introuvable", 404);

      const data: Prisma.MaintenancePlanifieeUpdateInput = {};
      if (body.type !== undefined) data.type = reqString(body.type, "Type", 50);
      if (body.description !== undefined) data.description = optString(body.description, 5000);
      if (body.frequenceKilometrage !== undefined)
        data.frequenceKilometrage = optInt(body.frequenceKilometrage, "Fréquence (km)", { min: 1, max: 1_000_000 });
      if (body.kilometrageDernier !== undefined)
        data.kilometrageDernier = reqInt(body.kilometrageDernier, "Dernier kilométrage", { min: 0 });
      if (body.kilometrageCible !== undefined)
        data.kilometrageCible = reqInt(body.kilometrageCible, "Kilométrage cible", { min: 0 });
      if (body.dateLimite !== undefined) data.dateLimite = optDate(body.dateLimite, "Date limite");

      const cible = (data.kilometrageCible as number | undefined) ?? current.kilometrageCible;
      const dateLimite =
        data.dateLimite !== undefined ? (data.dateLimite as Date | null) : current.dateLimite;
      const kmActuel = current.camion.kilometrageActuel;

      // Statut : explicite (realise/annule) ou recalculé si la tâche reste active.
      const base = statutDemande ?? current.statut;
      data.statut =
        base === "planifie" || base === "en_retard"
          ? statutMaintenance("planifie", kmActuel, cible, dateLimite)
          : base;

      const result = await tx.maintenancePlanifiee.update({
        where: { id: maintenanceId },
        data,
      });

      // Réalisation d'une tâche récurrente : planifie automatiquement le cycle suivant,
      // à partir du kilométrage réel de réalisation (ou du compteur actuel).
      if (result.statut === "realise" && current.statut !== "realise") {
        const kmRealisation =
          optInt(body.kilometrageRealisation, "Kilométrage de réalisation", { min: 0 }) ??
          (kmActuel > 0 ? kmActuel : result.kilometrageCible);

        if (result.type === "vidange") {
          await appliquerVidangeSiNecessaire(result.camionId, "vidange", "terminee", kmRealisation, tx);
        }

        if (result.frequenceKilometrage) {
          const nouveauCible = kmRealisation + result.frequenceKilometrage;
          await tx.maintenancePlanifiee.create({
            data: {
              camionId: result.camionId,
              type: result.type,
              description: `Cycle suivant auto-planifié (fréquence : ${result.frequenceKilometrage} km)`,
              frequenceKilometrage: result.frequenceKilometrage,
              kilometrageDernier: kmRealisation,
              kilometrageCible: nouveauCible,
              statut: statutMaintenance("planifie", kmActuel, nouveauCible, null),
            },
          });
        }
      }

      return { updated: result, previousStatut: current.statut };
    });

    await logHistory(
      "update",
      "maintenance",
      maintenanceId,
      `Maintenance ${updated.type} ${updated.statut !== previousStatut ? "→ " + updated.statut : "modifiée"}`,
      auth.userId
    );

    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error, "PUT /api/maintenances-planifiees/[id]", "Erreur lors de la modification de la planification");
  }
}

// DELETE /api/maintenances-planifiees/[id] - Supprimer une planification
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const { id } = await params;
    const maintenanceId = parseId(id);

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
