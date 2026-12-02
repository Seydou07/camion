"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { ArrowLeft, Camera, Pencil, RefreshCw, Route, Trash2 } from "lucide-react";
import { Button, ConfirmModal, EmptyState, PageHeader, Skeleton, Tabs, useToast } from "@/components/ui";
import { StatusBadge } from "@/components/common/StatusBadge";
import { useCanEdit } from "@/hooks/useRole";
import { api } from "@/lib/api-client";
import { fetcher } from "@/lib/fetcher";
import { nombre } from "@/lib/format";
import { CAMION_STATUTS, nomComplet } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { CamionFormModal } from "../CamionFormModal";
import { StatutModal } from "../StatutModal";
import type { CamionDetail, DossierCarburant, Reparation, Voyage } from "../types";
import { marqueModele, statutAffiche } from "../utils";
import { DerniereRealisationModal } from "@/components/maintenance/DerniereRealisationModal";
import { SignalementsCamion } from "@/components/signalements/SignalementsCamion";
import { ChronologieCamion } from "@/components/chronologie/ChronologieCamion";
import { BandeauEcheances } from "./BandeauEcheances";
import { calculerIndicateurs, type AnalyseCarburantCamion } from "./indicateurs";
import { OngletCarburant } from "./OngletCarburant";
import { OngletCompteur } from "./OngletCompteur";
import { OngletDocuments } from "./OngletDocuments";
import { OngletMaintenance } from "./OngletMaintenance";
import { OngletVoyages } from "./OngletVoyages";
import { OngletVueEnsemble } from "./OngletVueEnsemble";

type Onglet =
  | "ensemble"
  | "voyages"
  | "carburant"
  | "maintenance"
  | "compteur"
  | "signalements"
  | "historique"
  | "documents";

const TYPES_PHOTO = ["image/jpeg", "image/png", "image/webp"];

const liste = <T,>(data: unknown): T[] => (Array.isArray(data) ? (data as T[]) : []);
const messageErreur = (e: unknown) => (e instanceof Error ? e.message : e ? "Chargement impossible." : undefined);

