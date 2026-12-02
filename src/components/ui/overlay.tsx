"use client";

import React from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./primitives";
import { isTopLayer, lockPageScroll, popEscapeLayer, pushEscapeLayer, unlockPageScroll } from "./scroll-lock";

/** Gère verrouillage du défilement, touche Échap et focus initial. */
function useOverlay(isOpen: boolean, onClose: () => void, panelRef: React.RefObject<HTMLElement | null>, dismissible = true) {
  const onCloseRef = React.useRef(onClose);
  React.useEffect(() => {
    onCloseRef.current = onClose;
  });

  React.useEffect(() => {
    if (!isOpen) return;
    lockPageScroll();
    const layer = pushEscapeLayer();
    const previouslyFocused = document.activeElement as HTMLElement | null;

    const focusTimer = window.setTimeout(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const target =
        panel.querySelector<HTMLElement>("[data-autofocus]") ??
        panel.querySelector<HTMLElement>("input:not([type=hidden]):not([tabindex='-1']), textarea");
      (target ?? panel).focus({ preventScroll: true });
    }, 30);

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && dismissible && isTopLayer(layer)) {
        event.preventDefault();
        onCloseRef.current();
      }
    };
    document.addEventListener("keydown", onKey);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKey);
      popEscapeLayer(layer);
      unlockPageScroll();
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, [isOpen, dismissible, panelRef]);
}

const subscribeNoop = () => () => {};

/** Rendu dans <body> ; rien côté serveur (document indisponible). */
function Portal({ children }: { children: React.ReactNode }) {
  const isClient = React.useSyncExternalStore(subscribeNoop, () => true, () => false);
  return isClient ? createPortal(children, document.body) : null;
}

/* ==========================================================================
   Modal
   Plein écran sur mobile, centrée sur ordinateur. En-tête et pied fixes,
   seul le contenu défile.
   ========================================================================== */
export type ModalSize = "sm" | "md" | "lg" | "xl" | "2xl";

const modalSizes: Record<ModalSize, string> = {
  sm: "sm:max-w-md",
  md: "sm:max-w-lg",
  lg: "sm:max-w-2xl",
  xl: "sm:max-w-4xl",
  "2xl": "sm:max-w-6xl",
};

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  /** Boutons d'action, toujours visibles en bas de la fenêtre. */
  footer?: React.ReactNode;
  size?: ModalSize;
  /** Empêche la fermeture par clic extérieur ou Échap (ex : envoi en cours). */
  preventClose?: boolean;
  /** Ancienne option : le contenu gère lui-même son défilement. */
  noScroll?: boolean;
  bodyClassName?: string;
}

export function Modal({
  isOpen,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
  preventClose = false,
  noScroll = false,
  bodyClassName,
}: ModalProps) {
  const panelRef = React.useRef<HTMLDivElement>(null);
  const titleId = React.useId();
  useOverlay(isOpen, onClose, panelRef, !preventClose);

  if (!isOpen) return null;

  return (
    <Portal>
      <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
        <div
          className="absolute inset-0 bg-slate-950/50 animate-fade-in"
          onClick={preventClose ? undefined : onClose}
          aria-hidden
        />
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          className={cn(
            "relative flex max-h-[100dvh] w-full flex-col overflow-hidden bg-white shadow-[var(--shadow-overlay)] outline-none animate-dialog-in dark:bg-slate-900",
            "rounded-t-2xl sm:max-h-[min(90dvh,900px)] sm:rounded-xl",
            "dark:ring-1 dark:ring-slate-800",
            modalSizes[size]
          )}
        >
          <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800 sm:px-6">
            <div className="min-w-0">
              <h2 id={titleId} className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {title}
              </h2>
              {description && <p className="mt-0.5 text-[13px] text-slate-500 dark:text-slate-400">{description}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={preventClose}
              aria-label="Fermer"
              className="-mr-1.5 -mt-0.5 rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="size-5" />
            </button>
          </div>

          <div
            className={cn(
              "flex-1 px-5 py-5 sm:px-6",
              noScroll ? "overflow-hidden" : "overflow-y-auto overscroll-contain",
              bodyClassName
            )}
          >
            {children}
          </div>

          {footer && (
            <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-slate-800 dark:bg-slate-900/60 sm:flex-row sm:items-center sm:justify-end sm:px-6">
              {footer}
            </div>
          )}
        </div>
      </div>
    </Portal>
  );
}

/** Pied de formulaire à placer à la fin d'un <form> rendu dans une Modal sans `footer`. */
export function ModalActions({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "sticky bottom-0 -mx-5 -mb-5 mt-6 flex flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-900 sm:-mx-6 sm:flex-row sm:items-center sm:justify-end sm:px-6",
        className
      )}
    >
      {children}
    </div>
  );
}

