import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/api";
import { brand } from "@/config/brand";

export const dynamic = "force-dynamic";

/** Comparaison en temps constant (empêche de deviner le secret caractère par caractère). */
function secretValide(fourni: unknown, attendu: string): boolean {
  if (typeof fourni !== "string" || fourni.length === 0) return false;
  const a = createHash("sha256").update(fourni).digest();
  const b = createHash("sha256").update(attendu).digest();
  return timingSafeEqual(a, b);
}

/**
 * POST /api/admin/seed — RÉINITIALISE TOUTE LA BASE puis charge le jeu de données initial.
 *
 * Garde-fous :
 *  - désactivé si ADMIN_SEED_SECRET n'est pas défini (404) ;
 *  - en production, désactivé sauf si ALLOW_ADMIN_SEED=true ;
 *  - le secret (champ "secret" ou "password" du corps) est TOUJOURS exigé, comparé en temps constant ;
 *  - si la base contient déjà des utilisateurs : session administrateur ET confirmation
 *    { "confirmation": "REINITIALISER" } exigées en plus du secret ;
 *  - le mot de passe admin n'est plus codé en dur : ADMIN_SEED_PASSWORD (≥ 12 caractères)
 *    ou mot de passe aléatoire renvoyé UNE seule fois dans la réponse.
 */
