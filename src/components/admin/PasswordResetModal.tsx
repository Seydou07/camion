"use client";

import { useState } from "react";
import { Button, Checkbox, Input, Modal, useToast } from "@/components/ui";
import { api } from "@/lib/api-client";
import { LONGUEUR_MIN_MOT_DE_PASSE, genererMotDePasse, verifierMotDePasse } from "./password";
import type { Utilisateur } from "./types";

interface PasswordResetModalProps {
  utilisateur: Utilisateur;
  estMoi: boolean;
  onClose: () => void;
}

const FORM_ID = "mot-de-passe-form";

/** Réinitialisation du mot de passe d'un compte par un administrateur. */
export function PasswordResetModal({ utilisateur, estMoi, onClose }: PasswordResetModalProps) {
  const toast = useToast();
  const [motDePasse, setMotDePasse] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [afficher, setAfficher] = useState(false);
  const [erreurs, setErreurs] = useState<{ motDePasse?: string; confirmation?: string }>({});
  const [envoi, setEnvoi] = useState(false);

  function generer() {
    const mdp = genererMotDePasse();
    setMotDePasse(mdp);
    setConfirmation(mdp);
    setAfficher(true);
  }

  async function soumettre(event: React.FormEvent) {
    event.preventDefault();
    const e = verifierMotDePasse(motDePasse, confirmation);
    setErreurs(e);
    if (e.motDePasse || e.confirmation) return;
    setEnvoi(true);
    try {
      await api.put(`/api/users/${utilisateur.id}`, { password: motDePasse });
      toast.success("Mot de passe réinitialisé", estMoi ? "Utilisez-le à votre prochaine connexion." : `Transmettez-le à ${utilisateur.name} par un canal sûr.`);
      onClose();
    } catch (error) {
      toast.error("Réinitialisation impossible", error instanceof Error ? error.message : undefined);
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="sm"
      title={estMoi ? "Changer mon mot de passe" : `Réinitialiser le mot de passe de ${utilisateur.name}`}
      description={
        estMoi
          ? "L'ancien mot de passe cessera de fonctionner immédiatement."
          : "Mot de passe provisoire : la personne devra en choisir un nouveau à sa prochaine connexion."
      }
      preventClose={envoi}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={envoi}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={envoi}>
            Enregistrer le mot de passe
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={soumettre} noValidate className="space-y-4">
        <Input
          label="Nouveau mot de passe *"
          type={afficher ? "text" : "password"}
          value={motDePasse}
          onChange={(e) => setMotDePasse(e.target.value)}
          error={erreurs.motDePasse}
          hint={`${LONGUEUR_MIN_MOT_DE_PASSE} caractères au minimum`}
          autoComplete="new-password"
        />
        <Input
          label="Confirmation *"
          type={afficher ? "text" : "password"}
          value={confirmation}
          onChange={(e) => setConfirmation(e.target.value)}
          error={erreurs.confirmation}
          autoComplete="new-password"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Checkbox label="Afficher" checked={afficher} onChange={(e) => setAfficher(e.target.checked)} />
          <Button type="button" variant="ghost" size="sm" onClick={generer}>
            Générer un mot de passe
          </Button>
        </div>
      </form>
    </Modal>
  );
}
