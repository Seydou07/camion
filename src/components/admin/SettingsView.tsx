"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { Button, Card, CardHeader, Input, PageHeader, Skeleton, Switch, useToast } from "@/components/ui";
import { useDarkMode } from "@/contexts/DarkModeContext";
import { useCanEdit } from "@/hooks/useRole";
import { api } from "@/lib/api-client";
import { fcfa, km, nombre } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ParametresMap } from "./types";

/** Paramètres modifiables, alignés sur PARAMETRES_NUMERIQUES de /api/parametres. */
interface ChampParametre {
  cle: string;
  label: string;
  suffix: string;
  min: number;
  max: number;
  /** Valeur appliquée par les API quand la clé n'existe pas encore. */
  defaut?: string;
  hint: (valeur: number | null) => string;
}

interface Groupe {
  titre: string;
  description: string;
  champs: ChampParametre[];
}

const GROUPES: Groupe[] = [
  {
    titre: "Prix du carburant",
    description: "Prix à la pompe utilisés pour calculer le coût réel du carburant à la clôture des voyages.",
    champs: [
      {
        cle: "prix_litre_diesel",
        label: "Diesel",
        suffix: "F / L",
        min: 0,
        max: 100_000,
        hint: (v) => (v ? `100 L de diesel = ${fcfa(v * 100)}` : "Non renseigné : le coût réel ne pourra pas être estimé."),
      },
      {
        cle: "prix_litre_super91",
        label: "Super 91",
        suffix: "F / L",
        min: 0,
        max: 100_000,
        hint: (v) => (v ? `100 L de super = ${fcfa(v * 100)}` : "Non renseigné : le coût réel ne pourra pas être estimé."),
      },
    ],
  },
  {
    titre: "Contrôles carburant",
    description:
      "Seuils des contrôles anti-fraude appliqués à chaque plein (onglet Contrôles du module Carburant). La consommation se calcule d'un plein complet au suivant.",
    champs: [
      {
        cle: "carburant_tolerance_reservoir_pct",
        label: "Tolérance au-delà du réservoir",
        suffix: "%",
        min: 0,
        max: 50,
        defaut: "5",
        hint: (v) => `Un plein de plus de ${nombre(400 * (1 + (v ?? 0) / 100))} L sur un réservoir de 400 L est signalé.`,
      },
      {
        cle: "carburant_double_plein_heures",
        label: "Fenêtre du double plein",
        suffix: "heures",
        min: 0,
        max: 48,
        defaut: "2",
        hint: () => "Pleins rapprochés dont le total dépasse le réservoir. 0 désactive le contrôle.",
      },
      {
        cle: "carburant_conso_hausse_pct",
        label: "Consommation au-dessus de la référence",
        suffix: "%",
        min: 1,
        max: 200,
        defaut: "15",
        hint: (v) => (v ? `Critique au-delà de ${nombre(2 * v)} %. Référence : médiane des 5 derniers segments du camion.` : "Entre 1 et 200 %."),
      },
      {
        cle: "carburant_conso_baisse_pct",
        label: "Consommation en dessous de la référence",
        suffix: "%",
        min: 1,
        max: 90,
        defaut: "30",
        hint: () => "Signale une saisie suspecte : plein oublié ou compteur erroné.",
      },
      {
        cle: "carburant_prix_ecart_pct",
        label: "Écart toléré sur le prix au litre",
        suffix: "%",
        min: 0,
        max: 100,
        defaut: "5",
        hint: () => "Par rapport aux prix de référence ci-dessus.",
      },
      {
        cle: "carburant_depassement_prevision_pct",
        label: "Dépassement toléré de la prévision",
        suffix: "%",
        min: 0,
        max: 200,
        defaut: "10",
        hint: () => "Dépenses carburant d'un voyage comparées à sa prévision.",
      },
      {
        cle: "carburant_coherence_montant_pct",
        label: "Écart litres × prix / montant",
        suffix: "%",
        min: 0,
        max: 50,
        defaut: "2",
        hint: () => "Au-delà, la saisie d'un plein est refusée.",
      },
      {
        cle: "carburant_conso_reference_defaut",
        label: "Consommation de référence par défaut",
        suffix: "L/100 km",
        min: 0,
        max: 150,
        defaut: "0",
        hint: (v) => (v ? "Utilisée tant qu'un camion n'a pas deux segments de plein à plein." : "0 : aucun contrôle de consommation sans historique."),
      },
    ],
  },
  {
    titre: "Seuils d'alerte",
    description: "Déclenchent les alertes du tableau de bord et des fiches camions.",
    champs: [
      {
        cle: "alerts_assurance_jours",
        label: "Assurance : alerter avant l'échéance",
        suffix: "jours",
        min: 1,
        max: 365,
        defaut: "30",
        hint: (v) => (v ? `Alerte haute à ${Math.ceil(v / 2)} jours, critique à l'échéance.` : "Entre 1 et 365 jours."),
      },
      {
        cle: "alerts_visite_jours",
        label: "Visite technique : alerter avant l'échéance",
        suffix: "jours",
        min: 1,
        max: 365,
        defaut: "30",
        hint: () => "Entre 1 et 365 jours.",
      },
      {
        cle: "alerts_vidange_km",
        label: "Intervalle de vidange par défaut",
        suffix: "km",
        min: 1,
        max: 1_000_000,
        defaut: "1000",
        hint: (v) =>
          v
            ? `Pour les camions sans fréquence propre. Alerte à ${km(Math.ceil(v * 0.2))} de l'échéance.`
            : "Appliqué aux camions sans fréquence de vidange propre.",
      },
    ],
  },
  {
    titre: "Budget",
    description: "Enveloppe annuelle de la flotte, utilisée par les rapports.",
    champs: [
      {
        cle: "budget_annuel_global",
        label: "Budget annuel de la flotte",
        suffix: "F CFA",
        min: 0,
        max: 1e13,
        hint: (v) => (v ? `Soit ${fcfa(v / 12)} par mois.` : "Non renseigné."),
      },
    ],
  },
];

