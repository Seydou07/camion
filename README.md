# Gestion de flotte — camions, chauffeurs, voyages

Application web (PWA, mobile d'abord) de gestion d'une flotte de camions pour une
entreprise de transport au Burkina Faso : véhicules, chauffeurs titulaires et
apprentis, voyages, carburant (prévisions, tickets, reçus), réparations et pièces,
maintenance planifiée, documents (cartes grises, assurances, CNIB, permis…),
budget par véhicule, rapports PDF/Excel et journal des actions.

Interface en français, montants en francs CFA (F).

## Modules

| Écran | Rôle |
|---|---|
| Tableau de bord | Disponibilité de la flotte, voyages en route, dépenses du mois, échéances, entretien à prévoir, budgets, alertes de stock |
| Voyages | Démarrage, tickets carburant, clôture en deux étapes, fiche voyage (`/voyages/[id]`) et fiche PDF |
| Carburant | Pleins complets / partiels, consommation plein à plein, journal par camion, contrôles anti-fraude, cartes carburant |
| Camions | Liste, fiche véhicule : échéances, compteur historisé, carburant, maintenance, signalements, chronologie complète |
| Signalements | Défauts relevés aux contrôles de départ / retour ou par les chauffeurs, suivis jusqu'à la réparation |
| Maintenance | Plan d'entretien (km et/ou jours), réparations avec pièces (achat direct ou prélevées au stock), alertes |
| Stock pièces | Articles, entrées / sorties / inventaires, valorisation au coût moyen pondéré, réapprovisionnement |
| Chauffeurs | Titulaires et apprentis, CNIB, affectations, voyages |
| Documents | Pièces par véhicule, chauffeur, voyage ou entreprise, avec suivi des expirations |
| Rapports | Indicateurs par période et par camion, graphiques, exports PDF / Excel, envoi par e-mail |
| Administration | Utilisateurs, journal d'activité, paramètres (prix du carburant, seuils d'alerte, budget) |

Conventions d'interface : [`docs/ui-guidelines.md`](docs/ui-guidelines.md).
Décisions d'architecture : [`docs/decisions.md`](docs/decisions.md).
Identité visuelle (logo, nom) : [`src/config/brand.ts`](src/config/brand.ts) et `public/brand/`.

## Stack

- **Next.js 16** (App Router, route handlers dans `src/app/api`, middleware = `src/proxy.ts`)
- **React 19**, Tailwind CSS 4, SWR, Recharts
- **Prisma 5** + **PostgreSQL** (Supabase)
- **NextAuth v4** (identifiants email / mot de passe, sessions JWT, mots de passe hachés bcrypt)
- **Supabase Storage** pour les fichiers (reçus, documents, photos), servis par URL signées
- jsPDF / ExcelJS pour les exports

## Démarrage local

Prérequis : Node.js 20+, une base PostgreSQL (projet Supabase ou Postgres local).

```bash
npm install                 # lance aussi `prisma generate`
cp .env.example .env        # puis renseigner les valeurs (voir ci-dessous)
npx prisma migrate deploy   # applique les migrations du dossier prisma/migrations
npm run dev                 # http://localhost:3000
```

Premier administrateur : sur une base sans aucun compte, la page de connexion
propose **« Créer le compte administrateur »** ; la personne qui installe choisit
son identifiant et son mot de passe (aucun identifiant par défaut).
Les autres comptes se créent dans Administration › Utilisateurs avec un mot de
passe provisoire, que chacun remplace à sa première connexion.

### Livraison à un client

