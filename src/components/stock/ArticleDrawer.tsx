"use client";

import Link from "next/link";
import useSWR from "swr";
import { ArrowDownToLine, ArrowUpFromLine, ClipboardCheck, Pencil, Trash2 } from "lucide-react";
import { Badge, Button, DetailList, Drawer, Section, Skeleton, StatCard } from "@/components/ui";
import { fetcher } from "@/lib/fetcher";
import { dateCourte, dateHeure, fcfa } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ETATS, TYPES_MOUVEMENT, categorieLabel, qte, quantiteSuggeree, uniteCourte } from "./labels";
import type { Article, ArticleDetail, TypeMouvement } from "./types";

interface Props {
  articleId: number | null;
  onClose: () => void;
  canEdit: boolean;
  onMouvement: (articleId: number, type: TypeMouvement, quantite?: number) => void;
  onEdit: (article: Article) => void;
  onDelete: (article: Article) => void;
}

export function ArticleDrawer({ articleId, onClose, canEdit, onMouvement, onEdit, onDelete }: Props) {
  const { data: article, isLoading } = useSWR<ArticleDetail>(articleId ? `/api/stock/articles/${articleId}` : null, fetcher);
  const etat = article ? ETATS[article.etat] : null;
  const suggestion = article ? quantiteSuggeree(article) : 0;

  return (
    <Drawer
      isOpen={articleId !== null}
      onClose={onClose}
      size="lg"
      title={article ? article.designation : "Article"}
      description={article ? `${article.reference} · ${categorieLabel(article.categorie)}` : undefined}
      headerAction={etat ? <Badge tone={etat.tone} dot>{etat.label}</Badge> : undefined}
      footer={
        article && canEdit ? (
          <>
            <Button variant="ghost" icon={<Trash2 />} onClick={() => onDelete(article)} className="mr-auto text-red-600 hover:text-red-700">
              Supprimer
            </Button>
            <Button variant="secondary" icon={<Pencil />} onClick={() => onEdit(article)}>
              Modifier
            </Button>
            <Button variant="secondary" icon={<ClipboardCheck />} onClick={() => onMouvement(article.id, "INVENTAIRE")}>
              Inventaire
            </Button>
            <Button variant="secondary" icon={<ArrowUpFromLine />} onClick={() => onMouvement(article.id, "SORTIE")} disabled={article.quantite <= 0}>
              Sortie
            </Button>
            <Button icon={<ArrowDownToLine />} onClick={() => onMouvement(article.id, "ENTREE", suggestion || undefined)}>
              Entrée
            </Button>
          </>
        ) : undefined
      }
    >
      {isLoading || !article ? (
        <div className="space-y-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <StatCard
              title="En stock"
              value={qte(article.quantite, article.unite)}
              tone={article.etat === "rupture" ? "danger" : article.etat === "bas" ? "warning" : "neutral"}
              subtitle={article.seuilAlerte > 0 ? `Seuil : ${qte(article.seuilAlerte, article.unite)}` : "Aucun seuil défini"}
            />
            <StatCard title="Coût moyen" value={fcfa(article.coutMoyen)} subtitle={`par ${uniteCourte(article.unite)}`} />
            <StatCard title="Valeur du stock" value={fcfa(article.valeur)} className="col-span-2 sm:col-span-1" />
          </div>

          {suggestion > 0 && article.etat !== "ok" && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              Réapprovisionnement conseillé : {qte(suggestion, article.unite)}
              {article.fournisseur ? ` auprès de ${article.fournisseur}` : ""}.
            </p>
          )}

          <Section title="Informations">
            <DetailList
              items={[
                { label: "Référence", value: article.reference },
                { label: "Catégorie", value: categorieLabel(article.categorie) },
                { label: "Fournisseur habituel", value: article.fournisseur },
                { label: "Emplacement", value: article.emplacement },
                { label: "Créé le", value: dateCourte(article.createdAt) },
                { label: "Statut", value: article.actif ? "Actif" : "Désactivé" },
                { label: "Notes", value: article.notes, full: true },
              ]}
            />
          </Section>

          <Section title="Mouvements" description={`${article.mouvements.length} derniers mouvements`}>
            {article.mouvements.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500 dark:border-slate-700">
                Aucun mouvement enregistré.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {article.mouvements.map((m) => {
                  const t = TYPES_MOUVEMENT[m.type];
                  return (
                    <li key={m.id} className="flex items-start gap-3 px-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={t.tone}>{t.label}</Badge>
                          <span className="text-xs text-slate-500">{dateHeure(m.date)}</span>
                        </div>
                        <p className="mt-1 text-[13px] text-slate-600 dark:text-slate-400">
                          {[
                            m.camion ? (
                              <Link key="c" href={`/camions/${m.camion.id}`} className="font-medium text-slate-800 hover:underline dark:text-slate-200">
                                {m.camion.immatriculation}
                              </Link>
                            ) : null,
                            m.fournisseur,
                            m.pieceJustificative ? `Réf. ${m.pieceJustificative}` : null,
                            m.commentaire,
                            m.utilisateur?.name,
                          ]
                            .filter(Boolean)
                            .reduce<React.ReactNode[]>((acc, el, i) => (i ? [...acc, " · ", el] : [el]), [])}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className={cn("tabular text-sm font-medium", m.quantite >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-slate-900 dark:text-slate-100")}>
                          {m.quantite > 0 ? "+" : ""}
                          {qte(m.quantite, article.unite)}
                        </p>
                        <p className="tabular text-xs text-slate-500">Stock : {qte(m.stockApres, article.unite)}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>
        </div>
      )}
    </Drawer>
  );
}
