"use client";

import React from "react";
import { Copy, FileDown, Mail } from "lucide-react";
import { Button, Input, Modal, Textarea, useToast } from "@/components/ui";

interface EnvoiEmailModalProps {
  isOpen: boolean;
  onClose: () => void;
  objet: string;
  corps: string;
  onTelechargerPdf: () => Promise<boolean>;
  telechargementEnCours: boolean;
}

const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

/**
 * Aucun serveur d'envoi n'est disponible : on prépare le message dans la
 * messagerie de l'utilisateur (lien mailto:) et on l'invite à joindre le PDF.
 */
export function EnvoiEmailModal(props: EnvoiEmailModalProps) {
  if (!props.isOpen) return null;
  return <EnvoiEmail {...props} />;
}

function EnvoiEmail({ onClose, objet: objetInitial, corps: corpsInitial, onTelechargerPdf, telechargementEnCours }: EnvoiEmailModalProps) {
  const toast = useToast();
  const [destinataires, setDestinataires] = React.useState("");
  const [objet, setObjet] = React.useState(objetInitial);
  const [corps, setCorps] = React.useState(corpsInitial);
  const [erreur, setErreur] = React.useState<string>();
  const [pdfPret, setPdfPret] = React.useState(false);

  const adresses = destinataires
    .split(/[,;\s]+/)
    .map((a) => a.trim())
    .filter(Boolean);

  const ouvrirMessagerie = () => {
    const invalides = adresses.filter((a) => !EMAIL_RE.test(a));
    if (invalides.length) {
      setErreur(`Adresse invalide : ${invalides.join(", ")}`);
      return;
    }
    const href = `mailto:${adresses.map(encodeURIComponent).join(",")}?subject=${encodeURIComponent(objet)}&body=${encodeURIComponent(corps)}`;
    window.location.href = href;
    if (!pdfPret) toast.info("Pensez à joindre le rapport PDF", "Téléchargez-le depuis cette fenêtre puis ajoutez-le au message.");
  };

  const copier = async () => {
    try {
      await navigator.clipboard.writeText(`${objet}\n\n${corps}`);
      toast.success("Résumé copié", "Collez-le dans votre messagerie ou WhatsApp.");
    } catch {
      toast.error("Copie impossible", "Sélectionnez le texte et copiez-le manuellement.");
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="lg"
      title="Envoyer le rapport par e-mail"
      description="Le message s'ouvre dans votre messagerie. Joignez-y le PDF téléchargé."
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Fermer
          </Button>
          <Button type="button" variant="secondary" icon={<Copy />} onClick={copier}>
            Copier le texte
          </Button>
          <Button type="button" icon={<Mail />} onClick={ouvrirMessagerie}>
            Ouvrir la messagerie
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <ol className="space-y-3 text-sm text-slate-700 dark:text-slate-300">
          <li className="flex flex-col gap-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
            <span>
              <span className="font-medium text-slate-900 dark:text-slate-100">1. Télécharger le PDF</span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                {pdfPret ? "Fichier enregistré dans vos téléchargements." : "Le fichier sera à joindre au message."}
              </span>
            </span>
            <Button
              type="button"
              variant={pdfPret ? "ghost" : "secondary"}
              size="sm"
              icon={<FileDown />}
              loading={telechargementEnCours}
              onClick={async () => setPdfPret((await onTelechargerPdf()) || pdfPret)}
            >
              {pdfPret ? "Télécharger à nouveau" : "Télécharger le PDF"}
            </Button>
          </li>
          <li className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
            <span className="font-medium text-slate-900 dark:text-slate-100">2. Vérifier le message</span>
          </li>
        </ol>
        <Input
          label="Destinataires"
          type="text"
          inputMode="email"
          autoComplete="email"
          value={destinataires}
          onChange={(e) => {
            setDestinataires(e.target.value);
            setErreur(undefined);
          }}
          placeholder="direction@exemple.bf, compta@exemple.bf"
          hint="Facultatif : séparez plusieurs adresses par une virgule."
          error={erreur}
        />
        <Input label="Objet" value={objet} onChange={(e) => setObjet(e.target.value)} />
        <Textarea label="Message" value={corps} onChange={(e) => setCorps(e.target.value)} rows={12} className="font-mono text-[13px]" />
      </div>
    </Modal>
  );
}
