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
