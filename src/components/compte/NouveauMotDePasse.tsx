"use client";

import { useState } from "react";
import { Check, Eye, EyeOff } from "lucide-react";
import { Field } from "@/components/ui";
import { reglesAffichees } from "@/lib/mot-de-passe";
import { cn } from "@/lib/utils";

const champ =
  "h-10 w-full rounded-lg border border-slate-300 bg-white pl-3 pr-10 text-sm text-slate-900 hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";

interface MotDePasseProps {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: "current-password" | "new-password";
  error?: string;
  autoFocus?: boolean;
}

/** Champ mot de passe avec bouton afficher / masquer. */
export function ChampMotDePasse({ id, label, value, onChange, autoComplete, error, autoFocus }: MotDePasseProps) {
  const [visible, setVisible] = useState(false);
  return (
    <Field label={label} htmlFor={id} error={error}>
      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          className={cn(champ, error && "border-red-400")}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
          className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
        >
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
    </Field>
  );
}

interface NouveauMotDePasseProps {
  valeur: string;
  confirmation: string;
  onValeur: (v: string) => void;
  onConfirmation: (v: string) => void;
  erreur?: string;
}

/** Nouveau mot de passe + confirmation, avec les règles cochées en direct. */
export function NouveauMotDePasse({ valeur, confirmation, onValeur, onConfirmation, erreur }: NouveauMotDePasseProps) {
  const regles = reglesAffichees(valeur);
  const differents = confirmation.length > 0 && confirmation !== valeur;
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <ChampMotDePasse id="nouveau-mdp" label="Nouveau mot de passe" value={valeur} onChange={onValeur} autoComplete="new-password" error={erreur} />
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {regles.map((r) => (
            <li
              key={r.libelle}
              className={cn("flex items-center gap-1 text-xs", r.ok ? "text-emerald-700 dark:text-emerald-400" : "text-slate-500")}
            >
              <Check className={cn("size-3.5", !r.ok && "opacity-30")} />
              {r.libelle}
            </li>
          ))}
        </ul>
      </div>
      <ChampMotDePasse
        id="confirmation-mdp"
        label="Confirmer le mot de passe"
        value={confirmation}
        onChange={onConfirmation}
        autoComplete="new-password"
        error={differents ? "Les deux mots de passe ne correspondent pas." : undefined}
      />
    </div>
  );
}
