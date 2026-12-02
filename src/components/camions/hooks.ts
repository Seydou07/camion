"use client";

import { useMemo } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";

/**
 * Identifiants des camions ayant un voyage EN_COURS.
 * `/api/camions` ne renvoie pas les voyages : on interroge `/api/voyages`.
 */
export function useCamionsEnVoyage() {
  const { data, isLoading } = useSWR<{ camionId: number }[]>("/api/voyages?statut=EN_COURS", fetcher);
  const ids = useMemo(() => new Set((Array.isArray(data) ? data : []).map((v) => v.camionId)), [data]);
  return { enVoyage: ids, isLoading };
}
