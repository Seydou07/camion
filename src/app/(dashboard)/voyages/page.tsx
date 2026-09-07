"use client";

import { useEffect, useState, useMemo } from "react";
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
  ConfirmModal,
  TableCard,
  Pagination,
  MultiSelect,
} from "@/components/ui";
import { fetcher } from "@/lib/fetcher";
import { formatDate, formatMontant, formatMontantAbrege, cn } from "@/lib/utils";
import MaintenanceFormModal from "@/components/maintenance/MaintenanceFormModal";

export default function VoyagesPage() {
  const [search, setSearch] = useState("");
  const [filterCamion, setFilterCamion] = useState("tous");
  const [filterStatut, setFilterStatut] = useState("tous");

  // Debounced search
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 400);
    return () => clearTimeout(timer);
  }, [search]);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEndModalOpen, setIsEndModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isAddFuelModalOpen, setIsAddFuelModalOpen] = useState(false);
  const [selectedVoyage, setSelectedVoyage] = useState<any>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Add Fuel fields
  const [fuelMontant, setFuelFuelMontant] = useState("");
  const [fuelStation, setFuelStation] = useState("");
  const [fuelCommentaire, setFuelCommentaire] = useState("");
  const [fuelDate, setFuelDate] = useState(new Date().toISOString().slice(0, 16));
  
  // Multiple receipts management
  const [receiptFiles, setReceiptFiles] = useState<
    { file: File; preview: string; name: string; url?: string; mimeType?: string; size?: number }[]
  >([]);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);

  // Start Voyage fields
  const [camionId, setCamionId] = useState("");
  const [chauffeurId, setChauffeurId] = useState("");
  const [dateDebut, setDateDebut] = useState("");
  const [kilometrageDepart, setKilometrageDepart] = useState("");
  const [destination, setDestination] = useState("");
  const [observations, setObservations] = useState("");
  const [montantPrevisionCarburant, setMontantPrevisionCarburant] = useState("");
  const [typeCarburant, setTypeCarburant] = useState("");
  const [apprentiIds, setApprentiIds] = useState<number[]>([]);
  const [apprentiWarning, setApprentiWarning] = useState<{ ch: any; voyage: any } | null>(null);

  const handleToggleApprenti = (ch: any) => {
    if (apprentiIds.includes(ch.id)) {
      setApprentiIds((prev) => prev.filter((x) => x !== ch.id));
      return;
    }
    if (Array.isArray(ch.voyagesApprenti) && ch.voyagesApprenti.length > 0) {
      setApprentiWarning({ ch, voyage: ch.voyagesApprenti[0] });
      return;
    }
    setApprentiIds((prev) => [...prev, ch.id]);
  };

  // End Voyage fields
  const [dateFin, setDateFin] = useState("");
  const [kilometrageArrivee, setKilometrageArrivee] = useState("");
  const [observationsFin, setObservationsFin] = useState("");
  const [coutCarburant, setCoutCarburant] = useState("");
  const [coutPeages, setCoutPeages] = useState("");
  const [autresCouts, setAutresCouts] = useState("");
  const [notesRetour, setNotesRetour] = useState("");
  const [panneActive, setPanneActive] = useState(false);
  const [panneDescription, setPanneDescription] = useState("");
  const [panneGarage, setPanneGarage] = useState("");
  const [panneMainOeuvre, setPanneMainOeuvre] = useState("");
  const [pannePieces, setPannePieces] = useState<{ nom: string; quantite: string; prixUnitaire: string }[]>([]);
  const [recusCarburantFiles, setRecusCarburantFiles] = useState<
    { file: File; preview: string; name: string; url?: string; mimeType?: string; size?: number }[]
  >([]);
  const [recusPeageFiles, setRecusPeageFiles] = useState<
    { file: File; preview: string; name: string; url?: string; mimeType?: string; size?: number }[]
  >([]);
  const [uploadingEnd, setUploadingEnd] = useState(false);

  // Toasts
  const [toastMessage, setToastMessage] = useState("");
  const [toastType, setToastType] = useState<"success" | "error">("success");
  const [showToast, setShowToast] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<number | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Aperçu A4 de la fiche de voyage (voyage clôturé)
  const [ficheVoyage, setFicheVoyage] = useState<any>(null);
  const [fichePdfUrl, setFichePdfUrl] = useState<string | null>(null);
  const [ficheLoading, setFicheLoading] = useState(false);

  const { data: session } = useSession();
  const isEditor = (session?.user as any)?.role !== "utilisateur";

  useEffect(() => {
    return () => {
      [...receiptFiles, ...recusCarburantFiles, ...recusPeageFiles].forEach(r => {
        if (r.preview.startsWith("blob:")) URL.revokeObjectURL(r.preview);
      });
    };
  }, [receiptFiles, recusCarburantFiles, recusPeageFiles]);

  const uploadReceiptFile = async (file: File) => {
    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/uploads/receipts", {
        method: "POST",
        body: formData,
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Échec du téléversement");
      }

      return data;
    } catch (error) {
      console.error(error);
      return null;
    }
  };

  const uploadAllReceipts = async () => {
    setUploadingReceipt(true);
    const updatedFiles = [...receiptFiles];
    const results: { url: string; fileName?: string; mimeType?: string; size?: number }[] = [];

    for (let i = 0; i < updatedFiles.length; i++) {
      if (!updatedFiles[i].url) {
        const res = await uploadReceiptFile(updatedFiles[i].file);
        if (res) {
          updatedFiles[i].url = res.url;
          updatedFiles[i].mimeType = res.mimeType;
          updatedFiles[i].size = res.size;
          results.push({
            url: res.url,
            fileName: res.fileName,
            mimeType: res.mimeType,
            size: res.size,
          });
        }
      } else {
        results.push({
          url: updatedFiles[i].url!,
          fileName: updatedFiles[i].name,
          mimeType: updatedFiles[i].mimeType || updatedFiles[i].file.type,
          size: updatedFiles[i].size || updatedFiles[i].file.size,
        });
      }
    }
    setReceiptFiles(updatedFiles);
    setUploadingReceipt(false);
    return results;
  };

  const voyagesQuery = new URLSearchParams();
  if (debouncedSearch) voyagesQuery.append("search", debouncedSearch);
  if (filterCamion && filterCamion !== "tous") voyagesQuery.append("camionId", filterCamion);
  if (filterStatut && filterStatut !== "tous") voyagesQuery.append("statut", filterStatut);
  const voyagesUrl = `/api/voyages?${voyagesQuery.toString()}`;

  const { data: voyagesData, isLoading: loading, mutate: mutateVoyages } = useSWR<any[]>(voyagesUrl, fetcher);
  const voyages = Array.isArray(voyagesData) ? voyagesData : [];
  const fetchVoyages = () => mutateVoyages();

  const { data: camionsData, mutate: mutateCamions } = useSWR<any[]>("/api/camions", fetcher);
  const camions = Array.isArray(camionsData) ? camionsData : [];
  const fetchCamions = () => mutateCamions();

  const { data: chauffeursData, mutate: mutateChauffeurs } = useSWR<any[]>("/api/chauffeurs", fetcher);
  const chauffeurs = Array.isArray(chauffeursData) ? chauffeursData : [];
  const fetchChauffeurs = () => mutateChauffeurs();

  const { data: alertesData, mutate: mutateAlertes } = useSWR<{ alerts: any[] }>("/api/alertes", fetcher);
  const alertesMaintenance = alertesData?.alerts || [];

  const { data: cartesCarburantData } = useSWR<any[]>("/api/cartes-carburant", fetcher);
  const cartesCarburant = Array.isArray(cartesCarburantData) ? cartesCarburantData : [];

  const [isMaintenanceModalOpen, setIsMaintenanceModalOpen] = useState(false);
  const [maintenancePrefill, setMaintenancePrefill] = useState<{ camionId?: number; type?: string; kilometrage?: number } | null>(null);

  const handleOuvrirMaintenance = (camionId: number, type: string, kilometrage: number) => {
    setMaintenancePrefill({ camionId, type, kilometrage });
    setIsMaintenanceModalOpen(true);
  };

  // Stats
  const stats = useMemo(() => {
    const actifs = voyages.filter(v => v.statut === "EN_COURS").length;
    const totalKm = voyages.reduce((sum, v) => sum + (v.kilometrageArrivee ? v.kilometrageArrivee - v.kilometrageDepart : 0), 0);
    const totalCarb = voyages.reduce((sum, v) => sum + (v.carburant?.totalDepenses || 0), 0);
    return { actifs, totalKm, totalCarb };
  }, [voyages]);

  // Pagination logic
  const paginatedVoyages = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return voyages.slice(start, start + pageSize);
  }, [voyages, currentPage, pageSize]);

  const totalPages = Math.ceil(voyages.length / pageSize);

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, filterCamion, filterStatut, pageSize]);

  // Autofill driver and current mileage when a truck is selected
  useEffect(() => {
    if (camionId) {
      const selectedCamion = camions.find(c => String(c.id) === camionId);
      if (selectedCamion) {
        setKilometrageDepart(String(selectedCamion.kilometrageActuel || 0));
        if (selectedCamion.chauffeurId) {
          setChauffeurId(String(selectedCamion.chauffeurId));
        } else {
          setChauffeurId("");
        }
      }
    } else {
      setKilometrageDepart("");
      setChauffeurId("");
    }
  }, [camionId, camions]);

  const handleOpenAddModal = () => {
    setCamionId("");
    setChauffeurId("");
    setDateDebut(new Date().toISOString().slice(0, 16)); // Format YYYY-MM-DDTHH:MM
    setKilometrageDepart("");
    setDestination("");
    setObservations("");
    setMontantPrevisionCarburant("");
    setTypeCarburant("");
    setApprentiIds([]);
    setIsAddModalOpen(true);
  };

  const handleOpenEndModal = (voyage: any) => {
    setSelectedVoyage(voyage);
    setDateFin(new Date().toISOString().slice(0, 16));
    setKilometrageArrivee("");
    setObservationsFin(voyage.observations || "");
    setCoutCarburant("");
    setCoutPeages("");
    setAutresCouts("");
    setNotesRetour("");
    setPanneActive(false);
    setPanneDescription("");
    setPanneGarage("");
    setPanneMainOeuvre("");
    setPannePieces([]);
    setRecusCarburantFiles([]);
    setRecusPeageFiles([]);
    // Reset fuel fields for closure
    setFuelFuelMontant("");
    setFuelStation("");
    setReceiptFiles([]);
    setIsEndModalOpen(true);
  };

  const handleOpenDetailModal = (voyage: any) => {
    setSelectedVoyage(voyage);
    setIsDetailModalOpen(true);
  };

  const handleVoirFiche = async (voyage: any) => {
    setFicheVoyage(voyage);
    setFicheLoading(true);
    try {
      const res = await fetch(`/api/voyages/${voyage.id}/fiche`);
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      setFichePdfUrl(URL.createObjectURL(blob));
    } catch {
      setToastMessage("Erreur lors de la génération de la fiche PDF");
      setToastType("error");
      setShowToast(true);
      setFicheVoyage(null);
    } finally {
      setFicheLoading(false);
    }
  };

  const handleFermerFiche = () => {
    if (fichePdfUrl) URL.revokeObjectURL(fichePdfUrl);
    setFichePdfUrl(null);
    setFicheVoyage(null);
  };

  const handleTelechargerFiche = () => {
    if (!fichePdfUrl || !ficheVoyage) return;
    const a = document.createElement("a");
    a.href = fichePdfUrl;
    a.download = `Fiche_Voyage_${ficheVoyage.numeroVoyage}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleOpenAddFuelModal = () => {
    setFuelFuelMontant("");
    setFuelStation("");
    setFuelCommentaire("");
    setFuelDate(new Date().toISOString().slice(0, 16));
    setReceiptFiles([]);
    setIsAddFuelModalOpen(true);
  };

  const handleAddFuel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVoyage) return;
    setIsSubmitting(true);

    const uploadedUrls = await uploadAllReceipts();

    const payload = {
      typeOperation: "DEPENSE", // Standard for fuel tickets
      montant: parseFloat(fuelMontant),
      stationService: fuelStation,
      commentaire: fuelCommentaire,
      dateOperation: new Date(fuelDate).toISOString(),
      recuUrl: uploadedUrls.length > 0 ? uploadedUrls[0].url : null,
      recuUrls: uploadedUrls.map((receipt) => receipt.url),
      receipts: uploadedUrls,
    };

    fetch(`/api/carburant/${selectedVoyage.carburant.id}/mouvements`, {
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
          setToastMessage("Ticket carburant ajouté !");
          setToastType("success");
          setShowToast(true);
          setIsAddFuelModalOpen(false);
          // Refresh details and list
          fetchVoyages();
          // Update selected voyage to show new movement in modal
          fetch(`/api/voyages/${selectedVoyage.id}`)
            .then(res => res.json())
            .then(data => setSelectedVoyage(data));
        }
      })
      .catch((err) => {
        setIsSubmitting(false);
        setToastMessage("Erreur lors de l'ajout du ticket");
        setToastType("error");
        setShowToast(true);
        console.error(err);
      });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>, setter: typeof setRecusCarburantFiles) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      const newFiles = Array.from(files).map(file => ({
        file,
        name: file.name,
        preview: URL.createObjectURL(file)
      }));
      setter(prev => [...prev, ...newFiles]);
    }
  };

  const removeFileFromList = (index: number, setter: typeof setRecusCarburantFiles) => {
    setter(prev => {
      const newFiles = [...prev];
      if (newFiles[index].preview.startsWith("blob:")) URL.revokeObjectURL(newFiles[index].preview);
      newFiles.splice(index, 1);
      return newFiles;
    });
  };

  const uploadFilesToServer = async (files: { file: File; name: string }[]) => {
    const results: { url: string; nomFichier: string; mimeType: string; tailleOctets: string }[] = [];
    for (const f of files) {
      const fd = new FormData();
      fd.append("file", f.file);
      const res = await fetch("/api/uploads/receipts", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Échec du téléversement");
      results.push({ url: data.url, nomFichier: f.name, mimeType: data.mimeType, tailleOctets: String(data.size) });
    }
    return results;
  };

  const handleStartVoyage = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    const payload = {
      camionId: parseInt(camionId),
      chauffeurId: chauffeurId ? parseInt(chauffeurId) : null,
      dateDebut: dateDebut ? new Date(dateDebut).toISOString() : new Date().toISOString(),
      kilometrageDepart: parseInt(kilometrageDepart),
      destination,
      observations,
      montantPrevisionCarburant: montantPrevisionCarburant ? parseFloat(montantPrevisionCarburant) : 0,
      typeCarburant: typeCarburant || null,
      apprentiIds,
    };

    fetch("/api/voyages", {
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
          setToastMessage("Voyage démarré avec succès !");
          setToastType("success");
          setShowToast(true);
          setIsAddModalOpen(false);
          fetchVoyages();
          fetchCamions(); // Refresh truck mileage just in case
        }
      })
      .catch((err) => {
        setIsSubmitting(false);
        setToastMessage("Erreur lors du démarrage du voyage");
        setToastType("error");
        setShowToast(true);
        console.error(err);
      });
  };

  const handleEndVoyage = async (e: React.FormEvent) => {
    e.preventDefault();

    const arrivalKm = parseInt(kilometrageArrivee);
    if (arrivalKm <= selectedVoyage.kilometrageDepart) {
      setToastMessage(`Le kilométrage d'arrivée doit être supérieur au départ (${selectedVoyage.kilometrageDepart} km)`);
      setToastType("error");
      setShowToast(true);
      return;
    }

    setIsSubmitting(true);
    setUploadingEnd(true);

    try {
      // 1. Upload reçus carburant
      const recusCarburantUploaded = recusCarburantFiles.length > 0
        ? await uploadFilesToServer(recusCarburantFiles)
        : [];

      // 2. Upload reçus péage
      const recusPeageUploaded = recusPeageFiles.length > 0
        ? await uploadFilesToServer(recusPeageFiles)
        : [];

      setUploadingEnd(false);

      // 3. Panne en route
      const pannePayload = panneActive && panneDescription.trim()
        ? {
            description: panneDescription.trim(),
            garage: panneGarage.trim() || undefined,
            mainOeuvreCout: panneMainOeuvre || "0",
            pieces: pannePieces.filter(p => p.nom.trim()).map(p => ({
              nom: p.nom.trim(),
              quantite: p.quantite || "1",
              prixUnitaire: p.prixUnitaire || "0",
            })),
          }
        : null;

      // 4. Clôturer le voyage
      const payload = {
        action: "terminer",
        kilometrageArrivee: arrivalKm,
        dateFin: new Date(dateFin).toISOString(),
        observations: observationsFin,
        coutCarburant: coutCarburant || "0",
        coutPeages: coutPeages || "0",
        autresCouts: autresCouts || "0",
        notesRetour: notesRetour || null,
        recusCarburant: recusCarburantUploaded,
        recusPeage: recusPeageUploaded,
        panne: pannePayload,
      };

      const response = await fetch(`/api/voyages/${selectedVoyage.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Erreur lors de la clôture");

      const s = data.synthese;
      const totalReel = (s?.coutCarburant || 0) + (s?.coutPeages || 0) + (s?.autresCouts || 0) + (s?.coutPanne || 0);
      const msg = s
        ? `Voyage clôturé — ${data.distanceParcourue} km, ${s.litresConsommes ?? 0} L consommés (${s.prixLitre ? s.prixLitre + " F/L" : "—"}), total réel : ${formatMontant(totalReel)}${s.ecartBudget != null ? ` (${s.ecartBudget >= 0 ? "+" : "−"}${formatMontant(Math.abs(s.ecartBudget))} vs prévision)` : ""}`
        : "Voyage terminé avec succès !";

      setToastMessage(msg);
      setToastType("success");
      setShowToast(true);
      setIsEndModalOpen(false);
      resetEndForm();
      fetchVoyages();
      fetchCamions();
    } catch (error: any) {
      setToastMessage(error.message || "Une erreur est survenue");
      setToastType("error");
      setShowToast(true);
      console.error(error);
    } finally {
      setIsSubmitting(false);
      setUploadingEnd(false);
    }
  };

  const resetEndForm = () => {
    setDateFin("");
    setKilometrageArrivee("");
    setObservationsFin("");
    setCoutCarburant("");
    setCoutPeages("");
    setAutresCouts("");
    setNotesRetour("");
    setPanneActive(false);
    setPanneDescription("");
    setPanneGarage("");
    setPanneMainOeuvre("");
    setPannePieces([]);
    setRecusCarburantFiles([]);
    setRecusPeageFiles([]);
  };

  const handleDeleteVoyage = (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setDeleteTarget(id);
  };

  const confirmDeleteVoyage = () => {
    if (deleteTarget === null) return;
    setDeleteLoading(true);
    fetch(`/api/voyages/${deleteTarget}`, { method: "DELETE" })
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setToastMessage("Voyage supprimé avec succès");
          setToastType("success");
          setShowToast(true);
          fetchVoyages();
        } else {
          setToastMessage(data.error || "Erreur de suppression");
          setToastType("error");
          setShowToast(true);
        }
      })
      .finally(() => {
        setDeleteLoading(false);
        setDeleteTarget(null);
      });
  };

  const getStatusBadge = (statut: string) => {
    if (statut === "EN_COURS" || statut === "en_cours") {
      return (
        <span className="bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-900/50 px-2 py-1 rounded-md text-[9px] font-bold uppercase tracking-wider animate-pulse">
          En route
        </span>
      );
    }
    return (
      <span className="bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/50 px-2 py-1 rounded-md text-[9px] font-bold uppercase tracking-wider">
        Terminé
      </span>
    );
  };

  const columns = [
    {
      key: "dateDebut",
      header: "Date",
      className: "w-32",
      render: (item: any) => (
        <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">{formatDate(item.dateDebut).split(' ')[0]}</span>
      ),
    },
    {
      key: "camion",
      header: "Véhicule",
      className: "w-40",
      render: (item: any) => (
        <div className="flex flex-col">
          <span className="font-bold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 border border-slate-200 dark:border-slate-700 px-2 py-1 rounded-lg text-[11px] tracking-tight w-fit">
            {item.camion?.immatriculation}
          </span>
          <span className="text-[10px] text-slate-400 mt-1 font-medium">{item.camion?.marque}</span>
        </div>
      ),
    },
    {
      key: "chauffeur",
      header: "Chauffeur",
      className: "w-48",
      render: (item: any) => (
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-full bg-slate-100 dark:bg-slate-700 flex items-center justify-center text-[10px] font-bold text-slate-400 border border-slate-200 dark:border-slate-700">
            {item.chauffeur ? `${item.chauffeur.prenom?.[0] || ""}${item.chauffeur.nom?.[0] || ""}` : "?"}
          </div>
          <span className="text-sm font-bold text-slate-600 dark:text-slate-300 truncate">
            {item.chauffeur ? `${item.chauffeur.prenom || ""} ${item.chauffeur.nom}` : "Non assigné"}
          </span>
        </div>
      ),
    },
    {
      key: "destination",
      header: "Destination",
      render: (item: any) => (
        <div className="flex flex-col">
          <span className="text-sm font-bold text-slate-700 dark:text-slate-200 truncate block max-w-[300px]">{item.destination}</span>
          <span className="text-[10px] text-slate-400 font-medium">Voyage #{item.numeroVoyage}</span>
        </div>
      ),
    },
    {
      key: "statut",
      header: "Statut",
      className: "w-32",
      render: (item: any) => getStatusBadge(item.statut),
    },
    {
      key: "actions",
      header: "Action",
      className: "w-44 text-right",
      render: (item: any) =>
        item.statut === "CLOTURE" ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={(e) => {
              e.stopPropagation();
              handleVoirFiche(item);
            }}
            className="text-[10px] font-bold uppercase tracking-wide px-3 h-8 rounded-lg text-fleet-blue"
          >
            Fiche A4
          </Button>
        ) : (
          <Button
            size="sm"
            variant="primary"
            onClick={(e) => {
              e.stopPropagation();
              handleOpenEndModal(item);
            }}
            className="text-[10px] font-bold uppercase tracking-wide px-3 h-8 rounded-lg"
          >
            Clôturer
          </Button>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl border-l-4 border-amber-500 bg-white dark:bg-slate-900 shadow-sm relative overflow-hidden group">
          <div className="absolute inset-0 bg-amber-50/50 dark:bg-amber-950/20 pointer-events-none" />
          <div className="relative z-10">
            <p className="text-[9px] font-bold uppercase text-slate-400 tracking-wide">Voyages en cours</p>
            <p className="text-2xl font-bold leading-none text-amber-600 dark:text-amber-300 tracking-tight mt-1">{stats.actifs}</p>
            <p className="text-[10px] text-slate-500 dark:text-slate-300 font-semibold mt-1.5 uppercase tracking-tighter">Missions actives sur la route</p>
          </div>
        </div>

        <div className="p-4 rounded-2xl border-l-4 border-fleet-blue bg-white dark:bg-slate-900 shadow-sm relative overflow-hidden group">
          <div className="absolute inset-0 bg-fleet-blue/5 pointer-events-none" />
          <div className="relative z-10">
            <p className="text-[9px] font-bold uppercase text-slate-400 tracking-wide">Distance Totale</p>
            <p className="text-2xl font-bold leading-none text-fleet-blue tracking-tight mt-1">{stats.totalKm.toLocaleString()} km</p>
            <p className="text-[10px] text-slate-500 dark:text-slate-300 font-semibold mt-1.5 uppercase tracking-tighter">Cumul des kilomètres parcourus</p>
          </div>
        </div>

        <div className="p-4 rounded-2xl border-l-4 border-rose-500 bg-white dark:bg-slate-900 shadow-sm relative overflow-hidden group">
          <div className="absolute inset-0 bg-rose-50/50 dark:bg-rose-950/20 pointer-events-none" />
          <div className="relative z-10">
            <p className="text-[9px] font-bold uppercase text-slate-400 tracking-wide">Budget Carburant</p>
            <p className="text-2xl font-bold leading-none text-rose-600 dark:text-rose-400 tracking-tight mt-1">{formatMontantAbrege(stats.totalCarb)}</p>
            <p className="text-[10px] text-slate-500 dark:text-slate-300 font-semibold mt-1.5 uppercase tracking-tighter">Dépenses totales sur voyages</p>
          </div>
        </div>
      </div>

      {/* Main Table */}
      <TableCard>
        {/* Search + Add Button + Filters */}
        <div className="flex flex-col md:flex-row items-center justify-between gap-4 px-6 py-4">
          <div className="flex-1 flex flex-wrap items-center gap-4">
            <div className="w-full md:w-64">
              <div className="relative">
                <svg className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                <input
                  type="text"
                  placeholder="Rechercher une destination, un camion ou un chauffeur..."
                  className="w-full h-10 pl-10 pr-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-fleet-blue/20 focus:border-fleet-blue"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              {[
                { value: "tous", label: "Tous" },
                { value: "EN_COURS", label: "En route" },
                { value: "CLOTURE", label: "Terminés" },
              ].map((btn) => (
                <button
                  key={btn.value}
                  onClick={() => setFilterStatut(btn.value)}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wide transition-colors flex-shrink-0 ${
                    filterStatut === btn.value
                      ? "bg-fleet-blue text-white"
                      : "bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/50"
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>
          {isEditor && (
            <Button onClick={handleOpenAddModal}>
              <svg className="w-5 h-5 mr-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg>
              Nouveau Voyage
            </Button>
          )}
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
              data={paginatedVoyages}
              onRowClick={(item) => handleOpenDetailModal(item)}
              emptyMessage="Aucun voyage trouvé."
            />
            <div className="px-6 py-4 border-t border-slate-50 dark:border-slate-700 bg-slate-50/30 dark:bg-slate-800/30">
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
                pageSize={pageSize}
                onPageSizeChange={setPageSize}
                totalItems={voyages.length}
              />
            </div>
          </>
        )}
      </TableCard>

      {/* Modal - Démarrer un voyage */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title="Démarrer un voyage"
      >
        <form onSubmit={handleStartVoyage} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Select
              label="Camion *"
              value={camionId}
              onChange={(value) => setCamionId(value)}
              placeholder="Sélectionner le camion"
              options={camions.map((c) => ({
                value: String(c.id),
                label: `${c.immatriculation} (${c.marque} - ${c.kilometrageActuel} km)`,
              }))}
              required
            />
            <Select
              label="Chauffeur"
              value={chauffeurId}
              onChange={(value) => setChauffeurId(value)}
              placeholder="Sélectionner le chauffeur"
              options={chauffeurs.map((ch) => ({
                value: String(ch.id),
                label: `${ch.prenom || ""} ${ch.nom}`,
              }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Kilométrage de Départ *"
              type="number"
              placeholder="Odomètre actuel"
              value={kilometrageDepart}
              onChange={(e) => setKilometrageDepart(e.target.value)}
              required
            />
            <Input
              label="Date & Heure de début"
              type="datetime-local"
              value={dateDebut}
              onChange={(e) => setDateDebut(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Destination / Mission *"
              placeholder="Ex: Dakar - Saint-Louis"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              required
            />
            <Input
              label="Prévision Carburant (F CFA)"
              type="number"
              placeholder="Montant alloué"
              value={montantPrevisionCarburant}
              onChange={(e) => setMontantPrevisionCarburant(e.target.value)}
            />
          </div>

          <div className="p-4 rounded-xl border border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 space-y-4">
            <h4 className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 flex items-center gap-2">
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              Type de carburant
            </h4>
            <Select
              label="Carburant utilisé"
              value={typeCarburant}
              onChange={setTypeCarburant}
              placeholder="Sélectionner"
              options={[
                { value: "Diesel", label: "Diesel" },
                { value: "Super 91", label: "Super 91" },
              ]}
            />
          </div>
          <div className="p-4 rounded-xl border border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 space-y-3">
            <h4 className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 flex items-center gap-2">
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.94-3.197a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0zm6 3a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zm-13.5 0a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z" />
              </svg>
              Apprentis sur ce voyage (optionnel)
            </h4>
            {(() => {
              const tousLesApprentis = chauffeurs.filter((ch: any) => ch.estApprenti);
              const idsSelectionnes = apprentiIds.map(String);
              return (
                <MultiSelect
                  placeholder="Aucun apprenti sélectionné"
                  emptyMessage="Aucun apprenti enregistré pour l'instant — Chauffeurs → Nouvel Apprenti."
                  options={tousLesApprentis.map((ch: any) => {
                    const dejaEnVoyage = Array.isArray(ch.voyagesApprenti) && ch.voyagesApprenti.length > 0;
                    return {
                      value: String(ch.id),
                      label:
                        `${ch.prenom || ""} ${ch.nom}`.trim() +
                        (dejaEnVoyage ? ` (déjà sur ${ch.voyagesApprenti[0].numeroVoyage})` : ""),
                    };
                  })}
                  selected={idsSelectionnes}
                  onChange={(values) => {
                    const ajoutes = values.filter((v) => !idsSelectionnes.includes(v));
                    const retires = idsSelectionnes.filter((v) => !values.includes(v));
                    [...ajoutes, ...retires].forEach((v) => {
                      const ch = tousLesApprentis.find((c: any) => String(c.id) === v);
                      if (ch) handleToggleApprenti(ch);
                    });
                  }}
                />
              );
            })()}
          </div>
          <Input
            label="Observations"
            placeholder="Notes sur la marchandise, instructions particulières..."
            value={observations}
            onChange={(e) => setObservations(e.target.value)}
          />

          <div className="flex justify-end gap-3 pt-4 border-t border-gray-100 dark:border-slate-700">
            <Button type="button" variant="ghost" onClick={() => setIsAddModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" loading={isSubmitting}>
              Démarrer le voyage
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal - Clôturer un voyage */}
      <Modal
        isOpen={isEndModalOpen}
        onClose={() => setIsEndModalOpen(false)}
        title="Clôturer le voyage"
      >
        {selectedVoyage && (
          <form onSubmit={handleEndVoyage} className="space-y-4">
            {/* Résumé du voyage */}
            <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl border border-slate-100 dark:border-slate-700 text-xs space-y-1 text-gray-600 dark:text-slate-300">
              <p><strong>Numéro :</strong> {selectedVoyage.numeroVoyage}</p>
              <p><strong>Camion :</strong> {selectedVoyage.camion?.immatriculation}</p>
              <p><strong>Destination :</strong> {selectedVoyage.destination}</p>
              <p><strong>Départ le :</strong> {formatDate(selectedVoyage.dateDebut)} — {selectedVoyage.kilometrageDepart.toLocaleString()} km</p>
              <p><strong>Carburant :</strong> {selectedVoyage.typeCarburant || "Non défini"} — Budget prévu : {formatMontant(selectedVoyage.montantPrevisionCarburant || 0)}</p>
            </div>

            {/* Trajet */}
            <div className="grid grid-cols-2 gap-4">
              <Input
                label="Kilométrage d'arrivée *"
                type="number"
                placeholder="Index odomètre fin"
                value={kilometrageArrivee}
                onChange={(e) => setKilometrageArrivee(e.target.value)}
                required
              />
              <Input
                label="Date & Heure de fin *"
                type="datetime-local"
                value={dateFin}
                onChange={(e) => setDateFin(e.target.value)}
                required
              />
            </div>

            {parseInt(kilometrageArrivee) > selectedVoyage.kilometrageDepart && (
              <p className="text-[10px] font-bold text-fleet-blue -mt-2">
                Distance : {(parseInt(kilometrageArrivee) - selectedVoyage.kilometrageDepart).toLocaleString("fr-FR")} km
              </p>
            )}

            {/* Carburant réel */}
            <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.362 5.214A8.252 8.252 0 0112 21 8.25 8.25 0 016.038 7.048 8.287 8.287 0 009 9.6a8.983 8.983 0 013.361-6.867 8.21 8.21 0 003 2.48z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 18a3.75 3.75 0 00.495-7.467 5.99 5.99 0 00-1.925 3.546 5.974 5.974 0 01-2.133-1A3.75 3.75 0 0012 18z" />
                  </svg>
                  Coût carburant réel
                </h4>
              </div>
              <Input
                label="Montant total carburant (F CFA) *"
                type="number"
                placeholder="Montant facturé aux stations"
                value={coutCarburant}
                onChange={(e) => setCoutCarburant(e.target.value)}
                required
              />
              <p className="text-[10px] text-emerald-600 dark:text-emerald-400">
                Les litres consommés seront calculés automatiquement selon le prix du litre défini dans Paramètres.
              </p>
              {/* Reçus carburant */}
              <div className="space-y-2">
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wide">Reçus carburant (scans / photos)</label>
                <label className="flex items-center justify-center w-full px-4 py-3 border-2 border-dashed border-emerald-200 dark:border-emerald-800 rounded-xl hover:border-emerald-500 hover:bg-emerald-50 transition-all cursor-pointer bg-white dark:bg-slate-900">
                  <div className="flex flex-col items-center gap-1">
                    <svg className="w-5 h-5 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a2 2 0 002 2h12a2 2 0 002-2v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                    <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-300">Joindre les reçus carburant</span>
                  </div>
                  <input type="file" className="hidden" accept="image/*,application/pdf" multiple onChange={(e) => handleFileChange(e, setRecusCarburantFiles)} />
                </label>
                {recusCarburantFiles.length > 0 && (
                  <div className="grid grid-cols-3 gap-2 mt-2">
                    {recusCarburantFiles.map((file, idx) => (
                      <div key={idx} className="relative group rounded-lg border border-slate-100 dark:border-slate-700 overflow-hidden bg-white dark:bg-slate-900 h-16">
                        {file.file.type.startsWith("image/") ? (
                          <img src={file.preview} alt="Preview" className="w-full h-full object-cover" />
                        ) : (
                          <div className="flex items-center justify-center h-full"><svg className="w-5 h-5 text-rose-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" /></svg></div>
                        )}
                        <button type="button" onClick={() => removeFileFromList(idx, setRecusCarburantFiles)} className="absolute top-0.5 right-0.5 p-0.5 bg-rose-500 text-white rounded shadow-lg opacity-0 group-hover:opacity-100"><svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg></button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Péages */}
            <div className="p-4 rounded-xl border border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 space-y-3">
              <h4 className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Péages & barrières</h4>
              <Input
                label="Total péages (F CFA)"
                type="number"
                placeholder="0"
                value={coutPeages}
                onChange={(e) => setCoutPeages(e.target.value)}
              />
              <div className="space-y-2">
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wide">Reçus péage (scans / photos)</label>
                <label className="flex items-center justify-center w-full px-4 py-3 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl hover:border-fleet-blue hover:bg-fleet-blue/5 transition-all cursor-pointer bg-white dark:bg-slate-900">
                  <div className="flex flex-col items-center gap-1">
                    <svg className="w-5 h-5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a2 2 0 002 2h12a2 2 0 002-2v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-300">Joindre les tickets péage</span>
                  </div>
                  <input type="file" className="hidden" accept="image/*,application/pdf" multiple onChange={(e) => handleFileChange(e, setRecusPeageFiles)} />
                </label>
                {recusPeageFiles.length > 0 && (
                  <div className="grid grid-cols-3 gap-2 mt-2">
                    {recusPeageFiles.map((file, idx) => (
                      <div key={idx} className="relative group rounded-lg border border-slate-100 dark:border-slate-700 overflow-hidden bg-white dark:bg-slate-900 h-16">
                        {file.file.type.startsWith("image/") ? (
                          <img src={file.preview} alt="Preview" className="w-full h-full object-cover" />
                        ) : (
                          <div className="flex items-center justify-center h-full"><svg className="w-5 h-5 text-rose-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" /></svg></div>
                        )}
                        <button type="button" onClick={() => removeFileFromList(idx, setRecusPeageFiles)} className="absolute top-0.5 right-0.5 p-0.5 bg-rose-500 text-white rounded shadow-lg opacity-0 group-hover:opacity-100"><svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg></button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Autres frais */}
            <Input
              label="Autres frais (F CFA)"
              type="number"
              placeholder="Frais divers non catégorisés"
              value={autresCouts}
              onChange={(e) => setAutresCouts(e.target.value)}
            />

            {/* Panne en route */}
            <div className="p-4 rounded-xl border border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Panne en route</h4>
                <button
                  type="button"
                  onClick={() => setPanneActive(!panneActive)}
                  className={`relative w-11 h-6 rounded-full transition-colors ${panneActive ? "bg-rose-600" : "bg-slate-300 dark:bg-slate-600"}`}
                >
                  <div className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${panneActive ? "translate-x-6" : "translate-x-0.5"}`} />
                </button>
              </div>
              {panneActive && (
                <>
                  <Input label="Description de la panne *" placeholder="Problème survenu" value={panneDescription} onChange={(e) => setPanneDescription(e.target.value)} required />
                  <div className="grid grid-cols-2 gap-4">
                    <Input label="Garage / dépanneur" placeholder="Nom du prestataire" value={panneGarage} onChange={(e) => setPanneGarage(e.target.value)} />
                    <Input label="Main d'œuvre (F CFA)" type="number" placeholder="0" value={panneMainOeuvre} onChange={(e) => setPanneMainOeuvre(e.target.value)} />
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">Pièces changées</label>
                      <button type="button" onClick={() => setPannePieces([...pannePieces, { nom: "", quantite: "1", prixUnitaire: "" }])} className="text-[10px] font-bold text-fleet-blue hover:underline">+ Ajouter</button>
                    </div>
                    {pannePieces.map((p, i) => (
                      <div key={i} className="grid grid-cols-12 gap-2 items-end">
                        <div className="col-span-5"><Input label="" placeholder="Nom pièce" value={p.nom} onChange={(e) => { const arr = [...pannePieces]; arr[i].nom = e.target.value; setPannePieces(arr); }} /></div>
                        <div className="col-span-2"><Input label="" type="number" placeholder="Qté" value={p.quantite} onChange={(e) => { const arr = [...pannePieces]; arr[i].quantite = e.target.value; setPannePieces(arr); }} /></div>
                        <div className="col-span-4"><Input label="" type="number" placeholder="Prix unitaire" value={p.prixUnitaire} onChange={(e) => { const arr = [...pannePieces]; arr[i].prixUnitaire = e.target.value; setPannePieces(arr); }} /></div>
                        <div className="col-span-1"><button type="button" onClick={() => setPannePieces(pannePieces.filter((_, j) => j !== i))} className="p-1.5 text-rose-500 hover:text-rose-700"><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg></button></div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Notes retour */}
            <Input
              label="Notes retour / observations"
              placeholder="Problèmes rencontrés, état du véhicule..."
              value={notesRetour}
              onChange={(e) => setNotesRetour(e.target.value)}
            />

            {/* Synthèse live */}
            {(() => {
              const kmArr = parseInt(kilometrageArrivee);
              const dist = !isNaN(kmArr) && kmArr > selectedVoyage.kilometrageDepart ? kmArr - selectedVoyage.kilometrageDepart : null;
              const carb = parseFloat(coutCarburant) || 0;
              const peages = parseFloat(coutPeages) || 0;
              const autres = parseFloat(autresCouts) || 0;
              const panneCost = panneActive ? (parseFloat(panneMainOeuvre) || 0) + pannePieces.reduce((s, p) => s + (parseInt(p.quantite) || 0) * (parseFloat(p.prixUnitaire) || 0), 0) : 0;
              const total = carb + peages + autres + panneCost;
              const prevision = selectedVoyage.montantPrevisionCarburant || 0;
              const ecart = prevision > 0 ? total - prevision : null;

              return (
                <div className="p-4 rounded-xl border border-fleet-blue/20 bg-fleet-blue/5 space-y-2">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-fleet-blue">Synthèse de clôture</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div><p className="text-slate-400 font-bold uppercase text-[9px]">Distance</p><p className="font-bold text-slate-800 dark:text-slate-200">{dist ? `${dist.toLocaleString("fr-FR")} km` : "—"}</p></div>
                    <div><p className="text-slate-400 font-bold uppercase text-[9px]">Carburant</p><p className="font-bold text-emerald-600 dark:text-emerald-400">{formatMontant(carb)}</p></div>
                    <div><p className="text-slate-400 font-bold uppercase text-[9px]">Péages</p><p className="font-bold text-slate-800 dark:text-slate-200">{formatMontant(peages)}</p></div>
                    <div><p className="text-slate-400 font-bold uppercase text-[9px]">Total réel</p><p className="font-bold text-fleet-blue">{formatMontant(total)}</p></div>
                  </div>
                  {ecart != null && (
                    <div className="pt-2 mt-1 border-t border-fleet-blue/10 flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-500">Prévu : {formatMontant(prevision)}</span>
                      <span className={cn("font-bold", ecart > 0 ? "text-red-600" : "text-emerald-600")}>
                        {ecart > 0 ? "+" : "−"}{formatMontant(Math.abs(ecart))} vs prévu
                      </span>
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="flex justify-end gap-3 pt-4 border-t border-gray-100 dark:border-slate-700">
              <Button type="button" variant="ghost" onClick={() => setIsEndModalOpen(false)}>Annuler</Button>
              <Button type="submit" loading={isSubmitting || uploadingEnd} className="bg-fleet-blue hover:bg-fleet-blue-dark text-white border-none">
                Clôturer le voyage
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal - Détails du voyage */}
      <Modal
        isOpen={isDetailModalOpen}
        onClose={() => setIsDetailModalOpen(false)}
        title="Fiche de Voyage"
        size="xl"
        noScroll
      >
        {selectedVoyage && (
          <div className="space-y-5 h-full flex flex-col">
            {/* Header Section with key stats */}
            <div className="flex items-center justify-between p-4 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-100 dark:border-slate-700 shrink-0">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-fleet-blue text-white flex items-center justify-center">
                  <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13 5l7 7-7 7M5 5l7 7-7 7" />
                  </svg>
                </div>
                <div>
                  <h4 className="text-lg font-bold text-slate-800 dark:text-slate-200 tracking-tight uppercase">Voyage #{selectedVoyage.numeroVoyage}</h4>
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-wide">{selectedVoyage.destination}</p>
                </div>
              </div>
              <div className="flex items-center gap-6">
                <div className="text-right border-r border-slate-200 dark:border-slate-700 pr-6 hidden sm:block">
                  <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wide mb-0.5">Distance</p>
                  <p className="text-sm font-bold text-fleet-blue">
                    {selectedVoyage.kilometrageArrivee 
                      ? `${(selectedVoyage.kilometrageArrivee - selectedVoyage.kilometrageDepart).toLocaleString()} km` 
                      : "En cours..."}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  {getStatusBadge(selectedVoyage.statut)}
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{formatDate(selectedVoyage.dateDebut)}</span>
                </div>
              </div>
            </div>

            {/* Alertes maintenance du véhicule */}
            {(() => {
              const alertesVehicule = alertesMaintenance.filter((a) => a.camionId === selectedVoyage.camionId);
              if (alertesVehicule.length === 0) return null;
              return (
                <div className="space-y-1.5 shrink-0">
                  {alertesVehicule.map((alert: any, i: number) => {
                    const isCritique = alert.severity === "critique";
                    return (
                      <div
                        key={i}
                        className={cn(
                          "flex items-center gap-3 px-4 py-2.5 rounded-xl border",
                          isCritique
                            ? "border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30"
                            : "border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30"
                        )}
                      >
                        <span className={cn("w-2 h-2 rounded-full shrink-0", isCritique ? "bg-rose-500" : "bg-amber-500")} />
                        <span className="text-xs font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500 w-24 shrink-0">
                          {alert.type === "vidange" ? "Vidange" : alert.type === "assurance" ? "Assurance" : "Visite technique"}
                        </span>
                        <span className="text-sm font-bold text-slate-700 dark:text-slate-200 flex-1">{alert.message}</span>
                        {alert.type === "vidange" && isEditor && (
                          <Button
                            size="sm"
                            variant="secondary"
                            className="!h-8 !px-4 text-[10px]"
                            onClick={() =>
                              handleOuvrirMaintenance(
                                selectedVoyage.camionId,
                                "vidange",
                                selectedVoyage.camion?.kilometrageActuel || selectedVoyage.kilometrageArrivee || selectedVoyage.kilometrageDepart
                              )
                            }
                          >
                            Faire la vidange
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })()}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1 min-h-0 overflow-hidden">
              {/* Left Side: Infos & Finances (8 cols) */}
              <div className="lg:col-span-8 flex flex-col gap-6 overflow-y-auto pr-1">
                {/* Actors & Trajet Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Acteurs */}
                  <div className="space-y-3">
                    <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-700 shadow-sm flex items-center gap-4">
                      <div className="w-10 h-10 rounded-full bg-fleet-blue/5 text-fleet-blue flex items-center justify-center shrink-0">
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" /></svg>
                      </div>
                      <div>
                        <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wide">Véhicule</p>
                        <p className="text-sm font-bold text-fleet-blue">{selectedVoyage.camion?.immatriculation}</p>
                        <p className="text-[10px] font-bold text-slate-500 dark:text-slate-300">{selectedVoyage.camion?.marque} {selectedVoyage.camion?.modele}</p>
                      </div>
                    </div>
                    <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-700 shadow-sm flex items-center gap-4">
                      <div className="w-10 h-10 rounded-full bg-slate-50 dark:bg-slate-800/50 text-slate-400 flex items-center justify-center shrink-0">
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>
                      </div>
                      <div>
                        <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wide">Chauffeur</p>
                        <p className="text-sm font-bold text-slate-800 dark:text-slate-200">{selectedVoyage.chauffeur ? `${selectedVoyage.chauffeur.prenom} ${selectedVoyage.chauffeur.nom}` : "Non assigné"}</p>
                        <p className="text-[10px] font-bold text-slate-500 dark:text-slate-300">{selectedVoyage.chauffeur?.telephone || "—"}</p>
                      </div>
                    </div>
                    {Array.isArray(selectedVoyage.apprentis) && selectedVoyage.apprentis.length > 0 && (
                      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-700 shadow-sm flex items-center gap-4">
                        <div className="w-10 h-10 rounded-full bg-amber-50 dark:bg-amber-950/30 text-amber-500 flex items-center justify-center shrink-0">
                          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>
                        </div>
                        <div className="min-w-0">
                          <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wide">Apprenti(s)</p>
                          <p className="text-sm font-bold text-slate-800 dark:text-slate-200 truncate">
                            {selectedVoyage.apprentis.map((a: any) => `${a.prenom || ""} ${a.nom}`.trim()).join(", ")}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Trajet */}
                  <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700 space-y-4">
                    <h4 className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700 pb-2 flex items-center gap-2">
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" /></svg>
                      Suivi Odomètre
                    </h4>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                      <div>
                        <p className="text-[9px] font-bold text-slate-400 uppercase">Index Départ</p>
                        <p className="text-xs font-bold text-slate-700 dark:text-slate-200">{selectedVoyage.kilometrageDepart?.toLocaleString()} km</p>
                      </div>
                      <div>
                        <p className="text-[9px] font-bold text-slate-400 uppercase">Index Arrivée</p>
                        <p className="text-xs font-bold text-slate-700 dark:text-slate-200">{selectedVoyage.kilometrageArrivee?.toLocaleString() || "—"} km</p>
                      </div>
                      <div className="col-span-2 pt-2 border-t border-slate-200/50 dark:border-slate-700/50">
                        <p className="text-[9px] font-bold text-slate-400 uppercase">Dates Trajet</p>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-200">{formatDate(selectedVoyage.dateDebut).split(' ')[0]}</span>
                          <span className="text-slate-300 dark:text-slate-600">→</span>
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-200">{selectedVoyage.dateFin ? formatDate(selectedVoyage.dateFin).split(' ')[0] : "..."}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Carburant Section */}
                <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-700 shadow-sm space-y-5">
                  <div className="flex items-center justify-between border-b border-slate-50 dark:border-slate-700 pb-3">
                    <h4 className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-300 flex items-center gap-2">
                      <svg className="w-3.5 h-3.5 text-fleet-blue" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                      Analyse Financière Carburant
                    </h4>
                    <span className="text-[10px] font-bold text-fleet-blue bg-fleet-blue/5 px-2 py-0.5 rounded-lg border border-fleet-blue/10 uppercase">Dossier #{selectedVoyage.carburant?.id}</span>
                  </div>
                  
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    <div className="space-y-1">
                      <p className="text-[9px] font-bold text-slate-400 uppercase">Dépenses Réelles du Voyage</p>
                      <p className="text-lg font-bold text-rose-500 dark:text-rose-400">{formatMontant(selectedVoyage.carburant?.totalDepenses || 0)}</p>
                    </div>
                    <div className="space-y-1 text-right">
                      <p className="text-[9px] font-bold text-slate-400 uppercase">Budget Véhicule Restant</p>
                      <p className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                        {formatMontant(selectedVoyage.camion?.budgetRestant || 0)}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex justify-between items-center text-[10px] font-bold uppercase">
                      <span className="text-slate-400 tracking-wide">Dépenses cumulées</span>
                      <span className="text-rose-500 dark:text-rose-400">
                        {formatMontant(selectedVoyage.carburant?.totalDepenses || 0)}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden shadow-inner">
                      <div 
                        className="h-full transition-all duration-700 ease-out bg-rose-500"
                        style={{ width: "100%" }}
                      />
                    </div>
                    <p className="text-[9px] text-slate-400 font-medium italic mt-1">
                      Note: Chaque ticket ajout&eacute; s&apos;accumule et se d&eacute;duit du budget annuel du v&eacute;hicule.
                    </p>
                  </div>

                  {selectedVoyage.statut === "CLOTURE" && selectedVoyage.consoMoyenne && (
                    <div className="p-4 rounded-xl bg-slate-900 text-white flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-white/10 flex items-center justify-center">
                          <svg className="w-5 h-5 text-fleet-blue" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg>
                        </div>
                        <div>
                          <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wide">Efficience Énergétique</p>
                          <p className="text-xs font-bold text-slate-200 italic">Consommation calculée pour ce trajet</p>
                        </div>
                      </div>
                      <p className="text-2xl font-bold text-fleet-blue">{selectedVoyage.consoMoyenne} <span className="text-xs text-slate-400">L/100</span></p>
                    </div>
                  )}
                </div>

                {selectedVoyage.observations && (
                  <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/50 relative overflow-hidden">
                    <div className="absolute top-0 right-0 p-2 opacity-10">
                      <svg className="w-12 h-12 text-amber-600 dark:text-amber-300" fill="currentColor" viewBox="0 0 24 24"><path d="M14.017 21L14.017 18C14.017 16.8954 14.9124 16 16.017 16H19.017C19.5693 16 20.017 15.5523 20.017 15V9C20.017 8.44772 19.5693 8 19.017 8H16.017C14.9124 8 14.017 7.10457 14.017 6V3L21.017 3V15C21.017 18.3137 18.3307 21 15.017 21H14.017ZM3 21L3 18C3 16.8954 3.89543 16 5 16H8C8.55228 16 9 15.5523 9 15V9C9 8.44772 8.55228 8 8 8H5C3.89543 8 3 7.10457 3 6V3L10 3V15C10 18.3137 7.31371 21 4 21H3Z" /></svg>
                    </div>
                    <p className="text-[10px] font-bold text-amber-700 dark:text-amber-300 uppercase mb-2 flex items-center gap-1.5 relative z-10">Observations de voyage</p>
                    <p className="text-sm text-amber-900 dark:text-amber-100 leading-relaxed font-medium relative z-10 italic">&ldquo;{selectedVoyage.observations}&rdquo;</p>
                  </div>
                )}
              </div>

              {/* Right Side: History (4 cols) */}
              <div className="lg:col-span-4 flex flex-col min-h-0 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-700 rounded-2xl shadow-sm overflow-hidden">
                <div className="p-4 border-b border-slate-50 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50 flex justify-between items-center">
                  <h4 className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-300">Mouvements Carburant</h4>
                  {(selectedVoyage.statut === "EN_COURS" || selectedVoyage.statut === "en_cours") && (
                    <button
                      onClick={handleOpenAddFuelModal}
                      className="bg-fleet-blue text-white p-1 rounded-md hover:bg-fleet-blue-dark transition-colors shadow-sm"
                      title="Ajouter un ticket"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m8-8H4" />
                      </svg>
                    </button>
                  )}
                </div>
                <div className="flex-1 overflow-y-auto">
                  {selectedVoyage.carburant?.mouvements && selectedVoyage.carburant.mouvements.length > 0 ? (
                    <div className="divide-y divide-slate-50 dark:divide-slate-700">
                      {selectedVoyage.carburant.mouvements.map((mvt: any) => (
                        <div key={mvt.id} className="p-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors group">
                          <div className="flex justify-between items-start mb-1.5">
                            <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">{formatDate(mvt.dateOperation).split(' ')[0]}</span>
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100 group-hover:text-fleet-blue transition-colors">{formatMontant(mvt.montant)}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="w-1.5 h-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/30 shadow-[0_0_8px_rgba(16,185,129,0.5)]"></div>
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 font-bold truncate">{mvt.stationService || "Station non précisée"}</p>
                          </div>
                          {mvt.commentaire && (
                            <p className="text-[10px] text-slate-400 mt-1 line-clamp-2 italic leading-tight">&ldquo;{mvt.commentaire}&rdquo;</p>
                          )}
                          {mvt.recus && mvt.recus.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-2">
                              {mvt.recus.map((recu: any) => (
                                <a
                                  key={recu.id}
                                  href={recu.cheminImage}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 rounded-md bg-fleet-blue/5 px-2 py-1 text-[9px] font-bold uppercase tracking-wide text-fleet-blue hover:bg-fleet-blue hover:text-white transition-colors"
                                >
                                  Ticket
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-3 opacity-40">
                      <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-300 dark:text-slate-400 flex items-center justify-center">
                        <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>
                      </div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">Aucun mouvement</p>
                    </div>
                  )}
                </div>
                <div className="p-4 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-50 dark:border-slate-700 text-center">
                  <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wide">Dépenses totales voyage</p>
                  <p className="text-lg font-bold text-rose-500 dark:text-rose-400 mt-0.5">{formatMontant(selectedVoyage.carburant?.totalDepenses || 0)}</p>
                </div>
              </div>
            </div>

            <div className="flex justify-between items-center pt-4 border-t border-slate-100 dark:border-slate-700 shrink-0">
              <div className="flex gap-3">
                <Button
                  variant="danger"
                  size="sm"
                   onClick={() => { setIsDetailModalOpen(false); setDeleteTarget(selectedVoyage.id); }}
                  className="h-10 px-6 rounded-xl font-bold text-[10px] uppercase tracking-wide"
                >
                  Supprimer le dossier
                </Button>
                {selectedVoyage.statut === "CLOTURE" && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleVoirFiche(selectedVoyage)}
                    className="h-10 px-6 rounded-xl font-bold text-[10px] uppercase tracking-wide"
                  >
                    Voir la fiche A4 (PDF)
                  </Button>
                )}
              </div>
              <Button type="button" variant="ghost" onClick={() => setIsDetailModalOpen(false)} className="h-10 px-6 rounded-xl font-bold text-[10px] uppercase tracking-wide border-none">
                Fermer la fiche
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal - Aperçu A4 de la fiche de voyage */}
      <Modal
        isOpen={ficheVoyage !== null}
        onClose={handleFermerFiche}
        title={ficheVoyage ? `Fiche de voyage — ${ficheVoyage.numeroVoyage}` : "Fiche de voyage"}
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
              <iframe src={fichePdfUrl} title="Fiche de voyage (A4)" className="w-full h-full border-0" />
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

      <ConfirmModal
        isOpen={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteVoyage}
        loading={deleteLoading}
        title="Supprimer ce voyage ?"
        message="Le voyage, son dossier de carburant et son historique seront définitivement supprimés."
        confirmLabel="Supprimer"
      />

      <ConfirmModal
        isOpen={apprentiWarning !== null}
        onClose={() => setApprentiWarning(null)}
        onConfirm={() => {
          if (apprentiWarning) setApprentiIds((prev) => [...prev, apprentiWarning.ch.id]);
          setApprentiWarning(null);
        }}
        loading={false}
        title="Apprenti déjà en voyage"
        message={
          apprentiWarning
            ? `${apprentiWarning.ch.prenom || ""} ${apprentiWarning.ch.nom} est déjà affecté au voyage ${apprentiWarning.voyage.numeroVoyage}, actuellement en cours. Voulez-vous quand même l'ajouter à ce voyage ?`
            : ""
        }
        confirmLabel="Ajouter quand même"
      />

      {/* Modal - Ajouter du carburant */}
      <Modal
        isOpen={isAddFuelModalOpen}
        onClose={() => setIsAddFuelModalOpen(false)}
        title="Ajouter un Ticket Carburant"
      >
        <form onSubmit={handleAddFuel} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Montant (F CFA) *"
              type="number"
              placeholder="Ex: 45000"
              value={fuelMontant}
              onChange={(e) => setFuelFuelMontant(e.target.value)}
              required
            />
            <Input
              label="Date & Heure *"
              type="datetime-local"
              value={fuelDate}
              onChange={(e) => setFuelDate(e.target.value)}
              required
            />
          </div>
          <Input
            label="Station Service"
            placeholder="Ex: Shell Keur Massar"
            value={fuelStation}
            onChange={(e) => setFuelStation(e.target.value)}
          />
          
          <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">Ticket carburant</h4>
              <span className="text-[9px] font-bold text-amber-600 dark:text-amber-300 bg-amber-100 dark:bg-amber-950/30 px-2 py-0.5 rounded-full italic">Optionnel</span>
            </div>

            <div className="space-y-2">
              <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wide">Reçus (Photos/PDFs)</label>
              <div className="relative group">
                <input
                  type="file"
                  id="fuel-receipt-upload"
                  className="hidden"
                  accept="image/*,application/pdf"
                  multiple
                  onChange={(e) => handleFileChange(e, setReceiptFiles)}
                />
                <label
                  htmlFor="fuel-receipt-upload"
                  className="flex items-center justify-center w-full px-4 py-3 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl hover:border-fleet-blue hover:bg-fleet-blue/5 transition-all cursor-pointer bg-white dark:bg-slate-900"
                >
                  <div className="flex flex-col items-center gap-1">
                    <svg className="w-5 h-5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a2 2 0 002 2h12a2 2 0 002-2v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                    </svg>
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-300">Cliquer pour joindre le ticket</span>
                  </div>
                </label>
              </div>

              {receiptFiles.length > 0 && (
                <div className="grid grid-cols-3 gap-2 mt-2">
                  {receiptFiles.map((file, idx) => (
                    <div key={idx} className="relative group rounded-lg border border-slate-100 dark:border-slate-700 overflow-hidden bg-white dark:bg-slate-900 h-16">
                      {file.file.type.startsWith("image/") ? (
                        <img src={file.preview} alt="Preview" className="w-full h-full object-cover" />
                      ) : (
                        <div className="flex items-center justify-center h-full">
                          <svg className="w-5 h-5 text-rose-500 dark:text-rose-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" /></svg>
                        </div>
                      )}
                      <button 
                        type="button"
                        onClick={() => removeFileFromList(idx, setReceiptFiles)}
                        className="absolute top-0.5 right-0.5 p-0.5 bg-rose-500 text-white rounded shadow-lg opacity-0 group-hover:opacity-100"
                      >
                        <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <Input
            label="Commentaire"
            placeholder="Notes éventuelles..."
            value={fuelCommentaire}
            onChange={(e) => setFuelCommentaire(e.target.value)}
          />

          <div className="flex justify-end gap-3 pt-4 border-t border-gray-100 dark:border-slate-700">
            <Button type="button" variant="ghost" onClick={() => setIsAddFuelModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" loading={isSubmitting} disabled={uploadingReceipt}>
              Enregistrer le ticket
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal - Maintenance (déclenchée depuis une alerte de voyage) */}
      {isMaintenanceModalOpen && (
        <MaintenanceFormModal
          isOpen={isMaintenanceModalOpen}
          onClose={() => setIsMaintenanceModalOpen(false)}
          onSuccess={() => {
            setIsMaintenanceModalOpen(false);
            setToastMessage("Maintenance enregistrée — le kilométrage recommence à compter pour le prochain cycle");
            setToastType("success");
            setShowToast(true);
            mutateAlertes();
            fetchCamions();
            fetchVoyages();
          }}
          prefill={maintenancePrefill || undefined}
          camions={camions}
          cartesCarburant={cartesCarburant}
        />
      )}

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
