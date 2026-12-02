"use client";

import { History } from "lucide-react";
import { Button, Card, CardHeader, DetailList, Progress, Skeleton, SummaryRow } from "@/components/ui";
import { cn } from "@/lib/utils";
import { date, dateCourte, fcfa, fcfaCompact, km, litres, nombre, pourcent } from "@/lib/format";
import { nomComplet } from "@/lib/labels";
import { toneText } from "../cells";
import type { CamionDetail } from "../types";
import { budgetPourcent, libelleVidange, valeurRenseignee, vidangeInfo } from "../utils";
import { estPlanActif } from "@/lib/maintenance";
import type { IndicateursCamion } from "./indicateurs";

interface Props {
  camion: CamionDetail;
  indicateurs: IndicateursCamion;
  chargement: boolean;
  /** Ouvre la saisie de la dernière vidange (droits d'écriture). */
  onSaisirVidange?: () => void;
}

function Indicateur({
  label,
  valeur,
  detail,
  title,
  chargement,
}: {
  label: string;
  valeur: string;
  detail?: string;
  title?: string;
  chargement?: boolean;
}) {
  return (
    <div className="min-w-0 rounded-lg bg-slate-50 px-3 py-3 dark:bg-slate-800/50" title={title}>
      <p className="truncate text-xs text-slate-500 dark:text-slate-400">{label}</p>
      {chargement ? (
        <Skeleton className="mt-1.5 h-6 w-20" />
      ) : (
        <p className="tabular mt-1 truncate text-lg font-semibold text-slate-900 dark:text-white">{valeur}</p>
      )}
      {detail && <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">{detail}</p>}
    </div>
  );
}

function Periode({ debut, fin }: { debut: string | null; fin: string | null }) {
  if (!debut && !fin) return null;
  return (
    <span>
      {debut ? `${date(debut)} → ` : "Jusqu'au "}
      {date(fin)}
    </span>
  );
}

export function OngletVueEnsemble({ camion, indicateurs: ind, chargement, onSaisirVidange }: Props) {
  const vidange = vidangeInfo(camion);
  const pct = budgetPourcent(camion.budgetConsomme, camion.dotationAnnuelle);
  const restant = camion.dotationAnnuelle ? camion.dotationAnnuelle - (camion.budgetConsomme || 0) : null;
  const apprentis = camion.chauffeur?.apprentis ?? [];
  const plan = camion.planVidange ?? null;
  const autresPlans = (camion.maintenancesPlanifiees ?? []).filter((m) => estPlanActif(m.statut) && m.id !== plan?.id);
  const autresEnRetard = autresPlans.filter((m) => m.echeance?.statut === "en_retard").length;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <Card>
          <CardHeader title="Indicateurs d'exploitation" description="Depuis l'enregistrement du camion dans l'application" />
          <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 sm:p-5">
            <Indicateur
              label="Distance parcourue"
              valeur={km(ind.kmParcourus)}
              detail="voyages et pleins relevés"
              chargement={chargement}
            />
            <Indicateur
              label="Voyages"
              valeur={nombre(ind.nbVoyages)}
              detail={ind.nbVoyagesEnCours ? `dont ${ind.nbVoyagesEnCours} en cours` : "aucun en cours"}
              chargement={chargement}
            />
            <Indicateur
              label="Consommation moyenne"
              valeur={ind.consommation !== null ? `${nombre(ind.consommation, 1)} L/100 km` : "—"}
              detail={
                ind.sourceConsommation === "pleins"
                  ? `sur ${ind.segments} segment${ind.segments > 1 ? "s" : ""} plein à plein`
                  : ind.sourceConsommation === "voyages"
                    ? `${litres(ind.litresConsommes)} sur les voyages`
                    : "au moins deux pleins complets relevés nécessaires"
              }
              chargement={chargement}
            />
            <Indicateur
              label="Coût carburant"
              valeur={fcfaCompact(ind.coutCarburant)}
              title={fcfa(ind.coutCarburant)}
              detail="dépenses des dossiers"
              chargement={chargement}
            />
            <Indicateur
              label="Coût réparations"
              valeur={fcfaCompact(ind.coutReparations)}
              title={fcfa(ind.coutReparations)}
              detail="interventions engagées"
              chargement={chargement}
            />
            <Indicateur
              label="Coût total par km"
              valeur={ind.coutParKm !== null ? `${nombre(ind.coutParKm)} F/km` : "—"}
              detail={`${fcfaCompact(ind.coutTotal)} au total, péages inclus`}
              title={fcfa(ind.coutTotal)}
              chargement={chargement}
            />
          </div>
        </Card>

        <Card>
          <CardHeader title="Fiche technique" />
          <div className="p-4 sm:p-5">
            <DetailList
              columns={3}
              items={[
                { label: "Marque", value: valeurRenseignee(camion.marque) },
                { label: "Modèle", value: valeurRenseignee(camion.modele) },
                { label: "Année", value: camion.annee },
                { label: "Numéro de châssis", value: camion.numeroChassis && <span className="font-mono text-[13px]">{camion.numeroChassis}</span> },
                { label: "Couleur", value: camion.couleur },
                { label: "Mise en service", value: dateCourte(camion.dateMiseService) },
                { label: "Capacité de charge", value: `${nombre(camion.capaciteTonnes, 1)} t` },
                { label: "Réservoir", value: camion.capaciteReservoir ? `${nombre(camion.capaciteReservoir)} L` : null },
                { label: "Carburant", value: camion.carburant },
                { label: "Boîte de vitesses", value: camion.transmission },
                { label: "Compteur", value: <span className="tabular">{km(camion.kilometrageActuel)}</span> },
                {
                  label: "Chauffeur titulaire",
                  value: camion.chauffeur ? (
                    <span>
                      {nomComplet(camion.chauffeur)}
                      {camion.chauffeur.telephone && (
                        <a
                          href={`tel:${camion.chauffeur.telephone.replace(/\s/g, "")}`}
                          className="block text-xs font-normal text-brand-700 hover:underline dark:text-brand-300"
                        >
                          {camion.chauffeur.telephone}
                        </a>
                      )}
                    </span>
                  ) : null,
                },
                ...(apprentis.length
                  ? [{ label: apprentis.length > 1 ? "Apprentis" : "Apprenti", value: apprentis.map(nomComplet).join(", "), full: true }]
                  : []),
              ]}
            />
          </div>
        </Card>

        <Card>
          <CardHeader title="Pièces administratives" />
          <div className="p-4 sm:p-5">
            <DetailList
              columns={2}
              items={[
                { label: "Assureur", value: camion.compagnieAssurance },
                { label: "Numéro de police", value: camion.numeroPoliceAssurance },
                { label: "Période d'assurance", value: <Periode debut={camion.dateDebutAssurance} fin={camion.echeanceAssurance} /> },
                { label: "Visite technique", value: <Periode debut={camion.dateDebutVisiteTechnique} fin={camion.prochaineVisite} /> },
                { label: "Carte grise", value: camion.dateExpirationCarteGrise ? `Expire le ${date(camion.dateExpirationCarteGrise)}` : "Sans date d'expiration" },
              ]}
            />
          </div>
        </Card>

        {camion.notes && (
          <Card>
            <CardHeader title="Notes" />
            <p className="whitespace-pre-line p-4 text-sm text-slate-700 dark:text-slate-300 sm:p-5">{camion.notes}</p>
          </Card>
        )}
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader title="Budget annuel" description={`Exercice ${new Date().getFullYear()}`} />
          <div className="space-y-4 p-4 sm:p-5">
            {pct === null ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Aucune dotation annuelle. Renseignez-la dans la fiche pour suivre la consommation.
              </p>
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="tabular text-lg font-semibold text-slate-900 dark:text-white">{pourcent(pct)}</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">consommé</span>
                </div>
                <Progress value={pct} />
              </div>
            )}
            <div>
              <SummaryRow label="Dotation" value={fcfa(camion.dotationAnnuelle)} />
              <SummaryRow label="Consommé" value={fcfa(camion.budgetConsomme)} />
              <SummaryRow
                label="Restant"
                value={fcfa(restant)}
                emphasis
                tone={restant !== null && restant < 0 ? "danger" : undefined}
              />
            </div>
            <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
              <SummaryRow label="Carburant cette année" value={fcfa(camion.stats.budgetCarburantConsomme)} />
              <SummaryRow label="Réparations cette année" value={fcfa(camion.stats.budgetMaintenanceConsomme)} />
              <SummaryRow label="Réparations ce mois-ci" value={fcfa(camion.resume.mois.reparationsTotal)} />
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Entretien" description="Selon le plan d'entretien du camion" />
          <div className="p-4 sm:p-5">
            {!plan ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Aucun plan de vidange. Indiquez l&apos;intervalle dans la fiche (Modifier) pour être alerté avant l&apos;échéance.
              </p>
            ) : (
              <>
                <SummaryRow label="Vidange" value={vidange.intervalle ? `Tous les ${vidange.intervalle}` : "Ponctuelle"} />
                <SummaryRow
                  label="Dernière vidange"
                  value={
                    plan.echeance.jamaisRealise
                      ? "Non renseignée"
                      : [plan.kilometrageDernier > 0 ? `à ${km(plan.kilometrageDernier)}` : null, plan.derniereDate ? `le ${dateCourte(plan.derniereDate)}` : null]
                          .filter(Boolean)
                          .join(", ")
                  }
                />
                {vidange.statut !== "a_renseigner" && (
                  <SummaryRow
                    label="Prochaine vidange"
                    value={
                      [vidange.prochaineKm !== null ? `à ${km(vidange.prochaineKm)}` : null, vidange.dateLimite ? `le ${dateCourte(vidange.dateLimite)}` : null]
                        .filter(Boolean)
                        .join(" ou ") || "—"
                    }
                  />
                )}
                {vidange.statut === "a_renseigner" ? (
                  <div className="mt-3 space-y-2">
                    <p className={cn("text-sm font-medium", toneText.warning)}>Dernière vidange à renseigner</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Le compteur dépasse déjà un intervalle : saisissez la dernière vidange connue pour calculer l&apos;échéance.
                    </p>
                    {onSaisirVidange && (
                      <Button type="button" variant="secondary" size="sm" icon={<History />} onClick={onSaisirVidange}>
                        Saisir la dernière vidange
                      </Button>
                    )}
                  </div>
                ) : (
                  <p className={cn("mt-2 text-sm font-medium", toneText[vidange.tone])}>
                    Vidange {libelleVidange(vidange)}
                  </p>
                )}
              </>
            )}
            {autresPlans.length > 0 && (
              <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                <SummaryRow
                  label="Autres entretiens planifiés"
                  value={`${autresPlans.length}${autresEnRetard ? ` dont ${autresEnRetard} en retard` : ""}`}
                  tone={autresEnRetard ? "danger" : undefined}
                />
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
