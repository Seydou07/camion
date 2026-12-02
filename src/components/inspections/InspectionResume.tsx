"use client";

import Link from "next/link";
import useSWR from "swr";
import { Badge } from "@/components/ui";
import { GraviteBadge, StatutSignalementBadge } from "@/components/signalements/badges";
import type { Inspection, Signalement } from "@/components/signalements/types";
import { fetcher } from "@/lib/fetcher";
import { dateCourte, dateHeure, km } from "@/lib/format";
import { LIBELLES_TYPE_INSPECTION, RANG_GRAVITE, lireResultats, type Gravite, type TypeInspection } from "@/lib/inspection";
import { nomComplet } from "@/lib/labels";

export const libelleTypeInspection = (t: string) => LIBELLES_TYPE_INSPECTION[t as TypeInspection] ?? "Contrôle";

/** Résumé d'un contrôle : verdict, défauts relevés et suivi des signalements créés. */
export function InspectionResume({ inspection, titre }: { inspection: Inspection; titre?: string }) {
  const resultats = lireResultats(inspection.resultats);
  const defauts = resultats.filter((r) => r.resultat === "defaut");
  const nbOk = resultats.filter((r) => r.resultat === "ok").length;
  const nbNa = resultats.filter((r) => r.resultat === "na").length;
  const signalementPour = (libelle: string) => inspection.signalements.find((s) => s.titre === libelle);

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-800">
      <div className="flex flex-wrap items-start justify-between gap-2 px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{titre ?? libelleTypeInspection(inspection.type)}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {[
              dateHeure(inspection.date),
              inspection.kilometrage ? km(inspection.kilometrage) : null,
              nomComplet(inspection.chauffeur) || null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        {inspection.conforme ? (
          <Badge tone="success" dot>
            Conforme
          </Badge>
        ) : (
          <Badge tone={defauts.some((d) => d.gravite === "critique") ? "danger" : "warning"} dot>
            {defauts.length} défaut{defauts.length > 1 ? "s" : ""}
          </Badge>
        )}
      </div>
      {defauts.length > 0 && (
        <ul className="divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
          {[...defauts]
            .sort((a, b) => RANG_GRAVITE[(a.gravite ?? "mineure") as Gravite] - RANG_GRAVITE[(b.gravite ?? "mineure") as Gravite])
            .map((d) => {
              const s = signalementPour(d.libelle);
              return (
                <li key={d.code} className="flex flex-col gap-1.5 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm text-slate-800 dark:text-slate-200">{d.libelle}</p>
                    {d.commentaire && <p className="text-xs text-slate-500 dark:text-slate-400">{d.commentaire}</p>}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {d.gravite && <GraviteBadge gravite={d.gravite} />}
                    {s && (
                      <Link href={`/signalements?id=${s.id}`} className="hover:opacity-80" title="Ouvrir le signalement">
                        <StatutSignalementBadge statut={s.statut} />
                      </Link>
                    )}
                  </div>
                </li>
              );
            })}
        </ul>
      )}
      <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
        {nbOk} point{nbOk > 1 ? "s" : ""} conforme{nbOk > 1 ? "s" : ""}
        {nbNa > 0 ? ` · ${nbNa} non applicable${nbNa > 1 ? "s" : ""}` : ""}
        {inspection.notes ? ` · ${inspection.notes}` : ""}
      </p>
    </div>
  );
}

/**
 * Défauts encore ouverts sur un camion : rappelés avant un départ ou un
 * contrôle pour que rien ne se perde entre deux voyages.
 */
export function SignalementsOuvertsCamion({ camionId }: { camionId: number }) {
  const { data } = useSWR<Signalement[]>(`/api/signalements?camionId=${camionId}&statut=actifs`, fetcher);
  const liste = Array.isArray(data) ? data : [];
  if (liste.length === 0) return null;
  const critiques = liste.filter((s) => s.gravite === "critique").length;
  return (
    <div
      className={
        critiques > 0
          ? "rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-[13px] text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
          : "rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-[13px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
      }
    >
      <p className="font-medium">
        {liste.length} défaut{liste.length > 1 ? "s" : ""} non résolu{liste.length > 1 ? "s" : ""} sur ce camion
        {critiques > 0 ? `, dont ${critiques} critique${critiques > 1 ? "s" : ""}` : ""}
      </p>
      <ul className="mt-1.5 space-y-1">
        {liste.slice(0, 6).map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <GraviteBadge gravite={s.gravite} />
            <span className="min-w-0">{s.titre}</span>
            <span className="text-xs opacity-75">depuis le {dateCourte(s.dateSignalement)}</span>
          </li>
        ))}
      </ul>
      {liste.length > 6 && <p className="mt-1 text-xs opacity-75">et {liste.length - 6} autre(s)</p>}
    </div>
  );
}
