"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { useSession } from "next-auth/react";
import useSWR from "swr";
import {
  Button,
  Input,
  Select,
  DataTable,
  Modal,
  Toast,
  Skeleton,
  TableCard,
  Pagination,
} from "@/components/ui";
import { fetcher } from "@/lib/fetcher";
import { formatDate, formatMontant, formatMontantAbrege } from "@/lib/utils";

// Définition des interfaces pour une meilleure sécurité de typage
interface Camion {
  id: string | number;
  immatriculation: string;
  marque?: string;
  modele?: string;
  dotationAnnuelle?: number;
  budgetRestant?: number;
  budgetConsomme?: number;
}

interface Recu {
  id: number;
  cheminImage: string;
  nomFichier?: string | null;
  mimeType?: string | null;
  tailleOctets?: number | null;
  montantRecu: number;
  commentaire?: string | null;
}

interface Mouvement {
  id: string | number;
  dateOperation: string;
  stationService?: string;
  typeOperation: 'PREVISION' | 'DEPENSE' | 'COMPLEMENT' | 'AJUSTEMENT';
  montant: number;
  recus?: Recu[];
}

interface Dossier {
  id: string | number;
  voyage?: { numeroVoyage: string };
  camion?: Camion;
  chauffeur?: { nom: string; prenom?: string };
  totalDepenses: number;
  totalComplements?: number;
  statut: string;
  createdAt: string;
  mouvements?: Mouvement[];
}

