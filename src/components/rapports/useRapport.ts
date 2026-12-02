"use client";

import useSWR from "swr";
import { api } from "@/lib/api-client";
import { estAnneeComplete, libelleMois, moisCourant, moisDeLaPeriode, type MoisRef, type Periode } from "./periode";

/* ---------------------------- Réponse de l'API ---------------------------- */
interface ComparatifCamionApi {
  id: number;
  immatriculation: string;
  marque?: string;
  chauffeurNom?: string;
  carburant: number;
  litres: number;
  reparation: number;
  coutTotal: number;
  nbVoyages: number;
  litresConsommes: number;
  kmParcourus: number;
}

interface RapportApi {
  coutCarburant: number;
  coutReparations: number;
  nbAlertesMaintenance: number;
  evolutionMensuelle: { name: string; Carburant: number; Maintenance: number }[];
  comparatifCamions: ComparatifCamionApi[];
  statsVoyages?: {
    nombre: number;
    nombreTermines: number;
    litresAchetesTotal: number;
    litresConsommesTotal: number;
  };
}

/* ------------------------------ Modèle client ----------------------------- */
export interface LigneCamion {
  id: number;
  immatriculation: string;
  marque: string;
  chauffeurNom: string;
  carburant: number;
  litres: number;
  reparation: number;
  coutTotal: number;
  nbVoyages: number;
  litresConsommes: number;
  kmParcourus: number;
  /** L/100 km, null sans kilomètres ni litres consommés. */
  conso: number | null;
  /** F/km, null sans kilomètres. */
  coutKm: number | null;
}

export interface PointEvolution {
  label: string;
  carburant: number;
  maintenance: number;
  dansPeriode: boolean;
}

export interface Synthese {
  coutCarburant: number;
  coutReparations: number;
  coutTotal: number;
  kmParcourus: number;
  nbVoyages: number;
  nbVoyagesTermines: number;
  litresAchetes: number;
  litresConsommes: number;
  conso: number | null;
  coutKm: number | null;
  nbAlertesMaintenance: number;
  camions: LigneCamion[];
  evolution: PointEvolution[];
  evolutionTitre: string;
}

const MOIS_COURTS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

function url(annee: number, mois: number | null, camionIds: string[]): string {
  const q = new URLSearchParams({ annee: String(annee), types: "carburant,maintenance" });
  if (mois) q.set("mois", String(mois));
  if (camionIds.length) q.set("camionIds", camionIds.join(","));
  return `/api/rapports?${q.toString()}`;
}

const conso = (litres: number, km: number) => (km > 0 && litres > 0 ? (litres / km) * 100 : null);

function fusionnerCamions(reponses: RapportApi[]): LigneCamion[] {
  const map = new Map<number, LigneCamion>();
  for (const r of reponses) {
    for (const c of r.comparatifCamions ?? []) {
      const cur =
        map.get(c.id) ??
        ({
          id: c.id,
          immatriculation: c.immatriculation,
          marque: c.marque ?? "",
          chauffeurNom: c.chauffeurNom ?? "",
          carburant: 0,
          litres: 0,
          reparation: 0,
          coutTotal: 0,
          nbVoyages: 0,
          litresConsommes: 0,
          kmParcourus: 0,
          conso: null,
          coutKm: null,
        } satisfies LigneCamion);
      cur.carburant += c.carburant || 0;
      cur.litres += c.litres || 0;
      cur.reparation += c.reparation || 0;
      cur.coutTotal += c.coutTotal || 0;
      cur.nbVoyages += c.nbVoyages || 0;
      cur.litresConsommes += c.litresConsommes || 0;
      cur.kmParcourus += c.kmParcourus || 0;
      map.set(c.id, cur);
    }
  }
  return [...map.values()].map((c) => ({
    ...c,
    conso: conso(c.litresConsommes, c.kmParcourus),
    coutKm: c.kmParcourus > 0 ? c.coutTotal / c.kmParcourus : null,
  }));
}

