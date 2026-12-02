"use client";

import { useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  Button,
  Checkbox,
  DetailList,
  FileDrop,
  Input,
  Modal,
  Section,
  SummaryRow,
  Switch,
  Textarea,
  useToast,
} from "@/components/ui";
import { api, uploadReceipt } from "@/lib/api-client";
import { ChecklistControle } from "@/components/inspections/ChecklistControle";
import { SignalementsOuvertsCamion } from "@/components/inspections/InspectionResume";
import { GraviteBadge } from "@/components/signalements/badges";
import { bilanSaisie, saisieVierge, versPayload } from "@/lib/inspection";
import { dateHeure, duree, fcfa, km, litres as fmtLitres, nombre, toDateTimeLocal } from "@/lib/format";
import { cn } from "@/lib/utils";
import { usePrixLitre } from "./hooks";
import { HintWarning, Notice } from "./Notice";
import type { ClotureResultat, RecuClotureUpload, Voyage } from "./types";
import { AIDE_RECU, TYPES_RECU, usePendingFiles } from "./usePendingFiles";
import { lireMontant, lireNombre, messageErreur, ticketsDejaSaisis } from "./utils";
import type { PendingFile } from "@/components/ui";

const FORM_ID = "cloture-voyage-form";

interface Piece {
  cle: number;
  nom: string;
  quantite: string;
  prixUnitaire: string;
}

interface ClotureVoyageModalProps {
  voyage: Voyage;
  onClose: () => void;
  onClosed: (resultat: ClotureResultat) => void;
}

type Champ = "kmArrivee" | "dateFin" | "carburant" | "panneDescription" | "pieces";

/** Téléverse les fichiers ; ceux déjà envoyés (nouvel essai après erreur) sont réutilisés. */
async function televerser(files: PendingFile[], cache: Map<File, RecuClotureUpload>): Promise<RecuClotureUpload[]> {
  const out: RecuClotureUpload[] = [];
  for (const f of files) {
    let recu = cache.get(f.file);
    if (!recu) {
      const r = await uploadReceipt(f.file);
      recu = { url: r.url, nomFichier: r.fileName ?? f.name, mimeType: r.mimeType, tailleOctets: String(r.size) };
      cache.set(f.file, recu);
    }
    out.push(recu);
  }
  return out;
}

