/**
 * Identité visuelle pour les documents générés côté serveur (PDF jsPDF, Excel).
 * Source unique : src/config/brand.ts (nom, produit, logo).
 */
import fs from "fs";
import path from "path";
import { brand } from "@/config/brand";

/** Couleur principale des documents : teal foncé #0F766E. */
export const BRAND_PRIMARY_HEX = "#0F766E";
export const BRAND_PRIMARY_RGB: [number, number, number] = [15, 118, 110];
/** Format ARGB attendu par ExcelJS. */
export const BRAND_PRIMARY_ARGB = "FF0F766E";

/** Libellé d'en-tête/pied de page : « ABL — Gestion de flotte ». */
export const BRAND_LABEL = `${brand.name} — ${brand.product}`;
export const BRAND_NAME = brand.name;
export const BRAND_PRODUCT = brand.product;

export interface BrandLogo {
  dataUrl: string;
  format: "JPEG" | "PNG";
}

let cachedLogo: BrandLogo | null | undefined;

/**
 * Dessine le logo en respectant ses proportions, centré verticalement sur yCentre,
 * dans une boîte maxW × maxH (mm). Retourne la largeur effectivement utilisée (0 si absent).
 */
export function dessinerLogo(
  doc: import("jspdf").jsPDF,
  x: number,
  yCentre: number,
  maxW: number,
  maxH: number
): number {
  const logo = loadBrandLogo();
  if (!logo) return 0;
  try {
    const props = doc.getImageProperties(logo.dataUrl);
    const ratio = props.width > 0 && props.height > 0 ? props.width / props.height : 1;
    let w = maxW;
    let h = w / ratio;
    if (h > maxH) {
      h = maxH;
      w = h * ratio;
    }
    doc.addImage(logo.dataUrl, logo.format, x, yCentre - h / 2, w, h);
    return w;
  } catch {
    return 0;
  }
}

/**
 * Charge le logo (chemin relatif à public/) une seule fois par processus.
 * Retourne null si le fichier est absent : les PDF sont alors générés sans logo.
 */
export function loadBrandLogo(): BrandLogo | null {
  if (cachedLogo !== undefined) return cachedLogo;
  cachedLogo = null;
  try {
    const publicDir = path.join(process.cwd(), "public");
    const logoPath = path.normalize(path.join(publicDir, brand.logo.replace(/^\/+/, "")));
    if (!logoPath.startsWith(publicDir) || !fs.existsSync(logoPath)) return cachedLogo;
    const ext = path.extname(logoPath).toLowerCase();
    const isPng = ext === ".png";
    const mime = isPng ? "image/png" : "image/jpeg";
    cachedLogo = {
      dataUrl: `data:${mime};base64,${fs.readFileSync(logoPath).toString("base64")}`,
      format: isPng ? "PNG" : "JPEG",
    };
  } catch {
    cachedLogo = null;
  }
  return cachedLogo;
}
