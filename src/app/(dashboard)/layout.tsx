"use client";

import { SessionProvider } from "next-auth/react";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { DarkModeProvider } from "@/contexts/DarkModeContext";
import { PWAInstallPrompt } from "@/components/ui/PWAInstallPrompt";
import { ToastProvider } from "@/components/ui";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <DarkModeProvider>
        <ToastProvider>
          <DashboardShell>{children}</DashboardShell>
          <PWAInstallPrompt />
        </ToastProvider>
      </DarkModeProvider>
    </SessionProvider>
  );
}
