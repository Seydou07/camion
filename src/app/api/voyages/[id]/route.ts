import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import { validateBudgetCamion, recalculerBudgetCamion } from "@/lib/budget-server";
import { canWrite } from "@/lib/rbac";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: idParam } = await params;
    const id = parseInt(idParam);

    if (isNaN(id)) {
      return NextResponse.json({ error: "ID invalide" }, { status: 400 });
    }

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

    return NextResponse.json(voyage);
  } catch (error) {
    console.error("Erreur GET /api/voyages/[id]:", error);
    return NextResponse.json(
      { error: "Erreur lors de la récupération du voyage" },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const canEdit = await canWrite();
    if (!canEdit) {
      return NextResponse.json({ error: "Non autorisé : opération réservée aux administrateurs et gestionnaires" }, { status: 403 });
    }

    const { id: idParam } = await params;
    const id = parseInt(idParam);
    const body = await request.json();

    if (body.action === "terminer") {
      if (!body.kilometrageArrivee || !body.dateFin) {
        return NextResponse.json(
          { error: "Le kilométrage d'arrivée et la date de fin sont requis." },
          { status: 400 }
        );
      }

      const kmArrivee = parseInt(body.kilometrageArrivee);
      const voyageExistant = await prisma.voyage.findUnique({
        where: { id },
        include: { carburant: true },
      });

      if (!voyageExistant) {
        return NextResponse.json({ error: "Voyage introuvable" }, { status: 404 });
      }

      if (kmArrivee <= voyageExistant.kilometrageDepart) {
        return NextResponse.json(
          { error: `Le kilométrage d'arrivée doit être supérieur au départ (${voyageExistant.kilometrageDepart} km).` },
          { status: 400 }
        );
      }

      const coutCarburant = parseFloat(body.coutCarburant) || 0;
      const coutPeages   = parseFloat(body.coutPeages)   || 0;
      const autresCouts  = parseFloat(body.autresCouts)  || 0;

      // Prix du litre selon le type de carburant du voyage (paramètres globaux)
      const estSuper = !!voyageExistant.typeCarburant && /super|91/i.test(voyageExistant.typeCarburant);
      const prixParams = await prisma.parametreGlobal.findMany({
        where: { cle: { in: ["prix_litre_diesel", "prix_litre_super91"] } },
      });
      const prixMap = new Map(prixParams.map((p) => [p.cle, p.valeur]));
      const prixLitreParam =
        Number(prixMap.get(estSuper ? "prix_litre_super91" : "prix_litre_diesel")) || null;

      const litresConsommes =
        coutCarburant > 0 && prixLitreParam
          ? Math.round((coutCarburant / prixLitreParam) * 100) / 100
          : null;

      // Panne en route → réparation imputée au budget véhicule
      const panne = body.panne && body.panne.description ? body.panne : null;
      const panneTotal = panne
        ? (parseFloat(panne.mainOeuvreCout) || 0) +
          (panne.pieces || []).reduce(
            (s: number, p: { quantite?: string | number; prixUnitaire?: string | number }) =>
              s + (parseFloat(String(p.quantite || 0)) || 0) * (parseFloat(String(p.prixUnitaire || 0)) || 0),
            0
          )
        : 0;

      if (panneTotal > 0) {
        const bc = await validateBudgetCamion(voyageExistant.camionId, panneTotal);
        if (!bc.ok) {
          return NextResponse.json({ error: bc.error }, { status: 400 });
        }
      }

      const dateFinVoyage = new Date(body.dateFin);

      // Transaction : tout ou rien
      await prisma.$transaction(async (tx) => {
        await tx.voyage.update({
          where: { id },
          data: {
            statut: "CLOTURE",
            kilometrageArrivee: kmArrivee,
            dateFin: dateFinVoyage,
            observations: body.observations || null,
            coutCarburantReel: coutCarburant > 0 ? coutCarburant : null,
            coutPeages,
            autresCouts,
            panneEnRoute: !!panne,
            notesRetour: body.notesRetour || null,
            litresConsommes,
          },
        });

        // Dossier carburant → mouvement réel DEPENSE + reçus
        if (voyageExistant.carburant) {
          if (coutCarburant > 0) {
            const mv = await tx.mouvementCarburant.create({
              data: {
                carburantId: voyageExistant.carburant.id,
                dateOperation: dateFinVoyage,
                typeOperation: "DEPENSE",
                montant: coutCarburant,
                litres: litresConsommes,
                prixLitre: prixLitreParam,
                kilometrage: kmArrivee,
                commentaire: `Consommation réelle du voyage ${voyageExistant.numeroVoyage}`,
              },
            });

            for (const r of Array.isArray(body.recusCarburant) ? body.recusCarburant : []) {
              await tx.recuCarburant.create({
                data: {
                  mouvementId: mv.id,
                  cheminImage: r.url,
                  nomFichier: r.nomFichier || null,
                  mimeType: r.mimeType || null,
                  tailleOctets: r.tailleOctets ? parseInt(String(r.tailleOctets)) : null,
                  montantRecu: r.montant ? parseFloat(r.montant) : 0,
                  commentaire: "Reçu carburant scanné (clôture voyage)",
                },
              });
            }
          }

          await tx.carburant.update({
            where: { id: voyageExistant.carburant.id },
            data: { totalDepenses: coutCarburant, statut: "CLOTURE" },
          });
        }

        // Panne en route → réparation + pièces
        if (panne) {
          await tx.reparation.create({
            data: {
              camionId: voyageExistant.camionId,
              date: dateFinVoyage,
              type: "autre",
              garage: panne.garage || "Panne en route",
              description: panne.description,
              cout: panneTotal,
              kilometrage: kmArrivee,
              mainOeuvreCout: parseFloat(panne.mainOeuvreCout) || 0,
              mainOeuvreSource: "budget_vehicule",
              statut: "terminee",
              piecesChangees: {
                create: (panne.pieces || [])
                  .filter((p: { nom?: string }) => p.nom && p.nom.trim())
                  .map((p: { nom: string; quantite?: string | number; prixUnitaire?: string | number }) => ({
                    nom: p.nom.trim(),
                    quantite: parseInt(String(p.quantite || 1)) || 1,
                    prixUnitaire: parseFloat(String(p.prixUnitaire || 0)) || 0,
                    sourcePaiement: "budget_vehicule",
                  })),
              },
            },
          });
        }

        // Reçus péage → documents liés au voyage
        for (const rp of Array.isArray(body.recusPeage) ? body.recusPeage : []) {
          await tx.document.create({
            data: {
              nom: rp.nomFichier || "Ticket péage",
              type: "recu_peage",
              categorie: "voyage",
              entiteType: "VOYAGE",
              entiteId: id,
              cheminFichier: rp.url,
              nomFichier: rp.nomFichier || null,
              mimeType: rp.mimeType || null,
              tailleOctets: rp.tailleOctets ? parseInt(String(rp.tailleOctets)) : null,
            },
          });
        }
      });

      await prisma.camion.update({
        where: { id: voyageExistant.camionId },
        data: { kilometrageActuel: kmArrivee },
      });

      await prisma.maintenancePlanifiee.updateMany({
        where: {
          camionId: voyageExistant.camionId,
          statut: "planifie",
          kilometrageCible: { lte: kmArrivee },
        },
        data: { statut: "en_retard" },
      });

      await recalculerBudgetCamion(voyageExistant.camionId);

      // Remettre le statut du camion → en_service si aucun autre voyage actif
      const autresVoyagesActifs = await prisma.voyage.count({
        where: {
          camionId: voyageExistant.camionId,
          statut: "EN_COURS",
          id: { not: id },
        },
      });
      if (autresVoyagesActifs === 0) {
        await prisma.camion.update({
          where: { id: voyageExistant.camionId },
          data: { statut: "en_service" },
        });
      }

      const distanceParcourue = kmArrivee - voyageExistant.kilometrageDepart;
      const consommationMoyenne =
        distanceParcourue > 0 && litresConsommes
          ? Math.round((litresConsommes / distanceParcourue) * 1000) / 10
          : null;

      const totalReel = coutCarburant + coutPeages + autresCouts + panneTotal;

      await logHistory(
        "update",
        "voyage",
        id,
        `Clôture du voyage ${voyageExistant.numeroVoyage} : coût réel ${totalReel} F, ${litresConsommes ?? 0} L, ${distanceParcourue} km`
      );

      return NextResponse.json({
        id,
        statut: "CLOTURE",
        kilometrageDepart: voyageExistant.kilometrageDepart,
        kilometrageArrivee: kmArrivee,
        distanceParcourue,
        synthese: {
          litresConsommes,
          prixLitre: prixLitreParam,
          coutCarburant,
          coutPeages,
          autresCouts,
          coutPanne: panneTotal,
          totalReel,
          budgetPrevision: voyageExistant.montantPrevisionCarburant,
          ecartBudget: voyageExistant.montantPrevisionCarburant > 0
            ? totalReel - voyageExistant.montantPrevisionCarburant
            : null,
          consommationMoyenne,
        },
      });
    }

    const voyage = await prisma.voyage.update({
      where: { id },
      data: {
        destination: body.destination,
        kilometrageDepart: body.kilometrageDepart
          ? parseInt(body.kilometrageDepart)
          : undefined,
        dateDebut: body.dateDebut ? new Date(body.dateDebut) : undefined,
        chauffeurId: body.chauffeurId ? parseInt(body.chauffeurId) : undefined,
        apprentis: Array.isArray(body.apprentiIds)
          ? { set: body.apprentiIds.map((apId: string | number) => ({ id: parseInt(String(apId)) })) }
          : undefined,
      },
    });

    await logHistory("update", "voyage", id, `Modification du voyage ${voyage.numeroVoyage}`);

    return NextResponse.json(voyage);
  } catch (error) {
    console.error("Erreur PUT /api/voyages/[id]:", error);
    return NextResponse.json(
      { error: "Erreur lors de la mise à jour du voyage" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const canEdit = await canWrite();
    if (!canEdit) {
      return NextResponse.json({ error: "Non autorisé : opération réservée aux administrateurs et gestionnaires" }, { status: 403 });
    }

    const { id: idParam } = await params;
    const voyage = await prisma.voyage.findUnique({
      where: { id: parseInt(idParam) },
      select: { camionId: true, numeroVoyage: true },
    });
    await prisma.voyage.delete({
      where: { id: parseInt(idParam) },
    });
    if (voyage) {
      await recalculerBudgetCamion(voyage.camionId);
      await logHistory("delete", "voyage", parseInt(idParam), `Suppression du voyage ${voyage.numeroVoyage}`);
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Erreur DELETE /api/voyages/[id]:", error);
    return NextResponse.json(
      { error: "Erreur lors de la suppression" },
      { status: 500 }
    );
  }
}
