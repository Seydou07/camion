-- CreateTable
CREATE TABLE "_voyageApprentis" (
    "A" INTEGER NOT NULL,
    "B" INTEGER NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "_voyageApprentis_AB_unique" ON "_voyageApprentis"("A", "B");

-- CreateIndex
CREATE INDEX "_voyageApprentis_B_index" ON "_voyageApprentis"("B");

-- AddForeignKey
ALTER TABLE "_voyageApprentis" ADD CONSTRAINT "_voyageApprentis_A_fkey" FOREIGN KEY ("A") REFERENCES "chauffeurs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_voyageApprentis" ADD CONSTRAINT "_voyageApprentis_B_fkey" FOREIGN KEY ("B") REFERENCES "voyages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
