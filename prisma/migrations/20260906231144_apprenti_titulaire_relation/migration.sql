-- Les apprentis sont désormais rattachés directement à leur chauffeur titulaire
-- (relation many-to-one : un titulaire peut avoir plusieurs apprentis), et non
-- plus à un unique emplacement sur le camion (un seul apprenti par camion).

-- AlterTable: nouvelle colonne de rattachement
ALTER TABLE "chauffeurs" ADD COLUMN     "titulaire_id" INTEGER;

-- CreateIndex
CREATE INDEX "chauffeurs_titulaire_id_idx" ON "chauffeurs"("titulaire_id");

-- AddForeignKey
ALTER TABLE "chauffeurs" ADD CONSTRAINT "chauffeurs_titulaire_id_fkey" FOREIGN KEY ("titulaire_id") REFERENCES "chauffeurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Migration des données existantes : tout apprenti actuellement rattaché à un
-- camion via camions.apprenti_id devient rattaché au chauffeur titulaire de ce
-- camion via chauffeurs.titulaire_id, avant de supprimer l'ancienne colonne.
UPDATE "chauffeurs" c
SET "titulaire_id" = cam."chauffeur_id",
    "est_apprenti" = true
FROM "camions" cam
WHERE cam."apprenti_id" = c."id";

-- DropForeignKey
ALTER TABLE "camions" DROP CONSTRAINT "camions_apprenti_id_fkey";

-- AlterTable: l'apprenti n'est plus un attribut du camion
ALTER TABLE "camions" DROP COLUMN "apprenti_id";
