import { NextResponse } from 'next/server';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

export async function POST(request: Request) {
  try {
    const { password } = await request.json();

    // Vérification du mot de passe admin
    if (password !== 'admin123') {
      return NextResponse.json({ error: 'Mot de passe incorrect' }, { status: 401 });
    }

    console.log("Nettoyage complet de la base de données...");

    await prisma.recuCarburant.deleteMany();
    await prisma.mouvementCarburant.deleteMany();
    await prisma.carburant.deleteMany();
    await prisma.voyage.deleteMany();
    await prisma.pieceChangee.deleteMany();
    await prisma.reparation.deleteMany();
    await prisma.maintenancePlanifiee.deleteMany();
    await prisma.carteCarburant.deleteMany();
    await prisma.camion.deleteMany();
    await prisma.chauffeur.deleteMany();
    await prisma.parametreGlobal.deleteMany();
    await prisma.user.deleteMany();

    console.log("Base de données nettoyée.");

    // 1. Admin user
    const hashedPassword = await bcrypt.hash("admin123", 10);
    await prisma.user.create({
      data: { email: "admin@gmail.com", password: hashedPassword, name: "Admin TruckManager", role: "admin" },
    });
    console.log("Utilisateur admin créé.");

    // 2. Chauffeurs depuis l'image
    const chauffeursData = [
      { nom: "Ouedraogo", prenom: "Justin Pinguedbamba", telephone: "76244609/58655334", numeroCnib: "8175449568", dateExpirationCnib: new Date("2032-10-17"), statut: "actif" },
      { nom: "Haidara", prenom: "Aboucacar", telephone: "", numeroCnib: "", dateExpirationCnib: null, statut: "actif" },
    ];

    const chauffeurs = [];
    for (const c of chauffeursData) {
      const ch = await prisma.chauffeur.create({ data: c });
      chauffeurs.push(ch);
    }
    console.log(`${chauffeurs.length} chauffeurs créés.`);

    // 3. Budget global 35 000 000
    await prisma.parametreGlobal.upsert({
      where: { cle: "budget_annuel_global" },
      update: { valeur: "35000000" },
      create: { cle: "budget_annuel_global", valeur: "35000000", description: "Budget annuel total pour la flotte" },
    });
    console.log("Budget global de 35 000 000 F CFA inséré.");

    // Seuils d'alerte par défaut
    const defaultAlerts = [
      { cle: "alerts_vidange_km", valeur: "1000", description: "Intervalle de vidange par défaut (km)" },
      { cle: "alerts_assurance_jours", valeur: "30", description: "Seuil d'alerte avant expiration d'assurance (jours)" },
      { cle: "alerts_visite_jours", valeur: "30", description: "Seuil d'alerte avant expiration de visite technique (jours)" },
    ];
    for (const a of defaultAlerts) {
      await prisma.parametreGlobal.upsert({
        where: { cle: a.cle },
        update: { valeur: a.valeur },
        create: { cle: a.cle, valeur: a.valeur, description: a.description },
      });
    }
    console.log("Seuils d'alerte par défaut insérés.");

    // 4. Camions depuis l'image
    const camionsData = [
      {
        immatriculation: "7727 G8 03", marque: "Non spécifié", modele: "Non spécifié",
        kilometrageActuel: 68184, kilometrageProchaineVidange: 73184,
        dateExpirationCarteGrise: new Date("2035-09-24"),
        dateDebutVisiteTechnique: new Date("2026-06-19"), prochaineVisite: new Date("2027-06-18"),
        compagnieAssurance: "Raynal assurance", numeroPoliceAssurance: "209-20000469",
        dateDebutAssurance: new Date("2026-06-16"), echeanceAssurance: new Date("2027-05-12"),
        capaciteTonnes: 20, statut: "en_service",
      },
      {
        immatriculation: "6157 E2 03", marque: "Non spécifié", modele: "Non spécifié",
        kilometrageActuel: 0, kilometrageProchaineVidange: null,
        dateExpirationCarteGrise: new Date("2031-05-20"),
        dateDebutVisiteTechnique: new Date("2026-06-16"), prochaineVisite: null,
        compagnieAssurance: null, numeroPoliceAssurance: null,
        dateDebutAssurance: null, echeanceAssurance: new Date("2027-05-12"),
        capaciteTonnes: 20, statut: "en_service",
      },
    ];

    const camions = [];
    for (let i = 0; i < camionsData.length; i++) {
      const c = camionsData[i];
      const camion = await prisma.camion.create({
        data: {
          immatriculation: c.immatriculation,
          marque: c.marque,
          modele: c.modele,
          kilometrageActuel: c.kilometrageActuel,
          kilometrageProchaineVidange: c.kilometrageProchaineVidange,
          dateExpirationCarteGrise: c.dateExpirationCarteGrise,
          dateDebutVisiteTechnique: c.dateDebutVisiteTechnique,
          prochaineVisite: c.prochaineVisite,
          compagnieAssurance: c.compagnieAssurance,
          numeroPoliceAssurance: c.numeroPoliceAssurance,
          dateDebutAssurance: c.dateDebutAssurance,
          echeanceAssurance: c.echeanceAssurance,
          capaciteTonnes: c.capaciteTonnes,
          frequenceVidange: 5000,
          dotationAnnuelle: 1500000,
          budgetConsomme: 0,
          budgetRestant: 1500000,
          carburant: "Diesel",
          transmission: "Manuelle",
          statut: c.statut,
          chauffeurId: chauffeurs[i].id,
        },
      });
      camions.push(camion);
    }
    console.log(`${camions.length} camions créés avec les données de l'image.`);

    // 5. Maintenance planifiée — 1000 km pour chaque camion
    for (const camion of camions) {
      await prisma.maintenancePlanifiee.create({
        data: {
          camionId: camion.id,
          type: "vidange",
          description: "Première vidange moteur après mise en service",
          frequenceKilometrage: 1000,
          kilometrageDernier: 0,
          kilometrageCible: 1000,
          statut: "planifie",
        },
      });
    }
    console.log("Maintenances planifiées créées (intervalle 1000 km).");

    console.log("Seeding terminé avec succès !");

    return NextResponse.json({ 
      success: true, 
      message: "Base de données initialisée avec succès",
      chauffeurs: chauffeurs.length,
      camions: camions.length
    });

  } catch (error) {
    console.error("Erreur lors du seed:", error);
    return NextResponse.json({ 
      error: "Erreur lors de l'initialisation de la base de données",
      details: error instanceof Error ? error.message : "Erreur inconnue"
    }, { status: 500 });
  } finally {
    await prisma.$disconnect();
  }
}
