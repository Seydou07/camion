"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import useSWR, { useSWRConfig } from "swr";
import { ArrowDownToLine, Boxes, Download, Plus, ShoppingCart } from "lucide-react";
import {
  Badge,
  Button,
  ConfirmModal,
  DataTable,
  NativeSelect,
  PageHeader,
  Pagination,
  SearchInput,
  SegmentedControl,
  StatCard,
  TableCard,
  Tabs,
  Toolbar,
  usePagination,
  useToast,
  type Column,
} from "@/components/ui";
import { useCanEdit } from "@/hooks/useRole";
import { api } from "@/lib/api-client";
import { fetcher } from "@/lib/fetcher";
import { dateCourte, dateHeure, fcfa, fcfaCompact, nombre } from "@/lib/format";
import { ArticleDrawer } from "./ArticleDrawer";
import { ArticleFormModal } from "./ArticleFormModal";
import { telechargerCsv } from "./csv";
import { CATEGORIES, ETATS, TYPES_MOUVEMENT, categorieLabel, qte, quantiteSuggeree, uniteCourte } from "./labels";
import { MouvementModal } from "./MouvementModal";
import type { Article, CamionOption, EtatStock, Mouvement, TypeMouvement } from "./types";

type Onglet = "articles" | "commander" | "mouvements";