const CHAMPS = GROUPES.flatMap((g) => g.champs);

function lireNombre(texte: string): number | null {
  const t = texte.replace(/\s/g, "").replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function erreurChamp(champ: ChampParametre, texte: string): string | undefined {
  if (!texte.trim()) return "Valeur obligatoire.";
  const n = lireNombre(texte);
  if (n === null) return "Nombre attendu.";
  if (n < champ.min || n > champ.max) return `Entre ${nombre(champ.min)} et ${nombre(champ.max)}.`;
  return undefined;
}

export function SettingsView() {
  const toast = useToast();
  const canEdit = useCanEdit();
  const { darkMode, setDarkMode } = useDarkMode();
  const { data, error, isLoading, mutate } = useSWR<ParametresMap>("/api/parametres", fetcherParametres);

  // Saisies en cours, superposées aux valeurs enregistrées.
  const [saisies, setSaisies] = useState<Record<string, string>>({});
  const [envoi, setEnvoi] = useState(false);

  const enregistrees = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of CHAMPS) map[c.cle] = data?.[c.cle] ?? c.defaut ?? "";
    return map;
  }, [data]);

  const valeur = (cle: string) => saisies[cle] ?? enregistrees[cle] ?? "";
  const modifiees = CHAMPS.filter((c) => saisies[c.cle] !== undefined && saisies[c.cle].trim() !== enregistrees[c.cle]);
  const erreurs = Object.fromEntries(modifiees.map((c) => [c.cle, erreurChamp(c, saisies[c.cle])]).filter(([, e]) => e));

  async function enregistrer(event: React.FormEvent) {
    event.preventDefault();
    if (modifiees.length === 0 || Object.keys(erreurs).length > 0) return;
    setEnvoi(true);
    try {
      const corps = Object.fromEntries(modifiees.map((c) => [c.cle, String(lireNombre(saisies[c.cle]))]));
      await api.put("/api/parametres", corps);
      await mutate();
      setSaisies({});
      toast.success("Paramètres enregistrés", `${modifiees.length} valeur${modifiees.length > 1 ? "s" : ""} mise${modifiees.length > 1 ? "s" : ""} à jour.`);
    } catch (err) {
      toast.error("Enregistrement impossible", err instanceof Error ? err.message : undefined);
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <form onSubmit={enregistrer} noValidate className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Paramètres"
        description={canEdit ? "Valeurs de référence communes à toute la flotte." : "Consultation seule : seuls les gestionnaires et administrateurs peuvent modifier ces valeurs."}
      />

      {error && (
        <Card className="border-red-200 px-5 py-4 text-sm text-red-700 dark:border-red-900 dark:text-red-400">
          Impossible de charger les paramètres. {error instanceof Error ? error.message : ""}
        </Card>
      )}

      {GROUPES.map((groupe) => (
        <Card key={groupe.titre}>
          <CardHeader title={groupe.titre} description={groupe.description} />
          <div className={cn("grid grid-cols-1 gap-5 p-5", groupe.champs.length > 1 && "sm:grid-cols-2")}>
            {groupe.champs.map((champ) =>
              isLoading ? (
                <div key={champ.cle} className="space-y-2">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-9 w-full" />
                </div>
              ) : (
                <Input
                  key={champ.cle}
                  label={champ.label}
                  inputMode="decimal"
                  suffix={champ.suffix}
                  value={valeur(champ.cle)}
                  disabled={!canEdit || envoi}
                  onChange={(e) => setSaisies((s) => ({ ...s, [champ.cle]: e.target.value }))}
                  error={erreurs[champ.cle]}
                  hint={champ.hint(lireNombre(valeur(champ.cle)))}
                  className="tabular"
                />
              )
            )}
          </div>
        </Card>
      ))}

      <Card>
        <CardHeader title="Affichage" description="Préférence propre à cet appareil, appliquée immédiatement." />
        <div className="p-5">
          <Switch
            checked={darkMode}
            onChange={setDarkMode}
            label="Thème sombre"
            description="Plus confortable la nuit."
          />
        </div>
      </Card>

      {canEdit && (
        <div className="sticky bottom-0 z-10 -mx-4 border-t border-slate-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-slate-800 dark:bg-slate-900 sm:mx-0 sm:rounded-xl sm:border">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[13px] text-slate-500 dark:text-slate-400">
              {modifiees.length === 0
                ? "Aucune modification en attente."
                : `${modifiees.length} modification${modifiees.length > 1 ? "s" : ""} non enregistrée${modifiees.length > 1 ? "s" : ""}.`}
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button
                type="button"
                variant="secondary"
                disabled={modifiees.length === 0 || envoi}
                onClick={() => {
                  setSaisies({});
                }}
              >
                Annuler les modifications
              </Button>
              <Button type="submit" loading={envoi} disabled={modifiees.length === 0 || isLoading}>
                Enregistrer
              </Button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}

/** GET /api/parametres renvoie un objet clé → valeur. */
async function fetcherParametres(url: string): Promise<ParametresMap> {
  return api.get<ParametresMap>(url);
}
