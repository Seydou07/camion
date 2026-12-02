"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import useSWR from "swr";
import { Bell, ChevronsUpDown, KeyRound, LogOut, Menu, Moon, Sun, X } from "lucide-react";
import { useDarkMode } from "@/contexts/DarkModeContext";
import { Logo } from "@/components/common/Logo";
import { fetcher } from "@/lib/fetcher";
import { initiales, ROLES, statusOf } from "@/lib/labels";
import { brand } from "@/config/brand";
import { cn } from "@/lib/utils";
import { isActive, navigationFor, titleFor } from "./navigation";

interface Alerte {
  type: string;
  severity: "critique" | "haute" | "moyenne";
  camionId?: number;
  immatriculation?: string;
  message: string;
}

interface AlertesResponse {
  alerts: Alerte[];
  total: number;
  totalCritique: number;
}

function Sidebar({ role, onNavigate }: { role?: string; onNavigate?: () => void }) {
  const pathname = usePathname();
  const groups = navigationFor(role);

  return (
    <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Navigation principale">
      {groups.map((group) => (
        <div key={group.label} className="mb-5 last:mb-0">
          <p className="mb-1.5 px-3 text-[11px] font-medium uppercase tracking-wider text-slate-500">{group.label}</p>
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active = isActive(pathname, item.href);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
                      active
                        ? "bg-white/10 font-medium text-white"
                        : "text-slate-400 hover:bg-sidebar-hover hover:text-slate-100"
                    )}
                  >
                    <Icon className={cn("size-[18px] shrink-0", active ? "text-brand-400" : "text-slate-500")} strokeWidth={1.75} />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function UserMenu({ name, email, role }: { name: string; email?: string | null; role?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  return (
    <div ref={ref} className="relative border-t border-sidebar-border p-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-sidebar-hover"
        aria-expanded={open}
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-700 text-xs font-semibold text-white">
          {initiales({ name })}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-slate-100">{name}</span>
          <span className="block truncate text-xs text-slate-500">{statusOf(ROLES, role).label}</span>
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-slate-500" />
      </button>
      {open && (
        <div className="absolute inset-x-3 bottom-full mb-2 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-[var(--shadow-overlay)] animate-fade-in dark:border-slate-700 dark:bg-slate-900">
          <div className="border-b border-slate-100 px-3 py-2 dark:border-slate-800">
            <p className="truncate text-sm font-medium text-slate-900 dark:text-white">{name}</p>
            {email && <p className="truncate text-xs text-slate-500">{email}</p>}
          </div>
          <Link
            href="/compte"
            onClick={() => setOpen(false)}
            className="flex w-full items-center gap-2 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <KeyRound className="size-4" />
            Mon compte
          </Link>
          <button
            type="button"
            onClick={() => signOut({ callbackUrl: "/login" })}
            className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <LogOut className="size-4" />
            Se déconnecter
          </button>
        </div>
      )}
    </div>
  );
}

const severityDot = {
  critique: "bg-red-500",
  haute: "bg-amber-500",
  moyenne: "bg-slate-400",
};

function AlertsMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { data } = useSWR<AlertesResponse>("/api/alertes", fetcher, { refreshInterval: 5 * 60_000 });
  const alerts = data?.alerts ?? [];
  const urgent = data?.totalCritique ?? 0;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={`Alertes${alerts.length ? ` (${alerts.length})` : ""}`}
        className="relative flex size-9 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
      >
        <Bell className="size-[18px]" />
        {alerts.length > 0 && (
          <span
            className={cn(
              "tabular absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold text-white",
              urgent > 0 ? "bg-red-600" : "bg-amber-500"
            )}
          >
            {alerts.length > 99 ? "99+" : alerts.length}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-lg border border-slate-200 bg-white shadow-[var(--shadow-overlay)] animate-fade-in dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">Alertes</p>
            <span className="text-xs text-slate-500">{alerts.length} en attente</span>
          </div>
          <div className="max-h-96 overflow-y-auto">
            {alerts.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-slate-500">Aucune alerte. La flotte est à jour.</p>
            ) : (
              alerts.slice(0, 30).map((alert, i) => (
                <Link
                  key={`${alert.type}-${alert.camionId}-${i}`}
                  href={alert.camionId ? `/camions/${alert.camionId}` : "/maintenance"}
                  onClick={() => setOpen(false)}
                  className="flex gap-3 border-b border-slate-100 px-4 py-2.5 last:border-0 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
                >
                  <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", severityDot[alert.severity] ?? severityDot.moyenne)} />
                  <span className="min-w-0">
                    {alert.immatriculation && (
                      <span className="block text-xs font-medium text-slate-500">{alert.immatriculation}</span>
                    )}
                    <span className="block text-sm text-slate-800 dark:text-slate-200">{alert.message}</span>
                  </span>
                </Link>
              ))
            )}
          </div>
          <Link
            href="/maintenance"
            onClick={() => setOpen(false)}
            className="block border-t border-slate-100 px-4 py-2.5 text-center text-[13px] font-medium text-brand-700 hover:bg-slate-50 dark:border-slate-800 dark:text-brand-400 dark:hover:bg-slate-800/60"
          >
            Ouvrir le plan de maintenance
          </Link>
        </div>
      )}
    </div>
  );
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session, status } = useSession();
  const { darkMode, toggleDarkMode } = useDarkMode();
  const [mobileOpen, setMobileOpen] = useState(false);

  const role = (session?.user as { role?: string } | undefined)?.role;
  const pageTitle = titleFor(pathname);

  useEffect(() => {
    if (status === "unauthenticated") router.push("/login");
  }, [status, router]);

  useEffect(() => {
    document.title = pageTitle ? `${pageTitle} · ${brand.name}` : `${brand.name} · ${brand.product}`;
  }, [pageTitle]);

  // La structure s'affiche sans attendre la vérification de session : les pages
  // chargent leurs données en parallèle (cookie de session déjà présent).
  if (status === "unauthenticated") return null;

  const userName = session?.user?.name || session?.user?.email || (status === "loading" ? "…" : "Utilisateur");

  const sidebarContent = (
    <>
      <div className="flex h-16 shrink-0 items-center px-6">
        <Link href="/" aria-label="Accueil">
          <Logo variant="dark" />
        </Link>
      </div>
      <Sidebar role={role} onNavigate={() => setMobileOpen(false)} />
      <UserMenu name={userName} email={session?.user?.email} role={role} />
    </>
  );

  return (
    <div className="min-h-dvh bg-[#f6f7f9] dark:bg-[#0b0f14]">
      {/* Barre latérale fixe (ordinateur) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-sidebar-border bg-sidebar lg:flex">
        {sidebarContent}
      </aside>

      {/* Barre latérale coulissante (mobile / tablette) */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-950/60 animate-fade-in" onClick={() => setMobileOpen(false)} />
          <aside className="relative flex h-full w-72 max-w-[85vw] flex-col bg-sidebar animate-drawer-in">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Fermer le menu"
              className="absolute right-3 top-4 rounded-md p-1.5 text-slate-400 hover:bg-sidebar-hover hover:text-white"
            >
              <X className="size-5" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur dark:border-slate-800 dark:bg-[#0b0f14]/90 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Ouvrir le menu"
            className="-ml-1 flex size-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
          >
            <Menu className="size-5" />
          </button>
          <p className="truncate text-sm font-medium text-slate-500 dark:text-slate-400">{pageTitle}</p>
          <div className="ml-auto flex items-center gap-1">
            <AlertsMenu />
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label={darkMode ? "Passer en mode clair" : "Passer en mode sombre"}
              className="flex size-9 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              {darkMode ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