export function CamionFiche({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const canEdit = useCanEdit();
  const valide = /^\d+$/.test(id);

  const detail = useSWR<CamionDetail>(valide ? `/api/camions/${id}` : null, fetcher);
  const voyages = useSWR<Voyage[]>(valide ? `/api/voyages?camionId=${id}` : null, fetcher);
  const carburants = useSWR<DossierCarburant[]>(valide ? `/api/carburant?camionId=${id}` : null, fetcher);
  const reparations = useSWR<Reparation[]>(valide ? `/api/reparations?camionId=${id}` : null, fetcher);
  // Même source que l'écran Carburant (consommation par pleins), partagée avec l'onglet Carburant.
  const analyseCarburant = useSWR<{ camions: AnalyseCarburantCamion[] }>(
    valide ? `/api/carburant/analyse?camionId=${id}` : null,
    fetcher
  );

  const [onglet, setOnglet] = useState<Onglet>("ensemble");
  const [edition, setEdition] = useState(false);
  const [changementStatut, setChangementStatut] = useState(false);
  const [suppression, setSuppression] = useState(false);
  const [suppressionEnCours, setSuppressionEnCours] = useState(false);
  const [photoEnvoi, setPhotoEnvoi] = useState(false);
  const [saisieVidange, setSaisieVidange] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);

  const voyagesListe = useMemo(() => liste<Voyage>(voyages.data), [voyages.data]);
  const carburantsListe = useMemo(() => liste<DossierCarburant>(carburants.data), [carburants.data]);
  const reparationsListe = useMemo(() => liste<Reparation>(reparations.data), [reparations.data]);
  const indicateurs = useMemo(
    () => calculerIndicateurs(voyagesListe, carburantsListe, reparationsListe, analyseCarburant.data?.camions?.[0]),
    [voyagesListe, carburantsListe, reparationsListe, analyseCarburant.data]
  );

  const camion = detail.data;
  const voyageEnCours = voyagesListe.some((v) => v.statut === "EN_COURS");
  const enVoyage = useMemo(() => new Set(voyageEnCours && camion ? [camion.id] : []), [voyageEnCours, camion]);

  const rafraichir = () => {
    void detail.mutate();
    void reparations.mutate();
  };

  const supprimer = async () => {
    if (!camion) return;
    setSuppressionEnCours(true);
    try {
      await api.delete(`/api/camions/${camion.id}`);
      toast.success("Camion supprimé", camion.immatriculation);
      router.push("/camions");
    } catch (err) {
      toast.error("Suppression impossible", err instanceof Error ? err.message : undefined);
      setSuppressionEnCours(false);
      setSuppression(false);
    }
  };

  const changerPhoto = async (file: File | undefined) => {
    if (!file || !camion) return;
    if (!TYPES_PHOTO.includes(file.type)) {
      toast.error("Format non pris en charge", "Choisissez une photo JPEG, PNG ou WebP.");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast.error("Photo trop lourde", "8 Mo maximum.");
      return;
    }
    setPhotoEnvoi(true);
    try {
      const form = new FormData();
      form.append("file", file);
      await api.post(`/api/camions/${camion.id}/photo`, form);
      await detail.mutate();
      toast.success("Photo mise à jour");
    } catch (err) {
      toast.error("Photo non enregistrée", err instanceof Error ? err.message : undefined);
    } finally {
      setPhotoEnvoi(false);
    }
  };

  const aHistorique =
    voyagesListe.length + carburantsListe.length + reparationsListe.length > 0 ||
    (camion?.counts.carburants ?? 0) > 0;

  const passerHorsService = async () => {
    if (!camion) return;
    setSuppressionEnCours(true);
    try {
      await api.put(`/api/camions/${camion.id}`, { statut: "hors_service" });
      toast.success("Camion passé hors service", camion.immatriculation);
      await detail.mutate();
    } catch (err) {
      toast.error("Statut non modifié", err instanceof Error ? err.message : undefined);
    } finally {
      setSuppressionEnCours(false);
      setSuppression(false);
    }
  };

  /* ------------------------------ États limites ----------------------------- */
  const retour = (
    <Link
      href="/camions"
      className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
    >
      <ArrowLeft className="size-4" />
      Camions
    </Link>
  );

  if (!valide || detail.error) {
    const introuvable = !valide || /introuvable|non trouvé/i.test(messageErreur(detail.error) ?? "");
    return (
      <div className="space-y-6">
        {retour}
        <EmptyState
          title={introuvable ? "Camion introuvable" : "Impossible de charger le camion"}
          description={introuvable ? "Ce camion n'existe pas ou a été supprimé." : messageErreur(detail.error)}
          action={
            introuvable ? undefined : (
              <Button type="button" variant="secondary" icon={<RefreshCw className="size-4" />} onClick={() => detail.mutate()}>
                Réessayer
              </Button>
            )
          }
        />
      </div>
    );
  }

  if (!camion) {
    return (
      <div className="space-y-6">
        {retour}
        <div className="flex items-center gap-4">
          <Skeleton className="size-16 rounded-xl" />
          <div className="space-y-2">
            <Skeleton className="h-7 w-48" />
            <Skeleton className="h-4 w-64" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-96 rounded-xl" />
      </div>
    );
  }

  const statut = statutAffiche(camion, enVoyage);
  const peutDemarrer = canEdit && statut === "en_service";
  const caracteristiques = [
    marqueModele(camion),
    camion.annee ? String(camion.annee) : null,
    `${nombre(camion.capaciteTonnes, 1)} t`,
  ]
    .filter(Boolean)
    .join(" · ");

  const onglets: { value: Onglet; label: string; count?: number }[] = [
    { value: "ensemble", label: "Vue d'ensemble" },
    { value: "voyages", label: "Voyages", count: voyages.data ? voyagesListe.length : undefined },
    { value: "carburant", label: "Carburant", count: carburants.data ? carburantsListe.length : undefined },
    { value: "maintenance", label: "Maintenance et réparations", count: reparations.data ? reparationsListe.length : undefined },
    { value: "compteur", label: "Compteur" },
    { value: "signalements", label: "Signalements" },
    { value: "historique", label: "Historique" },
    ...(canEdit ? [{ value: "documents" as const, label: "Documents" }] : []),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={retour}
        title={
          <span className="flex items-center gap-4">
            <span className="relative shrink-0">
              {camion.photo ? (
                <a href={camion.photo} target="_blank" rel="noreferrer" title="Voir la photo">
                  {/* eslint-disable-next-line @next/next/no-img-element -- URL Supabase publique */}
                  <img
                    src={camion.photo}
                    alt={`Photo du camion ${camion.immatriculation}`}
                    className="size-14 rounded-xl object-cover ring-1 ring-slate-200 dark:ring-slate-800 sm:size-16"
                  />
                </a>
              ) : (
                <span className="flex size-14 items-center justify-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-400 dark:border-slate-700 sm:size-16">
                  Photo
                </span>
              )}
              {canEdit && (
                <>
                  <button
                    type="button"
                    onClick={() => photoInput.current?.click()}
                    disabled={photoEnvoi}
                    aria-label={camion.photo ? "Changer la photo" : "Ajouter une photo"}
                    title={camion.photo ? "Changer la photo" : "Ajouter une photo"}
                    className={cn(
                      "absolute -bottom-1.5 -right-1.5 flex size-7 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300",
                      photoEnvoi && "opacity-50"
                    )}
                  >
                    <Camera className="size-3.5" />
                  </button>
                  <input
                    ref={photoInput}
                    type="file"
                    accept={TYPES_PHOTO.join(",")}
                    className="sr-only"
                    tabIndex={-1}
                    onChange={(e) => {
                      void changerPhoto(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </>
              )}
            </span>
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>{camion.immatriculation}</span>
                <StatusBadge map={CAMION_STATUTS} value={statut} className="text-xs font-medium tracking-normal" />
              </span>
              <span className="mt-1 block text-sm font-normal tracking-normal text-slate-500 dark:text-slate-400">
                {caracteristiques}
              </span>
            </span>
          </span>
        }
        description={
          camion.chauffeur ? (
            <>
              Chauffeur titulaire : <span className="text-slate-800 dark:text-slate-200">{nomComplet(camion.chauffeur)}</span>
            </>
          ) : (
            "Aucun chauffeur titulaire"
          )
        }
        actions={
          canEdit ? (
            <>
              {peutDemarrer && (
                <Button type="button" icon={<Route className="size-4" />} onClick={() => router.push(`/voyages?nouveau=1&camionId=${id}`)}>
                  Démarrer un voyage
                </Button>
              )}
              <Button type="button" variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEdition(true)}>
                Modifier
              </Button>
              <Button type="button" variant="secondary" icon={<RefreshCw className="size-4" />} onClick={() => setChangementStatut(true)}>
                Changer le statut
              </Button>
              <Button
                type="button"
                variant="ghost"
                icon={<Trash2 className="size-4" />}
                onClick={() => setSuppression(true)}
                className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40"
              >
                Supprimer
              </Button>
            </>
          ) : undefined
        }
      />

      <BandeauEcheances camion={camion} />

      <Tabs tabs={onglets} value={onglet} onChange={setOnglet} />

      {onglet === "ensemble" && (
        <OngletVueEnsemble
          camion={camion}
          indicateurs={indicateurs}
          chargement={voyages.isLoading || carburants.isLoading || reparations.isLoading}
          onSaisirVidange={canEdit && camion.planVidange ? () => setSaisieVidange(true) : undefined}
        />
      )}
      {onglet === "voyages" && (
        <OngletVoyages
          voyages={voyagesListe}
          chargement={voyages.isLoading}
          erreur={messageErreur(voyages.error)}
          peutDemarrer={peutDemarrer}
          onDemarrer={() => router.push("/voyages")}
        />
      )}
      {onglet === "carburant" && (
        <OngletCarburant dossiers={carburantsListe} chargement={carburants.isLoading} erreur={messageErreur(carburants.error)} />
      )}
      {onglet === "maintenance" && (
        <OngletMaintenance
          camion={camion}
          reparations={reparationsListe}
          chargement={reparations.isLoading}
          erreur={messageErreur(reparations.error)}
          canEdit={canEdit}
          onChange={rafraichir}
        />
      )}
      {onglet === "compteur" && (
        <OngletCompteur
          camionId={camion.id}
          immatriculation={camion.immatriculation}
          canEdit={canEdit}
          onChange={() => void detail.mutate()}
        />
      )}
      {onglet === "signalements" && <SignalementsCamion camionId={camion.id} />}
      {onglet === "historique" && <ChronologieCamion camionId={camion.id} />}
      {onglet === "documents" && canEdit && <OngletDocuments camionId={camion.id} immatriculation={camion.immatriculation} />}

      <DerniereRealisationModal
        plan={
          saisieVidange && camion.planVidange
            ? {
                ...camion.planVidange,
                immatriculation: camion.immatriculation,
                kilometrageActuel: camion.kilometrageActuel,
              }
            : null
        }
        onClose={() => setSaisieVidange(false)}
        onSaved={() => {
          setSaisieVidange(false);
          void detail.mutate();
        }}
      />

      {edition && (
        <CamionFormModal
          camion={camion}
          onClose={() => setEdition(false)}
          onSaved={() => {
            setEdition(false);
            void detail.mutate();
          }}
        />
      )}

      {changementStatut && (
        <StatutModal
          camion={camion}
          enVoyage={voyageEnCours}
          onClose={() => setChangementStatut(false)}
          onSaved={() => {
            setChangementStatut(false);
            void detail.mutate();
          }}
        />
      )}

      <ConfirmModal
        isOpen={suppression}
        onClose={() => setSuppression(false)}
        onConfirm={aHistorique ? passerHorsService : supprimer}
        loading={suppressionEnCours}
        variant={aHistorique ? "warning" : "danger"}
        title={aHistorique ? `Suppression impossible pour ${camion.immatriculation}` : `Supprimer le camion ${camion.immatriculation} ?`}
        confirmLabel={aHistorique ? "Passer hors service" : "Supprimer définitivement"}
        message={
          aHistorique ? (
            <>
              Ce camion a un historique ({voyagesListe.length} voyage(s), {carburantsListe.length} dossier(s) carburant,{" "}
              {reparationsListe.length} réparation(s)) qui doit être conservé. Vous pouvez le passer au statut « Hors
              service » : il restera consultable mais ne sera plus proposé pour les voyages.
            </>
          ) : (
            "Le camion et sa fiche seront supprimés. Cette action est irréversible."
          )
        }
      />
    </div>
  );
}
