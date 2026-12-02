import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { signerUrlsStockage } from "@/lib/storage";
import { logHistory } from "@/lib/history";
import {
  avancerKilometrage,
  recalculerBudgetCamion,
  recalculerTotauxCarburant,
  validateBudgetCamion,
} from "@/lib/budget-server";
import { formatMontant } from "@/lib/format";
import {
  ApiError,
  TYPES_MOUVEMENT,
  handleApiError,
  optDate,
  optEnum,
  optInt,
  optNumber,
  optString,
  parseId,
  readJsonObject,
  reqNumber,
  requireWrite,
  safeFileUrl,
} from "@/lib/api";

const MONTANT_MAX = 100_000_000;

const LIBELLES: Record<string, string> = {
  PREVISION: "Prévision",
  COMPLEMENT: "Complément",
  DEPENSE: "Dépense",
  AJUSTEMENT: "Ajustement",
};

// POST /api/carburant/[id]/mouvements - Ajouter un mouvement à un dossier
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const { id: idParam } = await params;
    const carburantId = parseId(idParam, "ID de dossier");

    const body = await readJsonObject(request);
    const typeOperation = optEnum(body.typeOperation, TYPES_MOUVEMENT, "Type d'opération");
    if (!typeOperation || body.montant === undefined) {
      return NextResponse.json(
        { error: "typeOperation et montant sont requis" },
        { status: 400 }
      );
    }

    // AJUSTEMENT : correction signée (≠ 0, bornée) ; autres types : montant ≥ 0.
    const montantFloat =
      typeOperation === "AJUSTEMENT"
        ? reqNumber(body.montant, "Montant", { min: -MONTANT_MAX, max: MONTANT_MAX })
        : reqNumber(body.montant, "Montant", { min: 0, max: MONTANT_MAX });
    if (typeOperation === "AJUSTEMENT" && montantFloat === 0) {
      throw new ApiError("Un ajustement doit avoir un montant non nul");
    }
    const montantRecuDefaut = Math.abs(montantFloat);
    const kilometrage = optInt(body.kilometrage, "Kilométrage", { min: 0 });
    const litres = optNumber(body.litres, "Litres", { min: 0, max: 100000 });
    const prixLitre = optNumber(body.prixLitre, "Prix du litre", { min: 0, max: 100000 });
    const dateOperation = optDate(body.dateOperation, "Date de l'opération") ?? new Date();
    const commentaire = optString(body.commentaire, 2000);

    // Reçus : uniquement des fichiers téléversés via l'application (pas d'URL arbitraire).
    type Recu = {
      cheminImage: string;
      nomFichier: string | null;
      mimeType: string | null;
      tailleOctets: number | null;
      montantRecu: number;
      commentaire: string;
    };
    const defaut = "Reçu ajouté à la création du mouvement";
    let recus: Recu[] = [];
    if (Array.isArray(body.receipts) && body.receipts.length > 0) {
      if (body.receipts.length > 20) throw new ApiError("20 reçus maximum par mouvement");
      recus = (body.receipts as Record<string, unknown>[])
        .filter((r) => r && typeof r.url === "string" && r.url.trim() !== "")
        .map((r) => ({
          cheminImage: safeFileUrl(r.url, "Reçu"),
          nomFichier: optString(r.fileName, 200),
          mimeType: optString(r.mimeType, 100),
          tailleOctets: optInt(r.size, "Taille du reçu", { min: 0 }),
          montantRecu: optNumber(r.montantRecu, "Montant du reçu", { min: 0 }) ?? montantRecuDefaut,
          commentaire: optString(r.commentaire, 500) || defaut,
        }));
    } else {
      if (typeof body.recuUrl === "string" && body.recuUrl.trim() !== "") {
        recus.push({
          cheminImage: safeFileUrl(body.recuUrl, "Reçu"),
          nomFichier: optString(body.recuName, 200),
          mimeType: optString(body.recuMimeType, 100),
          tailleOctets: optInt(body.recuSize, "Taille du reçu", { min: 0 }),
          montantRecu: montantRecuDefaut,
          commentaire: defaut,
        });
      }
      if (Array.isArray(body.recuUrls)) {
        for (const url of body.recuUrls.slice(0, 20)) {
          if (typeof url !== "string" || url.trim() === "") continue;
          recus.push({
            cheminImage: safeFileUrl(url, "Reçu"),
            nomFichier: null,
            mimeType: null,
            tailleOctets: null,
            montantRecu: montantRecuDefaut,
            commentaire: defaut,
          });
        }
      }
    }

    if (typeOperation !== "AJUSTEMENT" && montantFloat <= 0 && recus.length === 0) {
      return NextResponse.json(
        { error: "Le montant doit être un nombre positif" },
        { status: 400 }
      );
    }

    const { mouvement, camionId, immatriculation } = await prisma.$transaction(async (tx) => {
      const dossier = await tx.carburant.findUnique({
        where: { id: carburantId },
        include: { camion: { select: { immatriculation: true } } },
      });
      if (!dossier) throw new ApiError("Dossier introuvable", 404);

      // Les prévisions ne consomment pas le budget : seules les opérations réelles sont contrôlées.
      if (typeOperation !== "PREVISION" && montantFloat > 0) {
        const budgetCheck = await validateBudgetCamion(dossier.camionId, montantFloat, tx);
        if (!budgetCheck.ok) throw new ApiError(budgetCheck.error);
      }

      const created = await tx.mouvementCarburant.create({
        data: {
          carburantId,
          typeOperation,
          montant: montantFloat,
          stationService: optString(body.stationService, 150),
          numeroTicket: optString(body.numeroTicket, 100),
          kilometrage,
          litres,
          prixLitre,
          commentaire,
          dateOperation,
          utilisateurId: auth.userId,
          recus: recus.length > 0 ? { create: recus } : undefined,
        },
        include: { recus: true },
      });

      // Totaux recalculés depuis les mouvements (source de vérité), dans la transaction.
      await recalculerTotauxCarburant(carburantId, tx);
      await avancerKilometrage(dossier.camionId, kilometrage, tx);
      await recalculerBudgetCamion(dossier.camionId, tx);

      return {
        mouvement: created,
        camionId: dossier.camionId,
        immatriculation: dossier.camion?.immatriculation || "",
      };
    });

    await logHistory(
      "create",
      "carburant",
      carburantId,
      `${LIBELLES[typeOperation]} carburant de ${formatMontant(montantFloat)} (camion ${immatriculation}, #${camionId})`,
      auth.userId
    );

    return NextResponse.json(await signerUrlsStockage(mouvement), { status: 201 });
  } catch (error) {
    return handleApiError(error, "POST /api/carburant/[id]/mouvements", "Erreur lors de l'ajout du mouvement");
  }
}
