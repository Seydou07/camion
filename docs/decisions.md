# Décisions d'architecture

Journal des choix structurants. Une entrée par décision : contexte, décision,
conséquences. Ajouter les nouvelles entrées en bas.

## 2026-11-12 — Contrôle d'accès dans chaque route API

**Contexte.** `src/proxy.ts` ne protégeait que les pages ; la plupart des routes
`/api` étaient lisibles, et certaines modifiables, sans être connecté.

**Décision.** Chaque route appelle `requireAuth`, `requireWrite` ou
`requireAdmin` (`src/lib/api.ts`). Le rôle est relu en base à chaque requête.

**Conséquences.** Un compte supprimé ou rétrogradé perd ses droits sans attendre
l'expiration du jeton. Une requête de plus par appel API, négligeable.

## 2026-11-12 — Fichiers privés et URL signées

**Contexte.** CNIB, permis, contrats et reçus étaient servis par URL publique.

**Décision.** Buckets Supabase privés ; l'API téléverse avec la clé service et
renvoie des URL signées valables une heure.

**Conséquences.** Les buckets doivent être passés en privé dans Supabase. Un lien
copié cesse de fonctionner après une heure.

## 2026-11-12 — Totaux recalculés côté serveur

**Contexte.** Plusieurs totaux (dépenses carburant, coût de réparation, budget)
étaient envoyés par le navigateur ou écrasés lors d'une clôture.

**Décision.** Le serveur recalcule toujours : dossier carburant depuis ses
mouvements, réparation = pièces + main d'œuvre, budget depuis les sources.
Prévision carburant = prévision du voyage + mouvements `PREVISION` ; réel =
`DEPENSE` + `COMPLEMENT` + `AJUSTEMENT`.

**Conséquences.** Les valeurs envoyées par le client pour ces champs sont ignorées.

## 2026-11-12 — Stock de pièces par mouvements et coût moyen pondéré

**Contexte.** Les pièces changées étaient saisies en texte libre, sans suivi de
stock ni alerte de rupture.

**Décision.** Modèles `ArticleStock` et `MouvementStock`. La quantité ne change
que par un mouvement ; valorisation au coût moyen pondéré (recalculé à chaque
entrée). Une ligne de pièce de réparation peut référencer un article : la
réparation synchronise ses sorties (`synchroniserStockReparation`) à la
création, la modification et la suppression.

**Conséquences.** Migration `20261112120000_stock_pieces`. Les sorties libres
vers un camion (hors réparation) ne sont pas imputées au budget du véhicule ;
seules les réparations le sont, pour éviter un double comptage.

## 2026-11-12 — Bibliothèque de composants et identité centralisées

**Contexte.** Chaque écran redéfinissait ses styles ; le logo pointait vers un
fichier absent ; trois noms de produit coexistaient.

**Décision.** Composants partagés dans `src/components/ui`, statuts dans
`src/lib/labels.ts`, formatage dans `src/lib/format.ts`, marque dans
`src/config/brand.ts`. Règles dans `docs/ui-guidelines.md`.

**Conséquences.** Changer de logo ou de couleur se fait en un seul endroit.

## 2026-12-02 — Modèle de suivi de flotte (référence : Fleetio, Samsara)

