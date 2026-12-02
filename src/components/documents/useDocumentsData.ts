"use client";

import { useCallback, useMemo } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { nomComplet } from "@/lib/labels";
import { dateCourte } from "@/lib/format";
import type { CamionRef, ChauffeurRef, DocumentItem, ResolveRattachement, VoyageRef } from "./types";

function asArray<T>(value: T[] | undefined): T[] {
  return Array.isArray(value) ? value : [];
}

/**
 * Charge les documents (actifs et archivés) et les entités de rattachement.
 * La liste des voyages est lourde (carburant, mouvements) : elle n'est
 * demandée que si un document y est rattaché ou si l'onglet Voyages est ouvert.
 */
export function useDocumentsData({ needVoyages }: { needVoyages: boolean }) {
  const docs = useSWR<DocumentItem[]>("/api/documents?statut=tous", fetcher);
  const camions = useSWR<CamionRef[]>("/api/camions", fetcher);
  const chauffeurs = useSWR<ChauffeurRef[]>("/api/chauffeurs", fetcher);
  const documents = useMemo(() => asArray(docs.data), [docs.data]);
  const hasVoyageDocs = useMemo(() => documents.some((d) => d.entiteType === "VOYAGE"), [documents]);
  const voyages = useSWR<VoyageRef[]>(needVoyages || hasVoyageDocs ? "/api/voyages" : null, fetcher);

  const camionsList = useMemo(
    () => asArray(camions.data).slice().sort((a, b) => a.immatriculation.localeCompare(b.immatriculation, "fr")),
    [camions.data]
  );
  const chauffeursList = useMemo(() => asArray(chauffeurs.data), [chauffeurs.data]);
  const voyagesList = useMemo(() => asArray(voyages.data), [voyages.data]);

  const index = useMemo(
    () => ({
      camions: new Map(camionsList.map((c) => [c.id, c])),
      chauffeurs: new Map(chauffeursList.map((c) => [c.id, c])),
      voyages: new Map(voyagesList.map((v) => [v.id, v])),
    }),
    [camionsList, chauffeursList, voyagesList]
  );

  const resolve = useCallback<ResolveRattachement>(
    ({ entiteType, entiteId }) => {
      if (entiteType === "GLOBAL") return { label: "Entreprise" };
      if (entiteId === null) return null;
      if (entiteType === "CAMION") {
        const c = index.camions.get(entiteId);
        return c
          ? { label: c.immatriculation, detail: [c.marque, c.modele].filter(Boolean).join(" "), href: `/camions/${c.id}` }
          : { label: `Camion n° ${entiteId}`, detail: camions.isLoading ? undefined : "Introuvable" };
      }
      if (entiteType === "CHAUFFEUR") {
        const c = index.chauffeurs.get(entiteId);
        return c
          ? { label: nomComplet(c) || c.nom, href: "/chauffeurs" }
          : { label: `Chauffeur n° ${entiteId}`, detail: chauffeurs.isLoading ? undefined : "Introuvable" };
      }
      const v = index.voyages.get(entiteId);
      return v
        ? { label: v.numeroVoyage, detail: `${v.destination} · ${dateCourte(v.dateDebut)}`, href: "/voyages" }
        : { label: `Voyage n° ${entiteId}` };
    },
    [index, camions.isLoading, chauffeurs.isLoading]
  );

  return {
    documents,
    camions: camionsList,
    chauffeurs: chauffeursList,
    voyages: voyagesList,
    loading: docs.isLoading,
    loadingVoyages: voyages.isLoading,
    error: docs.error as Error | undefined,
    reload: docs.mutate,
    resolve,
  };
}
