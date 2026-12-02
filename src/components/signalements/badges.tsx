import { Badge } from "@/components/ui";
import {
  CATEGORIE_LABELS,
  GRAVITE_INFO,
  SOURCE_SIGNALEMENT_LABELS,
  STATUT_SIGNALEMENT_INFO,
  type CategorieSignalement,
  type Gravite,
  type SourceSignalement,
  type StatutSignalement,
} from "@/lib/inspection";
import { humanize } from "@/lib/labels";

export function GraviteBadge({ gravite }: { gravite: string }) {
  const info = GRAVITE_INFO[gravite as Gravite];
  return <Badge tone={info?.tone ?? "neutral"}>{info?.label ?? humanize(gravite)}</Badge>;
}

export function StatutSignalementBadge({ statut }: { statut: string }) {
  const info = STATUT_SIGNALEMENT_INFO[statut as StatutSignalement];
  return (
    <Badge tone={info?.tone ?? "neutral"} dot>
      {info?.label ?? humanize(statut)}
    </Badge>
  );
}

export const libelleCategorie = (c: string) => CATEGORIE_LABELS[c as CategorieSignalement] ?? humanize(c);
export const libelleSource = (s: string) => SOURCE_SIGNALEMENT_LABELS[s as SourceSignalement] ?? humanize(s);
export const estActif = (statut: string) => statut === "ouvert" || statut === "en_cours";
