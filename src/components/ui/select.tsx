"use client";

import React from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Field } from "./primitives";

export interface SelectOption {
  value: string;
  label: string;
  /** Texte secondaire affiché sous le libellé (ex : kilométrage, statut). */
  description?: string;
  disabled?: boolean;
}

/** Au-delà de ce nombre d'options, un champ de recherche apparaît. */
const SEARCH_THRESHOLD = 7;

function normalize(text: string) {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function useDismiss(ref: React.RefObject<HTMLElement | null>, open: boolean, onDismiss: () => void) {
  React.useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onDismiss();
    };
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [ref, open, onDismiss]);
}

const triggerBase =
  "flex h-9 w-full items-center justify-between gap-2 rounded-lg border bg-white px-3 text-left text-sm transition-colors " +
  "focus:outline-none focus-visible:border-brand-600 focus-visible:ring-2 focus-visible:ring-brand-600/15 " +
  "dark:bg-slate-900";

/* ==========================================================================
   Select (avec recherche)
   ========================================================================== */
interface SelectProps {
  label?: string;
  error?: string;
  hint?: React.ReactNode;
  options: SelectOption[];
  placeholder?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  /** Force l'affichage ou non du champ de recherche. */
  searchable?: boolean;
}

export const Select = React.forwardRef<HTMLDivElement, SelectProps>(function Select(
  { label, error, hint, options, placeholder, value, defaultValue, onChange, disabled, required, className, searchable },
  ref
) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [internalValue, setInternalValue] = React.useState(value ?? defaultValue ?? "");
  const [activeIndex, setActiveIndex] = React.useState(0);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const listRef = React.useRef<HTMLDivElement>(null);
  const triggerId = React.useId();

  const currentValue = value !== undefined ? value : internalValue;
  const selected = options.find((o) => o.value === currentValue);
  const showSearch = searchable ?? options.length > SEARCH_THRESHOLD;

  const filtered = React.useMemo(() => {
    if (!query) return options;
    const q = normalize(query);
    return options.filter((o) => normalize(`${o.label} ${o.description ?? ""}`).includes(q));
  }, [options, query]);

  const close = React.useCallback(() => {
    setIsOpen(false);
    setQuery("");
  }, []);
  useDismiss(containerRef, isOpen, close);

  const ouvrir = () => {
    const index = options.findIndex((o) => o.value === currentValue);
    setActiveIndex(index >= 0 ? index : 0);
    setIsOpen(true);
  };

  React.useEffect(() => {
    if (!isOpen || !listRef.current) return;
    const el = listRef.current.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, isOpen]);

  const choose = (option: SelectOption) => {
    if (option.disabled) return;
    if (value === undefined) setInternalValue(option.value);
    onChange?.(option.value);
    close();
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (disabled) return;
    if (!isOpen && ["ArrowDown", "Enter", " "].includes(event.key)) {
      event.preventDefault();
      ouvrir();
      return;
    }
    if (!isOpen) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, filtered.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const option = filtered[activeIndex];
      if (option) choose(option);
    }
  };

  return (
    <Field label={label} hint={hint} error={error} required={required} htmlFor={triggerId} className={className}>
      <div ref={ref} className="w-full">
        <div className="relative" ref={containerRef} onKeyDown={onKeyDown}>
          <button
            id={triggerId}
            type="button"
            disabled={disabled}
            aria-haspopup="listbox"
            aria-expanded={isOpen}
            onClick={() => (isOpen ? close() : ouvrir())}
            className={cn(
              triggerBase,
              disabled
                ? "cursor-not-allowed border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-800"
                : "cursor-pointer border-slate-300 text-slate-900 hover:border-slate-400 dark:border-slate-700 dark:text-slate-100 dark:hover:border-slate-600",
              isOpen && "border-brand-600 ring-2 ring-brand-600/15",
              error && "border-red-400"
            )}
          >
            <span className={cn("truncate", !selected && "text-slate-400 dark:text-slate-500")}>
              {selected?.label ?? placeholder ?? "Sélectionner"}
            </span>
            <ChevronDown className={cn("size-4 shrink-0 text-slate-400 transition-transform", isOpen && "rotate-180")} />
          </button>

          {/* Champ caché pour que la validation native « required » fonctionne */}
          {required && (
            <input
              tabIndex={-1}
              aria-hidden
              required
              value={currentValue}
              onChange={() => {}}
              className="pointer-events-none absolute inset-x-0 bottom-0 h-px opacity-0"
            />
          )}

          {isOpen && !disabled && (
            <div className="absolute z-[70] mt-1 w-full min-w-[12rem] overflow-hidden rounded-lg border border-slate-200 bg-white shadow-[var(--shadow-overlay)] animate-fade-in dark:border-slate-700 dark:bg-slate-900">
              {showSearch && (
                <div className="flex items-center gap-2 border-b border-slate-200 px-3 dark:border-slate-800">
                  <Search className="size-4 text-slate-400" />
                  <input
                    autoFocus
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setActiveIndex(0);
                    }}
                    placeholder="Rechercher"
                    className="h-9 w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
                  />
                </div>
              )}
              <div ref={listRef} role="listbox" className="max-h-64 overflow-y-auto py-1">
                {filtered.length === 0 ? (
                  <p className="px-3 py-6 text-center text-[13px] text-slate-500">Aucun résultat</p>
                ) : (
                  filtered.map((option, index) => {
                    const isSelected = option.value === currentValue;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        data-index={index}
                        disabled={option.disabled}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => choose(option)}
                        className={cn(
                          "flex w-full items-center gap-2 px-3 py-2 text-left text-sm",
                          index === activeIndex && "bg-slate-100 dark:bg-slate-800",
                          option.disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
                          isSelected ? "font-medium text-brand-800 dark:text-brand-300" : "text-slate-700 dark:text-slate-300"
                        )}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{option.label}</span>
                          {option.description && (
                            <span className="block truncate text-xs font-normal text-slate-500 dark:text-slate-400">
                              {option.description}
                            </span>
                          )}
                        </span>
                        {isSelected && <Check className="size-4 shrink-0" />}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </Field>
  );
});

/* ==========================================================================
   MultiSelect (liste à cocher)
   ========================================================================== */
interface MultiSelectProps {
  label?: string;
  error?: string;
  hint?: React.ReactNode;
  options: SelectOption[];
  selected: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  className?: string;
}

export const MultiSelect = React.forwardRef<HTMLDivElement, MultiSelectProps>(function MultiSelect(
  { label, error, hint, options, selected, onChange, placeholder, emptyMessage, disabled, className },
  ref
) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const containerRef = React.useRef<HTMLDivElement>(null);
  const triggerId = React.useId();

  const close = React.useCallback(() => {
    setIsOpen(false);
    setQuery("");
  }, []);
  useDismiss(containerRef, isOpen, close);

  const filtered = React.useMemo(() => {
    if (!query) return options;
    const q = normalize(query);
    return options.filter((o) => normalize(o.label).includes(q));
  }, [options, query]);

  const toggle = (optionValue: string) => {
    onChange(selected.includes(optionValue) ? selected.filter((v) => v !== optionValue) : [...selected, optionValue]);
  };

  const selectedLabels = options.filter((o) => selected.includes(o.value)).map((o) => o.label);
  const summary =
    selectedLabels.length === 0
      ? placeholder ?? "Sélectionner"
      : selectedLabels.length <= 2
        ? selectedLabels.join(", ")
        : `${selectedLabels.length} sélectionnés`;

  return (
    <Field label={label} hint={hint} error={error} htmlFor={triggerId} className={className}>
      <div ref={ref} className="w-full">
        <div
          className="relative"
          ref={containerRef}
          onKeyDown={(e) => {
            if (e.key === "Escape" && isOpen) {
              e.stopPropagation();
              close();
            }
          }}
        >
          <button
            id={triggerId}
            type="button"
            disabled={disabled}
            aria-haspopup="listbox"
            aria-expanded={isOpen}
            onClick={() => setIsOpen((o) => !o)}
            className={cn(
              triggerBase,
              disabled
                ? "cursor-not-allowed border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-800"
                : "cursor-pointer border-slate-300 text-slate-900 hover:border-slate-400 dark:border-slate-700 dark:text-slate-100",
              isOpen && "border-brand-600 ring-2 ring-brand-600/15",
              error && "border-red-400"
            )}
          >
            <span className={cn("truncate", selectedLabels.length === 0 && "text-slate-400 dark:text-slate-500")}>
              {summary}
            </span>
            <ChevronDown className={cn("size-4 shrink-0 text-slate-400 transition-transform", isOpen && "rotate-180")} />
          </button>

          {isOpen && !disabled && (
            <div className="absolute z-[70] mt-1 w-full overflow-hidden rounded-lg border border-slate-200 bg-white shadow-[var(--shadow-overlay)] animate-fade-in dark:border-slate-700 dark:bg-slate-900">
              {options.length > SEARCH_THRESHOLD && (
                <div className="flex items-center gap-2 border-b border-slate-200 px-3 dark:border-slate-800">
                  <Search className="size-4 text-slate-400" />
                  <input
                    autoFocus
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Rechercher"
                    className="h-9 w-full bg-transparent text-sm focus:outline-none dark:text-slate-100"
                  />
                </div>
              )}
              <div role="listbox" aria-multiselectable className="max-h-64 overflow-y-auto py-1">
                {filtered.length === 0 ? (
                  <p className="px-3 py-6 text-center text-[13px] text-slate-500">{emptyMessage ?? "Aucun résultat"}</p>
                ) : (
                  filtered.map((option) => {
                    const checked = selected.includes(option.value);
                    return (
                      <label
                        key={option.value}
                        className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={option.disabled}
                          onChange={() => toggle(option.value)}
                          className="size-4 shrink-0 cursor-pointer accent-brand-700"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{option.label}</span>
                          {option.description && (
                            <span className="block truncate text-xs text-slate-500">{option.description}</span>
                          )}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </Field>
  );
});

/* ==========================================================================
   NativeSelect : <select> natif, utile pour les filtres compacts et le mobile
   ========================================================================== */
interface NativeSelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "onChange"> {
  label?: string;
  options: SelectOption[];
  onChange?: (value: string) => void;
}

export function NativeSelect({ label, options, onChange, className, ...props }: NativeSelectProps) {
  const id = React.useId();
  return (
    <Field label={label} htmlFor={id} className={label ? undefined : "w-auto"}>
      <div className="relative">
        <select
          id={id}
          onChange={(e) => onChange?.(e.target.value)}
          className={cn(
            "h-9 w-full appearance-none rounded-lg border border-slate-300 bg-white pl-3 pr-8 text-sm text-slate-900 hover:border-slate-400 focus:outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100",
            className
          )}
          {...props}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value} disabled={o.disabled}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
      </div>
    </Field>
  );
}
