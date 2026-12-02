import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, requireAuth } from "@/lib/api";
import { nomComplet } from "@/lib/format";

// Données authentifiées : pas de cache partagé (l'ancien `revalidate = 30` était
// incompatible avec une réponse dépendante de la session).
export const dynamic = "force-dynamic";

const CLES = [
  "alerts_vidange_km",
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
  type: "vidange" | "assurance" | "visite" | "cnib";
  severity: "critique" | "haute" | "moyenne";
  message: string;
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
          dernierKilometrageVidange: true,
          frequenceVidange: true,
          echeanceAssurance: true,
          prochaineVisite: true,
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
    const defaultVidangeKm = num("alerts_vidange_km", 1000);
    // Seuil d'alerte vidange en % de l'intervalle (défaut 20 %) ; "haute" à la moitié.
    const vidangePct = Math.min(num("alerts_vidange_seuil_pct", 20), 100) / 100;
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
      const intervalKm = c.frequenceVidange || defaultVidangeKm;
      if (intervalKm > 0) {
        const kmLeft = c.dernierKilometrageVidange + intervalKm - c.kilometrageActuel;
        if (kmLeft <= 0) {
          alerts.push({ ...base, type: "vidange", severity: "critique", message: `Vidange dépassée de ${Math.abs(kmLeft)} km` });
        } else if (kmLeft <= Math.ceil(intervalKm * (vidangePct / 2))) {
          alerts.push({ ...base, type: "vidange", severity: "haute", message: `Vidange dans ${kmLeft} km` });
        } else if (kmLeft <= Math.ceil(intervalKm * vidangePct)) {
          alerts.push({ ...base, type: "vidange", severity: "moyenne", message: `Vidange dans ${kmLeft} km` });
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
