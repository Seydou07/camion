"use client";

import { Archive, CalendarClock, CircleAlert, Files } from "lucide-react";
import { StatCard } from "@/components/ui";
import { SEUIL_RENOUVELLEMENT } from "./config";

export interface DocumentsCompteurs {
  actifs: number;
  expires: number;
  proches: number;
  archives: number;
}

interface DocumentsStatsProps {
  compteurs: DocumentsCompteurs;
  loading: boolean;
  onShowExpires: () => void;
  onShowProches: () => void;
  onShowArchives: () => void;
}

export function DocumentsStats({ compteurs, loading, onShowExpires, onShowProches, onShowArchives }: DocumentsStatsProps) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard title="Documents actifs" value={compteurs.actifs} icon={<Files />} loading={loading} subtitle="Toutes catégories" />
      <StatCard
        title="Expirés"
        value={compteurs.expires}
        icon={<CircleAlert />}
        tone={compteurs.expires > 0 ? "danger" : "neutral"}
        subtitle={compteurs.expires > 0 ? "À remplacer sans attendre" : "Aucun retard"}
        onClick={compteurs.expires > 0 ? onShowExpires : undefined}
        loading={loading}
      />
      <StatCard
        title={`Expirent sous ${SEUIL_RENOUVELLEMENT} j`}
        value={compteurs.proches}
        icon={<CalendarClock />}
        tone={compteurs.proches > 0 ? "warning" : "neutral"}
        subtitle={compteurs.proches > 0 ? "Renouvellement à prévoir" : "Rien à prévoir"}
        onClick={compteurs.proches > 0 ? onShowProches : undefined}
        loading={loading}
      />
      <StatCard
        title="Archivés"
        value={compteurs.archives}
        icon={<Archive />}
        subtitle="Versions remplacées"
        onClick={compteurs.archives > 0 ? onShowArchives : undefined}
        loading={loading}
      />
    </div>
  );
}
