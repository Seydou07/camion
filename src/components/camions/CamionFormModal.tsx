"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { Button, Divider, FileDrop, Input, Modal, Section, Select, Textarea, useToast, type PendingFile } from "@/components/ui";
import { api } from "@/lib/api-client";
import { fetcher } from "@/lib/fetcher";
import { km, toDateInput } from "@/lib/format";
import { TYPES_CARBURANT, nomComplet } from "@/lib/labels";
import { useIsAdmin } from "@/hooks/useRole";
import type { CamionBase, CamionFormErrors, CamionFormValues, CamionStatut, ChauffeurLite } from "./types";
import { STATUTS_MODIFIABLES, TRANSMISSIONS, normaliserImmatriculation, parseNombre, valeurRenseignee } from "./utils";

const FORM_ID = "camion-form";
const TYPES_PHOTO = ["image/jpeg", "image/png", "image/webp"];
const PHOTO_MAX = 8 * 1024 * 1024;
/** L'API refuse les dates antérieures à 1990 (`optDate` / `reqDate`). */
const ANNEE_MIN_DATE = 1990;

interface CamionFormModalProps {
  /** Camion à modifier ; absent pour une création. */
  camion?: (CamionBase & { chauffeur?: ChauffeurLite | null }) | null;
  onClose: () => void;
  /** Appelé après l'enregistrement, avec l'identifiant du camion. */
  onSaved: (id: number) => void;
}

function valeursInitiales(c?: CamionBase | null): CamionFormValues {
  const str = (v: number | string | null | undefined) => (v === null || v === undefined ? "" : String(v));
  // La vidange est éditée dans le plan d'entretien (source unique).
  const plan = c?.planVidange ?? null;
  return {
    immatriculation: c?.immatriculation ?? "",
    // Les valeurs de remplissage (« Non spécifié ») sont présentées comme vides.
    marque: valeurRenseignee(c?.marque) ?? "",
    modele: valeurRenseignee(c?.modele) ?? "",
    annee: str(c?.annee),
    numeroChassis: c?.numeroChassis ?? "",
    couleur: c?.couleur ?? "",
    chauffeurId: str(c?.chauffeurId),
    statut: STATUTS_MODIFIABLES.some((s) => s.value === c?.statut) ? (c?.statut as CamionStatut) : "en_service",
    capaciteTonnes: str(c?.capaciteTonnes),
    carburant: c?.carburant ?? "Diesel",
    capaciteReservoir: str(c?.capaciteReservoir),
    transmission: c?.transmission ?? "Manuelle",
    dateMiseService: c ? toDateInput(c.dateMiseService) : toDateInput(new Date()),
    kilometrageActuel: c ? str(c.kilometrageActuel) : "",
    compagnieAssurance: c?.compagnieAssurance ?? "",
    numeroPoliceAssurance: c?.numeroPoliceAssurance ?? "",
    dateDebutAssurance: toDateInput(c?.dateDebutAssurance),
    echeanceAssurance: toDateInput(c?.echeanceAssurance),
    dateDebutVisiteTechnique: toDateInput(c?.dateDebutVisiteTechnique),
    prochaineVisite: toDateInput(c?.prochaineVisite),
    dateExpirationCarteGrise: toDateInput(c?.dateExpirationCarteGrise),
    frequenceVidange: str(plan ? plan.frequenceKilometrage : c?.frequenceVidange),
    frequenceVidangeJours: str(plan?.frequenceJours),
    dernierKilometrageVidange: plan && plan.kilometrageDernier > 0 ? String(plan.kilometrageDernier) : "",
    dateDerniereVidange: toDateInput(plan?.derniereDate),
    dotationAnnuelle: str(c?.dotationAnnuelle),
    notes: c?.notes ?? "",
  };
}

