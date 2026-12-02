/**
 * Historique des affectations chauffeur ↔ camion et apprenti ↔ titulaire.
 *
 * Appeler ces fonctions dans la même transaction que le changement
 * (Camion.chauffeurId ou Chauffeur.titulaireId) : l'affectation ouverte est
 * close (fin = maintenant) et une nouvelle est ouverte si besoin.
 */
import type { Prisma } from "@prisma/client";

type Db = Prisma.TransactionClient;

/** Le titulaire d'un camion change (chauffeurId null = camion sans titulaire). */
export async function changerTitulaireCamion(
  db: Db,
  camionId: number,
  nouveauChauffeurId: number | null,
  utilisateurId?: number | null,
  motif?: string | null
) {
  const maintenant = new Date();
  const ouverte = await db.affectationChauffeur.findFirst({
    where: { camionId, role: "titulaire", fin: null },
    orderBy: { debut: "desc" },
  });
  if (ouverte && ouverte.chauffeurId === nouveauChauffeurId) return;

  if (ouverte) {
    await db.affectationChauffeur.update({ where: { id: ouverte.id }, data: { fin: maintenant } });
  }
  if (nouveauChauffeurId) {
    // Un chauffeur n'est titulaire que d'un camion : on clôt son affectation précédente.
    await db.affectationChauffeur.updateMany({
      where: { chauffeurId: nouveauChauffeurId, role: "titulaire", fin: null },
      data: { fin: maintenant },
    });
    await db.affectationChauffeur.create({
      data: {
        chauffeurId: nouveauChauffeurId,
        role: "titulaire",
        camionId,
        debut: maintenant,
        motif: motif ?? null,
        utilisateurId: utilisateurId ?? null,
      },
    });
  }
}

/** Le titulaire d'un apprenti change (titulaireId null = apprenti non rattaché). */
export async function changerTitulaireApprenti(
  db: Db,
  apprentiId: number,
  nouveauTitulaireId: number | null,
  utilisateurId?: number | null,
  motif?: string | null
) {
  const maintenant = new Date();
  const ouverte = await db.affectationChauffeur.findFirst({
    where: { chauffeurId: apprentiId, role: "apprenti", fin: null },
    orderBy: { debut: "desc" },
  });
  if (ouverte && ouverte.titulaireId === nouveauTitulaireId) return;

  if (ouverte) {
    await db.affectationChauffeur.update({ where: { id: ouverte.id }, data: { fin: maintenant } });
  }
  if (nouveauTitulaireId) {
    const camion = await db.camion.findFirst({ where: { chauffeurId: nouveauTitulaireId }, select: { id: true } });
    await db.affectationChauffeur.create({
      data: {
        chauffeurId: apprentiId,
        role: "apprenti",
        titulaireId: nouveauTitulaireId,
        camionId: camion?.id ?? null,
        debut: maintenant,
        motif: motif ?? null,
        utilisateurId: utilisateurId ?? null,
      },
    });
  }
}
