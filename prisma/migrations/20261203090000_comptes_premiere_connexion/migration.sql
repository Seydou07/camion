-- AlterTable
ALTER TABLE "users" ADD COLUMN     "derniere_connexion" TIMESTAMP(3),
ADD COLUMN     "doit_changer_mot_de_passe" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "mot_de_passe_modifie_le" TIMESTAMP(3);


-- Les comptes existants dont le mot de passe n'a jamais été changé via l'application
-- ne sont PAS forcés ici : la connexion force le changement si le mot de passe est faible.