function evolutionAnnuelle(r: RapportApi, annee: number, moisSelection: MoisRef[]): PointEvolution[] {
  const courant = moisCourant();
  const selection = new Set(moisSelection.filter((m) => m.annee === annee).map((m) => m.mois));
  const dernier = annee === courant.annee ? courant.mois : 12;
  return (r.evolutionMensuelle ?? []).slice(0, dernier).map((p, i) => ({
    label: MOIS_COURTS[i],
    carburant: p.Carburant || 0,
    maintenance: p.Maintenance || 0,
    dansPeriode: selection.size === 0 || selection.has(i + 1),
  }));
}

interface Requete {
  urls: string[];
  /** Appel annuel complémentaire pour situer un mois isolé dans son année. */
  contexte: string | null;
}

function planifier(periode: Periode, camionIds: string[]): Requete {
  if (estAnneeComplete(periode)) return { urls: [url(periode.debut.annee, null, camionIds)], contexte: null };
  const mois = moisDeLaPeriode(periode);
  return {
    urls: mois.map((m) => url(m.annee, m.mois, camionIds)),
    contexte: mois.length === 1 ? url(mois[0].annee, null, camionIds) : null,
  };
}

async function charger(periode: Periode, req: Requete): Promise<Synthese> {
  const [reponses, contexte] = await Promise.all([
    Promise.all(req.urls.map((u) => api.get<RapportApi>(u))),
    req.contexte ? api.get<RapportApi>(req.contexte) : Promise.resolve(null),
  ]);
  const mois = moisDeLaPeriode(periode);
  const camions = fusionnerCamions(reponses);

  let evolution: PointEvolution[];
  let evolutionTitre: string;
  if (estAnneeComplete(periode)) {
    evolution = evolutionAnnuelle(reponses[0], periode.debut.annee, []);
    evolutionTitre = `Dépenses mensuelles ${periode.debut.annee}`;
  } else if (contexte) {
    evolution = evolutionAnnuelle(contexte, mois[0].annee, mois);
    evolutionTitre = `Dépenses mensuelles ${mois[0].annee}, ${libelleMois(mois[0])} en évidence`;
  } else {
    evolution = reponses.map((r, i) => ({
      label: mois[i].annee === periode.fin.annee && mois[0].annee === periode.fin.annee ? MOIS_COURTS[mois[i].mois - 1] : libelleMois(mois[i], true),
      carburant: r.coutCarburant || 0,
      maintenance: r.coutReparations || 0,
      dansPeriode: true,
    }));
    evolutionTitre = "Dépenses mensuelles de la période";
  }

  const somme = (f: (r: RapportApi) => number) => reponses.reduce((s, r) => s + (f(r) || 0), 0);
  const coutCarburant = somme((r) => r.coutCarburant);
  const coutReparations = somme((r) => r.coutReparations);
  const kmParcourus = camions.reduce((s, c) => s + c.kmParcourus, 0);
  // Consommation de flotte : uniquement les camions qui ont à la fois des km et des litres relevés.
  const mesures = camions.filter((c) => c.conso !== null);
  const kmMesures = mesures.reduce((s, c) => s + c.kmParcourus, 0);
  const litresMesures = mesures.reduce((s, c) => s + c.litresConsommes, 0);

  return {
    coutCarburant,
    coutReparations,
    coutTotal: coutCarburant + coutReparations,
    kmParcourus,
    nbVoyages: somme((r) => r.statsVoyages?.nombre ?? 0),
    nbVoyagesTermines: somme((r) => r.statsVoyages?.nombreTermines ?? 0),
    litresAchetes: somme((r) => r.statsVoyages?.litresAchetesTotal ?? 0),
    litresConsommes: somme((r) => r.statsVoyages?.litresConsommesTotal ?? 0),
    conso: conso(litresMesures, kmMesures),
    coutKm: kmParcourus > 0 ? (coutCarburant + coutReparations) / kmParcourus : null,
    // Indicateur instantané (non lié à la période) : on prend la dernière réponse.
    nbAlertesMaintenance: reponses[reponses.length - 1]?.nbAlertesMaintenance ?? 0,
    camions,
    evolution,
    evolutionTitre,
  };
}

export function useRapport(periode: Periode, camionIds: string[]) {
  const req = planifier(periode, camionIds);
  const key = ["rapport", ...req.urls, req.contexte ?? ""].join("|");
  return useSWR<Synthese>(key, () => charger(periode, req), {
    keepPreviousData: true,
    revalidateOnFocus: false,
  });
}
