import { date, dateHeure } from "@/lib/format";
import { nomComplet, statusOf, VOYAGE_STATUTS } from "@/lib/labels";
import type { Voyage } from "./types";
import { bilanVoyage, distance } from "./utils";

/** Nombre au format Excel français : virgule décimale, sans séparateur de milliers. */
function num(value: number | null | undefined, decimals = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "";
  const factor = 10 ** decimals;
  return String(Math.round(value * factor) / factor).replace(".", ",");
}

function cellule(value: string): string {
  // Neutralise les formules (injection CSV) et échappe les guillemets.
  const estNombre = /^-?\d+(,\d+)?$/.test(value);
  const sur = !estNombre && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[;"\n\r]/.test(sur) ? `"${sur.replace(/"/g, '""')}"` : sur;
}

const ENTETES = [
  "N° voyage",
  "Statut",
  "Départ",
  "Arrivée",
  "Durée (h)",
  "Camion",
  "Chauffeur",
  "Apprentis",
  "Destination",
  "Km départ",
  "Km arrivée",
  "Distance (km)",
  "Type carburant",
  "Prévision carburant (F)",
  "Carburant (F)",
  "Écart carburant (F)",
  "Péages (F)",
  "Autres frais (F)",
  "Total hors panne (F)",
  "Litres",
  "L/100 km",
  "Panne en route",
  "Observations",
  "Notes de retour",
];

export function voyagesVersCsv(voyages: Voyage[]): string {
  const lignes = voyages.map((v) => {
    const b = bilanVoyage(v);
    const fin = v.dateFin ? new Date(v.dateFin) : null;
    const heures = fin ? (fin.getTime() - new Date(v.dateDebut).getTime()) / 3_600_000 : null;
    return [
      v.numeroVoyage,
      statusOf(VOYAGE_STATUTS, v.statut).label,
      dateHeure(v.dateDebut),
      v.dateFin ? dateHeure(v.dateFin) : "",
      num(heures, 1),
      v.camion?.immatriculation ?? "",
      nomComplet(v.chauffeur),
      (v.apprentis ?? []).map((a) => nomComplet(a)).join(", "),
      v.destination,
      num(v.kilometrageDepart),
      num(v.kilometrageArrivee),
      num(distance(v)),
      v.typeCarburant ?? "",
      num(b.prevision),
      num(b.carburant),
      num(b.ecartCarburant),
      num(b.peages),
      num(b.autres),
      num(b.totalHorsPanne),
      num(b.litres, 2),
      num(b.consommation, 1),
      v.panneEnRoute ? "Oui" : "Non",
      v.observations ?? "",
      v.notesRetour ?? "",
    ]
      .map((c) => cellule(String(c)))
      .join(";");
  });
  return [ENTETES.map(cellule).join(";"), ...lignes].join("\r\n");
}

/** Télécharge la liste au format CSV (séparateur « ; », BOM UTF-8 pour Excel). */
export function telechargerCsv(voyages: Voyage[]) {
  const contenu = "﻿" + voyagesVersCsv(voyages);
  const blob = new Blob([contenu], { type: "text/csv;charset=utf-8" });
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = `voyages_${date(new Date()).split("/").reverse().join("-")}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
