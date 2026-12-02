"use client";

import { useMemo, useState } from "react";
import {
  Button,
  DetailList,
  Input,
  Modal,
  MultiSelect,
  Section,
  Select,
  Textarea,
  useToast,
  type SelectOption,
} from "@/components/ui";
import { api } from "@/lib/api-client";
import { dateHeure, fcfa, km, toDateTimeLocal } from "@/lib/format";
import { CAMION_STATUTS, CHAUFFEUR_STATUTS, TYPES_CARBURANT, nomComplet, statusOf } from "@/lib/labels";
import { useCamions, useChauffeurs } from "./hooks";
import { HintWarning, Notice } from "./Notice";
import type { CamionOption, ChauffeurOption, Voyage } from "./types";
import { budgetRestantCamion, lireNombre, messageErreur } from "./utils";

const FORM_ID = "voyage-form";

interface VoyageFormModalProps {
  onClose: () => void;
  onCreated: (voyage: Voyage) => void;
  /** Voyages connus, pour signaler camions et personnes déjà en route. */
  voyages: Voyage[];
  /** Camion présélectionné (ouverture depuis la fiche camion). */
  camionInitial?: string;
}

/** Une personne peut partir si elle est active et n'est sur aucun voyage en cours. */
function disponibilite(c: ChauffeurOption, occupees: Map<number, string>) {
  const enVoyage = occupees.get(c.id);
  if (enVoyage) return { disponible: false, texte: `Déjà sur ${enVoyage}` };
  if (c.statut !== "actif") return { disponible: false, texte: statusOf(CHAUFFEUR_STATUTS, c.statut).label };
  return { disponible: true, texte: "" };
}

type Champ = "camionId" | "chauffeurId" | "destination" | "dateDebut" | "kilometrageDepart" | "prevision";

/**
 * Démarrer un voyage. À monter uniquement à l'ouverture : l'état est
 * réinitialisé à chaque ouverture.
 */
