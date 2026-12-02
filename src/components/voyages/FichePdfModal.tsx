"use client";

import { useEffect, useState } from "react";
import { Download, ExternalLink, Loader2 } from "lucide-react";
import { Button, Modal } from "@/components/ui";
import { Notice } from "./Notice";

interface FichePdfModalProps {
  voyageId: number;
  numeroVoyage: string;
  onClose: () => void;
}

type Etat = { statut: "chargement" } | { statut: "pret"; url: string } | { statut: "erreur"; message: string };

/** Aperçu de la fiche A4 (PDF généré par /api/voyages/[id]/fiche). À monter à l'ouverture. */
export function FichePdfModal({ voyageId, numeroVoyage, onClose }: FichePdfModalProps) {
  const [etat, setEtat] = useState<Etat>({ statut: "chargement" });

  useEffect(() => {
    let url: string | null = null;
    let annule = false;
    (async () => {
      try {
        const res = await fetch(`/api/voyages/${voyageId}/fiche`);
        if (!res.ok) {
          const data = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(data?.error || "La fiche n'a pas pu être générée.");
        }
        const blob = await res.blob();
        if (annule) return;
        url = URL.createObjectURL(blob);
        setEtat({ statut: "pret", url });
      } catch (error) {
        if (annule) return;
        const message =
          error instanceof TypeError
            ? "Connexion impossible. Vérifiez votre réseau puis réessayez."
            : error instanceof Error
              ? error.message
              : "La fiche n'a pas pu être générée.";
        setEtat({ statut: "erreur", message });
      }
    })();
    return () => {
      annule = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [voyageId]);

  const nomFichier = `Fiche_voyage_${numeroVoyage}.pdf`;

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="2xl"
      title={`Fiche du voyage ${numeroVoyage}`}
      description="Format A4, prête à imprimer ou à transmettre."
      bodyClassName="p-0 sm:p-0"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Fermer
          </Button>
          {etat.statut === "pret" && (
            <>
              <a
                href={etat.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 [&_svg]:size-4"
              >
                <ExternalLink />
                Ouvrir dans un onglet
              </a>
              <a
                href={etat.url}
                download={nomFichier}
                className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 text-sm font-medium text-white hover:bg-brand-800 dark:bg-brand-600 dark:hover:bg-brand-500 [&_svg]:size-4"
              >
                <Download />
                Télécharger le PDF
              </a>
            </>
          )}
        </>
      }
    >
      <div className="h-[70dvh] bg-slate-100 dark:bg-slate-950">
        {etat.statut === "chargement" && (
          <div className="flex h-full items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="size-4 animate-spin" />
            Génération de la fiche…
          </div>
        )}
        {etat.statut === "erreur" && (
          <div className="p-5">
            <Notice tone="danger" title="Fiche indisponible">
              {etat.message}
            </Notice>
          </div>
        )}
        {etat.statut === "pret" && (
          <iframe src={etat.url} title={`Fiche du voyage ${numeroVoyage}`} className="h-full w-full border-0" />
        )}
      </div>
    </Modal>
  );
}