function valider(v: CamionFormValues, camion: CamionBase | null | undefined, isAdmin: boolean): CamionFormErrors {
  const e: CamionFormErrors = {};
  const anneeCourante = new Date().getFullYear();

  const immat = normaliserImmatriculation(v.immatriculation);
  if (!immat) e.immatriculation = "L'immatriculation est obligatoire.";
  else if (immat.length < 4) e.immatriculation = "Immatriculation trop courte.";
  else if (immat.length > 30) e.immatriculation = "30 caractères maximum.";
  else if (!/^[A-Z0-9 -]+$/.test(immat)) e.immatriculation = "Lettres, chiffres, espaces et tirets uniquement.";

  // Une fiche importée sans marque (« Non spécifié ») reste modifiable sans la renseigner.
  if (!v.marque.trim() && (!camion || valeurRenseignee(camion.marque))) e.marque = "La marque est obligatoire.";

  const annee = parseNombre(v.annee);
  if (annee !== null && (!Number.isInteger(annee) || annee < 1950 || annee > anneeCourante + 1))
    e.annee = `Année entre 1950 et ${anneeCourante + 1}.`;

  const capacite = parseNombre(v.capaciteTonnes);
  if (capacite === null) e.capaciteTonnes = "La capacité est obligatoire.";
  else if (Number.isNaN(capacite) || capacite <= 0 || capacite > 200) e.capaciteTonnes = "Entre 0 et 200 tonnes.";

  const reservoir = parseNombre(v.capaciteReservoir);
  if (reservoir !== null && (!Number.isInteger(reservoir) || reservoir < 0 || reservoir > 5000))
    e.capaciteReservoir = "Nombre entier entre 0 et 5 000 L.";

  if (!v.dateMiseService) e.dateMiseService = "La date de mise en service est obligatoire.";
  else {
    const d = new Date(v.dateMiseService);
    if (d.getFullYear() < ANNEE_MIN_DATE) e.dateMiseService = `Date antérieure à ${ANNEE_MIN_DATE} non acceptée.`;
    else if (d.getTime() > Date.now()) e.dateMiseService = "La date ne peut pas être dans le futur.";
    else if (annee !== null && !e.annee && d.getFullYear() < annee)
      e.dateMiseService = "Antérieure à l'année de fabrication.";
  }

  const kmActuel = parseNombre(v.kilometrageActuel);
  if (!camion && kmActuel === null) e.kilometrageActuel = "Indiquez le kilométrage au compteur.";
  else if (kmActuel !== null && (Number.isNaN(kmActuel) || !Number.isInteger(kmActuel) || kmActuel < 0))
    e.kilometrageActuel = "Nombre entier positif.";
  else if (camion && kmActuel !== null && kmActuel < camion.kilometrageActuel && !isAdmin)
    e.kilometrageActuel = `Le compteur ne peut pas reculer (actuel : ${km(camion.kilometrageActuel)}).`;

  const freq = parseNombre(v.frequenceVidange);
  if (freq !== null && (!Number.isInteger(freq) || freq < 1 || freq > 200000))
    e.frequenceVidange = "Nombre entier entre 1 et 200 000 km.";

  const jours = parseNombre(v.frequenceVidangeJours);
  if (jours !== null && (!Number.isInteger(jours) || jours < 1 || jours > 3650))
    e.frequenceVidangeJours = "Nombre entier de jours (1 à 3 650).";

  const derniere = parseNombre(v.dernierKilometrageVidange);
  const compteur = kmActuel ?? camion?.kilometrageActuel ?? null;
  if (derniere !== null) {
    if (!Number.isInteger(derniere) || derniere < 0) e.dernierKilometrageVidange = "Nombre entier positif.";
    else if (compteur !== null && !Number.isNaN(compteur) && derniere > compteur)
      e.dernierKilometrageVidange = "Supérieur au kilométrage au compteur.";
  }
  if (v.dateDerniereVidange && new Date(v.dateDerniereVidange).getTime() > Date.now())
    e.dateDerniereVidange = "La date ne peut pas être dans le futur.";

  const dotation = parseNombre(v.dotationAnnuelle);
  if (dotation !== null && (Number.isNaN(dotation) || dotation < 0)) e.dotationAnnuelle = "Montant positif attendu.";

  const verifierPeriode = (debut: keyof CamionFormValues, fin: keyof CamionFormValues) => {
    for (const k of [debut, fin]) {
      if (v[k] && new Date(v[k]).getFullYear() < ANNEE_MIN_DATE) e[k] = `Date antérieure à ${ANNEE_MIN_DATE} non acceptée.`;
    }
    if (v[debut] && v[fin] && !e[fin] && new Date(v[fin]) <= new Date(v[debut]))
      e[fin] = "La date de fin doit suivre la date de début.";
  };
  verifierPeriode("dateDebutAssurance", "echeanceAssurance");
  verifierPeriode("dateDebutVisiteTechnique", "prochaineVisite");
  if (v.dateExpirationCarteGrise && new Date(v.dateExpirationCarteGrise).getFullYear() < ANNEE_MIN_DATE)
    e.dateExpirationCarteGrise = `Date antérieure à ${ANNEE_MIN_DATE} non acceptée.`;

  return e;
}

