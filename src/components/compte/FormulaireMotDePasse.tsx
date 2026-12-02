"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { CircleAlert } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { api } from "@/lib/api-client";
import { verifierPolitique } from "@/lib/mot-de-passe";
import { ChampMotDePasse, NouveauMotDePasse } from "./NouveauMotDePasse";

interface Props {
  /** Affiche aussi le nom et l'e-mail (première connexion : la personne peut les corriger). */
  avecIdentite?: boolean;
  nomInitial?: string;
  emailInitial?: string;
  libelleBouton?: string;
  onSucces: () => void;
}

/** Changement de mot de passe (et éventuellement d'identité) du compte connecté. */
export function FormulaireMotDePasse({ avecIdentite, nomInitial = "", emailInitial = "", libelleBouton = "Enregistrer", onSucces }: Props) {
  const { update } = useSession();
  const [name, setName] = useState(nomInitial);
  const [email, setEmail] = useState(emailInitial);
  const [actuel, setActuel] = useState("");
  const [nouveau, setNouveau] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);

  const valider = async (e: React.FormEvent) => {
    e.preventDefault();
    setErreur("");
    if (!actuel) return setErreur("Saisissez votre mot de passe actuel.");
    const politique = verifierPolitique(nouveau, email || emailInitial);
    if (!politique.valide) return setErreur(`Nouveau mot de passe refusé : ${politique.erreurs.join(" ")}`);
    if (nouveau !== confirmation) return setErreur("Les deux mots de passe ne correspondent pas.");
    if (nouveau === actuel) return setErreur("Le nouveau mot de passe doit être différent de l'actuel.");
    setEnvoi(true);
    try {
      await api.put("/api/compte", {
        motDePasseActuel: actuel,
        nouveauMotDePasse: nouveau,
        ...(avecIdentite ? { name: name.trim(), email: email.trim() } : {}),
      });
      // Relit le compte dans la session (lève l'obligation de changement).
      await update();
      setActuel("");
      setNouveau("");
      setConfirmation("");
      onSucces();
    } catch (err) {
      setErreur((err as Error).message);
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <form onSubmit={valider} className="space-y-5">
      {avecIdentite && (
        <div className="grid grid-cols-1 gap-4">
          <Input label="Nom complet" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
          <Input
            label="Adresse e-mail (identifiant de connexion)"
            type="email"
            inputMode="email"
            autoCapitalize="none"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
      )}
      <ChampMotDePasse id="mdp-actuel" label="Mot de passe actuel" value={actuel} onChange={setActuel} autoComplete="current-password" autoFocus={!avecIdentite} />
      <NouveauMotDePasse valeur={nouveau} confirmation={confirmation} onValeur={setNouveau} onConfirmation={setConfirmation} />
      {erreur && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          {erreur}
        </div>
      )}
      <Button type="submit" loading={envoi} className="w-full sm:w-auto">
        {libelleBouton}
      </Button>
    </form>
  );
}
