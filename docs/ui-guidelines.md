# Guide d'interface

Référence pour tout écran de l'application. Public visé : le logisticien qui
pilote la flotte au quotidien, souvent sur téléphone, parfois avec une
connexion lente. L'interface doit être sobre, dense en information utile et
rapide à lire.

## Principes

1. **Sobriété.** Pas de dégradés, pas d'ombres portées marquées, pas
   d'animations décoratives (`animate-pulse`, `hover:-translate-y`, `scale`),
   pas d'icônes géantes en filigrane, pas d'emoji.
2. **Texte en casse normale.** Jamais de libellés en `uppercase` avec
   `tracking-widest`. Poids maximum `font-semibold` (pas de `font-black` ni
   `font-extrabold`).
3. **Couleur = sens.** La couleur de marque (`brand-*`) sert aux actions
   principales et à l'état actif. Rouge = danger / dépassement, ambre =
   attention / échéance proche, vert = OK / terminé, bleu ciel = en cours.
   Les valeurs neutres sont en `slate`.
4. **Mobile d'abord.** Grilles en `grid-cols-1` puis `sm:` / `lg:`. Aucune
   largeur fixe en pixels qui casse sous 375 px. Les tableaux défilent
   horizontalement ; masquer les colonnes secondaires avec `hideBelow`.
5. **Chiffres alignés.** Montants, kilomètres, litres : classe `tabular`,
   alignés à droite dans les tableaux (`align: "right"`).
6. **Français correct.** Accents, espaces insécables avant `%`, libellés
   précis (« Clôturer le voyage », pas « Valider »). Pas de jargon anglais.
7. **Mode sombre** : chaque couleur a sa variante `dark:`.

## Composants (`@/components/ui`)

| Besoin | Composant |
| --- | --- |
| Titre de page + actions | `PageHeader` |
| Indicateurs chiffrés | `StatCard` (`tone`, `subtitle`, `change`) |
| Liste | `TableCard` > `Toolbar` (`SearchInput`, `SegmentedControl`) > `DataTable` > `Pagination` |
| Pagination côté client | `usePagination(items, 20, [filtres])` |
| Formulaire de création / édition | `Modal` avec `footer` (boutons) |
| Consultation d'une fiche depuis une liste | `Drawer` |
| Fiche complète partageable | page dédiée (`/voyages/[id]`, `/camions/[id]`) |
| Paires libellé / valeur | `DetailList` |
| Blocs dans un formulaire ou une fiche | `Section` |
| Totaux | `SummaryRow` |
| Budget consommé | `Progress` |
| Statut | `StatusBadge` (`@/components/common/StatusBadge`) + tables de `@/lib/labels` |
| Pièces jointes | `FileDrop` |
| Confirmation de suppression | `ConfirmModal` |
| Notification | `const toast = useToast(); toast.success("…")` |
| Onglets | `Tabs` |

Champs : `Input` (`suffix="km"`, `hint`), `Select` (recherche automatique
au-delà de 7 options, `description` par option), `MultiSelect`, `Textarea`,
`Switch`, `Checkbox`. Un libellé terminé par ` *` affiche l'astérisque rouge.

Boutons : `primary` (une seule action principale par zone), `secondary`
(actions courantes), `ghost` (actions de ligne), `danger` (suppression),
`icon` pour les boutons carrés. Toujours préciser `type="submit"` ou
`type="button"` dans un formulaire. Icônes : `lucide-react` uniquement,
passées via la prop `icon`.

## Formatage (`@/lib/format`)

`fcfa`, `fcfaCompact`, `km`, `litres`, `nombre`, `pourcent`, `date`,
`dateCourte`, `dateHeure`, `echeance`, `joursRestants`, `toneEcheance`,
`duree`, `toDateTimeLocal`, `toDateInput`, `variation`. Ils renvoient « — »
pour une valeur absente : ne jamais afficher `NaN`, `undefined` ou
`Invalid Date`.

## Modales

- Titre = verbe d'action (« Nouveau voyage », « Clôturer le voyage
  V-2026-014 »), `description` pour le contexte.
- Boutons dans `footer` : Annuler (`secondary`) puis action (`primary`). Le
  formulaire est relié au bouton par `form="id-du-formulaire"`.
- `preventClose` pendant un envoi.
- Les erreurs de validation s'affichent sous le champ concerné (`error`),
  pas seulement dans un toast.
- Les données saisies sont résumées avant validation quand l'action est
  irréversible (clôture, suppression).

## Structure du code

- Une page = un fichier `page.tsx` court qui assemble des composants placés
  dans `src/components/<module>/`.
- Types partagés dans `src/types/`. Éviter `any` ; typer les réponses API.
- Données via `useSWR(url, fetcher)` ; après mutation, `mutate()`.
- Les droits d'écriture se lisent avec `useCanEdit()` (`@/hooks/useRole`).
