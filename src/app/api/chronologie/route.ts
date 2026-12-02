import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ApiError, handleApiError, optId, optInt, requireAuth } from "@/lib/api";
import { km, litres, nomComplet } from "@/lib/format";
import { TYPES_REPARATION } from "@/lib/labels";
import {
  GRAVITE_INFO,
  LIBELLES_TYPE_INSPECTION,
  STATUT_SIGNALEMENT_INFO,
  lireResultats,
  type Gravite,
  type StatutSignalement,
  type TypeInspection,
} from "@/lib/inspection";

export const dynamic = "force-dynamic";

/** Familles d'événements (filtres de l'écran). */
const TYPES = [
  "voyage",
  "carburant",
  "reparation",
  "entretien",
  "inspection",
  "signalement",
  "compteur",
  "stock",
  "affectation",
  "document",
] as const;
type TypeEvenement = (typeof TYPES)[number];

type Tone = "neutral" | "success" | "warning" | "danger" | "info";

interface Evenement {
  id: string;
  type: TypeEvenement;
  date: string;
  titre: string;
  detail: string | null;
  montant: number | null;
  lien: string | null;
  tone: Tone;
}

const TYPES_ENTRETIEN = new Set(["vidange", "entretien", "revision"]);

const typeRep = (t: string) => TYPES_REPARATION[t] ?? t;
const joindre = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(" · ") || null;

