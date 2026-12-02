"use client";

import { Archive, ArchiveRestore, Download, Eye, Pencil, Plus, Trash2 } from "lucide-react";
import {
  Button,
  DataTable,
  NativeSelect,
  Pagination,
  SearchInput,
  SegmentedControl,
  Select,
  TableCard,
  Toolbar,
  usePagination,
  type Column,
  type SelectOption,
} from "@/components/ui";
import { ETATS_ECHEANCE, libelleType, lienTelechargement, SUPPRESSION_DISPONIBLE, tailleFichier } from "./config";
import { DocIcon, Echeance, RattachementLabel } from "./parts";
import type { DocumentItem, EtatEcheance, ResolveRattachement } from "./types";

export type VueStatut = "actif" | "archive";

export type FiltreEcheance = EtatEcheance | "a_renouveler" | "tous";

export interface DocumentsFiltres {
  search: string;
  type: string;
  entite: string;
  echeance: FiltreEcheance;
  vue: VueStatut;
}

interface DocumentsTableProps {
  documents: DocumentItem[];
  totalCategorie: number;
  loading: boolean;
  filtres: DocumentsFiltres;
  onFiltres: (patch: Partial<DocumentsFiltres>) => void;
  compteursVue: Record<VueStatut, number>;
  typeOptions: SelectOption[];
  /** Options du filtre d'entité ; null quand la catégorie n'en a pas (entreprise). */
  entiteOptions: SelectOption[] | null;
  resolve: ResolveRattachement;
  canEdit: boolean;
  onPreview: (doc: DocumentItem) => void;
  onEdit: (doc: DocumentItem) => void;
  onArchive: (doc: DocumentItem) => void;
  onRestore: (doc: DocumentItem) => void;
  onDelete: (doc: DocumentItem) => void;
  onAdd: () => void;
  busyId: number | null;
}

