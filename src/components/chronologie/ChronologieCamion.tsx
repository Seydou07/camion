"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  ArrowLeftRight,
  ClipboardCheck,
  FileText,
  Fuel,
  Gauge,
  Package,
  Route,
  TriangleAlert,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { Button, Card, CardHeader, EmptyState, Skeleton } from "@/components/ui";
import type { EvenementChronologie, ReponseChronologie, TypeEvenement } from "@/components/signalements/types";
import { fetcher } from "@/lib/fetcher";
import { dateLongue, fcfa } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Familles affichées dans les filtres (réparations et entretiens regroupés). */
const FAMILLES: { valeur: string; libelle: string; types: TypeEvenement[] }[] = [
  { valeur: "voyage", libelle: "Voyages", types: ["voyage"] },
  { valeur: "carburant", libelle: "Carburant", types: ["carburant"] },
  { valeur: "atelier", libelle: "Atelier", types: ["reparation", "entretien"] },
  { valeur: "controle", libelle: "Contrôles et défauts", types: ["inspection", "signalement"] },
  { valeur: "compteur", libelle: "Compteur", types: ["compteur"] },
  { valeur: "stock", libelle: "Pièces", types: ["stock"] },
  { valeur: "affectation", libelle: "Équipage", types: ["affectation"] },
  { valeur: "document", libelle: "Documents", types: ["document"] },
];

const ICONES: Record<TypeEvenement, LucideIcon> = {
  voyage: Route,
  carburant: Fuel,
  reparation: Wrench,
  entretien: Wrench,
  inspection: ClipboardCheck,
  signalement: TriangleAlert,
  compteur: Gauge,
  stock: Package,
  affectation: ArrowLeftRight,
  document: FileText,
};

const TONS: Record<EvenementChronologie["tone"], string> = {
  neutral: "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400",
  success: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400",
  warning: "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400",
  danger: "bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-400",
  info: "bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-400",
};

const PAS = 100;

function cleJour(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function libelleJour(iso: string) {
  const d = new Date(iso);
  const auj = new Date();
  const hier = new Date(auj.getFullYear(), auj.getMonth(), auj.getDate() - 1);
  if (cleJour(iso) === cleJour(auj.toISOString())) return "Aujourd'hui";
  if (cleJour(iso) === cleJour(hier.toISOString())) return "Hier";
  return dateLongue(d);
}

/**
 * Chronologie complète d'un camion : voyages, pleins, réparations, contrôles,
 * signalements, compteur, pièces, équipage et documents, groupés par jour.
 */
export function ChronologieCamion({ camionId }: { camionId: number }) {
  const [familles, setFamilles] = useState<string[]>([]);
  const [limite, setLimite] = useState(PAS);

  const types = useMemo(
    () => FAMILLES.filter((f) => familles.includes(f.valeur)).flatMap((f) => f.types),
    [familles]
  );
  const url = `/api/chronologie?camionId=${camionId}&limit=${limite}${types.length > 0 ? `&types=${types.join(",")}` : ""}`;
  const { data, error, isLoading } = useSWR<ReponseChronologie>(url, fetcher, { keepPreviousData: true });
  const evenements = useMemo(() => data?.evenements ?? [], [data]);

  const jours = useMemo(() => {
    const groupes: { cle: string; libelle: string; items: EvenementChronologie[] }[] = [];
    for (const e of evenements) {
      const cle = cleJour(e.date);
      const dernier = groupes[groupes.length - 1];
      if (dernier && dernier.cle === cle) dernier.items.push(e);
      else groupes.push({ cle, libelle: libelleJour(e.date), items: [e] });
    }
    return groupes;
  }, [evenements]);

  const basculer = (valeur: string) => {
    setLimite(PAS);
    setFamilles((f) => (f.includes(valeur) ? f.filter((x) => x !== valeur) : [...f, valeur]));
  };

  return (
    <Card>
      <CardHeader title="Chronologie" description="Tout ce qui est arrivé à ce camion, du plus récent au plus ancien." />
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 px-5 py-3 dark:border-slate-800">
        <FiltreBouton actif={familles.length === 0} onClick={() => setFamilles([])}>
          Tout
        </FiltreBouton>
        {FAMILLES.map((f) => (
          <FiltreBouton key={f.valeur} actif={familles.includes(f.valeur)} onClick={() => basculer(f.valeur)}>
            {f.libelle}
          </FiltreBouton>
        ))}
      </div>

      {isLoading && !data ? (
        <div className="space-y-3 p-5">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : error ? (
        <p className="p-5 text-sm text-red-700 dark:text-red-400">La chronologie n&apos;a pas pu être chargée : {error.message}</p>
      ) : evenements.length === 0 ? (
        <EmptyState title="Aucun événement" description={familles.length > 0 ? "Aucun événement pour ces filtres." : "Rien n'a encore été enregistré pour ce camion."} />
      ) : (
        <div className="space-y-5 px-5 py-4">
          {jours.map((j) => (
            <section key={j.cle}>
              <h4 className="mb-2 text-xs font-medium text-slate-500 dark:text-slate-400">{j.libelle}</h4>
              <ol className="space-y-1">
                {j.items.map((e) => (
                  <LigneEvenement key={e.id} evenement={e} />
                ))}
              </ol>
            </section>
          ))}
          {data?.tronque && (
            <div className="flex justify-center pt-1">
              <Button type="button" size="sm" variant="secondary" loading={isLoading} onClick={() => setLimite((l) => l + PAS)}>
                Afficher plus d&apos;événements
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function FiltreBouton({ actif, onClick, children }: { actif: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={actif}
      onClick={onClick}
      className={cn(
        "h-7 cursor-pointer rounded-md border px-2.5 text-xs font-medium transition-colors",
        actif
          ? "border-brand-700 bg-brand-700 text-white dark:border-brand-500 dark:bg-brand-600"
          : "border-slate-300 bg-white text-slate-600 hover:border-slate-400 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
      )}
    >
      {children}
    </button>
  );
}

function LigneEvenement({ evenement: e }: { evenement: EvenementChronologie }) {
  const Icone = ICONES[e.type] ?? FileText;
  const heure = new Date(e.date).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const contenu = (
    <div className="flex items-start gap-3 rounded-lg px-2 py-2">
      <span className={cn("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md", TONS[e.tone])}>
        <Icone className="size-3.5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-slate-900 dark:text-slate-100">{e.titre}</p>
        {e.detail && <p className="line-clamp-2 text-[13px] text-slate-500 dark:text-slate-400">{e.detail}</p>}
      </div>
      <div className="shrink-0 text-right">
        <p className="tabular text-xs text-slate-500 dark:text-slate-400">{heure}</p>
        {e.montant !== null && e.montant > 0 && (
          <p className="tabular text-[13px] font-medium text-slate-900 dark:text-slate-100">{fcfa(e.montant)}</p>
        )}
      </div>
    </div>
  );
  return (
    <li>
      {e.lien ? (
        <Link href={e.lien} className="block rounded-lg transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40">
          {contenu}
        </Link>
      ) : (
        contenu
      )}
    </li>
  );
}