/**
 * GET /api/chronologie?camionId=&limit=&types=voyage,carburant
 * Chronologie complète d'un camion, du plus récent au plus ancien.
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const camionId = optId(searchParams.get("camionId"), "Camion");
    if (!camionId) throw new ApiError("Le camion est obligatoire");
    const limit = optInt(searchParams.get("limit"), "Limite", { min: 1, max: 1000 }) ?? 200;
    const typesDemandes = (searchParams.get("types") ?? "")
      .split(",")
      .map((t) => t.trim())
      .filter((t): t is TypeEvenement => (TYPES as readonly string[]).includes(t));
    const veut = (t: TypeEvenement) => typesDemandes.length === 0 || typesDemandes.includes(t);

    const camion = await prisma.camion.findUnique({ where: { id: camionId }, select: { id: true } });
    if (!camion) throw new ApiError("Camion introuvable", 404);

    const take = limit;
    const desc = "desc" as const;
    const vide = Promise.resolve([] as never[]);

    const [voyages, mouvements, reparations, entretiens, inspections, signalements, releves, sorties, affectations, documents] =
      await Promise.all([
        veut("voyage")
          ? prisma.voyage.findMany({
              where: { camionId },
              orderBy: { dateDebut: desc },
              take,
              select: {
                id: true,
                numeroVoyage: true,
                destination: true,
                statut: true,
                dateDebut: true,
                dateFin: true,
                kilometrageDepart: true,
                kilometrageArrivee: true,
                coutCarburantReel: true,
                coutPeages: true,
                autresCouts: true,
                chauffeur: { select: { nom: true, prenom: true } },
              },
            })
          : vide,
        veut("carburant")
          ? prisma.mouvementCarburant.findMany({
              where: { carburant: { camionId }, typeOperation: { in: ["DEPENSE", "COMPLEMENT"] }, montant: { gt: 0 } },
              orderBy: { dateOperation: desc },
              take,
              select: {
                id: true,
                dateOperation: true,
                typeOperation: true,
                montant: true,
                litres: true,
                stationService: true,
                kilometrage: true,
                carburant: { select: { voyageId: true, voyage: { select: { numeroVoyage: true } } } },
              },
            })
          : vide,
        veut("reparation") || veut("entretien")
          ? prisma.reparation.findMany({
              where: { camionId },
              orderBy: { date: desc },
              take,
              select: { id: true, date: true, type: true, garage: true, description: true, cout: true, statut: true, kilometrage: true },
            })
          : vide,
        veut("entretien")
          ? prisma.maintenancePlanifiee.findMany({
              where: { camionId, statut: "realise", derniereDate: { not: null } },
              orderBy: { derniereDate: desc },
              take,
              select: { id: true, type: true, description: true, derniereDate: true, kilometrageDernier: true },
            })
          : vide,
        veut("inspection")
          ? prisma.inspection.findMany({
              where: { camionId },
              orderBy: { date: desc },
              take,
              select: {
                id: true,
                type: true,
                date: true,
                kilometrage: true,
                conforme: true,
                resultats: true,
                voyage: { select: { id: true, numeroVoyage: true } },
                chauffeur: { select: { nom: true, prenom: true } },
              },
            })
          : vide,
        veut("signalement")
          ? prisma.signalement.findMany({
              where: { camionId },
              orderBy: { dateSignalement: desc },
              take,
              select: {
                id: true,
                titre: true,
                gravite: true,
                statut: true,
                source: true,
                dateSignalement: true,
                dateResolution: true,
                noteResolution: true,
                inspectionId: true,
              },
            })
          : vide,
        veut("compteur")
          ? prisma.releveCompteur.findMany({
              where: { camionId, annule: false, OR: [{ source: { in: ["manuel", "correction", "initial"] } }, { anomalie: true }] },
              orderBy: { date: desc },
              take,
              select: { id: true, date: true, kilometrage: true, source: true, anomalie: true, commentaire: true },
            })
          : vide,
        veut("stock")
          ? prisma.mouvementStock.findMany({
              where: { camionId, type: "SORTIE" },
              orderBy: { date: desc },
              take,
              select: {
                id: true,
                date: true,
                quantite: true,
                prixUnitaire: true,
                reparationId: true,
                pieceJustificative: true,
                article: { select: { designation: true, unite: true } },
              },
            })
          : vide,
        veut("affectation")
          ? prisma.affectationChauffeur.findMany({
              where: { camionId },
              orderBy: { debut: desc },
              take,
              select: {
                id: true,
                role: true,
                debut: true,
                fin: true,
                motif: true,
                chauffeur: { select: { id: true, nom: true, prenom: true } },
              },
            })
          : vide,
        veut("document")
          ? prisma.document.findMany({
              where: { entiteType: "CAMION", entiteId: camionId },
              orderBy: { createdAt: desc },
              take,
              select: { id: true, nom: true, type: true, createdAt: true, dateExpiration: true, statut: true },
            })
          : vide,
      ]);

    const ev: Evenement[] = [];
    const push = (e: Omit<Evenement, "date"> & { date: Date | null | undefined }) => {
      if (!e.date) return;
      ev.push({ ...e, date: e.date.toISOString() });
    };

    for (const v of voyages) {
      const equipage = nomComplet(v.chauffeur?.prenom, v.chauffeur?.nom);
      push({
        id: `voyage-depart-${v.id}`,
        type: "voyage",
        date: v.dateDebut,
        titre: `Départ du voyage ${v.numeroVoyage}`,
        detail: joindre(`Vers ${v.destination}`, equipage !== "—" && equipage ? equipage : null, km(v.kilometrageDepart)),
        montant: null,
        lien: `/voyages/${v.id}`,
        tone: "info",
      });
      if (v.dateFin && v.statut === "CLOTURE") {
        const cout = (v.coutCarburantReel ?? 0) + v.coutPeages + v.autresCouts;
        const dist = v.kilometrageArrivee !== null ? v.kilometrageArrivee - v.kilometrageDepart : null;
        push({
          id: `voyage-arrivee-${v.id}`,
          type: "voyage",
          date: v.dateFin,
          titre: `Retour du voyage ${v.numeroVoyage}`,
          detail: joindre(v.destination, dist !== null && dist >= 0 ? `${km(dist)} parcourus` : null, km(v.kilometrageArrivee)),
          montant: cout > 0 ? cout : null,
          lien: `/voyages/${v.id}`,
          tone: "success",
        });
      } else if (v.dateFin && v.statut === "ANNULE") {
        push({
          id: `voyage-annule-${v.id}`,
          type: "voyage",
          date: v.dateFin,
          titre: `Voyage ${v.numeroVoyage} annulé`,
          detail: v.destination,
          montant: null,
          lien: `/voyages/${v.id}`,
          tone: "neutral",
        });
      }
    }

    for (const m of mouvements) {
      push({
        id: `carburant-${m.id}`,
        type: "carburant",
        date: m.dateOperation,
        titre: m.typeOperation === "COMPLEMENT" ? "Complément carburant" : "Plein de carburant",
        detail: joindre(
          m.litres ? litres(m.litres) : null,
          m.stationService,
          m.kilometrage ? km(m.kilometrage) : null,
          m.carburant.voyage ? `voyage ${m.carburant.voyage.numeroVoyage}` : null
        ),
        montant: m.montant,
        lien: m.carburant.voyageId ? `/voyages/${m.carburant.voyageId}` : "/carburant",
        tone: "neutral",
      });
    }

    for (const r of reparations) {
      const entretien = TYPES_ENTRETIEN.has(r.type);
      if (entretien ? !veut("entretien") : !veut("reparation")) continue;
      const annulee = r.statut === "annulee" || r.statut === "annule";
      push({
        id: `reparation-${r.id}`,
        type: entretien ? "entretien" : "reparation",
        date: r.date,
        titre: `${entretien ? "Entretien" : "Réparation"} : ${typeRep(r.type).toLowerCase()}${annulee ? " (annulée)" : r.statut === "en_cours" ? " (en cours)" : r.statut === "planifiee" ? " (planifiée)" : ""}`,
        detail: joindre(r.garage, r.description.slice(0, 160), r.kilometrage ? km(r.kilometrage) : null),
        montant: annulee ? null : r.cout,
        lien: "/maintenance",
        tone: annulee ? "neutral" : r.statut === "terminee" ? "success" : "warning",
      });
    }

    for (const e of entretiens) {
      push({
        id: `entretien-${e.id}`,
        type: "entretien",
        date: e.derniereDate,
        titre: `Entretien planifié réalisé : ${typeRep(e.type).toLowerCase()}`,
        detail: joindre(e.description, e.kilometrageDernier ? km(e.kilometrageDernier) : null),
        montant: null,
        lien: "/maintenance",
        tone: "success",
      });
    }

    for (const i of inspections) {
      const defauts = lireResultats(i.resultats).filter((r) => r.resultat === "defaut");
      const conducteur = nomComplet(i.chauffeur?.prenom, i.chauffeur?.nom);
      push({
        id: `inspection-${i.id}`,
        type: "inspection",
        date: i.date,
        titre: `${LIBELLES_TYPE_INSPECTION[i.type as TypeInspection] ?? "Contrôle"} : ${i.conforme ? "conforme" : `${defauts.length} défaut${defauts.length > 1 ? "s" : ""}`}`,
        detail: joindre(
          defauts.length > 0 ? defauts.map((d) => d.libelle).join(", ") : null,
          i.voyage ? `voyage ${i.voyage.numeroVoyage}` : null,
          conducteur && conducteur !== "—" ? conducteur : null,
          i.kilometrage ? km(i.kilometrage) : null
        ),
        montant: null,
        lien: i.voyage ? `/voyages/${i.voyage.id}` : null,
        tone: i.conforme ? "success" : defauts.some((d) => d.gravite === "critique") ? "danger" : "warning",
      });
    }

    for (const s of signalements) {
      const g = GRAVITE_INFO[s.gravite as Gravite]?.label ?? s.gravite;
      push({
        id: `signalement-${s.id}`,
        type: "signalement",
        date: s.dateSignalement,
        titre: `Signalement : ${s.titre}`,
        detail: joindre(`Gravité ${g.toLowerCase()}`, STATUT_SIGNALEMENT_INFO[s.statut as StatutSignalement]?.label),
        montant: null,
        lien: `/signalements?id=${s.id}`,
        tone: s.gravite === "critique" ? "danger" : "warning",
      });
      if (s.dateResolution && (s.statut === "resolu" || s.statut === "ignore")) {
        push({
          id: `signalement-fin-${s.id}`,
          type: "signalement",
          date: s.dateResolution,
          titre: `${s.statut === "resolu" ? "Résolu" : "Classé sans suite"} : ${s.titre}`,
          detail: s.noteResolution,
          montant: null,
          lien: `/signalements?id=${s.id}`,
          tone: s.statut === "resolu" ? "success" : "neutral",
        });
      }
    }

    for (const r of releves) {
      push({
        id: `compteur-${r.id}`,
        type: "compteur",
        date: r.date,
        titre:
          r.source === "correction"
            ? `Compteur corrigé à ${km(r.kilometrage)}`
            : r.anomalie
              ? `Relevé incohérent : ${km(r.kilometrage)}`
              : `Relevé du compteur : ${km(r.kilometrage)}`,
        detail: r.commentaire,
        montant: null,
        lien: null,
        tone: r.anomalie || r.source === "correction" ? "warning" : "neutral",
      });
    }

    for (const m of sorties) {
      const qte = Math.abs(m.quantite);
      push({
        id: `stock-${m.id}`,
        type: "stock",
        date: m.date,
        titre: `Sortie de stock : ${m.article.designation}`,
        detail: joindre(`${qte.toLocaleString("fr-FR")} ${m.article.unite}`, m.reparationId ? "pour une réparation" : null, m.pieceJustificative),
        montant: qte * m.prixUnitaire > 0 ? qte * m.prixUnitaire : null,
        lien: "/stock",
        tone: "neutral",
      });
    }

    for (const a of affectations) {
      const nom = nomComplet(a.chauffeur.prenom, a.chauffeur.nom);
      const role = a.role === "apprenti" ? "apprenti" : "chauffeur titulaire";
      push({
        id: `affectation-${a.id}`,
        type: "affectation",
        date: a.debut,
        titre: `${nom} affecté comme ${role}`,
        detail: a.motif,
        montant: null,
        lien: null,
        tone: "info",
      });
      if (a.fin) {
        push({
          id: `affectation-fin-${a.id}`,
          type: "affectation",
          date: a.fin,
          titre: `Fin d'affectation de ${nom} (${role})`,
          detail: null,
          montant: null,
          lien: null,
          tone: "neutral",
        });
      }
    }

    for (const d of documents) {
      push({
        id: `document-${d.id}`,
        type: "document",
        date: d.createdAt,
        titre: `Document ajouté : ${d.nom}`,
        detail: d.dateExpiration ? `Expire le ${d.dateExpiration.toLocaleDateString("fr-FR")}` : null,
        montant: null,
        lien: "/documents",
        tone: "neutral",
      });
    }

    // Même instant : le voyage d'abord, puis contrôle, signalements, réparation, plein.
    const rang: Record<TypeEvenement, number> = {
      voyage: 0, inspection: 1, signalement: 2, reparation: 3, entretien: 3, carburant: 4, stock: 5, compteur: 6, affectation: 7, document: 8,
    };
    ev.sort((a, b) => b.date.localeCompare(a.date) || rang[a.type] - rang[b.type] || a.id.localeCompare(b.id));
    const evenements = ev.slice(0, limit);

    return NextResponse.json({
      camionId,
      evenements,
      // Plus d'événements existent au-delà de la limite.
      tronque: ev.length > limit,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/chronologie", "Erreur lors de la construction de la chronologie");
  }
}
