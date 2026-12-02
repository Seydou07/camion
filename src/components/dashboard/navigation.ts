import {
  BarChart3,
  Boxes,
  FileText,
  Fuel,
  History,
  LayoutDashboard,
  TriangleAlert,
  Route,
  Settings,
  Truck,
  UserCog,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { Role } from "@/lib/rbac";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Rôles autorisés ; absent = tout le monde. */
  roles?: Role[];
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

const EDITEURS: Role[] = ["admin", "gestionnaire"];

/** Navigation regroupée par métier, dans l'ordre d'usage quotidien. */
export const NAVIGATION: NavGroup[] = [
  {
    label: "Pilotage",
    items: [
      { label: "Tableau de bord", href: "/", icon: LayoutDashboard },
      { label: "Rapports", href: "/rapports", icon: BarChart3 },
    ],
  },
  {
    label: "Exploitation",
    items: [
      { label: "Voyages", href: "/voyages", icon: Route },
      { label: "Carburant", href: "/carburant", icon: Fuel },
    ],
  },
  {
    label: "Flotte",
    items: [
      { label: "Camions", href: "/camions", icon: Truck },
      { label: "Signalements", href: "/signalements", icon: TriangleAlert },
      { label: "Maintenance", href: "/maintenance", icon: Wrench },
      { label: "Stock pièces", href: "/stock", icon: Boxes },
    ],
  },
  {
    label: "Ressources",
    items: [
      { label: "Chauffeurs", href: "/chauffeurs", icon: Users },
      { label: "Documents", href: "/documents", icon: FileText, roles: EDITEURS },
    ],
  },
  {
    label: "Administration",
    items: [
      { label: "Utilisateurs", href: "/utilisateurs", icon: UserCog, roles: ["admin"] },
      { label: "Journal d'activité", href: "/historique", icon: History, roles: EDITEURS },
      { label: "Paramètres", href: "/parametres", icon: Settings, roles: EDITEURS },
    ],
  },
];

export function navigationFor(role: string | undefined): NavGroup[] {
  return NAVIGATION.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.roles || (role && item.roles.includes(role as Role))),
  })).filter((group) => group.items.length > 0);
}

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/** Titre de l'onglet du navigateur pour une route. */
export function titleFor(pathname: string): string {
  if (pathname.startsWith("/camions/")) return "Fiche camion";
  if (pathname.startsWith("/voyages/")) return "Fiche voyage";
  if (pathname.startsWith("/chauffeurs/")) return "Fiche chauffeur";
  if (pathname === "/compte") return "Mon compte";
  for (const group of NAVIGATION) {
    const item = group.items.find((i) => isActive(pathname, i.href));
    if (item) return item.label;
  }
  return "";
}
