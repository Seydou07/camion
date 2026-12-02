"use client";

import { useCallback, useMemo, useState } from "react";
import { FileDown, Plus, RotateCw } from "lucide-react";
import { Button, Card, ConfirmModal, EmptyState, PageHeader, Tabs, useToast, type SelectOption } from "@/components/ui";
import { useCanEdit } from "@/hooks/useRole";
import { api } from "@/lib/api-client";
import { date } from "@/lib/format";
import { CHAUFFEUR_STATUTS, nomComplet, statusOf } from "@/lib/labels";
import { CATEGORIES, categorieConfig, cleType, etatEcheance, libelleType, TYPES_DOCUMENT } from "./config";
import { DocumentFormModal, type DocumentFormMode } from "./DocumentFormModal";
import { DocumentPreviewDrawer } from "./DocumentPreviewDrawer";
import { DocumentsStats, type DocumentsCompteurs } from "./DocumentsStats";
import { DocumentsTable, type DocumentsFiltres, type FiltreEcheance } from "./DocumentsTable";
import { FicheVoyageModal } from "./FicheVoyageModal";
import { RenewalPanel } from "./RenewalPanel";
import type { DocCategorie, DocumentItem } from "./types";
import { useDocumentsData } from "./useDocumentsData";

type Onglet = DocCategorie | "tous";

const FILTRES_INITIAUX: DocumentsFiltres = { search: "", type: "tous", entite: "tous", echeance: "tous", vue: "actif" };

