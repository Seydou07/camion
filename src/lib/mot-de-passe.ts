/**
 * Politique de mot de passe (partagée client / serveur, sans dépendance serveur).
 *
 * - 10 caractères minimum, au moins une lettre et un chiffre ;
 * - refus des mots de passe courants et de ceux qui contiennent l'identifiant ;
 * - à la connexion, un mot de passe qui ne respecte pas la politique impose un
 *   changement immédiat (comptes anciens, mots de passe publiés).
 */

export const MOT_DE_PASSE_LONGUEUR_MIN = 10;

const COURANTS = new Set([
  "admin", "admin123", "admin1234", "administrateur", "password", "password1", "motdepasse",
  "123456", "1234567", "12345678", "123456789", "1234567890", "azerty", "azerty123", "qwerty",
  "qwerty123", "abc123", "camion", "camion123", "truckmanager", "flotte", "flotte123",
  "burkina", "burkina123", "ouagadougou", "bienvenue", "bonjour", "changeme", "test1234",
]);

export interface ResultatPolitique {
  valide: boolean;
  erreurs: string[];
}

/** Vérifie un nouveau mot de passe. `email` sert à refuser un mot de passe qui le reprend. */
export function verifierPolitique(motDePasse: string, email?: string | null): ResultatPolitique {
  const erreurs: string[] = [];
  const mdp = motDePasse ?? "";
  if (mdp.length < MOT_DE_PASSE_LONGUEUR_MIN) erreurs.push(`Au moins ${MOT_DE_PASSE_LONGUEUR_MIN} caractères.`);
  if (!/[A-Za-zÀ-ÿ]/.test(mdp)) erreurs.push("Au moins une lettre.");
  if (!/\d/.test(mdp)) erreurs.push("Au moins un chiffre.");
  const bas = mdp.toLowerCase();
  if (COURANTS.has(bas) || COURANTS.has(bas.replace(/[^a-z0-9]/g, ""))) erreurs.push("Mot de passe trop courant.");
  const identifiant = email?.split("@")[0]?.toLowerCase();
  if (identifiant && identifiant.length >= 4 && bas.includes(identifiant)) erreurs.push("Ne doit pas contenir votre identifiant.");
  return { valide: erreurs.length === 0, erreurs };
}

/** Mot de passe accepté pour se connecter mais à remplacer immédiatement. */
export function estFaible(motDePasse: string, email?: string | null): boolean {
  return !verifierPolitique(motDePasse, email).valide;
}

/** Indications affichées sous le champ (état de chaque règle). */
export function reglesAffichees(motDePasse: string): { libelle: string; ok: boolean }[] {
  return [
    { libelle: `${MOT_DE_PASSE_LONGUEUR_MIN} caractères minimum`, ok: motDePasse.length >= MOT_DE_PASSE_LONGUEUR_MIN },
    { libelle: "Au moins une lettre", ok: /[A-Za-zÀ-ÿ]/.test(motDePasse) },
    { libelle: "Au moins un chiffre", ok: /\d/.test(motDePasse) },
  ];
}
