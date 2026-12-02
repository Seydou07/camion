-- Module stock de pièces détachées

-- CreateTable
CREATE TABLE "articles_stock" (
    "id" SERIAL NOT NULL,
    "reference" TEXT NOT NULL,
    "designation" TEXT NOT NULL,
    "categorie" TEXT NOT NULL DEFAULT 'autre',
    "unite" TEXT NOT NULL DEFAULT 'piece',
    "quantite" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "seuil_alerte" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cout_moyen" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "emplacement" TEXT,
    "fournisseur" TEXT,
    "notes" TEXT,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "articles_stock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mouvements_stock" (
    "id" SERIAL NOT NULL,
    "article_id" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "quantite" DOUBLE PRECISION NOT NULL,
    "prix_unitaire" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "stock_apres" DOUBLE PRECISION NOT NULL,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "camion_id" INTEGER,
    "reparation_id" INTEGER,
    "fournisseur" TEXT,
    "piece_justificative" TEXT,
    "commentaire" TEXT,
    "utilisateur_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mouvements_stock_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "pieces_changees" ADD COLUMN "article_id" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "articles_stock_reference_key" ON "articles_stock"("reference");
CREATE INDEX "articles_stock_categorie_idx" ON "articles_stock"("categorie");
CREATE INDEX "articles_stock_actif_idx" ON "articles_stock"("actif");
CREATE INDEX "mouvements_stock_article_id_idx" ON "mouvements_stock"("article_id");
CREATE INDEX "mouvements_stock_camion_id_idx" ON "mouvements_stock"("camion_id");
CREATE INDEX "mouvements_stock_reparation_id_idx" ON "mouvements_stock"("reparation_id");
CREATE INDEX "mouvements_stock_date_idx" ON "mouvements_stock"("date");
CREATE INDEX "pieces_changees_article_id_idx" ON "pieces_changees"("article_id");

-- AddForeignKey
ALTER TABLE "pieces_changees" ADD CONSTRAINT "pieces_changees_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles_stock"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "mouvements_stock" ADD CONSTRAINT "mouvements_stock_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles_stock"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "mouvements_stock" ADD CONSTRAINT "mouvements_stock_camion_id_fkey" FOREIGN KEY ("camion_id") REFERENCES "camions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "mouvements_stock" ADD CONSTRAINT "mouvements_stock_reparation_id_fkey" FOREIGN KEY ("reparation_id") REFERENCES "reparations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