export function VoyageFormModal({ onClose, onCreated, voyages, camionInitial }: VoyageFormModalProps) {
  const toast = useToast();
  const { camions, isLoading: camionsLoading } = useCamions();
  const { chauffeurs, isLoading: chauffeursLoading } = useChauffeurs();

  const [camionId, setCamionId] = useState("");
  const [chauffeurId, setChauffeurId] = useState("");
  const [apprentiIds, setApprentiIds] = useState<string[]>([]);
  const [destination, setDestination] = useState("");
  const [dateDebut, setDateDebut] = useState(() => toDateTimeLocal());
  const [kilometrageDepart, setKilometrageDepart] = useState("");
  const [typeCarburant, setTypeCarburant] = useState("");
  const [prevision, setPrevision] = useState("");
  const [observations, setObservations] = useState("");

  // Limite des dates futures, figée à l'ouverture (rendu pur).
  const [limiteFutur] = useState(() => Date.now() + 60 * 60 * 1000);
  const [tentative, setTentative] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [erreurServeur, setErreurServeur] = useState<string | null>(null);

  // Qui est déjà sur la route ? (camion, chauffeur ou apprenti d'un voyage en cours)
  const occupation = useMemo(() => {
    const camionsOccupes = new Map<number, string>();
    const personnesOccupees = new Map<number, string>();
    for (const v of voyages) {
      if (v.statut !== "EN_COURS") continue;
      camionsOccupes.set(v.camionId, v.numeroVoyage);
      if (v.chauffeurId) personnesOccupees.set(v.chauffeurId, v.numeroVoyage);
      for (const a of v.apprentis ?? []) personnesOccupees.set(a.id, v.numeroVoyage);
    }
    for (const c of chauffeurs) {
      const actif = c.voyagesApprenti?.[0];
      if (actif && !personnesOccupees.has(c.id)) personnesOccupees.set(c.id, actif.numeroVoyage);
    }
    return { camionsOccupes, personnesOccupees };
  }, [voyages, chauffeurs]);

  const camion: CamionOption | undefined = camions.find((c) => String(c.id) === camionId);
  const chauffeur: ChauffeurOption | undefined = chauffeurs.find((c) => String(c.id) === chauffeurId);

  const camionOptions = useMemo<SelectOption[]>(() => {
    const indisponible = (c: CamionOption) =>
      occupation.camionsOccupes.has(c.id) || c.statut === "en_panne" || c.statut === "hors_service";
    return [...camions]
      .sort((a, b) => Number(indisponible(a)) - Number(indisponible(b)) || a.immatriculation.localeCompare(b.immatriculation))
      .map((c) => {
        const enVoyage = occupation.camionsOccupes.get(c.id);
        const etat = enVoyage ? `En voyage (${enVoyage})` : statusOf(CAMION_STATUTS, c.statut).label;
        return {
          value: String(c.id),
          label: [c.immatriculation, [c.marque, c.modele].filter(Boolean).join(" ")].filter(Boolean).join(" · "),
          description: `${km(c.kilometrageActuel)} · ${etat}`,
          disabled: indisponible(c),
        };
      });
  }, [camions, occupation]);

  const etatPersonne = (c: ChauffeurOption) => disponibilite(c, occupation.personnesOccupees);

  const chauffeurOptions = useMemo<SelectOption[]>(
    () =>
      chauffeurs
        .filter((c) => !c.estApprenti)
        .map((c) => {
          const etat = disponibilite(c, occupation.personnesOccupees);
          const camionTitulaire = camions.find((cam) => cam.chauffeurId === c.id);
          return {
            value: String(c.id),
            label: nomComplet(c) || c.nom,
            description:
              etat.texte || (camionTitulaire ? `Titulaire de ${camionTitulaire.immatriculation}` : "Disponible"),
            disabled: !etat.disponible,
          };
        }),
    [chauffeurs, camions, occupation]
  );

  const apprentiOptions = useMemo<SelectOption[]>(
    () =>
      chauffeurs
        .filter((c) => c.estApprenti && String(c.id) !== chauffeurId)
        .map((c) => {
          const etat = disponibilite(c, occupation.personnesOccupees);
          const titulaire = chauffeurs.find((t) => t.id === c.titulaireId);
          return {
            value: String(c.id),
            label: nomComplet(c) || c.nom,
            description: etat.texte || (titulaire ? `Apprenti de ${nomComplet(titulaire)}` : undefined),
            disabled: !etat.disponible && !apprentiIds.includes(String(c.id)),
          };
        }),
    [chauffeurs, chauffeurId, occupation, apprentiIds]
  );

  /** Apprentis rattachés au chauffeur et disponibles. */
  const apprentisDuChauffeur = (id: string) => {
    const ch = chauffeurs.find((c) => String(c.id) === id);
    return (ch?.apprentis ?? [])
      .filter((a) => {
        const full = chauffeurs.find((c) => c.id === a.id);
        return full ? etatPersonne(full).disponible : false;
      })
      .map((a) => String(a.id));
  };

  const choisirChauffeur = (id: string) => {
    setChauffeurId(id);
    setApprentiIds((prev) => {
      const sansChauffeur = prev.filter((a) => a !== id);
      return sansChauffeur.length > 0 ? sansChauffeur : apprentisDuChauffeur(id);
    });
  };

  const choisirCamion = (id: string) => {
    setCamionId(id);
    const c = camions.find((cam) => String(cam.id) === id);
    if (!c) return;
    setKilometrageDepart(String(c.kilometrageActuel ?? 0));
    if (c.carburant && (TYPES_CARBURANT as readonly string[]).includes(c.carburant)) setTypeCarburant(c.carburant);
    const titulaire = c.chauffeurId ? chauffeurs.find((ch) => ch.id === c.chauffeurId) : undefined;
    if (titulaire && etatPersonne(titulaire).disponible) choisirChauffeur(String(titulaire.id));
    else if (titulaire) setChauffeurId("");
  };

  // Présélection du camion dès que camions et chauffeurs sont chargés
  // (mise à jour pendant le rendu, motif recommandé par React plutôt qu'un effet).
  const [preselectionFaite, setPreselectionFaite] = useState(!camionInitial);
  if (!preselectionFaite && !camionsLoading && !chauffeursLoading && camions.length > 0) {
    setPreselectionFaite(true);
    if (camions.some((c) => String(c.id) === camionInitial)) choisirCamion(camionInitial!);
  }

  /* ---------------------------- Validation ---------------------------- */
  const kmSaisi = lireNombre(kilometrageDepart);
  const previsionSaisie = lireNombre(prevision);
  const budgetRestant = budgetRestantCamion(camion);

  const erreurs: Partial<Record<Champ, string>> = {};
  if (!camionId) erreurs.camionId = "Choisissez le camion.";
  const titulaireCamion = camion?.chauffeurId ? chauffeurs.find((c) => c.id === camion.chauffeurId) : undefined;
  const titulaireIndisponible = titulaireCamion ? !etatPersonne(titulaireCamion).disponible : false;
  if (camion && !chauffeurId && titulaireIndisponible)
    erreurs.chauffeurId = `Le titulaire (${nomComplet(titulaireCamion)}) n'est pas disponible : choisissez un chauffeur.`;
  if (!destination.trim()) erreurs.destination = "Indiquez la destination ou la mission.";
  if (!dateDebut) erreurs.dateDebut = "Indiquez la date de départ.";
  else if (new Date(dateDebut).getTime() > limiteFutur)
    erreurs.dateDebut = "La date de départ ne peut pas être dans le futur.";
  if (kilometrageDepart.trim() === "") erreurs.kilometrageDepart = "Indiquez le kilométrage de départ.";
  else if (!Number.isInteger(kmSaisi) || kmSaisi < 0) erreurs.kilometrageDepart = "Nombre entier positif attendu.";
  else if (camion && kmSaisi < camion.kilometrageActuel)
    erreurs.kilometrageDepart = `Inférieur au compteur du camion (${km(camion.kilometrageActuel)}).`;
  if (prevision.trim() !== "") {
    if (!Number.isFinite(previsionSaisie) || previsionSaisie < 0) erreurs.prevision = "Montant invalide.";
    else if (budgetRestant !== null && previsionSaisie > budgetRestant)
      erreurs.prevision = `Dépasse le budget restant du camion (${fcfa(budgetRestant)}).`;
  }
  const erreur = (champ: Champ) => (tentative ? erreurs[champ] : undefined);

  const ecartKm = camion && Number.isFinite(kmSaisi) ? kmSaisi - camion.kilometrageActuel : 0;

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setTentative(true);
    setErreurServeur(null);
    if (Object.keys(erreurs).length > 0) return;

    setSubmitting(true);
    try {
      const voyage = await api.post<Voyage>("/api/voyages", {
        camionId: Number(camionId),
        chauffeurId: chauffeurId ? Number(chauffeurId) : null,
        apprentiIds: apprentiIds.map(Number),
        destination: destination.trim(),
        dateDebut: new Date(dateDebut).toISOString(),
        kilometrageDepart: kmSaisi,
        typeCarburant: typeCarburant || null,
        montantPrevisionCarburant: Number.isFinite(previsionSaisie) ? previsionSaisie : 0,
        observations: observations.trim() || null,
      });
      toast.success(`Voyage ${voyage.numeroVoyage} démarré`, `${camion?.immatriculation ?? ""} vers ${voyage.destination}`);
      onCreated(voyage);
    } catch (error) {
      setErreurServeur(messageErreur(error, "Le voyage n'a pas pu être démarré."));
    } finally {
      setSubmitting(false);
    }
  };

  const apprentisNoms = apprentiIds
    .map((id) => nomComplet(chauffeurs.find((c) => String(c.id) === id)))
    .filter(Boolean)
    .join(", ");

  return (
    <Modal
      isOpen
      onClose={onClose}
      preventClose={submitting}
      size="lg"
      title="Nouveau voyage"
      description="Le camion passe en voyage dès l'enregistrement. Les frais réels seront saisis à la clôture."
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={submitting}>
            Démarrer le voyage
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={onSubmit} noValidate className="space-y-6">
        {erreurServeur && <Notice tone="danger" title="Enregistrement impossible">{erreurServeur}</Notice>}

        <Section title="Véhicule et équipage">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Camion *"
              placeholder={camionsLoading ? "Chargement…" : "Choisir un camion"}
              options={camionOptions}
              value={camionId}
              onChange={choisirCamion}
              error={erreur("camionId")}
              hint="Les camions en voyage, en panne ou hors service sont grisés."
              className="sm:col-span-2"
            />
            <Select
              label="Chauffeur"
              placeholder={chauffeursLoading ? "Chargement…" : "Titulaire du camion par défaut"}
              options={chauffeurOptions}
              value={chauffeurId}
              onChange={choisirChauffeur}
              error={erreur("chauffeurId")}
              hint={
                !chauffeurId && titulaireIndisponible
                  ? <HintWarning>Le titulaire n&apos;est pas disponible : choisissez un chauffeur.</HintWarning>
                  : !chauffeurId && camion?.chauffeur
                  ? `Par défaut : ${nomComplet(camion.chauffeur)}`
                  : !chauffeurId && camion
                    ? <HintWarning>Ce camion n&apos;a pas de chauffeur titulaire.</HintWarning>
                    : undefined
              }
            />
            <MultiSelect
              label="Apprentis"
              placeholder="Aucun apprenti"
              emptyMessage="Aucun apprenti enregistré."
              options={apprentiOptions}
              selected={apprentiIds}
              onChange={setApprentiIds}
              hint="Un apprenti déjà sur un voyage en cours ne peut pas être ajouté."
            />
          </div>
        </Section>

        <Section title="Mission">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Input
                label="Destination *"
                placeholder="Ex. Ouagadougou – Bobo-Dioulasso"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                error={erreur("destination")}
                maxLength={200}
              />
            </div>
            <Input
              label="Départ *"
              type="datetime-local"
              value={dateDebut}
              onChange={(e) => setDateDebut(e.target.value)}
              error={erreur("dateDebut")}
            />
            <Input
              label="Kilométrage au départ *"
              inputMode="numeric"
              suffix="km"
              value={kilometrageDepart}
              onChange={(e) => setKilometrageDepart(e.target.value)}
              error={erreur("kilometrageDepart")}
              hint={
                camion ? (
                  ecartKm > 2000 ? (
                    <HintWarning>
                      {km(ecartKm)} de plus que le compteur enregistré ({km(camion.kilometrageActuel)}). Vérifiez la saisie.
                    </HintWarning>
                  ) : (
                    `Compteur enregistré : ${km(camion.kilometrageActuel)}`
                  )
                ) : undefined
              }
            />
          </div>
        </Section>

        <Section title="Carburant">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Type de carburant"
              placeholder="Choisir"
              options={TYPES_CARBURANT.map((t) => ({ value: t, label: t }))}
              value={typeCarburant}
              onChange={setTypeCarburant}
              hint="Sert au calcul des litres à la clôture."
            />
            <Input
              label="Prévision carburant"
              inputMode="decimal"
              suffix="F CFA"
              placeholder="0"
              value={prevision}
              onChange={(e) => setPrevision(e.target.value)}
              error={erreur("prevision")}
              hint={budgetRestant !== null ? `Budget restant du camion : ${fcfa(budgetRestant)}` : "Montant alloué au voyage."}
            />
          </div>
          <Textarea
            label="Observations"
            placeholder="Marchandise, client, consignes particulières"
            value={observations}
            onChange={(e) => setObservations(e.target.value)}
            rows={2}
            maxLength={5000}
          />
        </Section>

        {camion && (
          <Section title="Récapitulatif">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/40">
              <DetailList
                items={[
                  { label: "Camion", value: camion.immatriculation },
                  {
                    label: "Équipage",
                    value:
                      [nomComplet(chauffeur) || nomComplet(camion.chauffeur), apprentisNoms].filter(Boolean).join(" + ") ||
                      "Aucun chauffeur",
                  },
                  { label: "Départ", value: `${dateHeure(dateDebut)} · ${km(kmSaisi)}` },
                  { label: "Destination", value: destination.trim() || null },
                  {
                    label: "Prévision carburant",
                    value: Number.isFinite(previsionSaisie) && previsionSaisie > 0 ? `${fcfa(previsionSaisie)} · ${typeCarburant || "type non précisé"}` : null,
                  },
                ]}
              />
            </div>
          </Section>
        )}
      </form>
    </Modal>
  );
}
