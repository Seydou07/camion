/**
 * Export CSV lisible par Excel en français : séparateur « ; », BOM UTF-8,
 * nombres bruts avec virgule décimale.
 */
export type CsvValue = string | number | null | undefined;

function cellule(value: CsvValue): string {
  if (value === null || value === undefined) return "";
  let text = typeof value === "number" ? (Number.isFinite(value) ? String(Math.round(value * 100) / 100).replace(".", ",") : "") : value;
  // Neutralise les formules (injection CSV) : =, +, -, @ en tête de texte.
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function telechargerCsv(nomFichier: string, entetes: string[], lignes: CsvValue[][]) {
  const contenu = [entetes, ...lignes].map((l) => l.map(cellule).join(";")).join("\r\n");
  const blob = new Blob(["﻿" + contenu], { type: "text/csv;charset=utf-8" });
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = nomFichier;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

/** Date au format JJ/MM/AAAA pour l'export (vide si absente). */
export function dateCsv(value: string | null | undefined): string {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("fr-FR");
}
