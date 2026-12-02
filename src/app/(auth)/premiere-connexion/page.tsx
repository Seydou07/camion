"use client";

import { useRouter } from "next/navigation";
import { SessionProvider, signOut, useSession } from "next-auth/react";
import { ShieldCheck } from "lucide-react";
import { Logo } from "@/components/common/Logo";
import { FormulaireMotDePasse } from "@/components/compte/FormulaireMotDePasse";

/**
 * Première connexion (ou mot de passe provisoire / trop faible) : la personne
 * choisit son mot de passe, et peut corriger son nom et son e-mail, avant
 * d'accéder à l'application.
 */
function PremiereConnexion() {
  const router = useRouter();
  const { data: session, status } = useSession();

  if (status === "loading") {
    return <p className="text-sm text-slate-500">Chargement…</p>;
  }

  return (
    <>
      <div className="mb-6 flex size-10 items-center justify-center rounded-full bg-brand-50 text-brand-700">
        <ShieldCheck className="size-5" />
      </div>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Choisissez votre mot de passe</h1>
      <p className="mt-1.5 text-sm text-slate-500">
        Votre mot de passe actuel est provisoire ou trop faible. Remplacez-le par un mot de passe personnel. Vous pouvez aussi
        corriger votre nom et votre adresse e-mail de connexion.
      </p>
      <div className="mt-8">
        <FormulaireMotDePasse
          key={session?.user?.email ?? "compte"}
          avecIdentite
          nomInitial={session?.user?.name ?? ""}
          emailInitial={session?.user?.email ?? ""}
          libelleBouton="Enregistrer et continuer"
          onSucces={() => {
            router.replace("/");
            router.refresh();
          }}
        />
      </div>
      <button
        type="button"
        onClick={() => signOut({ callbackUrl: "/login" })}
        className="mt-6 text-[13px] text-slate-500 hover:text-slate-800 hover:underline"
      >
        Se déconnecter
      </button>
    </>
  );
}

export default function PremiereConnexionPage() {
  return (
    <SessionProvider>
      <main className="flex min-h-dvh items-center justify-center bg-[#f6f7f9] px-5 py-10">
        <div className="w-full max-w-md">
          <Logo variant="light" className="mb-8" />
          <PremiereConnexion />
        </div>
      </main>
    </SessionProvider>
  );
}
