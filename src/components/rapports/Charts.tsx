"use client";

import React from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TooltipContentProps } from "recharts";
import { Card, CardHeader, EmptyState } from "@/components/ui";
import { fcfa, pourcent } from "@/lib/format";
import { BarChart3 } from "lucide-react";
import { axeMontant, useChartTheme, type ChartTheme } from "./chart-theme";
import type { LigneCamion, PointEvolution } from "./useRapport";

/* ------------------------------ Éléments communs ------------------------------ */
function Legende({ theme }: { theme: ChartTheme }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
      <span className="inline-flex items-center gap-1.5">
        <span className="size-2.5 rounded-sm" style={{ background: theme.carburant }} />
        Carburant
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="size-2.5 rounded-sm" style={{ background: theme.reparations }} />
        Réparations
      </span>
    </div>
  );
}

interface LigneInfobulle {
  label: string;
  valeur: number;
  couleur: string;
}

function Infobulle({ titre, lignes, total }: { titre: string; lignes: LigneInfobulle[]; total?: number }) {
  return (
    <div className="min-w-44 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-[var(--shadow-overlay)] dark:border-slate-700 dark:bg-slate-900">
      <p className="mb-1.5 text-slate-500 dark:text-slate-400">{titre}</p>
      {lignes.map((l) => (
        <div key={l.label} className="flex items-center justify-between gap-4 py-0.5">
          <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
            <span className="h-0.5 w-3 rounded-full" style={{ background: l.couleur }} />
            {l.label}
          </span>
          <span className="tabular font-semibold text-slate-900 dark:text-slate-100">{fcfa(l.valeur)}</span>
        </div>
      ))}
      {total !== undefined && (
        <div className="mt-1 flex justify-between gap-4 border-t border-slate-200 pt-1 dark:border-slate-700">
          <span className="text-slate-600 dark:text-slate-400">Total</span>
          <span className="tabular font-semibold text-slate-900 dark:text-slate-100">{fcfa(total)}</span>
        </div>
      )}
    </div>
  );
}

function premierPoint<T>(props: Pick<TooltipContentProps, "active" | "payload">): T | null {
  if (!props.active || !props.payload?.length) return null;
  return (props.payload[0]?.payload as T) ?? null;
}

/** Garde le graphique précédent, atténué, pendant le rechargement. */
function Cadre({ children, validating }: { children: React.ReactNode; validating?: boolean }) {
  return <div className={validating ? "opacity-60 transition-opacity" : "transition-opacity"}>{children}</div>;
}

