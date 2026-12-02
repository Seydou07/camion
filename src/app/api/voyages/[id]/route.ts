import { NextRequest, NextResponse } from "next/server";
import { supprimerRelevesSource } from "@/lib/compteur";
import { prisma } from "@/lib/prisma";
import { signerUrlsStockage } from "@/lib/storage";
import { logHistory } from "@/lib/history";
import type { Prisma } from "@prisma/client";
import {
  avancerKilometrage,
  recalculerBudgetCamion,
  recalculerTotauxCarburant,
  validateBudgetCamion,
} from "@/lib/budget-server";
import {
  ApiError,
  handleApiError,
  idList,
  optDate,
  optEnum,
  optId,
  optInt,
  optNumber,
  optString,
  parseId,
  readJsonObject,
  reqDate,
  reqInt,
  reqString,
  requireAuth,
  requireWrite,
  safeFileUrl,
} from "@/lib/api";
import { lirePieces } from "@/lib/reparation-input";
import { TYPES_MOUVEMENTS_REELS, syntheseCarburantVoyage } from "@/lib/budget";
import { formatMontant } from "@/lib/format";
import { verifierDisponibilite } from "@/lib/voyage-rules";
import { CATEGORIES_SIGNALEMENT, GRAVITES } from "@/lib/inspection";
import {
  INSPECTION_SELECT,
  SIGNALEMENT_INCLUDE,
  creerInspection,
  lireInspectionPayload,
  type SignalementCree,
} from "@/lib/signalements";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const { id: idParam } = await params;
    const id = parseId(idParam);

    const voyage = await prisma.voyage.findUnique({
      where: { id },
      include: {
        camion: {
          select: {
            id: true,
            immatriculation: true,
            marque: true,
            modele: true,
            budgetConsomme: true,
            budgetRestant: true,
            dotationAnnuelle: true,
            kilometrageActuel: true,
          },
        },
        chauffeur: {
          select: {
            id: true,
            nom: true,
            prenom: true,
          },
        },
        apprentis: {
          select: { id: true, nom: true, prenom: true },
        },
        carburant: {
          include: {
            mouvements: {
              orderBy: { dateOperation: "desc" },
              include: {
                recus: true,
              },
            },
          },
        },
      },
    });

    if (!voyage) {
      return NextResponse.json({ error: "Voyage introuvable" }, { status: 404 });
    }

    // Réparation « panne en route » liée : référence = n° de voyage (clôtures récentes),
    // sinon réparation du camion datée de la fin du voyage et créée à la clôture (historique).
    const reparationPanne = voyage.panneEnRoute
      ? await prisma.reparation.findFirst({
          where: {
            camionId: voyage.camionId,
            OR: [
              { reference: voyage.numeroVoyage },
              ...(voyage.dateFin ? [{ date: voyage.dateFin, mainOeuvreSource: "budget_vehicule", reference: null }] : []),
            ],
          },
          include: { piecesChangees: true },
          orderBy: { id: "desc" },
        })
      : null;

    // Contrôles (départ / retour) et signalements rattachés au voyage.
    const [inspections, signalements] = await Promise.all([
      prisma.inspection.findMany({
        where: { voyageId: id },
        select: INSPECTION_SELECT,
        orderBy: [{ date: "asc" }, { id: "asc" }],
      }),
      prisma.signalement.findMany({
        where: { voyageId: id },
        include: SIGNALEMENT_INCLUDE,
        orderBy: [{ dateSignalement: "asc" }, { id: "asc" }],
      }),
    ]);

    return NextResponse.json(
      await signerUrlsStockage({ ...voyage, reparationPanne, inspections, signalements })
    );
  } catch (error) {
    return handleApiError(error, "GET /api/voyages/[id]", "Erreur lors de la récupération du voyage");
  }
}

type FichierJoint = {
  url: string;
  nomFichier: string | null;
  mimeType: string | null;
  tailleOctets: number | null;
  montant: number | null;
};

function lireFichiers(value: unknown, label: string): FichierJoint[] {
  if (!Array.isArray(value)) return [];
  if (value.length > 20) throw new ApiError(`${label} : 20 fichiers maximum`);
  return value.map((raw) => {
    const r = (raw ?? {}) as Record<string, unknown>;
    return {
      url: safeFileUrl(r.url, label),
      nomFichier: optString(r.nomFichier, 200),
      mimeType: optString(r.mimeType, 100),
      tailleOctets: optInt(r.tailleOctets, `${label} : taille`, { min: 0 }),
      montant: optNumber(r.montant, `${label} : montant`, { min: 0 }),
    };
  });
}

