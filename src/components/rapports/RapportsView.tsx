"use client";

import React from "react";
import useSWR from "swr";
import { FileDown, FileSpreadsheet, Mail, Printer } from "lucide-react";
import { Button, Card, Input, MultiSelect, PageHeader, SegmentedControl, StatCard, useToast } from "@/components/ui";
import type { SelectOption } from "@/components/ui";
import { downloadFile } from "@/lib/api-client";
import { fetcher } from "@/lib/fetcher";
import { dateLongue, fcfa, fcfaCompact, km, litres, nombre, toDateInput } from "@/lib/format";
import { humanize, TYPES_REPARATION } from "@/lib/labels";
import { ComparatifTable } from "./ComparatifTable";
import { CoutsParCamionChart, EvolutionChart, RepartitionCard, type PartType } from "./Charts";
import { EnvoiEmailModal } from "./EnvoiEmailModal";
import {
  MAX_MOIS,
  PRESETS,
  depuisInputMois,
  exportApproximatif,
  libellePeriode,
  moisDeLaPeriode,
  parametresExport,
  periodeDepuisPreset,
  versInputMois,
  type Periode,
  type PresetPeriode,
} from "./periode";
import { useRapport, type Synthese } from "./useRapport";

interface CamionOption {
  id: number;
  immatriculation: string;
}

interface ReparationLite {
  camionId: number;
  date: string;
  type: string;
  cout: number;
  statut: string;
}

