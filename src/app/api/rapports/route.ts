import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { calculBudgetConsomme } from "@/lib/budget";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";
// Activer le caching Vercel pour que la réponse soit instantanée (60 secondes)
export const revalidate = 60;

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const mois = searchParams.get("mois");
    const anneeStr = searchParams.get("annee") || String(new Date().getFullYear());
    const annee = parseInt(anneeStr);
    const camionIdsRaw = searchParams.get("camionIds");
    const camionIds = camionIdsRaw ? camionIdsRaw.split(",").map(Number).filter((n) => !isNaN(n)) : [];
    const typesRaw = searchParams.get("types");
    const types = typesRaw ? typesRaw.split(",") : ["carburant", "maintenance"];
    const showCarburant = types.includes("carburant");
    const showMaintenance = types.includes("maintenance");

    // ========================================================
    // 1. FILTRE TEMPOREL ET CAMION
    // ========================================================
    const dateFilter: Prisma.DateTimeFilter = {};
    if (mois) {
      const m = parseInt(mois);
      dateFilter.gte = new Date(annee, m - 1, 1);
      dateFilter.lt = new Date(annee, m, 1);
    } else {
      dateFilter.gte = new Date(annee, 0, 1);
      dateFilter.lt = new Date(annee + 1, 0, 1);
    }

    const whereCarburant: Prisma.MouvementCarburantWhereInput = { dateOperation: dateFilter };
    const whereReparation: Prisma.ReparationWhereInput = { date: dateFilter };

    if (camionIds.length > 0) {
      whereCarburant.carburant = { camionId: { in: camionIds } };
      whereReparation.camionId = { in: camionIds };
    }

    // ========================================================
    // 2. RÉCUPÉRATION DE TOUTES LES DONNÉES EN 1 SEUL PASSAGE (OPTIMISATION)
    // ========================================================

    // Fetch TOUS les mouvements carburants en une requête
    const mouvementsCarburant = await prisma.mouvementCarburant.findMany({
      where: whereCarburant,
      include: { carburant: { select: { camionId: true } } },
    });

    // Fetch TOUTES les réparations en une requête
    const reparations = await prisma.reparation.findMany({
      where: whereReparation,
      include: { piecesChangees: true },
    });

    // Fetch TOUS les voyages de la période (consommation réelle)
    const voyages = await prisma.voyage.findMany({
      where: {
        dateDebut: dateFilter,
        ...(camionIds.length > 0 ? { camionId: { in: camionIds } } : {}),
      },
      select: {
        camionId: true,
        numeroVoyage: true,
        destination: true,
        statut: true,
        typeCarburant: true,
        kilometrageDepart: true,
        kilometrageArrivee: true,
        montantPrevisionCarburant: true,
        litresConsommes: true,
        coutCarburantReel: true,
      },
    });

    // Fetch TOUS les camions en une requête
    const camions = await prisma.camion.findMany({
      include: { chauffeur: true },
      where: camionIds.length > 0 ? { id: { in: camionIds } } : {},
    });

    // Coût carburant total
    const coutCarburant = showCarburant
      ? mouvementsCarburant.reduce((sum, m) => sum + m.montant, 0)
      : 0;

    // Coût réparations total
    const coutReparations = showMaintenance
      ? reparations.reduce((sum, r) => sum + r.cout, 0)
      : 0;

    // Coût Total Exploitation
    const coutTotalExploitation = coutCarburant + coutReparations;

    // Camions en service
    const totalCamions = camions.length;
    const camionsEnService = camions.filter((c) => c.statut === "en_service").length;

    // Nombre d'alertes de maintenance (en retard)
    const nbAlertesMaintenance = await prisma.maintenancePlanifiee.count({
      where: {
        statut: "en_retard",
        ...(camionIds.length > 0 ? { camionId: { in: camionIds } } : {}),
      },
    });

    // ========================================================
    // 3. ÉVOLUTION MENSUELLE DES DÉPENSES (Carburant vs Maintenance)
    // ========================================================
    const evolutionMensuelle = [];
    const moisLabels = [
      "Jan", "Fév", "Mar", "Avr", "Mai", "Juin",
      "Juil", "Aoû", "Sep", "Oct", "Nov", "Déc"
    ];

    // Créer un index pour grouper les mouvements et réparations par mois
    const mouvementsParMois: Record<number, { montant: number; litres: number }[]> = {};
    const reparationsParMois: Record<number, number[]> = {};

    for (let i = 0; i < 12; i++) {
      mouvementsParMois[i] = [];
      reparationsParMois[i] = [];
    }

    // Grouper les mouvements par mois
    mouvementsCarburant.forEach((m) => {
      const moisM = m.dateOperation.getMonth();
      if (m.dateOperation.getFullYear() === annee) {
        mouvementsParMois[moisM].push({ montant: m.montant, litres: m.litres || 0 });
      }
    });

    // Grouper les réparations par mois
    reparations.forEach((r) => {
      const moisR = r.date.getMonth();
      if (r.date.getFullYear() === annee) {
        reparationsParMois[moisR].push(r.cout);
      }
    });

    for (let i = 0; i < 12; i++) {
      const carbMois = showCarburant ? mouvementsParMois[i].reduce((a, m) => a + m.montant, 0) : 0;
      const repMois = showMaintenance ? reparationsParMois[i].reduce((a, b) => a + b, 0) : 0;

      evolutionMensuelle.push({
        name: moisLabels[i],
        "Carburant": carbMois,
        "Maintenance": repMois,
      });
    }

    // ========================================================
    // 4. COMPARATIF PAR CAMION (TRÈS OPTIMISÉ : NO MORE N+1)
    // ========================================================

    // Créer des index par camionId pour grouper les données rapidement
    const mouvementsParCamionId: Record<number, typeof mouvementsCarburant> = {};
    const reparationsParCamionId: Record<number, typeof reparations> = {};
    const voyagesParCamionId: Record<number, typeof voyages> = {};

    camions.forEach((c) => {
      mouvementsParCamionId[c.id] = [];
      reparationsParCamionId[c.id] = [];
      voyagesParCamionId[c.id] = [];
    });

    mouvementsCarburant.forEach((m) => {
      const camionId = m.carburant.camionId;
      if (mouvementsParCamionId[camionId]) {
        mouvementsParCamionId[camionId].push(m);
      }
    });

    reparations.forEach((r) => {
      if (reparationsParCamionId[r.camionId]) {
        reparationsParCamionId[r.camionId].push(r);
      }
    });

    voyages.forEach((v) => {
      if (voyagesParCamionId[v.camionId]) {
        voyagesParCamionId[v.camionId].push(v);
      }
    });

    const comparatifCamions = camions.map((camion) => {
      const mMoisCamion = mouvementsParCamionId[camion.id] || [];
      const rCamion = reparationsParCamionId[camion.id] || [];
      const vCamion = voyagesParCamionId[camion.id] || [];

      const carbC = showCarburant ? mMoisCamion.reduce((sum, m) => sum + m.montant, 0) : 0;
      const repC = showMaintenance ? rCamion.reduce((sum, r) => sum + r.cout, 0) : 0;
      const coutTotalC = carbC + repC;

      // Litres achetés (tickets / mouvements)
      const litresAchetes = showCarburant
        ? mMoisCamion.reduce((sum, m) => sum + (m.litres || 0), 0)
        : 0;

      // Consommation réelle issue des voyages clôturés
      let litresConsommesVoyages = 0;
      let kmParcourus = 0;
      vCamion.forEach((v) => {
        litresConsommesVoyages += v.litresConsommes || 0;
        const km = (v.kilometrageArrivee ?? 0) - v.kilometrageDepart;
        if (km > 0) kmParcourus += km;
      });
      const consoMoyenne =
        kmParcourus > 0 && litresConsommesVoyages > 0
          ? Math.round((litresConsommesVoyages / kmParcourus) * 1000) / 10
          : 0;

      const budgetConsomme = calculBudgetConsomme(carbC, rCamion);

      return {
        id: camion.id,
        immatriculation: camion.immatriculation,
        marque: camion.marque,
        statut: camion.statut,
        capacite: camion.capaciteTonnes,
        dotationAnnuelle: camion.dotationAnnuelle || 0,
        budgetConsomme,
        chauffeurNom: camion.chauffeur
          ? `${camion.chauffeur.prenom || ""} ${camion.chauffeur.nom}`
          : "Non assigné",
        kilometrage: camion.kilometrageActuel,
        carburant: carbC,
        litres: litresAchetes,
        reparation: repC,
        coutTotal: coutTotalC,
        nbVoyages: vCamion.length,
        litresConsommes: litresConsommesVoyages,
        kmParcourus,
        consoMoyenne,
      };
    });

    // ========================================================
    // 5. RÉPARTITION DES DÉPENSES
    // ========================================================
    const repartitionCharges = [
      ...(showCarburant && coutCarburant > 0 ? [{ name: "Carburant", value: coutCarburant }] : []),
      ...(showMaintenance && coutReparations > 0 ? [{ name: "Maintenance", value: coutReparations }] : []),
    ];

    // ========================================================
    // 6. FRÉQUENCE CARBURANT ET MAINTENANCE (OPTIMISÉ)
    // ========================================================
    const frequenceCarburant = [];
    const frequenceMaintenance = [];

    for (let i = 0; i < 12; i++) {
      const nMois = showCarburant ? mouvementsParMois[i].length : 0;
      const montantMois = showCarburant ? mouvementsParMois[i].reduce((a, m) => a + m.montant, 0) : 0;
      const litresMois = showCarburant ? mouvementsParMois[i].reduce((a, m) => a + m.litres, 0) : 0;
      frequenceCarburant.push({
        name: moisLabels[i],
        pleins: nMois,
        litres: litresMois,
        montant: montantMois,
      });

      const nRMois = showMaintenance ? reparationsParMois[i].length : 0;
      const montantRMois = showMaintenance ? reparationsParMois[i].reduce((a, b) => a + b, 0) : 0;
      frequenceMaintenance.push({
        name: moisLabels[i],
        interventions: nRMois,
        montant: montantRMois,
      });
    }

    // ========================================================
    // 7. BUDGET GLOBAL
    // ========================================================
    let budgetGlobal = 0;
    try {
      const budgetParam = await prisma.parametreGlobal.findUnique({
        where: { cle: "budget_annuel_global" },
      });
      if (budgetParam) {
        budgetGlobal = parseFloat(budgetParam.valeur);
      }
    } catch (e) {
      console.error("Erreur budget:", e);
    }

    const budgetConsommeGlobal = coutCarburant + coutReparations;
    const budgetRestantGlobal = budgetGlobal - budgetConsommeGlobal;

    // ========================================================
    // 8. STATISTIQUES VOYAGES (consommation réelle)
    // ========================================================
    const voyagesTermines = voyages.filter((v) => v.statut === "CLOTURE");
    const statsVoyages = {
      nombre: voyages.length,
      nombreTermines: voyagesTermines.length,
      litresAchetesTotal: mouvementsCarburant.reduce((sum, m) => sum + (m.litres || 0), 0),
      litresConsommesTotal: voyages.reduce((sum, v) => sum + (v.litresConsommes || 0), 0),
      budgetPrevisionTotal: voyages.reduce((sum, v) => sum + v.montantPrevisionCarburant, 0),
      coutReelTotal: voyages.reduce((sum, v) => sum + (v.coutCarburantReel || 0), 0),
    };

    const dotationTotale = camions.reduce((sum, c) => sum + (c.dotationAnnuelle || 0), 0);

    const budgetParVehicule = comparatifCamions.map((c) => ({
      immatriculation: c.immatriculation,
      dotation: c.dotationAnnuelle,
      consomme: c.budgetConsomme,
    }));

    return NextResponse.json({
      coutCarburant,
      coutReparations,
      coutTotalExploitation,
      totalCamions,
      camionsEnService,
      nbAlertesMaintenance,
      evolutionMensuelle,
      comparatifCamions,
      repartitionCharges,
      frequenceCarburant,
      frequenceMaintenance,
      budgetGlobal,
      budgetConsommeGlobal,
      budgetRestantGlobal,
      dotationTotale,
      budgetParVehicule,
      statsVoyages,
    });
  } catch (error) {
    console.error("Erreur GET /api/rapports:", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement des rapports" },
      { status: 500 }
    );
  }
}
