/**
 * Verrouillage du défilement de la page quand une surcouche est ouverte.
 * Compteur partagé : plusieurs fenêtres empilées ne se marchent pas dessus.
 */
let openOverlayCount = 0;
let lockedScrollY = 0;

export function lockPageScroll() {
  if (typeof window === "undefined") return;
  if (openOverlayCount === 0) {
    lockedScrollY = window.scrollY;
    const scrollbar = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = "hidden";
    if (scrollbar > 0) document.body.style.paddingRight = `${scrollbar}px`;
  }
  openOverlayCount += 1;
}

export function unlockPageScroll() {
  if (typeof window === "undefined" || openOverlayCount === 0) return;
  openOverlayCount -= 1;
  if (openOverlayCount === 0) {
    document.body.style.overflow = "";
    document.body.style.paddingRight = "";
    window.scrollTo(0, lockedScrollY);
  }
}

/** Pile des surcouches ouvertes : seule la dernière réagit à Échap. */
const escapeStack: symbol[] = [];

export function pushEscapeLayer(): symbol {
  const id = Symbol("overlay");
  escapeStack.push(id);
  return id;
}

export function popEscapeLayer(id: symbol) {
  const index = escapeStack.lastIndexOf(id);
  if (index !== -1) escapeStack.splice(index, 1);
}

export function isTopLayer(id: symbol) {
  return escapeStack[escapeStack.length - 1] === id;
}