/* ==========================================================================
   Drawer : panneau latéral pour consulter une fiche sans quitter la liste.
   ========================================================================== */
interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Contenu à droite du titre (statut, boutons). */
  headerAction?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: "md" | "lg" | "xl";
}

const drawerSizes = {
  md: "sm:max-w-lg",
  lg: "sm:max-w-2xl",
  xl: "sm:max-w-4xl",
};

export function Drawer({ isOpen, onClose, title, description, headerAction, children, footer, size = "lg" }: DrawerProps) {
  const panelRef = React.useRef<HTMLDivElement>(null);
  const titleId = React.useId();
  useOverlay(isOpen, onClose, panelRef);

  if (!isOpen) return null;

  return (
    <Portal>
      <div className="fixed inset-0 z-50 flex justify-end">
        <div className="absolute inset-0 bg-slate-950/40 animate-fade-in" onClick={onClose} aria-hidden />
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          className={cn(
            "relative flex h-full w-full flex-col bg-white shadow-[var(--shadow-overlay)] outline-none animate-drawer-in dark:bg-slate-900 dark:ring-1 dark:ring-slate-800",
            drawerSizes[size]
          )}
        >
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800 sm:px-6">
            <div className="min-w-0 flex-1">
              <h2 id={titleId} className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">
                {title}
              </h2>
              {description && <div className="mt-0.5 text-[13px] text-slate-500 dark:text-slate-400">{description}</div>}
            </div>
            {headerAction && <div className="flex shrink-0 items-center gap-2">{headerAction}</div>}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="-mr-1.5 rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="size-5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">{children}</div>
          {footer && (
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-slate-800 dark:bg-slate-900/60 sm:px-6">
              {footer}
            </div>
          )}
        </div>
      </div>
    </Portal>
  );
}

/* ==========================================================================
   ConfirmModal
   ========================================================================== */
interface ConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title?: string;
  message: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  loading?: boolean;
  variant?: "danger" | "warning" | "primary";
}

export function ConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  title = "Confirmer l'action",
  message,
  confirmLabel = "Confirmer",
  cancelLabel = "Annuler",
  loading = false,
  variant = "danger",
}: ConfirmModalProps) {
  const panelRef = React.useRef<HTMLDivElement>(null);
  const titleId = React.useId();
  useOverlay(isOpen, onClose, panelRef, !loading);

  if (!isOpen) return null;

  const iconTone =
    variant === "danger"
      ? "bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400"
      : variant === "warning"
        ? "bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400"
        : "bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300";

  return (
    <Portal>
      <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
        <div className="absolute inset-0 bg-slate-950/50 animate-fade-in" onClick={loading ? undefined : onClose} aria-hidden />
        <div
          ref={panelRef}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          className="relative w-full max-w-md overflow-hidden rounded-xl bg-white shadow-[var(--shadow-overlay)] outline-none animate-dialog-in dark:bg-slate-900 dark:ring-1 dark:ring-slate-800"
        >
          <div className="flex gap-4 p-5 sm:p-6">
            <div className={cn("flex size-10 shrink-0 items-center justify-center rounded-full", iconTone)}>
              <AlertTriangle className="size-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 id={titleId} className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {title}
              </h2>
              <div className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">{message}</div>
            </div>
          </div>
          <div className="flex flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-900/60 sm:flex-row sm:justify-end sm:px-6">
            <Button variant="secondary" onClick={onClose} disabled={loading} type="button">
              {cancelLabel}
            </Button>
            <Button
              type="button"
              variant={variant === "danger" ? "danger" : "primary"}
              onClick={onConfirm}
              loading={loading}
              data-autofocus
            >
              {confirmLabel}
            </Button>
          </div>
        </div>
      </div>
    </Portal>
  );
}
