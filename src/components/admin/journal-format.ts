import { nombre } from "@/lib/format";
import { MAINTENANCE_STATUTS, statusOf } from "@/lib/labels";
import type { JournalEntree } from "./types";

/** Entités journalisées par les API (deuxième argument de logHistory). */
export const ENTITES: Record<string, { label: string; article: string }> = {
  camion: { label: "Camions", article: "un camion" },
  chauffeur: { label: "Chauffeurs", article: "un chauffeur" },
  voyage: { label: "Voyages", article: "un voyage" },
  carburant: { label: "Carburant", article: "une dotation carburant" },
  "carte-carburant": { label: "Cartes carburant", article: "une carte carburant" },
  reparation: { label: "Réparations", article: "une réparation" },
  maintenance: { label: "Maintenance", article: "une maintenance" },
  document: { label: "Documents", article: "un document" },
  user: { label: "Utilisateurs", article: "un compte utilisateur" },
  parametre: { label: "Paramètres", article: "les paramètres" },
};

export const ACTIONS: Record<string, { label: string; verbe: string }> = {
  create: { label: "Créations", verbe: "a créé" },
  update: { label: "Modifications", verbe: "a modifié" },
  delete: { label: "Suppressions", verbe: "a supprimé" },
};

/** Libellés des clés de paramètres (cf. /api/parametres). */
export const LIBELLES_PARAMETRES: Record<string, string> = {
  prix_litre_diesel: "prix du litre de diesel",
  prix_litre_super91: "prix du litre de super 91",
  alerts_vidange_km: "intervalle de vidange par défaut",
  alerts_assurance_jours: "alerte assurance",
  alerts_visite_jours: "alerte visite technique",
  budget_annuel_global: "budget annuel de la flotte",
};

/**
 * Règles de réécriture des messages enregistrés par les API en phrase
 * à la troisième personne (« a clôturé le voyage V-2026-014 »).
 */
const REGLES: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^Clôture du voyage (\S+)\s*:?\s*(.*)$/, (m) => `a clôturé le voyage ${m[1]}${m[2] ? ` (${m[2]})` : ""}`],
  [/^Création du voyage (.+)$/, (m) => `a créé le voyage ${m[1]}`],
  [/^Changement du mot de passe de (.+)$/, (m) => `a changé le mot de passe de ${m[1]}`],
  [/^Création de l'utilisateur (.+)$/, (m) => `a créé le compte de ${m[1]}`],
  [/^Modification de l'utilisateur (.+)$/, (m) => `a modifié le compte de ${m[1]}`],
  [/^Suppression de l'utilisateur (.+)$/, (m) => `a supprimé le compte de ${m[1]}`],
  [/^Planification de maintenance (.+)$/, (m) => `a planifié une maintenance ${m[1]}`],
  [/^Suppression de la planification (.+)$/, (m) => `a supprimé la planification ${m[1]}`],
  [/^Mise à jour des paramètres : (.+)$/, (m) => `a mis à jour ${listeParametres(m[1])}`],
  [/^Paramètre « (.+) » défini à « (.+) »$/, (m) => `a défini le ${LIBELLES_PARAMETRES[m[1]] ?? m[1]} à ${m[2]}`],
  [/^Photo du camion (.+) mise à jour$/, (m) => `a changé la photo du camion ${m[1]}`],
  [/^Document « (.+) » (archivé|restauré)$/, (m) => `a ${m[2]} le document « ${m[1]} »`],
  [/^Document « (.+) » ajouté(.*)$/, (m) => `a ajouté le document « ${m[1]} »${m[2]}`],
  [/^Document « (.+) » modifié$/, (m) => `a modifié le document « ${m[1]} »`],
  [/^Création (du|de la|de l'|des) ?(.+)$/, (m) => `a créé ${article(m[1])}${m[2]}`],
  [/^Modification (du|de la|de l'|des) ?(.+)$/, (m) => `a modifié ${article(m[1])}${m[2]}`],
  [/^Suppression (du|de la|de l'|des) ?(.+)$/, (m) => `a supprimé ${article(m[1])}${m[2]}`],
  [
    /^(Prévision|Complément|Dépense|Ajustement) carburant de (.+?) \(camion ([^,]+), #\d+\)$/,
    (m) => `a enregistré ${["Prévision", "Dépense"].includes(m[1]) ? "une" : "un"} ${m[1].toLowerCase()} carburant de ${m[2]} sur le camion ${m[3]}`,
  ],
  [
    /^Maintenance (.+?) (?:→ (\S+)|modifiée)$/,
    (m) =>
      m[2]
        ? `a passé la maintenance ${m[1]} au statut « ${statusOf(MAINTENANCE_STATUTS, m[2]).label} »`
        : `a modifié la maintenance ${m[1]}`,
  ],
  [/^Réparation (.+)$/, (m) => `a enregistré une réparation ${m[1]}`],
  [/^Ticket carburant (.+)$/, (m) => `a ajouté un ticket carburant ${m[1]}`],
  [/^Reçu (.+)$/, (m) => `a ajouté un reçu ${m[1]}`],
];

function article(de: string): string {
  return { du: "le ", "de la": "la ", "de l'": "l'", des: "les " }[de] ?? "";
}

function listeParametres(cles: string): string {
  const libelles = cles.split(",").map((c) => LIBELLES_PARAMETRES[c.trim()] ?? c.trim());
  return libelles.length === 1 ? `le ${libelles[0]}` : `les paramètres : ${libelles.join(", ")}`;
}

/** Phrase d'action, sans le nom de l'auteur. */
export function phraseAction(entree: JournalEntree): string {
  const details = entree.details?.replace(/\s+/g, " ").trim();
  if (details) {
    for (const [motif, rendu] of REGLES) {
      const m = details.match(motif);
      if (m) return formaterNombres(rendu(m));
    }
  }
  const verbe = ACTIONS[entree.action]?.verbe ?? "a agi sur";
  const cible = ENTITES[entree.entity]?.article ?? entree.entity;
  return details
    ? formaterNombres(`${verbe} ${cible} : ${details.charAt(0).toLowerCase()}${details.slice(1)}`)
    : `${verbe} ${cible}`;
}

/** « 125000 F » → « 125 000 F » (montants, kilomètres et litres bruts des messages). */
function formaterNombres(texte: string): string {
  return texte.replace(/(\d+(?:\.\d+)?)(?=\s?(?:F|km|L)\b)/g, (n) => nombre(Number(n), n.includes(".") ? 2 : 0));
}

/** Lien vers la fiche concernée quand elle existe encore. */
export function lienEntite(entree: JournalEntree): string | null {
  if (entree.action === "delete" || !entree.entityId) return null;
  if (entree.entity === "camion") return `/camions/${entree.entityId}`;
  return null;
}

/** Clé de regroupement par jour (heure locale). */
export function cleJour(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function libelleJour(iso: string): string {
  const d = new Date(iso);
  const auj = new Date();
  const hier = new Date();
  hier.setDate(auj.getDate() - 1);
  if (cleJour(d.toISOString()) === cleJour(auj.toISOString())) return "Aujourd'hui";
  if (cleJour(d.toISOString()) === cleJour(hier.toISOString())) return "Hier";
  const texte = d.toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: d.getFullYear() === auj.getFullYear() ? undefined : "numeric",
  });
  return texte.charAt(0).toUpperCase() + texte.slice(1);
}

export function heure(iso: string): string {
  return new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}
