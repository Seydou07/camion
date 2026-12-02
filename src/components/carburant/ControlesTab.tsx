"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { Download, RefreshCw } from "lucide-react";
import {
  Badge,
  Button,
  DataTable,
  EmptyState,
  NativeSelect,
  Pagination,
  SegmentedControl,
  TableCard,
  Toolbar,
  usePagination,
  type Column,
} from "@/components/ui";
import { date, fcfa, nombre } from "@/lib/format";
import { fetcher } from "@/lib/fetcher";
import { bornesPeriode, GRAVITES, PERIODES } from "./compute";
import { dateCsv, telechargerCsv } from "./csv";
import type { Anomalie, CamionFlotte, CodeControle, ControlesResponse, Gravite, Periode, SeuilsCarburant } from "./types";

const CONTROLES: { code: CodeControle; label: string; regle: (s: SeuilsCarburant) => string }[] = [
  { code: "RESERVOIR_DEPASSE", label: "Plein > réservoir", regle: (s) => `litres supérieurs à la capacité du réservoir + ${nombre(s.toleranceReservoirPct, 1)} %` },
  { code: "DOUBLE_PLEIN", label: "Double plein", regle: (s) => `plusieurs pleins en moins de ${nombre(s.doublePleinHeures, 1)} h dont le total dépasse le réservoir` },
  { code: "COMPTEUR_RECUL", label: "Compteur en recul", regle: () => "compteur inférieur à celui du plein précédent du même camion" },
  { code: "COMPTEUR_ABSENT", label: "Sans compteur", regle: () => "plein enregistré sans relevé du compteur (information si justifié)" },
  { code: "CONSO_ELEVEE", label: "Consommation élevée", regle: (s) => `segment au-dessus de la référence du camion de plus de ${nombre(s.consoHaussePct)} % (critique au-delà de ${nombre(2 * s.consoHaussePct)} %)` },
  { code: "CONSO_BASSE", label: "Consommation basse", regle: (s) => `segment en dessous de la référence de plus de ${nombre(s.consoBaissePct)} % : plein oublié ou compteur erroné` },
  { code: "PRIX_ECART", label: "Prix au litre", regle: (s) => `prix payé à plus de ${nombre(s.prixEcartPct, 1)} % du prix de référence (Paramètres)` },
  { code: "MONTANT_INCOHERENT", label: "Montant incohérent", regle: (s) => `litres × prix au litre différent du montant de plus de ${nombre(s.coherenceMontantPct, 1)} %` },
  { code: "RECU_ABSENT", label: "Sans reçu", regle: () => "dépense ou complément sans justificatif" },
  { code: "RECUS_INSUFFISANTS", label: "Reçus insuffisants", regle: () => "montant des reçus inférieur aux dépenses du dossier" },
  { code: "DEPASSEMENT_PREVISION", label: "Dépassement de prévision", regle: (s) => `dépenses du voyage supérieures à la prévision de plus de ${nombre(s.depassementPrevisionPct)} %` },
];

interface ControlesTabProps {
  camions: CamionFlotte[];
  onOpen: (dossierId: number) => void;
  /** Vrai si les prix de référence ne sont pas renseignés dans les paramètres. */
  sansPrixReference: boolean;
}