function normaliser(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function correspondEcheance(doc: DocumentItem, filtre: FiltreEcheance): boolean {
  if (filtre === "tous") return true;
  const etat = etatEcheance(doc);
  if (filtre === "a_renouveler") return etat === "expire" || etat === "proche";
  return etat === filtre;
}

/** Même type, même entité, actif : l'API n'en garde qu'un. */
function memeEmplacement(a: DocumentItem, b: DocumentItem): boolean {
  return (
    a.id !== b.id &&
    a.type === b.type &&
    a.categorie === b.categorie &&
    a.entiteType === b.entiteType &&
    a.entiteId === b.entiteId
  );
}

function trierActifs(a: DocumentItem, b: DocumentItem): number {
  // Échéance la plus proche d'abord, documents sans échéance à la fin.
  if (a.dateExpiration && b.dateExpiration) return a.dateExpiration.localeCompare(b.dateExpiration);
  if (a.dateExpiration) return -1;
  if (b.dateExpiration) return 1;
  return b.createdAt.localeCompare(a.createdAt);
}

export function DocumentsView() {
  const toast = useToast();
  const canEdit = useCanEdit();

  const [onglet, setOnglet] = useState<Onglet>("tous");
  const [filtres, setFiltres] = useState<DocumentsFiltres>(FILTRES_INITIAUX);
  const [previewId, setPreviewId] = useState<number | null>(null);
  const [form, setForm] = useState<{ key: number; mode: DocumentFormMode } | null>(null);
  const [ficheOpen, setFicheOpen] = useState(false);
  const [aRestaurer, setARestaurer] = useState<{ doc: DocumentItem; conflit: DocumentItem } | null>(null);
  const [aSupprimer, setASupprimer] = useState<DocumentItem | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);

  const { documents, camions, chauffeurs, voyages, loading, error, reload, resolve } = useDocumentsData({
    needVoyages: onglet === "voyage",
  });

  /* ---------------------------------------------------------------- Calculs */
  const actifs = useMemo(() => documents.filter((d) => d.statut === "actif"), [documents]);

  const compteurs: DocumentsCompteurs = useMemo(() => {
    let expires = 0;
    let proches = 0;
    for (const d of actifs) {
      const etat = etatEcheance(d);
      if (etat === "expire") expires++;
      else if (etat === "proche") proches++;
    }
    return { actifs: actifs.length, expires, proches, archives: documents.length - actifs.length };
  }, [actifs, documents.length]);

  const aRenouveler = useMemo(
    () => actifs.filter((d) => correspondEcheance(d, "a_renouveler")).sort(trierActifs),
    [actifs]
  );

  const ongletsCompteurs = useMemo(() => {
    const counts: Record<Onglet, number> = { tous: actifs.length, vehicule: 0, chauffeur: 0, voyage: 0, entreprise: 0 };
    for (const d of actifs) if (d.categorie in counts) counts[d.categorie]++;
    return counts;
  }, [actifs]);

  const docsOnglet = useMemo(
    () => (onglet === "tous" ? documents : documents.filter((d) => d.categorie === onglet)),
    [documents, onglet]
  );

  const compteursVue = useMemo(() => {
    const actif = docsOnglet.filter((d) => d.statut === "actif").length;
    return { actif, archive: docsOnglet.length - actif };
  }, [docsOnglet]);

  const typeOptions: SelectOption[] = useMemo(() => {
    const types = onglet === "tous" ? TYPES_DOCUMENT : TYPES_DOCUMENT.filter((t) => t.categorie === onglet);
    return types.map((t) => ({
      value: t.key,
      label: onglet === "tous" && t.value === "autre" ? `Autre (${categorieConfig(t.categorie).label.toLowerCase()})` : t.label,
    }));
  }, [onglet]);

  const entiteOptions: SelectOption[] | null = useMemo(() => {
    const tous = (label: string) => ({ value: "tous", label });
    if (onglet === "vehicule")
      return [tous("Tous les camions"), ...camions.map((c) => ({ value: String(c.id), label: c.immatriculation, description: c.marque }))];
    if (onglet === "chauffeur")
      return [
        tous("Tous les chauffeurs"),
        ...chauffeurs.map((c) => ({
          value: String(c.id),
          label: nomComplet(c) || c.nom,
          description: c.statut ? statusOf(CHAUFFEUR_STATUTS, c.statut).label : undefined,
        })),
      ];
    if (onglet === "voyage")
      return [
        tous("Tous les voyages"),
        ...voyages.map((v) => ({ value: String(v.id), label: v.numeroVoyage, description: `${v.destination} · ${date(v.dateDebut)}` })),
      ];
    return null;
  }, [onglet, camions, chauffeurs, voyages]);

  const lignes = useMemo(() => {
    const q = normaliser(filtres.search.trim());
    const rows = docsOnglet.filter((d) => {
      if (d.statut !== filtres.vue) return false;
      if (filtres.type !== "tous" && cleType(d.categorie, d.type) !== filtres.type) return false;
      if (filtres.entite !== "tous" && String(d.entiteId) !== filtres.entite) return false;
      if (filtres.vue === "actif" && !correspondEcheance(d, filtres.echeance)) return false;
      if (q) {
        const texte = [d.nom, d.reference, d.nomFichier, libelleType(d.categorie, d.type), resolve(d)?.label]
          .filter(Boolean)
          .join(" ");
        if (!normaliser(texte).includes(q)) return false;
      }
      return true;
    });
    return filtres.vue === "actif" ? rows.sort(trierActifs) : rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [docsOnglet, filtres, resolve]);

  const previewDoc = previewId !== null ? (documents.find((d) => d.id === previewId) ?? null) : null;

  /* ---------------------------------------------------------------- Actions */
  const changerOnglet = (value: Onglet) => {
    setOnglet(value);
    // Type et entité dépendent de la catégorie ; recherche, échéance et vue sont conservées.
    setFiltres((f) => ({ ...f, type: "tous", entite: "tous" }));
  };

  const afficher = (patch: Partial<DocumentsFiltres>) => {
    setOnglet("tous");
    setFiltres({ ...FILTRES_INITIAUX, ...patch });
  };

  const ouvrirFormulaire = (mode: DocumentFormMode) => {
    setPreviewId(null);
    setForm({ key: Date.now(), mode });
  };

  const ajouter = () => ouvrirFormulaire({ kind: "create", categorie: onglet === "tous" ? undefined : onglet });

  const remplacer = (doc: DocumentItem) =>
    ouvrirFormulaire({ kind: "create", typeKey: cleType(doc.categorie, doc.type), entiteId: doc.entiteId, remplace: doc });

  const changerStatut = useCallback(
    async (doc: DocumentItem, action: "archiver" | "restaurer") => {
      setBusyId(doc.id);
      try {
        await api.put<DocumentItem>(`/api/documents/${doc.id}`, { action });
        await reload();
        toast.success(action === "archiver" ? "Document archivé" : "Document restauré", `« ${doc.nom} »`);
      } catch (err) {
        toast.error(
          action === "archiver" ? "Archivage impossible" : "Restauration impossible",
          err instanceof Error ? err.message : undefined
        );
      } finally {
        setBusyId(null);
      }
    },
    [reload, toast]
  );

  const restaurer = (doc: DocumentItem) => {
    const conflit = actifs.find((d) => memeEmplacement(d, doc));
    if (conflit) setARestaurer({ doc, conflit });
    else void changerStatut(doc, "restaurer");
  };

  const supprimer = async () => {
    if (!aSupprimer) return;
    setDeleting(true);
    try {
      await api.delete(`/api/documents/${aSupprimer.id}`);
      if (previewId === aSupprimer.id) setPreviewId(null);
      await reload();
      toast.success("Document supprimé", `« ${aSupprimer.nom} »`);
      setASupprimer(null);
    } catch (err) {
      toast.error("Suppression impossible", err instanceof Error ? err.message : undefined);
    } finally {
      setDeleting(false);
    }
  };

  /* ---------------------------------------------------------------- Rendu */
  return (
    <div className="space-y-6">
      <PageHeader
        title="Documents"
        description="Cartes grises, assurances, visites techniques, permis et pièces de l'entreprise."
        actions={
          <>
            <Button type="button" variant="secondary" icon={<FileDown />} onClick={() => setFicheOpen(true)}>
              Fiche de voyage
            </Button>
            {canEdit && (
              <Button type="button" icon={<Plus />} onClick={ajouter}>
                Ajouter un document
              </Button>
            )}
          </>
        }
      />

      <DocumentsStats
        compteurs={compteurs}
        loading={loading}
        onShowExpires={() => afficher({ echeance: "expire" })}
        onShowProches={() => afficher({ echeance: "proche" })}
        onShowArchives={() => afficher({ vue: "archive" })}
      />

      {!loading && (
        <RenewalPanel
          documents={aRenouveler}
          resolve={resolve}
          canEdit={canEdit}
          onOpen={(doc) => setPreviewId(doc.id)}
          onReplace={remplacer}
          onShowAll={() => afficher({ echeance: "a_renouveler" })}
        />
      )}

      <div className="space-y-4">
        <Tabs<Onglet>
          value={onglet}
          onChange={changerOnglet}
          tabs={[
            { value: "tous", label: "Tous", count: ongletsCompteurs.tous },
            ...CATEGORIES.map((c) => ({ value: c.value, label: c.label, count: ongletsCompteurs[c.value] })),
          ]}
        />

        {error ? (
          <Card>
            <EmptyState
              title="Les documents n'ont pas pu être chargés"
              description={error.message}
              action={
                <Button type="button" variant="secondary" icon={<RotateCw />} onClick={() => void reload()}>
                  Réessayer
                </Button>
              }
            />
          </Card>
        ) : (
          <DocumentsTable
            documents={lignes}
            totalCategorie={docsOnglet.length}
            loading={loading}
            filtres={filtres}
            onFiltres={(patch) => setFiltres((f) => ({ ...f, ...patch }))}
            compteursVue={compteursVue}
            typeOptions={typeOptions}
            entiteOptions={entiteOptions}
            resolve={resolve}
            canEdit={canEdit}
            onPreview={(doc) => setPreviewId(doc.id)}
            onEdit={(doc) => ouvrirFormulaire({ kind: "edit", doc })}
            onArchive={(doc) => void changerStatut(doc, "archiver")}
            onRestore={restaurer}
            onDelete={setASupprimer}
            onAdd={ajouter}
            busyId={busyId}
          />
        )}
      </div>

      <DocumentPreviewDrawer
        doc={previewDoc}
        onClose={() => setPreviewId(null)}
        resolve={resolve}
        canEdit={canEdit}
        busy={previewDoc !== null && busyId === previewDoc.id}
        onEdit={(doc) => ouvrirFormulaire({ kind: "edit", doc })}
        onReplace={remplacer}
        onArchive={(doc) => void changerStatut(doc, "archiver")}
        onRestore={restaurer}
        onDelete={setASupprimer}
      />

      {form && (
        <DocumentFormModal
          key={form.key}
          mode={form.mode}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            void reload();
          }}
          documents={documents}
          camions={camions}
          chauffeurs={chauffeurs}
          resolve={resolve}
        />
      )}

      {ficheOpen && <FicheVoyageModal onClose={() => setFicheOpen(false)} />}

      <ConfirmModal
        isOpen={aRestaurer !== null}
        onClose={() => setARestaurer(null)}
        onConfirm={() => {
          if (!aRestaurer) return;
          const { doc } = aRestaurer;
          setARestaurer(null);
          void changerStatut(doc, "restaurer");
        }}
        variant="warning"
        title="Restaurer ce document ?"
        confirmLabel="Restaurer"
        message={
          aRestaurer && (
            <>
              « {aRestaurer.doc.nom} » redeviendra le document actif. La version actuelle, « {aRestaurer.conflit.nom} »
              {aRestaurer.conflit.dateExpiration ? ` (échéance ${date(aRestaurer.conflit.dateExpiration)})` : ""}, sera
              archivée.
            </>
          )
        }
      />

      <ConfirmModal
        isOpen={aSupprimer !== null}
        onClose={() => setASupprimer(null)}
        onConfirm={supprimer}
        loading={deleting}
        title="Supprimer définitivement ?"
        confirmLabel="Supprimer"
        message={
          aSupprimer && (
            <>
              « {aSupprimer.nom} » ({libelleType(aSupprimer.categorie, aSupprimer.type)}) et son fichier seront supprimés.
              Cette action est irréversible. Pour conserver une trace, archivez plutôt le document.
            </>
          )
        }
      />
    </div>
  );
}