**Contexte.** Deux mécanismes de vidange se contredisaient (champs du camion et
plan d'entretien), le compteur n'avait pas d'historique, la consommation était
déduite du prix, et les défauts constatés n'étaient suivis nulle part.

**Décision.**
- *Compteur* : chaque kilométrage saisi est un relevé historisé (`ReleveCompteur`,
  `src/lib/compteur.ts`) ; le compteur ne recule jamais sauf correction admin.
- *Entretien* : une seule source, le plan (`MaintenancePlanifiee`), intervalle
  en km et/ou en jours, échéance = la première atteinte ; statut calculé à la
  lecture (à jour, bientôt, en retard, à renseigner). Les champs vidange du
  camion sont recopiés depuis le plan pour compatibilité.
- *Carburant* : plein complet / partiel ; consommation de plein complet à plein
  complet (les partiels s'ajoutent au segment suivant) ; référence = médiane
  des 5 derniers segments ; contrôles anti-fraude côté serveur
  (`src/lib/controles-carburant.ts`), seuils dans les paramètres.
- *Contrôle → signalement → réparation* : check-list au départ et au retour de
  chaque voyage ; chaque défaut devient un `Signalement` suivi jusqu'à la
  réparation, résolu automatiquement quand celle-ci est terminée.
- *Affectations* : historique titulaire ↔ camion et apprenti ↔ titulaire.
- *Chronologie* : vue unique de tout ce qui arrive à un camion.

**Conséquences.** Migration `20261202100000_coherence_flotte` avec reprise des
données existantes (affectations, relevés, fusion des vidanges).

## 2026-12-02 — Déploiement sur une base créée par `db push`

**Contexte.** La production a été construite avec `prisma db push`. Le passage
à `prisma migrate deploy` (commit du 7 septembre) échouait sur une base sans
historique de migrations : tous les déploiements étaient bloqués.

**Décision.** `scripts/deploy-migrations.mjs` (appelé par `vercel-build`)
déclare appliquées les migrations dont les objets existent déjà (repères SQL),
puis lance `migrate deploy`, puis vérifie l'écart avec le schéma. Aucune
commande destructive. Testé sur une copie de la production du 4 septembre.

**Conséquences.** Ajouter un repère dans `REPERES` pour chaque nouvelle
migration qui pourrait déjà exister en base.

## 2026-12-02 — Réactivité

**Décision.** Structure de page affichée sans attendre la session ; squelette
instantané au changement de page (`loading.tsx`) ; cache SWR global sans
rechargement au retour sur l'onglet ; cache de 30 s des comptes côté API
(vidé à chaque modification) ; cache des liens signés (45 min) ;
`connection_limit=1` sur le pooler Supabase. `/api/sante` (admin) mesure la
latence et conseille la région Vercel la plus proche de la base.

## 2026-12-03 — Comptes : installation et mot de passe provisoire

**Contexte.** Besoin d'un accès initial sans laisser de mot de passe par défaut
dans un dépôt de code (l'ancien `admin123` avait été publié).

**Décision.**
- Base sans compte : la page de connexion propose « Créer le compte
  administrateur » (`/installation`, `POST /api/installation`, possible une
  seule fois, verrou SQL). Aucun identifiant par défaut.
- Un compte créé par un administrateur, ou dont il réinitialise le mot de
  passe, reçoit un mot de passe provisoire (`User.doitChangerMotDePasse`).
- À la connexion, un mot de passe provisoire ou ne respectant pas la politique
  (10 caractères, lettres et chiffres, pas un mot de passe courant) impose le
  changement : pages redirigées vers `/premiere-connexion`, API en 403
  (`MOT_DE_PASSE_A_CHANGER`), sauf `/api/compte`.
- « Mon compte » (`/compte`) : changement de mot de passe, dernière connexion.

**Conséquences.** Migration `20261203090000_comptes_premiere_connexion`.

## 2026-12-03 — Livraison client et protection des mots de passe

**Contexte.** L'application est vendue : chaque client reçoit un accès initial.

**Décision.**
- `npm run compte:livraison -- --email … --nom "…"` crée le compte
  administrateur du client avec un mot de passe provisoire aléatoire
  (3 × 4 caractères, sans caractères ambigus), affiché une seule fois, jamais
  stocké en clair ni dans le dépôt. `--reinitialiser` en réattribue un.
- Mots de passe hachés bcrypt (coût 12), jamais renvoyés par l'API.
- Blocage du compte 15 min après 5 échecs consécutifs (état en base, valable
  sur toutes les instances Vercel) ; débloqué par une réinitialisation admin.
- Toute session ouverte avant le dernier changement de mot de passe est
  refusée par l'API (version du mot de passe dans le jeton).

## 2026-12-03 — Région d'exécution

**Contexte.** Base Supabase en Irlande (`eu-west-1`), fonctions Vercel à
Washington (`iad1`) par défaut : chaque requête SQL traversait l'Atlantique.

**Décision.** `vercel.json` fixe la région des fonctions à Dublin (`dub1`).
Si la base change de région, adapter cette valeur (`/api/sante` indique la
région conseillée).
