"use client";

import React from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { CardHeader, DataTable, Switch, TableCard } from "@/components/ui";
import type { Column } from "@/components/ui";
import { fcfa, km, nombre } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { LigneCamion } from "./useRapport";

type Cle = "immatriculation" | "kmParcourus" | "nbVoyages" | "carburant" | "reparation" | "coutTotal" | "coutKm" | "conso";

interface ComparatifTableProps {
  camions: LigneCamion[];
  coutKmMoyen: number | null;
  consoMoyenne: number | null;
  validating?: boolean;
}

/** Seuil de mise en évidence : 10 % au-dessus de la moyenne de la flotte. */
const TOLERANCE = 1.1;

export function ComparatifTable({ camions, coutKmMoyen, consoMoyenne, validating }: ComparatifTableProps) {
  const [tri, setTri] = React.useState<{ cle: Cle; desc: boolean }>({ cle: "coutTotal", desc: true });
  const [inactifs, setInactifs] = React.useState(false);

  const actif = (c: LigneCamion) => c.coutTotal > 0 || c.nbVoyages > 0 || c.kmParcourus > 0;
  const nbInactifs = camions.filter((c) => !actif(c)).length;

  const lignes = React.useMemo(() => {
    const base = inactifs ? camions : camions.filter(actif);
    const val = (c: LigneCamion): number | string | null => c[tri.cle];
    return [...base].sort((a, b) => {
      const va = val(a);
      const vb = val(b);
      // Les valeurs absentes (pas de km) restent en bas, quel que soit le sens.
      if (va === null && vb === null) return 0;
      if (va === null) return 1;
      if (vb === null) return -1;
      const r = typeof va === "string" ? va.localeCompare(String(vb)) : va - (vb as number);
      return tri.desc ? -r : r;
    });
  }, [camions, inactifs, tri]);

  const auDessus = (valeur: number | null, moyenne: number | null) =>
    valeur !== null && moyenne !== null && moyenne > 0 && valeur > moyenne * TOLERANCE;

  const entete = (cle: Cle, libelle: string, align: "left" | "right" = "right") => {
    const actifTri = tri.cle === cle;
    return (
      <button
        type="button"
        onClick={() => setTri((t) => ({ cle, desc: t.cle === cle ? !t.desc : cle !== "immatriculation" }))}
        className={cn(
          "inline-flex cursor-pointer items-center gap-1 hover:text-slate-900 dark:hover:text-white",
          align === "right" && "flex-row-reverse",
          actifTri && "text-slate-900 dark:text-white"
        )}
        aria-label={`Trier par ${libelle.toLowerCase()}`}
      >
        {libelle}
        {actifTri ? tri.desc ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" /> : <span className="size-3" />}
      </button>
    );
  };

  const columns: Column<LigneCamion>[] = [
    {
      key: "immatriculation",
      header: entete("immatriculation", "Camion", "left"),
      render: (c) => (
        <div className="min-w-0">
          <p className="whitespace-nowrap font-medium text-slate-900 dark:text-slate-100">{c.immatriculation}</p>
          {c.chauffeurNom && <p className="max-w-[10rem] truncate text-xs text-slate-500 dark:text-slate-400">{c.chauffeurNom.trim()}</p>}
        </div>
      ),
    },
    { key: "kmParcourus", header: entete("kmParcourus", "Km parcourus"), align: "right", hideBelow: "md", render: (c) => <span className="tabular whitespace-nowrap">{km(c.kmParcourus)}</span> },
    { key: "nbVoyages", header: entete("nbVoyages", "Voyages"), align: "right", hideBelow: "lg", render: (c) => <span className="tabular">{nombre(c.nbVoyages)}</span> },
    { key: "carburant", header: entete("carburant", "Carburant"), align: "right", hideBelow: "sm", render: (c) => <span className="tabular whitespace-nowrap">{fcfa(c.carburant)}</span> },
    { key: "reparation", header: entete("reparation", "Réparations"), align: "right", hideBelow: "sm", render: (c) => <span className="tabular whitespace-nowrap">{fcfa(c.reparation)}</span> },
    {
      key: "coutTotal",
      header: entete("coutTotal", "Total"),
      align: "right",
      render: (c) => <span className="tabular whitespace-nowrap font-medium text-slate-900 dark:text-slate-100">{fcfa(c.coutTotal)}</span>,
    },
    {
      key: "coutKm",
      header: entete("coutKm", "Coût / km"),
      align: "right",
      render: (c) => {
        const haut = auDessus(c.coutKm, coutKmMoyen);
        return (
          <span className={cn("tabular whitespace-nowrap", haut ? "font-medium text-red-700 dark:text-red-400" : "")} title={haut ? "Plus de 10 % au-dessus de la moyenne de la flotte" : undefined}>
            {c.coutKm === null ? "—" : `${nombre(c.coutKm)} F`}
            {haut && <span className="sr-only"> (au-dessus de la moyenne)</span>}
          </span>
        );
      },
    },
    {
      key: "conso",
      header: entete("conso", "L/100 km"),
      align: "right",
      hideBelow: "sm",
      render: (c) => {
        const haut = auDessus(c.conso, consoMoyenne);
        return (
          <span className={cn("tabular", haut ? "font-medium text-amber-700 dark:text-amber-400" : "")} title={haut ? "Plus de 10 % au-dessus de la moyenne de la flotte" : undefined}>
            {c.conso === null ? "—" : nombre(c.conso, 1)}
            {haut && <span className="sr-only"> (au-dessus de la moyenne)</span>}
          </span>
        );
      },
    },
  ];

  const nbHauts = lignes.filter((c) => auDessus(c.coutKm, coutKmMoyen)).length;

  return (
    <TableCard className="break-inside-avoid">
      <CardHeader
        title="Comparatif par camion"
        description={
          <>
            Moyenne flotte : <span className="tabular">{coutKmMoyen === null ? "—" : `${nombre(coutKmMoyen)} F/km`}</span>
            {consoMoyenne !== null && (
              <>
                {" · "}
                <span className="tabular">{nombre(consoMoyenne, 1)} L/100 km</span>
              </>
            )}
            {nbHauts > 0 && (
              <>
                {" · "}
                <span className="text-red-700 dark:text-red-400">
                  {nbHauts} camion{nbHauts > 1 ? "s" : ""} au-dessus de 110 % de la moyenne
                </span>
              </>
            )}
          </>
        }
        action={
          nbInactifs > 0 ? (
            <div className="no-print">
              <Switch checked={inactifs} onChange={setInactifs} label={<span className="text-[13px] font-normal">Sans activité ({nbInactifs})</span>} />
            </div>
          ) : undefined
        }
        className="flex-col sm:flex-row"
      />
      <div className={validating ? "opacity-60 transition-opacity" : "transition-opacity"}>
        <DataTable
          columns={columns}
          data={lignes}
          rowKey={(c) => c.id}
          rowClassName={(c) => (auDessus(c.coutKm, coutKmMoyen) ? "bg-red-50/50 dark:bg-red-950/15" : "")}
          emptyMessage="Aucune activité sur la période"
          emptyDescription="Aucun voyage, plein ni réparation enregistré pour ces camions."
        />
      </div>
    </TableCard>
  );
}
