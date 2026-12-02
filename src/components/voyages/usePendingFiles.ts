"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PendingFile } from "@/components/ui";

/** Taille maximale acceptée par /api/uploads/receipts. */
export const TAILLE_MAX_RECU = 8 * 1024 * 1024;
export const TYPES_RECU = "image/jpeg,image/png,image/webp,application/pdf";
export const AIDE_RECU = "Photo (JPEG, PNG, WebP) ou PDF, 8 Mo maximum";

/**
 * Liste de fichiers en attente d'envoi, avec libération des aperçus
 * (URL blob) au retrait et au démontage.
 */
export function usePendingFiles() {
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [rejet, setRejet] = useState<string | null>(null);
  const filesRef = useRef<PendingFile[]>([]);

  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  useEffect(
    () => () => {
      filesRef.current.forEach((f) => URL.revokeObjectURL(f.preview));
    },
    []
  );

  const add = useCallback((ajout: PendingFile[]) => {
    const acceptes = ajout.filter((f) => f.file.size <= TAILLE_MAX_RECU);
    const refuses = ajout.filter((f) => f.file.size > TAILLE_MAX_RECU);
    refuses.forEach((f) => URL.revokeObjectURL(f.preview));
    setRejet(refuses.length ? `${refuses.map((f) => f.name).join(", ")} : fichier trop volumineux (8 Mo maximum).` : null);
    setFiles((prev) => [...prev, ...acceptes].slice(0, 20));
  }, []);

  const remove = useCallback((index: number) => {
    setFiles((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.preview);
      return prev.filter((_, i) => i !== index);
    });
  }, []);

  const reset = useCallback(() => {
    setFiles((prev) => {
      prev.forEach((f) => URL.revokeObjectURL(f.preview));
      return [];
    });
    setRejet(null);
  }, []);

  return { files, add, remove, reset, rejet };
}