function normaliser(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function StockView() {
  const toast = useToast();
  const canEdit = useCanEdit();
  const [onglet, setOnglet] = useState<Onglet>("articles");
  const [recherche, setRecherche] = useState("");
  const [categorie, setCategorie] = useState("tous");
  const [etat, setEtat] = useState<"tous" | EtatStock>("tous");
  const [typeMvt, setTypeMvt] = useState<"tous" | TypeMouvement>("tous");

  const [drawerId, setDrawerId] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [edition, setEdition] = useState<Article | null>(null);
  const [mvtOpen, setMvtOpen] = useState(false);
  const [mvtInitial, setMvtInitial] = useState<{ articleId?: number; type?: TypeMouvement; quantite?: number } | null>(null);
  const [aSupprimer, setASupprimer] = useState<Article | null>(null);
  const [suppression, setSuppression] = useState(false);

  const { data: articlesData, isLoading, mutate: mutateArticles } = useSWR<Article[]>("/api/stock/articles?actif=true", fetcher);
  const { data: mouvementsData, isLoading: loadingMvts, mutate: mutateMvts } = useSWR<Mouvement[]>(
    onglet === "mouvements" ? "/api/stock/mouvements?limit=500" : null,
    fetcher
  );
  const { data: camionsData } = useSWR<CamionOption[]>(canEdit ? "/api/camions" : null, fetcher);

  const articles = useMemo(() => articlesData ?? [], [articlesData]);
  const mouvements = useMemo(() => mouvementsData ?? [], [mouvementsData]);
  const camions = useMemo(() => camionsData ?? [], [camionsData]);

  const { mutate: mutateGlobal } = useSWRConfig();
  // Revalide la liste, le journal et la fiche article ouverte.
  const rafraichir = () => {
    mutateArticles();
    mutateMvts();
    mutateGlobal((key) => typeof key === "string" && key.startsWith("/api/stock/articles/"));
  };

  /* ------------------------------ Indicateurs ------------------------------ */
  const stats = useMemo(() => {
    const valeur = articles.reduce((s, a) => s + a.valeur, 0);
    const ruptures = articles.filter((a) => a.etat === "rupture").length;
    const bas = articles.filter((a) => a.etat === "bas").length;
    const aCommander = articles.filter((a) => a.etat !== "ok" && quantiteSuggeree(a) > 0);
    const montantCommande = aCommander.reduce((s, a) => s + quantiteSuggeree(a) * a.coutMoyen, 0);
    return { valeur, ruptures, bas, aCommander: aCommander.length, montantCommande };
  }, [articles]);

  /* -------------------------------- Filtres -------------------------------- */
  const articlesFiltres = useMemo(() => {
    const q = normaliser(recherche.trim());
    return articles.filter(
      (a) =>
        (categorie === "tous" || a.categorie === categorie) &&
        (etat === "tous" || a.etat === etat) &&
        (!q || normaliser(`${a.reference} ${a.designation} ${a.fournisseur ?? ""} ${a.emplacement ?? ""}`).includes(q))
    );
  }, [articles, recherche, categorie, etat]);

  const aCommander = useMemo(
    () =>
      articles
        .filter((a) => a.etat !== "ok")
        .map((a) => ({ ...a, suggestion: quantiteSuggeree(a) }))
        .sort((a, b) => (a.etat === b.etat ? a.designation.localeCompare(b.designation) : a.etat === "rupture" ? -1 : 1)),
    [articles]
  );

  const mouvementsFiltres = useMemo(() => {
    const q = normaliser(recherche.trim());
    return mouvements.filter(
      (m) =>
        (typeMvt === "tous" || m.type === typeMvt) &&
        (!q ||
          normaliser(
            `${m.article?.reference ?? ""} ${m.article?.designation ?? ""} ${m.camion?.immatriculation ?? ""} ${m.fournisseur ?? ""} ${m.pieceJustificative ?? ""}`
          ).includes(q))
    );
  }, [mouvements, typeMvt, recherche]);

  const pagArticles = usePagination(articlesFiltres, 20, [recherche, categorie, etat]);
  const pagMvts = usePagination(mouvementsFiltres, 20, [recherche, typeMvt]);

  /* -------------------------------- Actions -------------------------------- */
  const ouvrirMouvement = (articleId?: number, type: TypeMouvement = "ENTREE", quantite?: number) => {
    setMvtInitial({ articleId, type, quantite });
    setMvtOpen(true);
  };

  const supprimer = async () => {
    if (!aSupprimer) return;
    setSuppression(true);
    try {
      const res = await api.delete<{ desactive: boolean }>(`/api/stock/articles/${aSupprimer.id}`);
      toast.success(res.desactive ? "Article désactivé" : "Article supprimé", res.desactive ? "Son historique de mouvements est conservé." : undefined);
      setASupprimer(null);
      setDrawerId(null);
      rafraichir();
    } catch (error) {
      toast.error("Suppression impossible", (error as Error).message);
    } finally {
      setSuppression(false);
    }
  };

  const exporterArticles = () => {
    telechargerCsv(
      `stock-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Référence", "Désignation", "Catégorie", "Unité", "Quantité", "Seuil", "Coût moyen (F)", "Valeur (F)", "État", "Fournisseur", "Emplacement"],
      articlesFiltres.map((a) => [
        a.reference,
        a.designation,
        categorieLabel(a.categorie),
        uniteCourte(a.unite),
        a.quantite,
        a.seuilAlerte,
        Math.round(a.coutMoyen),
        a.valeur,
        ETATS[a.etat].label,
        a.fournisseur,
        a.emplacement,
      ])
    );
  };

  const exporterCommande = () => {
    const lignes = aCommander.filter((a) => a.suggestion > 0);
    if (lignes.length === 0) {
      toast.info("Aucun article à commander", "Définissez des seuils d'alerte pour obtenir des suggestions.");
      return;
    }
    telechargerCsv(
      `bon-de-commande-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Fournisseur", "Référence", "Désignation", "Quantité à commander", "Unité", "Prix unitaire estimé (F)", "Montant estimé (F)"],
      [...lignes]
        .sort((a, b) => (a.fournisseur ?? "").localeCompare(b.fournisseur ?? ""))
        .map((a) => [
          a.fournisseur ?? "À définir",
          a.reference,
          a.designation,
          a.suggestion,
          uniteCourte(a.unite),
          Math.round(a.coutMoyen),
          Math.round(a.suggestion * a.coutMoyen),
        ])
    );
  };

  const exporterMouvements = () => {
    telechargerCsv(
      `mouvements-stock-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Date", "Type", "Référence", "Désignation", "Quantité", "Unité", "Prix unitaire (F)", "Stock après", "Camion", "Fournisseur", "Pièce justificative", "Commentaire", "Saisi par"],
      mouvementsFiltres.map((m) => [
        dateHeure(m.date),
        TYPES_MOUVEMENT[m.type].label,
        m.article?.reference,
        m.article?.designation,
        m.quantite,
        m.article ? uniteCourte(m.article.unite) : "",
        Math.round(m.prixUnitaire),
        m.stockApres,
        m.camion?.immatriculation,
        m.fournisseur,
        m.pieceJustificative,
        m.commentaire,
        m.utilisateur?.name,
      ])
    );
  };

  /* -------------------------------- Colonnes ------------------------------- */
  const colonnesArticles: Column<Article>[] = [
    {
      key: "article",
      header: "Article",
      render: (a) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-slate-900 dark:text-slate-100">{a.designation}</p>
          <p className="text-xs text-slate-500">{a.reference}</p>
        </div>
      ),
    },
    { key: "categorie", header: "Catégorie", hideBelow: "md", render: (a) => categorieLabel(a.categorie) },
    {
      key: "quantite",
      header: "En stock",
      align: "right",
      render: (a) => <span className="tabular whitespace-nowrap font-medium text-slate-900 dark:text-slate-100">{qte(a.quantite, a.unite)}</span>,
    },
    {
      key: "seuil",
      header: "Seuil",
      align: "right",
      hideBelow: "sm",
      render: (a) => <span className="tabular whitespace-nowrap text-slate-500">{a.seuilAlerte > 0 ? qte(a.seuilAlerte, a.unite) : "—"}</span>,
    },
    { key: "cout", header: "Coût moyen", align: "right", hideBelow: "lg", render: (a) => <span className="tabular whitespace-nowrap">{fcfa(a.coutMoyen)}</span> },
    { key: "valeur", header: "Valeur", align: "right", hideBelow: "md", render: (a) => <span className="tabular whitespace-nowrap">{fcfa(a.valeur)}</span> },
    {
      key: "sorties",
      header: "Sorties du mois",
      align: "right",
      hideBelow: "xl",
      render: (a) => <span className="tabular text-slate-500">{a.sortiesMois ? qte(a.sortiesMois, a.unite) : "—"}</span>,
    },
    { key: "emplacement", header: "Emplacement", hideBelow: "xl", render: (a) => <span className="text-slate-500">{a.emplacement ?? "—"}</span> },
    {
      key: "etat",
      header: "État",
      render: (a) => (
        <Badge tone={ETATS[a.etat].tone} dot>
          {ETATS[a.etat].label}
        </Badge>
      ),
    },
  ];

  const colonnesCommande: Column<(typeof aCommander)[number]>[] = [
    {
      key: "article",
      header: "Article",
      render: (a) => (
        <div>
          <p className="font-medium text-slate-900 dark:text-slate-100">{a.designation}</p>
          <p className="text-xs text-slate-500">{a.reference}</p>
        </div>
      ),
    },
    { key: "fournisseur", header: "Fournisseur", hideBelow: "sm", render: (a) => a.fournisseur ?? <span className="text-slate-400">À définir</span> },
    { key: "stock", header: "Stock / seuil", align: "right", render: (a) => <span className="tabular whitespace-nowrap">{nombre(a.quantite, 2)} / {qte(a.seuilAlerte, a.unite)}</span> },
    {
      key: "suggestion",
      header: "À commander",
      align: "right",
      render: (a) => <span className="tabular whitespace-nowrap font-medium text-slate-900 dark:text-slate-100">{a.suggestion > 0 ? qte(a.suggestion, a.unite) : "—"}</span>,
    },
    { key: "montant", header: "Montant estimé", align: "right", hideBelow: "md", render: (a) => <span className="tabular">{fcfa(a.suggestion * a.coutMoyen)}</span> },
    { key: "etat", header: "État", render: (a) => <Badge tone={ETATS[a.etat].tone} dot>{ETATS[a.etat].label}</Badge> },
    ...(canEdit
      ? [
          {
            key: "action",
            header: "",
            align: "right" as const,
            render: (a: (typeof aCommander)[number]) => (
              <Button
                size="sm"
                variant="secondary"
                onClick={(e) => {
                  e.stopPropagation();
                  ouvrirMouvement(a.id, "ENTREE", a.suggestion || undefined);
                }}
              >
                Réceptionner
              </Button>
            ),
          },
        ]
      : []),
  ];

  const colonnesMvts: Column<Mouvement>[] = [
    { key: "date", header: "Date", render: (m) => <span className="whitespace-nowrap">{dateHeure(m.date)}</span> },
    { key: "type", header: "Type", render: (m) => <Badge tone={TYPES_MOUVEMENT[m.type].tone}>{TYPES_MOUVEMENT[m.type].label}</Badge> },
    {
      key: "article",
      header: "Article",
      render: (m) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-slate-900 dark:text-slate-100">{m.article?.designation}</p>
          <p className="text-xs text-slate-500">{m.article?.reference}</p>
        </div>
      ),
    },
    {
      key: "quantite",
      header: "Quantité",
      align: "right",
      render: (m) => (
        <span className={`tabular whitespace-nowrap font-medium ${m.quantite > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-slate-900 dark:text-slate-100"}`}>
          {m.quantite > 0 ? "+" : ""}
          {m.article ? qte(m.quantite, m.article.unite) : nombre(m.quantite, 2)}
        </span>
      ),
    },
    { key: "valeur", header: "Valeur", align: "right", hideBelow: "md", render: (m) => <span className="tabular">{fcfa(Math.abs(m.quantite) * m.prixUnitaire)}</span> },
    {
      key: "destination",
      header: "Camion / fournisseur",
      hideBelow: "sm",
      render: (m) =>
        m.camion ? (
          <Link href={`/camions/${m.camion.id}`} onClick={(e) => e.stopPropagation()} className="font-medium text-slate-800 hover:underline dark:text-slate-200">
            {m.camion.immatriculation}
          </Link>
        ) : (
          <span className="text-slate-500">{m.fournisseur ?? (m.type === "SORTIE" ? "Atelier" : "—")}</span>
        ),
    },
    { key: "piece", header: "Justificatif", hideBelow: "lg", render: (m) => <span className="text-slate-500">{m.pieceJustificative ?? "—"}</span> },
    { key: "user", header: "Saisi par", hideBelow: "xl", render: (m) => <span className="text-slate-500">{m.utilisateur?.name ?? "—"}</span> },
  ];

  /* --------------------------------- Rendu --------------------------------- */
  return (
    <div className="space-y-6">
      <PageHeader
        title="Stock de pièces"
        description="Pièces détachées, consommables et lubrifiants du magasin."
        actions={
          canEdit && (
            <>
              <Button variant="secondary" icon={<ArrowDownToLine />} onClick={() => ouvrirMouvement()} disabled={articles.length === 0}>
                Mouvement
              </Button>
              <Button
                icon={<Plus />}
                onClick={() => {
                  setEdition(null);
                  setFormOpen(true);
                }}
              >
                Nouvel article
              </Button>
            </>
          )
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard title="Articles suivis" value={nombre(articles.length)} icon={<Boxes />} loading={isLoading} />
        <StatCard title="Valeur du stock" value={fcfaCompact(stats.valeur)} fullValue={fcfa(stats.valeur)} subtitle="au coût moyen pondéré" loading={isLoading} />
        <StatCard
          title="Ruptures"
          value={nombre(stats.ruptures)}
          tone={stats.ruptures > 0 ? "danger" : "neutral"}
          subtitle={`${stats.bas} sous le seuil`}
          onClick={() => {
            setOnglet("articles");
            setEtat(stats.ruptures > 0 ? "rupture" : "bas");
          }}
          loading={isLoading}
        />
        <StatCard
          title="À commander"
          value={nombre(stats.aCommander)}
          tone={stats.aCommander > 0 ? "warning" : "neutral"}
          subtitle={stats.montantCommande > 0 ? `≈ ${fcfaCompact(stats.montantCommande)}` : "Rien à commander"}
          onClick={() => setOnglet("commander")}
          loading={isLoading}
        />
      </div>

      <Tabs<Onglet>
        value={onglet}
        onChange={(v) => {
          setOnglet(v);
          setRecherche("");
        }}
        tabs={[
          { value: "articles", label: "Articles", count: articles.length },
          { value: "commander", label: "À commander", count: aCommander.length },
          { value: "mouvements", label: "Mouvements" },
        ]}
      />

      {onglet === "articles" && (
        <TableCard>
          <Toolbar>
            <SearchInput value={recherche} onChange={setRecherche} placeholder="Référence, désignation, fournisseur" />
            <NativeSelect
              aria-label="Catégorie"
              value={categorie}
              onChange={setCategorie}
              options={[{ value: "tous", label: "Toutes les catégories" }, ...CATEGORIES]}
            />
            <SegmentedControl
              value={etat}
              onChange={setEtat}
              options={[
                { value: "tous", label: "Tous" },
                { value: "rupture", label: "Rupture", count: stats.ruptures },
                { value: "bas", label: "Sous le seuil", count: stats.bas },
              ]}
            />
            <Button variant="ghost" size="sm" icon={<Download />} onClick={exporterArticles} className="sm:ml-auto" disabled={articlesFiltres.length === 0}>
              Exporter
            </Button>
          </Toolbar>
          <DataTable
            columns={colonnesArticles}
            data={pagArticles.pageItems}
            loading={isLoading}
            onRowClick={(a) => setDrawerId(a.id)}
            emptyMessage={articles.length === 0 ? "Aucun article en stock" : "Aucun article ne correspond aux filtres"}
            emptyDescription={articles.length === 0 ? "Créez vos premiers articles : filtres, huiles, pneus, plaquettes…" : undefined}
            emptyAction={
              articles.length === 0 && canEdit ? (
                <Button icon={<Plus />} onClick={() => setFormOpen(true)}>
                  Nouvel article
                </Button>
              ) : undefined
            }
          />
          <Pagination {...pagArticles.paginationProps} />
        </TableCard>
      )}

      {onglet === "commander" && (
        <TableCard>
          <Toolbar>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Quantité conseillée pour remonter au double du seuil d&apos;alerte.
              {stats.montantCommande > 0 && <> Montant estimé : <span className="tabular font-medium text-slate-900 dark:text-slate-100">{fcfa(stats.montantCommande)}</span>.</>}
            </p>
            <Button variant="secondary" size="sm" icon={<ShoppingCart />} onClick={exporterCommande} className="sm:ml-auto" disabled={aCommander.length === 0}>
              Bon de commande (CSV)
            </Button>
          </Toolbar>
          <DataTable
            columns={colonnesCommande}
            data={aCommander}
            loading={isLoading}
            onRowClick={(a) => setDrawerId(a.id)}
            emptyMessage="Aucun article sous le seuil"
            emptyDescription="Le stock couvre les besoins définis par les seuils d'alerte."
          />
        </TableCard>
      )}

      {onglet === "mouvements" && (
        <TableCard>
          <Toolbar>
            <SearchInput value={recherche} onChange={setRecherche} placeholder="Article, camion, fournisseur, n° de pièce" />
            <SegmentedControl
              value={typeMvt}
              onChange={setTypeMvt}
              options={[
                { value: "tous", label: "Tous" },
                { value: "ENTREE", label: "Entrées" },
                { value: "SORTIE", label: "Sorties" },
                { value: "INVENTAIRE", label: "Inventaires" },
              ]}
            />
            <Button variant="ghost" size="sm" icon={<Download />} onClick={exporterMouvements} className="sm:ml-auto" disabled={mouvementsFiltres.length === 0}>
              Exporter
            </Button>
          </Toolbar>
          <DataTable
            columns={colonnesMvts}
            data={pagMvts.pageItems}
            loading={loadingMvts}
            onRowClick={(m) => setDrawerId(m.articleId)}
            emptyMessage="Aucun mouvement"
            emptyDescription="Les entrées, sorties et inventaires apparaîtront ici."
          />
          <Pagination {...pagMvts.paginationProps} />
          {mouvements.length >= 500 && (
            <p className="border-t border-slate-200 px-4 py-2 text-xs text-slate-500 dark:border-slate-800">
              Affichage limité aux 500 derniers mouvements. Le détail complet d&apos;un article est disponible dans sa fiche.
            </p>
          )}
        </TableCard>
      )}

      <p className="text-xs text-slate-500">
        Valorisation au coût moyen pondéré, recalculé à chaque entrée. Dernière mise à jour : {dateCourte(new Date())}.
      </p>

      <ArticleDrawer
        articleId={drawerId}
        onClose={() => setDrawerId(null)}
        canEdit={canEdit}
        onMouvement={(id, type, quantite) => ouvrirMouvement(id, type, quantite)}
        onEdit={(a) => {
          setEdition(a);
          setFormOpen(true);
        }}
        onDelete={setASupprimer}
      />

      <ArticleFormModal
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        article={edition}
        onSaved={rafraichir}
      />

      <MouvementModal
        isOpen={mvtOpen}
        onClose={() => setMvtOpen(false)}
        articles={articles}
        camions={camions}
        initial={mvtInitial}
        onSaved={rafraichir}
      />

      <ConfirmModal
        isOpen={!!aSupprimer}
        onClose={() => setASupprimer(null)}
        onConfirm={supprimer}
        loading={suppression}
        title={`Supprimer ${aSupprimer?.reference ?? ""} ?`}
        message="Si l'article a déjà des mouvements, il sera désactivé et son historique conservé. Sinon, il sera supprimé définitivement."
        confirmLabel="Supprimer"
      />
    </div>
  );
}
