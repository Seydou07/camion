"use client";

import { useMemo, useState } from "react";
import { Button, Input, Modal, MultiSelect, SegmentedControl, Section, Select, useToast } from "@/components/ui";
import type { SelectOption } from "@/components/ui";
import { api } from "@/lib/api-client";
import { joursRestants, toDateInput } from "@/lib/format";
import { CHAUFFEUR_STATUTS } from "@/lib/labels";
import type { CamionOption, Chauffeur, ChauffeurPayload } from "./types";
import { STATUTS_EDITABLES, libelleCamion, nomChauffeur, normaliserTelephone } from "./utils";

type Role = "titulaire" | "apprenti";
type Erreurs = Partial<Record<"nom" | "telephone" | "dateExpirationCnib" | "titulaireId", string>>;

interface ChauffeurFormModalProps {
  /** Chauffeur à modifier ; `null` pour une création. */
  chauffeur: Chauffeur | null;
  /** Rôle proposé à la création (onglet actif). */
  roleInitial: Role;
  chauffeurs: Chauffeur[];
  camions: CamionOption[];
  onClose: () => void;
  onSaved: () => void;
}

const FORM_ID = "chauffeur-form";
const AUCUN = "";

/**
 * Création / modification d'un chauffeur.
 * À monter uniquement quand la modale est ouverte (l'état est initialisé depuis les props).
 */
