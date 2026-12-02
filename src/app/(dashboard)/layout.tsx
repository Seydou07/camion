"use client";

import { SessionProvider } from "next-auth/react";
import { SWRConfig } from "swr";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { DarkModeProvider } from "@/contexts/DarkModeContext";
import { PWAInstallPrompt } from "@/components/ui/PWAInstallPrompt";
import { ToastProvider } from "@/components/ui";
import { fetcher } from "@/lib/fetcher";

/**
 * Chargement des données : les écrans déjà visités s'affichent immédiatement
 * depuis le cache puis se mettent à jour ; pas de rechargement au simple retour
 * sur l'onglet (économie de bande passante) ; requêtes identiques regroupées.
 */
const swrOptions = {
  fetcher,
  revalidateOnFocus: false,
  dedupingInterval: 10_000,
  keepPreviousData: true,
  errorRetryCount: 2,
};

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider refetchOnWindowFocus={false}>
      <SWRConfig value={swrOptions}>
        <DarkModeProvider>
          <ToastProvider>
            <DashboardShell>{children}</DashboardShell>
            <PWAInstallPrompt />
          </ToastProvider>
        </DarkModeProvider>
      </SWRConfig>
    </SessionProvider>
  );
}
