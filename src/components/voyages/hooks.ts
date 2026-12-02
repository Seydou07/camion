"use client";

import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import type { AlerteMaintenance, CamionOption, ChauffeurOption, Voyage } from "./types";

const asArray = <T>(data: unknown): T[] => (Array.isArray(data) ? (data as T[]) : []);

export function useVoyages() {
  const { data, error, isLoading, mutate } = useSWR<Voyage[]>("/api/voyages", fetcher);
  return { voyages: asArray<Voyage>(data), error: error as Error | undefined, isLoading, mutate };
}

export function useVoyage(id: string | undefined) {
  const { data, error, isLoading, mutate } = useSWR<Voyage>(id ? `/api/voyages/${id}` : null, fetcher);
  return { voyage: data, error: error as Error | undefined, isLoading, mutate };
}

export function useCamions() {
  const { data, isLoading, mutate } = useSWR<CamionOption[]>("/api/camions", fetcher);
  return { camions: asArray<CamionOption>(data), isLoading, mutate };
}

/** Chargé uniquement quand `enabled` (ouverture du formulaire). */
export function useChauffeurs(enabled = true) {
  const { data, isLoading, mutate } = useSWR<ChauffeurOption[]>(enabled ? "/api/chauffeurs" : null, fetcher);
  return { chauffeurs: asArray<ChauffeurOption>(data), isLoading, mutate };
}

export function useAlertes() {
  const { data, mutate } = useSWR<{ alerts: AlerteMaintenance[] }>("/api/alertes", fetcher);
  return { alertes: data?.alerts ?? [], mutate };
}

/** Prix du litre (Paramètres), pour estimer les litres à la clôture. */
export function usePrixLitre(enabled: boolean) {
  const { data } = useSWR<Record<string, string>>(enabled ? "/api/parametres" : null, fetcher);
  const lire = (cle: string) => {
    const n = Number(data?.[cle]);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  return { diesel: lire("prix_litre_diesel"), super91: lire("prix_litre_super91") };
}
