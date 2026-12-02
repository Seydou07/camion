"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  CreditCard,
  FileText,
  Fuel,
  History,
  Lock,
  RotateCcw,
  Route,
  Settings,
  Truck,
  UserCog,
  UserRound,
  Wrench,
} from "lucide-react";
import {
  Button,
  Card,
  EmptyState,
  PageHeader,
  Pagination,
  SearchInput,
  SegmentedControl,
  Select,
  Skeleton,
  TableCard,
  Toolbar,
} from "@/components/ui";
import type { SelectOption } from "@/components/ui";
import { useCanEdit } from "@/hooks/useRole";
import { fetcher } from "@/lib/fetcher";
import { dateHeure } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ACTIONS, ENTITES, cleJour, heure, libelleJour, lienEntite, phraseAction } from "./journal-format";
import type { JournalEntree, JournalPage, Utilisateur } from "./types";

type FiltreAction = "toutes" | "create" | "update" | "delete";
type Periode = "tout" | "jour" | "7j" | "30j";

const ICONES: Record<string, React.ReactNode> = {
  camion: <Truck />,
  chauffeur: <UserRound />,
  voyage: <Route />,
  carburant: <Fuel />,
  "carte-carburant": <CreditCard />,
  reparation: <Wrench />,
  maintenance: <Wrench />,
  document: <FileText />,
  user: <UserCog />,
  parametre: <Settings />,
};

const TONS_ACTION: Record<string, string> = {
  create: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400",
  update: "bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-400",
  delete: "bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-400",
};

const ENTITE_OPTIONS: SelectOption[] = [
  { value: "", label: "Toutes les rubriques" },
  ...Object.entries(ENTITES).map(([value, e]) => ({ value, label: e.label })),
];

function debutPeriode(periode: Periode): number | null {
  if (periode === "tout") return null;
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  if (periode === "7j") d.setDate(d.getDate() - 6);
  if (periode === "30j") d.setDate(d.getDate() - 29);
  return d.getTime();
}

export function HistoryView() {
  const canEdit = useCanEdit();
  if (!canEdit) {
    return (
      <div className="space-y-6">
        <PageHeader title="Journal d'activité" />
        <Card>
          <EmptyState
            icon={<Lock />}
            title="Accès réservé"
            description="Le journal d'activité est consultable par les administrateurs et les gestionnaires."
          />
        </Card>
      </div>
    );
  }
  return <Journal />;
}