Depuis le dossier du projet (si `.env` est absent, la commande demande de coller
la `DATABASE_URL` du client, copiée depuis Vercel ; elle n'est enregistrée nulle part) :

```bash
npm run compte:livraison -- --email directeur@client.bf --nom "Nom du client"
```

La commande crée le compte administrateur et affiche **une seule fois** un mot de
passe provisoire aléatoire, différent pour chaque client. Le client doit le
remplacer à sa première connexion. Accès perdu :
`npm run compte:livraison -- --email directeur@client.bf --reinitialiser`.
Transmettre l'adresse du site et le mot de passe par deux canaux différents.

## Variables d'environnement

Modèle complet : [`.env.example`](.env.example). Ne jamais commiter de fichier `.env`.

| Variable | Rôle | Exemple (factice) |
|---|---|---|
| `DATABASE_URL` | Connexion PostgreSQL de l'application (pooler) | `postgresql://postgres.<projet>:<mdp>@<hote>.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1` |
| `DIRECT_URL` | Connexion directe pour les migrations Prisma | `postgresql://postgres.<projet>:<mdp>@<hote>.pooler.supabase.com:5432/postgres` |
| `NEXTAUTH_SECRET` | Clé de signature des sessions (≥ 32 caractères aléatoires) | `openssl rand -base64 32` |
| `NEXTAUTH_URL` | URL publique de l'application | `https://flotte.exemple.bf` |
| `NEXT_PUBLIC_SUPABASE_URL` | URL du projet Supabase | `https://<projet>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Clé publique Supabase (repli si pas de clé service) | `<cle-anon>` |
| `SUPABASE_SERVICE_ROLE_KEY` | Clé serveur Supabase (stockage privé, URL signées) — **jamais côté navigateur** | `<cle-service-role>` |
| `ADMIN_SEED_SECRET` | Secret (≥ 16 caractères) exigé par `/api/admin/seed` ; absent = route désactivée | `<secret-long>` |
| `ADMIN_SEED_EMAIL` | Email du premier administrateur | `admin@exemple.bf` |
| `ADMIN_SEED_PASSWORD` | Mot de passe initial (≥ 12 caractères) ; sinon généré et renvoyé une fois | `<mot-de-passe-fort>` |
| `ALLOW_ADMIN_SEED` | `true` pour autoriser le seed en production (à remettre à `false` ensuite) | `false` |

## Scripts

| Commande | Description |
|---|---|
| `npm run dev` | Serveur de développement |
| `npm run build` | `prisma generate` + build de production |
| `npm start` | Démarre le build de production |
| `npm run lint` | ESLint |
| `npm run db:migrate` | `prisma migrate dev` (développement uniquement) |
| `npm run db:status` | État des migrations |
| `npx tsc --noEmit -p .` | Vérification des types |

## Rôles et droits

| Rôle | Droits |
|---|---|
| `admin` | Tout, y compris gestion des comptes, suppression des chauffeurs, des voyages clôturés et corrections de kilométrage à la baisse |
| `gestionnaire` | Lecture et écriture sur toute l'exploitation (camions, chauffeurs, voyages, carburant, réparations, maintenance, documents, paramètres) ; consultation du journal |
| `utilisateur` | Lecture seule (pas d'accès aux documents personnels ni au journal) |

Chaque route `/api/*` vérifie elle-même la session et le rôle (`src/lib/api.ts` :
`requireAuth`, `requireWrite`, `requireAdmin`) ; le rôle est relu en base à chaque
requête, donc un compte supprimé ou rétrogradé perd ses droits immédiatement.
`src/proxy.ts` ne protège que les pages.

## Règles métier principales

- Un camion n'a qu'un voyage `EN_COURS` ; un chauffeur/apprenti n'est que sur un voyage en cours.
- Le kilométrage d'un camion n'avance que vers le haut (voyages, tickets, réparations).
- Clôture d'un voyage : km d'arrivée > km de départ, transaction unique (dépense carburant,
  reçus, panne → réparation, péages → documents, kilométrage, budget).
- Totaux des dossiers carburant toujours recalculés depuis les mouvements.
- Coût d'une réparation = pièces + main d'œuvre (recalculé côté serveur) ; les débits de
  carte carburant sont remboursés en cas de modification à la baisse ou de suppression.
- Stock : la quantité ne change que par un mouvement tracé (entrée, sortie, inventaire) ;
  une sortie ne peut pas rendre le stock négatif (ligne verrouillée pendant l'opération).
  Une pièce de réparation rattachée à un article sort du stock automatiquement, et y revient
  si la réparation est modifiée, annulée ou supprimée.
- Budget véhicule (année civile) = carburant réel (hors prévisions) + péages/autres frais des
  voyages clôturés + part des réparations imputée au budget véhicule.

## API utiles

- `GET /api/dashboard` : indicateurs du tableau de bord (forme documentée en tête de
  `src/app/api/dashboard/route.ts`).
- `GET /api/alertes`, `GET /api/rapports` (+ `/pdf`, `/excel`, paramètres `annee`, `mois`, `du`, `au`, `camionIds`, `types`).

## Stockage des fichiers (Supabase)

Buckets `documents` et `receipts` : **à passer en privé** (Storage → bucket → « Public » désactivé)
et sans policy d'écriture pour le rôle `anon`. L'API téléverse avec la clé service et renvoie
des URL signées valables 1 h. Les fichiers sont validés (type réel, 8 Mo max, nom aléatoire).

## Déploiement (Vercel + Supabase)

1. Créer le projet Supabase, les buckets privés `documents` et `receipts`.
2. Renseigner les variables d'environnement dans Vercel (Production / Preview séparées).
3. Le script `vercel-build` exécute `prisma generate`, puis `scripts/deploy-migrations.mjs` (migrations, y compris sur une base créée autrefois par `db push`), puis `next build`.
   Région des fonctions Vercel : la même zone que la base Supabase (voir `/api/sante`, réservé à l'administrateur).
4. Initialiser l'administrateur (seed) puis remettre `ALLOW_ADMIN_SEED=false`.

## Sécurité

- Aucun secret dans le dépôt : utiliser `.env` (ignoré par git) et les variables Vercel.
- Les identifiants publiés dans d'anciennes versions de ce README (mot de passe admin,
  mot de passe base de données, `NEXTAUTH_SECRET`, clé Supabase) sont compromis et doivent
  être **changés**, l'historique git les contenant toujours.
