import { Badge } from "@/components/ui";
import { statusOf, type StatusInfo } from "@/lib/labels";

interface StatusBadgeProps {
  map: Record<string, StatusInfo>;
  value: string | null | undefined;
  className?: string;
}

/** Badge de statut uniforme : <StatusBadge map={VOYAGE_STATUTS} value={v.statut} /> */
export function StatusBadge({ map, value, className }: StatusBadgeProps) {
  const info = statusOf(map, value);
  return (
    <Badge tone={info.tone} dot className={className}>
      {info.label}
    </Badge>
  );
}
