"use client";

import { useDarkMode } from "@/contexts/DarkModeContext";

/**
 * Couleurs des graphiques : emplacements 1 et 2 de la palette catégorielle de
 * référence (bleu / orange), validés en clair et en sombre (écart CVD ≥ 24,
 * contraste ≥ 3:1 sur la surface). Carburant = série 1, réparations = série 2,
 * sur tous les graphiques de la page.
 */
const LIGHT = {
  carburant: "#2a78d6",
  reparations: "#eb6834",
  surface: "#ffffff",
  grid: "#e2e8f0",
  axis: "#64748b",
  cursor: "rgba(148, 163, 184, 0.12)",
};

const DARK = {
  carburant: "#3987e5",
  reparations: "#d95926",
  surface: "#0f172a",
  grid: "#1e293b",
  axis: "#94a3b8",
  cursor: "rgba(148, 163, 184, 0.10)",
};

export type ChartTheme = typeof LIGHT;

export function useChartTheme(): ChartTheme {
  const { darkMode } = useDarkMode();
  return darkMode ? DARK : LIGHT;
}

/** Libellés d'axe abrégés : 1,2 M · 450 k */
export function axeMontant(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${(value / 1_000_000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} M`;
  if (abs >= 1_000) return `${Math.round(value / 1_000).toLocaleString("fr-FR")} k`;
  return String(value);
}