export function CamionFormModal({ camion, onClose, onSaved }: CamionFormModalProps) {
  const toast = useToast();
  const isAdmin = useIsAdmin();
  const edition = !!camion;
  const [values, setValues] = useState<CamionFormValues>(() => valeursInitiales(camion));
  const [errors, setErrors] = useState<CamionFormErrors>({});
  const [photo, setPhoto] = useState<PendingFile[]>([]);
  const [photoError, setPhotoError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);
  const [motifCorrection, setMotifCorrection] = useState("");
  const kmFormulaire = parseNombre(values.kilometrageActuel);
  const baisseCompteur =
    !!camion && isAdmin && kmFormulaire !== null && !Number.isNaN(kmFormulaire) && kmFormulaire < camion.kilometrageActuel;

  const { data: chauffeursData } = useSWR<ChauffeurLite[]>("/api/chauffeurs", fetcher);

  const chauffeurOptions = useMemo(() => {
    const liste = (Array.isArray(chauffeursData) ? chauffeursData : []).filter(
      (c) => !c.estApprenti && (c.statut === undefined || c.statut === "actif" || c.id === camion?.chauffeurId)
    );
    return [
      { value: "", label: "Aucun chauffeur titulaire" },
      ...liste.map((c) => {
        const autreCamion = c.camion && c.camion.id !== camion?.id ? c.camion : null;
        return {
          value: String(c.id),
          label: nomComplet(c) || c.nom,
          description: autreCamion ? `Titulaire de ${autreCamion.immatriculation}, sera réaffecté` : c.telephone ?? undefined,
        };
      }),
    ];
  }, [chauffeursData, camion]);

  const set = <K extends keyof CamionFormValues>(key: K, value: CamionFormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const bind = (key: keyof CamionFormValues) => ({
    value: values[key],
    error: errors[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(key, e.target.value),
  });

  const ajouterPhoto = (files: PendingFile[]) => {
    const f = files[0];
    if (!f) return;
    if (!TYPES_PHOTO.includes(f.file.type)) {
      setPhotoError("Format accepté : JPEG, PNG ou WebP.");
      return;
    }
    if (f.file.size > PHOTO_MAX) {
      setPhotoError("La photo dépasse 8 Mo.");
      return;
    }
    photo.forEach((p) => URL.revokeObjectURL(p.preview));
    setPhotoError(undefined);
    setPhoto([f]);
  };

  const construirePayload = () => {
    const num = (s: string) => parseNombre(s);
    const payload: Record<string, unknown> = {
      immatriculation: normaliserImmatriculation(values.immatriculation),
      // Marque obligatoire côté API : une valeur de remplissage existante est conservée.
      marque: values.marque.trim() || camion?.marque || "",
      modele: values.modele.trim() || (camion && !valeurRenseignee(camion.modele) ? camion.modele ?? "" : ""),
      annee: num(values.annee),
      numeroChassis: values.numeroChassis.trim().toUpperCase(),
      couleur: values.couleur.trim(),
      chauffeurId: values.chauffeurId ? Number(values.chauffeurId) : null,
      statut: values.statut,
      capaciteTonnes: num(values.capaciteTonnes),
      carburant: values.carburant,
      capaciteReservoir: num(values.capaciteReservoir),
      transmission: values.transmission,
      dateMiseService: values.dateMiseService,
      compagnieAssurance: values.compagnieAssurance.trim(),
      numeroPoliceAssurance: values.numeroPoliceAssurance.trim(),
      dateDebutAssurance: values.dateDebutAssurance || null,
      echeanceAssurance: values.echeanceAssurance || null,
      dateDebutVisiteTechnique: values.dateDebutVisiteTechnique || null,
      prochaineVisite: values.prochaineVisite || null,
      dateExpirationCarteGrise: values.dateExpirationCarteGrise || null,
      frequenceVidange: num(values.frequenceVidange),
      frequenceVidangeJours: num(values.frequenceVidangeJours),
      dotationAnnuelle: num(values.dotationAnnuelle),
      notes: values.notes.trim(),
    };
    const kmSaisi = num(values.kilometrageActuel);
    if (!camion) {
      payload.kilometrageActuel = kmSaisi ?? 0;
      payload.dernierKilometrageVidange = num(values.dernierKilometrageVidange);
      payload.dateDerniereVidange = values.dateDerniereVidange || null;
    } else {
      if (kmSaisi !== null && kmSaisi !== camion.kilometrageActuel) {
        payload.kilometrageActuel = kmSaisi;
        if (kmSaisi < camion.kilometrageActuel) payload.motifCorrection = motifCorrection.trim() || null;
      }
      // Dernière vidange : envoyée seulement si modifiée (sinon une réalisation récente serait écrasée).
      const initiales = valeursInitiales(camion);
      if (values.dernierKilometrageVidange !== initiales.dernierKilometrageVidange)
        payload.dernierKilometrageVidange = num(values.dernierKilometrageVidange);
      if (values.dateDerniereVidange !== initiales.dateDerniereVidange)
        payload.dateDerniereVidange = values.dateDerniereVidange || null;
    }
    return payload;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const found = valider(values, camion, isAdmin);
    if (baisseCompteur && !motifCorrection.trim()) {
      setErrors({ ...found, kilometrageActuel: "Indiquez le motif de la correction ci-dessous." });
      toast.error("Formulaire incomplet", "Le motif de la correction du compteur est obligatoire.");
      return;
    }
    if (Object.values(found).some(Boolean)) {
      setErrors(found);
      toast.error("Formulaire incomplet", "Corrigez les champs signalés en rouge.");
      return;
    }

    setSubmitting(true);
    let id: number;
    try {
      const payload = construirePayload();
      const saved = camion
        ? await api.put<{ id: number }>(`/api/camions/${camion.id}`, payload)
        : await api.post<{ id: number }>("/api/camions", payload);
      id = saved.id;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Enregistrement impossible.";
      if (/immatriculation/i.test(message)) setErrors((prev) => ({ ...prev, immatriculation: message }));
      toast.error(edition ? "Modification non enregistrée" : "Camion non créé", message);
      setSubmitting(false);
      return;
    }

    if (photo[0]) {
      try {
        const form = new FormData();
        form.append("file", photo[0].file);
        await api.post(`/api/camions/${id}/photo`, form);
      } catch (err) {
        toast.error(
          "Photo non enregistrée",
          `${err instanceof Error ? err.message : "Erreur inconnue."} Les autres informations sont enregistrées.`
        );
      }
    }

    toast.success(edition ? "Camion modifié" : "Camion ajouté", normaliserImmatriculation(values.immatriculation));
    setSubmitting(false);
    onSaved(id);
  };

  const grid = "grid grid-cols-1 gap-4 sm:grid-cols-2";

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="lg"
      preventClose={submitting}
      title={edition ? `Modifier le camion ${camion.immatriculation}` : "Ajouter un camion"}
      description={
        edition
          ? "Les modifications sont enregistrées dans l'historique."
          : "Les champs marqués d'un astérisque sont obligatoires."
      }
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={submitting}>
            {edition ? "Enregistrer les modifications" : "Ajouter le camion"}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={handleSubmit} noValidate className="space-y-6">
        <Section title="Identification">
          <div className={grid}>
            <Input
              label="Immatriculation *"
              placeholder="11 GN 1234"
              autoComplete="off"
              {...bind("immatriculation")}
              onChange={(e) => set("immatriculation", e.target.value.toUpperCase())}
              onBlur={() => set("immatriculation", normaliserImmatriculation(values.immatriculation))}
            />
            <Input label="Marque *" placeholder="Mercedes, Renault, Sinotruk…" {...bind("marque")} />
            <Input label="Modèle" placeholder="Actros 3341" {...bind("modele")} />
            <Input label="Année de fabrication" inputMode="numeric" placeholder="2018" {...bind("annee")} />
            <Input label="Numéro de châssis (VIN)" autoComplete="off" {...bind("numeroChassis")} />
            <Input label="Couleur" {...bind("couleur")} />
            <Select
              label="Chauffeur titulaire"
              options={chauffeurOptions}
              value={values.chauffeurId}
              onChange={(v) => set("chauffeurId", v)}
              placeholder="Aucun chauffeur titulaire"
            />
            <Select
              label="Statut"
              options={STATUTS_MODIFIABLES.map((s) => ({ value: s.value, label: s.label, description: s.description }))}
              value={values.statut}
              onChange={(v) => set("statut", v as CamionStatut)}
              hint="« En voyage » s'affiche automatiquement pendant un voyage."
            />
          </div>
        </Section>

        <Divider />

        <Section title="Caractéristiques">
          <div className={grid}>
            <Input label="Capacité de charge *" inputMode="decimal" suffix="t" {...bind("capaciteTonnes")} />
            <Input label="Capacité du réservoir" inputMode="numeric" suffix="L" {...bind("capaciteReservoir")} />
            <Select
              label="Carburant"
              options={TYPES_CARBURANT.map((t) => ({ value: t, label: t }))}
              value={values.carburant}
              onChange={(v) => set("carburant", v)}
            />
            <Select
              label="Boîte de vitesses"
              options={TRANSMISSIONS.map((t) => ({ value: t, label: t }))}
              value={values.transmission}
              onChange={(v) => set("transmission", v)}
            />
            <Input label="Mise en service *" type="date" {...bind("dateMiseService")} />
            <Input
              label={edition ? "Kilométrage au compteur" : "Kilométrage au compteur *"}
              inputMode="numeric"
              suffix="km"
              hint={
                edition
                  ? "Avancé automatiquement par les voyages, pleins et réparations. Une saisie ici est historisée comme relevé manuel."
                  : undefined
              }
              {...bind("kilometrageActuel")}
            />
            {baisseCompteur && (
              <Input
                label="Motif de la correction du compteur *"
                placeholder="Ex. erreur de saisie au départ du voyage V-2026-014"
                value={motifCorrection}
                onChange={(e) => setMotifCorrection(e.target.value)}
                hint={`Le compteur baisse de ${km((camion?.kilometrageActuel ?? 0) - (kmFormulaire ?? 0))} : correction administrateur historisée.`}
              />
            )}
          </div>
        </Section>

        <Divider />

        <Section title="Administratif" description="Les dates de fin alimentent les alertes d'échéance.">
          <div className="space-y-5">
            <fieldset className="space-y-3">
              <legend className="text-[13px] font-medium text-slate-900 dark:text-slate-100">Assurance</legend>
              <div className={grid}>
                <Input label="Compagnie" placeholder="SONAR, UAB, Allianz…" {...bind("compagnieAssurance")} />
                <Input label="Numéro de police" {...bind("numeroPoliceAssurance")} />
                <Input label="Début de couverture" type="date" {...bind("dateDebutAssurance")} />
                <Input label="Fin de couverture" type="date" {...bind("echeanceAssurance")} />
              </div>
            </fieldset>
            <fieldset className="space-y-3">
              <legend className="text-[13px] font-medium text-slate-900 dark:text-slate-100">Visite technique</legend>
              <div className={grid}>
                <Input label="Date de la visite" type="date" {...bind("dateDebutVisiteTechnique")} />
                <Input label="Valable jusqu'au" type="date" {...bind("prochaineVisite")} />
              </div>
            </fieldset>
            <fieldset className="space-y-3">
              <legend className="text-[13px] font-medium text-slate-900 dark:text-slate-100">Carte grise</legend>
              <div className={grid}>
                <Input
                  label="Date d'expiration"
                  type="date"
                  hint="Laisser vide si la carte grise n'expire pas."
                  {...bind("dateExpirationCarteGrise")}
                />
              </div>
            </fieldset>
          </div>
        </Section>

        <Divider />

        <Section
          title="Vidange"
          description="Enregistrée dans le plan d'entretien du camion : l'échéance est atteinte au premier des deux intervalles."
        >
          <div className={grid}>
            <Input
              label="Intervalle en kilomètres"
              inputMode="numeric"
              suffix="km"
              placeholder="10 000"
              {...bind("frequenceVidange")}
            />
            <Input
              label="Intervalle en jours"
              inputMode="numeric"
              suffix="jours"
              placeholder="180"
              hint="Facultatif."
              {...bind("frequenceVidangeJours")}
            />
            <Input
              label="Dernière vidange"
              inputMode="numeric"
              suffix="km"
              hint={
                edition
                  ? "Mise à jour automatiquement en enregistrant une vidange terminée."
                  : "Par défaut : le kilométrage au compteur."
              }
              {...bind("dernierKilometrageVidange")}
            />
            <Input label="Date de la dernière vidange" type="date" max={toDateInput(new Date())} {...bind("dateDerniereVidange")} />
          </div>
        </Section>

        <Divider />

        <Section title="Budget">
          <div className={grid}>
            <Input
              label="Dotation annuelle"
              inputMode="numeric"
              suffix="F CFA"
              hint="Plafond de dépenses carburant, frais de voyage et réparations imputées."
              {...bind("dotationAnnuelle")}
            />
          </div>
        </Section>

        <Divider />

        <Section title="Photo et notes">
          <div className="space-y-4">
            <FileDrop
              files={photo}
              onAdd={ajouterPhoto}
              onRemove={() => {
                photo.forEach((p) => URL.revokeObjectURL(p.preview));
                setPhoto([]);
              }}
              multiple={false}
              accept={TYPES_PHOTO.join(",")}
              label={camion?.photo ? "Remplacer la photo du véhicule" : "Ajouter une photo du véhicule"}
              hint="JPEG, PNG ou WebP, 8 Mo maximum"
              disabled={submitting}
            />
            {photoError && <p className="text-xs text-red-600 dark:text-red-400">{photoError}</p>}
            <Textarea
              label="Notes"
              rows={3}
              placeholder="Particularités, équipements, remarques…"
              value={values.notes}
              onChange={(e) => set("notes", e.target.value)}
            />
          </div>
        </Section>
      </form>
    </Modal>
  );
}
