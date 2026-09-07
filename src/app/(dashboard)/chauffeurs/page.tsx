"use client";

import { useEffect, useState } from "react";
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

export default function ChauffeursPage() {
  const [search, setSearch] = useState("");
  const [filterStatut, setFilterStatut] = useState("tous");

  // Debounced search
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 400);
    return () => clearTimeout(timer);
  }, [search]);

  // Form Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingChauffeur, setEditingChauffeur] = useState<any>(null);

  // Form fields
  const [nom, setNom] = useState("");
  const [prenom, setPrenom] = useState("");
  const [telephone, setTelephone] = useState("");
  const [numeroPermis, setNumeroPermis] = useState("");
  const [statut, setStatut] = useState("actif");
  const [numeroCnib, setNumeroCnib] = useState("");
  const [dateExpirationCnib, setDateExpirationCnib] = useState("");
  const [camionId, setCamionId] = useState("aucun");
  const [apprentiIds, setApprentiIds] = useState<number[]>([]);
  const [filterRole, setFilterRole] = useState("tous");

  // Modale dédiée "Nouvel apprenti"
  const [isApprentiModalOpen, setIsApprentiModalOpen] = useState(false);
  const [isSubmittingApprenti, setIsSubmittingApprenti] = useState(false);
  const [appNom, setAppNom] = useState("");
  const [appPrenom, setAppPrenom] = useState("");
  const [appTelephone, setAppTelephone] = useState("");
  const [appNumeroPermis, setAppNumeroPermis] = useState("");
  const [appNumeroCnib, setAppNumeroCnib] = useState("");
  const [appDateExpirationCnib, setAppDateExpirationCnib] = useState("");
  const [appTitulaireId, setAppTitulaireId] = useState("");

  // Toasts
  const [toastMessage, setToastMessage] = useState("");
  const [toastType, setToastType] = useState<"success" | "error">("success");
  const [showToast, setShowToast] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<number | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const { data: session } = useSession();
  const isEditor = (session?.user as any)?.role !== "utilisateur";

  const chauffeursQuery = new URLSearchParams();
  if (debouncedSearch) chauffeursQuery.append("search", debouncedSearch);
  if (filterStatut && filterStatut !== "tous") chauffeursQuery.append("statut", filterStatut);
  const chauffeursUrl = `/api/chauffeurs?${chauffeursQuery.toString()}`;

  const { data: chauffeursData, isLoading: loading, mutate: mutateChauffeurs } = useSWR<any[]>(chauffeursUrl, fetcher);
  const chauffeurs = Array.isArray(chauffeursData) ? chauffeursData : [];
  const fetchChauffeurs = () => mutateChauffeurs();

  const { data: camionsData, mutate: mutateCamions } = useSWR<any[]>("/api/camions", fetcher);
  const camions = Array.isArray(camionsData) ? camionsData : [];
  const fetchCamions = () => mutateCamions();

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, filterStatut, filterRole]);

  // Rôle dérivé : Titulaire (a son camion), Apprenti (enregistré comme tel, rattaché ou non
  // à un titulaire), ou Sans affectation.
  const getRole = (ch: any): "titulaire" | "apprenti" | "sans_affectation" => {
    if (ch.camion) return "titulaire";
    if (ch.estApprenti) return "apprenti";
    return "sans_affectation";
  };

  const chauffeursAffiches =
    filterRole === "tous" ? chauffeurs : chauffeurs.filter((ch) => getRole(ch) === filterRole);

  const totalPages = Math.ceil(chauffeursAffiches.length / pageSize);
  const paginatedChauffeurs = chauffeursAffiches.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const handleOpenAddModal = () => {
    setEditingChauffeur(null);
    setNom("");
    setPrenom("");
    setTelephone("");
    setNumeroPermis("");
    setStatut("actif");
    setNumeroCnib("");
    setDateExpirationCnib("");
    setCamionId("aucun");
    setApprentiIds([]);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (chauffeur: any, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingChauffeur(chauffeur);
    setNom(chauffeur.nom);
    setPrenom(chauffeur.prenom || "");
    setTelephone(chauffeur.telephone || "");
    setNumeroPermis(chauffeur.numeroPermis || "");
    setStatut(chauffeur.statut);
    setNumeroCnib(chauffeur.numeroCnib || "");
    setDateExpirationCnib(
      chauffeur.dateExpirationCnib ? new Date(chauffeur.dateExpirationCnib).toISOString().split("T")[0] : ""
    );
    setCamionId(chauffeur.camion?.id ? String(chauffeur.camion.id) : "aucun");
    setApprentiIds(Array.isArray(chauffeur.apprentis) ? chauffeur.apprentis.map((a: any) => a.id) : []);
    setIsModalOpen(true);
  };

  const handleOpenApprentiModal = () => {
    setAppNom("");
    setAppPrenom("");
    setAppTelephone("");
    setAppNumeroPermis("");
    setAppNumeroCnib("");
    setAppDateExpirationCnib("");
    setAppTitulaireId("");
    setIsApprentiModalOpen(true);
  };

  // Titulaires disponibles pour rattacher un apprenti : tout chauffeur ayant un camion.
  // Un titulaire peut avoir plusieurs apprentis, il n'y a pas de limite.
  const getTitulairesOptions = () =>
    chauffeurs
      .filter((ch) => ch.camion)
      .map((ch) => ({
        value: String(ch.id),
        label: `${ch.prenom || ""} ${ch.nom} — ${ch.camion.immatriculation}`.trim(),
      }));

  // Apprentis pouvant être rattachés au chauffeur en cours d'édition (un titulaire) :
  // enregistrés comme apprenti, et pas déjà rattachés à un autre titulaire.
  const getApprentisDisponibles = () =>
    chauffeurs.filter(
      (ch) =>
        ch.estApprenti &&
        (!ch.titulaire || ch.titulaire.id === editingChauffeur?.id)
    );

  const handleSubmitApprenti = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingApprenti(true);
    try {
      const res = await fetch("/api/chauffeurs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nom: appNom,
          prenom: appPrenom,
          telephone: appTelephone,
          numeroPermis: appNumeroPermis,
          numeroCnib: appNumeroCnib,
          dateExpirationCnib: appDateExpirationCnib || null,
          statut: "actif",
          estApprenti: true,
          titulaireId: appTitulaireId || null,
        }),
      });
      const nouvelApprenti = await res.json();
      if (!res.ok) throw new Error(nouvelApprenti.error || "Erreur lors de la création de l'apprenti");

      if (appTitulaireId) {
        const titulaire = chauffeurs.find((ch) => String(ch.id) === appTitulaireId);
        setToastMessage(`${appPrenom || ""} ${appNom} enregistré comme apprenti de ${titulaire?.prenom || ""} ${titulaire?.nom || ""}`);
      } else {
        setToastMessage(`${appPrenom || ""} ${appNom} enregistré comme apprenti, sans titulaire pour l'instant`);
      }

      setToastType("success");
      setShowToast(true);
      setIsApprentiModalOpen(false);
      fetchChauffeurs();
    } catch (err) {
      setToastMessage(err instanceof Error ? err.message : "Une erreur est survenue");
      setToastType("error");
      setShowToast(true);
    } finally {
      setIsSubmittingApprenti(false);
    }
  };

  const handleDeleteChauffeur = (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setDeleteTarget(id);
  };

  const confirmDeleteChauffeur = () => {
    if (deleteTarget === null) return;
    setDeleteLoading(true);
    fetch(`/api/chauffeurs/${deleteTarget}`, { method: "DELETE" })
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setToastMessage("Chauffeur supprimé avec succès");
          setToastType("success");
          setShowToast(true);
          fetchChauffeurs();
          fetchCamions();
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    const payload = {
      nom,
      prenom,
      telephone,
      numeroPermis,
      statut,
      numeroCnib,
      dateExpirationCnib: dateExpirationCnib || null,
      camionId: camionId === "aucun" ? null : parseInt(camionId),
      apprentiIds,
    };

    const url = editingChauffeur ? `/api/chauffeurs/${editingChauffeur.id}` : "/api/chauffeurs";
    const method = editingChauffeur ? "PUT" : "POST";

    fetch(url, {
      method,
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
          setToastMessage(editingChauffeur ? "Chauffeur modifié avec succès" : "Chauffeur ajouté avec succès");
          setToastType("success");
          setShowToast(true);
          setIsModalOpen(false);
          fetchChauffeurs();
          fetchCamions();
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

  // Filtrer les camions disponibles dans le formulaire
  const getCamionsOptions = () => {
    const opts = [{ value: "aucun", label: "Aucun camion assigné" }];

    camions.forEach((c) => {
      // Un camion est disponible s'il n'a pas de chauffeur ou s'il est déjà assigné au chauffeur en cours d'édition
      const isAvailable = !c.chauffeurId || (editingChauffeur && c.chauffeurId === editingChauffeur.id);
      if (isAvailable) {
        opts.push({
          value: String(c.id),
          label: `${c.immatriculation} (${c.marque} ${c.modele || ""})`,
        });
      }
    });

    return opts;
  };

  const allColumns = [
    {
      key: "nomComplet",
      header: "Nom complet",
      render: (item: any) => (
        <span className="font-bold text-slate-800 text-sm">{item.prenom || ""} {item.nom}</span>
      ),
    },
    {
      key: "telephone",
      header: "Téléphone",
      render: (item: any) => (
        <span className="text-sm font-semibold text-slate-600">{item.telephone || "-"}</span>
      ),
    },
    {
      key: "numeroPermis",
      header: "N° Permis",
      render: (item: any) => (
        <span className="text-xs font-bold text-slate-500 tracking-wide">{item.numeroPermis || "-"}</span>
      ),
    },
    {
      key: "statut",
      header: "Statut",
      render: (item: any) => (
        <span className={`text-[9px] font-bold uppercase px-2 py-1 rounded-md border ${
          item.statut === "actif"
            ? "bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-300 border-green-200 dark:border-green-900/50"
            : "bg-gray-50 dark:bg-gray-950/30 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-900/50"
        }`}>
          {item.statut === "actif" ? "Actif" : "Inactif"}
        </span>
      ),
    },
    {
      key: "chauffeurAssigne",
      header: "Chauffeur",
      render: (item: any) => {
        if (!item.estApprenti) return <span className="text-slate-300 dark:text-slate-600 text-xs">-</span>;
        const titulaire = item.titulaire;
        return titulaire ? (
          <span className="font-bold text-fleet-blue bg-fleet-blue/10 px-2.5 py-1 rounded-lg text-[10px] uppercase tracking-wider border border-fleet-blue/20 w-fit">
            {titulaire.prenom || ""} {titulaire.nom}
          </span>
        ) : (
          <span className="text-slate-400 italic text-[10px] font-bold uppercase">Sans titulaire</span>
        );
      },
    },
    {
      key: "apprentisAssignes",
      header: "Apprenti",
      render: (item: any) => {
        const apprentis = Array.isArray(item.apprentis) ? item.apprentis : [];
        if (apprentis.length === 0) return <span className="text-slate-300 dark:text-slate-600 text-xs">-</span>;
        return (
          <div className="flex flex-col gap-1">
            {apprentis.map((a: any) => (
              <span
                key={a.id}
                className="font-bold text-amber-600 bg-amber-50 dark:bg-amber-950/30 px-2.5 py-1 rounded-lg text-[10px] uppercase tracking-wider border border-amber-200 dark:border-amber-900/50 w-fit"
              >
                {a.prenom || ""} {a.nom}
              </span>
            ))}
          </div>
        );
      },
    },
    {
      key: "camion",
      header: "Véhicule Assigné",
      render: (item: any) => item.camion ? (
        <span className="font-bold text-fleet-blue bg-fleet-blue/10 px-2.5 py-1 rounded-lg text-[10px] uppercase tracking-wider border border-fleet-blue/20">
          {item.camion.immatriculation}
        </span>
      ) : (
        <span className="text-slate-400 italic text-[10px] font-bold uppercase">Non assigné</span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (item: any) => (
        <div className="flex items-center justify-end gap-2">
          <button
            onClick={(e) => handleOpenEditModal(item, e)}
            className="p-2 text-amber-500 hover:bg-amber-500 hover:text-white rounded-lg transition-all"
            title="Modifier le chauffeur"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
            </svg>
          </button>
          <button
            onClick={(e) => handleDeleteChauffeur(item.id, e)}
            className="p-2 text-red-500 hover:bg-red-500 hover:text-white rounded-lg transition-all"
            title="Supprimer"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        </div>
      ),
    },
  ];

  // Sur la vue "Titulaires", la colonne Chauffeur (toujours vide sur ces lignes) n'a pas de sens.
  // Sur la vue "Apprentis", c'est la colonne Apprenti qui n'a pas de sens. On ne les affiche
  // ensemble que sur les vues mixtes ("Tous les rôles" / "Sans affectation").
  const columns = allColumns.filter((col) => {
    if (filterRole === "titulaire" && col.key === "chauffeurAssigne") return false;
    if (filterRole === "apprenti" && col.key === "apprentisAssignes") return false;
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Table */}
      <TableCard>
        {/* Search + Add Button + Filters */}
        <div className="flex flex-col md:flex-row items-center justify-between gap-4 px-6 py-4">
          <div className="flex-1 flex flex-wrap items-center gap-4">
            <div className="w-full md:w-64">
              <Input
                placeholder="Rechercher un chauffeur..."
                value={search}
                onChange={(e: any) => setSearch(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-2">
              {[
                { value: "tous", label: "Tous" },
                { value: "actif", label: "Actifs" },
                { value: "inactif", label: "Inactifs" },
              ].map((btn) => (
                <button
                  key={btn.value}
                  onClick={() => setFilterStatut(btn.value)}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wide transition-colors flex-shrink-0 ${
                    filterStatut === btn.value
                      ? "bg-fleet-blue text-white"
                      : "bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              {[
                { value: "tous", label: "Tous les rôles" },
                { value: "titulaire", label: "Titulaires" },
                { value: "apprenti", label: "Apprentis" },
                { value: "sans_affectation", label: "Sans affectation" },
              ].map((btn) => (
                <button
                  key={btn.value}
                  onClick={() => setFilterRole(btn.value)}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wide transition-colors flex-shrink-0 ${
                    filterRole === btn.value
                      ? "bg-amber-500 text-white"
                      : "bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>
          {isEditor && (
            <div className="flex items-center gap-2 shrink-0">
              <Button
                onClick={handleOpenApprentiModal}
                variant="secondary"
                className="h-10 px-6 flex items-center gap-2 transition-all font-bold text-xs uppercase tracking-wide rounded-xl"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                </svg>
                Nouvel Apprenti
              </Button>
              <Button onClick={handleOpenAddModal} className="h-10 px-6 flex items-center gap-2 transition-all font-bold text-xs uppercase tracking-wide rounded-xl">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                </svg>
                Nouveau Chauffeur
              </Button>
            </div>
          )}
        </div>

        {loading ? (
          <div className="space-y-4 px-6 py-6">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : (
          <>
            <DataTable
              columns={columns}
              data={paginatedChauffeurs}
            />
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              pageSize={pageSize}
              totalItems={chauffeursAffiches.length}
              onPageChange={setCurrentPage}
              onPageSizeChange={setPageSize}
            />
          </>
        )}
      </TableCard>

      {/* Modal Ajout/Modification */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingChauffeur ? "Modifier le chauffeur" : "Ajouter un chauffeur"}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Prénom"
              placeholder="Ex: Moussa"
              value={prenom}
              onChange={(e) => setPrenom(e.target.value)}
            />
            <Input
              label="Nom *"
              placeholder="Ex: Diallo"
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Téléphone"
              placeholder="Ex: +221 77 123 45 67"
              value={telephone}
              onChange={(e) => setTelephone(e.target.value)}
            />
            <Input
              label="N° Permis de Conduire"
              placeholder="Ex: DK-2026-987"
              value={numeroPermis}
              onChange={(e) => setNumeroPermis(e.target.value.toUpperCase())}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="N° CNIB / Pièce d'identité"
              placeholder="Ex: B15083852"
              value={numeroCnib}
              onChange={(e) => setNumeroCnib(e.target.value.toUpperCase())}
            />
            <Input
              label="Date d'expiration CNIB"
              type="date"
              value={dateExpirationCnib}
              onChange={(e) => setDateExpirationCnib(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Select
              label="Statut actuel *"
              value={statut}
              onChange={(value) => setStatut(value)}
              options={[
                { value: "actif", label: "Actif" },
                { value: "inactif", label: "Inactif" },
              ]}
            />
            <Select
              label="Camion assigné *"
              value={camionId}
              onChange={setCamionId}
              options={getCamionsOptions()}
            />
          </div>
          <div>
            {camionId === "aucun" ? (
              <>
                <label className="block text-[10px] font-black uppercase text-slate-400 ml-1 mb-1.5">
                  Ses apprentis (optionnel, plusieurs possibles)
                </label>
                <p className="text-[10px] text-slate-400 ml-1">
                  Assignez d&apos;abord un camion à ce chauffeur pour pouvoir lui rattacher des apprentis.
                </p>
              </>
            ) : (
              <MultiSelect
                label="Ses apprentis (optionnel, plusieurs possibles)"
                placeholder="Aucun apprenti sélectionné"
                emptyMessage="Aucun apprenti disponible — Chauffeurs → Nouvel Apprenti pour en enregistrer un."
                options={getApprentisDisponibles().map((ap: any) => ({
                  value: String(ap.id),
                  label: `${ap.prenom || ""} ${ap.nom}`.trim(),
                }))}
                selected={apprentiIds.map(String)}
                onChange={(values) => setApprentiIds(values.map((v) => parseInt(v)))}
              />
            )}
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-gray-100">
            <Button type="button" variant="ghost" onClick={() => setIsModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" loading={isSubmitting}>
              {editingChauffeur ? "Sauvegarder" : "Créer le chauffeur"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Nouvel Apprenti — crée le chauffeur, rattaché ou non à un titulaire */}
      <Modal
        isOpen={isApprentiModalOpen}
        onClose={() => setIsApprentiModalOpen(false)}
        title="Enregistrer un nouvel apprenti"
      >
        <form onSubmit={handleSubmitApprenti} className="space-y-4">
          <p className="text-xs text-slate-500 dark:text-slate-400 -mt-1">
            Le rattachement à un titulaire est optionnel : vous pouvez enregistrer l&apos;apprenti
            seul et le rattacher plus tard depuis la fiche du titulaire.
          </p>
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Prénom"
              placeholder="Ex: Moussa"
              value={appPrenom}
              onChange={(e) => setAppPrenom(e.target.value)}
            />
            <Input
              label="Nom *"
              placeholder="Ex: Diallo"
              value={appNom}
              onChange={(e) => setAppNom(e.target.value)}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Téléphone"
              placeholder="Ex: +226 76 24 46 09"
              value={appTelephone}
              onChange={(e) => setAppTelephone(e.target.value)}
            />
            <Input
              label="N° Permis de Conduire"
              placeholder="Optionnel"
              value={appNumeroPermis}
              onChange={(e) => setAppNumeroPermis(e.target.value.toUpperCase())}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="N° CNIB / Pièce d'identité"
              placeholder="Ex: B15083852"
              value={appNumeroCnib}
              onChange={(e) => setAppNumeroCnib(e.target.value.toUpperCase())}
            />
            <Input
              label="Date d'expiration CNIB"
              type="date"
              value={appDateExpirationCnib}
              onChange={(e) => setAppDateExpirationCnib(e.target.value)}
            />
          </div>
          <Select
            label="Titulaire auquel le rattacher (optionnel)"
            value={appTitulaireId}
            onChange={(value) => setAppTitulaireId(value)}
            placeholder="Aucun pour l'instant"
            options={getTitulairesOptions()}
          />

          <div className="flex justify-end gap-3 pt-4 border-t border-gray-100 dark:border-slate-700">
            <Button type="button" variant="ghost" onClick={() => setIsApprentiModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" loading={isSubmittingApprenti}>
              Enregistrer l&apos;apprenti
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        isOpen={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteChauffeur}
        loading={deleteLoading}
        title="Supprimer ce chauffeur ?"
        message="Le chauffeur sera définitivement supprimé. S'il est assigné à un véhicule, l'assignation sera retirée."
        confirmLabel="Supprimer"
      />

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