export function ChauffeurFormModal({ chauffeur, roleInitial, chauffeurs, camions, onClose, onSaved }: ChauffeurFormModalProps) {
  const toast = useToast();
  const edition = chauffeur !== null;

  const [nom, setNom] = useState(chauffeur?.nom ?? "");
  const [prenom, setPrenom] = useState(chauffeur?.prenom ?? "");
  const [telephone, setTelephone] = useState(chauffeur?.telephone ?? "");
  const [statut, setStatut] = useState<string>(
    chauffeur && (STATUTS_EDITABLES as readonly string[]).includes(chauffeur.statut) ? chauffeur.statut : "actif"
  );
  const [numeroCnib, setNumeroCnib] = useState(chauffeur?.numeroCnib ?? "");
  const [dateExpirationCnib, setDateExpirationCnib] = useState(toDateInput(chauffeur?.dateExpirationCnib));
  const [numeroPermis, setNumeroPermis] = useState(chauffeur?.numeroPermis ?? "");
  const [role, setRole] = useState<Role>(chauffeur ? (chauffeur.estApprenti ? "apprenti" : "titulaire") : roleInitial);
  const [camionId, setCamionId] = useState(chauffeur?.camion ? String(chauffeur.camion.id) : AUCUN);
  const [titulaireId, setTitulaireId] = useState(chauffeur?.titulaireId ? String(chauffeur.titulaireId) : AUCUN);
  const [apprentiIds, setApprentiIds] = useState<string[]>(chauffeur?.apprentis.map((a) => String(a.id)) ?? []);
  const [erreurs, setErreurs] = useState<Erreurs>({});
  const [envoi, setEnvoi] = useState(false);

  const selfId = chauffeur?.id ?? null;

  // Camions libres + celui déjà affecté à ce chauffeur.
  const camionOptions = useMemo<SelectOption[]>(
    () => [
      { value: AUCUN, label: "Aucun camion" },
      ...camions
        .filter((c) => c.chauffeurId === null || c.chauffeurId === selfId)
        .sort((a, b) => a.immatriculation.localeCompare(b.immatriculation))
        .map((c) => ({ value: String(c.id), label: c.immatriculation, description: [c.marque, c.modele].filter(Boolean).join(" ") })),
    ],
    [camions, selfId]
  );

  // Titulaires possibles : chauffeurs non apprentis, hors lui-même.
  const titulaireOptions = useMemo<SelectOption[]>(
    () => [
      { value: AUCUN, label: "Pas encore rattaché" },
      ...chauffeurs
        .filter((c) => !c.estApprenti && c.id !== selfId)
        .map((c) => ({
          value: String(c.id),
          label: nomChauffeur(c),
          description: c.camion ? libelleCamion(c.camion) : "Sans camion affecté",
        })),
    ],
    [chauffeurs, selfId]
  );

  // Apprentis rattachables : libres ou déjà rattachés à ce titulaire.
  const apprentiOptions = useMemo<SelectOption[]>(
    () =>
      chauffeurs
        .filter((c) => c.estApprenti && c.id !== selfId && (c.titulaireId === null || c.titulaireId === selfId))
        .map((c) => ({ value: String(c.id), label: nomChauffeur(c) })),
    [chauffeurs, selfId]
  );

  const statutOptions: SelectOption[] = STATUTS_EDITABLES.map((s) => ({ value: s, label: CHAUFFEUR_STATUTS[s].label }));

  // Conséquences d'un changement de rôle sur une fiche existante.
  const devientApprenti = edition && !chauffeur.estApprenti && role === "apprenti";
  const avertissementRole =
    devientApprenti && (chauffeur.camion || chauffeur.apprentis.length > 0)
      ? [
          chauffeur.camion ? `le camion ${chauffeur.camion.immatriculation} sera libéré` : null,
          chauffeur.apprentis.length > 0
            ? `${chauffeur.apprentis.length} apprenti${chauffeur.apprentis.length > 1 ? "s seront détachés" : " sera détaché"}`
            : null,
        ]
          .filter(Boolean)
          .join(" et ")
      : null;

  const joursCnib = joursRestants(dateExpirationCnib);
  const hintCnib =
    joursCnib === null
      ? undefined
      : joursCnib < 0
        ? "Cette CNIB est déjà expirée."
        : joursCnib <= 30
          ? `Expire dans ${joursCnib} jour${joursCnib > 1 ? "s" : ""}.`
          : undefined;

  function valider(): { payload: ChauffeurPayload } | null {
    const e: Erreurs = {};
    if (!nom.trim()) e.nom = "Le nom est obligatoire.";
    else if (nom.trim().length > 100) e.nom = "100 caractères au maximum.";
    const tel = normaliserTelephone(telephone);
    if (tel.error) e.telephone = tel.error;
    if (dateExpirationCnib && Number.isNaN(new Date(dateExpirationCnib).getTime())) e.dateExpirationCnib = "Date invalide.";
    setErreurs(e);
    if (Object.keys(e).length > 0) return null;

    const estApprenti = role === "apprenti";
    return {
      payload: {
        nom: nom.trim(),
        prenom: prenom.trim() || null,
        telephone: tel.value,
        numeroPermis: numeroPermis.trim() || null,
        numeroCnib: numeroCnib.trim() || null,
        dateExpirationCnib: dateExpirationCnib || null,
        statut,
        estApprenti,
        // Un apprenti n'a ni camion ni apprentis ; un titulaire n'a pas de titulaire.
        titulaireId: estApprenti && titulaireId ? Number(titulaireId) : null,
        camionId: !estApprenti && camionId ? Number(camionId) : null,
        apprentiIds: estApprenti ? [] : apprentiIds.map(Number),
      },
    };
  }

  async function soumettre(event: React.FormEvent) {
    event.preventDefault();
    const resultat = valider();
    if (!resultat) return;
    setEnvoi(true);
    try {
      if (edition) await api.put(`/api/chauffeurs/${chauffeur.id}`, resultat.payload);
      else await api.post("/api/chauffeurs", resultat.payload);
      const nomAffiche = nomChauffeur(resultat.payload);
      toast.success(edition ? "Fiche mise à jour" : role === "apprenti" ? "Apprenti enregistré" : "Chauffeur enregistré", nomAffiche);
      onSaved();
      onClose();
    } catch (error) {
      toast.error("Enregistrement impossible", error instanceof Error ? error.message : undefined);
    } finally {
      setEnvoi(false);
    }
  }

  const titre = edition
    ? `Modifier ${nomChauffeur(chauffeur)}`
    : role === "apprenti"
      ? "Nouvel apprenti"
      : "Nouveau chauffeur titulaire";

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={titre}
      description={edition ? "Identité, pièces et affectation du chauffeur." : "Les champs marqués d'un astérisque sont obligatoires."}
      size="lg"
      preventClose={envoi}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={envoi}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={envoi}>
            {edition ? "Enregistrer les modifications" : "Enregistrer"}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={soumettre} noValidate className="space-y-7">
        <Section title="Identité">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Nom *"
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              error={erreurs.nom}
              autoComplete="family-name"
              maxLength={100}
            />
            <Input label="Prénom" value={prenom} onChange={(e) => setPrenom(e.target.value)} autoComplete="given-name" maxLength={100} />
            <Input
              label="Téléphone"
              type="tel"
              inputMode="tel"
              value={telephone}
              onChange={(e) => setTelephone(e.target.value)}
              onBlur={() => {
                const tel = normaliserTelephone(telephone);
                if (tel.value) setTelephone(tel.value);
                setErreurs((prev) => ({ ...prev, telephone: tel.error }));
              }}
              error={erreurs.telephone}
              hint="8 chiffres, +226 facultatif"
              placeholder="70 12 34 56"
            />
            <Select label="Statut" options={statutOptions} value={statut} onChange={setStatut} />
          </div>
        </Section>

        <Section title="Pièces">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="N° CNIB" value={numeroCnib} onChange={(e) => setNumeroCnib(e.target.value)} maxLength={50} />
            <Input
              label="Expiration de la CNIB"
              type="date"
              value={dateExpirationCnib}
              onChange={(e) => setDateExpirationCnib(e.target.value)}
              error={erreurs.dateExpirationCnib}
              hint={hintCnib}
            />
            <Input label="N° de permis" value={numeroPermis} onChange={(e) => setNumeroPermis(e.target.value)} maxLength={50} />
          </div>
        </Section>

        <Section
          title="Rôle et affectation"
          description="Un titulaire conduit le camion qui lui est affecté ; un apprenti l'accompagne."
        >
          <SegmentedControl<Role>
            options={[
              { value: "titulaire", label: "Titulaire" },
              { value: "apprenti", label: "Apprenti" },
            ]}
            value={role}
            onChange={setRole}
          />

          {role === "titulaire" ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Select
                label="Camion affecté"
                options={camionOptions}
                value={camionId}
                onChange={setCamionId}
                hint="Seuls les camions sans titulaire sont proposés."
              />
              <MultiSelect
                label="Apprentis"
                options={apprentiOptions}
                selected={apprentiIds}
                onChange={setApprentiIds}
                placeholder="Aucun apprenti"
                emptyMessage="Aucun apprenti libre"
              />
            </div>
          ) : (
            <Select
              label="Titulaire"
              options={titulaireOptions}
              value={titulaireId}
              onChange={setTitulaireId}
              error={erreurs.titulaireId}
              hint="Le chauffeur titulaire que cet apprenti accompagne."
            />
          )}

          {avertissementRole && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
              En passant ce chauffeur en apprenti, {avertissementRole}.
            </p>
          )}
        </Section>
      </form>
    </Modal>
  );
}
