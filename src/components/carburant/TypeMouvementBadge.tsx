import { Badge, type BadgeTone } from "@/components/ui";
import { TYPES_MOUVEMENT } from "./compute";
import type { TypeMouvement } from "./types";

const TONES: Record<TypeMouvement, BadgeTone> = {
  PREVISION: "info",
  DEPENSE: "neutral",
  COMPLEMENT: "warning",
  AJUSTEMENT: "brand",
};

export function TypeMouvementBadge({ type }: { type: TypeMouvement }) {
  return <Badge tone={TONES[type] ?? "neutral"}>{TYPES_MOUVEMENT[type]?.label ?? type}</Badge>;
}