/** Clôture d'un voyage : tout est fait dans UNE transaction (tout ou rien). */
async function cloturerVoyage(id: number, body: Record<string, unknown>, userId: number) {
  if (!body.kilometrageArrivee || !body.dateFin) {
    throw new ApiError("Le kilométrage d'arrivée et la date de fin sont requis.");
  }

  const kmArrivee = reqInt(body.kilometrageArrivee, "Kilométrage d'arrivée", { min: 0 });
  const dateFinVoyage = reqDate(body.dateFin, "Date de fin");
  const coutCarburant = optNumber(body.coutCarburant, "Coût carburant", { min: 0 }) ?? 0;
  const coutPeages = optNumber(body.coutPeages, "Coût péages", { min: 0 }) ?? 0;
  const autresCouts = optNumber(body.autresCouts, "Autres coûts", { min: 0 }) ?? 0;
  const recusCarburantBruts = lireFichiers(body.recusCarburant, "Reçu carburant");
  // Reçus sans montant : le reste du coût carburant est réparti entre eux (au lieu de 0).
  const sansMontant = recusCarburantBruts.filter((r) => r.montant === null).length;
  const dejaSaisi = recusCarburantBruts.reduce((s, r) => s + (r.montant ?? 0), 0);
  const partDefaut =
    sansMontant > 0 ? Math.max(0, Math.round((coutCarburant - dejaSaisi) / sansMontant)) : 0;
  const recusCarburant = recusCarburantBruts.map((r) => ({
    ...r,
    montant: r.montant ?? partDefaut,
  }));
  const recusPeage = lireFichiers(body.recusPeage, "Reçu péage");

  // Panne en route → réparation imputée au budget véhicule
  const panneRaw =
    body.panne &&
    typeof body.panne === "object" &&
    (body.panne as Record<string, unknown>).description
      ? (body.panne as Record<string, unknown>)
      : null;
  const panne = panneRaw
    ? {
        description: reqString(panneRaw.description, "Description de la panne", 5000),
        categorie: optEnum(panneRaw.categorie, CATEGORIES_SIGNALEMENT, "Catégorie de la panne", "autre"),
        gravite: optEnum(panneRaw.gravite, GRAVITES, "Gravité de la panne", "majeure"),
        garage: optString(panneRaw.garage, 200) || "Panne en route",
        mainOeuvreCout:
          optNumber(panneRaw.mainOeuvreCout, "Main d'œuvre (panne)", { min: 0 }) ?? 0,
        pieces: lirePieces(
          Array.isArray(panneRaw.pieces)
            ? (panneRaw.pieces as Record<string, unknown>[]).map((p) => ({
                ...p,
                quantite: p?.quantite === undefined || p?.quantite === "" ? 1 : p.quantite,
                prixUnitaire:
                  p?.prixUnitaire === undefined || p?.prixUnitaire === "" ? 0 : p.prixUnitaire,
                sourcePaiement: "budget_vehicule",
              }))
            : []
        ),
      }
    : null;
  // Contrôle au retour (check-list) et immobilisation explicite après clôture.
  const inspectionRetour = lireInspectionPayload(body.inspectionRetour, "Contrôle au retour");
  const immobiliser = body.immobiliser === true;

  const panneTotal = panne
    ? panne.mainOeuvreCout + panne.pieces.reduce((s, p) => s + p.quantite * p.prixUnitaire, 0)
    : 0;

  return prisma.$transaction(async (tx) => {
    const voyageExistant = await tx.voyage.findUnique({
      where: { id },
      include: { carburant: { select: { id: true } } },
    });
    if (!voyageExistant) throw new ApiError("Voyage introuvable", 404);

    // Correctif : une double clôture créait une seconde DEPENSE et doublait les coûts.
    if (voyageExistant.statut !== "EN_COURS") {
      throw new ApiError("Ce voyage est déjà clôturé.", 409);
    }
    if (kmArrivee <= voyageExistant.kilometrageDepart) {
      throw new ApiError(
        `Le kilométrage d'arrivée doit être supérieur au départ (${voyageExistant.kilometrageDepart} km).`
      );
    }
    if (dateFinVoyage.getTime() < voyageExistant.dateDebut.getTime()) {
      throw new ApiError("La date de fin ne peut pas précéder la date de début du voyage.");
    }

    // Contrôle budgétaire sur l'ensemble des coûts réels imputés au véhicule
    // (carburant + péages + autres frais + panne).
    const totalImpute = coutCarburant + coutPeages + autresCouts + panneTotal;
    if (totalImpute > 0) {
      const bc = await validateBudgetCamion(voyageExistant.camionId, totalImpute, tx);
      if (!bc.ok) throw new ApiError(bc.error);
    }

    // Prix du litre selon le type de carburant du voyage (paramètres globaux)
    const estSuper =
      !!voyageExistant.typeCarburant && /super|91/i.test(voyageExistant.typeCarburant);
    const prixParams = await tx.parametreGlobal.findMany({
      where: { cle: { in: ["prix_litre_diesel", "prix_litre_super91"] } },
    });
    const prixMap = new Map(prixParams.map((p) => [p.cle, p.valeur]));
    const prixLitreParam =
      Number(prixMap.get(estSuper ? "prix_litre_super91" : "prix_litre_diesel")) || null;

    // Mouvements déjà saisis pendant le voyage (tickets, compléments, ajustements).
    const mouvementsAvant = voyageExistant.carburant
      ? await tx.mouvementCarburant.findMany({
          where: { carburantId: voyageExistant.carburant.id },
          select: { id: true, typeOperation: true, montant: true, dateOperation: true },
          orderBy: { dateOperation: "desc" },
        })
      : [];
    const avant = syntheseCarburantVoyage(voyageExistant.montantPrevisionCarburant, mouvementsAvant);
    // Carburant réel du voyage = tickets déjà saisis + montant déclaré à la clôture.
    const carburantTotal = avant.coutCarburantReel + coutCarburant;

    const litresConsommes =
      carburantTotal > 0 && prixLitreParam
        ? Math.round((carburantTotal / prixLitreParam) * 100) / 100
        : null;

    await tx.voyage.update({
      where: { id },
      data: {
        statut: "CLOTURE",
        kilometrageArrivee: kmArrivee,
        dateFin: dateFinVoyage,
        observations:
          body.observations !== undefined
            ? optString(body.observations, 5000)
            : voyageExistant.observations,
        coutCarburantReel: carburantTotal > 0 ? carburantTotal : null,
        coutPeages,
        autresCouts,
        panneEnRoute: !!panne,
        notesRetour: optString(body.notesRetour, 5000),
        litresConsommes,
      },
    });

    // Dossier carburant → mouvement réel DEPENSE + reçus ; totaux recalculés depuis
    // les mouvements (les tickets saisis pendant le voyage ne sont plus écrasés).
    if (voyageExistant.carburant) {
      const carburantId = voyageExistant.carburant.id;
      if (coutCarburant > 0) {
        await tx.mouvementCarburant.create({
          data: {
            carburantId,
            dateOperation: dateFinVoyage,
            typeOperation: "DEPENSE",
            montant: coutCarburant,
            litres:
              prixLitreParam ? Math.round((coutCarburant / prixLitreParam) * 100) / 100 : null,
            prixLitre: prixLitreParam,
            kilometrage: kmArrivee,
            commentaire: `Consommation réelle du voyage ${voyageExistant.numeroVoyage}`,
            utilisateurId: userId,
            recus:
              recusCarburant.length > 0
                ? {
                    create: recusCarburant.map((r) => ({
                      cheminImage: r.url,
                      nomFichier: r.nomFichier,
                      mimeType: r.mimeType,
                      tailleOctets: r.tailleOctets,
                      montantRecu: r.montant,
                      commentaire: "Reçu carburant scanné (clôture voyage)",
                    })),
                  }
                : undefined,
          },
        });
      } else if (recusCarburant.length > 0) {
        // Reçus joints sans montant déclaré à la clôture : ils justifient des tickets
        // déjà saisis. Rattachement au dernier mouvement réel du dossier ; à défaut,
        // création d'un AJUSTEMENT de 0 F (neutre pour les totaux) qui porte les reçus.
        const dernierReel = mouvementsAvant.find((m) =>
          TYPES_MOUVEMENTS_REELS.includes(m.typeOperation)
        );
        const mouvementId =
          dernierReel?.id ??
          (
            await tx.mouvementCarburant.create({
              data: {
                carburantId,
                dateOperation: dateFinVoyage,
                typeOperation: "AJUSTEMENT",
                montant: 0,
                kilometrage: kmArrivee,
                commentaire: `Reçus joints à la clôture du voyage ${voyageExistant.numeroVoyage}`,
                utilisateurId: userId,
              },
            })
          ).id;
        await tx.recuCarburant.createMany({
          data: recusCarburant.map((r) => ({
            mouvementId,
            cheminImage: r.url,
            nomFichier: r.nomFichier,
            mimeType: r.mimeType,
            tailleOctets: r.tailleOctets,
            montantRecu: r.montant,
            commentaire: "Reçu carburant scanné (clôture voyage)",
          })),
        });
      }
      await tx.carburant.update({ where: { id: carburantId }, data: { statut: "CLOTURE" } });
      await recalculerTotauxCarburant(carburantId, tx);
    }

    const signalements: SignalementCree[] = [];
    if (panne) {
      const reparationPanne = await tx.reparation.create({
        data: {
          camionId: voyageExistant.camionId,
          date: dateFinVoyage,
          type: "autre",
          garage: panne.garage,
          description: panne.description,
          cout: panneTotal,
          kilometrage: kmArrivee,
          mainOeuvreCout: panne.mainOeuvreCout,
          mainOeuvreSource: "budget_vehicule",
          statut: "terminee",
          reference: voyageExistant.numeroVoyage,
          piecesChangees: { create: panne.pieces },
        },
      });
      // La panne est tracée comme un signalement (source « voyage »), déjà résolu
      // par la réparation faite en route.
      const s = await tx.signalement.create({
        data: {
          camionId: voyageExistant.camionId,
          voyageId: id,
          chauffeurId: voyageExistant.chauffeurId,
          reparationId: reparationPanne.id,
          titre: "Panne en route",
          description: panne.description,
          categorie: panne.categorie,
          gravite: panne.gravite,
          statut: "resolu",
          source: "voyage",
          kilometrage: kmArrivee,
          dateSignalement: dateFinVoyage,
          dateResolution: dateFinVoyage,
          noteResolution: `Réparée en route (${panne.garage}).`,
          utilisateurId: userId,
        },
      });
      signalements.push({ id: s.id, titre: s.titre, gravite: s.gravite, nouveau: true });
    }

    let inspectionCreee: { id: number; conforme: boolean } | null = null;
    if (inspectionRetour) {
      const controle = await creerInspection(tx, {
        camionId: voyageExistant.camionId,
        type: "retour",
        inspection: inspectionRetour,
        voyageId: id,
        numeroVoyage: voyageExistant.numeroVoyage,
        chauffeurId: voyageExistant.chauffeurId,
        date: dateFinVoyage,
        kilometrage: kmArrivee,
        utilisateurId: userId,
        // Relevé déjà fait par l'arrivée du voyage.
        enregistrerCompteur: false,
      });
      inspectionCreee = { id: controle.inspection.id, conforme: controle.inspection.conforme };
      signalements.push(...controle.signalements);
    }

    // Reçus péage → documents liés au voyage
    for (const rp of recusPeage) {
      await tx.document.create({
        data: {
          nom: rp.nomFichier || "Ticket péage",
          type: "recu_peage",
          categorie: "voyage",
          entiteType: "VOYAGE",
          entiteId: id,
          cheminFichier: rp.url,
          nomFichier: rp.nomFichier,
          mimeType: rp.mimeType,
          tailleOctets: rp.tailleOctets,
        },
      });
    }

    // Compteur : avance seulement (jamais de recul) + maintenances en retard.
    await avancerKilometrage(voyageExistant.camionId, kmArrivee, tx, {
      source: "voyage_arrivee",
      sourceId: id,
      date: dateFinVoyage,
      utilisateurId: userId,
    });
    await recalculerBudgetCamion(voyageExistant.camionId, tx);

    // Camion → en_service si aucun autre voyage actif
    const autresVoyagesActifs = await tx.voyage.count({
      where: { camionId: voyageExistant.camionId, statut: "EN_COURS", id: { not: id } },
    });
    if (autresVoyagesActifs === 0) {
      await tx.camion.updateMany({
        where: { id: voyageExistant.camionId, statut: { in: ["en_attente", "en_mission"] } },
        data: { statut: "en_service" },
      });
    }
    // Immobilisation demandée explicitement (défaut critique constaté au retour).
    if (immobiliser) {
      await tx.camion.update({ where: { id: voyageExistant.camionId }, data: { statut: "en_panne" } });
    }

    const distanceParcourue = kmArrivee - voyageExistant.kilometrageDepart;
    const consommationMoyenne =
      distanceParcourue > 0 && litresConsommes
        ? Math.round((litresConsommes / distanceParcourue) * 1000) / 10
        : null;
    const totalReel = carburantTotal + coutPeages + autresCouts + panneTotal;
    const previsionCarburant = avant.previsionCarburant;
    const ecartCarburant = previsionCarburant > 0 ? carburantTotal - previsionCarburant : null;

    return {
      numeroVoyage: voyageExistant.numeroVoyage,
      signalements,
      inspection: inspectionCreee,
      immobiliser,
      response: {
        id,
        statut: "CLOTURE",
        inspection: inspectionCreee,
        signalements,
        kilometrageDepart: voyageExistant.kilometrageDepart,
        kilometrageArrivee: kmArrivee,
        distanceParcourue,
        synthese: {
          litresConsommes,
          prixLitre: prixLitreParam,
          // Carburant réel total du voyage (tickets + clôture) ; montant déclaré à part.
          coutCarburant: carburantTotal,
          coutCarburantCloture: coutCarburant,
          coutPeages,
          autresCouts,
          coutPanne: panneTotal,
          totalReel,
          budgetPrevision: previsionCarburant,
          // Écart carburant uniquement (réel carburant − prévision carburant) ;
          // péages, autres frais et panne sont renvoyés séparément.
          ecartBudget: ecartCarburant,
          ecartCarburant,
          consommationMoyenne,
        },
      },
    };
  });
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const { id: idParam } = await params;
    const id = parseId(idParam);
    const body = await readJsonObject(request);

    if (body.action === "terminer") {
      const { numeroVoyage, response, signalements, inspection, immobiliser } = await cloturerVoyage(id, body, auth.userId);
      const s = response.synthese;
      await logHistory(
        "update",
        "voyage",
        id,
        `Clôture du voyage ${numeroVoyage} : coût réel ${formatMontant(s.totalReel)}, ${s.litresConsommes ?? 0} L, ${response.distanceParcourue} km${
          inspection ? ` · contrôle au retour ${inspection.conforme ? "conforme" : "avec défauts"}` : ""
        }${immobiliser ? " · camion immobilisé" : ""}`,
        auth.userId
      );
      for (const sg of signalements.filter((x) => x.nouveau)) {
        await logHistory("create", "signalement", sg.id, `Signalement créé à la clôture du voyage ${numeroVoyage} : ${sg.titre} (${sg.gravite})`, auth.userId);
      }
      return NextResponse.json(response);
    }

    // Modification simple (liste blanche de champs)
    const voyage = await prisma.$transaction(async (tx) => {
      const existant = await tx.voyage.findUnique({
        where: { id },
        include: { apprentis: { select: { id: true } } },
      });
      if (!existant) throw new ApiError("Voyage introuvable", 404);

      const data: Prisma.VoyageUncheckedUpdateInput = {};
      if (body.destination !== undefined) {
        data.destination = reqString(body.destination, "Destination", 200);
      }
      if (body.observations !== undefined) data.observations = optString(body.observations, 5000);
      const dateDebut = optDate(body.dateDebut, "Date de début");
      if (dateDebut) {
        if (existant.dateFin && dateDebut > existant.dateFin) {
          throw new ApiError("La date de début ne peut pas être postérieure à la date de fin.");
        }
        data.dateDebut = dateDebut;
      }
      const kmDepart = optInt(body.kilometrageDepart, "Kilométrage de départ", { min: 0 });
      if (kmDepart !== null) {
        if (existant.kilometrageArrivee !== null && kmDepart >= existant.kilometrageArrivee) {
          throw new ApiError(
            `Le kilométrage de départ doit rester inférieur à l'arrivée (${existant.kilometrageArrivee} km).`
          );
        }
        data.kilometrageDepart = kmDepart;
      }

      const nouveauChauffeur =
        body.chauffeurId !== undefined && body.chauffeurId !== ""
          ? optId(body.chauffeurId, "Chauffeur")
          : undefined;
      const nouveauxApprentis = Array.isArray(body.apprentiIds)
        ? idList(body.apprentiIds, "Apprentis", 10)
        : undefined;

      if (nouveauChauffeur !== undefined || nouveauxApprentis !== undefined) {
        const chauffeurId = nouveauChauffeur !== undefined ? nouveauChauffeur : existant.chauffeurId;
        const apprentiIds = nouveauxApprentis ?? existant.apprentis.map((a) => a.id);
        if (existant.statut === "EN_COURS") {
          await verifierDisponibilite(tx, { chauffeurId, apprentiIds, excludeVoyageId: id });
        } else if (chauffeurId && apprentiIds.includes(chauffeurId)) {
          throw new ApiError("Le chauffeur ne peut pas être aussi apprenti du même voyage");
        }
        if (nouveauChauffeur !== undefined) {
          data.chauffeurId = nouveauChauffeur;
          await tx.carburant.updateMany({
            where: { voyageId: id },
            data: { chauffeurId: nouveauChauffeur },
          });
        }
        if (nouveauxApprentis !== undefined) {
          data.apprentis = { set: nouveauxApprentis.map((apId) => ({ id: apId })) };
        }
      }

      return tx.voyage.update({ where: { id }, data });
    });

    await logHistory("update", "voyage", id, `Modification du voyage ${voyage.numeroVoyage}`, auth.userId);

    return NextResponse.json(await signerUrlsStockage(voyage));
  } catch (error) {
    return handleApiError(error, "PUT /api/voyages/[id]", "Erreur lors de la mise à jour du voyage");
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const { id: idParam } = await params;
    const id = parseId(idParam);

    const voyage = await prisma.$transaction(async (tx) => {
      const v = await tx.voyage.findUnique({
        where: { id },
        select: { camionId: true, numeroVoyage: true, statut: true },
      });
      if (!v) throw new ApiError("Voyage introuvable", 404);

      // Un voyage clôturé porte des dépenses réelles (supprimées en cascade avec son
      // dossier carburant) : suppression réservée à l'administrateur.
      if (v.statut === "CLOTURE" && auth.role !== "admin") {
        throw new ApiError(
          "Seul un administrateur peut supprimer un voyage clôturé (ses dépenses seraient effacées).",
          403
        );
      }

      await tx.voyage.delete({ where: { id } });
      await supprimerRelevesSource(tx, "voyage_depart", id);
      await supprimerRelevesSource(tx, "voyage_arrivee", id);

      // Libère le camion s'il n'a plus de voyage en cours
      const actifs = await tx.voyage.count({
        where: { camionId: v.camionId, statut: "EN_COURS" },
      });
      if (actifs === 0) {
        await tx.camion.updateMany({
          where: { id: v.camionId, statut: { in: ["en_attente", "en_mission"] } },
          data: { statut: "en_service" },
        });
      }
      await recalculerBudgetCamion(v.camionId, tx);
      return v;
    });

    await logHistory("delete", "voyage", id, `Suppression du voyage ${voyage.numeroVoyage}`, auth.userId);
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/voyages/[id]", "Erreur lors de la suppression");
  }
}

