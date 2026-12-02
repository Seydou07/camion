"use client";

import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";
import { brand } from "@/config/brand";
import { Button } from "./primitives";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "pwa-dismiss-time";
const DISMISS_DURATION = 7 * 24 * 60 * 60 * 1000;

function dismissedRecently(): boolean {
  try {
    const value = localStorage.getItem(DISMISS_KEY);
    return !!value && Date.now() - Number(value) < DISMISS_DURATION;
  } catch {
    return false;
  }
}

/** Propose d'installer l'application sur l'écran d'accueil (Android / Chrome). */
export function PWAInstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone;
    if (standalone || dismissedRecently()) return;

    let timer: number | undefined;
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      timer = window.setTimeout(() => setVisible(true), 3000);
    };
    const onInstalled = () => {
      setVisible(false);
      setDeferred(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const dismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // ignoré
    }
  };

  const install = async () => {
    if (!deferred) return;
    setInstalling(true);
    try {
      await deferred.prompt();
      const { outcome } = await deferred.userChoice;
      if (outcome === "accepted") setVisible(false);
    } finally {
      setInstalling(false);
      setDeferred(null);
    }
  };

  if (!visible || !deferred) return null;

  return (
    <div className="fixed inset-x-4 bottom-4 z-[90] mx-auto max-w-md animate-toast-in sm:left-auto sm:right-6 sm:mx-0">
      <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-[var(--shadow-overlay)] dark:border-slate-700 dark:bg-slate-900">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-slate-900 dark:text-white">Installer {brand.name}</p>
          <p className="text-[13px] text-slate-500 dark:text-slate-400">Accès direct depuis l&apos;écran d&apos;accueil, même hors connexion.</p>
        </div>
        <Button size="sm" onClick={install} loading={installing} icon={<Download />}>
          Installer
        </Button>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Ne pas installer"
          className="rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
