"use client";

import { useEffect, useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { CircleAlert, Eye, EyeOff } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { Logo } from "@/components/common/Logo";
import { brand } from "@/config/brand";

/** N'accepte qu'une redirection interne (évite les redirections ouvertes). */
function safeCallback(): string {
  const value = new URLSearchParams(window.location.search).get("callbackUrl");
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/";
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [aInstaller, setAInstaller] = useState(false);

  // Base sans aucun compte : on propose la création du compte administrateur.
  useEffect(() => {
    fetch("/api/installation")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setAInstaller(d?.installe === false))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const result = await signIn("credentials", { email: email.trim(), password, redirect: false });
      if (result?.error) {
        const blocage = /COMPTE_BLOQUE:(\d+)/.exec(result.error);
        setError(
          blocage
            ? `Compte temporairement bloqué après plusieurs essais incorrects. Réessayez dans ${blocage[1]} min ou demandez à l'administrateur de réinitialiser votre mot de passe.`
            : result.error.includes("Trop de tentatives")
              ? "Trop de tentatives. Réessayez dans quelques minutes."
              : "Adresse e-mail ou mot de passe incorrect."
        );
        return;
      }
      router.push(safeCallback());
      router.refresh();
    } catch {
      setError("Connexion impossible. Vérifiez votre réseau puis réessayez.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid min-h-dvh w-full bg-[#f6f7f9] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      {/* Panneau d'identité (ordinateur) */}
      <aside className="relative hidden flex-col justify-between bg-sidebar p-10 lg:flex">
        <Logo variant="dark" />
        <div className="max-w-md">
          <p className="text-2xl font-semibold leading-snug text-white">{brand.product}</p>
          <p className="mt-3 text-[15px] leading-relaxed text-slate-400">
            Voyages, carburant, entretien, documents et rapports d&apos;exploitation de la flotte, au même endroit.
          </p>
        </div>
        <p className="text-xs text-slate-500">
          © {new Date().getFullYear()} {brand.name}
        </p>
      </aside>

      {/* Formulaire */}
      <main className="flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <Logo variant="light" />
          </div>

          {aInstaller && (
            <div className="mb-8 rounded-lg border border-brand-200 bg-brand-50 p-4">
              <p className="text-sm font-medium text-brand-900">Première utilisation</p>
              <p className="mt-1 text-[13px] text-brand-800">Aucun compte n&apos;existe encore. Créez le compte administrateur pour commencer.</p>
              <Button className="mt-3" size="sm" onClick={() => router.push("/installation")}>
                Créer le compte administrateur
              </Button>
            </div>
          )}

          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Connexion</h1>
          <p className="mt-1.5 text-sm text-slate-500">Accédez à votre espace de gestion.</p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5" noValidate={false}>
            <Input
              label="Adresse e-mail"
              type="email"
              autoComplete="email"
              inputMode="email"
              autoCapitalize="none"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoFocus
              className="h-10"
            />

            <div className="space-y-1.5">
              <label htmlFor="password" className="block text-[13px] font-medium text-slate-700">
                Mot de passe
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-3 pr-10 text-sm text-slate-900 hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                  className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
                <CircleAlert className="mt-0.5 size-4 shrink-0" />
                {error}
              </div>
            )}

            <Button type="submit" size="lg" loading={loading} className="w-full">
              {loading ? "Connexion…" : "Se connecter"}
            </Button>
          </form>

          <p className="mt-8 text-center text-xs text-slate-500">
            Mot de passe oublié ? Contactez l&apos;administrateur de votre compte.
          </p>
        </div>
      </main>
    </div>
  );
}