export function DocumentsTable({
  documents,
  totalCategorie,
  loading,
  filtres,
  onFiltres,
  compteursVue,
  typeOptions,
  entiteOptions,
  resolve,
  canEdit,
  onPreview,
  onEdit,
  onArchive,
  onRestore,
  onDelete,
  onAdd,
  busyId,
}: DocumentsTableProps) {
  const { pageItems, paginationProps } = usePagination(documents, 20, [
    filtres.search,
    filtres.type,
    filtres.entite,
    filtres.echeance,
    filtres.vue,
    totalCategorie,
  ]);

  const archived = filtres.vue === "archive";
  const filtresActifs =
    filtres.search !== "" || filtres.type !== "tous" || filtres.entite !== "tous" || filtres.echeance !== "tous";

  const columns: Column<DocumentItem>[] = [
    {
      key: "nom",
      header: "Document",
      render: (doc) => (
        <div className="flex min-w-[12rem] items-center gap-3">
          <DocIcon doc={doc} className="hidden sm:flex" />
          <div className="min-w-0">
            <p className="truncate font-medium text-slate-900 dark:text-slate-100">{doc.nom}</p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              {libelleType(doc.categorie, doc.type)}
              <span className="md:hidden">
                {" · "}
                {resolve(doc)?.label ?? "Non rattaché"}
              </span>
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "rattachement",
      header: "Rattachement",
      hideBelow: "md",
      render: (doc) => <RattachementLabel value={resolve(doc)} />,
    },
    {
      key: "reference",
      header: "Référence",
      hideBelow: "lg",
      render: (doc) =>
        doc.reference ? (
          <span className="tabular">{doc.reference}</span>
        ) : (
          <span className="text-slate-400 dark:text-slate-500">—</span>
        ),
    },
    {
      key: "echeance",
      header: "Échéance",
      render: (doc) => <Echeance value={doc.dateExpiration} archived={archived} />,
    },
    {
      key: "taille",
      header: "Taille",
      align: "right",
      hideBelow: "xl",
      render: (doc) => <span className="tabular text-slate-500 dark:text-slate-400">{tailleFichier(doc.tailleOctets)}</span>,
    },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      align: "right",
      render: (doc) => (
        <div className="flex items-center justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
          <Button type="button" variant="ghost" size="icon" icon={<Eye />} aria-label="Aperçu" title="Aperçu" onClick={() => onPreview(doc)} />
          <a
            href={lienTelechargement(doc)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Télécharger"
            title="Télécharger"
            className="inline-flex size-9 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <Download className="size-4" />
          </a>
          {canEdit && (
            <span className="hidden items-center gap-0.5 sm:inline-flex">
              {!archived && (
                <Button type="button" variant="ghost" size="icon" icon={<Pencil />} aria-label="Modifier" title="Modifier" onClick={() => onEdit(doc)} />
              )}
              {archived ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  icon={<ArchiveRestore />}
                  aria-label="Restaurer"
                  title="Restaurer"
                  loading={busyId === doc.id}
                  onClick={() => onRestore(doc)}
                />
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  icon={<Archive />}
                  aria-label="Archiver"
                  title="Archiver"
                  loading={busyId === doc.id}
                  onClick={() => onArchive(doc)}
                />
              )}
              {SUPPRESSION_DISPONIBLE && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  icon={<Trash2 />}
                  aria-label="Supprimer"
                  title="Supprimer"
                  className="hover:text-red-700 dark:hover:text-red-400"
                  onClick={() => onDelete(doc)}
                />
              )}
            </span>
          )}
        </div>
      ),
    },
  ];

  const emptyMessage = loading
    ? ""
    : filtresActifs
      ? "Aucun document ne correspond aux filtres"
      : archived
        ? "Aucun document archivé"
        : "Aucun document dans cette catégorie";

  return (
    <TableCard>
      <Toolbar>
        <SearchInput
          value={filtres.search}
          onChange={(search) => onFiltres({ search })}
          placeholder="Nom, référence, fichier"
          aria-label="Rechercher un document"
        />
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <NativeSelect
            aria-label="Type de document"
            value={filtres.type}
            onChange={(type) => onFiltres({ type })}
            options={[{ value: "tous", label: "Tous les types" }, ...typeOptions]}
            className="sm:w-48"
          />
          {!archived && (
            <NativeSelect
              aria-label="Échéance"
              value={filtres.echeance}
              onChange={(value) => onFiltres({ echeance: value as FiltreEcheance })}
              options={[
                { value: "tous", label: "Toutes échéances" },
                { value: "a_renouveler", label: "À renouveler" },
                ...ETATS_ECHEANCE,
              ]}
              className="sm:w-48"
            />
          )}
          {entiteOptions && (
            <Select
              value={filtres.entite}
              onChange={(entite) => onFiltres({ entite })}
              options={entiteOptions}
              className="col-span-2 sm:w-56"
            />
          )}
        </div>
        <SegmentedControl<VueStatut>
          className="sm:ml-auto"
          value={filtres.vue}
          onChange={(vue) => onFiltres({ vue })}
          options={[
            { value: "actif", label: "Actifs", count: compteursVue.actif },
            { value: "archive", label: "Archivés", count: compteursVue.archive },
          ]}
        />
      </Toolbar>
      <DataTable
        columns={columns}
        data={pageItems}
        loading={loading}
        rowKey={(doc) => doc.id}
        onRowClick={onPreview}
        emptyMessage={emptyMessage}
        emptyDescription={
          filtresActifs
            ? "Modifiez la recherche ou réinitialisez les filtres."
            : archived
              ? "Les documents remplacés ou archivés apparaîtront ici."
              : "Ajoutez une carte grise, une assurance, un permis : photo prise au téléphone ou fichier PDF."
        }
        emptyAction={
          filtresActifs ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => onFiltres({ search: "", type: "tous", entite: "tous", echeance: "tous" })}
            >
              Réinitialiser les filtres
            </Button>
          ) : canEdit && !archived ? (
            <Button type="button" size="sm" icon={<Plus />} onClick={onAdd}>
              Ajouter un document
            </Button>
          ) : undefined
        }
      />
      <Pagination {...paginationProps} />
    </TableCard>
  );
}
