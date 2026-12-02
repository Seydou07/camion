"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import useSWR, { useSWRConfig } from "swr";
import { ArrowLeft, FileText, Flag, Fuel, Paperclip, Trash2, Wrench } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmModal,
  DetailList,
  EmptyState,
  PageHeader,
  Progress,
  SummaryRow,
  useToast,
} from "@/components/ui";
import { StatusBadge } from "@/components/common/StatusBadge";
import MaintenanceFormModal from "@/components/maintenance/MaintenanceFormModal";
import type { CarteCarburantLite } from "@/components/maintenance/types";
import { useCanEdit, useIsAdmin } from "@/hooks/useRole";
import { api } from "@/lib/api-client";
import { fetcher } from "@/lib/fetcher";
import { dateHeure, duree, fcfa, km, litres, nombre, pourcent } from "@/lib/format";
import { VOYAGE_STATUTS, nomComplet } from "@/lib/labels";
import { AjoutTicketCarburantModal } from "./AjoutTicketCarburantModal";
import { ClotureVoyageModal } from "./ClotureVoyageModal";
import { ControlesVoyage } from "./ControlesVoyage";
import { FichePdfModal } from "./FichePdfModal";
import { useAlertes, useVoyage } from "./hooks";
import { Notice } from "./Notice";
import type { CamionOption, DocumentVoyage, MouvementCarburant, ReparationVoyage } from "./types";
import { bilanVoyage, distance, estEnCours, libelleCamion, lienSur, messageErreur } from "./utils";

const LIBELLES_MOUVEMENT: Record<string, string> = {
  DEPENSE: "Plein",
  COMPLEMENT: "Complément",
  AJUSTEMENT: "Ajustement",
  PREVISION: "Prévision",
};

const LIBELLES_ALERTE: Record<string, string> = {
  vidange: "Vidange",
  assurance: "Assurance",
  visite: "Visite technique",
};

function memeInstant(a: string | null | undefined, b: string | null | undefined) {
  return !!a && !!b && new Date(a).getTime() === new Date(b).getTime();
}