// PATCH /api/voyages/[id] - { action: "annuler" } : voyage EN_COURS → ANNULE.
// Libère le camion (en_service) sans toucher au kilométrage ; le dossier carburant est clôturé
// (les dépenses déjà saisies restent comptabilisées).
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireWrite();
    if (auth instanceof NextResponse) return auth;

    const { id: idParam } = await params;
    const id = parseId(idParam);
    const body = await readJsonObject(request);
    if (body.action !== "annuler") {
      return NextResponse.json({ error: "Action non prise en charge (attendu : annuler)" }, { status: 400 });
    }
    const motif = optString(body.motif, 1000);

    const voyage = await prisma.$transaction(async (tx) => {
      const v = await tx.voyage.findUnique({
        where: { id },
        select: { id: true, statut: true, camionId: true, numeroVoyage: true, observations: true },
      });
      if (!v) throw new ApiError("Voyage introuvable", 404);
      if (v.statut !== "EN_COURS") {
        throw new ApiError("Seul un voyage en cours peut être annulé.", 409);
      }
      const updated = await tx.voyage.update({
        where: { id },
        data: {
          statut: "ANNULE",
          dateFin: new Date(),
          observations: motif
            ? [v.observations, `Annulation : ${motif}`].filter(Boolean).join(" — ")
            : v.observations,
        },
      });
      await tx.carburant.updateMany({ where: { voyageId: id }, data: { statut: "CLOTURE" } });
      const actifs = await tx.voyage.count({ where: { camionId: v.camionId, statut: "EN_COURS" } });
      if (actifs === 0) {
        await tx.camion.updateMany({
          where: { id: v.camionId, statut: { in: ["en_attente", "en_mission"] } },
          data: { statut: "en_service" },
        });
      }
      await recalculerBudgetCamion(v.camionId, tx);
      return updated;
    });

    await logHistory("update", "voyage", id, `Annulation du voyage ${voyage.numeroVoyage}`, auth.userId);
    return NextResponse.json(voyage);
  } catch (error) {
    return handleApiError(error, "PATCH /api/voyages/[id]", "Erreur lors de l'annulation du voyage");
  }
}