export default function CarburantPage() {
  const [search, setSearch] = useState("");
  const [filterCamion, setFilterCamion] = useState("tous");
  const [filterStatut, setFilterStatut] = useState("tous");

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Debounced search
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 400);
    return () => clearTimeout(timer);
  }, [search]);

  // Modals
  const [selectedDossier, setSelectedDossier] = useState<Dossier | null>(null);
  const [isAddMovementModalOpen, setIsAddMovementModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Aperçu A4 de la fiche dossier carburant
  const [ficheDossier, setFicheDossier] = useState<Dossier | null>(null);
  const [fichePdfUrl, setFichePdfUrl] = useState<string | null>(null);
  const [ficheLoading, setFicheLoading] = useState(false);

  const handleVoirFiche = async (dossier: Dossier) => {
    setFicheDossier(dossier);
    setFicheLoading(true);
    try {
      const res = await fetch(`/api/carburant/${dossier.id}/fiche`);
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      setFichePdfUrl(URL.createObjectURL(blob));
    } catch {
      setToastMessage("Erreur lors de la génération de la fiche PDF");
      setToastType("error");
      setShowToast(true);
      setFicheDossier(null);
    } finally {
      setFicheLoading(false);
    }
  };

  const handleFermerFiche = () => {
    if (fichePdfUrl) URL.revokeObjectURL(fichePdfUrl);
    setFichePdfUrl(null);
    setFicheDossier(null);
  };

  const handleTelechargerFiche = () => {
    if (!fichePdfUrl || !ficheDossier) return;
    const a = document.createElement("a");
    a.href = fichePdfUrl;
    a.download = `Dossier_Carburant_${ficheDossier.id}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };
     
  // Receipt-only upload (attach to existing movement)
  const [isAddRecuModalOpen, setIsAddRecuModalOpen] = useState(false);
  const [recuTargetMvtId, setRecuTargetMvtId] = useState<number | null>(null);
  const [recuTargetCarburantId, setRecuTargetCarburantId] = useState<number | null>(null);
  const [recuOnlyFiles, setRecuOnlyFiles] = useState<File[]>([]);
  const [recuOnlyPreviews, setRecuOnlyPreviews] = useState<
    { url: string; fileName: string; mimeType: string; size: number; previewUrl: string }[]
  >([]);
  const [uploadingRecuOnly, setUploadingRecuOnly] = useState(false);

  // Mouvement form fields
  const [mouvementDossierId, setMouvementDossierId] = useState("");
  const [typeOperation, setTypeOperation] = useState("DEPENSE");
  const [montant, setMontant] = useState("");
  const [commentaire, setCommentaire] = useState("");

  // Multi-receipts state
  const [receiptFiles, setReceiptFiles] = useState<File[]>([]);
  const [receiptPreviews, setReceiptPreviews] = useState<
    { url: string; fileName: string; mimeType: string; size: number; previewUrl: string }[]
  >([]);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);

  // Toasts
  const [toastMessage, setToastMessage] = useState("");
  const [toastType, setToastType] = useState<"success" | "error">("success");
  const [showToast, setShowToast] = useState(false);

  const { data: session } = useSession();
  const isEditor = (session?.user as any)?.role !== "utilisateur";

  const dossiersQuery = new URLSearchParams();
  if (debouncedSearch) dossiersQuery.append("search", debouncedSearch);
  if (filterCamion && filterCamion !== "tous") dossiersQuery.append("camionId", filterCamion);
  if (filterStatut && filterStatut !== "tous") dossiersQuery.append("statut", filterStatut);
  const dossiersUrl = `/api/carburant?${dossiersQuery.toString()}`;

  const { data: dossiersData, isLoading: loading, mutate: mutateDossiers } = useSWR<Dossier[]>(dossiersUrl, fetcher);
  const dossiers = Array.isArray(dossiersData) ? dossiersData : [];
  const fetchDossiers = () => mutateDossiers();

  const { data: camionsData, mutate: mutateCamions } = useSWR<Camion[]>("/api/camions", fetcher);
  const camions = Array.isArray(camionsData) ? camionsData : [];
  const fetchCamions = () => mutateCamions();

  // Stats
  const stats = useMemo(() => {
    const totalDepenses = dossiers?.reduce((sum, d) => sum + (d.totalDepenses || 0), 0) || 0;
    const totalComplements = dossiers?.reduce((sum, d) => sum + (d.totalComplements || 0), 0) || 0;
    const enCours = dossiers?.filter(d => d.statut === "EN_COURS")?.length || 0;
    const dossiersAvecComplements = dossiers?.filter(d => (d.totalComplements || 0) > 0)?.length || 0;
    return { totalDepenses, totalComplements, enCours, dossiersAvecComplements };
  }, [dossiers]);

  // Pagination logic
  const paginatedDossiers = useMemo(() => {
    if (!dossiers) return [];
    const start = (currentPage - 1) * pageSize;
    return dossiers.slice(start, start + pageSize);
  }, [dossiers, currentPage, pageSize]);

  const totalPages = Math.ceil((dossiers?.length || 0) / pageSize);

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, filterCamion, filterStatut, pageSize]);

  useEffect(() => {
    return () => {
      receiptPreviews.forEach((r) => {
        if (r.previewUrl.startsWith("blob:")) URL.revokeObjectURL(r.previewUrl);
      });
    };
  }, [receiptPreviews]);

  const uploadReceiptFiles = async (files: File[]) => {
    setUploadingReceipt(true);
    const uploaded: typeof receiptPreviews = [];
    for (const file of files) {
      try {
        const formData = new FormData();
        formData.append("file", file);
        const response = await fetch("/api/uploads/receipts", { method: "POST", body: formData });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Échec du téléversement");
        uploaded.push({
          url: data.url,
          fileName: data.fileName,
          mimeType: data.mimeType,
          size: data.size,
          previewUrl: URL.createObjectURL(file),
        });
      } catch (error) {
        console.error(error);
        setToastMessage(`Erreur pour ${file.name}: ${(error as Error).message}`);
        setToastType("error");
        setShowToast(true);
      }
    }
    setReceiptPreviews((prev) => [...prev, ...uploaded]);
    setUploadingReceipt(false);
  };

  // Upload recu files and return uploaded previews (reusable)
  const uploadRecuOnlyFiles = async (files: File[]): Promise<typeof recuOnlyPreviews> => {
    setUploadingRecuOnly(true);
    const uploaded: typeof recuOnlyPreviews = [];
    for (const file of files) {
      try {
        const formData = new FormData();
        formData.append("file", file);
        const res = await fetch("/api/uploads/receipts", { method: "POST", body: formData });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Échec du téléversement");
        uploaded.push({
          url: data.url,
          fileName: data.fileName,
          mimeType: data.mimeType,
          size: data.size,
          previewUrl: URL.createObjectURL(file),
        });
      } catch (error) {
        console.error(error);
        setToastMessage(`Erreur pour ${file.name}: ${(error as Error).message}`);
        setToastType("error");
        setShowToast(true);
      }
    }
    setRecuOnlyPreviews((prev) => [...prev, ...uploaded]);
    setUploadingRecuOnly(false);
    return uploaded;
  };

  const handleOpenAddRecuModal = (carburantId: number, mouvementId: number) => {
    setRecuTargetCarburantId(carburantId);
    setRecuTargetMvtId(mouvementId);
    setRecuOnlyFiles([]);
    setRecuOnlyPreviews([]);
    setUploadingRecuOnly(false);
    setIsAddRecuModalOpen(true);
  };

  const handleAddRecuToMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recuTargetCarburantId || !recuTargetMvtId || recuOnlyPreviews.length === 0) return;
    setIsSubmitting(true);

    try {

      // Send each receipt to the existing movement
      for (const r of recuOnlyPreviews) {
        const res = await fetch(
          `/api/carburant/${recuTargetCarburantId}/mouvements/${recuTargetMvtId}/recus`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              cheminImage: r.url,
              montantRecu: 0, // no extra cost, just attaching the file
              nomFichier: r.fileName,
              mimeType: r.mimeType,
              tailleOctets: r.size,
            }),
          }
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Erreur lors de l'ajout du reçu");
      }

      setToastMessage("Reçu(s) ajouté(s) avec succès");
      setToastType("success");
      setShowToast(true);
      setIsAddRecuModalOpen(false);

      // Refresh the selected dossier
      if (selectedDossier) {
        const res = await fetch(`/api/carburant/${selectedDossier.id}`);
        const updated = await res.json();
        if (!updated.error) setSelectedDossier(updated);
      }
    } catch (error) {
      setToastMessage((error as Error).message || "Erreur");
      setToastType("error");
      setShowToast(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenAddMovementModal = (dossierId?: string) => {
    setMouvementDossierId(dossierId || "");
    setTypeOperation("DEPENSE");
    setMontant("");
    setCommentaire("");
    setReceiptFiles([]);
    setReceiptPreviews([]);
    setUploadingReceipt(false);
    setIsAddMovementModalOpen(true);
  };

  const handleAddMovement = (e: React.FormEvent) => {
    e.preventDefault();

    if (!mouvementDossierId) {
      setToastMessage("Veuillez sélectionner un dossier.");
      setToastType("error");
      setShowToast(true);
      return;
    }

    if (uploadingReceipt) {
      setToastMessage("Attendez que le reçu soit téléversé avant d'enregistrer.");
      setToastType("error");
      setShowToast(true);
      return;
    }

    setIsSubmitting(true);

    const receiptsPayload = receiptPreviews.map((r) => ({
      url: r.url,
      fileName: r.fileName,
      mimeType: r.mimeType,
      size: r.size,
      montantRecu: parseFloat(montant),
    }));

    const payload = {
      typeOperation,
      montant: parseFloat(montant),
      commentaire,
      receipts: receiptsPayload.length > 0 ? receiptsPayload : undefined,
    };

    fetch(`/api/carburant/${mouvementDossierId}/mouvements`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
      .then((res) => res.json())
      .then((data) => {
        setIsSubmitting(false);
        if (data.error) {
          setToastMessage(data.error);
          setToastType("error");
          setShowToast(true);
        } else {
          setToastMessage("Mouvement enregistré avec succès");
          setToastType("success");
          setShowToast(true);
          setIsAddMovementModalOpen(false);
          fetchDossiers();
          fetchCamions();

          // Re-fetch the selected dossier with fresh data (includes recus)
          if (selectedDossier && String(selectedDossier.id) === String(mouvementDossierId)) {
            fetch(`/api/carburant/${mouvementDossierId}`)
              .then((res) => res.json())
              .then((updated) => {
                if (updated && !updated.error) setSelectedDossier(updated);
              });
          }
        }
      })
      .catch((err) => {
        setIsSubmitting(false);
        setToastMessage("Une erreur est survenue");
        setToastType("error");
        setShowToast(true);
        console.error(err);
      });
  };

  const getStatusBadge = (statut: string) => {
    if (statut === "EN_COURS" || statut === "en_cours") {
      return (
        <span className="bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-900/50 px-2 py-1 rounded-md text-[9px] font-bold uppercase tracking-wider animate-pulse">
          En cours
        </span>
      );
    }
    return (
      <span className="bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/50 px-2 py-1 rounded-md text-[9px] font-bold uppercase tracking-wider">
        Clôturé
      </span>
    );
  };

  const getTypeOperationBadge = (type: string) => {
    const colors: Record<string, string> = {
      PREVISION: "bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-900/50",
      DEPENSE: "bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-900/50",
      COMPLEMENT: "bg-orange-50 dark:bg-orange-950/30 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-900/50",
      AJUSTEMENT: "bg-purple-50 dark:bg-purple-950/30 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-900/50",
    };
    const color = colors[type] || "bg-slate-50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700";
    return (
      <span className={`px-2 py-1 rounded-md text-[9px] font-bold uppercase tracking-wider border ${color}`}>
        {type}
      </span>
    );
  };

  const getBudgetVehiculeTotal = (dossier: Dossier | null) =>
    dossier?.camion?.dotationAnnuelle || 0;

  const getBudgetVehiculeRestant = (dossier: Dossier | null) => {
    if (typeof dossier?.camion?.budgetRestant === "number") {
      return dossier.camion.budgetRestant;
    }

    const budgetTotal = getBudgetVehiculeTotal(dossier);
    const budgetConsomme = dossier?.camion?.budgetConsomme || 0;
    return budgetTotal - budgetConsomme;
  };

  const getUtilisationBudgetVehicule = (dossier: Dossier | null) => {
    const budgetTotal = getBudgetVehiculeTotal(dossier);
    if (budgetTotal <= 0) return 0;
    return Math.round(((dossier?.totalDepenses || 0) / budgetTotal) * 100);
  };

  const columns = [
    {
      key: "date",
      header: "Date",
      className: "w-28",
      render: (item: Dossier) => (
        <span className="text-xs font-bold tracking-wide text-slate-500 dark:text-slate-400">{formatDate(item.createdAt).split(" ")[0]}</span>
      ),
    },
    {
      key: "voyage",
      header: "N° Voyage",
      className: "w-32",
      render: (item: Dossier) => (
        <span className="text-xs font-bold tracking-wide text-slate-500 dark:text-slate-400">{item.voyage?.numeroVoyage || "N/A"}</span>
      ),
    },
    {
      key: "camion",
      header: "Camion",
      className: "w-32",
      render: (item: Dossier) => (
        <div className="space-y-0.5">
          <div className="font-bold text-slate-800 dark:text-slate-100 text-sm">{item.camion?.immatriculation || "-"}</div>
        </div>
      ),
    },
    {
      key: "chauffeur",
      header: "Chauffeur",
      className: "w-40",
      render: (item: Dossier) => (
        <div className="text-sm font-semibold text-slate-600 dark:text-slate-300">
          {item.chauffeur ? `${item.chauffeur.prenom || ""} ${item.chauffeur.nom}` : "Non assigné"}
        </div>
      ),
    },
    {
      key: "budgetConsommeVoyage",
      header: "Consommé voyage",
      className: "w-28",
      render: (item: Dossier) => (
        <span className="text-sm font-bold text-rose-500">{formatMontant((item.totalDepenses || 0) + (item.totalComplements || 0))}</span>
      ),
    },
    {
      key: "statut",
      header: "Statut",
      className: "w-24 text-right",
      render: (item: Dossier) => getStatusBadge(item.statut),
    },
  ];

  return (
    <div className="space-y-6">


      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-700 shadow-sm">
          <p className="text-[10px] font-semibold uppercase text-slate-400 dark:text-slate-500 tracking-wide">Dépenses Totales</p>
          <p className="text-2xl font-bold leading-none text-slate-800 dark:text-slate-200 mt-1">{formatMontantAbrege(stats.totalDepenses)}</p>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">Cumul des paiements</p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-700 shadow-sm">
          <p className="text-[10px] font-semibold uppercase text-slate-400 dark:text-slate-500 tracking-wide">Compléments Carburant</p>
          <p className="text-2xl font-bold leading-none text-slate-800 dark:text-slate-200 mt-1">{formatMontantAbrege(stats.totalComplements)}</p>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">Montants ajoutés en cours de voyage</p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-700 shadow-sm">
          <p className="text-[10px] font-semibold uppercase text-slate-400 dark:text-slate-500 tracking-wide">Missions actives</p>
          <p className="text-2xl font-bold leading-none text-slate-800 dark:text-slate-200 mt-1">{stats.enCours}</p>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">Suivis en cours</p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-700 shadow-sm">
          <p className="text-[10px] font-semibold uppercase text-slate-400 dark:text-slate-500 tracking-wide">Avec Compléments</p>
          <p className="text-2xl font-bold leading-none text-slate-800 dark:text-slate-200 mt-1">{stats.dossiersAvecComplements}</p>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">Voyages ayant reçu un ajout</p>
        </div>
      </div>

      {/* Main Table */}
      <TableCard>
        {/* Filters bar inside TableCard */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 px-6 py-4">
          {/* Search */}
          <div className="relative flex-1 max-w-md w-full">
            <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none text-slate-400 dark:text-slate-500">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
            <input
              type="text"
              placeholder="Rechercher un voyage, un camion ou un chauffeur..."
              className="w-full h-10 pl-10 pr-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-fleet-blue/20 focus:border-fleet-blue"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="flex items-center gap-2">
            {[
              { value: "tous", label: "Tous" },
              { value: "EN_COURS", label: "En cours" },
              { value: "CLOTURE", label: "Clôturés" },
            ].map((btn) => (
              <button
                key={btn.value}
                onClick={() => setFilterStatut(btn.value)}
                className={`px-3 py-1.5 rounded-lg text-[10px] font-semibold uppercase tracking-wide transition-colors flex-shrink-0 ${
                  filterStatut === btn.value
                    ? "bg-fleet-blue text-white"
                    : "bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"}`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="p-6 space-y-4">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : (
          <>
            <DataTable
              columns={columns}
              data={paginatedDossiers}
              onRowClick={(item) => setSelectedDossier(item)}
              emptyMessage="Aucun dossier carburant trouvé."
            />
            <div className="px-6 py-4 border-t border-slate-50 dark:border-slate-700 bg-slate-50/30 dark:bg-slate-800/20">
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
                pageSize={pageSize}
                onPageSizeChange={setPageSize}
                totalItems={dossiers.length}
              />
            </div>
          </>
        )}
      </TableCard>

      {/* Modal - Dossier Details */}
      <Modal
        isOpen={Boolean(selectedDossier)}
        onClose={() => setSelectedDossier(null)}
        title={selectedDossier?.voyage ? `Dossier carburant — Voyage ${selectedDossier.voyage.numeroVoyage}` : "Dossier carburant"}
        size="xl"
      >
        {selectedDossier && (
          <div className="space-y-6">
            {/* Header Section */}
            <div className="flex items-center justify-between p-4 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-100 dark:border-slate-700 shrink-0">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-700 text-fleet-blue flex items-center justify-center font-bold text-sm shrink-0">
                  {selectedDossier.camion?.immatriculation?.slice(-2) || "—"}
                </div>
                <div className="min-w-0">
                  <h4 className="text-lg font-bold text-slate-800 dark:text-slate-100 tracking-tight">
                    {selectedDossier.camion?.immatriculation} <span className="text-slate-400 dark:text-slate-500 font-semibold text-sm">— Dossier #{selectedDossier.id}</span>
                  </h4>
                  <p className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wide truncate">
                    {selectedDossier.camion?.marque} {selectedDossier.camion?.modele}
                    {selectedDossier.voyage ? ` • Voyage ${selectedDossier.voyage.numeroVoyage}` : " • Dossier libre"}
                  </p>
                </div>
              </div>
              <div className="flex flex-col items-end gap-1.5 shrink-0">
                {getStatusBadge(selectedDossier.statut)}
                <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">Créé le {formatDate(selectedDossier.createdAt)}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left Side: Budget véhicule (4 cols) */}
              <div className="lg:col-span-4">
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-700 shadow-sm overflow-hidden">
                  {/* Chiffre clé */}
                  <div className="p-6 pb-5 border-b border-slate-100 dark:border-slate-800">
                    <h4 className="text-[10px] font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500 mb-3">Budget véhicule</h4>
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                      {getBudgetVehiculeRestant(selectedDossier) < 0 ? "Dépassement" : "Restant sur dotation annuelle"}
                    </p>
                    <p className={`text-3xl font-bold tracking-tight mt-1 ${getBudgetVehiculeRestant(selectedDossier) < 0 ? "text-rose-500" : "text-emerald-600"}`}>
                      {formatMontant(getBudgetVehiculeRestant(selectedDossier))}
                    </p>
                    <div className="mt-4 w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden shadow-inner">
                      <div
                        className={`h-full transition-all duration-700 ${getUtilisationBudgetVehicule(selectedDossier) >= 100 ? "bg-rose-500" : "bg-fleet-blue"}`}
                        style={{ width: `${Math.min(100, getUtilisationBudgetVehicule(selectedDossier))}%` }}
                      />
                    </div>
                    <p className="text-xs font-bold mt-2 text-slate-500 dark:text-slate-400">
                      {getUtilisationBudgetVehicule(selectedDossier)}% de la dotation consommée
                    </p>
                  </div>

                  {/* Détail */}
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    <div className="flex justify-between items-center px-6 py-3">
                      <span className="font-semibold text-slate-500 dark:text-slate-400">Dotation annuelle</span>
                      <span className="font-bold text-slate-800 dark:text-slate-200">{formatMontant(getBudgetVehiculeTotal(selectedDossier))}</span>
                    </div>
                    <div className="flex justify-between items-center px-6 py-3">
                      <span className="font-semibold text-slate-500 dark:text-slate-400">Dépenses de ce dossier</span>
                      <span className="font-bold text-rose-500">{formatMontant(selectedDossier.totalDepenses)}</span>
                    </div>
                    {(selectedDossier.totalComplements || 0) > 0 && (
                      <div className="flex justify-between items-center px-6 py-3">
                        <span className="font-semibold text-slate-500 dark:text-slate-400">Compléments carburant</span>
                        <span className="font-bold text-amber-600">{formatMontant(selectedDossier.totalComplements || 0)}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Right Side: History (8 cols) */}
              <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-700 rounded-2xl shadow-sm overflow-hidden">
                <div className="p-4 border-b border-slate-50 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/20 flex justify-between items-center">
                  <h4 className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Historique des Mouvements</h4>
                  <span className="bg-white dark:bg-slate-900 px-3 py-1 rounded-full border border-slate-100 dark:border-slate-700 text-[10px] font-bold text-slate-400 dark:text-slate-500">
                    {selectedDossier.mouvements?.length || 0} Ticket(s)
                  </span>
                </div>
                <div className="flex-1 overflow-y-auto">
                  {selectedDossier.mouvements && selectedDossier.mouvements.length > 0 ? (
                    <table className="w-full text-left">
                      <thead className="bg-slate-50/50 dark:bg-slate-800/20 text-[9px] font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500 sticky top-0 z-10 backdrop-blur-sm">
                        <tr>
                          <th className="px-6 py-3">Date & Station</th>
                          <th className="px-6 py-3">Type</th>
                          <th className="px-6 py-3 text-right">Montant</th>
                          <th className="px-6 py-3 text-center">Reçu</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50 dark:divide-slate-800">
                        {selectedDossier.mouvements.map((mvt: Mouvement) => (
                          <tr key={mvt.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/20 transition-colors group">
                            <td className="px-6 py-4">
                              <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase mb-0.5">{formatDate(mvt.dateOperation).split(' ')[0]}</p>
                              <p className="text-xs font-bold text-slate-700 dark:text-slate-200 group-hover:text-fleet-blue transition-colors">{mvt.stationService || "Station non précisée"}</p>
                            </td>
                            <td className="px-6 py-4">{getTypeOperationBadge(mvt.typeOperation || 'DEPENSE')}</td>
                            <td className="px-6 py-4 text-right">
                              <span className="text-sm font-bold text-slate-900">{formatMontant(mvt.montant || 0)}</span>
                            </td>
                            <td className="px-6 py-4 text-center">
                              {mvt.recus && mvt.recus.length > 0 ? (
                                <div className="flex items-center justify-center gap-1.5">
                                  {mvt.recus.slice(0, 4).map((recu, ri) => (
                                    <a
                                      key={ri}
                                      href={recu.cheminImage}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="block w-9 h-9 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 hover:ring-2 hover:ring-fleet-blue/40 transition-all"
                                    >
                                      {recu.mimeType?.startsWith("image/") ? (
                                        <img
                                          src={recu.cheminImage}
                                          alt={recu.nomFichier || "Reçu"}
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        <span className="flex items-center justify-center w-full h-full text-[8px] font-bold text-fleet-blue uppercase tracking-wide">
                                          PDF
                                        </span>
                                      )}
                                    </a>
                                  ))}
                                  {mvt.recus.length > 4 && (
                                    <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500">+{mvt.recus.length - 4}</span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-[10px] font-bold text-slate-300 uppercase italic">Aucun</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center p-12 text-center space-y-4 opacity-40">
                      <div className="w-16 h-16 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-300 flex items-center justify-center">
                        <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>
                      </div>
                      <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wide">Aucun mouvement enregistré</p>
                    </div>
                  )}
                </div>
                <div className="p-4 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-700 flex justify-between items-center">
                  <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wide">Dépenses Cumulées</p>
                  <p className="text-xl font-bold text-fleet-blue">{formatMontant(selectedDossier.totalDepenses)}</p>
                </div>
              </div>
            </div>

            <div className="flex justify-between pt-4 border-t border-slate-100 dark:border-slate-700">
              <div className="flex gap-3">
                {isEditor && (
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => handleOpenAddMovementModal(String(selectedDossier.id))}
                    className="h-10 px-6 rounded-xl font-bold text-[10px] uppercase tracking-wide"
                  >
                    <svg className="w-4 h-4 mr-1.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                    </svg>
                    Ajouter un mouvement
                  </Button>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => handleVoirFiche(selectedDossier)}
                  className="h-10 px-6 rounded-xl font-bold text-[10px] uppercase tracking-wide"
                >
                  Voir la fiche A4 (PDF)
                </Button>
              </div>
              <Button type="button" variant="ghost" onClick={() => setSelectedDossier(null)} className="h-10 px-6 rounded-xl font-bold text-[10px] uppercase tracking-wide border-none">
                Fermer la visionneuse
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal - Aperçu A4 de la fiche dossier carburant */}
      <Modal
        isOpen={ficheDossier !== null}
        onClose={handleFermerFiche}
        title={ficheDossier ? `Fiche carburant — Dossier #${ficheDossier.id}` : "Fiche carburant"}
        size="2xl"
        noScroll
      >
        <div className="flex flex-col h-[80vh] gap-4">
          <div className="flex-1 min-h-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 overflow-hidden">
            {ficheLoading ? (
              <div className="w-full h-full flex items-center justify-center">
                <svg className="w-8 h-8 animate-spin text-fleet-blue" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              </div>
            ) : fichePdfUrl ? (
              <iframe src={fichePdfUrl} title="Fiche dossier carburant (A4)" className="w-full h-full border-0" />
            ) : null}
          </div>
          <div className="flex justify-end gap-3 shrink-0">
            <Button type="button" variant="ghost" onClick={handleFermerFiche}>
              Fermer
            </Button>
            <Button type="button" onClick={handleTelechargerFiche} disabled={!fichePdfUrl}>
              Télécharger le PDF
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal - Ajouter un Mouvement */}
      <Modal
        isOpen={isAddMovementModalOpen}
        onClose={() => setIsAddMovementModalOpen(false)}
        title="Ajouter un mouvement carburant"
        size="md"
      >
        <form onSubmit={handleAddMovement} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Select
              label="Type d'opération *"
              value={typeOperation}
              onChange={(value) => setTypeOperation(value)}
              options={[
                { value: "DEPENSE", label: "Dépense" },
                { value: "COMPLEMENT", label: "Complément" },
                { value: "PREVISION", label: "Prévision" },
                { value: "AJUSTEMENT", label: "Ajustement" },
              ]}
            />
            <Input
              label="Montant (F) *"
              type="number"
              step="0.01"
              placeholder="Ex: 50000"
              value={montant}
              onChange={(e) => setMontant(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Reçus (un ou plusieurs)</label>
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-4 dark:border-slate-700 dark:bg-slate-900">
              <input
                type="file"
                multiple
                accept="image/*,.pdf"
                onChange={async (e) => {
                  const files = Array.from(e.target.files || []);
                  if (files.length === 0) return;
                  setReceiptFiles((prev) => [...prev, ...files]);
                  await uploadReceiptFiles(files);
                  e.target.value = "";
                }}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 outline-none transition-all duration-200 focus:border-fleet-blue focus:ring-2 focus:ring-fleet-blue/20 file:mr-3 file:rounded-lg file:border-0 file:bg-fleet-blue file:px-3 file:py-1.5 file:text-[10px] file:font-bold file:text-white file:uppercase file:tracking-wide hover:file:bg-fleet-blue/90"
              />
              <p className="mt-2 text-[11px] text-slate-400 dark:text-slate-500">Formats acceptés : JPG, PNG, PDF — sélectionnez plusieurs fichiers à la fois</p>
              {receiptPreviews.length > 0 && (
                <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {receiptPreviews.map((r, i) => (
                    <div key={i} className="relative rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 shadow-sm">
                      <div className="flex h-14 items-center justify-center overflow-hidden rounded-lg bg-slate-50 dark:bg-slate-800/50">
                        {r.mimeType.startsWith("image/") ? (
                          <img src={r.previewUrl} alt={r.fileName} className="h-full w-full object-cover" />
                        ) : (
                          <span className="text-[9px] font-bold text-fleet-blue uppercase tracking-wide">PDF</span>
                        )}
                      </div>
                      <p className="mt-1 truncate text-[10px] font-semibold text-slate-700 dark:text-slate-200">{r.fileName}</p>
                      <button
                        type="button"
                        onClick={() => {
                          setReceiptPreviews((prev) => prev.filter((_, j) => j !== i));
                          setReceiptFiles((prev) => prev.filter((_, j) => j !== i));
                        }}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-500 text-white flex items-center justify-center hover:bg-rose-600 text-[10px] font-bold shadow"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {uploadingReceipt && (
                <div className="mt-3 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
                  <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg>
                  Téléversement en cours…
                </div>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Commentaire</label>
            <textarea
              value={commentaire}
              onChange={(e) => setCommentaire(e.target.value)}
              placeholder="Optionnel — Raison du mouvement, détails…"
              rows={3}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-sm text-slate-700 dark:text-slate-200 outline-none transition-all duration-200 focus:border-fleet-blue focus:ring-2 focus:ring-fleet-blue/20 placeholder:text-slate-400"
            />
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-700">
            <Button type="button" variant="ghost" onClick={() => setIsAddMovementModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" loading={isSubmitting} disabled={uploadingReceipt}>
              Enregistrer le mouvement
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal - Ajouter un reçu à un mouvement existant */}
      <Modal
        isOpen={isAddRecuModalOpen}
        onClose={() => setIsAddRecuModalOpen(false)}
        title="Ajouter un reçu au mouvement"
        size="sm"
      >
        <form onSubmit={handleAddRecuToMovement} className="space-y-4">
          <div className="rounded-xl border border-fleet-blue/20 bg-fleet-blue/5 p-3 text-[11px] text-slate-600 dark:text-slate-300 font-medium">
            Le reçu sera attaché au mouvement existant. Aucun montant supplémentaire n'est ajouté.
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Reçus</label>
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-4">
              <input
                type="file"
                multiple
                accept="image/*,.pdf"
                onChange={async (e) => {
                  const files = Array.from(e.target.files || []);
                  if (files.length === 0) return;
                  setRecuOnlyFiles((prev) => [...prev, ...files]);
                  await uploadRecuOnlyFiles(files);
                  e.target.value = "";
                }}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 outline-none file:mr-3 file:rounded-lg file:border-0 file:bg-fleet-blue file:px-3 file:py-1.5 file:text-[10px] file:font-bold file:text-white file:uppercase file:tracking-wide hover:file:bg-fleet-blue/90"
              />
              <p className="mt-2 text-[11px] text-slate-400 dark:text-slate-500">JPG, PNG, PDF — plusieurs fichiers possibles</p>
              {recuOnlyPreviews.length > 0 && (
                <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {recuOnlyPreviews.map((r, i) => (
                    <div key={i} className="relative rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 shadow-sm">
                      <div className="flex h-14 items-center justify-center overflow-hidden rounded-lg bg-slate-50 dark:bg-slate-800/50">
                        {r.mimeType.startsWith("image/") ? (
                          <img src={r.previewUrl} alt={r.fileName} className="h-full w-full object-cover" />
                        ) : (
                          <span className="text-[9px] font-bold text-fleet-blue uppercase tracking-wide">PDF</span>
                        )}
                      </div>
                      <p className="mt-1 truncate text-[10px] font-semibold text-slate-700 dark:text-slate-200">{r.fileName}</p>
                      <button
                        type="button"
                        onClick={() => {
                          setRecuOnlyPreviews((prev) => prev.filter((_, j) => j !== i));
                          setRecuOnlyFiles((prev) => prev.filter((_, j) => j !== i));
                        }}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-500 text-white flex items-center justify-center hover:bg-rose-600 text-[10px] font-bold shadow"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {uploadingRecuOnly && (
                <div className="mt-3 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
                  <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg>
                  Téléversement en cours…
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-700">
            <Button type="button" variant="ghost" onClick={() => setIsAddRecuModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" loading={isSubmitting} disabled={uploadingRecuOnly || recuOnlyPreviews.length === 0}>
              Attacher le(s) reçu(s)
            </Button>
          </div>
        </form>
      </Modal>

      {/* Toasts */}
      <Toast
        message={toastMessage}
        type={toastType}
        isVisible={showToast}
        onClose={() => setShowToast(false)}
      />
    </div>
  );
}