export async function POST(request: Request) {
  try {
    const seedSecret = process.env.ADMIN_SEED_SECRET;
    if (!seedSecret || seedSecret.length < 16) {
      return NextResponse.json({ error: "Introuvable" }, { status: 404 });
    }
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_ADMIN_SEED !== "true") {
      return NextResponse.json({ error: "Introuvable" }, { status: 404 });
    }

    let body: Record<string, unknown> = {};
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      body = {};
    }

    if (!secretValide(body.secret ?? body.password, seedSecret)) {
      return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
    }

    const nbUtilisateurs = await prisma.user.count();
    if (nbUtilisateurs > 0) {
      const auth = await getAuthContext();
      if (!auth || auth.role !== "admin") {
        return NextResponse.json(
          { error: "Base déjà initialisée : session administrateur requise" },
          { status: 403 }
        );
      }
      if (body.confirmation !== "REINITIALISER") {
        return NextResponse.json(
          {
            error:
              'Cette opération efface TOUTES les données. Renvoyez { "confirmation": "REINITIALISER" } pour confirmer.',
          },
          { status: 400 }
        );
      }
    }

    const envPassword = process.env.ADMIN_SEED_PASSWORD;
    if (envPassword && envPassword.length < 12) {
      return NextResponse.json(
        { error: "ADMIN_SEED_PASSWORD doit contenir au moins 12 caractères" },
        { status: 400 }
      );
    }
    const adminPassword = envPassword || randomBytes(12).toString("base64url");
    const adminEmail = (process.env.ADMIN_SEED_EMAIL || "admin@example.com").trim().toLowerCase();

    console.log("Réinitialisation de la base de données (seed)...");

    await prisma.$transaction([
      prisma.recuCarburant.deleteMany(),
      prisma.mouvementCarburant.deleteMany(),
      prisma.carburant.deleteMany(),
      prisma.voyage.deleteMany(),
      prisma.pieceChangee.deleteMany(),
      prisma.reparation.deleteMany(),
      prisma.maintenancePlanifiee.deleteMany(),
      prisma.carteCarburant.deleteMany(),
      prisma.camion.deleteMany(),
      prisma.chauffeur.deleteMany(),
      prisma.parametreGlobal.deleteMany(),
      prisma.document.deleteMany(),
      prisma.historyLog.deleteMany(),
      prisma.user.deleteMany(),
    ]);

    // 1. Admin user
    const hashedPassword = await bcrypt.hash(adminPassword, 12);
    await prisma.user.create({
      data: { email: adminEmail, password: hashedPassword, name: `Admin ${brand.name}`, role: "admin", doitChangerMotDePasse: true },
    });

    // 2. Chauffeurs depuis les données complètes
    const chauffeursData = [
      { nom: "Ouedraogo", prenom: "Justin Pinguedbamba", telephone: "76244609/58655334", numeroCnib: "8175449568", dateExpirationCnib: new Date("2032-10-17"), statut: "actif" },
      { nom: "ILBOUDO", prenom: "P VICTOR", telephone: "74695758", numeroCnib: "B175449568", dateExpirationCnib: new Date("2032-10-17"), statut: "actif" },
      { nom: "Ouedraogo", prenom: "Yahaya", telephone: "76300816/69932758", numeroCnib: "B15083852", dateExpirationCnib: new Date("2030-07-19"), statut: "actif" },
      { nom: "Sinare", prenom: "Ousseni", telephone: "73345766/67300713", numeroCnib: "B16678978", dateExpirationCnib: new Date("2032-01-25"), statut: "actif" },
      { nom: "Tiemtore", prenom: "Wahabo", telephone: "58920257", numeroCnib: "B19702295", dateExpirationCnib: new Date("2034-03-12"), statut: "actif" },
      { nom: "Sore", prenom: "Adama", telephone: "54123455", numeroCnib: "", dateExpirationCnib: null, statut: "actif" },
      { nom: "Haidara", prenom: "Aboucacar", telephone: "74421138", numeroCnib: "B10175444", dateExpirationCnib: new Date("2028-06-06"), statut: "actif" },
      { nom: "Mamadou", prenom: "TRACTEUR", telephone: "57160343", numeroCnib: "", dateExpirationCnib: null, statut: "actif" },
      { nom: "Mamadou", prenom: "PLATEAU", telephone: "57160343", numeroCnib: "", dateExpirationCnib: null, statut: "actif" },
      { nom: "Compaore", prenom: "bernabe TRACTEUR", telephone: "79714854", numeroCnib: "B13376479", dateExpirationCnib: new Date("2030-11-24"), statut: "actif" },
      { nom: "Compaore", prenom: "bernabe BENNE CLINKER", telephone: "79714854", numeroCnib: "B13376479", dateExpirationCnib: new Date("2030-11-24"), statut: "actif" },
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

    // 4. Camions depuis les données complètes
    const camionsData = [
      {
        immatriculation: "7727 G8 03", marque: "Non spécifié", modele: "Non spécifié",
        dateMiseService: new Date("2024-01-01"),
        kilometrageActuel: 68184, kilometrageProchaineVidange: 73184,
        dateExpirationCarteGrise: new Date("2035-09-24"),
        dateDebutVisiteTechnique: new Date("2026-06-19"), prochaineVisite: new Date("2027-06-18"),
        compagnieAssurance: "Raynal assurance", numeroPoliceAssurance: "209-20000469",
        dateDebutAssurance: new Date("2026-06-16"), echeanceAssurance: new Date("2027-05-12"),
        capaciteTonnes: 20, statut: "en_service",
      },
      {
        immatriculation: "5677 H2 03", marque: "Non spécifié", modele: "Non spécifié",
        dateMiseService: new Date("2024-01-01"),
        kilometrageActuel: 0, kilometrageProchaineVidange: null,
        dateExpirationCarteGrise: new Date("2036-05-18"),
        dateDebutVisiteTechnique: new Date("2026-02-06"), prochaineVisite: new Date("2027-02-05"),
        compagnieAssurance: "Sunu assurances", numeroPoliceAssurance: "N°0181837",
        dateDebutAssurance: new Date("2026-02-10"), echeanceAssurance: new Date("2027-02-09"),
        capaciteTonnes: 20, statut: "en_service",
      },
      {
        immatriculation: "5648 H2 03", marque: "Non spécifié", modele: "Non spécifié",
        dateMiseService: new Date("2024-01-01"),
        kilometrageActuel: 0, kilometrageProchaineVidange: null,
        dateExpirationCarteGrise: new Date("2036-05-18"),
        dateDebutVisiteTechnique: new Date("2026-02-06"), prochaineVisite: new Date("2027-02-05"),
        compagnieAssurance: "Sunu assurances", numeroPoliceAssurance: "N°0181838",
        dateDebutAssurance: new Date("2026-02-10"), echeanceAssurance: new Date("2027-02-09"),
        capaciteTonnes: 20, statut: "en_service",
      },
      {
        immatriculation: "2627 H1 03", marque: "Non spécifié", modele: "Non spécifié",
        dateMiseService: new Date("2024-01-01"),
        kilometrageActuel: 0, kilometrageProchaineVidange: null,
        dateExpirationCarteGrise: new Date("2036-03-11"),
        dateDebutVisiteTechnique: new Date("2026-02-26"), prochaineVisite: new Date("2027-02-25"),
        compagnieAssurance: "Sunu assurances", numeroPoliceAssurance: "N°0188062",
        dateDebutAssurance: new Date("2026-03-04"), echeanceAssurance: new Date("2027-03-03"),
        capaciteTonnes: 20, statut: "en_service",
      },
      {
        immatriculation: "4114 G9 03", marque: "Non spécifié", modele: "Non spécifié",
        dateMiseService: new Date("2024-01-01"),
        kilometrageActuel: 0, kilometrageProchaineVidange: null,
        dateExpirationCarteGrise: new Date("2035-12-01"),
        dateDebutVisiteTechnique: new Date("2026-05-23"), prochaineVisite: new Date("2027-05-22"),
        compagnieAssurance: "Sunu assurances", numeroPoliceAssurance: "10/0060925",
        dateDebutAssurance: new Date("2026-05-23"), echeanceAssurance: new Date("2027-05-22"),
        capaciteTonnes: 20, statut: "en_service",
      },
      {
        immatriculation: "5646 H2 03", marque: "Non spécifié", modele: "Non spécifié",
        dateMiseService: new Date("2024-01-01"),
        kilometrageActuel: 0, kilometrageProchaineVidange: null,
        dateExpirationCarteGrise: new Date("2036-05-18"),
        dateDebutVisiteTechnique: new Date("2026-03-03"), prochaineVisite: new Date("2027-03-02"),
        compagnieAssurance: "Sunu assurances", numeroPoliceAssurance: "",
        dateDebutAssurance: new Date("2027-03-01"), echeanceAssurance: new Date("2027-03-02"),
        capaciteTonnes: 20, statut: "en_service",
      },
      {
        immatriculation: "6157 E2 03", marque: "Non spécifié", modele: "Non spécifié",
        dateMiseService: new Date("2024-01-01"),
        kilometrageActuel: 0, kilometrageProchaineVidange: null,
        dateExpirationCarteGrise: new Date("2031-05-20"),
        dateDebutVisiteTechnique: new Date("2026-06-16"), prochaineVisite: new Date("2027-06-15"),
        compagnieAssurance: "Raynal assurance", numeroPoliceAssurance: "209-20000469",
        dateDebutAssurance: new Date("2026-06-16"), echeanceAssurance: new Date("2027-05-12"),
        capaciteTonnes: 20, statut: "en_service",
      },
      {
        immatriculation: "4394 H2 03", marque: "Non spécifié", modele: "Non spécifié",
        dateMiseService: new Date("2024-01-01"),
        kilometrageActuel: 0, kilometrageProchaineVidange: null,
        dateExpirationCarteGrise: new Date("2036-05-11"),
        dateDebutVisiteTechnique: new Date("2026-04-28"), prochaineVisite: new Date("2027-04-27"),
        compagnieAssurance: "Raynal assurance", numeroPoliceAssurance: "209-20000469",
        dateDebutAssurance: new Date("2026-05-13"), echeanceAssurance: new Date("2027-05-12"),
        capaciteTonnes: 20, statut: "en_service",
      },
      {
        immatriculation: "4387 H2 03", marque: "Non spécifié", modele: "Non spécifié",
        dateMiseService: new Date("2024-01-01"),
        kilometrageActuel: 0, kilometrageProchaineVidange: null,
        dateExpirationCarteGrise: new Date("2036-05-11"),
        dateDebutVisiteTechnique: new Date("2026-04-28"), prochaineVisite: new Date("2027-04-27"),
        compagnieAssurance: "Raynal assurance", numeroPoliceAssurance: "209-20000469",
        dateDebutAssurance: new Date("2026-05-13"), echeanceAssurance: new Date("2027-05-12"),
        capaciteTonnes: 20, statut: "en_service",
      },
      {
        immatriculation: "4459 H2 03", marque: "Non spécifié", modele: "Non spécifié",
        dateMiseService: new Date("2024-01-01"),
        kilometrageActuel: 0, kilometrageProchaineVidange: null,
        dateExpirationCarteGrise: new Date("2036-05-11"),
        dateDebutVisiteTechnique: new Date("2027-04-27"), prochaineVisite: new Date("2027-05-25"),
        compagnieAssurance: "Raynal assurance", numeroPoliceAssurance: "209-20000469",
        dateDebutAssurance: new Date("2026-05-13"), echeanceAssurance: new Date("2027-05-12"),
        capaciteTonnes: 20, statut: "en_service",
      },
      {
        immatriculation: "5987 H2 03", marque: "Non spécifié", modele: "Non spécifié",
        dateMiseService: new Date("2024-01-01"),
        kilometrageActuel: 0, kilometrageProchaineVidange: null,
        dateExpirationCarteGrise: new Date("2036-05-19"),
        dateDebutVisiteTechnique: new Date("2026-05-06"), prochaineVisite: new Date("2027-05-05"),
        compagnieAssurance: "Raynal assurance", numeroPoliceAssurance: "209-20000469",
        dateDebutAssurance: new Date("2026-05-13"), echeanceAssurance: new Date("2027-05-12"),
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
          dateMiseService: c.dateMiseService,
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

    return NextResponse.json(
      {
        success: true,
        message: "Base de données initialisée avec succès",
        chauffeurs: chauffeurs.length,
        camions: camions.length,
        admin: {
          email: adminEmail,
          // Renvoyé une seule fois, uniquement s'il a été généré : à changer dès la première connexion.
          motDePasseTemporaire: envPassword ? undefined : adminPassword,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );

  } catch (error) {
    console.error("Erreur lors du seed:", error);
    return NextResponse.json(
      { error: "Erreur lors de l'initialisation de la base de données" },
      { status: 500 }
    );
  }
}
