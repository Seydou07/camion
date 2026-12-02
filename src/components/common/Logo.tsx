"use client";

import { useState } from "react";
import { brand } from "@/config/brand";
import { cn } from "@/lib/utils";

interface LogoProps {
  /** `dark` : posé sur la barre latérale sombre. */
  variant?: "light" | "dark";
  className?: string;
  showProduct?: boolean;
}

/**
 * Logo de l'application. Si le fichier image est introuvable, on affiche le
 * nom de la marque en texte plutôt qu'une image cassée.
 */
export function Logo({ variant = "light", className, showProduct = false }: LogoProps) {
  const [failed, setFailed] = useState(false);
  const src = variant === "dark" ? brand.logoOnDark : brand.logo;

  return (
    <div className={cn("flex flex-col", className)}>
      {failed ? (
        <span
          className={cn(
            "text-lg font-bold tracking-tight",
            variant === "dark" ? "text-white" : "text-slate-900 dark:text-white"
          )}
        >
          {brand.name}
        </span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={brand.name}
          onError={() => setFailed(true)}
          width={125}
          height={32}
          className="h-8 w-auto object-contain object-left"
        />
      )}
      {showProduct && (
        <span className={cn("mt-1 text-xs", variant === "dark" ? "text-slate-400" : "text-slate-500")}>{brand.product}</span>
      )}
    </div>
  );
}
