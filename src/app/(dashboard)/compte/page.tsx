"use client";

import useSWR from "swr";
import { Card, CardHeader, DetailList, PageHeader, Skeleton, useToast } from "@/components/ui";
import { StatusBadge } from "@/components/common/StatusBadge";
import { FormulaireMotDePasse } from "@/components/compte/FormulaireMotDePasse";
import { dateHeure } from "@/lib/format";
import { ROLES } from "@/lib/labels";

interface Compte {
  id: number;
  name: string;
  email: string;
  role: string;
  createdAt: string;
  derniereConnexion: string | null;
  motDePasseModifieLe: string | null;
}

export default function ComptePage() {
  const toast = useToast();
  const { data: compte, mutate } = useSWR<Compte>("/api/compte");

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Mon compte" description="Vos informations de connexion et votre mot de passe." />

      <Card>
        <CardHeader title="Informations" />
        <div className="p-5">
          {!compte ? (
            <Skeleton className="h-24 w-full" />
          ) : (
            <DetailList
              items={[
                { label: "Nom", value: compte.name },
                { label: "Adresse e-mail (identifiant)", value: compte.email },
                { label: "Rôle", value: <StatusBadge map={ROLES} value={compte.role} /> },
                { label: "Compte créé le", value: dateHeure(compte.createdAt) },
                { label: "Dernière connexion", value: dateHeure(compte.derniereConnexion) },
                { label: "Mot de passe modifié le", value: compte.motDePasseModifieLe ? dateHeure(compte.motDePasseModifieLe) : "Jamais" },
              ]}
            />
          )}
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Changer de mot de passe"
          description="Utilisez un mot de passe personnel que vous n'employez nulle part ailleurs."
        />
        <div className="p-5">
          <FormulaireMotDePasse
            libelleBouton="Changer le mot de passe"
            onSucces={() => {
              toast.success("Mot de passe modifié");
              mutate();
            }}
          />
        </div>
      </Card>
    </div>
  );
}
