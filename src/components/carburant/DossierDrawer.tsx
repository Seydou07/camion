"use client";

import { useState } from "react";
import { AlertTriangle, CircleAlert, FileDown, FileText, Info, Paperclip, Pencil, Plus, Trash2 } from "lucide-react";
import { Badge, Button, ConfirmModal, DetailList, Drawer, EmptyState, Section, SummaryRow, useToast } from "@/components/ui";
import { StatusBadge } from "@/components/common/StatusBadge";
import { api, downloadFile } from "@/lib/api-client";
import { dateCourte, dateHeure, fcfa, km, litres, nombre, pourcent } from "@/lib/format";
import { CARBURANT_STATUTS, nomComplet } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { GRAVITES, LIBELLES_CONTROLE, lienSur, prixLitreEffectif, TYPES_MOUVEMENT, TYPES_REELS } from "./compute";
import { TypeMouvementBadge } from "./TypeMouvementBadge";
import type { Anomalie, DossierRow, MouvementCarburant } from "./types";

interface DossierDrawerProps {
  row: DossierRow | null;
  canEdit: boolean;
  onClose: () => void;
  onAddMouvement: (dossierId: number) => void;
  onEditMouvement: (mouvement: MouvementCarburant) => void;
  onAddRecu: (row: DossierRow, mouvement: MouvementCarburant) => void;
  /** Appelé après une suppression (rafraîchissement des données). */
  onChanged: () => void;
}

export function DossierDrawer({ row, canEdit, onClose, onAddMouvement, onEditMouvement, onAddRecu, onChanged }: DossierDrawerProps) {
  const toast = useToast();
  const [downloading, setDownloading] = useState(false);
  const [aSupprimer, setASupprimer] = useState<MouvementCarburant | null>(null);
  const [suppression, setSuppression] = useState(false);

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

  const supprimer = async () => {
    if (!aSupprimer) return;
    setSuppression(true);
    try {
      await api.delete(`/api/carburant/${d.id}/mouvements/${aSupprimer.id}`);
      toast.success("Mouvement supprimé", aSupprimer.carteCarburantId ? "Le montant a été recrédité sur la carte carburant." : undefined);
      setASupprimer(null);
      onChanged();
    } catch (error) {
      toast.error("Suppression impossible", error instanceof Error ? error.message : undefined);
    } finally {
      setSuppression(false);
    }
  };

  const anomaliesParMouvement = new Map<number, Anomalie[]>();
  for (const a of row.anomalies) {
    if (a.mouvementId === null) continue;
    anomaliesParMouvement.set(a.mouvementId, [...(anomaliesParMouvement.get(a.mouvementId) ?? []), a]);
  }
  // En tête : contrôles du dossier et anomalies graves des pleins (les reçus manquants restent sur chaque ligne).
  const anomaliesDossier = row.anomalies.filter((a) => a.mouvementId === null || (a.gravite === "critique" && a.code !== "RECU_ABSENT"));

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
          <ConfirmModal
            isOpen={!!aSupprimer}
            onClose={() => setASupprimer(null)}
            onConfirm={supprimer}
            loading={suppression}
            title="Supprimer ce mouvement ?"
            confirmLabel="Supprimer le mouvement"
            message={
              aSupprimer ? (
                <>
                  {TYPES_MOUVEMENT[aSupprimer.typeOperation]?.label ?? "Mouvement"} de {fcfa(aSupprimer.montant)} du {dateHeure(aSupprimer.dateOperation)}
                  {aSupprimer.litres ? ` (${litres(aSupprimer.litres)})` : ""}. Les reçus joints sont supprimés, les totaux du dossier et le budget du camion
                  recalculés{aSupprimer.carteCarburantId ? ", et le montant est recrédité sur la carte carburant" : ""}. Cette action est irréversible.
                </>
              ) : null
            }
          />
        </>
      }
    >
      <div className="space-y-7">
        {anomaliesDossier.length > 0 && (
          <ul className="space-y-2" aria-label="Points de contrôle">
            {anomaliesDossier.map((a) => (
              <li
                key={a.id}
                className={cn(
                  "flex gap-3 rounded-lg border px-3 py-2.5 text-[13px]",
                  a.gravite === "critique"
                    ? "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
                    : a.gravite === "attention"
                      ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300"
                      : "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200"
                )}
              >
                {a.gravite === "critique" ? (
                  <CircleAlert className="mt-0.5 size-4 shrink-0" />
                ) : a.gravite === "attention" ? (
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                ) : (
                  <Info className="mt-0.5 size-4 shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="font-medium">{a.titre}</p>
                  <p className="mt-0.5 opacity-90">{a.message}</p>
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
                  onEdit={() => onEditMouvement(m)}
                  onDelete={() => setASupprimer(m)}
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
  onEdit,
  onDelete,
}: {
  mouvement: MouvementCarburant;
  anomalies: Anomalie[];
  canEdit: boolean;
  onAddRecu: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const reel = TYPES_REELS.includes(m.typeOperation);
  const prix = prixLitreEffectif(m);
  const details = [
    m.stationService,
    m.numeroTicket ? `Ticket ${m.numeroTicket}` : null,
    m.litres ? `${litres(m.litres)}${m.typeOperation === "DEPENSE" || m.typeOperation === "COMPLEMENT" ? (m.pleinComplet ? " (plein complet)" : " (partiel)") : ""}` : null,
    prix ? `${nombre(prix)} F/L` : null,
    m.kilometrage ? km(m.kilometrage) : null,
  ].filter(Boolean);
  const sansRecu = reel && m.montant > 0 && (m.recus?.length ?? 0) === 0;
  const alertes = anomalies.filter((a) => a.code !== "RECU_ABSENT");

  return (
    <li className="px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <TypeMouvementBadge type={m.typeOperation} />
            <span className="text-xs text-slate-500 dark:text-slate-400">{dateHeure(m.dateOperation)}</span>
            {sansRecu && <Badge tone="warning">Sans reçu</Badge>}
            {alertes.map((a) => (
              <span key={a.id} title={`${a.titre} : ${a.message}`}>
                <Badge tone={GRAVITES[a.gravite].tone}>{LIBELLES_CONTROLE[a.code]}</Badge>
              </span>
            ))}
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

      {canEdit && (
        <div className="mt-2 flex flex-wrap gap-1">
          {reel && (
            <Button type="button" variant="ghost" size="xs" icon={<Paperclip />} onClick={onAddRecu}>
              Ajouter un reçu
            </Button>
          )}
          <Button type="button" variant="ghost" size="xs" icon={<Pencil />} onClick={onEdit}>
            Modifier
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            icon={<Trash2 />}
            onClick={onDelete}
            className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40"
          >
            Supprimer
          </Button>
        </div>
      )}
    </li>
  );
}
