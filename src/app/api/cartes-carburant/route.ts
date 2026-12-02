import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import { formatMontant } from "@/lib/format";
import { calculImpactCarteCarburant } from "@/lib/budget";
import {
  STATUTS_CARTE,
  handleApiError,
  optEnum,
  optNumber,
  queryFilter,
  readJsonObject,
  reqString,
  requireAuth,
  requireWrite,
} from "@/lib/api";

export const dynamic = "force-dynamic";

interface OperationCarte {
  /** debit = plein ou réparation payé par la carte ; credit = rechargement ou recrédit. */
  sens: "debit" | "credit";
  date: string;
  libelle: string;
  montant: number | null;
  camion: string | null;
}

const NB_OPERATIONS = 8;

/** Montant porté dans un message du journal (« Rechargement de 500 000 F »). */
function montantDuJournal(details: string | null): number | null {
  const m = details?.match(/de ([\d\s  ]+) F/);
  if (!m) return null;
  const n = Number(m[1].replace(/[\s  ]/g, ""));
  return Number.isFinite(n) ? n : null;
}

/**
 * Dernières opérations de chaque carte : pleins payés par la carte,
 * réparations imputées à la carte, rechargements et recrédits (journal).
 */
async function operationsCartes(ids: number[]): Promise<Map<number, OperationCarte[]>> {
  const [pleins, reparations, journal] = await Promise.all([
    prisma.mouvementCarburant.findMany({
      where: { carteCarburantId: { in: ids } },
      orderBy: { dateOperation: "desc" },
      take: NB_OPERATIONS * ids.length,
      select: {
        carteCarburantId: true,
        dateOperation: true,
        montant: true,
        litres: true,
        stationService: true,
        carburant: { select: { camion: { select: { immatriculation: true } } } },
      },
    }),
    prisma.reparation.findMany({
      where: { carteCarburantId: { in: ids } },
      orderBy: { date: "desc" },
      take: NB_OPERATIONS * ids.length,
      select: {
        carteCarburantId: true,
        date: true,
        type: true,
        garage: true,
        mainOeuvreCout: true,
        mainOeuvreSource: true,
        piecesChangees: { select: { quantite: true, prixUnitaire: true, sourcePaiement: true } },
        camion: { select: { immatriculation: true } },
      },
    }),
    prisma.historyLog.findMany({
      where: { entity: "carte-carburant", entityId: { in: ids }, details: { startsWith: "Re" } },
      orderBy: { createdAt: "desc" },
      take: NB_OPERATIONS * ids.length,
      select: { entityId: true, createdAt: true, details: true },
    }),
  ]);

  const map = new Map<number, OperationCarte[]>();
  const add = (id: number | null, op: OperationCarte) => {
    if (!id) return;
    map.set(id, [...(map.get(id) ?? []), op]);
  };
  for (const p of pleins) {
    add(p.carteCarburantId, {
      sens: "debit",
      date: p.dateOperation.toISOString(),
      libelle: ["Plein", p.litres ? `${Math.round(p.litres)} L` : null, p.stationService].filter(Boolean).join(" · "),
      montant: p.montant,
      camion: p.carburant.camion.immatriculation,
    });
  }
  for (const r of reparations) {
    add(r.carteCarburantId, {
      sens: "debit",
      date: r.date.toISOString(),
      libelle: `Réparation · ${r.garage}`,
      montant: calculImpactCarteCarburant(r.mainOeuvreCout, r.mainOeuvreSource, r.piecesChangees),
      camion: r.camion.immatriculation,
    });
  }
  for (const h of journal) {
    // Le recrédit lié à une modification est déjà reflété par le montant actuel du plein.
    if (h.details?.includes("modification du plein")) continue;
    add(h.entityId, {
      sens: "credit",
      date: h.createdAt.toISOString(),
      libelle: (h.details ?? "").replace(/ de [\d\s  ]+ F/, "").replace(/, nouveau solde.*$/, ""),
      montant: montantDuJournal(h.details),
      camion: null,
    });
  }
  for (const [id, ops] of map) {
    map.set(id, ops.sort((a, b) => b.date.localeCompare(a.date)).slice(0, NB_OPERATIONS));
  }
  return map;
}

// GET /api/cartes-carburant[?statut=&operations=1]
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const statut = queryFilter(searchParams.get("statut"));

    const where: Prisma.CarteCarburantWhereInput = {};
    if (statut) where.statut = statut;

    const cartes = await prisma.carteCarburant.findMany({
      where,
      orderBy: { createdAt: "desc" },
    });

    if (searchParams.get("operations") === "1" && cartes.length > 0) {
      const ops = await operationsCartes(cartes.map((c) => c.id));
      return NextResponse.json(cartes.map((c) => ({ ...c, operations: ops.get(c.id) ?? [] })));
    }

    return NextResponse.json(cartes);
  } catch (error) {
    return handleApiError(error, "GET /api/cartes-carburant", "Erreur lors de la récupération des cartes carburant");
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const body = await readJsonObject(request);

    const carte = await prisma.carteCarburant.create({
      data: {
        numeroCarte: reqString(body.numeroCarte, "Numéro de carte", 50),
        solde: optNumber(body.solde, "Solde", { min: 0, max: 1e10 }) ?? 0,
        statut: optEnum(body.statut, STATUTS_CARTE, "Statut", "actif"),
      },
    });

    await logHistory("create", "carte-carburant", carte.id, `Création de la carte carburant ${carte.numeroCarte}`, auth.userId);
    if (carte.solde > 0) {
      await logHistory(
        "update",
        "carte-carburant",
        carte.id,
        `Rechargement initial de ${formatMontant(carte.solde)} : carte ${carte.numeroCarte}`,
        auth.userId
      );
    }

    return NextResponse.json(carte, { status: 201 });
  } catch (error) {
    return handleApiError(error, "POST /api/cartes-carburant", "Erreur lors de la création de la carte carburant");
  }
}
