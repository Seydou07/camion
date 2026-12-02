import React from "react";
import { CircleAlert, Info, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";

type NoticeTone = "info" | "warning" | "danger";

const tones: Record<NoticeTone, string> = {
  info: "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200",
  warning: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200",
  danger: "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200",
};

const icons: Record<NoticeTone, React.ReactNode> = {
  info: <Info className="size-4" />,
  warning: <TriangleAlert className="size-4" />,
  danger: <CircleAlert className="size-4" />,
};

/** Message encadré dans un formulaire ou une fiche (erreur d'envoi, avertissement). */
export function Notice({
  tone = "info",
  title,
  children,
  action,
  className,
}: {
  tone?: NoticeTone;
  title?: React.ReactNode;
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "danger" ? "alert" : undefined}
      className={cn("flex flex-col gap-3 rounded-lg border px-3.5 py-3 text-[13px] sm:flex-row sm:items-center", tones[tone], className)}
    >
      <div className="flex min-w-0 flex-1 gap-2.5">
        <span className="mt-px shrink-0">{icons[tone]}</span>
        <div className="min-w-0">
          {title && <p className="font-medium">{title}</p>}
          {children && <div className={cn(title && "mt-0.5", "opacity-90")}>{children}</div>}
        </div>
      </div>
      {action && <div className="shrink-0 pl-6 sm:pl-0">{action}</div>}
    </div>
  );
}

/** Texte d'avertissement non bloquant sous un champ (passé dans `hint`). */
export function HintWarning({ children }: { children: React.ReactNode }) {
  return <span className="text-amber-700 dark:text-amber-400">{children}</span>;
}
