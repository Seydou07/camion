"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { Button, Modal, Select, useToast, type SelectOption } from "@/components/ui";
import { downloadFile } from "@/lib/api-client";
import { fetcher } from "@/lib/fetcher";
import { dateCourte } from "@/lib/format";
import { statusOf, VOYAGE_STATUTS } from "@/lib/labels";
import type { VoyageRef } from "./types";

/** Génère la fiche PDF d'un voyage (document calculé, non stocké). */
export function FicheVoyageModal({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const { data, isLoading } = useSWR<VoyageRef[]>("/api/voyages", fetcher);
  const [voyageId, setVoyageId] = useState("");
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);

  const voyages = useMemo(() => (Array.isArray(data) ? data : []), [data]);
  const options: SelectOption[] = useMemo(
    () =>
      voyages.map((v) => ({
        value: String(v.id),
        label: v.numeroVoyage,
        description: [v.destination, dateCourte(v.dateDebut), statusOf(VOYAGE_STATUTS, v.statut).label].join(" · "),
      })),
    [voyages]
  );

  const generer = async () => {
    const voyage = voyages.find((v) => String(v.id) === voyageId);
    if (!voyage) {
      setError("Choisissez un voyage.");
      return;
    }
    setLoading(true);
    try {
      await downloadFile(`/api/voyages/${voyage.id}/fiche`, `Fiche_Voyage_${voyage.numeroVoyage}.pdf`);
      toast.success("Fiche de voyage téléchargée");
      onClose();
    } catch (err) {
      toast.error("Génération impossible", err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Fiche de voyage"
      description="Récapitulatif PDF généré à partir des données du voyage."
      size="md"
      preventClose={loading}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={loading}>
            Annuler
          </Button>
          <Button type="button" onClick={generer} loading={loading} disabled={!voyageId}>
            Télécharger la fiche
          </Button>
        </>
      }
    >
      <Select
        label="Voyage *"
        value={voyageId}
        onChange={(v) => {
          setVoyageId(v);
          setError(undefined);
        }}
        options={options}
        placeholder={isLoading ? "Chargement des voyages…" : "Choisir un voyage"}
        disabled={isLoading}
        error={error}
        hint="Les voyages les plus récents apparaissent en premier."
      />
    </Modal>
  );
}
