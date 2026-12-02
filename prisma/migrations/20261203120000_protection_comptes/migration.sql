-- AlterTable
ALTER TABLE "users" ADD COLUMN     "bloque_jusqua" TIMESTAMP(3),
ADD COLUMN     "tentatives_echouees" INTEGER NOT NULL DEFAULT 0;

