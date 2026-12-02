"use client";

import { createContext, useCallback, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";

interface DarkModeContextType {
  darkMode: boolean;
  setDarkMode: (value: boolean) => void;
  toggleDarkMode: () => void;
}

const STORAGE_KEY = "darkMode";

const DarkModeContext = createContext<DarkModeContextType>({
  darkMode: false,
  setDarkMode: () => {},
  toggleDarkMode: () => {},
});

/**
 * Source de vérité : la classe « dark » sur <html>, posée avant le premier
 * rendu par le script du layout racine (pas de flash au chargement).
 */
function subscribe(callback: () => void) {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}
const lireTheme = () => document.documentElement.classList.contains("dark");
const themeServeur = () => false;

export function DarkModeProvider({ children }: { children: ReactNode }) {
  const darkMode = useSyncExternalStore(subscribe, lireTheme, themeServeur);

  const setDarkMode = useCallback((value: boolean) => {
    document.documentElement.classList.toggle("dark", value);
    document.documentElement.style.colorScheme = value ? "dark" : "light";
    try {
      localStorage.setItem(STORAGE_KEY, String(value));
    } catch {
      // stockage indisponible (navigation privée) : le choix vaut pour la session
    }
  }, []);

  const toggleDarkMode = useCallback(() => setDarkMode(!lireTheme()), [setDarkMode]);

  const value = useMemo(() => ({ darkMode, setDarkMode, toggleDarkMode }), [darkMode, setDarkMode, toggleDarkMode]);
  return <DarkModeContext.Provider value={value}>{children}</DarkModeContext.Provider>;
}

export function useDarkMode() {
  return useContext(DarkModeContext);
}
