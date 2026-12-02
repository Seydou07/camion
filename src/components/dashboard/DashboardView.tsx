"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { useSession } from "next-auth/react";
import { AlertTriangle, ArrowRight, BarChart3, Boxes, CalendarClock, Plus, RefreshCw, Route, Wrench } from "lucide-react";
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader, Progress, Skeleton, StatCard } from "@/components/ui";
import { useCanEdit } from "@/hooks/useRole";
import { fetcher } from "@/lib/fetcher";
import { dateCourte, dateLongue, duree, fcfa, fcfaCompact, km, nombre, pourcent } from "@/lib/format";
import { CAMION_STATUTS, TYPES_REPARATION, nomComplet, statusOf } from "@/lib/labels";
import { cn } from "@/lib/utils";
import type { DashboardData } from "./types";

interface ArticleAlerte {
  id: number;
  reference: string;
  designation: string;
  quantite: number;
  seuilAlerte: number;
  etat: "rupture" | "bas" | "ok";
}

const ORDRE_STATUTS = ["en_service", "en_mission", "en_attente", "en_panne", "hors_service"];

const BARRE_STATUT: Record<string, string> = {
  en_service: "bg-emerald-500",
  en_mission: "bg-sky-500",
  en_attente: "bg-amber-500",
  en_panne: "bg-red-500",
  hors_service: "bg-slate-400",
};

const LIBELLE_ECHEANCE: Record<string, string> = {
  assurance: "Assurance",
  visite_technique: "Visite technique",
  carte_grise: "Carte grise",
  cnib: "CNIB",
  document: "Document",
};

function lienEcheance(e: DashboardData["echeances"]["items"][number]) {
  if (e.entiteType === "CAMION" && e.entiteId) return `/camions/${e.entiteId}`;
  if (e.entiteType === "CHAUFFEUR") return "/chauffeurs";
  return "/documents";
}

function salutation() {
  const h = new Date().getHours();
  return h < 18 ? "Bonjour" : "Bonsoir";
}

function ListeVide({ children }: { children: React.ReactNode }) {
  return <p className="px-5 py-8 text-center text-sm text-slate-500">{children}</p>;
}