function Journal() {
  const [page, setPage] = useState(1);
  const [entite, setEntite] = useState("");
  const [recherche, setRecherche] = useState("");
  const [rechercheServeur, setRechercheServeur] = useState("");
  const [action, setAction] = useState<FiltreAction>("toutes");
  const [auteur, setAuteur] = useState("");
  const [periode, setPeriode] = useState<Periode>("tout");

  // Recherche envoyée au serveur après une courte pause de frappe.
  useEffect(() => {
    const t = window.setTimeout(() => {
      setRechercheServeur(recherche.trim());
      setPage(1);
    }, 400);
    return () => window.clearTimeout(t);
  }, [recherche]);

  const params = new URLSearchParams({ page: String(page) });
  if (entite) params.set("entity", entite);
  if (rechercheServeur) params.set("search", rechercheServeur);

  const { data, error, isLoading, mutate } = useSWR<JournalPage>(`/api/history?${params.toString()}`, fetcher, {
    keepPreviousData: true,
  });
  const { data: utilisateursData } = useSWR<Utilisateur[]>("/api/users", fetcher);

  const auteurOptions = useMemo<SelectOption[]>(
    () => [
      { value: "", label: "Tous les utilisateurs" },
      ...(Array.isArray(utilisateursData) ? utilisateursData : [])
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((u) => ({ value: String(u.id), label: u.name, description: u.email })),
    ],
    [utilisateursData]
  );

  // Filtres non gérés par l'API : appliqués aux entrées de la page chargée.
  const filtresLocaux = action !== "toutes" || auteur !== "" || periode !== "tout";
  const entrees = useMemo(() => {
    const debut = debutPeriode(periode);
    return (data?.logs ?? []).filter((l) => {
      if (action !== "toutes" && l.action !== action) return false;
      if (auteur && String(l.userId) !== auteur) return false;
      if (debut !== null && new Date(l.createdAt).getTime() < debut) return false;
      return true;
    });
  }, [data, action, auteur, periode]);

  const groupes = useMemo(() => {
    const map = new Map<string, JournalEntree[]>();
    for (const e of entrees) {
      const cle = cleJour(e.createdAt);
      const liste = map.get(cle);
      if (liste) liste.push(e);
      else map.set(cle, [e]);
    }
    return Array.from(map.values());
  }, [entrees]);

  const total = data?.total ?? 0;
  const pageSize = data?.pageSize ?? 50;
  const filtresActifs = entite !== "" || rechercheServeur !== "" || filtresLocaux;

  function reinitialiser() {
    setEntite("");
    setRecherche("");
    setRechercheServeur("");
    setAction("toutes");
    setAuteur("");
    setPeriode("tout");
    setPage(1);
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Journal d'activité" description="Qui a fait quoi, et quand, dans l'application." />

      <TableCard>
        <Toolbar>
          <SearchInput value={recherche} onChange={setRecherche} placeholder="Rechercher dans le journal" />
          <Select
            className="sm:w-52"
            options={ENTITE_OPTIONS}
            value={entite}
            onChange={(v) => {
              setEntite(v);
              setPage(1);
            }}
          />
          <Select className="sm:w-52" options={auteurOptions} value={auteur} onChange={setAuteur} />
        </Toolbar>
        <Toolbar>
          <SegmentedControl<FiltreAction>
            options={[
              { value: "toutes", label: "Toutes" },
              { value: "create", label: ACTIONS.create.label },
              { value: "update", label: ACTIONS.update.label },
              { value: "delete", label: ACTIONS.delete.label },
            ]}
            value={action}
            onChange={setAction}
          />
          <SegmentedControl<Periode>
            options={[
              { value: "tout", label: "Tout" },
              { value: "jour", label: "Aujourd'hui" },
              { value: "7j", label: "7 jours" },
              { value: "30j", label: "30 jours" },
            ]}
            value={periode}
            onChange={setPeriode}
          />
          {filtresActifs && (
            <Button type="button" variant="ghost" size="sm" icon={<RotateCcw />} onClick={reinitialiser} className="self-start sm:ml-auto">
              Réinitialiser
            </Button>
          )}
        </Toolbar>

        {filtresLocaux && data && (
          <p className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
            Les filtres action, utilisateur et période s&apos;appliquent aux {data.logs.length} entrées de la page {data.page}.
            Parcourez les pages suivantes pour remonter plus loin.
          </p>
        )}

        {isLoading && !data ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : error ? (
          <EmptyState
            icon={<History />}
            title="Impossible de charger le journal"
            description={error instanceof Error ? error.message : undefined}
            action={
              <Button type="button" variant="secondary" onClick={() => void mutate()}>
                Réessayer
              </Button>
            }
          />
        ) : groupes.length === 0 ? (
          <EmptyState
            icon={<History />}
            title={filtresActifs ? "Aucune activité ne correspond aux filtres" : "Aucune activité enregistrée"}
            action={
              filtresActifs ? (
                <Button type="button" variant="secondary" onClick={reinitialiser}>
                  Réinitialiser les filtres
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div>
            {groupes.map((groupe) => (
              <section key={cleJour(groupe[0].createdAt)}>
                <h3 className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                  {libelleJour(groupe[0].createdAt)}
                  <span className="ml-2 font-normal text-slate-400">
                    {groupe.length} action{groupe.length > 1 ? "s" : ""}
                  </span>
                </h3>
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {groupe.map((e) => (
                    <LigneJournal key={e.id} entree={e} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}

        <Pagination
          currentPage={data?.page ?? page}
          totalPages={Math.max(1, Math.ceil(total / pageSize))}
          pageSize={pageSize}
          totalItems={total}
          onPageChange={(p) => {
            setPage(p);
            window.scrollTo({ top: 0 });
          }}
        />
      </TableCard>
    </div>
  );
}

function LigneJournal({ entree }: { entree: JournalEntree }) {
  const lien = lienEntite(entree);
  return (
    <li className="flex gap-3 px-4 py-3">
      <span className="tabular w-11 shrink-0 pt-1.5 text-xs text-slate-400" title={dateHeure(entree.createdAt)}>
        {heure(entree.createdAt)}
      </span>
      <span
        className={cn(
          "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full [&_svg]:size-3.5",
          TONS_ACTION[entree.action] ?? "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
        )}
        title={ACTIONS[entree.action]?.label}
      >
        {ICONES[entree.entity] ?? <FileText />}
      </span>
      <div className="min-w-0 flex-1 text-sm leading-relaxed">
        <p className="text-slate-700 dark:text-slate-300">
          <span className="font-medium text-slate-900 dark:text-slate-100">{entree.user?.name ?? "Auteur inconnu"}</span>{" "}
          {phraseAction(entree)}
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
          <span>{ENTITES[entree.entity]?.label ?? entree.entity}</span>
          {lien && (
            <>
              <span aria-hidden>·</span>
              <Link href={lien} className="text-brand-700 hover:underline dark:text-brand-300">
                Voir la fiche
              </Link>
            </>
          )}
        </p>
      </div>
    </li>
  );
}
