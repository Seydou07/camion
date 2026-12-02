"use client";

import React from "react";
import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type ToastType = "success" | "error" | "info";

interface ToastItem {
  id: number;
  message: string;
  description?: string;
  type: ToastType;
}

const icons = {
  success: <CircleCheck className="size-5 text-emerald-600 dark:text-emerald-400" />,
  error: <CircleAlert className="size-5 text-red-600 dark:text-red-400" />,
  info: <Info className="size-5 text-sky-600 dark:text-sky-400" />,
};

function ToastView({ item, onClose }: { item: Omit<ToastItem, "id">; onClose: () => void }) {
  return (
    <div
      role={item.type === "error" ? "alert" : "status"}
      className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-[var(--shadow-overlay)] animate-toast-in dark:border-slate-700 dark:bg-slate-900"
    >
      <span className="mt-px shrink-0">{icons[item.type]}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{item.message}</p>
        {item.description && <p className="mt-0.5 text-[13px] text-slate-600 dark:text-slate-400">{item.description}</p>}
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Fermer"
        className="-mr-1 shrink-0 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}

/* ==========================================================================
   Fournisseur global : const toast = useToast(); toast.success("Enregistré")
   ========================================================================== */
interface ToastApi {
  show: (message: string, type?: ToastType, description?: string) => void;
  success: (message: string, description?: string) => void;
  error: (message: string, description?: string) => void;
  info: (message: string, description?: string) => void;
}

const ToastContext = React.createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([]);
  const nextId = React.useRef(1);

  const dismiss = React.useCallback((id: number) => {
    setItems((list) => list.filter((t) => t.id !== id));
  }, []);

  const show = React.useCallback(
    (message: string, type: ToastType = "success", description?: string) => {
      const id = nextId.current++;
      setItems((list) => [...list.slice(-3), { id, message, type, description }]);
      window.setTimeout(() => dismiss(id), type === "error" ? 7000 : 4500);
    },
    [dismiss]
  );

  const api = React.useMemo<ToastApi>(
    () => ({
      show,
      success: (m, d) => show(m, "success", d),
      error: (m, d) => show(m, "error", d),
      info: (m, d) => show(m, "info", d),
    }),
    [show]
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex flex-col items-center gap-2 p-4 sm:items-end sm:p-6">
        {items.map((item) => (
          <ToastView key={item.id} item={item} onClose={() => dismiss(item.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = React.useContext(ToastContext);
  if (!ctx) throw new Error("useToast doit être utilisé dans <ToastProvider>");
  return ctx;
}

/* ==========================================================================
   Ancienne API contrôlée, conservée pour compatibilité.
   ========================================================================== */
interface ToastProps {
  message: string;
  type?: ToastType;
  isVisible: boolean;
  onClose: () => void;
}

export function Toast({ message, type = "success", isVisible, onClose }: ToastProps) {
  React.useEffect(() => {
    if (!isVisible) return;
    const timer = setTimeout(onClose, type === "error" ? 7000 : 4500);
    return () => clearTimeout(timer);
  }, [isVisible, onClose, type]);

  if (!isVisible) return null;
  return (
    <div className={cn("pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex justify-center p-4 sm:justify-end sm:p-6")}>
      <ToastView item={{ message, type }} onClose={onClose} />
    </div>
  );
}