export function DashboardView() {
  const router = useRouter();
  const { data: session } = useSession();
  const canEdit = useCanEdit();
  const { data, error, isLoading, mutate, isValidating } = useSWR<DashboardData>("/api/dashboard", fetcher, {
    refreshInterval: 5 * 60_000,
  });
  const { data: stock } = useSWR<ArticleAlerte[]>("/api/stock/articles?actif=true", fetcher);

  const prenom = session?.user?.name?.split(" ")[0];
  const alertesStock = (stock ?? []).filter((a) => a.etat !== "ok").sort((a, b) => a.quantite - b.quantite);

  if (error) {
    return (
      <Card>
        <EmptyState
          title="Le tableau de bord n'a pas pu être chargé"
          description={(error as Error).message}
          action={
            <Button variant="secondary" icon={<RefreshCw />} onClick={() => mutate()}>
              Réessayer
            </Button>
          }
        />
      </Card>
    );
  }

  const d = data;
  const statuts = d?.camions.parStatut ?? {};
  const disponibles = statuts.en_service ?? 0;
  const immobilises = (statuts.en_panne ?? 0) + (statuts.en_attente ?? 0);
  const variationCarburant = d?.carburant.variationPct ?? null;
  const budgetsTries = [...(d?.budget.parCamion ?? [])]
    .filter((b) => b.dotation > 0)
    .sort((a, b) => (b.pourcentage ?? 0) - (a.pourcentage ?? 0));
  const tauxBudget = d && d.budget.dotationTotale > 0 ? (d.budget.consommeTotal / d.budget.dotationTotale) * 100 : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${salutation()}${prenom ? `, ${prenom}` : ""}`}
        description={`Situation de la flotte au ${dateLongue(new Date())}.`}
        actions={
          <>
            <Button variant="ghost" size="icon" aria-label="Actualiser" onClick={() => mutate()} disabled={isValidating}>
              <RefreshCw className={cn(isValidating && "animate-spin")} />
            </Button>
            <Button variant="secondary" icon={<BarChart3 />} onClick={() => router.push("/rapports")}>
              Rapports
            </Button>
            {canEdit && (
              <Button icon={<Plus />} onClick={() => router.push("/voyages?nouveau=1")}>
                Nouveau voyage
              </Button>
            )}
          </>
        }
      />

      {/* Indicateurs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          title="Camions disponibles"
          loading={isLoading}
          value={d ? `${disponibles} / ${d.camions.total}` : "—"}
          subtitle={d ? `${statuts.en_mission ?? 0} en voyage · ${immobilises} immobilisé${immobilises > 1 ? "s" : ""}` : undefined}
          tone={immobilises > 0 ? "warning" : "neutral"}
        />
        <StatCard
          title="Voyages en cours"
          loading={isLoading}
          value={d ? nombre(d.voyages.enCours) : "—"}
          subtitle={d ? `${d.voyages.ceMois} départs ce mois · ${km(d.voyages.kmCeMois)}` : undefined}
        />
        <StatCard
          title="Carburant du mois"
          loading={isLoading}
          value={d ? fcfaCompact(d.carburant.depensesCeMois) : "—"}
          fullValue={d ? fcfa(d.carburant.depensesCeMois) : undefined}
          change={
            variationCarburant !== null
              ? { value: variationCarburant, isPositive: variationCarburant <= 0 }
              : undefined
          }
          subtitle={variationCarburant !== null ? "vs mois précédent" : d ? `${nombre(d.carburant.litresCeMois)} L` : undefined}
        />
        <StatCard
          title="Réparations du mois"
          loading={isLoading}
          value={d ? fcfaCompact(d.reparations.depensesCeMois) : "—"}
          fullValue={d ? fcfa(d.reparations.depensesCeMois) : undefined}
          subtitle={d ? `${d.reparations.nombreCeMois} intervention${d.reparations.nombreCeMois > 1 ? "s" : ""}` : undefined}
        />
      </div>

      {/* Voyages en cours + état de la flotte */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Voyages en cours"
            description="Camions actuellement sur la route, du départ le plus ancien au plus récent."
            action={
              <Link href="/voyages" className="text-[13px] font-medium text-brand-700 hover:underline dark:text-brand-400">
                Tous les voyages
              </Link>
            }
          />
          {isLoading ? (
            <div className="space-y-2 p-5">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : !d || d.voyages.enCoursListe.length === 0 ? (
            <ListeVide>Aucun camion sur la route en ce moment.</ListeVide>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {[...d.voyages.enCoursListe]
                .sort((a, b) => new Date(a.dateDebut).getTime() - new Date(b.dateDebut).getTime())
                .slice(0, 8)
                .map((v) => {
                  // Référence : l'heure de génération des données (rendu pur, sans Date.now()).
                  const heures = (new Date(d.genereLe).getTime() - new Date(v.dateDebut).getTime()) / 3_600_000;
                  return (
                    <li key={v.id}>
                      <Link href={`/voyages/${v.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{v.destination}</p>
                          <p className="truncate text-xs text-slate-500">
                            {v.camion.immatriculation}
                            {v.chauffeur ? ` · ${nomComplet(v.chauffeur)}` : " · sans chauffeur"} · {v.numeroVoyage}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className={cn("tabular text-sm font-medium", heures > 72 ? "text-amber-700 dark:text-amber-400" : "text-slate-900 dark:text-slate-100")}>
                            {duree(v.dateDebut, d.genereLe)}
                          </p>
                          <p className="text-xs text-slate-500">depuis le {dateCourte(v.dateDebut)}</p>
                        </div>
                        <ArrowRight className="size-4 shrink-0 text-slate-300" />
                      </Link>
                    </li>
                  );
                })}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader
            title="État de la flotte"
            action={
              <Link href="/camions" className="text-[13px] font-medium text-brand-700 hover:underline dark:text-brand-400">
                Camions
              </Link>
            }
          />
          <div className="space-y-4 p-5">
            {isLoading || !d ? (
              <Skeleton className="h-32 w-full" />
            ) : (
              <>
                <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  {ORDRE_STATUTS.map((s) =>
                    statuts[s] ? (
                      <div key={s} className={BARRE_STATUT[s]} style={{ width: `${(statuts[s] / Math.max(d.camions.total, 1)) * 100}%` }} />
                    ) : null
                  )}
                </div>
                <ul className="space-y-2.5">
                  {ORDRE_STATUTS.map((s) => (
                    <li key={s} className="flex items-center justify-between text-sm">
                      <span className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
                        <span className={cn("size-2 rounded-full", BARRE_STATUT[s])} />
                        {statusOf(CAMION_STATUTS, s).label}
                      </span>
                      <span className="tabular font-medium text-slate-900 dark:text-slate-100">{statuts[s] ?? 0}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </Card>
      </div>

      {/* Échéances + entretien */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Échéances administratives"
            description={d ? `Expirées ou à renouveler sous ${d.echeances.seuilJours} jours.` : undefined}
            action={
              d && d.echeances.expirees > 0 ? (
                <Badge tone="danger">
                  {d.echeances.expirees} expirée{d.echeances.expirees > 1 ? "s" : ""}
                </Badge>
              ) : undefined
            }
          />
          {isLoading ? (
            <div className="p-5">
              <Skeleton className="h-24 w-full" />
            </div>
          ) : !d || d.echeances.items.length === 0 ? (
            <ListeVide>Aucune échéance dans les {d?.echeances.seuilJours ?? 30} prochains jours.</ListeVide>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {d.echeances.items.slice(0, 8).map((e, i) => (
                <li key={`${e.type}-${e.entiteId}-${i}`}>
                  <Link href={lienEcheance(e)} className="flex items-center gap-3 px-5 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <CalendarClock className={cn("size-4 shrink-0", e.expire ? "text-red-600" : "text-amber-600")} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-slate-900 dark:text-slate-100">{e.libelle}</p>
                      <p className="text-xs text-slate-500">
                        {LIBELLE_ECHEANCE[e.type]} · {dateCourte(e.date)}
                      </p>
                    </div>
                    <span className={cn("tabular shrink-0 text-xs font-medium", e.expire ? "text-red-700 dark:text-red-400" : "text-amber-700 dark:text-amber-400")}>
                      {e.expire ? `expirée depuis ${-e.joursRestants} j` : e.joursRestants === 0 ? "aujourd'hui" : `dans ${e.joursRestants} j`}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {d && d.echeances.items.length > 8 && (
            <Link href="/documents" className="block border-t border-slate-100 px-5 py-2.5 text-center text-[13px] font-medium text-brand-700 hover:bg-slate-50 dark:border-slate-800 dark:text-brand-400">
              Voir les {d.echeances.items.length} échéances
            </Link>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Entretien à prévoir"
            description="Vidanges et entretiens planifiés proches ou dépassés."
            action={
              d && d.maintenance.enRetard > 0 ? (
                <Badge tone="danger">{d.maintenance.enRetard} en retard</Badge>
              ) : undefined
            }
          />
          {isLoading ? (
            <div className="p-5">
              <Skeleton className="h-24 w-full" />
            </div>
          ) : !d || (d.maintenance.items.length === 0 && d.maintenance.aRenseigner === 0) ? (
            <ListeVide>Aucun entretien à prévoir à court terme.</ListeVide>
          ) : d.maintenance.items.length === 0 ? (
            <ListeVide>Aucun entretien en retard ou proche.</ListeVide>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {d.maintenance.items.slice(0, 8).map((m, i) => {
                const enRetard = m.kmRestants < 0 || (m.joursRestants !== null && m.joursRestants < 0);
                // Échéance la plus pressante : date si l'entretien n'est suivi qu'à la date.
                const parDate = m.motif === "date" || (m.joursRestants !== null && !m.kilometrageCible);
                const reste = parDate
                  ? m.joursRestants! < 0
                    ? `dépassée de ${-m.joursRestants!} j`
                    : `dans ${m.joursRestants} j`
                  : m.kmRestants < 0
                    ? `dépassée de ${km(-m.kmRestants)}`
                    : `encore ${km(m.kmRestants)}`;
                return (
                  <li key={`${m.camionId}-${m.type}-${i}`}>
                    <Link href={`/camions/${m.camionId}`} className="flex items-center gap-3 px-5 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <Wrench className={cn("size-4 shrink-0", enRetard ? "text-red-600" : "text-amber-600")} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm text-slate-900 dark:text-slate-100">
                          {TYPES_REPARATION[m.type] ?? m.type} · {m.immatriculation}
                        </p>
                        <p className="text-xs text-slate-500">
                          Échéance {[m.kilometrageCible ? km(m.kilometrageCible) : null, m.dateLimite ? dateCourte(m.dateLimite) : null]
                            .filter(Boolean)
                            .join(" ou ")}
                        </p>
                      </div>
                      <span className={cn("tabular shrink-0 text-xs font-medium", enRetard ? "text-red-700 dark:text-red-400" : "text-amber-700 dark:text-amber-400")}>
                        {reste}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {d && d.maintenance.aRenseigner > 0 && (
            <Link
              href="/maintenance"
              className="flex items-center gap-2 border-t border-slate-100 bg-amber-50/60 px-5 py-2.5 text-[13px] text-amber-900 hover:bg-amber-50 dark:border-slate-800 dark:bg-amber-950/30 dark:text-amber-200"
            >
              <CalendarClock className="size-4 shrink-0" />
              {d.maintenance.aRenseigner} entretien{d.maintenance.aRenseigner > 1 ? "s" : ""} sans dernière réalisation connue : à renseigner pour activer le suivi.
            </Link>
          )}
          <Link href="/maintenance" className="block border-t border-slate-100 px-5 py-2.5 text-center text-[13px] font-medium text-brand-700 hover:bg-slate-50 dark:border-slate-800 dark:text-brand-400">
            Ouvrir le plan d&apos;entretien
          </Link>
        </Card>
      </div>

      {/* Défauts signalés (contrôles, chauffeurs, atelier) */}
      {d && d.signalements && d.signalements.ouverts > 0 && (
        <Card>
          <CardHeader
            title="Défauts signalés"
            description="Relevés aux contrôles de départ et de retour ou par les chauffeurs, en attente de réparation."
            action={
              <div className="flex items-center gap-2">
                {d.signalements.critiques > 0 && <Badge tone="danger">{d.signalements.critiques} critique{d.signalements.critiques > 1 ? "s" : ""}</Badge>}
                <Link href="/signalements" className="text-[13px] font-medium text-brand-700 hover:underline dark:text-brand-400">
                  Tous les signalements
                </Link>
              </div>
            }
          />
          <ul className="grid grid-cols-1 divide-y divide-slate-100 dark:divide-slate-800 lg:grid-cols-2 lg:divide-y-0">
            {d.signalements.items.map((sg) => (
              <li key={sg.id} className="lg:border-b lg:border-slate-100 lg:dark:border-slate-800">
                <Link href={`/signalements?id=${sg.id}`} className="flex items-center gap-3 px-5 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <AlertTriangle
                    className={cn(
                      "size-4 shrink-0",
                      sg.gravite === "critique" ? "text-red-600" : sg.gravite === "majeure" ? "text-amber-600" : "text-slate-400"
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-slate-900 dark:text-slate-100">{sg.titre}</p>
                    <p className="text-xs text-slate-500">
                      {sg.camion.immatriculation} · {sg.statut === "en_cours" ? "en réparation" : "ouvert"} depuis le {dateCourte(sg.dateSignalement)}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Budgets + stock */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title={`Budget d'exploitation ${d?.budget.annee ?? ""}`}
            description={
              d && d.budget.dotationTotale > 0
                ? `${fcfa(d.budget.consommeTotal)} consommés sur ${fcfa(d.budget.dotationTotale)} (${pourcent(tauxBudget)}).`
                : "Aucune dotation annuelle définie pour les camions."
            }
          />
          {isLoading ? (
            <div className="p-5">
              <Skeleton className="h-32 w-full" />
            </div>
          ) : budgetsTries.length === 0 ? (
            <ListeVide>Renseignez la dotation annuelle de chaque camion pour suivre son budget.</ListeVide>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {budgetsTries.slice(0, 6).map((b) => (
                <li key={b.camionId}>
                  <Link href={`/camions/${b.camionId}`} className="block px-5 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                      <span className="font-medium text-slate-900 dark:text-slate-100">{b.immatriculation}</span>
                      <span className="tabular text-xs text-slate-500">
                        {fcfa(b.consomme)} / {fcfa(b.dotation)}
                        <span
                          className={cn(
                            "ml-2 font-medium",
                            (b.pourcentage ?? 0) >= 100 ? "text-red-700 dark:text-red-400" : b.alerte ? "text-amber-700 dark:text-amber-400" : "text-slate-700 dark:text-slate-300"
                          )}
                        >
                          {pourcent(b.pourcentage)}
                        </span>
                      </span>
                    </div>
                    <Progress value={b.consomme} max={b.dotation} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Stock de pièces"
            action={
              <Link href="/stock" className="text-[13px] font-medium text-brand-700 hover:underline dark:text-brand-400">
                Magasin
              </Link>
            }
          />
          {!stock ? (
            <div className="p-5">
              <Skeleton className="h-24 w-full" />
            </div>
          ) : stock.length === 0 ? (
            <EmptyState
              icon={<Boxes />}
              title="Stock non renseigné"
              description="Suivez filtres, huiles et pneus pour être alerté avant la rupture."
            />
          ) : alertesStock.length === 0 ? (
            <ListeVide>Tous les articles sont au-dessus de leur seuil.</ListeVide>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {alertesStock.slice(0, 6).map((a) => (
                <li key={a.id} className="flex items-center gap-3 px-5 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-slate-900 dark:text-slate-100">{a.designation}</p>
                    <p className="text-xs text-slate-500">{a.reference}</p>
                  </div>
                  <Badge tone={a.etat === "rupture" ? "danger" : "warning"}>
                    {a.etat === "rupture" ? "Rupture" : `${nombre(a.quantite, 2)} / ${nombre(a.seuilAlerte, 2)}`}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {d && (
        <p className="flex items-center gap-1.5 text-xs text-slate-500">
          <Route className="size-3.5" />
          Données du {dateCourte(d.genereLe)} à {new Date(d.genereLe).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}, actualisées toutes les 5 minutes.
        </p>
      )}
    </div>
  );
}