export function RapportsView() {
  const toast = useToast();
  const [periode, setPeriode] = React.useState<Periode>(() => periodeDepuisPreset("mois"));
  const [camionIds, setCamionIds] = React.useState<string[]>([]);
  const [export_, setExport] = React.useState<"pdf" | "excel" | null>(null);
  const [emailOuvert, setEmailOuvert] = React.useState(false);

  const nbMois = moisDeLaPeriode(periode).length;
  const periodeValide = nbMois <= MAX_MOIS;
  const periodeEffective = periodeValide ? periode : periodeDepuisPreset("mois");

  const { data: camionsData } = useSWR<CamionOption[]>("/api/camions", fetcher);
  const camionOptions: SelectOption[] = React.useMemo(
    () =>
      (Array.isArray(camionsData) ? camionsData : [])
        .map((c) => ({ value: String(c.id), label: c.immatriculation }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [camionsData]
  );
  const idsTries = React.useMemo(() => [...camionIds].sort((a, b) => Number(a) - Number(b)), [camionIds]);

  const { data, error, isLoading, isValidating, mutate } = useRapport(periodeEffective, idsTries);
  const { data: repData } = useSWR<ReparationLite[]>("/api/reparations", fetcher);

  const parType = React.useMemo<PartType[]>(() => {
    if (!Array.isArray(repData)) return [];
    const mois = moisDeLaPeriode(periodeEffective);
    const du = `${versInputMois(mois[0])}-01`;
    const fin = mois[mois.length - 1];
    const au = toDateInput(new Date(fin.annee, fin.mois, 0));
    const map = new Map<string, PartType>();
    for (const r of repData) {
      if (r.statut === "annulee") continue;
      if (idsTries.length && !idsTries.includes(String(r.camionId))) continue;
      const jour = toDateInput(r.date);
      if (jour < du || jour > au) continue;
      const label = TYPES_REPARATION[r.type] ?? humanize(r.type || "autre");
      const cur = map.get(label) ?? { label, montant: 0, nombre: 0 };
      cur.montant += r.cout || 0;
      cur.nombre += 1;
      map.set(label, cur);
    }
    return [...map.values()].sort((a, b) => b.montant - a.montant);
  }, [repData, periodeEffective, idsTries]);

  const libelle = libellePeriode(periodeEffective);
  const perimetre =
    idsTries.length === 0
      ? "toute la flotte"
      : idsTries.map((id) => camionOptions.find((o) => o.value === id)?.label ?? `#${id}`).join(", ");

  /* -------------------------------- Exports -------------------------------- */
  const exporter = async (format: "pdf" | "excel"): Promise<boolean> => {
    setExport(format);
    try {
      const q = parametresExport(periodeEffective, idsTries);
      const nom = `Rapport_Flotte_${q.get("annee")}${q.get("mois") ? `-${q.get("mois")!.padStart(2, "0")}` : ""}.${format === "pdf" ? "pdf" : "xlsx"}`;
      await downloadFile(`/api/rapports/${format}?${q.toString()}`, nom);
      if (exportApproximatif(periodeEffective)) {
        toast.info(
          `Le fichier couvre l'année ${q.get("annee")}`,
          "L'export n'accepte qu'un mois ou une année entière ; les chiffres affichés à l'écran portent sur la période choisie."
        );
      } else {
        toast.success(format === "pdf" ? "Rapport PDF téléchargé" : "Classeur Excel téléchargé");
      }
      return true;
    } catch (err) {
      toast.error("Export impossible", err instanceof Error ? err.message : undefined);
      return false;
    } finally {
      setExport(null);
    }
  };

  const choisirPreset = (preset: PresetPeriode) => {
    if (preset === "personnalisee") setPeriode((p) => ({ ...p, preset }));
    else setPeriode(periodeDepuisPreset(preset));
  };

  const changerBorne = (borne: "debut" | "fin", value: string) => {
    const m = depuisInputMois(value);
    if (!m) return;
    setPeriode((p) => ({ ...p, preset: "personnalisee", [borne]: m }));
  };

  const erreurPeriode =
    periode.preset === "personnalisee" && versInputMois(periode.fin) < versInputMois(periode.debut)
      ? "Le mois de fin précède le mois de début."
      : !periodeValide
        ? `Période limitée à ${MAX_MOIS} mois.`
        : undefined;

  return (
    <div className="space-y-6">
      <style>{`@media print { aside, header { display: none !important; } .lg\\:pl-64 { padding-left: 0 !important; } @page { margin: 12mm; } }`}</style>

      <div className="hidden print:block">
        <p className="text-lg font-semibold text-slate-900">Rapport d&apos;exploitation de la flotte</p>
        <p className="text-sm text-slate-600">
          {capitaliser(libelle)} · {perimetre} · édité le {dateLongue(new Date())}
        </p>
      </div>

      <PageHeader
        className="no-print"
        title="Rapports"
        description="Coûts d'exploitation, consommation et comparaison des camions sur la période choisie."
        actions={
          <>
            <Button type="button" icon={<FileDown />} loading={export_ === "pdf"} disabled={!!export_ || !data} onClick={() => exporter("pdf")}>
              Exporter en PDF
            </Button>
            <Button
              type="button"
              variant="secondary"
              icon={<FileSpreadsheet />}
              loading={export_ === "excel"}
              disabled={!!export_ || !data}
              onClick={() => exporter("excel")}
            >
              Exporter en Excel
            </Button>
            <Button type="button" variant="secondary" icon={<Mail />} disabled={!data} onClick={() => setEmailOuvert(true)}>
              Envoyer par e-mail
            </Button>
            <Button type="button" variant="ghost" size="icon" aria-label="Imprimer" title="Imprimer" icon={<Printer />} onClick={() => window.print()} />
          </>
        }
      />

      {/* Filtres : une seule rangée, ils s'appliquent à toute la page. */}
      <Card className="no-print p-3 sm:p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-end">
          <div className="min-w-0 space-y-1.5">
            <p className="text-[13px] font-medium text-slate-700 dark:text-slate-300">Période</p>
            <SegmentedControl<PresetPeriode> value={periode.preset} onChange={choisirPreset} options={PRESETS} />
          </div>
          {periode.preset === "personnalisee" && (
            <div className="grid grid-cols-2 gap-3 lg:w-80">
              <Input label="Du" type="month" value={versInputMois(periode.debut)} onChange={(e) => changerBorne("debut", e.target.value)} />
              <Input label="Au" type="month" value={versInputMois(periode.fin)} onChange={(e) => changerBorne("fin", e.target.value)} />
            </div>
          )}
          <div className="w-full lg:ml-auto lg:w-72">
            <MultiSelect
              label="Camions"
              options={camionOptions}
              selected={camionIds}
              onChange={setCamionIds}
              placeholder="Toute la flotte"
            />
          </div>
        </div>
        <p className="mt-3 text-[13px] text-slate-500 dark:text-slate-400">
          {erreurPeriode ? (
            <span className="text-red-700 dark:text-red-400">{erreurPeriode}</span>
          ) : (
            <>
              {capitaliser(libelle)} · {perimetre}
              {exportApproximatif(periodeEffective) && " · les exports PDF et Excel portent sur l'année civile entière"}
            </>
          )}
        </p>
      </Card>

      {error && !data ? (
        <Card className="p-6 text-center">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Le rapport n&apos;a pas pu être chargé.</p>
          <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">{error instanceof Error ? error.message : "Erreur inconnue."}</p>
          <Button type="button" variant="secondary" size="sm" className="mt-4" onClick={() => mutate()}>
            Réessayer
          </Button>
        </Card>
      ) : (
        <>
          <Indicateurs data={data} loading={isLoading && !data} />

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
            <div className="xl:col-span-3">
              <EvolutionChart points={data?.evolution ?? []} titre={data?.evolutionTitre ?? ""} validating={isValidating} />
            </div>
            <div className="xl:col-span-2">
              <RepartitionCard carburant={data?.coutCarburant ?? 0} reparations={data?.coutReparations ?? 0} parType={parType} />
            </div>
          </div>

          <CoutsParCamionChart camions={data?.camions ?? []} validating={isValidating} />

          <ComparatifTable
            camions={data?.camions ?? []}
            coutKmMoyen={moyenneCoutKm(data)}
            consoMoyenne={data?.conso ?? null}
            validating={isValidating}
          />

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kilomètres et consommation issus des voyages démarrés sur la période (relevés de départ et d&apos;arrivée). Coût par
            km = (carburant + réparations) / km parcourus. Une ligne est signalée quand elle dépasse de plus de 10 % la moyenne de la flotte.
          </p>
        </>
      )}

      <EnvoiEmailModal
        isOpen={emailOuvert}
        onClose={() => setEmailOuvert(false)}
        objet={`Rapport de flotte – ${libelle}`}
        corps={data ? resumeTexte(data, libelle, perimetre) : ""}
        onTelechargerPdf={() => exporter("pdf")}
        telechargementEnCours={export_ === "pdf"}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function Indicateurs({ data, loading }: { data?: Synthese; loading: boolean }) {
  const d = data;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard
        title="Coût total"
        value={fcfaCompact(d?.coutTotal)}
        fullValue={fcfa(d?.coutTotal)}
        subtitle="carburant + réparations"
        loading={loading}
      />
      <StatCard
        title="Coût par km"
        value={d?.coutKm != null ? `${nombre(d.coutKm)} F` : "—"}
        subtitle={d?.kmParcourus ? `sur ${km(d.kmParcourus)}` : "aucun km relevé"}
        loading={loading}
      />
      <StatCard
        title="Carburant"
        value={fcfaCompact(d?.coutCarburant)}
        fullValue={fcfa(d?.coutCarburant)}
        subtitle={d?.litresAchetes ? `${litres(d.litresAchetes)} achetés` : undefined}
        loading={loading}
      />
      <StatCard
        title="Réparations"
        value={fcfaCompact(d?.coutReparations)}
        fullValue={fcfa(d?.coutReparations)}
        subtitle={d && d.coutTotal > 0 ? `${nombre((d.coutReparations / d.coutTotal) * 100)} % du coût total` : undefined}
        loading={loading}
      />
      <StatCard title="Km parcourus" value={km(d?.kmParcourus)} subtitle="voyages de la période" loading={loading} />
      <StatCard
        title="Voyages"
        value={nombre(d?.nbVoyages)}
        subtitle={d ? `${nombre(d.nbVoyagesTermines)} clôturé${d.nbVoyagesTermines > 1 ? "s" : ""}` : undefined}
        loading={loading}
      />
      <StatCard
        title="Consommation moyenne"
        value={d?.conso != null ? `${nombre(d.conso, 1)} L` : "—"}
        subtitle="aux 100 km"
        loading={loading}
      />
      <StatCard
        title="Entretiens en retard"
        value={nombre(d?.nbAlertesMaintenance)}
        tone={d && d.nbAlertesMaintenance > 0 ? "danger" : "neutral"}
        subtitle="à date, hors période"
        loading={loading}
      />
    </div>
  );
}

/** Moyenne de flotte du coût/km, calculée sur les seuls camions ayant roulé. */
function moyenneCoutKm(d?: Synthese): number | null {
  if (!d) return null;
  const roulants = d.camions.filter((c) => c.kmParcourus > 0);
  const kmTotal = roulants.reduce((s, c) => s + c.kmParcourus, 0);
  if (kmTotal === 0) return null;
  return roulants.reduce((s, c) => s + c.coutTotal, 0) / kmTotal;
}

function capitaliser(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Texte brut du courriel : lisible dans n'importe quelle messagerie. */
function resumeTexte(d: Synthese, libelle: string, perimetre: string): string {
  const fcfaTexte = (n: number) => fcfa(n).replace(/ | /g, " ");
  const kmTexte = (n: number) => km(n).replace(/ | /g, " ");
  const moyenne = moyenneCoutKm(d);
  const lignes = [
    "Bonjour,",
    "",
    `Voici la synthèse d'exploitation de la flotte pour ${libelle} (${perimetre}).`,
    "",
    `- Coût total : ${fcfaTexte(d.coutTotal)}`,
    `  dont carburant : ${fcfaTexte(d.coutCarburant)}`,
    `  dont réparations : ${fcfaTexte(d.coutReparations)}`,
    `- Kilomètres parcourus : ${kmTexte(d.kmParcourus)}`,
    `- Coût par km : ${d.coutKm != null ? `${nombre(d.coutKm).replace(/ | /g, " ")} F` : "non disponible"}`,
    `- Voyages : ${d.nbVoyages} (${d.nbVoyagesTermines} clôturés)`,
    `- Consommation moyenne : ${d.conso != null ? `${nombre(d.conso, 1)} L/100 km` : "non disponible"}`,
    `- Entretiens en retard à ce jour : ${d.nbAlertesMaintenance}`,
  ];
  const plusCouteux = [...d.camions].filter((c) => c.coutTotal > 0).sort((a, b) => b.coutTotal - a.coutTotal).slice(0, 3);
  if (plusCouteux.length) {
    lignes.push("", "Camions les plus coûteux :");
    plusCouteux.forEach((c, i) => lignes.push(`${i + 1}. ${c.immatriculation} : ${fcfaTexte(c.coutTotal)}`));
  }
  const auDessus = moyenne ? d.camions.filter((c) => c.coutKm !== null && c.coutKm > moyenne * 1.1) : [];
  if (auDessus.length) {
    lignes.push(
      "",
      `Coût par km supérieur de plus de 10 % à la moyenne (${nombre(moyenne).replace(/ | /g, " ")} F/km) : ${auDessus.map((c) => c.immatriculation).join(", ")}.`
    );
  }
  lignes.push("", "Le rapport détaillé est joint au format PDF.", "", "Cordialement,");
  return lignes.join("\n");
}
