export const LONGUEUR_MIN_MOT_DE_PASSE = 8;

/** Contrôle d'un couple mot de passe / confirmation ; renvoie les erreurs par champ. */
export function verifierMotDePasse(motDePasse: string, confirmation: string): { motDePasse?: string; confirmation?: string } {
  const erreurs: { motDePasse?: string; confirmation?: string } = {};
  if (motDePasse.length < LONGUEUR_MIN_MOT_DE_PASSE) {
    erreurs.motDePasse = `${LONGUEUR_MIN_MOT_DE_PASSE} caractères au minimum.`;
  } else if (motDePasse.length > 128) {
    erreurs.motDePasse = "128 caractères au maximum.";
  }
  if (!confirmation) erreurs.confirmation = "Confirmez le mot de passe.";
  else if (confirmation !== motDePasse) erreurs.confirmation = "Les deux mots de passe ne correspondent pas.";
  return erreurs;
}

/**
 * Mot de passe aléatoire lisible (sans caractères ambigus 0/O, 1/l/I),
 * facile à dicter au téléphone : groupes de 4 séparés par des tirets.
 */
export function genererMotDePasse(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const octets = new Uint32Array(12);
  crypto.getRandomValues(octets);
  const caracteres = Array.from(octets, (n) => alphabet[n % alphabet.length]);
  return [caracteres.slice(0, 4), caracteres.slice(4, 8), caracteres.slice(8, 12)].map((g) => g.join("")).join("-");
}

export function emailValide(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}
