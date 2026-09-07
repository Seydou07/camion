-- CreateTable
CREATE TABLE "users" (
    "id" SERIAL NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'gestionnaire',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "history_logs" (
    "id" SERIAL NOT NULL,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" INTEGER,
    "details" TEXT,
    "userId" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "history_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "camions" (
    "id" SERIAL NOT NULL,
    "immatriculation" TEXT NOT NULL,
    "marque" TEXT NOT NULL,
    "modele" TEXT,
    "capacite_tonnes" DOUBLE PRECISION NOT NULL,
    "statut" TEXT NOT NULL DEFAULT 'en_service',
    "date_mise_service" TIMESTAMP(3) NOT NULL,
    "prochaine_visite" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "chauffeur_id" INTEGER,
    "apprenti_id" INTEGER,
    "kilometrage_actuel" INTEGER NOT NULL DEFAULT 0,
    "annee" INTEGER,
    "capacite_reservoir" INTEGER,
    "carburant" TEXT NOT NULL DEFAULT 'Diesel',
    "compagnie_assurance" TEXT,
    "couleur" TEXT,
    "dotation_annuelle" DOUBLE PRECISION,
    "echeance_assurance" TIMESTAMP(3),
    "frequence_vidange" INTEGER,
    "notes" TEXT,
    "numero_chassis" TEXT,
    "numero_police_assurance" TEXT,
    "transmission" TEXT DEFAULT 'Manuelle',
    "dernier_kilometrage_vidange" INTEGER NOT NULL DEFAULT 0,
    "budget_consomme" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "budget_restant" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "photo" TEXT,
    "date_debut_visite_technique" TIMESTAMP(3),
    "date_debut_assurance" TIMESTAMP(3),
    "date_expiration_carte_grise" TIMESTAMP(3),
    "kilometrage_prochaine_vidange" INTEGER,

    CONSTRAINT "camions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chauffeurs" (
    "id" SERIAL NOT NULL,
    "nom" TEXT NOT NULL,
    "prenom" TEXT,
    "telephone" TEXT,
    "numero_permis" TEXT,
    "numero_cnib" TEXT,
    "date_expiration_cnib" TIMESTAMP(3),
    "statut" TEXT NOT NULL DEFAULT 'actif',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chauffeurs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "carburants" (
    "id" SERIAL NOT NULL,
    "voyage_id" INTEGER,
    "camion_id" INTEGER NOT NULL,
    "chauffeur_id" INTEGER,
    "montant_prevision" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "total_complements" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "total_depenses" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "total_recu_valide" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "statut" TEXT NOT NULL DEFAULT 'EN_COURS',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "carburants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mouvements_carburant" (
    "id" SERIAL NOT NULL,
    "carburant_id" INTEGER NOT NULL,
    "date_operation" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "type_operation" TEXT NOT NULL,
    "montant" DOUBLE PRECISION NOT NULL,
    "station_service" TEXT,
    "numero_ticket" TEXT,
    "kilometrage" INTEGER,
    "litres" DOUBLE PRECISION,
    "prix_litre" DOUBLE PRECISION,
    "commentaire" TEXT,
    "utilisateur_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mouvements_carburant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recu_carburants" (
    "id" SERIAL NOT NULL,
    "mouvement_id" INTEGER NOT NULL,
    "chemin_image" TEXT NOT NULL,
    "nom_fichier" TEXT,
    "mime_type" TEXT,
    "taille_octets" INTEGER,
    "montant_recu" DOUBLE PRECISION NOT NULL,
    "date_recu" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "commentaire" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recu_carburants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voyages" (
    "id" SERIAL NOT NULL,
    "numero_voyage" TEXT NOT NULL,
    "camion_id" INTEGER NOT NULL,
    "chauffeur_id" INTEGER,
    "date_debut" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "date_fin" TIMESTAMP(3),
    "kilometrage_depart" INTEGER NOT NULL,
    "kilometrage_arrivee" INTEGER,
    "montant_prevision_carburant" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "type_carburant" TEXT,
    "litres_depart" DOUBLE PRECISION,
    "prix_litre" DOUBLE PRECISION,
    "litres_restants" DOUBLE PRECISION,
    "litres_consommes" DOUBLE PRECISION,
    "cout_carburant_reel" DOUBLE PRECISION,
    "cout_peages" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "autres_couts" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "panne_en_route" BOOLEAN NOT NULL DEFAULT false,
    "notes_retour" TEXT,
    "observations" TEXT,
    "statut" TEXT NOT NULL DEFAULT 'EN_COURS',
    "destination" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "voyages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reparations" (
    "id" SERIAL NOT NULL,
    "camion_id" INTEGER NOT NULL,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "type" TEXT NOT NULL,
    "garage" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "cout" DOUBLE PRECISION NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kilometrage" INTEGER NOT NULL DEFAULT 0,
    "carte_carburant_id" INTEGER,
    "date_fin" TIMESTAMP(3),
    "main_oeuvre_cout" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "main_oeuvre_source" TEXT,
    "reference" TEXT,
    "statut" TEXT NOT NULL DEFAULT 'terminee',

    CONSTRAINT "reparations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pieces_changees" (
    "id" SERIAL NOT NULL,
    "reparation_id" INTEGER NOT NULL,
    "nom" TEXT NOT NULL,
    "quantite" INTEGER NOT NULL,
    "prix_unitaire" DOUBLE PRECISION NOT NULL,
    "source_paiement" TEXT,

    CONSTRAINT "pieces_changees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cartes_carburant" (
    "id" SERIAL NOT NULL,
    "numero_carte" TEXT NOT NULL,
    "solde" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "statut" TEXT NOT NULL DEFAULT 'actif',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cartes_carburant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenances_planifiees" (
    "id" SERIAL NOT NULL,
    "camion_id" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "description" TEXT,
    "frequence_kilometrage" INTEGER,
    "kilometrage_dernier" INTEGER NOT NULL DEFAULT 0,
    "kilometrage_cible" INTEGER NOT NULL,
    "date_limite" TIMESTAMP(3),
    "statut" TEXT NOT NULL DEFAULT 'planifie',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maintenances_planifiees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parametres_globaux" (
    "id" SERIAL NOT NULL,
    "cle" TEXT NOT NULL,
    "valeur" TEXT NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "parametres_globaux_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documents" (
    "id" SERIAL NOT NULL,
    "nom" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "categorie" TEXT NOT NULL,
    "entiteType" TEXT NOT NULL DEFAULT 'GLOBAL',
    "entiteId" INTEGER,
    "reference" TEXT,
    "date_expiration" TIMESTAMP(3),
    "notes" TEXT,
    "chemin_fichier" TEXT NOT NULL,
    "nom_fichier" TEXT,
    "mime_type" TEXT,
    "taille_octets" INTEGER,
    "statut" TEXT NOT NULL DEFAULT 'actif',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "history_logs_userId_idx" ON "history_logs"("userId");

-- CreateIndex
CREATE INDEX "history_logs_entity_idx" ON "history_logs"("entity");

-- CreateIndex
CREATE UNIQUE INDEX "camions_immatriculation_key" ON "camions"("immatriculation");

-- CreateIndex
CREATE UNIQUE INDEX "camions_chauffeur_id_key" ON "camions"("chauffeur_id");

-- CreateIndex
CREATE UNIQUE INDEX "carburants_voyage_id_key" ON "carburants"("voyage_id");

-- CreateIndex
CREATE INDEX "carburants_camion_id_idx" ON "carburants"("camion_id");

-- CreateIndex
CREATE INDEX "carburants_chauffeur_id_idx" ON "carburants"("chauffeur_id");

-- CreateIndex
CREATE INDEX "mouvements_carburant_carburant_id_idx" ON "mouvements_carburant"("carburant_id");

-- CreateIndex
CREATE INDEX "recu_carburants_mouvement_id_idx" ON "recu_carburants"("mouvement_id");

-- CreateIndex
CREATE UNIQUE INDEX "voyages_numero_voyage_key" ON "voyages"("numero_voyage");

-- CreateIndex
CREATE INDEX "voyages_camion_id_idx" ON "voyages"("camion_id");

-- CreateIndex
CREATE INDEX "voyages_chauffeur_id_idx" ON "voyages"("chauffeur_id");

-- CreateIndex
CREATE INDEX "reparations_camion_id_idx" ON "reparations"("camion_id");

-- CreateIndex
CREATE INDEX "pieces_changees_reparation_id_idx" ON "pieces_changees"("reparation_id");

-- CreateIndex
CREATE UNIQUE INDEX "cartes_carburant_numero_carte_key" ON "cartes_carburant"("numero_carte");

-- CreateIndex
CREATE INDEX "maintenances_planifiees_camion_id_idx" ON "maintenances_planifiees"("camion_id");

-- CreateIndex
CREATE UNIQUE INDEX "parametres_globaux_cle_key" ON "parametres_globaux"("cle");

-- CreateIndex
CREATE INDEX "documents_entiteType_entiteId_idx" ON "documents"("entiteType", "entiteId");

-- CreateIndex
CREATE INDEX "documents_categorie_idx" ON "documents"("categorie");

-- CreateIndex
CREATE INDEX "documents_statut_idx" ON "documents"("statut");

-- CreateIndex
CREATE INDEX "documents_date_expiration_idx" ON "documents"("date_expiration");

-- AddForeignKey
ALTER TABLE "history_logs" ADD CONSTRAINT "history_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "camions" ADD CONSTRAINT "camions_chauffeur_id_fkey" FOREIGN KEY ("chauffeur_id") REFERENCES "chauffeurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "camions" ADD CONSTRAINT "camions_apprenti_id_fkey" FOREIGN KEY ("apprenti_id") REFERENCES "chauffeurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carburants" ADD CONSTRAINT "carburants_voyage_id_fkey" FOREIGN KEY ("voyage_id") REFERENCES "voyages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carburants" ADD CONSTRAINT "carburants_camion_id_fkey" FOREIGN KEY ("camion_id") REFERENCES "camions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carburants" ADD CONSTRAINT "carburants_chauffeur_id_fkey" FOREIGN KEY ("chauffeur_id") REFERENCES "chauffeurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mouvements_carburant" ADD CONSTRAINT "mouvements_carburant_carburant_id_fkey" FOREIGN KEY ("carburant_id") REFERENCES "carburants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recu_carburants" ADD CONSTRAINT "recu_carburants_mouvement_id_fkey" FOREIGN KEY ("mouvement_id") REFERENCES "mouvements_carburant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voyages" ADD CONSTRAINT "voyages_camion_id_fkey" FOREIGN KEY ("camion_id") REFERENCES "camions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voyages" ADD CONSTRAINT "voyages_chauffeur_id_fkey" FOREIGN KEY ("chauffeur_id") REFERENCES "chauffeurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reparations" ADD CONSTRAINT "reparations_camion_id_fkey" FOREIGN KEY ("camion_id") REFERENCES "camions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pieces_changees" ADD CONSTRAINT "pieces_changees_reparation_id_fkey" FOREIGN KEY ("reparation_id") REFERENCES "reparations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenances_planifiees" ADD CONSTRAINT "maintenances_planifiees_camion_id_fkey" FOREIGN KEY ("camion_id") REFERENCES "camions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

