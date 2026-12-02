/**
 * Statut effectif d'une maintenance planifiée : une tâche « planifie » passe
 * « en_retard » dès que le kilométrage cible est atteint OU que la date limite
 * est dépassée. Les statuts terminaux (realise, annule) ne changent pas.
 */
export function statutMaintenance(
  statut: string,
  kilometrageActuel: number,
  kilometrageCible: number,
  dateLimite: Date | null,
  now: Date = new Date()
): string {
  if (statut !== "planifie" && statut !== "en_retard") return statut;
  const kmAtteint = kilometrageActuel >= kilometrageCible;
  const dateDepassee = !!dateLimite && dateLimite.getTime() < now.getTime();
  return kmAtteint || dateDepassee ? "en_retard" : "planifie";
}