export function ControlesTab({ camions, onOpen, sansPrixReference }: ControlesTabProps) {
  const [periode, setPeriode] = useState<Periode>("trimestre");
  const [camionId, setCamionId] = useState("");
  const [gravite, setGravite] = useState<Gravite | "toutes">("toutes");
  const [code, setCode] = useState<CodeControle | "">("");

  const url = useMemo(() => {
    const p = new URLSearchParams();
    const bornes = bornesPeriode(periode);
    if (bornes) {
      p.set("du", bornes.debut.toISOString());
      p.set("au", new Date(bornes.fin.getTime() - 1).toISOString());
    }
    if (camionId) p.set("camionId", camionId);
    const q = p.toString();
    return `/api/carburant/controles${q ? `?${q}` : ""}`;
  }, [periode, camionId]);

  const { data, error, isLoading, mutate } = useSWR<ControlesResponse>(url, fetcher, { keepPreviousData: true });
  const toutes = useMemo(() => data?.anomalies ?? [], [data]);
  const parCode = useMemo(() => (code ? toutes.filter((a) => a.code === code) : toutes), [toutes, code]);
  const filtrees = useMemo(() => (gravite === "toutes" ? parCode : parCode.filter((a) => a.gravite === gravite)), [parCode, gravite]);
  const { pageItems, paginationProps } = usePagination(filtrees, 20, [url, gravite, code]);

  const compte = (g: Gravite) => parCode.filter((a) => a.gravite === g).length;
  const enJeu = filtrees.reduce((s, a) => s + (a.code !== "RECU_ABSENT" && a.montantEnJeu ? Math.max(0, a.montantEnJeu) : 0), 0);
  const regle = code && data ? CONTROLES.find((c) => c.code === code)?.regle(data.seuils) : null;

  const exporter = () => {
    telechargerCsv(
      `carburant_controles_${new Date().toISOString().slice(0, 10)}.csv`,
      ["Gravité", "Contrôle", "Message", "Camion", "Dossier", "Date", "Montant en jeu (F)"],
      filtrees.map((a) => [GRAVITES[a.gravite].label, a.titre, a.message, a.immatriculation, a.dossierReference, dateCsv(a.date), a.montantEnJeu])
    );
  };

  const columns: Column<Anomalie>[] = [
    {
      key: "gravite",
      header: "Gravité",
      render: (a) => (
        <Badge tone={GRAVITES[a.gravite].tone} dot>
          {GRAVITES[a.gravite].label}
        </Badge>
      ),
    },
    {
      key: "controle",
      header: "Contrôle",
      render: (a) => (
        <div className="min-w-[14rem] max-w-md">
          <p className="font-medium text-slate-900 dark:text-slate-100">{a.titre}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{a.message}</p>
        </div>
      ),
    },
    {
      key: "camion",
      header: "Camion",
      render: (a) => (
        <div className="whitespace-nowrap">
          <p className="text-slate-900 dark:text-slate-100">{a.immatriculation}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{a.dossierReference}</p>
        </div>
      ),
    },
    {
      key: "date",
      header: "Date",
      hideBelow: "md",
      render: (a) => <span className="tabular whitespace-nowrap">{date(a.date)}</span>,
    },
    {
      key: "montant",
      header: "En jeu",
      align: "right",
      hideBelow: "sm",
      render: (a) => (
        <span className="tabular whitespace-nowrap">{a.montantEnJeu !== null && a.montantEnJeu > 0 ? fcfa(a.montantEnJeu) : "—"}</span>
      ),
    },
  ];

  if (error && !data) {
    return (
      <EmptyState
        title="Les contrôles n'ont pas pu être calculés"
        description={error instanceof Error ? error.message : "Vérifiez votre connexion puis réessayez."}
        action={
          <Button type="button" variant="secondary" icon={<RefreshCw />} onClick={() => mutate()}>
            Réessayer
          </Button>
        }
      />
    );
  }

  return (
    <TableCard>
      <Toolbar>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <NativeSelect
            aria-label="Camion"
            value={camionId}
            onChange={setCamionId}
            options={[{ value: "", label: "Tous les camions" }, ...camions.map((c) => ({ value: String(c.id), label: c.immatriculation }))]}
          />
          <NativeSelect aria-label="Période" value={periode} onChange={(v) => setPeriode(v as Periode)} options={PERIODES} />
          <NativeSelect
            aria-label="Type de contrôle"
            className="col-span-2"
            value={code}
            onChange={(v) => setCode(v as CodeControle | "")}
            options={[{ value: "", label: "Tous les contrôles" }, ...CONTROLES.map((c) => ({ value: c.code, label: c.label }))]}
          />
        </div>
        <SegmentedControl
          value={gravite}
          onChange={setGravite}
          options={[
            { value: "toutes", label: "Toutes", count: parCode.length },
            { value: "critique", label: "Critiques", count: compte("critique") },
            { value: "attention", label: "À vérifier", count: compte("attention") },
            { value: "info", label: "Info", count: compte("info") },
          ]}
        />
        <Button type="button" variant="secondary" size="sm" icon={<Download />} onClick={exporter} disabled={filtrees.length === 0} className="sm:ml-auto">
          Exporter
        </Button>
      </Toolbar>
      <div className="space-y-1 border-b border-slate-200 px-4 py-2.5 text-[13px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
        <p>
          {filtrees.length} anomalie{filtrees.length > 1 ? "s" : ""}
          {enJeu > 0 && (
            <>
              {" "}
              · montant en jeu estimé <span className="tabular font-medium text-slate-700 dark:text-slate-300">{fcfa(enJeu)}</span>
            </>
          )}
          . Calcul serveur sur tout l&apos;historique des pleins ; la période filtre la date de l&apos;anomalie.
        </p>
        {regle && <p>Règle : {regle}.</p>}
        {sansPrixReference && (!code || code === "PRIX_ECART") && (
          <p className="text-amber-700 dark:text-amber-400">
            Prix de référence du gasoil et du super non renseignés dans les paramètres : le contrôle du prix au litre est inactif.
          </p>
        )}
      </div>
      <DataTable
        columns={columns}
        data={pageItems}
        loading={isLoading && !data}
        rowKey={(a) => a.id}
        onRowClick={(a) => onOpen(a.dossierId)}
        emptyMessage="Aucune anomalie détectée"
        emptyDescription="Les pleins de la période respectent les règles de contrôle."
      />
      <Pagination {...paginationProps} />
    </TableCard>
  );
}
