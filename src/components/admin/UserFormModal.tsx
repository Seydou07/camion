"use client";

import { useState } from "react";
import { Button, Checkbox, Input, Modal, Section, Select, useToast } from "@/components/ui";
import type { SelectOption } from "@/components/ui";
import { api } from "@/lib/api-client";
import { ROLES } from "@/lib/labels";
import { LONGUEUR_MIN_MOT_DE_PASSE, emailValide, genererMotDePasse, verifierMotDePasse } from "./password";
import { ROLES_ORDONNES, ROLE_DESCRIPTIONS, type RoleUtilisateur, type Utilisateur } from "./types";

interface UserFormModalProps {
  /** Compte à modifier ; `null` pour une création. */
  utilisateur: Utilisateur | null;
  /** Le compte modifié est celui de la personne connectée. */
  estMoi: boolean;
  /** Ce compte est le seul administrateur. */
  dernierAdmin: boolean;
  onClose: () => void;
  onSaved: () => void;
}

type Erreurs = Partial<Record<"name" | "email" | "motDePasse" | "confirmation", string>>;

const FORM_ID = "utilisateur-form";

const ROLE_OPTIONS: SelectOption[] = ROLES_ORDONNES.map((r) => ({
  value: r,
  label: ROLES[r].label,
  description: ROLE_DESCRIPTIONS[r],
}));

/** Création ou modification d'un compte. À monter uniquement quand la modale est ouverte. */
export function UserFormModal({ utilisateur, estMoi, dernierAdmin, onClose, onSaved }: UserFormModalProps) {
  const toast = useToast();
  const edition = utilisateur !== null;

  const [name, setName] = useState(utilisateur?.name ?? "");
  const [email, setEmail] = useState(utilisateur?.email ?? "");
  const [role, setRole] = useState<string>(
    utilisateur && (ROLES_ORDONNES as string[]).includes(utilisateur.role) ? utilisateur.role : "gestionnaire"
  );
  const [motDePasse, setMotDePasse] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [afficher, setAfficher] = useState(false);
  const [erreurs, setErreurs] = useState<Erreurs>({});
  const [envoi, setEnvoi] = useState(false);

  const roleVerrouille = edition && (estMoi || (dernierAdmin && utilisateur.role === "admin"));
  const raisonVerrou = estMoi
    ? "Vous ne pouvez pas modifier votre propre rôle. Demandez à un autre administrateur."
    : "Seul administrateur : nommez d'abord un autre administrateur.";

  function generer() {
    const mdp = genererMotDePasse();
    setMotDePasse(mdp);
    setConfirmation(mdp);
    setAfficher(true);
  }

  async function soumettre(event: React.FormEvent) {
    event.preventDefault();
    const e: Erreurs = {};
    const nomPropre = name.trim();
    const emailPropre = email.trim().toLowerCase();
    if (!nomPropre) e.name = "Le nom est obligatoire.";
    if (!emailPropre) e.email = "L'adresse e-mail est obligatoire.";
    else if (!emailValide(emailPropre)) e.email = "Adresse e-mail invalide.";
    if (!edition) Object.assign(e, verifierMotDePasse(motDePasse, confirmation));
    setErreurs(e);
    if (Object.keys(e).length > 0) return;

    setEnvoi(true);
    try {
      if (edition) {
        const corps: Record<string, string> = { name: nomPropre, email: emailPropre };
        if (!roleVerrouille && role !== utilisateur.role) corps.role = role;
        await api.put(`/api/users/${utilisateur.id}`, corps);
        toast.success("Compte mis à jour", nomPropre);
      } else {
        await api.post("/api/users", { name: nomPropre, email: emailPropre, role, password: motDePasse });
        toast.success("Compte créé", `Communiquez le mot de passe à ${nomPropre} par un canal sûr.`);
      }
      onSaved();
      onClose();
    } catch (error) {
      toast.error("Enregistrement impossible", error instanceof Error ? error.message : undefined);
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={edition ? `Modifier le compte de ${utilisateur.name}` : "Nouveau compte"}
      description={edition ? utilisateur.email : "La personne se connectera avec son adresse e-mail et ce mot de passe."}
      preventClose={envoi}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={envoi}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={envoi}>
            {edition ? "Enregistrer les modifications" : "Créer le compte"}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={soumettre} noValidate className="space-y-7">
        <Section title="Identité">
          <div className="grid grid-cols-1 gap-4">
            <Input label="Nom complet *" value={name} onChange={(e) => setName(e.target.value)} error={erreurs.name} autoComplete="off" maxLength={100} />
            <Input
              label="Adresse e-mail *"
              type="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={erreurs.email}
              autoComplete="off"
              maxLength={200}
            />
          </div>
        </Section>

        <Section title="Rôle">
          <Select
            label="Rôle"
            options={ROLE_OPTIONS}
            value={role}
            onChange={setRole}
            disabled={roleVerrouille}
            hint={roleVerrouille ? raisonVerrou : ROLE_DESCRIPTIONS[role as RoleUtilisateur]}
          />
        </Section>

        {!edition && (
          <Section
            title="Mot de passe provisoire"
            description="La personne devra le remplacer par son propre mot de passe à sa première connexion."
            action={
              <Button type="button" variant="ghost" size="sm" onClick={generer}>
                Générer
              </Button>
            }
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Mot de passe *"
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
            </div>
            <Checkbox label="Afficher les mots de passe" checked={afficher} onChange={(e) => setAfficher(e.target.checked)} />
          </Section>
        )}
      </form>
    </Modal>
  );
}