/* ---------------------------- Évolution mensuelle ---------------------------- */
export function EvolutionChart({
  points,
  titre,
  validating,
}: {
  points: PointEvolution[];
  titre: string;
  validating?: boolean;
}) {
  const theme = useChartTheme();
  const vide = points.every((p) => p.carburant === 0 && p.maintenance === 0);

  return (
    <Card className="break-inside-avoid">
      <CardHeader title="Évolution des dépenses" description={titre} action={<Legende theme={theme} />} className="flex-col sm:flex-row" />
      <div className="px-2 pb-3 pt-4 sm:px-4">
        {vide ? (
          <EmptyState icon={<BarChart3 />} title="Aucune dépense sur la période" />
        ) : (
          <Cadre validating={validating}>
            <div className="h-64 sm:h-72" role="img" aria-label="Dépenses mensuelles de carburant et de réparations">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={points} margin={{ top: 4, right: 8, left: 0, bottom: 0 }} barGap={2} barCategoryGap="24%">
                  <CartesianGrid vertical={false} stroke={theme.grid} />
                  <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: theme.grid }} tick={{ fill: theme.axis, fontSize: 12 }} interval="preserveStartEnd" />
                  <YAxis tickFormatter={axeMontant} tickLine={false} axisLine={false} tick={{ fill: theme.axis, fontSize: 12 }} width={44} />
                  <Tooltip
                    cursor={{ fill: theme.cursor }}
                    content={(props) => {
                      const p = premierPoint<PointEvolution>(props);
                      if (!p) return null;
                      return (
                        <Infobulle
                          titre={p.label}
                          lignes={[
                            { label: "Carburant", valeur: p.carburant, couleur: theme.carburant },
                            { label: "Réparations", valeur: p.maintenance, couleur: theme.reparations },
                          ]}
                          total={p.carburant + p.maintenance}
                        />
                      );
                    }}
                  />
                  <Bar dataKey="carburant" name="Carburant" fill={theme.carburant} radius={[4, 4, 0, 0]} maxBarSize={20} isAnimationActive={false}>
                    {points.map((p) => (
                      <Cell key={p.label} fillOpacity={p.dansPeriode ? 1 : 0.3} />
                    ))}
                  </Bar>
                  <Bar dataKey="maintenance" name="Réparations" fill={theme.reparations} radius={[4, 4, 0, 0]} maxBarSize={20} isAnimationActive={false}>
                    {points.map((p) => (
                      <Cell key={p.label} fillOpacity={p.dansPeriode ? 1 : 0.3} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Cadre>
        )}
      </div>
    </Card>
  );
}

/* ----------------------------- Coûts par camion ----------------------------- */
const MAX_BARRES = 12;

export function CoutsParCamionChart({ camions, validating }: { camions: LigneCamion[]; validating?: boolean }) {
  const theme = useChartTheme();
  const tries = camions.filter((c) => c.coutTotal > 0).sort((a, b) => b.coutTotal - a.coutTotal);
  let lignes = tries.map((c) => ({ label: c.immatriculation, carburant: c.carburant, reparation: c.reparation }));
  if (lignes.length > MAX_BARRES) {
    const reste = lignes.slice(MAX_BARRES - 1);
    lignes = [
      ...lignes.slice(0, MAX_BARRES - 1),
      {
        label: `${reste.length} autres`,
        carburant: reste.reduce((s, l) => s + l.carburant, 0),
        reparation: reste.reduce((s, l) => s + l.reparation, 0),
      },
    ];
  }
  const hauteur = Math.max(160, lignes.length * 34 + 32);

  return (
    <Card className="break-inside-avoid">
      <CardHeader title="Coût par camion" description="Carburant et réparations, du plus coûteux au moins coûteux" action={<Legende theme={theme} />} className="flex-col sm:flex-row" />
      <div className="px-2 pb-3 pt-4 sm:px-4">
        {lignes.length === 0 ? (
          <EmptyState icon={<BarChart3 />} title="Aucune dépense sur la période" />
        ) : (
          <Cadre validating={validating}>
            <div style={{ height: hauteur }} role="img" aria-label="Coût total par camion, trié par ordre décroissant">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={lignes} layout="vertical" margin={{ top: 0, right: 12, left: 0, bottom: 0 }} barCategoryGap={8}>
                  <CartesianGrid horizontal={false} stroke={theme.grid} />
                  <XAxis type="number" tickFormatter={axeMontant} tickLine={false} axisLine={false} tick={{ fill: theme.axis, fontSize: 12 }} />
                  <YAxis type="category" dataKey="label" width={92} tickLine={false} axisLine={false} tick={{ fill: theme.axis, fontSize: 12 }} />
                  <Tooltip
                    cursor={{ fill: theme.cursor }}
                    content={(props) => {
                      const l = premierPoint<(typeof lignes)[number]>(props);
                      if (!l) return null;
                      return (
                        <Infobulle
                          titre={l.label}
                          lignes={[
                            { label: "Carburant", valeur: l.carburant, couleur: theme.carburant },
                            { label: "Réparations", valeur: l.reparation, couleur: theme.reparations },
                          ]}
                          total={l.carburant + l.reparation}
                        />
                      );
                    }}
                  />
                  <Bar dataKey="carburant" stackId="cout" fill={theme.carburant} stroke={theme.surface} strokeWidth={2} maxBarSize={18} isAnimationActive={false} />
                  <Bar dataKey="reparation" stackId="cout" fill={theme.reparations} stroke={theme.surface} strokeWidth={2} radius={[0, 4, 4, 0]} maxBarSize={18} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Cadre>
        )}
      </div>
    </Card>
  );
}

/* -------------------------------- Répartition ------------------------------- */
export interface PartType {
  label: string;
  montant: number;
  nombre: number;
}

export function RepartitionCard({
  carburant,
  reparations,
  parType,
}: {
  carburant: number;
  reparations: number;
  parType: PartType[];
}) {
  const theme = useChartTheme();
  const total = carburant + reparations;
  const partCarb = total > 0 ? (carburant / total) * 100 : 0;
  const totalTypes = parType.reduce((s, t) => s + t.montant, 0);
  const maxType = Math.max(1, ...parType.map((t) => t.montant));

  return (
    <Card className="break-inside-avoid">
      <CardHeader title="Répartition des coûts" description="Part du carburant et des réparations, puis réparations par type" />
      <div className="space-y-6 p-5">
        {total === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">Aucune dépense sur la période.</p>
        ) : (
          <div className="space-y-3">
            <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full" role="img" aria-label={`Carburant ${pourcent(partCarb)}, réparations ${pourcent(100 - partCarb)}`}>
              {carburant > 0 && <div style={{ width: `${partCarb}%`, background: theme.carburant }} />}
              {reparations > 0 && <div style={{ width: `${100 - partCarb}%`, background: theme.reparations }} />}
            </div>
            <dl className="grid grid-cols-2 gap-4">
              <div>
                <dt className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <span className="size-2.5 rounded-sm" style={{ background: theme.carburant }} />
                  Carburant
                </dt>
                <dd className="tabular mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">{fcfa(carburant)}</dd>
                <dd className="tabular text-xs text-slate-500 dark:text-slate-400">{pourcent(partCarb)}</dd>
              </div>
              <div>
                <dt className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <span className="size-2.5 rounded-sm" style={{ background: theme.reparations }} />
                  Réparations
                </dt>
                <dd className="tabular mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">{fcfa(reparations)}</dd>
                <dd className="tabular text-xs text-slate-500 dark:text-slate-400">{pourcent(100 - partCarb)}</dd>
              </div>
            </dl>
          </div>
        )}

        <div>
          <p className="mb-2 text-[13px] font-medium text-slate-700 dark:text-slate-300">Réparations par type</p>
          {parType.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">Aucune réparation sur la période.</p>
          ) : (
            <ul className="space-y-2.5">
              {parType.map((t) => (
                <li key={t.label}>
                  <div className="flex items-baseline justify-between gap-3 text-[13px]">
                    <span className="truncate text-slate-700 dark:text-slate-300">
                      {t.label} <span className="text-slate-400">· {t.nombre}</span>
                    </span>
                    <span className="tabular shrink-0 text-slate-900 dark:text-slate-100">
                      {fcfa(t.montant)} <span className="text-xs text-slate-500">({pourcent(totalTypes ? (t.montant / totalTypes) * 100 : 0)})</span>
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800">
                    <div className="h-full rounded-full" style={{ width: `${(t.montant / maxType) * 100}%`, background: theme.reparations }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
          {parType.length > 0 && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Hors réparations annulées.</p>}
        </div>
      </div>
    </Card>
  );
}
