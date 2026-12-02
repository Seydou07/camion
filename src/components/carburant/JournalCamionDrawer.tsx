"use client";

import Link from "next/link";
import { Fuel } from "lucide-react";
import { Button, Drawer } from "@/components/ui";
import { JournalCarburant } from "./JournalCarburant";
import type { CamionFlotte } from "./types";

interface JournalCamionDrawerProps {
  camion: CamionFlotte;
  canEdit: boolean;
  onClose: () => void;
  onOpenDossier: (dossierId: number) => void;
  onAddPlein: (camionId: number) => void;
}

/** Journal carburant d'un camion, ouvert depuis l'onglet « Par camion ». */
export function JournalCamionDrawer({ camion, canEdit, onClose, onOpenDossier, onAddPlein }: JournalCamionDrawerProps) {
  return (
    <Drawer
      isOpen
      onClose={onClose}
      size="xl"
      title={`Journal carburant du camion ${camion.immatriculation}`}
      description={[
        [camion.marque, camion.modele].filter(Boolean).join(" "),
        camion.carburant,
        camion.capaciteReservoir ? `réservoir ${camion.capaciteReservoir} L` : "réservoir non renseigné",
      ]
        .filter(Boolean)
        .join(" · ")}
      footer={
        <>
          <Link
            href={`/camions/${camion.id}`}
            className="inline-flex h-9 items-center px-3 text-sm font-medium text-brand-700 hover:underline dark:text-brand-300"
          >
            Fiche du camion
          </Link>
          {canEdit && (
            <Button type="button" icon={<Fuel />} onClick={() => onAddPlein(camion.id)}>
              Plein hors voyage
            </Button>
          )}
        </>
      }
    >
      <JournalCarburant camionId={camion.id} onOpenDossier={onOpenDossier} />
    </Drawer>
  );
}