export function VoyageDetail({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const canEdit = useCanEdit();
  const isAdmin = useIsAdmin();
  const { mutate: mutateGlobal } = useSWRConfig();
  const { voyage, error, isLoading, mutate } = useVoyage(id);
  const { alertes, mutate: mutateAlertes } = useAlertes();

  const [modal, setModal] = useState<null | "cloture" | "ticket" | "fiche" | "suppression" | "maintenance">(null);
  const [suppression, setSuppression] = useState(false);

  // Panne en route : réparation créée à la clôture (même camion, référence ou date de fin).
  const { data: reparations } = useSWR<ReparationVoyage[]>(
    voyage?.panneEnRoute ? `/api/reparations?camionId=${voyage.camionId}` : null,
    fetcher
  );
  // Tickets de péage : documents rattachés au voyage.
  const { data: documents } = useSWR<DocumentVoyage[]>(
    voyage && !estEnCours(voyage) ? `/api/documents?entiteType=VOYAGE&entiteId=${voyage.id}` : null,
    fetcher
  );

  const alertesCamion = useMemo(
    () => (voyage ? alertes.filter((a) => a.camionId === voyage.camionId) : []),
    [alertes, voyage]
  );
  const vidangeAFaire = canEdit && alertesCamion.some((a) => a.type === "vidange");
  // Chargés seulement si le formulaire de maintenance peut être ouvert.
  const { data: camions } = useSWR<CamionOption[]>(vidangeAFaire ? "/api/camions" : null, fetcher);
  const { data: cartesCarburant } = useSWR<CarteCarburantLite[]>(modal === "maintenance" ? "/api/cartes-carburant" : null, fetcher);

  const panne = useMemo(() => {
    if (!voyage?.panneEnRoute || !Array.isArray(reparations)) return null;
    return (
      reparations.find((r) => r.reference === voyage.numeroVoyage) ??
      reparations.find(
        (r) => memeInstant(r.date, voyage.dateFin) && (r.kilometrage === null || r.kilometrage === voyage.kilometrageArrivee)
      ) ??
      null
    );
  }, [reparations, voyage]);

  const rafraichir = () => {
    mutate();
    mutateGlobal("/api/voyages");
  };

  if (isLoading) return <ChargementFiche />;

  if (error || !voyage) {
    return (
      <div className="space-y-6">
        <RetourVoyages />
        <Card>
          <EmptyState
            title="Voyage introuvable"
            description={error?.message ?? "Ce voyage n'existe pas ou a été supprimé."}
            action={
              <Link href="/voyages" className="text-sm font-medium text-brand-700 hover:underline dark:text-brand-300">
                Retour à la liste des voyages
              </Link>
            }
          />
        </Card>
      </div>
    );
  }

  const enCours = estEnCours(voyage);
  const b = bilanVoyage(voyage);
  const dist = distance(voyage);
  const coutPanne = panne?.cout ?? 0;
  const total = b.totalHorsPanne + coutPanne;
  const peutSupprimer = canEdit && (enCours || isAdmin);
  const mouvements = voyage.carburant?.mouvements ?? [];
  const recusPeage = (documents ?? []).filter((d) => d.type === "recu_peage");
  const camionComplet = camions?.find((c) => c.id === voyage.camionId);
  const budgetRestant =
    voyage.camion?.dotationAnnuelle ? voyage.camion.dotationAnnuelle - (voyage.camion.budgetConsomme ?? 0) : null;

  const supprimer = async () => {
    setSuppression(true);
    try {
      await api.delete(`/api/voyages/${voyage.id}`);
      toast.success(`Voyage ${voyage.numeroVoyage} supprimé`);
      mutateGlobal("/api/voyages");
      router.push("/voyages");
    } catch (e) {
      toast.error("Suppression impossible", messageErreur(e));
      setSuppression(false);
      setModal(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={<RetourVoyages />}
        title={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            Voyage {voyage.numeroVoyage}
            <StatusBadge map={VOYAGE_STATUTS} value={voyage.statut} />
          </span>
        }
        description={`${voyage.destination} · départ le ${dateHeure(voyage.dateDebut)}`}
        actions={
          <>
            {canEdit && enCours && (
              <Button type="button" icon={<Flag />} onClick={() => setModal("cloture")}>
                Clôturer
              </Button>
            )}
            {canEdit && enCours && (
              <Button type="button" variant="secondary" icon={<Fuel />} onClick={() => setModal("ticket")}>
                Ajouter un ticket carburant
              </Button>
            )}
            <Button type="button" variant="secondary" icon={<FileText />} onClick={() => setModal("fiche")}>
              Fiche PDF
            </Button>
            {peutSupprimer && (
              <Button
                type="button"
                variant="ghost"
                icon={<Trash2 />}
                className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40"
                onClick={() => setModal("suppression")}
              >
                Supprimer
              </Button>
            )}
          </>
        }
      />

      {alertesCamion.length > 0 && (
        <div className="space-y-2">
          {alertesCamion.map((a) => (
            <Notice
              key={`${a.type}-${a.message}`}
              tone={a.severity === "critique" ? "danger" : "warning"}
              title={`${LIBELLES_ALERTE[a.type] ?? a.type} · ${voyage.camion?.immatriculation ?? ""}`}
              action={
                a.type === "vidange" && canEdit ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    icon={<Wrench />}
                    onClick={() => setModal("maintenance")}
                  >
                    Enregistrer la vidange
                  </Button>
                ) : undefined
              }
            >
              {a.message}
            </Notice>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title="Trajet et équipage" />
            <div className="p-5">
              <DetailList
                items={[
                  {
                    label: "Camion",
                    value: voyage.camion ? (
                      <Link
                        href={`/camions/${voyage.camionId}`}
                        className="text-brand-700 hover:underline dark:text-brand-300"
                      >
                        {libelleCamion(voyage.camion)}
                      </Link>
                    ) : null,
                  },
                  { label: "Chauffeur", value: nomComplet(voyage.chauffeur) || "Non assigné" },
                  {
                    label: "Apprentis",
                    value: (voyage.apprentis ?? []).map((a) => nomComplet(a)).join(", ") || null,
                    full: true,
                  },
                  { label: "Départ", value: dateHeure(voyage.dateDebut) },
                  { label: "Arrivée", value: voyage.dateFin ? dateHeure(voyage.dateFin) : "En route" },
                  {
                    label: enCours ? "Durée depuis le départ" : "Durée",
                    value: duree(voyage.dateDebut, voyage.dateFin ?? new Date()),
                  },
                  { label: "Type de carburant", value: voyage.typeCarburant },
                  { label: "Compteur au départ", value: <span className="tabular">{km(voyage.kilometrageDepart)}</span> },
                  {
                    label: "Compteur à l'arrivée",
                    value: voyage.kilometrageArrivee !== null ? <span className="tabular">{km(voyage.kilometrageArrivee)}</span> : null,
                  },
                  { label: "Distance parcourue", value: dist !== null ? <span className="tabular">{km(dist)}</span> : null },
                  {
                    label: "Consommation",
                    value:
                      b.consommation !== null ? (
                        <span className="tabular">
                          {nombre(b.consommation, 1)} L/100 km · {litres(b.litres)}
                        </span>
                      ) : null,
                  },
                ]}
              />
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Carburant"
              description={
                mouvements.length > 0
                  ? `${mouvements.length} opération${mouvements.length > 1 ? "s" : ""} sur le dossier carburant`
                  : undefined
              }
              action={
                canEdit && enCours ? (
                  <Button type="button" size="sm" variant="secondary" icon={<Fuel />} onClick={() => setModal("ticket")}>
                    Ajouter
                  </Button>
                ) : undefined
              }
            />
            {mouvements.length === 0 ? (
              <EmptyState
                title="Aucun ticket carburant"
                description={enCours ? "Ajoutez les pleins au fil du voyage, avec la photo du reçu." : undefined}
              />
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {mouvements.map((m) => (
                  <LigneMouvement key={m.id} mouvement={m} />
                ))}
              </ul>
            )}
          </Card>

          <ControlesVoyage voyage={voyage} onChanged={rafraichir} />

          {voyage.panneEnRoute && (
            <Card>
              <CardHeader title="Panne en route" />
              <div className="space-y-4 p-5">
                {panne ? (
                  <>
                    <DetailList
                      items={[
                        { label: "Description", value: panne.description, full: true },
                        { label: "Garage", value: panne.garage },
                        { label: "Coût total", value: <span className="tabular">{fcfa(panne.cout)}</span> },
                        {
                          label: "Main d'œuvre",
                          value: panne.mainOeuvreCout ? <span className="tabular">{fcfa(panne.mainOeuvreCout)}</span> : null,
                        },
                      ]}
                    />
                    {(panne.piecesChangees ?? []).length > 0 && (
                      <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                        <table className="min-w-full text-sm">
                          <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-900/80 dark:text-slate-400">
                            <tr>
                              <th className="px-3 py-2 text-left font-medium">Pièce</th>
                              <th className="px-3 py-2 text-right font-medium">Qté</th>
                              <th className="px-3 py-2 text-right font-medium">Prix unitaire</th>
                              <th className="px-3 py-2 text-right font-medium">Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {(panne.piecesChangees ?? []).map((p) => (
                              <tr key={p.id}>
                                <td className="px-3 py-2 text-slate-800 dark:text-slate-200">{p.nom}</td>
                                <td className="tabular px-3 py-2 text-right">{p.quantite}</td>
                                <td className="tabular whitespace-nowrap px-3 py-2 text-right">{fcfa(p.prixUnitaire)}</td>
                                <td className="tabular whitespace-nowrap px-3 py-2 text-right">{fcfa(p.quantite * p.prixUnitaire)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Une panne a été déclarée à la clôture. Le détail est disponible dans les réparations du camion.
                  </p>
                )}
              </div>
            </Card>
          )}

          {(voyage.observations || voyage.notesRetour) && (
            <Card>
              <CardHeader title="Observations" />
              <div className="p-5">
                <DetailList
                  columns={1}
                  items={[
                    {
                      label: "Observations du voyage",
                      value: voyage.observations ? <span className="whitespace-pre-line font-normal">{voyage.observations}</span> : null,
                    },
                    ...(enCours
                      ? []
                      : [
                          {
                            label: "Notes de retour",
                            value: voyage.notesRetour ? (
                              <span className="whitespace-pre-line font-normal">{voyage.notesRetour}</span>
                            ) : null,
                          },
                        ]),
                  ]}
                />
              </div>
            </Card>
          )}
        </div>

        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader title="Bilan financier" description={enCours ? "Provisoire, jusqu'à la clôture." : undefined} />
            <div className="p-5">
              <SummaryRow label="Prévision carburant" value={b.prevision > 0 ? fcfa(b.prevision) : "—"} />
              <SummaryRow label={`Pleins (${b.nbTickets})`} value={fcfa(b.depenses)} />
              {b.complements !== 0 && <SummaryRow label="Compléments" value={fcfa(b.complements)} />}
              {b.ajustements !== 0 && <SummaryRow label="Ajustements" value={fcfa(b.ajustements)} />}
              <SummaryRow label="Péages" value={fcfa(b.peages)} />
              <SummaryRow label="Autres frais" value={fcfa(b.autres)} />
              {voyage.panneEnRoute && <SummaryRow label="Panne en route" value={panne ? fcfa(coutPanne) : "—"} />}
              <SummaryRow label="Coût total" value={fcfa(total)} emphasis />
              {b.ecartCarburant !== null && (
                <SummaryRow
                  label="Écart carburant / prévision"
                  value={`${b.ecartCarburant > 0 ? "+" : b.ecartCarburant < 0 ? "−" : ""}${fcfa(Math.abs(b.ecartCarburant))}`}
                  tone={b.ecartCarburant > 0 ? "danger" : "success"}
                />
              )}
              {b.prevision > 0 && (
                <div className="mt-4 space-y-1.5">
                  <Progress value={b.carburant} max={b.prevision} />
                  <p className="tabular text-xs text-slate-500 dark:text-slate-400">
                    {pourcent((b.carburant / b.prevision) * 100)} de la prévision carburant consommés
                  </p>
                </div>
              )}
              {budgetRestant !== null && (
                <div className="mt-4 border-t border-slate-200 pt-3 dark:border-slate-800">
                  <SummaryRow
                    label="Budget annuel restant du camion"
                    value={fcfa(budgetRestant)}
                    tone={budgetRestant < 0 ? "danger" : undefined}
                  />
                </div>
              )}
            </div>
          </Card>

          {!enCours && recusPeage.length > 0 && (
            <Card>
              <CardHeader title="Tickets de péage" />
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {recusPeage.map((d) => {
                  const href = lienSur(d.cheminFichier);
                  return (
                    <li key={d.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                      <Paperclip className="size-4 shrink-0 text-slate-400" />
                      {href ? (
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-w-0 truncate text-brand-700 hover:underline dark:text-brand-300"
                        >
                          {d.nomFichier || d.nom}
                        </a>
                      ) : (
                        <span className="min-w-0 truncate">{d.nomFichier || d.nom}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
        </div>
      </div>

      {modal === "cloture" && (
        <ClotureVoyageModal
          voyage={voyage}
          onClose={() => setModal(null)}
          onClosed={() => {
            setModal(null);
            rafraichir();
            mutateAlertes();
          }}
        />
      )}
      {modal === "ticket" && (
        <AjoutTicketCarburantModal
          voyage={voyage}
          onClose={() => setModal(null)}
          onAdded={() => {
            setModal(null);
            rafraichir();
            mutateAlertes();
          }}
        />
      )}
      {modal === "fiche" && (
        <FichePdfModal voyageId={voyage.id} numeroVoyage={voyage.numeroVoyage} onClose={() => setModal(null)} />
      )}
      <ConfirmModal
        isOpen={modal === "suppression"}
        onClose={() => setModal(null)}
        onConfirm={supprimer}
        loading={suppression}
        title={`Supprimer le voyage ${voyage.numeroVoyage} ?`}
        message={
          enCours
            ? "Le voyage et son dossier carburant (tickets et reçus) seront définitivement supprimés. Le camion redeviendra disponible."
            : "Le voyage clôturé, son dossier carburant et les dépenses associées seront définitivement supprimés. Le budget du camion sera recalculé."
        }
        confirmLabel="Supprimer définitivement"
      />
      {modal === "maintenance" && (
        <MaintenanceFormModal
          isOpen
          onClose={() => setModal(null)}
          onSuccess={() => {
            setModal(null);
            toast.success("Vidange enregistrée", "Le compteur de la prochaine vidange repart de zéro.");
            mutateAlertes();
            mutateGlobal("/api/camions");
          }}
          prefill={{
            camionId: voyage.camionId,
            type: "vidange",
            kilometrage: camionComplet?.kilometrageActuel ?? voyage.kilometrageArrivee ?? voyage.kilometrageDepart,
            description: `Vidange signalée pendant le voyage ${voyage.numeroVoyage}`,
          }}
          camions={camions ?? []}
          cartesCarburant={Array.isArray(cartesCarburant) ? cartesCarburant : []}
        />
      )}
    </div>
  );
}

function LigneMouvement({ mouvement: m }: { mouvement: MouvementCarburant }) {
  const recus = m.recus ?? [];
  const details = [m.stationService, m.numeroTicket ? `ticket ${m.numeroTicket}` : null, m.kilometrage ? km(m.kilometrage) : null]
    .filter(Boolean)
    .join(" · ");
  return (
    <li className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <div className="min-w-0 space-y-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-slate-900 dark:text-slate-100">{dateHeure(m.dateOperation)}</span>
          {m.typeOperation !== "DEPENSE" && (
            <Badge tone={m.typeOperation === "PREVISION" ? "neutral" : "info"}>
              {LIBELLES_MOUVEMENT[m.typeOperation] ?? m.typeOperation}
            </Badge>
          )}
        </div>
        {details && <p className="text-[13px] text-slate-600 dark:text-slate-400">{details}</p>}
        {m.commentaire && <p className="text-[13px] text-slate-500 dark:text-slate-400">{m.commentaire}</p>}
        {recus.length > 0 && (
          <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1">
            {recus.map((r, i) => {
              const href = lienSur(r.cheminImage);
              const nom = r.nomFichier || `Reçu ${i + 1}`;
              return href ? (
                <a
                  key={r.id}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex max-w-full items-center gap-1 text-[13px] text-brand-700 hover:underline dark:text-brand-300"
                >
                  <Paperclip className="size-3.5 shrink-0" />
                  <span className="truncate">{nom}</span>
                </a>
              ) : (
                <span key={r.id} className="text-[13px] text-slate-400">
                  {nom}
                </span>
              );
            })}
          </div>
        )}
      </div>
      <div className="tabular shrink-0 text-left sm:text-right">
        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{fcfa(m.montant)}</p>
        {m.litres ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {litres(m.litres)}
            {m.prixLitre ? ` · ${nombre(m.prixLitre)} F/L` : ""}
          </p>
        ) : null}
      </div>
    </li>
  );
}

function RetourVoyages() {
  return (
    <Link
      href="/voyages"
      className="inline-flex items-center gap-1.5 text-[13px] text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
    >
      <ArrowLeft className="size-4" />
      Voyages
    </Link>
  );
}

/** Gabarit statique pendant le chargement (sans animation). */
function ChargementFiche() {
  const bloc = "rounded-md bg-slate-100 dark:bg-slate-800/60";
  return (
    <div className="space-y-6" aria-busy aria-label="Chargement du voyage">
      <div className="space-y-2">
        <div className={`${bloc} h-4 w-20`} />
        <div className={`${bloc} h-7 w-64 max-w-full`} />
        <div className={`${bloc} h-4 w-80 max-w-full`} />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className={`${bloc} h-72 lg:col-span-2`} />
        <div className={`${bloc} h-72`} />
      </div>
    </div>
  );
}
