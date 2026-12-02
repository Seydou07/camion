"use client";

import { useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import useSWR from "swr";
import { KeyRound, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  ConfirmModal,
  DataTable,
  EmptyState,
  PageHeader,
  Pagination,
  SearchInput,
  SegmentedControl,
  Skeleton,
  TableCard,
  Toolbar,
  usePagination,
  useToast,
} from "@/components/ui";
import type { Column } from "@/components/ui";
import { StatusBadge } from "@/components/common/StatusBadge";
import { useIsAdmin } from "@/hooks/useRole";
import { api } from "@/lib/api-client";
import { fetcher } from "@/lib/fetcher";
import { dateCourte } from "@/lib/format";
import { ROLES, initiales } from "@/lib/labels";
import { PasswordResetModal } from "./PasswordResetModal";
import { UserFormModal } from "./UserFormModal";
import { ROLES_ORDONNES, ROLE_DESCRIPTIONS, type Utilisateur } from "./types";

type FiltreRole = "tous" | "admin" | "gestionnaire" | "utilisateur";

function sansAccents(texte: string): string {
  return texte.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function UsersView() {
  const { data: session, status } = useSession();
  const isAdmin = useIsAdmin();

  if (status === "loading") {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="space-y-6">
        <PageHeader title="Utilisateurs" />
        <Card>
          <EmptyState
            icon={<Lock />}
            title="Accès réservé aux administrateurs"
            description="La gestion des comptes est limitée aux administrateurs. Contactez l'un d'eux pour créer ou modifier un compte."
          />
        </Card>
      </div>
    );
  }

  const monId = session?.user?.id ? Number(session.user.id) : null;
  return <UsersAdmin monId={monId} />;
}

function UsersAdmin({ monId }: { monId: number | null }) {
  const toast = useToast();
  const { data, error, isLoading, mutate } = useSWR<Utilisateur[]>("/api/users", fetcher);
  const utilisateurs = useMemo(() => (Array.isArray(data) ? data : []), [data]);

  const [recherche, setRecherche] = useState("");
  const [filtreRole, setFiltreRole] = useState<FiltreRole>("tous");
  const [formulaire, setFormulaire] = useState<{ utilisateur: Utilisateur | null } | null>(null);
  const [motDePasse, setMotDePasse] = useState<Utilisateur | null>(null);
  const [aSupprimer, setASupprimer] = useState<Utilisateur | null>(null);
  const [suppression, setSuppression] = useState(false);

  const nbAdmins = utilisateurs.filter((u) => u.role === "admin").length;
  const estDernierAdmin = (u: Utilisateur) => u.role === "admin" && nbAdmins <= 1;

  const compteParRole = useMemo(() => {
    const compte: Record<string, number> = {};
    for (const u of utilisateurs) compte[u.role] = (compte[u.role] ?? 0) + 1;
    return compte;
  }, [utilisateurs]);

  const lignes = useMemo(() => {
    const q = sansAccents(recherche.trim());
    return utilisateurs
      .filter((u) => filtreRole === "tous" || u.role === filtreRole)
      .filter((u) => !q || sansAccents(`${u.name} ${u.email}`).includes(q));
  }, [utilisateurs, filtreRole, recherche]);

  const { pageItems, paginationProps } = usePagination(lignes, 20, [filtreRole, recherche]);

  async function confirmerSuppression() {
    if (!aSupprimer) return;
    setSuppression(true);
    try {
      await api.delete(`/api/users/${aSupprimer.id}`);
      toast.success("Compte supprimé", aSupprimer.name);
      setASupprimer(null);
      void mutate();
    } catch (err) {
      toast.error("Suppression impossible", err instanceof Error ? err.message : undefined);
    } finally {
      setSuppression(false);
    }
  }

  const colonnes: Column<Utilisateur>[] = [
    {
      key: "name",
      header: "Nom",
      render: (u) => (
        <div className="flex items-center gap-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {initiales({ name: u.name })}
          </span>
          <div className="min-w-0">
            <p className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
              <span className="truncate">{u.name}</span>
              {u.id === monId && <Badge tone="neutral">Vous</Badge>}
            </p>
            <p className="truncate text-xs text-slate-500 sm:hidden">{u.email}</p>
          </div>
        </div>
      ),
    },
    { key: "email", header: "E-mail", hideBelow: "sm", render: (u) => <span className="break-all">{u.email}</span> },
    { key: "role", header: "Rôle", render: (u) => <StatusBadge map={ROLES} value={u.role} /> },
    {
      key: "connexion",
      header: "Connexion",
      hideBelow: "md",
      render: (u) =>
        u.doitChangerMotDePasse ? (
          <Badge tone="warning">Mot de passe provisoire</Badge>
        ) : (
          <span className="tabular whitespace-nowrap text-slate-500">
            {u.derniereConnexion ? `Vu le ${dateCourte(u.derniereConnexion)}` : "Jamais connecté"}
          </span>
        ),
    },
    { key: "createdAt", header: "Créé le", hideBelow: "lg", render: (u) => <span className="tabular whitespace-nowrap">{dateCourte(u.createdAt)}</span> },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      align: "right",
      render: (u) => {
        const moi = u.id === monId;
        const dernier = estDernierAdmin(u);
        const raisonSuppression = moi
          ? "Vous ne pouvez pas supprimer votre propre compte"
          : dernier
            ? "Impossible de supprimer le dernier administrateur"
            : "Supprimer";
        return (
          <div className="flex justify-end gap-1">
            <Button type="button" variant="ghost" size="icon" title="Modifier" aria-label={`Modifier ${u.name}`} onClick={() => setFormulaire({ utilisateur: u })}>
              <Pencil />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              title={moi ? "Changer mon mot de passe" : "Réinitialiser le mot de passe"}
              aria-label={`Réinitialiser le mot de passe de ${u.name}`}
              onClick={() => setMotDePasse(u)}
            >
              <KeyRound />
            </Button>
            {/* Le bouton désactivé est enveloppé pour que l'infobulle reste visible. */}
            <span title={raisonSuppression}>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={raisonSuppression}
                disabled={moi || dernier}
                onClick={() => setASupprimer(u)}
              >
                <Trash2 />
              </Button>
            </span>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Utilisateurs"
        description="Comptes ayant accès à l'application et leurs droits."
        actions={
          <Button type="button" icon={<Plus />} onClick={() => setFormulaire({ utilisateur: null })}>
            Nouveau compte
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {ROLES_ORDONNES.map((r) => (
          <Card key={r} className="p-4">
            <div className="flex items-center justify-between gap-2">
              <StatusBadge map={ROLES} value={r} />
              <span className="tabular text-lg font-semibold text-slate-900 dark:text-white">
                {isLoading ? "—" : (compteParRole[r] ?? 0)}
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{ROLE_DESCRIPTIONS[r]}</p>
          </Card>
        ))}
      </div>

      <TableCard>
        <Toolbar>
          <SearchInput value={recherche} onChange={setRecherche} placeholder="Nom ou e-mail" />
          <SegmentedControl<FiltreRole>
            options={[
              { value: "tous", label: "Tous", count: utilisateurs.length },
              { value: "admin", label: "Administrateurs" },
              { value: "gestionnaire", label: "Gestionnaires" },
              { value: "utilisateur", label: "Lecture seule" },
            ]}
            value={filtreRole}
            onChange={setFiltreRole}
          />
        </Toolbar>
        <DataTable<Utilisateur>
          columns={colonnes}
          data={pageItems}
          loading={isLoading}
          emptyMessage={error ? "Impossible de charger les comptes" : recherche || filtreRole !== "tous" ? "Aucun compte ne correspond" : "Aucun compte"}
          emptyDescription={error instanceof Error ? error.message : undefined}
          emptyAction={
            error ? (
              <Button type="button" variant="secondary" onClick={() => void mutate()}>
                Réessayer
              </Button>
            ) : undefined
          }
        />
        <Pagination {...paginationProps} />
      </TableCard>

      {formulaire && (
        <UserFormModal
          key={formulaire.utilisateur?.id ?? "nouveau"}
          utilisateur={formulaire.utilisateur}
          estMoi={formulaire.utilisateur?.id === monId}
          dernierAdmin={formulaire.utilisateur ? estDernierAdmin(formulaire.utilisateur) : false}
          onClose={() => setFormulaire(null)}
          onSaved={() => void mutate()}
        />
      )}

      {motDePasse && (
        <PasswordResetModal key={motDePasse.id} utilisateur={motDePasse} estMoi={motDePasse.id === monId} onClose={() => setMotDePasse(null)} />
      )}

      <ConfirmModal
        isOpen={aSupprimer !== null}
        onClose={() => !suppression && setASupprimer(null)}
        onConfirm={confirmerSuppression}
        loading={suppression}
        title="Supprimer ce compte ?"
        confirmLabel="Supprimer le compte"
        message={
          aSupprimer && (
            <p>
              <span className="font-medium text-slate-900 dark:text-slate-100">{aSupprimer.name}</span> ({aSupprimer.email}) ne pourra plus se
              connecter. Les actions qu&apos;il a enregistrées restent dans le journal d&apos;activité, sans nom d&apos;auteur.
            </p>
          )
        }
      />
    </div>
  );
}
