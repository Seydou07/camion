"use client";

import { useMemo, useRef, useState } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { useDarkMode } from "@/contexts/DarkModeContext";
import {
  Button,
  Card,
  Input,
  Modal,
  Select,
  Textarea,
  Toast,
  EmptyState,
} from "@/components/ui";
import { cn, formatDate } from "@/lib/utils";
import {
  DocCategorie,
  entiteTypePourCategorie,
  statutDocument,
  typesPourCategorie,
  DocTypeConfig,
} from "@/lib/documents";

interface CamionItem {
  id: number;
  immatriculation: string;
  marque: string;
  modele?: string | null;
  statut: string;
  photo?: string | null;
}

interface ChauffeurItem {
  id: number;
  nom: string;
  prenom?: string | null;
  numeroPermis?: string | null;
  statut: string;
}

interface VoyageItem {
  id: number;
  numeroVoyage: string;
  destination: string;
  dateDebut: string;
  dateFin?: string | null;
  kilometrageDepart: number;
  kilometrageArrivee?: number | null;
  statut: string;
  camion?: { id: number; immatriculation: string } | null;
  chauffeur?: { id: number; nom: string; prenom?: string | null } | null;
}

interface DocumentItem {
  id: number;
  nom: string;
  type: string;
  categorie: string;
  entiteType: string;
  entiteId?: number | null;
  reference?: string | null;
  dateExpiration?: string | null;
  notes?: string | null;
  cheminFichier: string;
  nomFichier?: string | null;
  mimeType?: string | null;
  tailleOctets?: number | null;
  statut: string;
  createdAt: string;
}

const TABS: { key: DocCategorie; label: string; icon: React.ReactNode }[] = [
  {
    key: "vehicule",
    label: "Véhicules",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 18.75a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h6m-9 0H3.375a1.125 1.125 0 01-1.125-1.125V14.25m17.25 4.5a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h1.125c.621 0 1.129-.504 1.09-1.124a17.902 17.902 0 00-3.213-9.193 2.056 2.056 0 00-1.58-.86H14.25M16.5 18.75h-2.25m0-11.177v-.958c0-.568-.422-1.048-.987-1.106a48.554 48.554 0 00-10.026 0 1.106 1.106 0 00-.987 1.106v7.635m12-6.677v6.677m0 4.5v-4.5m0 0h-12" />
      </svg>
    ),
  },
  {
    key: "chauffeur",
    label: "Chauffeurs",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
      </svg>
    ),
  },
  {
    key: "voyage",
    label: "Voyages",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5" />
      </svg>
    ),
  },
  {
    key: "entreprise",
    label: "Entreprise",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 21h19.5m-18-18v18m10.5-18v18m6-13.5V21M6.75 6.75h.75m-.75 3h.75m-.75 3h.75m3-6h.75m-.75 3h.75m-.75 3h.75M6.75 21v-3.375c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21" />
      </svg>
    ),
  },
];

function labelType(types: DocTypeConfig[], value: string): string {
  return types.find((t) => t.value === value)?.label || value;
}

function tailleFormatee(octets?: number | null): string {
  if (!octets) return "";
  if (octets < 1024 * 1024) return `${Math.round(octets / 1024)} Ko`;
  return `${(octets / (1024 * 1024)).toFixed(1)} Mo`;
}

