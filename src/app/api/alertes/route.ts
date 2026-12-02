import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, requireAuth } from "@/lib/api";
import { nomComplet } from "@/lib/format";
import { TYPES_REPARATION, humanize } from "@/lib/labels";
import { STATUTS_ACTIFS, calculerEcheance, seuilsDepuisParametre } from "@/lib/maintenance";

// Données authentifiées : pas de cache partagé (l'ancien `revalidate = 30` était
// incompatible avec une réponse dépendante de la session).
export const dynamic = "force-dynamic";

const CLES = [
  "alerts_vidange_seuil_pct",
  "alerts_assurance_jours",
  "alerts_visite_jours",
  "alerts_cnib_jours",
];

const JOUR_MS = 1000 * 60 * 60 * 24;

/** Nombre de jours calendaires entre aujourd'hui et la date (arrondi, négatif si passée). */
function joursAvant(date: Date, now: Date): number {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const t = new Date(now);
  t.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - t.getTime()) / JOUR_MS);
}

type Alerte = {
  camionId: number | null;
  chauffeurId?: number;
  immatriculation: string;
  /** vidange et entretien proviennent du plan d'entretien. */
  type: "vidange" | "entretien" | "assurance" | "visite" | "cnib";
  severity: "critique" | "haute" | "moyenne";
  message: string;
  /** Plan d'entretien concerné (vidange / entretien). */
  maintenanceId?: number;
  /** Statut d'échéance calculé (en_retard / bientot / a_renseigner). */
  statutEcheance?: string;
};

export async function GET() {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const [camions, chauffeurs, rows] = await Promise.all([
      prisma.camion.findMany({
        where: { statut: { not: "hors_service" } },
        select: {
          id: true,
          immatriculation: true,
          kilometrageActuel: true,
          echeanceAssurance: true,
          prochaineVisite: true,
          maintenancesPlanifiees: { where: { statut: { in: [...STATUTS_ACTIFS] } } },
        },
      }),
      prisma.chauffeur.findMany({
        where: { statut: "actif", dateExpirationCnib: { not: null } },
        select: {
          id: true,
          nom: true,
          prenom: true,
          dateExpirationCnib: true,
          camion: { select: { id: true, immatriculation: true } },
        },
      }),
      prisma.parametreGlobal.findMany({ where: { cle: { in: CLES } } }),
    ]);

    const params = new Map(rows.map((r) => [r.cle, r.valeur]));
    const num = (cle: string, d: number) => {
      const n = parseInt(params.get(cle) || "", 10);
      return Number.isFinite(n) && n > 0 ? n : d;
    };
    // Seuil « bientôt » en % de l'intervalle (défaut 20 %) ; priorité « haute » à la moitié.
    const seuils = seuilsDepuisParametre(params.get("alerts_vidange_seuil_pct"));
    const assuranceSeuil = num("alerts_assurance_jours", 30);
    const visiteSeuil = num("alerts_visite_jours", 30);
    const cnibSeuil = num("alerts_cnib_jours", 30);

    const now = new Date();
    const alerts: Alerte[] = [];

    const echeance = (
      base: Omit<Alerte, "severity" | "message">,
      date: Date,
      seuil: number,
      libelle: string
    ) => {
      const j = joursAvant(date, now);
      if (j < 0) {
        alerts.push({ ...base, severity: "critique", message: `${libelle} expirée depuis ${Math.abs(j)} j` });
      } else if (j === 0) {
        alerts.push({ ...base, severity: "critique", message: `${libelle} expire aujourd'hui` });
      } else if (j <= Math.ceil(seuil / 2)) {
        alerts.push({ ...base, severity: "haute", message: `${libelle} expire dans ${j} j` });
      } else if (j <= seuil) {
        alerts.push({ ...base, severity: "moyenne", message: `${libelle} expire dans ${j} j` });
      }
    };

    for (const c of camions) {
      const base = { camionId: c.id, immatriculation: c.immatriculation };
      // Entretien : uniquement le plan d'entretien (source unique).
      for (const m of c.maintenancesPlanifiees) {
        const e = calculerEcheance(m, c.kilometrageActuel, seuils, now);
        const libelle = m.type === "vidange" ? "Vidange" : (TYPES_REPARATION[m.type] ?? humanize(m.type));
        const plan = {
          ...base,
          type: (m.type === "vidange" ? "vidange" : "entretien") as Alerte["type"],
          maintenanceId: m.id,
          statutEcheance: e.statut,
        };
        if (e.statut === "a_renseigner") {
          alerts.push({ ...plan, severity: "moyenne", message: `${libelle} : dernière réalisation à renseigner` });
        } else if (e.statut === "en_retard") {
          const parties: string[] = [];
          if (e.kmRestants !== null && e.kmRestants <= 0) parties.push(`de ${Math.abs(e.kmRestants).toLocaleString("fr-FR")} km`);
          if (e.joursRestants !== null && e.joursRestants < 0) parties.push(`de ${Math.abs(e.joursRestants)} j`);
          alerts.push({ ...plan, severity: "critique", message: `${libelle} en retard ${parties.join(" et ")}`.trim() });
        } else if (e.statut === "bientot") {
          const parties: string[] = [];
          if (e.kmRestants !== null) parties.push(`dans ${e.kmRestants.toLocaleString("fr-FR")} km`);
          if (e.joursRestants !== null) parties.push(e.joursRestants === 0 ? "aujourd'hui" : `dans ${e.joursRestants} j`);
          // « haute » dans la première moitié du seuil.
          const intervalle = m.frequenceKilometrage || Math.max(1, m.kilometrageCible - m.kilometrageDernier);
          const tresProche =
            (e.kmRestants !== null && e.kmRestants <= Math.ceil(intervalle * (seuils.pct / 2))) ||
            (e.joursRestants !== null &&
              e.joursRestants <= Math.ceil((m.frequenceJours ? m.frequenceJours * seuils.pct : seuils.jours) / 2));
          alerts.push({ ...plan, severity: tresProche ? "haute" : "moyenne", message: `${libelle} ${parties.join(" ou ")}` });
        }
      }
      if (c.echeanceAssurance) echeance({ ...base, type: "assurance" }, c.echeanceAssurance, assuranceSeuil, "Assurance");
      if (c.prochaineVisite) echeance({ ...base, type: "visite" }, c.prochaineVisite, visiteSeuil, "Visite technique");
    }

    for (const ch of chauffeurs) {
      if (!ch.dateExpirationCnib) continue;
      echeance(
        {
          camionId: ch.camion?.id ?? null,
          chauffeurId: ch.id,
          immatriculation: ch.camion?.immatriculation ?? "",
          type: "cnib",
        },
        ch.dateExpirationCnib,
        cnibSeuil,
        `CNIB de ${nomComplet(ch.prenom, ch.nom)}`
      );
    }

    const severityOrder = { critique: 0, haute: 1, moyenne: 2 };
    alerts.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);

    return NextResponse.json({
      alerts,
      totalCritique: alerts.filter((a) => a.severity === "critique").length,
      totalHaute: alerts.filter((a) => a.severity === "haute").length,
      total: alerts.length,
    });
  } catch (error) {
    // Correctif : renvoyait 200 avec une liste vide, masquant la panne au front.
    return handleApiError(error, "GET /api/alertes", "Erreur lors du calcul des alertes");
  }
}
