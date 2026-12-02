-- AlterTable
ALTER TABLE "maintenances_planifiees" ADD COLUMN     "derniere_date" TIMESTAMP(3),
ADD COLUMN     "frequence_jours" INTEGER;

-- AlterTable
ALTER TABLE "mouvements_carburant" ADD COLUMN     "carte_carburant_id" INTEGER,
ADD COLUMN     "chauffeur_id" INTEGER,
ADD COLUMN     "plein_complet" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "releves_compteur" (
    "id" SERIAL NOT NULL,
    "camion_id" INTEGER NOT NULL,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kilometrage" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "source_id" INTEGER,
    "anomalie" BOOLEAN NOT NULL DEFAULT false,
    "annule" BOOLEAN NOT NULL DEFAULT false,
    "commentaire" TEXT,
    "utilisateur_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "releves_compteur_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inspections" (
    "id" SERIAL NOT NULL,
    "camion_id" INTEGER NOT NULL,
    "voyage_id" INTEGER,
    "chauffeur_id" INTEGER,
    "type" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kilometrage" INTEGER,
    "resultats" JSONB NOT NULL,
    "conforme" BOOLEAN NOT NULL,
    "notes" TEXT,
    "utilisateur_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inspections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signalements" (
    "id" SERIAL NOT NULL,
    "camion_id" INTEGER NOT NULL,
    "voyage_id" INTEGER,
    "inspection_id" INTEGER,
    "chauffeur_id" INTEGER,
    "reparation_id" INTEGER,
    "titre" TEXT NOT NULL,
    "description" TEXT,
    "categorie" TEXT NOT NULL DEFAULT 'autre',
    "gravite" TEXT NOT NULL DEFAULT 'mineure',
    "statut" TEXT NOT NULL DEFAULT 'ouvert',
    "source" TEXT NOT NULL DEFAULT 'chauffeur',
    "kilometrage" INTEGER,
    "date_signalement" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "date_resolution" TIMESTAMP(3),
    "note_resolution" TEXT,
    "utilisateur_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "signalements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "affectations_chauffeur" (
    "id" SERIAL NOT NULL,
    "chauffeur_id" INTEGER NOT NULL,
    "role" TEXT NOT NULL,
    "camion_id" INTEGER,
    "titulaire_id" INTEGER,
    "debut" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fin" TIMESTAMP(3),
    "motif" TEXT,
    "utilisateur_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "affectations_chauffeur_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "releves_compteur_camion_id_date_idx" ON "releves_compteur"("camion_id", "date");

-- CreateIndex
CREATE INDEX "releves_compteur_source_source_id_idx" ON "releves_compteur"("source", "source_id");

-- CreateIndex
CREATE INDEX "inspections_camion_id_date_idx" ON "inspections"("camion_id", "date");

-- CreateIndex
CREATE INDEX "inspections_voyage_id_idx" ON "inspections"("voyage_id");

-- CreateIndex
CREATE INDEX "signalements_camion_id_statut_idx" ON "signalements"("camion_id", "statut");

-- CreateIndex
CREATE INDEX "signalements_voyage_id_idx" ON "signalements"("voyage_id");

-- CreateIndex
CREATE INDEX "signalements_reparation_id_idx" ON "signalements"("reparation_id");

-- CreateIndex
CREATE INDEX "affectations_chauffeur_chauffeur_id_debut_idx" ON "affectations_chauffeur"("chauffeur_id", "debut");

-- CreateIndex
CREATE INDEX "affectations_chauffeur_camion_id_debut_idx" ON "affectations_chauffeur"("camion_id", "debut");

-- AddForeignKey
ALTER TABLE "releves_compteur" ADD CONSTRAINT "releves_compteur_camion_id_fkey" FOREIGN KEY ("camion_id") REFERENCES "camions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_camion_id_fkey" FOREIGN KEY ("camion_id") REFERENCES "camions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_voyage_id_fkey" FOREIGN KEY ("voyage_id") REFERENCES "voyages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_chauffeur_id_fkey" FOREIGN KEY ("chauffeur_id") REFERENCES "chauffeurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signalements" ADD CONSTRAINT "signalements_camion_id_fkey" FOREIGN KEY ("camion_id") REFERENCES "camions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signalements" ADD CONSTRAINT "signalements_voyage_id_fkey" FOREIGN KEY ("voyage_id") REFERENCES "voyages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signalements" ADD CONSTRAINT "signalements_inspection_id_fkey" FOREIGN KEY ("inspection_id") REFERENCES "inspections"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signalements" ADD CONSTRAINT "signalements_chauffeur_id_fkey" FOREIGN KEY ("chauffeur_id") REFERENCES "chauffeurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signalements" ADD CONSTRAINT "signalements_reparation_id_fkey" FOREIGN KEY ("reparation_id") REFERENCES "reparations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "affectations_chauffeur" ADD CONSTRAINT "affectations_chauffeur_chauffeur_id_fkey" FOREIGN KEY ("chauffeur_id") REFERENCES "chauffeurs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "affectations_chauffeur" ADD CONSTRAINT "affectations_chauffeur_camion_id_fkey" FOREIGN KEY ("camion_id") REFERENCES "camions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "affectations_chauffeur" ADD CONSTRAINT "affectations_chauffeur_titulaire_id_fkey" FOREIGN KEY ("titulaire_id") REFERENCES "chauffeurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ============================================================================
-- Reprise des données existantes
-- ============================================================================

-- 1. Affectations en cours : titulaire de chaque camion, apprenti de chaque titulaire.
INSERT INTO "affectations_chauffeur" ("chauffeur_id", "role", "camion_id", "debut", "motif")
SELECT c."chauffeur_id", 'titulaire', c."id", c."created_at", 'Reprise de l''affectation existante'
FROM "camions" c
WHERE c."chauffeur_id" IS NOT NULL;

INSERT INTO "affectations_chauffeur" ("chauffeur_id", "role", "titulaire_id", "camion_id", "debut", "motif")
SELECT a."id", 'apprenti', a."titulaire_id", t."id", a."created_at", 'Reprise de l''affectation existante'
FROM "chauffeurs" a
LEFT JOIN "camions" t ON t."chauffeur_id" = a."titulaire_id"
WHERE a."titulaire_id" IS NOT NULL;

-- 2. Historique du compteur reconstitué à partir des saisies déjà enregistrées.
INSERT INTO "releves_compteur" ("camion_id", "date", "kilometrage", "source", "source_id")
SELECT v."camion_id", v."date_debut", v."kilometrage_depart", 'voyage_depart', v."id"
FROM "voyages" v WHERE v."kilometrage_depart" > 0;

INSERT INTO "releves_compteur" ("camion_id", "date", "kilometrage", "source", "source_id")
SELECT v."camion_id", COALESCE(v."date_fin", v."updated_at"), v."kilometrage_arrivee", 'voyage_arrivee', v."id"
FROM "voyages" v WHERE v."kilometrage_arrivee" IS NOT NULL AND v."kilometrage_arrivee" > 0;

INSERT INTO "releves_compteur" ("camion_id", "date", "kilometrage", "source", "source_id")
SELECT d."camion_id", m."date_operation", m."kilometrage", 'carburant', m."id"
FROM "mouvements_carburant" m JOIN "carburants" d ON d."id" = m."carburant_id"
WHERE m."kilometrage" IS NOT NULL AND m."kilometrage" > 0;

INSERT INTO "releves_compteur" ("camion_id", "date", "kilometrage", "source", "source_id")
SELECT r."camion_id", r."date", r."kilometrage", 'reparation', r."id"
FROM "reparations" r WHERE r."kilometrage" > 0;

-- Valeur actuelle du compteur quand aucun relevé ne l'atteint (saisie manuelle antérieure).
INSERT INTO "releves_compteur" ("camion_id", "date", "kilometrage", "source", "commentaire")
SELECT c."id", CURRENT_TIMESTAMP, c."kilometrage_actuel", 'initial', 'Compteur au moment de la mise en place de l''historique'
FROM "camions" c
WHERE c."kilometrage_actuel" > 0
  AND NOT EXISTS (
    SELECT 1 FROM "releves_compteur" r
    WHERE r."camion_id" = c."id" AND r."kilometrage" >= c."kilometrage_actuel"
  );

-- 3. Vidange : une seule source, le plan d'entretien.
--    La fréquence saisie sur la fiche camion fait foi quand elle existe.
UPDATE "maintenances_planifiees" m
SET "frequence_kilometrage" = c."frequence_vidange",
    "kilometrage_dernier"   = GREATEST(m."kilometrage_dernier", c."dernier_kilometrage_vidange"),
    "kilometrage_cible"     = GREATEST(m."kilometrage_dernier", c."dernier_kilometrage_vidange") + c."frequence_vidange"
FROM "camions" c
WHERE m."camion_id" = c."id"
  AND m."type" = 'vidange'
  AND m."statut" IN ('planifie', 'en_retard')
  AND c."frequence_vidange" IS NOT NULL AND c."frequence_vidange" > 0;

INSERT INTO "maintenances_planifiees"
  ("camion_id", "type", "description", "frequence_kilometrage", "kilometrage_dernier", "kilometrage_cible", "statut")
SELECT c."id", 'vidange', 'Vidange moteur', c."frequence_vidange", c."dernier_kilometrage_vidange",
       c."dernier_kilometrage_vidange" + c."frequence_vidange", 'planifie'
FROM "camions" c
WHERE c."frequence_vidange" IS NOT NULL AND c."frequence_vidange" > 0
  AND NOT EXISTS (
    SELECT 1 FROM "maintenances_planifiees" m
    WHERE m."camion_id" = c."id" AND m."type" = 'vidange' AND m."statut" IN ('planifie', 'en_retard')
  );

-- Le statut (à jour / en retard / à renseigner) est recalculé à la lecture.
UPDATE "maintenances_planifiees" SET "statut" = 'planifie' WHERE "statut" = 'en_retard';