export default function DocumentsPage() {
  const { darkMode } = useDarkMode();

  const [activeTab, setActiveTab] = useState<DocCategorie>("vehicule");

  const { data: camionsData, isLoading: loadingCamions, mutate: mutateCamionsList } = useSWR<CamionItem[]>("/api/camions", fetcher);
  const camions = Array.isArray(camionsData) ? camionsData : [];
  const { data: chauffeursData, isLoading: loadingChauffeurs } = useSWR<ChauffeurItem[]>("/api/chauffeurs", fetcher);
  const chauffeurs = Array.isArray(chauffeursData) ? chauffeursData : [];
  const { data: voyagesData, isLoading: loadingVoyages } = useSWR<VoyageItem[]>("/api/voyages", fetcher);
  const voyages = Array.isArray(voyagesData) ? voyagesData : [];
  const loadingLists = loadingCamions || loadingChauffeurs || loadingVoyages;

  const {
    data: documentsAllData,
    isLoading: loadingDocs,
    mutate: mutateDocuments,
  } = useSWR<DocumentItem[]>(`/api/documents?categorie=${activeTab}&statut=tous`, fetcher);
  const documentsAll = Array.isArray(documentsAllData) ? documentsAllData : [];
  const rechargerDocuments = () => mutateDocuments();

  const [selectedCamionIdState, setSelectedCamionIdState] = useState<number | null>(null);
  const [selectedChauffeurIdState, setSelectedChauffeurIdState] = useState<number | null>(null);
  const [selectedVoyageIdState, setSelectedVoyageIdState] = useState<number | null>(null);

  const [entitySearch, setEntitySearch] = useState("");
  const [docSearch, setDocSearch] = useState("");
  const [showArchives, setShowArchives] = useState(false);
  const [typeFilter, setTypeFilter] = useState("tous");

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editDoc, setEditDoc] = useState<DocumentItem | null>(null);
  const [confirmArchive, setConfirmArchive] = useState<DocumentItem | null>(null);
  const [confirmRestore, setConfirmRestore] = useState<DocumentItem | null>(null);

  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info"; visible: boolean }>({ message: "", type: "success", visible: false });
  const showToast = (message: string, type: "success" | "error" | "info" = "success") =>
    setToast({ message, type, visible: true });

  const photoInputRef = useRef<HTMLInputElement>(null);

  const changerOnglet = (tab: DocCategorie) => {
    if (tab === activeTab) return;
    setActiveTab(tab);
    setShowArchives(false);
    setTypeFilter("tous");
    setDocSearch("");
    setEntitySearch("");
  };

  const selectedCamionId = selectedCamionIdState ?? camions[0]?.id ?? null;
  const selectedChauffeurId = selectedChauffeurIdState ?? chauffeurs[0]?.id ?? null;
  const selectedVoyageId = selectedVoyageIdState ?? voyages[0]?.id ?? null;

  const selectedEntiteId =
    activeTab === "vehicule"
      ? selectedCamionId
      : activeTab === "chauffeur"
        ? selectedChauffeurId
        : activeTab === "voyage"
          ? selectedVoyageId
          : null;

  const selectedCamion = camions.find((c) => c.id === selectedCamionId) || null;
  const selectedChauffeur = chauffeurs.find((c) => c.id === selectedChauffeurId) || null;

  const documentsEntite = useMemo(
    () =>
      documentsAll.filter((d) =>
        d.entiteId === selectedEntiteId && d.entiteType === entiteTypePourCategorie(activeTab)
      ),
    [documentsAll, activeTab, selectedEntiteId]
  );

  const documentsActifs = documentsEntite.filter((d) => d.statut === "actif");
  const documentsArchives = documentsEntite.filter((d) => d.statut === "archive");

  const nbExpires = documentsActifs.filter(
    (d) => statutDocument(d.dateExpiration).key === "expire"
  ).length;
  const nbProches = documentsActifs.filter(
    (d) => statutDocument(d.dateExpiration).key === "proche"
  ).length;

  const compteurPourEntite = (entiteId: number) => {
    const docs = documentsAll.filter(
      (d) => d.entiteId === entiteId && d.statut === "actif"
    );
    return {
      expires: docs.filter((d) => statutDocument(d.dateExpiration).key === "expire").length,
      proches: docs.filter((d) => statutDocument(d.dateExpiration).key === "proche").length,
      total: docs.length,
    };
  };

  const documentsAffiches = useMemo(() => {
    let liste = showArchives ? [...documentsActifs, ...documentsArchives] : documentsActifs;
    if (typeFilter !== "tous") liste = liste.filter((d) => d.type === typeFilter);
    if (docSearch.trim()) {
      const q = docSearch.toLowerCase();
      liste = liste.filter(
        (d) =>
          d.nom.toLowerCase().includes(q) ||
          (d.reference || "").toLowerCase().includes(q)
      );
    }
    return liste.sort((a, b) => {
      const sa = a.statut === "archive" ? 1 : 0;
      const sb = b.statut === "archive" ? 1 : 0;
      if (sa !== sb) return sa - sb;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [showArchives, documentsActifs, documentsArchives, typeFilter, docSearch]);

  const entitesFiltrees = useMemo(() => {
    const q = entitySearch.toLowerCase();
    if (activeTab === "vehicule") {
      return camions.filter(
        (c) =>
          !q ||
          c.immatriculation.toLowerCase().includes(q) ||
          `${c.marque} ${c.modele || ""}`.toLowerCase().includes(q)
      );
    }
    if (activeTab === "chauffeur") {
      return chauffeurs.filter(
        (c) =>
          !q ||
          `${c.nom} ${c.prenom || ""}`.toLowerCase().includes(q) ||
          (c.numeroPermis || "").toLowerCase().includes(q)
      );
    }
    if (activeTab === "voyage") {
      return voyages.filter(
        (v) =>
          !q ||
          v.numeroVoyage.toLowerCase().includes(q) ||
          v.destination.toLowerCase().includes(q) ||
          v.camion?.immatriculation?.toLowerCase().includes(q)
      );
    }
    return [];
  }, [activeTab, camions, chauffeurs, voyages, entitySearch]);

  const voyagesClotures = useMemo(
    () => voyages.filter((v) => v.statut === "CLOTURE"),
    [voyages]
  );

  const telechargerFiche = async (voyage: VoyageItem) => {
    try {
      const res = await fetch(`/api/voyages/${voyage.id}/fiche`);
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Fiche_Voyage_${voyage.numeroVoyage}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast("Fiche de voyage téléchargée");
    } catch {
      showToast("Erreur lors de la génération de la fiche PDF", "error");
    }
  };

  const uploaderPhoto = async (file: File) => {
    if (!selectedCamion) return;
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await fetch(`/api/camions/${selectedCamion.id}/photo`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      mutateCamionsList(
        (prev) =>
          Array.isArray(prev)
            ? prev.map((c) => (c.id === selectedCamion.id ? { ...c, photo: data.photo } : c))
            : prev,
        { revalidate: false }
      );
      showToast("Photo du véhicule mise à jour");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Erreur d'upload", "error");
    }
  };

  const archiverDocument = async (doc: DocumentItem) => {
    try {
      const res = await fetch(`/api/documents/${doc.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "archiver" }),
      });
      if (!res.ok) throw new Error();
      await rechargerDocuments();
      showToast(`« ${doc.nom} » archivé — historique conservé`);
    } catch {
      showToast("Erreur lors de l'archivage", "error");
    }
  };

  const restaurerDocument = async (doc: DocumentItem) => {
    try {
      const res = await fetch(`/api/documents/${doc.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restaurer" }),
      });
      if (!res.ok) throw new Error();
      await rechargerDocuments();
      showToast(`« ${doc.nom} » restauré comme document actif`);
    } catch {
      showToast("Erreur lors de la restauration", "error");
    }
  };

  const panelBg = darkMode ? "bg-slate-900 border-slate-800" : "bg-white border-slate-100";
  const textMain = darkMode ? "text-slate-100" : "text-slate-800";
  const textMuted = darkMode ? "text-slate-400" : "text-slate-500";

  return (
    <div className="space-y-6">
      <Toast
        message={toast.message}
        type={toast.type}
        isVisible={toast.visible}
        onClose={() => setToast((t) => ({ ...t, visible: false }))}
      />

      {/* Onglets */}
      <div className="flex flex-wrap items-center gap-2">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => changerOnglet(tab.key)}
            className={cn(
              "flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wide transition-all cursor-pointer border",
              activeTab === tab.key
                ? darkMode
                  ? "bg-fleet-blue/20 text-white border-fleet-blue"
                  : "bg-fleet-blue/10 text-fleet-blue border-fleet-blue/30"
                : darkMode
                  ? "text-slate-400 border-slate-700 hover:bg-slate-800 hover:text-white"
                  : "text-slate-500 border-slate-200 hover:bg-slate-50 hover:text-fleet-blue"
            )}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* master-detail */}
      <div className={cn("grid grid-cols-1 gap-5", activeTab !== "entreprise" && "lg:grid-cols-[340px_1fr]")}>
          {/* Liste entités */}
          {activeTab !== "entreprise" && (
          <Card className={cn("overflow-hidden flex flex-col max-h-[70vh]", panelBg)}>
            <div className="p-3 border-b border-slate-100 dark:border-slate-800 space-y-3">
              <Input
                placeholder="Rechercher..."
                value={entitySearch}
                onChange={(e) => setEntitySearch(e.target.value)}
              />
              <div className="flex gap-2">
                <span className={cn("inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[10px] font-bold", nbExpires > 0 ? "bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-300" : "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300")}>
                  <span className={cn("w-1.5 h-1.5 rounded-full flex-shrink-0", nbExpires > 0 ? "bg-red-500" : "bg-emerald-500")} />
                  {nbExpires} expiré{nbExpires > 1 ? "s" : ""}
                </span>
                <span className={cn("inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[10px] font-bold", nbProches > 0 ? "bg-orange-50 text-orange-600 dark:bg-orange-950/50 dark:text-orange-300" : "bg-slate-50 text-slate-400 dark:bg-slate-800 dark:text-slate-500")}>
                  <span className={cn("w-1.5 h-1.5 rounded-full flex-shrink-0", nbProches > 0 ? "bg-orange-500" : "bg-slate-400 dark:bg-slate-600")} />
                  {nbProches} bientôt
                </span>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto">
              {loadingLists ? (
                <p className={cn("p-6 text-center text-xs", textMuted)}>Chargement...</p>
              ) : entitesFiltrees.length === 0 ? (
                <p className={cn("p-6 text-center text-xs", textMuted)}>Aucun résultat</p>
              ) : (
                entitesFiltrees.map((entite) => {
                  const id = entite.id;
                  const compteurs = compteurPourEntite(id);
                  const isSelected =
                    activeTab === "vehicule" ? id === selectedCamionId
                      : activeTab === "chauffeur" ? id === selectedChauffeurId
                        : id === selectedVoyageId;
                  const camion = entite as unknown as CamionItem;
                  const chauffeur = entite as unknown as ChauffeurItem;
                  return (
                    <button
                      key={id}
                      onClick={() =>
                        activeTab === "vehicule"
                          ? setSelectedCamionIdState(id)
                          : activeTab === "chauffeur"
                            ? setSelectedChauffeurIdState(id)
                            : setSelectedVoyageIdState(id)
                      }
                      className={cn(
                        "w-full flex items-center gap-3 px-4 py-3 border-b transition-all text-left cursor-pointer",
                        darkMode ? "border-slate-800" : "border-slate-50",
                        isSelected
                          ? darkMode
                            ? "bg-fleet-blue/15"
                            : "bg-fleet-blue/5"
                          : darkMode
                            ? "hover:bg-slate-800/60"
                            : "hover:bg-slate-50"
                      )}
                    >
                      {activeTab === "vehicule" ? (
                        camion.photo ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={camion.photo} alt="" className="w-10 h-10 rounded-xl object-cover flex-shrink-0 border border-slate-200 dark:border-slate-700" />
                        ) : (
                          <span className={cn("w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0", darkMode ? "bg-slate-800 text-slate-500" : "bg-slate-100 text-slate-400")}>
                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 18.75a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h6m-9 0H3.375a1.125 1.125 0 01-1.125-1.125V14.25m17.25 4.5a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h1.125c.621 0 1.129-.504 1.09-1.124a17.902 17.902 0 00-3.213-9.193 2.056 2.056 0 00-1.58-.86H14.25M16.5 18.75h-2.25m0-11.177v-.958c0-.568-.422-1.048-.987-1.106a48.554 48.554 0 00-10.026 0 1.106 1.106 0 00-.987 1.106v7.635m12-6.677v6.677m0 4.5v-4.5m0 0h-12" />
                            </svg>
                          </span>
                        )
                      ) : activeTab === "chauffeur" ? (
                        <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-fleet-blue to-fleet-blue-dark text-white flex items-center justify-center text-xs font-black flex-shrink-0">
                          {(chauffeur.nom || "?").charAt(0)}
                        </span>
                      ) : (
                        <span className={cn("w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0", darkMode ? "bg-amber-900/30 text-amber-400" : "bg-amber-100 text-amber-600")}>
                          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5" />
                          </svg>
                        </span>
                      )}
                      <span className="flex-1 min-w-0">
                        <span className={cn("block text-sm font-bold truncate", textMain)}>
                          {activeTab === "vehicule"
                            ? camion.immatriculation
                            : activeTab === "chauffeur"
                              ? `${chauffeur.nom} ${chauffeur.prenom || ""}`
                              : `${(entite as unknown as VoyageItem).numeroVoyage}`}
                        </span>
                        <span className={cn("block text-[11px] truncate", textMuted)}>
                          {activeTab === "vehicule"
                            ? `${camion.marque} ${camion.modele || ""}`.trim()
                            : activeTab === "chauffeur"
                              ? `Permis : ${chauffeur.numeroPermis || "—"}`
                              : (entite as unknown as VoyageItem).destination}
                        </span>
                      </span>
                      <span className="flex flex-col items-end gap-0.5 flex-shrink-0">
                        {compteurs.expires > 0 && (
                          <span className="inline-flex min-w-[22px] h-[22px] px-1 rounded-full bg-red-500 text-white text-[10px] font-black items-center justify-center">
                            {compteurs.expires}
                          </span>
                        )}
                        {compteurs.proches > 0 && (
                          <span className="inline-flex min-w-[22px] h-[22px] px-1 rounded-full bg-orange-400 text-white text-[10px] font-black items-center justify-center">
                            {compteurs.proches}
                          </span>
                        )}
                        {compteurs.expires === 0 && compteurs.proches === 0 && compteurs.total > 0 && (
                          <span className="inline-flex w-[22px] h-[22px] rounded-full bg-emerald-500 text-white items-center justify-center">
                            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                            </svg>
                          </span>
                        )}
                        {compteurs.total === 0 && (
                          <span className={cn("text-[10px] font-bold", textMuted)}>0 doc</span>
                        )}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </Card>
          )}

          {/* Détail */}
          <Card className={cn("overflow-hidden", panelBg)}>
            {!selectedEntiteId && activeTab !== "entreprise" ? (
              <EmptyState
                icon={
                  <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12.75V12A2.25 2.25 0 014.5 9.75h15A2.25 2.25 0 0121.75 12v.75m-8.69-6.44l-2.12-2.12a1.5 1.5 0 00-1.061-.44H4.5A2.25 2.25 0 002.25 6v12a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9a2.25 2.25 0 00-2.25-2.25h-5.379a1.5 1.5 0 01-1.06-.44z" />
                  </svg>
                }
                title="Sélectionnez un élément"
                description={`Choisissez un ${activeTab === "vehicule" ? "véhicule" : activeTab === "chauffeur" ? "chauffeur" : "voyage"} dans la liste pour voir et gérer ses documents.`}
              />
            ) : (
              <>
                {/* En-tête entité */}
                <div className={cn("p-5 border-b flex flex-wrap items-center gap-4", darkMode ? "border-slate-800 bg-slate-900/60" : "border-slate-100 bg-slate-50/50")}>
                  {activeTab === "vehicule" && selectedCamion && (
                    <>
                      <button
                        onClick={() => photoInputRef.current?.click()}
                        title="Changer la photo du véhicule"
                        className="relative group cursor-pointer flex-shrink-0"
                      >
                        {selectedCamion.photo ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={selectedCamion.photo} alt="" className="w-16 h-16 rounded-2xl object-cover border border-slate-200 dark:border-slate-700" />
                        ) : (
                          <span className={cn("w-16 h-16 rounded-2xl flex items-center justify-center border-2 border-dashed", darkMode ? "bg-slate-800 border-slate-600 text-slate-500" : "bg-white border-slate-300 text-slate-400")}>
                            <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 015.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 00-1.134-.175 2.31 2.31 0 01-1.64-1.055l-.822-1.316a2.192 2.192 0 00-1.736-1.039 48.774 48.774 0 00-5.232 0 2.192 2.192 0 00-1.736 1.039l-.821 1.316z" />
                              <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0zM18.75 10.5h.008v.008h-.008V10.5z" />
                            </svg>
                          </span>
                        )}
                        <span className="absolute inset-0 rounded-2xl bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-[9px] font-bold uppercase">
                          Photo
                        </span>
                      </button>
                      <input
                        ref={photoInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        capture="environment"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) uploaderPhoto(f);
                          e.target.value = "";
                        }}
                      />
                      <div className="flex-1 min-w-0">
                        <h2 className={cn("text-xl font-black tracking-tight", textMain)}>
                          {selectedCamion.immatriculation}
                        </h2>
                        <p className={cn("text-sm font-semibold", textMuted)}>
                          {`${selectedCamion.marque} ${selectedCamion.modele || ""}`.trim()}
                        </p>
                      </div>
                    </>
                  )}
                  {activeTab === "chauffeur" && selectedChauffeur && (
                    <>
                      <span className="w-16 h-16 rounded-2xl bg-gradient-to-br from-fleet-blue to-fleet-blue-dark text-white flex items-center justify-center text-xl font-black flex-shrink-0">
                        {(selectedChauffeur.nom || "?").charAt(0)}
                      </span>
                      <div className="flex-1 min-w-0">
                        <h2 className={cn("text-xl font-black tracking-tight", textMain)}>
                          {`${selectedChauffeur.nom} ${selectedChauffeur.prenom || ""}`}
                        </h2>
                        <p className={cn("text-sm font-semibold", textMuted)}>
                          Permis n° {selectedChauffeur.numeroPermis || "—"}
                        </p>
                      </div>
                    </>
                  )}
                  {activeTab === "voyage" && selectedEntiteId && (() => {
                    const v = voyages.find((x) => x.id === selectedEntiteId);
                    if (!v) return null;
                    return (
                      <>
                        <span className={cn("w-16 h-16 rounded-2xl flex items-center justify-center flex-shrink-0", darkMode ? "bg-amber-900/30 text-amber-400" : "bg-amber-100 text-amber-600")}>
                          <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5" />
                          </svg>
                        </span>
                        <div className="flex-1 min-w-0">
                          <h2 className={cn("text-xl font-black tracking-tight", textMain)}>
                            {v.numeroVoyage}
                          </h2>
                          <p className={cn("text-sm font-semibold", textMuted)}>
                            {v.destination} · {v.camion?.immatriculation || "—"} · {formatDate(v.dateDebut)}
                          </p>
                        </div>
                        {v.statut === "CLOTURE" && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => telechargerFiche(v)}
                            className="text-fleet-blue"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                            </svg>
                            Fiche PDF
                          </Button>
                        )}
                      </>
                    );
                  })()}
                  {activeTab === "entreprise" && (
                    <>
                      <span className={cn("w-16 h-16 rounded-2xl flex items-center justify-center flex-shrink-0", darkMode ? "bg-indigo-900/30 text-indigo-400" : "bg-indigo-100 text-indigo-600")}>
                        <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 21h19.5m-18-18v18m10.5-18v18m6-13.5V21M6.75 6.75h.75m-.75 3h.75m-.75 3h.75m3-6h.75m-.75 3h.75m-.75 3h.75M6.75 21v-3.375c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21" />
                        </svg>
                      </span>
                      <div className="flex-1 min-w-0">
                        <h2 className={cn("text-xl font-black tracking-tight", textMain)}>
                          Documents de l&apos;entreprise
                        </h2>
                        <p className={cn("text-sm font-semibold", textMuted)}>
                          Licence de transport, registre de commerce, assurance flotte, agréments...
                        </p>
                      </div>
                    </>
                  )}
                  <Button size="sm" onClick={() => setAddModalOpen(true)}>
                    + Ajouter un document
                  </Button>
                </div>

                {/* Barre filtres documents */}
                <div className={cn("px-5 py-3 border-b flex flex-wrap items-center gap-3", darkMode ? "border-slate-800" : "border-slate-100")}>
                  <div className="w-44">
                    <Input
                      placeholder="Rechercher un document..."
                      value={docSearch}
                      onChange={(e) => setDocSearch(e.target.value)}
                    />
                  </div>
                  <div className="w-48">
                    <Select
                      value={typeFilter}
                      onChange={setTypeFilter}
                      options={[
                        { value: "tous", label: "Tous les types" },
                        ...typesPourCategorie(activeTab).map((t) => ({
                          value: t.value,
                          label: t.label,
                        })),
                      ]}
                    />
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={showArchives}
                      onChange={(e) => setShowArchives(e.target.checked)}
                      className="w-4 h-4 accent-fleet-blue cursor-pointer"
                    />
                    <span className={cn("text-xs font-semibold", textMuted)}>
                      Voir les archives ({documentsArchives.length})
                    </span>
                  </label>
                </div>

                {/* Liste documents */}
                <div className="divide-y divide-slate-50 dark:divide-slate-800/60">
                  {loadingDocs ? (
                    <p className={cn("p-8 text-center text-xs", textMuted)}>Chargement...</p>
                  ) : documentsAffiches.length === 0 ? (
                    <EmptyState
                      icon={
                        <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                        </svg>
                      }
                      title="Aucun document"
                      description="Ajoutez les documents de cet élément : scan, photo depuis le téléphone ou fichier PDF."
                      action={<Button size="sm" onClick={() => setAddModalOpen(true)}>+ Ajouter</Button>}
                    />
                  ) : (
                    documentsAffiches.map((doc) => {
                      const st = statutDocument(doc.dateExpiration);
                      const isPdf = doc.mimeType === "application/pdf";
                      const estArchive = doc.statut === "archive";
                      return (
                        <div
                          key={doc.id}
                          className={cn(
                            "flex items-center gap-4 px-5 py-4 transition-colors",
                            darkMode ? "hover:bg-slate-800/40" : "hover:bg-slate-50",
                            estArchive && "opacity-55"
                          )}
                        >
                          {isPdf ? (
                            <span className={cn("w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0", darkMode ? "bg-red-950/40 text-red-300" : "bg-red-50 text-red-500")}>
                              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                              </svg>
                            </span>
                          ) : (
                            <a href={doc.cheminFichier} target="_blank" rel="noreferrer" className="flex-shrink-0">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={doc.cheminFichier}
                                alt=""
                                className="w-11 h-11 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
                              />
                            </a>
                          )}

                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className={cn("text-sm font-bold truncate", textMain)}>{doc.nom}</p>
                              <span className={cn("px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide", darkMode ? "bg-slate-800 text-slate-300" : "bg-slate-100 text-slate-600")}>
                                {labelType(typesPourCategorie(activeTab), doc.type)}
                              </span>
                              {estArchive && (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400">
                                  Archivé
                                </span>
                              )}
                            </div>
                            <p className={cn("text-[11px] mt-0.5 truncate", textMuted)}>
                              {[
                                doc.reference ? `Réf. ${doc.reference}` : null,
                                doc.tailleOctets ? tailleFormatee(doc.tailleOctets) : null,
                                formatDate(doc.createdAt),
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          </div>

                          <div className="hidden md:flex flex-col items-end gap-1 flex-shrink-0">
                            <span className={cn("inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold", st.badgeClass)}>
                              <span className={cn("w-1.5 h-1.5 rounded-full", st.dotClass)} />
                              {st.label}
                            </span>
                            {doc.dateExpiration && (
                              <span className={cn("text-[10px] font-semibold", textMuted)}>
                                Échéance : {formatDate(doc.dateExpiration)}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 flex-shrink-0">
                            <a href={doc.cheminFichier} target="_blank" rel="noreferrer">
                              <Button variant="ghost" size="sm" className="!px-3">Ouvrir</Button>
                            </a>
                            {!estArchive && (
                              <Button variant="ghost" size="sm" className="!px-3" onClick={() => setEditDoc(doc)}>
                                Modifier
                              </Button>
                            )}
                            {estArchive ? (
                              <Button variant="secondary" size="sm" className="!px-3" onClick={() => setConfirmRestore(doc)}>
                                Restaurer
                              </Button>
                            ) : (
                              <Button variant="ghost" size="sm" className="!px-3" onClick={() => setConfirmArchive(doc)}>
                                Archiver
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </Card>
        </div>
      )

      {addModalOpen && (
        <ModalAddDocument
          onClose={() => setAddModalOpen(false)}
          categorie={activeTab}
          entiteId={selectedEntiteId}
          entiteLabel={
            activeTab === "vehicule"
              ? selectedCamion?.immatriculation
              : activeTab === "chauffeur"
                ? `${selectedChauffeur?.nom || ""} ${selectedChauffeur?.prenom || ""}`.trim()
                : activeTab === "voyage"
                  ? voyages.find((v) => v.id === selectedEntiteId)?.numeroVoyage
                  : "Entreprise (document global)"
          }
          onUploaded={() => {
            setAddModalOpen(false);
            rechargerDocuments();
            showToast("Document ajouté avec succès");
          }}
          onError={(msg) => showToast(msg, "error")}
        />
      )}

      {editDoc && (
        <ModalEditDocument
          doc={editDoc}
          onClose={() => setEditDoc(null)}
          onSaved={() => {
            setEditDoc(null);
            rechargerDocuments();
            showToast("Document modifié");
          }}
          onError={(msg) => showToast(msg, "error")}
        />
      )}

      <ModalConfirmAction
        isOpen={confirmArchive !== null}
        titre={`Archiver « ${confirmArchive?.nom || ""} » ?`}
        message="Le document sera conservé en archive et restera consultable à tout moment. Rien ne sera supprimé définitivement."
        confirmLabel="Archiver"
        loading={false}
        onClose={() => setConfirmArchive(null)}
        onConfirm={() => {
          if (confirmArchive) archiverDocument(confirmArchive);
          setConfirmArchive(null);
        }}
      />

      <ModalConfirmAction
        isOpen={confirmRestore !== null}
        titre={`Restaurer « ${confirmRestore?.nom || ""} » ?`}
        message="Ce document redeviendra le document actif pour ce type ; l'ancien actif sera automatiquement archivé."
        confirmLabel="Restaurer"
        loading={false}
        onClose={() => setConfirmRestore(null)}
        onConfirm={() => {
          if (confirmRestore) restaurerDocument(confirmRestore);
          setConfirmRestore(null);
        }}
      />
    </div>
  );
}

// ==========================================
// MODALE AJOUT DOCUMENT
// ==========================================
interface ModalAddProps {
  onClose: () => void;
  categorie: DocCategorie;
  entiteId: number | null;
  entiteLabel?: string;
  onUploaded: () => void;
  onError: (msg: string) => void;
}

function ModalAddDocument({
  onClose,
  categorie,
  entiteId,
  entiteLabel,
  onUploaded,
  onError,
}: ModalAddProps) {
  const types = typesPourCategorie(categorie);
  const [type, setType] = useState<string>(types[0]?.value || "autre");
  const [nom, setNom] = useState("");
  const [reference, setReference] = useState("");
  const [dateExpiration, setDateExpiration] = useState("");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const typeConfig = types.find((t) => t.value === type);

  const submit = async () => {
    if (!file) {
      onError("Veuillez choisir ou photographier un document");
      return;
    }
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("nom", nom || typeConfig?.label || "Document");
      fd.append("type", type);
      fd.append("categorie", categorie);
      fd.append("entiteType", entiteTypePourCategorie(categorie));
      fd.append("entiteId", entiteId != null ? String(entiteId) : "");
      fd.append("reference", reference);
      fd.append("dateExpiration", dateExpiration);
      fd.append("notes", notes);
      const res = await fetch("/api/documents", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erreur lors de l'ajout");
      onUploaded();
    } catch (e) {
      onError(e instanceof Error ? e.message : "Erreur lors de l'ajout");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="Ajouter un document" size="md">
      <div className="space-y-4">
        {entiteLabel && (
          <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
            Pour : <span className="text-fleet-blue">{entiteLabel}</span>
          </p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Select
            label="Type de document"
            value={type}
            onChange={(v) => {
              setType(v);
              const conf = types.find((t) => t.value === v);
              if (!nom) setNom(conf?.label || "");
            }}
            options={types.map((t) => ({ value: t.value, label: t.label }))}
          />
          <Input
            label="Nom du document"
            value={nom}
            onChange={(e) => setNom(e.target.value)}
            placeholder="Ex : Carte grise 2026"
          />
          <Input
            label="Référence (optionnel)"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="N° police, quittance..."
          />
          <Input
            label={`Date d'échéance${typeConfig?.avecExpiration === false ? " (non applicable)" : " (optionnelle)"}`}
            type="date"
            value={dateExpiration}
            onChange={(e) => setDateExpiration(e.target.value)}
          />
        </div>

        <Textarea
          label="Notes (optionnel)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
        />

        <div className="space-y-2">
          <label className="block text-[10px] font-black uppercase text-slate-400 ml-1">Fichier</label>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant={file ? "secondary" : "primary"}
              onClick={() => cameraRef.current?.click()}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 015.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 00-1.134-.175 2.31 2.31 0 01-1.64-1.055l-.822-1.316a2.192 2.192 0 00-1.736-1.039 48.774 48.774 0 00-5.232 0 2.192 2.192 0 00-1.736 1.039l-.821 1.316z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0zM18.75 10.5h.008v.008h-.008V10.5z" />
              </svg>
              Photographier
            </Button>
            <Button
              type="button"
              variant={file ? "secondary" : "ghost"}
              onClick={() => fileRef.current?.click()}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M18.375 12.739l-7.693 7.693a4.5 4.5 0 01-6.364-6.364l10.94-10.94A3 3 0 1119.5 7.372L8.552 18.32m.009-.01l-.01.01m5.699-9.941l-7.81 7.81a1.5 1.5 0 002.112 2.13" />
              </svg>
              Choisir un fichier
            </Button>
          </div>
          <input
            ref={cameraRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setFile(f);
              e.target.value = "";
            }}
          />
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setFile(f);
              e.target.value = "";
            }}
          />
          {file && (
            <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
              <span className="inline-flex items-center gap-1.5">
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                </svg>
                {file.name} ({tailleFormatee(file.size)})
              </span>
            </p>
          )}
          <p className="text-[10px] text-slate-400">
            JPG, PNG ou PDF · 8 Mo maximum · Sur téléphone, « Photographier » ouvre directement l&apos;appareil photo.
          </p>
        </div>

        <div className="flex justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Annuler
          </Button>
          <Button onClick={submit} loading={saving}>
            Ajouter le document
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// ==========================================
// MODALE ÉDITION DOCUMENT
// ==========================================
interface ModalEditProps {
  doc: DocumentItem;
  onClose: () => void;
  onSaved: () => void;
  onError: (msg: string) => void;
}

function ModalEditDocument({ doc, onClose, onSaved, onError }: ModalEditProps) {
  const types = typesPourCategorie(doc.categorie as DocCategorie);
  const [nom, setNom] = useState(doc.nom);
  const [reference, setReference] = useState(doc.reference || "");
  const [dateExpiration, setDateExpiration] = useState(
    doc.dateExpiration ? new Date(doc.dateExpiration).toISOString().slice(0, 10) : ""
  );
  const [notes, setNotes] = useState(doc.notes || "");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!nom.trim()) {
      onError("Le nom du document est requis");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/documents/${doc.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nom,
          reference,
          dateExpiration: dateExpiration || null,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erreur lors de la modification");
      onSaved();
    } catch (e) {
      onError(e instanceof Error ? e.message : "Erreur lors de la modification");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="Modifier le document" size="md">
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Select
            label="Type"
            value={doc.type}
            disabled
            options={[{ value: doc.type, label: labelType(types, doc.type) }]}
          />
          <Input label="Nom du document" value={nom} onChange={(e) => setNom(e.target.value)} />
          <Input
            label="Référence"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="N° police, quittance..."
          />
          <Input
            label="Date d'échéance"
            type="date"
            value={dateExpiration}
            onChange={(e) => setDateExpiration(e.target.value)}
          />
        </div>
        <Textarea label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />

        <div className="flex justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Annuler
          </Button>
          <Button onClick={submit} loading={saving}>
            Enregistrer
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// ==========================================
// MODALE CONFIRMATION GÉNÉRIQUE
// ==========================================
interface ModalConfirmProps {
  isOpen: boolean;
  titre: string;
  message: string;
  confirmLabel: string;
  loading: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

function ModalConfirmAction({
  isOpen,
  titre,
  message,
  confirmLabel,
  loading,
  onClose,
  onConfirm,
}: ModalConfirmProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={titre} size="sm">
      <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">{message}</p>
      <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-slate-100 dark:border-slate-800">
        <Button variant="ghost" onClick={onClose} disabled={loading}>
          Annuler
        </Button>
        <Button variant="danger" onClick={onConfirm} loading={loading} className="!bg-red-600 hover:!bg-red-700 !text-white">
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}
