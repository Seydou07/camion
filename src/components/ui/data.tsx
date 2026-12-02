"use client";

import React from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  FileText,
  Inbox,
  Search,
  Upload,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Skeleton } from "./primitives";

/* ==========================================================================
   En-tête de page
   ========================================================================== */
interface PageHeaderProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  /** Élément au-dessus du titre (lien retour, fil d'Ariane). */
  eyebrow?: React.ReactNode;
  className?: string;
}

export function PageHeader({ title, description, actions, eyebrow, className }: PageHeaderProps) {
  return (
    <div className={cn("flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        {eyebrow && <div className="mb-1.5">{eyebrow}</div>}
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* ==========================================================================
   Indicateur chiffré
   ========================================================================== */
type StatTone = "neutral" | "brand" | "success" | "warning" | "danger";

const statToneText: Record<StatTone, string> = {
  neutral: "text-slate-900 dark:text-white",
  brand: "text-brand-800 dark:text-brand-300",
  success: "text-emerald-700 dark:text-emerald-400",
  warning: "text-amber-700 dark:text-amber-400",
  danger: "text-red-700 dark:text-red-400",
};

interface StatCardProps {
  title: string;
  value: React.ReactNode;
  /** Valeur complète affichée au survol (quand `value` est abrégée). */
  fullValue?: string;
  icon?: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Variation en % par rapport à la période précédente. */
  /** Variation signée en % ; isPositive = la variation est une bonne nouvelle (couleur). */
  change?: { value: number; isPositive: boolean; label?: string };
  tone?: StatTone;
  href?: string;
  onClick?: () => void;
  className?: string;
  loading?: boolean;
}

export function StatCard({
  title,
  value,
  fullValue,
  icon,
  subtitle,
  change,
  tone = "neutral",
  onClick,
  className,
  loading,
}: StatCardProps) {
  return (
    <div
      onClick={onClick}
      title={fullValue}
      className={cn(
        "flex flex-col rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900",
        onClick && "cursor-pointer transition-colors hover:border-slate-300 dark:hover:border-slate-700",
        className
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-[13px] font-medium text-slate-500 dark:text-slate-400">{title}</p>
        {icon && <span className="text-slate-400 dark:text-slate-500 [&_svg]:size-4">{icon}</span>}
      </div>
      {loading ? (
        <Skeleton className="mt-2 h-7 w-24" />
      ) : (
        <p className={cn("tabular mt-1.5 text-2xl font-semibold tracking-tight", statToneText[tone])}>{value}</p>
      )}
      {(subtitle || change) && (
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          {change && (
            <span
              className={cn(
                "tabular inline-flex items-center gap-0.5 font-medium",
                change.isPositive ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"
              )}
            >
              {/* Flèche = sens de la variation ; couleur = bonne ou mauvaise nouvelle (isPositive). */}
              {change.value >= 0 ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
              {change.value >= 0 ? "+" : "−"}
              {Math.abs(change.value).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %
            </span>
          )}
          {subtitle && <span className="truncate">{subtitle}</span>}
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   Barre d'outils de liste : recherche + filtres + actions
   ========================================================================== */
interface SearchInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange"> {
  value: string;
  onChange: (value: string) => void;
}

export function SearchInput({ value, onChange, className, placeholder = "Rechercher", ...props }: SearchInputProps) {
  return (
    <div className={cn("relative w-full sm:w-72", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-9 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 [&::-webkit-search-cancel-button]:hidden"
        {...props}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Effacer la recherche"
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

export function Toolbar({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800 sm:flex-row sm:flex-wrap sm:items-center",
        className
      )}
    >
      {children}
    </div>
  );
}

/* ==========================================================================
   Contrôle segmenté (filtres rapides) et onglets
   ========================================================================== */
interface SegmentOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

interface SegmentedControlProps<T extends string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

export function SegmentedControl<T extends string>({ options, value, onChange, className }: SegmentedControlProps<T>) {
  return (
    <div
      role="tablist"
      className={cn(
        "inline-flex max-w-full overflow-x-auto rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800",
        className
      )}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-3 text-[13px] font-medium transition-colors",
              active
                ? "bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            )}
          >
            {option.label}
            {option.count !== undefined && (
              <span className={cn("tabular text-xs", active ? "text-slate-500" : "text-slate-400")}>{option.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

interface TabsProps<T extends string> {
  tabs: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

export function Tabs<T extends string>({ tabs, value, onChange, className }: TabsProps<T>) {
  return (
    <div className={cn("-mb-px flex gap-6 overflow-x-auto border-b border-slate-200 dark:border-slate-800", className)} role="tablist">
      {tabs.map((tab) => {
        const active = tab.value === value;
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.value)}
            className={cn(
              "inline-flex shrink-0 cursor-pointer items-center gap-2 border-b-2 pb-2.5 pt-1 text-sm font-medium transition-colors",
              active
                ? "border-brand-700 text-slate-900 dark:border-brand-400 dark:text-white"
                : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            )}
          >
            {tab.label}
            {tab.count !== undefined && (
              <span className="tabular rounded-full bg-slate-100 px-1.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ==========================================================================
   Fiche de détail : paires libellé / valeur
   ========================================================================== */
export interface DetailItem {
  label: string;
  value: React.ReactNode;
  /** Occupe toute la largeur de la grille. */
  full?: boolean;
}

interface DetailListProps {
  items: DetailItem[];
  columns?: 1 | 2 | 3;
  className?: string;
}

export function DetailList({ items, columns = 2, className }: DetailListProps) {
  const cols = { 1: "sm:grid-cols-1", 2: "sm:grid-cols-2", 3: "sm:grid-cols-3" }[columns];
  return (
    <dl className={cn("grid grid-cols-1 gap-x-6 gap-y-4", cols, className)}>
      {items.map((item) => (
        <div key={item.label} className={cn("min-w-0", item.full && "sm:col-span-full")}>
          <dt className="text-xs text-slate-500 dark:text-slate-400">{item.label}</dt>
          <dd className="mt-0.5 break-words text-sm font-medium text-slate-900 dark:text-slate-100">
            {item.value === null || item.value === undefined || item.value === "" ? (
              <span className="font-normal text-slate-400">—</span>
            ) : (
              item.value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Bloc titré à l'intérieur d'un formulaire ou d'une fiche. */
export function Section({
  title,
  description,
  action,
  children,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("space-y-3", className)}>
      <div className="flex items-end justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
          {description && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Ligne de total / synthèse chiffrée. */
export function SummaryRow({
  label,
  value,
  emphasis,
  tone,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  emphasis?: boolean;
  tone?: "danger" | "success";
}) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-4 py-1.5 text-sm",
        emphasis && "mt-1 border-t border-slate-200 pt-2.5 font-semibold dark:border-slate-700"
      )}
    >
      <span className={emphasis ? "text-slate-900 dark:text-white" : "text-slate-600 dark:text-slate-400"}>{label}</span>
      <span
        className={cn(
          "tabular text-right",
          tone === "danger" ? "text-red-700 dark:text-red-400" : tone === "success" ? "text-emerald-700 dark:text-emerald-400" : "text-slate-900 dark:text-white"
        )}
      >
        {value}
      </span>
    </div>
  );
}

/** Barre de progression (budget consommé, jauge). */
export function Progress({ value, max = 100, tone, className }: { value: number; max?: number; tone?: "auto" | "brand"; className?: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const color =
    tone === "brand" ? "bg-brand-600" : pct >= 100 ? "bg-red-600" : pct >= 80 ? "bg-amber-500" : "bg-brand-600";
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800", className)}>
      <div className={cn("h-full rounded-full transition-[width]", color)} style={{ width: `${pct}%` }} />
    </div>
  );
}

/* ==========================================================================
   Tableau de données
   ========================================================================== */
export interface Column<T> {
  key: string;
  header: React.ReactNode;
  render?: (item: T) => React.ReactNode;
  className?: string;
  /** Classe appliquée uniquement à l'en-tête. */
  headerClassName?: string;
  align?: "left" | "right" | "center";
  /** Masque la colonne sous ce point de rupture. */
  hideBelow?: "sm" | "md" | "lg" | "xl";
}

interface TableProps<T> {
  columns: Column<T>[];
  data: T[];
  onRowClick?: (item: T) => void;
  rowClassName?: (item: T) => string;
  rowKey?: (item: T, index: number) => React.Key;
  emptyMessage?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  loading?: boolean;
  /** Supprime la bordure extérieure (tableau placé dans une TableCard). */
  bare?: boolean;
}

const hideClasses = { sm: "hidden sm:table-cell", md: "hidden md:table-cell", lg: "hidden lg:table-cell", xl: "hidden xl:table-cell" };
const alignClasses = { left: "text-left", right: "text-right", center: "text-center" };

export function TableCard({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("relative overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900", className)}>
      {children}
    </div>
  );
}

export function DataTable<T>({
  columns,
  data,
  onRowClick,
  rowClassName,
  rowKey,
  emptyMessage = "Aucun élément",
  emptyDescription,
  emptyAction,
  loading = false,
  bare = true,
}: TableProps<T>) {
  const wrapper = cn("relative overflow-x-auto", !bare && "rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900");

  if (loading) {
    return (
      <div className={cn(wrapper, "space-y-2 p-4")}>
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
    );
  }

  if (!Array.isArray(data) || data.length === 0) {
    return (
      <div className={wrapper}>
        <EmptyRows message={emptyMessage} description={emptyDescription} action={emptyAction} />
      </div>
    );
  }

  return (
    <div className={wrapper}>
      <table className="min-w-full border-separate border-spacing-0 text-left">
        <thead>
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={cn(
                  "whitespace-nowrap border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400",
                  alignClasses[col.align ?? "left"],
                  col.hideBelow && hideClasses[col.hideBelow],
                  col.className,
                  col.headerClassName
                )}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((item, index) => (
            <tr
              key={rowKey ? rowKey(item, index) : ((item as { id?: React.Key })?.id ?? index)}
              onClick={onRowClick ? () => onRowClick(item) : undefined}
              className={cn(
                "group transition-colors",
                onRowClick && "cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50",
                rowClassName?.(item)
              )}
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={cn(
                    "border-b border-slate-100 px-4 py-3 align-middle text-sm text-slate-700 group-last:border-b-0 dark:border-slate-800 dark:text-slate-300",
                    alignClasses[col.align ?? "left"],
                    col.hideBelow && hideClasses[col.hideBelow],
                    col.className
                  )}
                >
                  {col.render ? col.render(item) : String((item as Record<string, unknown>)[col.key] ?? "")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EmptyRows({ message, description, action }: { message: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <Inbox className="mb-3 size-8 text-slate-300 dark:text-slate-600" strokeWidth={1.5} />
      <p className="text-sm font-medium text-slate-700 dark:text-slate-300">{message}</p>
      {description && <p className="mt-1 max-w-sm text-[13px] text-slate-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/* ==========================================================================
   Pagination
   ========================================================================== */
interface PaginationProps {
  currentPage: number;
  totalPages: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  className?: string;
}

export function Pagination({
  currentPage,
  totalPages,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
  className,
}: PaginationProps) {
  if (totalItems === 0) return null;
  const pages = Math.max(1, totalPages);
  const first = (currentPage - 1) * pageSize + 1;
  const last = Math.min(currentPage * pageSize, totalItems);
  const btn =
    "flex size-8 cursor-pointer items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:pointer-events-none disabled:opacity-30 dark:hover:bg-slate-800 dark:hover:text-white";

  return (
    <div
      className={cn(
        "flex flex-col gap-3 border-t border-slate-200 px-4 py-3 text-[13px] text-slate-500 dark:border-slate-800 dark:text-slate-400 sm:flex-row sm:items-center sm:justify-between",
        className
      )}
    >
      <div className="flex items-center gap-3">
        <span className="tabular">
          {first}–{last} sur {totalItems}
        </span>
        {onPageSizeChange && (
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            aria-label="Lignes par page"
            className="h-8 rounded-md border border-slate-300 bg-white px-2 text-[13px] text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-600/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            {[10, 20, 50, 100].map((size) => (
              <option key={size} value={size}>
                {size} par page
              </option>
            ))}
          </select>
        )}
      </div>
      {pages > 1 && (
        <div className="flex items-center gap-1">
          <button type="button" className={btn} onClick={() => onPageChange(1)} disabled={currentPage <= 1} aria-label="Première page">
            <ChevronsLeft className="size-4" />
          </button>
          <button type="button" className={btn} onClick={() => onPageChange(currentPage - 1)} disabled={currentPage <= 1} aria-label="Page précédente">
            <ChevronLeft className="size-4" />
          </button>
          <span className="tabular px-2 text-slate-700 dark:text-slate-300">
            {currentPage} / {pages}
          </span>
          <button type="button" className={btn} onClick={() => onPageChange(currentPage + 1)} disabled={currentPage >= pages} aria-label="Page suivante">
            <ChevronRight className="size-4" />
          </button>
          <button type="button" className={btn} onClick={() => onPageChange(pages)} disabled={currentPage >= pages} aria-label="Dernière page">
            <ChevronsRight className="size-4" />
          </button>
        </div>
      )}
    </div>
  );
}

/** Pagination côté client : renvoie la tranche visible et les contrôles. */
export function usePagination<T>(items: T[], initialSize = 20, resetKeys: unknown[] = []) {
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(initialSize);
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));

  // Retour en page 1 quand un filtre change (mise à jour pendant le rendu,
  // motif recommandé par React plutôt qu'un effet).
  const signature = JSON.stringify([pageSize, ...resetKeys]);
  const [derniereSignature, setDerniereSignature] = React.useState(signature);
  if (signature !== derniereSignature) {
    setDerniereSignature(signature);
    setPage(1);
  }

  const current = Math.min(page, totalPages);
  const pageItems = React.useMemo(() => items.slice((current - 1) * pageSize, current * pageSize), [items, current, pageSize]);

  return {
    pageItems,
    paginationProps: {
      currentPage: current,
      totalPages,
      pageSize,
      totalItems: items.length,
      onPageChange: setPage,
      onPageSizeChange: setPageSize,
    },
  };
}

/* ==========================================================================
   Dépôt de fichiers (reçus, documents)
   ========================================================================== */
export interface PendingFile {
  file: File;
  preview: string;
  name: string;
}

interface FileDropProps {
  files: PendingFile[];
  onAdd: (files: PendingFile[]) => void;
  onRemove: (index: number) => void;
  label?: string;
  hint?: string;
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
}

export function toPendingFiles(list: FileList | File[]): PendingFile[] {
  return Array.from(list).map((file) => ({ file, name: file.name, preview: URL.createObjectURL(file) }));
}

export function FileDrop({
  files,
  onAdd,
  onRemove,
  label = "Ajouter des fichiers",
  hint = "Photo ou PDF, 8 Mo maximum",
  accept = "image/*,application/pdf",
  multiple = true,
  disabled,
}: FileDropProps) {
  const [dragging, setDragging] = React.useState(false);
  const inputId = React.useId();

  return (
    <div className="space-y-2">
      <label
        htmlFor={inputId}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!disabled && e.dataTransfer.files.length) onAdd(toPendingFiles(e.dataTransfer.files));
        }}
        className={cn(
          "flex cursor-pointer items-center gap-3 rounded-lg border border-dashed px-4 py-3 transition-colors",
          dragging
            ? "border-brand-600 bg-brand-50 dark:bg-brand-950"
            : "border-slate-300 hover:border-slate-400 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/50",
          disabled && "pointer-events-none opacity-50"
        )}
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-500 dark:bg-slate-800">
          <Upload className="size-4" />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-medium text-slate-800 dark:text-slate-200">{label}</span>
          <span className="block text-xs text-slate-500">{hint}</span>
        </span>
        <input
          id={inputId}
          type="file"
          className="sr-only"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          onChange={(e) => {
            if (e.target.files?.length) onAdd(toPendingFiles(e.target.files));
            e.target.value = "";
          }}
        />
      </label>
      {files.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {files.map((f, index) => (
            <li key={`${f.name}-${index}`} className="flex items-center gap-3 px-3 py-2">
              {f.file.type.startsWith("image/") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={f.preview} alt="" className="size-8 shrink-0 rounded object-cover" />
              ) : (
                <span className="flex size-8 shrink-0 items-center justify-center rounded bg-slate-100 text-slate-500 dark:bg-slate-800">
                  <FileText className="size-4" />
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] text-slate-800 dark:text-slate-200">{f.name}</span>
                <span className="block text-xs text-slate-500">{(f.file.size / 1024 / 1024).toFixed(2)} Mo</span>
              </span>
              <button
                type="button"
                onClick={() => onRemove(index)}
                aria-label={`Retirer ${f.name}`}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800"
              >
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
