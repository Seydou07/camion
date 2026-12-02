"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { CircleAlert } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { Logo } from "@/components/common/Logo";
import { NouveauMotDePasse } from "@/components/compte/NouveauMotDePasse";
import { api } from "@/lib/api-client";
import { verifierPolitique } from "@/lib/mot-de-passe";
import { brand } from "@/config/brand";

/**
 * Première installation : la base ne contient aucun compte. La personne qui
 * installe crée le compte administrateur avec ses propres identifiants.
 */
export default function InstallationPage() {
  const router = useRouter();
  const [etat, setEtat] = useState<"verification" | "a_installer" | "deja_installe">("verification");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    api
      .get<{ installe: boolean }>("/api/installation")
      .then((r) => setEtat(r.installe ? "deja_installe" : "a_installer"))
      .catch(() => setEtat("a_installer"));
  }, []);

  const valider = async (e: React.FormEvent) => {
    e.preventDefault();
    setErreur("");
    const politique = verifierPolitique(motDePasse, email);
    if (name.trim().length < 2) return setErreur("Indiquez votre nom.");
    if (!politique.valide) return setErreur(`Mot de passe refusé : ${politique.erreurs.join(" ")}`);
    if (motDePasse !== confirmation) return setErreur("Les deux mots de passe ne correspondent pas.");
    setEnvoi(true);
    try {
      await api.post("/api/installation", { name: name.trim(), email: email.trim(), password: motDePasse });
      const res = await signIn("credentials", { email: email.trim(), password: motDePasse, redirect: false });
      if (res?.error) router.replace("/login");
      else {
        router.replace("/");
        router.refresh();
      }
    } catch (err) {
      setErreur((err as Error).message);
      setEnvoi(false);
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#f6f7f9] px-5 py-10">
      <div className="w-full max-w-md">
        <Logo variant="light" className="mb-8" />
        {etat === "verification" ? (
          <p className="text-sm text-slate-500">Vérification…</p>
        ) : etat === "deja_installe" ? (
          <div className="space-y-4">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Application déjà installée</h1>
            <p className="text-sm text-slate-600">
              Un compte administrateur existe. Connectez-vous ; les autres comptes se créent depuis Administration › Utilisateurs.
            </p>
            <Button onClick={() => router.replace("/login")}>Aller à la connexion</Button>
          </div>
        ) : (
          <>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Installation de {brand.name}</h1>
            <p className="mt-1.5 text-sm text-slate-500">
              Créez le compte administrateur. Vous choisissez vous-même l&apos;identifiant et le mot de passe : aucun mot de passe par défaut n&apos;existe.
            </p>
            <form onSubmit={valider} className="mt-8 space-y-5">
              <Input label="Nom complet" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required autoFocus />
              <Input
                label="Adresse e-mail (identifiant)"
                type="email"
                inputMode="email"
                autoCapitalize="none"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              <NouveauMotDePasse valeur={motDePasse} confirmation={confirmation} onValeur={setMotDePasse} onConfirmation={setConfirmation} />
              {erreur && (
                <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
                  <CircleAlert className="mt-0.5 size-4 shrink-0" />
                  {erreur}
                </div>
              )}
              <Button type="submit" size="lg" loading={envoi} className="w-full">
                Créer le compte administrateur
              </Button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