/** Clôture d'un voyage en deux temps : saisie puis vérification. À monter à l'ouverture. */
export function ClotureVoyageModal({ voyage, onClose, onClosed }: ClotureVoyageModalProps) {
  const toast = useToast();
  const prix = usePrixLitre(true);
  const recusCarburant = usePendingFiles();
  const recusPeage = usePendingFiles();

  const [etape, setEtape] = useState<"saisie" | "controle" | "verification">("saisie");
  const [controle, setControle] = useState(saisieVierge);
  const [notesControle, setNotesControle] = useState("");
  const [tentativeControle, setTentativeControle] = useState(false);
  const [immobiliser, setImmobiliser] = useState(false);
  const bilanControle = bilanSaisie(controle);
  const [dateFin, setDateFin] = useState(() => toDateTimeLocal());
  const [kmArrivee, setKmArrivee] = useState("");
  const [carburant, setCarburant] = useState("");
  const [peages, setPeages] = useState("");
  const [autres, setAutres] = useState("");
  const [panne, setPanne] = useState(false);
  const [panneDescription, setPanneDescription] = useState("");
  const [panneGarage, setPanneGarage] = useState("");
  const [panneMainOeuvre, setPanneMainOeuvre] = useState("");
  const [pieces, setPieces] = useState<Piece[]>([]);
  const [observations, setObservations] = useState(voyage.observations ?? "");
  const [notesRetour, setNotesRetour] = useState("");

  // Limite des dates futures, figée à l'ouverture (rendu pur).
  const [limiteFutur] = useState(() => Date.now() + 60 * 60 * 1000);
  const [tentative, setTentative] = useState(false);
  const [envoi, setEnvoi] = useState<null | "recus" | "cloture">(null);
  const [erreurServeur, setErreurServeur] = useState<string | null>(null);
  const submitting = envoi !== null;
  const dejaTeleverses = useRef(new Map<File, RecuClotureUpload>());

  /* ----------------------------- Calculs ------------------------------ */
  const tickets = ticketsDejaSaisis(voyage);
  const kmN = lireNombre(kmArrivee);
  const distance = Number.isFinite(kmN) && kmN > voyage.kilometrageDepart ? kmN - voyage.kilometrageDepart : null;
  const complement = lireMontant(carburant);
  const peagesN = lireMontant(peages);
  const autresN = lireMontant(autres);
  const piecesTotal = pieces.reduce((s, p) => s + lireMontant(p.quantite) * lireMontant(p.prixUnitaire), 0);
  const panneTotal = panne ? lireMontant(panneMainOeuvre) + piecesTotal : 0;
  const carburantTotal = tickets.montant + complement;
  const total = carburantTotal + peagesN + autresN + panneTotal;
  const prevision = voyage.montantPrevisionCarburant || 0;
  const ecart = prevision > 0 ? carburantTotal - prevision : null;
  const prixLitre = voyage.typeCarburant && /super|91/i.test(voyage.typeCarburant) ? prix.super91 : prix.diesel;
  const litresEstimes = tickets.litres + (complement > 0 && prixLitre ? complement / prixLitre : 0);
  const consommation = litresEstimes > 0 && distance ? (litresEstimes / distance) * 100 : null;

  /* ---------------------------- Validation ---------------------------- */
  const erreurs: Partial<Record<Champ, string>> = {};
  if (kmArrivee.trim() === "") erreurs.kmArrivee = "Indiquez le kilométrage à l'arrivée.";
  else if (!Number.isInteger(kmN)) erreurs.kmArrivee = "Nombre entier attendu.";
  else if (kmN <= voyage.kilometrageDepart)
    erreurs.kmArrivee = `Doit être supérieur au départ (${km(voyage.kilometrageDepart)}).`;
  if (!dateFin) erreurs.dateFin = "Indiquez la date d'arrivée.";
  else if (new Date(dateFin).getTime() < new Date(voyage.dateDebut).getTime())
    erreurs.dateFin = `Ne peut pas précéder le départ (${dateHeure(voyage.dateDebut)}).`;
  else if (new Date(dateFin).getTime() > limiteFutur) erreurs.dateFin = "La date est dans le futur.";
  if (carburant.trim() && !Number.isFinite(lireNombre(carburant))) erreurs.carburant = "Montant invalide.";
  else if (recusCarburant.files.length > 0 && complement <= 0)
    erreurs.carburant = "Saisissez le montant correspondant aux reçus joints.";
  if (panne) {
    if (!panneDescription.trim()) erreurs.panneDescription = "Décrivez la panne.";
    if (pieces.some((p) => !p.nom.trim() && (lireMontant(p.prixUnitaire) > 0 || p.quantite.trim() !== "1")))
      erreurs.pieces = "Chaque pièce chiffrée doit avoir un nom.";
    else if (pieces.some((p) => p.quantite.trim() && !Number.isInteger(lireNombre(p.quantite))))
      erreurs.pieces = "La quantité doit être un nombre entier.";
  }
  const erreur = (champ: Champ) => (tentative ? erreurs[champ] : undefined);

  const majPiece = (cle: number, patch: Partial<Piece>) =>
    setPieces((list) => list.map((p) => (p.cle === cle ? { ...p, ...patch } : p)));

  const verifier = (event: React.FormEvent) => {
    event.preventDefault();
    setTentative(true);
    if (Object.keys(erreurs).length > 0) return;
    setEtape("controle");
  };

  const verifierControle = (event: React.FormEvent) => {
    event.preventDefault();
    setTentativeControle(true);
    if (!bilanControle.complet) return;
    setEtape("verification");
  };

  const cloturer = async () => {
    setErreurServeur(null);
    try {
      setEnvoi("recus");
      const recusC = await televerser(recusCarburant.files, dejaTeleverses.current);
      const recusP = await televerser(recusPeage.files, dejaTeleverses.current);
      setEnvoi("cloture");
      const resultat = await api.put<ClotureResultat>(`/api/voyages/${voyage.id}`, {
        action: "terminer",
        kilometrageArrivee: kmN,
        dateFin: new Date(dateFin).toISOString(),
        coutCarburant: complement,
        coutPeages: peagesN,
        autresCouts: autresN,
        observations: observations.trim() || null,
        notesRetour: notesRetour.trim() || null,
        recusCarburant: recusC,
        recusPeage: recusP,
        inspectionRetour: versPayload(controle, notesControle),
        immobiliser: bilanControle.critiques.length > 0 && immobiliser,
        panne: panne
          ? {
              description: panneDescription.trim(),
              garage: panneGarage.trim() || undefined,
              mainOeuvreCout: lireMontant(panneMainOeuvre),
              pieces: pieces
                .filter((p) => p.nom.trim())
                .map((p) => ({
                  nom: p.nom.trim(),
                  quantite: Math.max(1, Math.round(lireMontant(p.quantite) || 1)),
                  prixUnitaire: lireMontant(p.prixUnitaire),
                })),
            }
          : null,
      });
      const resume = [
        km(resultat.distanceParcourue),
        `coût ${fcfa(tickets.montant + resultat.synthese.totalReel)}`,
        ecart !== null ? `${ecart > 0 ? "dépassement" : "économie"} carburant ${fcfa(Math.abs(ecart))}` : null,
      ]
        .filter(Boolean)
        .join(" · ");
      toast.success(
        `Voyage ${voyage.numeroVoyage} clôturé`,
        bilanControle.defauts.length > 0 ? `${resume} · ${bilanControle.defauts.length} défaut(s) signalé(s)` : resume
      );
      onClosed(resultat);
    } catch (error) {
      setErreurServeur(messageErreur(error, "La clôture a échoué."));
      setEnvoi(null);
    }
  };

  const synthese = (
    <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
      <SummaryRow label="Distance parcourue" value={distance !== null ? km(distance) : "—"} />
      <SummaryRow label="Durée" value={dateFin ? duree(voyage.dateDebut, dateFin) : "—"} />
      <SummaryRow
        label={tickets.nombre > 0 ? `Carburant (${tickets.nombre} ticket${tickets.nombre > 1 ? "s" : ""} + clôture)` : "Carburant"}
        value={fcfa(carburantTotal)}
      />
      <SummaryRow label="Péages" value={fcfa(peagesN)} />
      <SummaryRow label="Autres frais" value={fcfa(autresN)} />
      {panne && <SummaryRow label="Panne en route" value={fcfa(panneTotal)} />}
      <SummaryRow label="Coût total du voyage" value={fcfa(total)} emphasis />
      {ecart !== null && (
        <>
          <SummaryRow label="Prévision carburant" value={fcfa(prevision)} />
          <SummaryRow
            label="Écart carburant"
            value={`${ecart > 0 ? "+" : ecart < 0 ? "−" : ""}${fcfa(Math.abs(ecart))}`}
            tone={ecart > 0 ? "danger" : "success"}
          />
        </>
      )}
      {consommation !== null && (
        <SummaryRow
          label="Consommation estimée"
          value={`${nombre(consommation, 1)} L/100 km · ${fmtLitres(litresEstimes)}`}
        />
      )}
    </div>
  );

  const footer =
    etape === "saisie" ? (
      <>
        <Button type="button" variant="secondary" onClick={onClose}>
          Annuler
        </Button>
        <Button type="submit" form={FORM_ID}>
          Continuer vers le contrôle
        </Button>
      </>
    ) : etape === "controle" ? (
      <>
        <Button type="button" variant="secondary" onClick={() => setEtape("saisie")}>
          Retour
        </Button>
        <Button type="submit" form={FORM_ID}>
          Vérifier la clôture
        </Button>
      </>
    ) : (
      <>
        <Button type="button" variant="secondary" onClick={() => setEtape("controle")} disabled={submitting}>
          Modifier la saisie
        </Button>
        <Button type="button" onClick={cloturer} loading={submitting}>
          {envoi === "recus" ? "Envoi des reçus…" : "Clôturer le voyage"}
        </Button>
      </>
    );

  return (
    <Modal
      isOpen
      onClose={onClose}
      preventClose={submitting}
      size="lg"
      title={`Clôturer le voyage ${voyage.numeroVoyage}`}
      description={
        <span>
          {voyage.camion?.immatriculation} · {voyage.destination} · étape{" "}
          {etape === "saisie" ? "1" : etape === "controle" ? "2" : "3"} sur 3
          {etape === "controle" ? " : contrôle au retour" : ""}
        </span>
      }
      footer={footer}
    >
      {etape === "controle" ? (
        <form id={FORM_ID} onSubmit={verifierControle} noValidate className="space-y-5">
          <SignalementsOuvertsCamion camionId={voyage.camionId} />
          <p className="text-[13px] text-slate-600 dark:text-slate-400">
            Contrôlez le camion à son retour. Chaque défaut devient un signalement ; un défaut déjà signalé et non résolu est
            complété, pas dupliqué.
          </p>
          <ChecklistControle value={controle} onChange={setControle} montrerManquants={tentativeControle} />
          {tentativeControle && !bilanControle.complet && (
            <p className="text-xs text-red-600 dark:text-red-400">
              {bilanControle.total - bilanControle.renseignes} point(s) non renseigné(s) : marquez-les OK, Défaut ou N/A.
            </p>
          )}
          <Textarea
            label="Remarques du contrôle"
            placeholder="Observations générales (facultatif)"
            value={notesControle}
            onChange={(e) => setNotesControle(e.target.value)}
            rows={2}
            maxLength={2000}
          />
          {bilanControle.critiques.length > 0 && (
            <Notice tone="danger" title={`Défaut critique : ${bilanControle.critiques.map((c) => c.libelle).join(", ")}`}>
              <div className="space-y-2">
                <p>Le camion ne devrait pas repartir avant réparation.</p>
                <Checkbox
                  checked={immobiliser}
                  onChange={(e) => setImmobiliser(e.target.checked)}
                  label="Immobiliser le camion après la clôture"
                  description="Son statut passe à « En panne » au lieu de « Disponible »."
                />
              </div>
            </Notice>
          )}
        </form>
      ) : etape === "saisie" ? (
        <form id={FORM_ID} onSubmit={verifier} noValidate className="space-y-6">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/40">
            <DetailList
              columns={3}
              items={[
                { label: "Départ", value: dateHeure(voyage.dateDebut) },
                { label: "Compteur au départ", value: km(voyage.kilometrageDepart) },
                { label: "Prévision carburant", value: prevision > 0 ? fcfa(prevision) : null },
              ]}
            />
          </div>

          <Section title="Arrivée">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Arrivée *"
                type="datetime-local"
                value={dateFin}
                onChange={(e) => setDateFin(e.target.value)}
                error={erreur("dateFin")}
                hint={dateFin ? `Durée : ${duree(voyage.dateDebut, dateFin)}` : undefined}
              />
              <Input
                label="Kilométrage à l'arrivée *"
                inputMode="numeric"
                suffix="km"
                value={kmArrivee}
                onChange={(e) => setKmArrivee(e.target.value)}
                error={erreur("kmArrivee")}
                hint={
                  distance !== null ? (
                    distance > 5000 ? (
                      <HintWarning>Distance de {km(distance)} : vérifiez le compteur.</HintWarning>
                    ) : (
                      `Distance : ${km(distance)}`
                    )
                  ) : undefined
                }
              />
            </div>
          </Section>

          <Section
            title="Carburant"
            description={
              tickets.nombre > 0
                ? `${tickets.nombre} ticket${tickets.nombre > 1 ? "s" : ""} déjà enregistré${tickets.nombre > 1 ? "s" : ""} pendant le voyage : ${fcfa(tickets.montant)}.`
                : "Aucun ticket enregistré pendant le voyage."
            }
          >
            <Input
              label={tickets.nombre > 0 ? "Carburant restant à déclarer" : "Coût du carburant"}
              inputMode="decimal"
              suffix="F CFA"
              placeholder="0"
              value={carburant}
              onChange={(e) => setCarburant(e.target.value)}
              error={erreur("carburant")}
              hint={
                tickets.nombre > 0
                  ? "Uniquement les pleins qui n'ont pas encore été saisis, pour ne pas les compter deux fois."
                  : prixLitre
                    ? `Les litres sont calculés au prix de ${fcfa(prixLitre)} le litre (Paramètres).`
                    : "Prix du litre non défini dans les Paramètres : les litres ne seront pas calculés."
              }
            />
            <FileDrop
              files={recusCarburant.files}
              onAdd={recusCarburant.add}
              onRemove={recusCarburant.remove}
              label="Joindre les reçus carburant"
              hint={AIDE_RECU}
              accept={TYPES_RECU}
            />
            {recusCarburant.rejet && <p className="text-xs text-red-600 dark:text-red-400">{recusCarburant.rejet}</p>}
          </Section>

          <Section title="Péages et autres frais">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Péages"
                inputMode="decimal"
                suffix="F CFA"
                placeholder="0"
                value={peages}
                onChange={(e) => setPeages(e.target.value)}
              />
              <Input
                label="Autres frais"
                inputMode="decimal"
                suffix="F CFA"
                placeholder="0"
                value={autres}
                onChange={(e) => setAutres(e.target.value)}
                hint="Frais de route, manutention, etc."
              />
            </div>
            <FileDrop
              files={recusPeage.files}
              onAdd={recusPeage.add}
              onRemove={recusPeage.remove}
              label="Joindre les tickets de péage"
              hint={AIDE_RECU}
              accept={TYPES_RECU}
            />
            {recusPeage.rejet && <p className="text-xs text-red-600 dark:text-red-400">{recusPeage.rejet}</p>}
          </Section>

          <Section title="Panne en route">
            <Switch
              checked={panne}
              onChange={setPanne}
              label="Le camion a subi une panne pendant le voyage"
              description="Une réparation sera enregistrée et imputée au budget du véhicule."
            />
            {panne && (
              <div className="space-y-4 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                <Textarea
                  label="Description de la panne *"
                  value={panneDescription}
                  onChange={(e) => setPanneDescription(e.target.value)}
                  error={erreur("panneDescription")}
                  rows={2}
                  maxLength={5000}
                />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Input
                    label="Garage ou dépanneur"
                    value={panneGarage}
                    onChange={(e) => setPanneGarage(e.target.value)}
                    maxLength={200}
                  />
                  <Input
                    label="Main d'œuvre"
                    inputMode="decimal"
                    suffix="F CFA"
                    placeholder="0"
                    value={panneMainOeuvre}
                    onChange={(e) => setPanneMainOeuvre(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-[13px] font-medium text-slate-700 dark:text-slate-300">Pièces remplacées</p>
                    <Button
                      type="button"
                      size="xs"
                      variant="secondary"
                      icon={<Plus />}
                      onClick={() => setPieces((l) => [...l, { cle: Date.now(), nom: "", quantite: "1", prixUnitaire: "" }])}
                    >
                      Ajouter une pièce
                    </Button>
                  </div>
                  {pieces.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">Aucune pièce.</p>
                  ) : (
                    <ul className="space-y-3">
                      {pieces.map((p) => (
                        <li key={p.cle} className="grid grid-cols-6 items-start gap-2 sm:grid-cols-12">
                          <div className="col-span-6">
                            <Input
                              aria-label="Nom de la pièce"
                              placeholder="Pièce"
                              value={p.nom}
                              onChange={(e) => majPiece(p.cle, { nom: e.target.value })}
                            />
                          </div>
                          <div className="col-span-2">
                            <Input
                              aria-label="Quantité"
                              inputMode="numeric"
                              placeholder="Qté"
                              value={p.quantite}
                              onChange={(e) => majPiece(p.cle, { quantite: e.target.value })}
                            />
                          </div>
                          <div className="col-span-3">
                            <Input
                              aria-label="Prix unitaire"
                              inputMode="decimal"
                              placeholder="Prix unitaire"
                              suffix="F"
                              value={p.prixUnitaire}
                              onChange={(e) => majPiece(p.cle, { prixUnitaire: e.target.value })}
                            />
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label="Retirer la pièce"
                            className="col-span-1 justify-self-end"
                            icon={<Trash2 />}
                            onClick={() => setPieces((l) => l.filter((x) => x.cle !== p.cle))}
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                  {erreur("pieces") && <p className="text-xs text-red-600 dark:text-red-400">{erreur("pieces")}</p>}
                  <SummaryRow label="Coût de la panne" value={fcfa(panneTotal)} />
                </div>
              </div>
            )}
          </Section>

          <Section title="Notes">
            <Textarea
              label="Observations du voyage"
              value={observations}
              onChange={(e) => setObservations(e.target.value)}
              rows={2}
              maxLength={5000}
            />
            <Textarea
              label="Notes de retour"
              placeholder="État du véhicule, incidents, remarques du chauffeur"
              value={notesRetour}
              onChange={(e) => setNotesRetour(e.target.value)}
              rows={2}
              maxLength={5000}
            />
          </Section>

          <Section title="Synthèse">{synthese}</Section>
        </form>
      ) : (
        <div className="space-y-6">
          {erreurServeur && <Notice tone="danger" title="Clôture impossible">{erreurServeur}</Notice>}
          <Notice tone="warning" title="Vérifiez avant de clôturer">
            La clôture est définitive : les frais sont imputés au budget du camion, le compteur passe à {km(kmN)} et
            le camion {immobiliser && bilanControle.critiques.length > 0 ? "est immobilisé (en panne)" : "redevient disponible"}.
          </Notice>
          <Section title="Contrôle au retour">
            {bilanControle.defauts.length === 0 ? (
              <p className="text-sm text-emerald-700 dark:text-emerald-400">Conforme : aucun défaut relevé.</p>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {bilanControle.defauts.map((p) => (
                  <li key={p.code} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <span className="min-w-0">
                      {p.libelle}
                      {controle[p.code].commentaire.trim() && (
                        <span className="text-slate-500 dark:text-slate-400"> · {controle[p.code].commentaire.trim()}</span>
                      )}
                    </span>
                    <GraviteBadge gravite={controle[p.code].gravite} />
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title="Arrivée">
            <DetailList
              items={[
                { label: "Arrivée", value: dateHeure(dateFin) },
                { label: "Kilométrage à l'arrivée", value: km(kmN) },
                { label: "Distance", value: distance !== null ? km(distance) : null },
                { label: "Durée", value: duree(voyage.dateDebut, dateFin) },
              ]}
            />
          </Section>
          <Section title="Frais">{synthese}</Section>
          {(panne || recusCarburant.files.length > 0 || recusPeage.files.length > 0 || notesRetour.trim()) && (
            <Section title="Compléments">
              <DetailList
                items={[
                  ...(panne
                    ? [{ label: "Panne en route", value: `${panneDescription.trim()}${panneGarage.trim() ? ` · ${panneGarage.trim()}` : ""}`, full: true }]
                    : []),
                  {
                    label: "Pièces jointes",
                    value:
                      recusCarburant.files.length + recusPeage.files.length > 0
                        ? `${recusCarburant.files.length} reçu(s) carburant, ${recusPeage.files.length} ticket(s) de péage`
                        : null,
                  },
                  { label: "Notes de retour", value: notesRetour.trim() || null, full: true },
                ]}
              />
            </Section>
          )}
          <p className={cn("text-xs text-slate-500 dark:text-slate-400", !submitting && "hidden")}>
            {envoi === "recus" ? "Téléversement des pièces jointes en cours…" : "Enregistrement de la clôture…"}
          </p>
        </div>
      )}
    </Modal>
  );
}
