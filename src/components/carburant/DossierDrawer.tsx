"use client";

import { useState } from "react";
import { AlertTriangle, CircleAlert, FileDown, FileText, Paperclip, Plus } from "lucide-react";
import { Badge, Button, DetailList, Drawer, EmptyState, Section, SummaryRow, useToast } from "@/components/ui";
import { StatusBadge } from "@/components/common/StatusBadge";
import { downloadFile } from "@/lib/api-client";
import { dateCourte, dateHeure, fcfa, km, litres, nombre, pourcent } from "@/lib/format";
import { CARBURANT_STATUTS, nomComplet } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { lienSur, prixLitreEffectif, TYPES_REELS } from "./compute";
import { TypeMouvementBadge } from "./TypeMouvementBadge";
import type { Anomalie, DossierRow, MouvementCarburant } from "./types";

interface DossierDrawerProps {
  row: DossierRow | null;
  canEdit: boolean;
  onClose: () => void;
  onAddMouvement: (dossierId: number) => void;
  onAddRecu: (row: DossierRow, mouvement: MouvementCarburant) => void;
}

export function DossierDrawer({ row, canEdit, onClose, onAddMouvement, onAddRecu }: DossierDrawerProps) {
  const toast = useToast();
  const [downloading, setDownloading] = useState(false);

  if (!row) return null;
  const d = row.dossier;
  const chauffeur = nomComplet(d.chauffeur);

  const telechargerFiche = async () => {
    setDownloading(true);
    try {
      await downloadFile(`/api/carburant/${d.id}/fiche`, `Dossier_Carburant_${d.id}.pdf`);
    } catch (error) {
      toast.error("La fiche n'a pas pu être générée", error instanceof Error ? error.message : undefined);
    } finally {
      setDownloading(false);
    }
  };

  const anomaliesParMouvement = new Map<number, Anomalie[]>();
  for (const a of row.anomalies) {
    if (a.mouvementId === undefined) continue;
    anomaliesParMouvement.set(a.mouvementId, [...(anomaliesParMouvement.get(a.mouvementId) ?? []), a]);
  }
  const anomaliesDossier = row.anomalies.filter((a) => a.mouvementId === undefined || a.type === "prix_litre");

  return (
    <Drawer
      isOpen
      onClose={onClose}
      size="lg"
      title={d.voyage ? `Dossier carburant ${row.reference}` : `Dossier carburant ${row.reference} (hors voyage)`}
      description={[d.camion?.immatriculation, chauffeur || null, `ouvert le ${dateCourte(d.createdAt)}`].filter(Boolean).join(" · ")}
      headerAction={<StatusBadge map={CARBURANT_STATUTS} value={d.statut} />}
      footer={
        <>
          <Button type="button" variant="secondary" icon={<FileDown />} loading={downloading} onClick={telechargerFiche}>
            Télécharger la fiche
          </Button>
          {canEdit && (
            <Button type="button" icon={<Plus />} onClick={() => onAddMouvement(d.id)}>
              Ajouter un mouvement
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-7">
        {anomaliesDossier.length > 0 && (
          <ul className="space-y-2" aria-label="Points de contrôle">
            {anomaliesDossier.map((a) => (
              <li
                key={a.key}
                className={cn(
                  "flex gap-3 rounded-lg border px-3 py-2.5 text-[13px]",
                  a.gravite === "danger"
                    ? "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
                    : "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300"
                )}
              >
                {a.gravite === "danger" ? <CircleAlert className="mt-0.5 size-4 shrink-0" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0" />}
                <div className="min-w-0">
                  <p className="font-medium">{a.titre}</p>
                  <p className="mt-0.5 opacity-90">{a.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        )}

        <Section title="Synthèse financière">
          <div className="rounded-lg border border-slate-200 px-4 py-2 dark:border-slate-800">
            <SummaryRow
              label={row.previsionsAjoutees > 0 && row.previsionInitiale > 0 ? `Prévision (dont ${fcfa(row.previsionsAjoutees)} ajoutés)` : "Prévision"}
              value={row.prevision > 0 ? fcfa(row.prevision) : "Aucune"}
            />
            <SummaryRow label="Dépenses" value={fcfa(row.depenses)} />
            {row.complements > 0 && <SummaryRow label="Compléments" value={fcfa(row.complements)} />}
            {row.ajustements > 0 && <SummaryRow label="Ajustements" value={fcfa(row.ajustements)} />}
            <SummaryRow label="Total réel" value={fcfa(row.reel)} emphasis />
            {row.ecart !== null && (
              <SummaryRow
                label="Écart avec la prévision"
                value={`${row.ecart > 0 ? "+" : ""}${fcfa(row.ecart)} (${row.ecart > 0 ? "+" : ""}${pourcent(row.ecartPct, 1)})`}
                tone={row.ecart > 0 ? "danger" : "success"}
              />
            )}
            <SummaryRow label={`Reçus (${row.nbRecus})`} value={fcfa(row.recus)} />
            <SummaryRow
              label="Non justifié"
              value={fcfa(row.nonJustifie)}
              tone={row.nonJustifie > 1 ? "danger" : row.reel > 0 ? "success" : undefined}
            />
          </div>
        </Section>

        <Section title={d.voyage ? "Voyage" : "Dossier hors voyage"}>
          <DetailList
            items={[
              ...(d.voyage
                ? [
                    { label: "Destination", value: d.voyage.destination },
                    { label: "Type de carburant", value: d.voyage.typeCarburant },
                    { label: "Départ", value: `${dateHeure(d.voyage.dateDebut)} · ${km(d.voyage.kilometrageDepart)}` },
                    {
                      label: "Arrivée",
                      value: d.voyage.dateFin ? `${dateHeure(d.voyage.dateFin)} · ${km(d.voyage.kilometrageArrivee)}` : "Voyage en cours",
                    },
                  ]
                : [{ label: "Camion", value: d.camion ? `${d.camion.immatriculation} · ${d.camion.marque}${d.camion.modele ? ` ${d.camion.modele}` : ""}` : null }]),
              { label: "Distance", value: row.distance ? km(row.distance) : null },
              { label: "Litres", value: row.litres > 0 ? litres(row.litres) : null },
              { label: "Coût au km", value: row.coutKm !== null ? `${nombre(row.coutKm)} F/km` : null },
              { label: "Consommation", value: row.consommation !== null ? `${nombre(row.consommation, 1)} L/100 km` : null },
            ]}
          />
        </Section>

        <Section title={`Mouvements (${d.mouvements.length})`} description="Du plus récent au plus ancien">
          {d.mouvements.length === 0 ? (
            <EmptyState
              icon={<FileText />}
              title="Aucun mouvement"
              description={d.voyage ? "La dépense réelle est enregistrée à la clôture du voyage, ou manuellement ici." : undefined}
            />
          ) : (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {d.mouvements.map((m) => (
                <MouvementItem
                  key={m.id}
                  mouvement={m}
                  anomalies={anomaliesParMouvement.get(m.id) ?? []}
                  canEdit={canEdit}
                  onAddRecu={() => onAddRecu(row, m)}
                />
              ))}
            </ul>
          )}
        </Section>
      </div>
    </Drawer>
  );
}

function MouvementItem({
  mouvement: m,
  anomalies,
  canEdit,
  onAddRecu,
}: {
  mouvement: MouvementCarburant;
  anomalies: Anomalie[];
  canEdit: boolean;
  onAddRecu: () => void;
}) {
  const reel = TYPES_REELS.includes(m.typeOperation);
  const prix = prixLitreEffectif(m);
  const details = [
    m.stationService,
    m.numeroTicket ? `Ticket ${m.numeroTicket}` : null,
    m.litres ? litres(m.litres) : null,
    prix ? `${nombre(prix)} F/L` : null,
    m.kilometrage ? km(m.kilometrage) : null,
  ].filter(Boolean);
  const sansRecu = reel && m.montant > 0 && (m.recus?.length ?? 0) === 0;
  const prixHorsNorme = anomalies.find((a) => a.type === "prix_litre");

  return (
    <li className="px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <TypeMouvementBadge type={m.typeOperation} />
            <span className="text-xs text-slate-500 dark:text-slate-400">{dateHeure(m.dateOperation)}</span>
            {sansRecu && <Badge tone="warning">Sans reçu</Badge>}
            {prixHorsNorme && <Badge tone={prixHorsNorme.gravite}>Prix hors norme</Badge>}
          </div>
          {details.length > 0 && <p className="text-[13px] text-slate-600 dark:text-slate-400">{details.join(" · ")}</p>}
          {m.commentaire && <p className="text-[13px] text-slate-500 dark:text-slate-400">{m.commentaire}</p>}
        </div>
        <span className={cn("tabular shrink-0 text-sm font-semibold", reel ? "text-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400")}>
          {fcfa(m.montant)}
        </span>
      </div>

      {(m.recus?.length ?? 0) > 0 && (
        <ul className="mt-2 space-y-1">
          {m.recus.map((r) => {
            const href = lienSur(r.cheminImage);
            const nom = r.nomFichier || `Reçu n° ${r.id}`;
            return (
              <li key={r.id} className="flex items-center justify-between gap-3 text-[13px]">
                <span className="flex min-w-0 items-center gap-1.5 text-slate-600 dark:text-slate-400">
                  <Paperclip className="size-3.5 shrink-0" />
                  {href ? (
                    <a href={href} target="_blank" rel="noopener noreferrer" className="truncate text-brand-700 hover:underline dark:text-brand-300">
                      {nom}
                    </a>
                  ) : (
                    <span className="truncate">{nom} (lien invalide)</span>
                  )}
                </span>
                <span className="tabular shrink-0 text-slate-600 dark:text-slate-400">{fcfa(r.montantRecu)}</span>
              </li>
            );
          })}
        </ul>
      )}

      {reel && canEdit && (
        <div className="mt-2">
          <Button type="button" variant="ghost" size="xs" icon={<Paperclip />} onClick={onAddRecu}>
            Ajouter un reçu
          </Button>
        </div>
      )}
    </li>
  );
}
