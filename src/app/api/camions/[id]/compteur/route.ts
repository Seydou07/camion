import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import {
  ApiError,
  handleApiError,
  optDate,
  optString,
  parseId,
  readJsonObject,
  reqInt,
  requireAdmin,
  requireAuth,
  requireWrite,
} from "@/lib/api";
import { avancerKilometrage } from "@/lib/budget-server";
import { corrigerCompteur, historiqueCompteur } from "@/lib/compteur";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/camions/[id]/compteur — historique des relevés (le plus récent d'abord),
// avec l'auteur, la référence de la source (voyage, réparation) et l'écart avec le relevé précédent.
export async function GET(request: NextRequest, { params }: Ctx) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const camionId = parseId((await params).id);
    const camion = await prisma.camion.findUnique({
      where: { id: camionId },
      select: { id: true, immatriculation: true, kilometrageActuel: true },
    });
    if (!camion) return NextResponse.json({ error: "Camion non trouvé" }, { status: 404 });

    const releves = await historiqueCompteur(camionId, 500);

    const ids = (source: string[]) => [
      ...new Set(releves.filter((r) => source.includes(r.source) && r.sourceId).map((r) => r.sourceId as number)),
    ];
    const userIds = [...new Set(releves.map((r) => r.utilisateurId).filter((v): v is number => !!v))];
    const [voyages, reparations, users] = await Promise.all([
      prisma.voyage.findMany({
        where: { id: { in: ids(["voyage_depart", "voyage_arrivee"]) } },
        select: { id: true, numeroVoyage: true },
      }),
      prisma.reparation.findMany({
        where: { id: { in: ids(["reparation"]) } },
        select: { id: true, reference: true },
      }),
      userIds.length
        ? prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } })
        : Promise.resolve([] as { id: number; name: string }[]),
    ]);
    const voyageParId = new Map(voyages.map((v) => [v.id, v]));
    const reparationParId = new Map(reparations.map((r) => [r.id, r]));
    const userParId = new Map(users.map((u) => [u.id, u]));

    // Écart avec le relevé précédent valide (chronologiquement), hors anomalies.
    const resultat = releves.map((r, i) => {
      const precedent = releves.slice(i + 1).find((p) => !p.anomalie);
      let reference: string | null = null;
      if ((r.source === "voyage_depart" || r.source === "voyage_arrivee") && r.sourceId) {
        reference = voyageParId.get(r.sourceId)?.numeroVoyage ?? null;
      } else if (r.source === "reparation" && r.sourceId) {
        const rep = reparationParId.get(r.sourceId);
        reference = rep ? rep.reference?.trim() || `REP-${String(rep.id).padStart(4, "0")}` : null;
      }
      return {
        id: r.id,
        date: r.date,
        kilometrage: r.kilometrage,
        source: r.source,
        sourceId: r.sourceId,
        reference,
        anomalie: r.anomalie,
        commentaire: r.commentaire,
        ecart: precedent ? r.kilometrage - precedent.kilometrage : null,
        utilisateur: r.utilisateurId ? (userParId.get(r.utilisateurId) ?? null) : null,
      };
    });

    return NextResponse.json({
      camionId: camion.id,
      immatriculation: camion.immatriculation,
      kilometrageActuel: camion.kilometrageActuel,
      anomalies: resultat.filter((r) => r.anomalie).length,
      releves: resultat,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/camions/[id]/compteur", "Erreur lors du chargement de l'historique du compteur");
  }
}

// POST /api/camions/[id]/compteur
//  - { kilometrage, date?, commentaire? } : relevé manuel (gestionnaire ou administrateur) ;
//    un relevé inférieur au compteur est conservé et signalé, sans être appliqué.
//  - { correction: true, kilometrage, motif } : correction administrateur (le compteur peut reculer).
export async function POST(request: NextRequest, { params }: Ctx) {
  try {
    const body = await readJsonObject(request);
    const correction = body.correction === true;
    const auth = correction ? await requireAdmin() : await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const camionId = parseId((await params).id);
    const kilometrage = reqInt(body.kilometrage, "Kilométrage", { min: correction ? 0 : 1, max: 10_000_000 });

    const camion = await prisma.camion.findUnique({
      where: { id: camionId },
      select: { immatriculation: true, kilometrageActuel: true },
    });
    if (!camion) return NextResponse.json({ error: "Camion non trouvé" }, { status: 404 });

    if (correction) {
      const motif = optString(body.motif, 500);
      if (!motif) throw new ApiError("Le motif de la correction est obligatoire");
      const releve = await prisma.$transaction((tx) => corrigerCompteur(tx, camionId, kilometrage, auth.userId, motif));
      await logHistory(
        "update",
        "camion",
        camionId,
        `Correction du compteur de ${camion.immatriculation} : ${camion.kilometrageActuel} → ${kilometrage} km (${motif})`,
        auth.userId
      );
      return NextResponse.json(releve, { status: 201 });
    }

    const date = optDate(body.date, "Date du relevé") ?? new Date();
    if (date.getTime() > Date.now() + 24 * 3600 * 1000) {
      throw new ApiError("La date du relevé ne peut pas être dans le futur");
    }
    const commentaire = optString(body.commentaire, 500);

    const releve = await prisma.$transaction(async (tx) => {
      await avancerKilometrage(camionId, kilometrage, tx, {
        source: "manuel",
        date,
        utilisateurId: auth.userId,
        commentaire,
      });
      return tx.releveCompteur.findFirst({
        where: { camionId, source: "manuel", utilisateurId: auth.userId },
        orderBy: { id: "desc" },
      });
    });

    await logHistory(
      "update",
      "camion",
      camionId,
      `Relevé du compteur de ${camion.immatriculation} : ${kilometrage} km${releve?.anomalie ? " (inférieur au compteur, non appliqué)" : ""}`,
      auth.userId
    );
    return NextResponse.json(releve, { status: 201 });
  } catch (error) {
    return handleApiError(error, "POST /api/camions/[id]/compteur", "Erreur lors de l'enregistrement du relevé");
  }
}
