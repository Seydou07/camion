/**
 * Identité visuelle de l'application.
 *
 * Les fichiers sont générés depuis le logo source (docs/brand/logo-source.jpeg)
 * par scripts/make-brand-assets.py : fond transparent, couleur unie nette.
 * La couleur principale de l'interface se règle dans src/app/globals.css (--brand-*).
 */
export const brand = {
  /** Nom court affiché dans l'interface et les documents PDF. */
  name: "ABL",
  /** Libellé du produit, affiché sous le logo et dans le titre des pages. */
  product: "Gestion de flotte",
  /** Logo horizontal (symbole + nom), PNG transparent : fonds clairs et sombres. */
  logo: "/brand/logo.png",
  /** Variante pour la barre latérale sombre (même fichier : le turquoise ressort sur les deux). */
  logoOnDark: "/brand/logo.png",
  /** Symbole seul, pour les espaces réduits. */
  mark: "/brand/mark.png",
  /** Couleur exacte du logo. */
  color: "#00AD99",
} as const;
