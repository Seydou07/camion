import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import fs from "fs";
import path from "path";

type DocWithTable = jsPDF & { lastAutoTable: { finalY: number } };

const ARDOISE: [number, number, number] = [15, 23, 42];
const BLEU: [number, number, number] = [14, 116, 189];
const GRIS_FAIBLE: [number, number, number] = [100, 116, 139];
const SLATE_900: [number, number, number] = [30, 41, 59];
const BORD: [number, number, number] = [203, 213, 225];

// Format ASCII simple (point comme séparateur de milliers) : jsPDF/helvetica ne
// dispose pas du glyphe espace-fine-insécable utilisé par toLocaleString("fr-FR").
const fmt = (n: number) => {
  const neg = n < 0;
  const digits = Math.round(Math.abs(n)).toString();
  const withSeparators = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return neg ? `-${withSeparators}` : withSeparators;
};

const TYPES_LABELS: Record<string, string> = {
  PREVISION: "Prévision",
  COMPLEMENT: "Complément",
  DEPENSE: "Dépense",
  AJUSTEMENT: "Ajustement",
};

let logoDataUrl: string | null = null;
try {
  for (const file of ["logo-small.png", "logo.png"]) {
    const logoPath = path.join(process.cwd(), "public", file);
    if (fs.existsSync(logoPath)) {
      logoDataUrl = `data:image/png;base64,${fs.readFileSync(logoPath).toString("base64")}`;
      break;
    }
  }
} catch {
  // logo indisponible : on continue sans
}

function dessinerEntete(doc: jsPDF, pageW: number, hauteur: number, reference: string, sousTitre: string) {
  if (logoDataUrl) {
    try {
      const largeurLogo = 20;
      const hLogo = Math.round((largeurLogo * 2) / 3);
      doc.addImage(logoDataUrl, "PNG", 14, hauteur / 2 - hLogo / 2 - 2, largeurLogo, hLogo);
    } catch {
      // ignore
    }
  }
  const textX = logoDataUrl ? 38 : 14;
  doc.setTextColor(...ARDOISE);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12.5);
  doc.text("FICHE DOSSIER CARBURANT", textX, hauteur / 2 - 4);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...GRIS_FAIBLE);
  doc.text(`${reference}  —  ${sousTitre}`, textX, hauteur / 2 + 2.5);

  doc.setFontSize(7);
  doc.text("FleetGuardian — Direction Exploitation", pageW - 14, hauteur / 2 - 4, { align: "right" });

  doc.setDrawColor(...BORD);
  doc.setLineWidth(0.4);
  doc.line(14, hauteur, pageW - 14, hauteur);
}

function dessinerPied(doc: jsPDF, pageW: number, pageCourante: number, nbPages: number) {
  doc.setLineWidth(0.2);
  doc.setDrawColor(...BORD);
  doc.line(14, 285, pageW - 14, 285);
  doc.setFontSize(7);
  doc.setTextColor(...GRIS_FAIBLE);
  doc.setFont("helvetica", "italic");
  doc.text("Document confidentiel à usage interne — reproduction interdite sans autorisation", 14, 290.5);
  doc.setFont("helvetica", "normal");
  doc.text(`Page ${pageCourante} / ${nbPages}`, pageW - 14, 290.5, { align: "right" });
}

function dessinerTitreSection(doc: jsPDF, numero: string, titre: string, x: number, y: number): number {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11.5);
  doc.setTextColor(...ARDOISE);
  doc.text(`${numero}. ${titre}`, x, y);
  doc.setDrawColor(...BLEU);
  doc.setLineWidth(0.6);
  doc.line(x, y + 1.8, x + 26, y + 1.8);
  return y + 8;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: idParam } = await params;
    const id = parseInt(idParam);
    if (isNaN(id)) {
      return NextResponse.json({ error: "ID invalide" }, { status: 400 });
    }

    const dossier = await prisma.carburant.findUnique({
      where: { id },
      include: {
        voyage: true,
        camion: {
          select: {
            id: true,
            immatriculation: true,
            marque: true,
            modele: true,
            budgetConsomme: true,
            budgetRestant: true,
            dotationAnnuelle: true,
          },
        },
        chauffeur: { select: { id: true, nom: true, prenom: true } },
        mouvements: {
          orderBy: { dateOperation: "asc" },
          include: { recus: true },
        },
      },
    });

    if (!dossier) {
      return NextResponse.json({ error: "Dossier carburant introuvable" }, { status: 404 });
    }

    const fmtDate = (d?: Date | string | null) => (d ? new Date(d).toLocaleDateString("fr-FR") : "—");
    const fmtDateHeure = (d?: Date | string | null) =>
      d ? new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
    const fmtMontant = (m?: number | null) => `${fmt(m || 0)} F`;

    const totalPrevision = dossier.mouvements
      .filter((m) => m.typeOperation === "PREVISION")
      .reduce((s, m) => s + m.montant, 0);
    const totalDepenses = dossier.mouvements
      .filter((m) => m.typeOperation !== "PREVISION")
      .reduce((s, m) => s + m.montant, 0);
    const totalLitres = dossier.mouvements.reduce((s, m) => s + (m.litres || 0), 0);
    const ecart = totalPrevision > 0 ? totalDepenses - totalPrevision : null;

    const reference = `REF. CARB-${String(dossier.id).padStart(5, "0")}`;
    const sousTitre = `${dossier.camion?.immatriculation || "—"} — ${dossier.statut === "CLOTURE" ? "Clôturé" : "En cours"}`;

    const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    const pageW = 210;
    const MARGIN = 14;
    const HAUTEUR_ENTETE = 26;

    dessinerEntete(doc, pageW, HAUTEUR_ENTETE, reference, sousTitre);
    let y = HAUTEUR_ENTETE + 14;

    doc.setFontSize(8.5);
    doc.setTextColor(...GRIS_FAIBLE);
    doc.setFont("helvetica", "normal");
    doc.text(`Dossier ouvert le ${fmtDate(dossier.createdAt)}`, MARGIN, y);
    doc.text(`Édité le ${new Date().toLocaleDateString("fr-FR")}`, pageW - MARGIN, y, { align: "right" });
    y += 8;

    // 1. Informations générales
    y = dessinerTitreSection(doc, "1", "Informations générales", MARGIN, y);
    autoTable(doc, {
      startY: y,
      theme: "grid",
      styles: { fontSize: 9, cellPadding: 3, textColor: SLATE_900, lineColor: BORD, lineWidth: 0.2 },
      headStyles: { fillColor: false, textColor: ARDOISE, fontStyle: "bold", fontSize: 8.5, lineWidth: 0.3, lineColor: BORD },
      head: [["Élément", "Détail"]],
      columnStyles: { 0: { cellWidth: 55 } },
      body: [
        ["Véhicule", `${dossier.camion?.immatriculation || "—"} (${dossier.camion?.marque || ""} ${dossier.camion?.modele || ""})`.trim()],
        ["Chauffeur", dossier.chauffeur ? `${dossier.chauffeur.prenom || ""} ${dossier.chauffeur.nom}`.trim() : "Non assigné"],
        ["Voyage lié", dossier.voyage ? `${dossier.voyage.numeroVoyage} — ${dossier.voyage.destination}` : "Aucun (dossier libre)"],
        ["Statut", dossier.statut === "CLOTURE" ? "Clôturé" : "En cours"],
      ],
      margin: { left: MARGIN, right: MARGIN },
    });
    y = (doc as DocWithTable).lastAutoTable.finalY + 10;

    // 2. Synthèse financière
    y = dessinerTitreSection(doc, "2", "Synthèse financière", MARGIN, y);
    const lignesSynthese: string[][] = [
      ["Prévision initiale", fmtMontant(totalPrevision)],
      ["Total dépenses / compléments", fmtMontant(totalDepenses)],
      ["Litres cumulés", `${fmt(totalLitres)} L`],
    ];
    if (ecart !== null) {
      lignesSynthese.push(["Écart vs prévision", `${ecart >= 0 ? "+" : "-"}${fmtMontant(Math.abs(ecart))}`]);
    }
    if (dossier.camion?.dotationAnnuelle) {
      lignesSynthese.push(["Budget véhicule restant", fmtMontant(dossier.camion.budgetRestant)]);
    }
    autoTable(doc, {
      startY: y,
      theme: "grid",
      styles: { fontSize: 9, cellPadding: 3, textColor: SLATE_900, lineColor: BORD, lineWidth: 0.2 },
      headStyles: { fillColor: false, textColor: ARDOISE, fontStyle: "bold", fontSize: 8.5, lineWidth: 0.3, lineColor: BORD },
      head: [["Indicateur", "Valeur"]],
      columnStyles: { 0: { cellWidth: 90 }, 1: { halign: "right", fontStyle: "bold" } },
      body: lignesSynthese,
      margin: { left: MARGIN, right: MARGIN },
    });
    y = (doc as DocWithTable).lastAutoTable.finalY + 10;

    // 3. Mouvements
    if (y > 220) { doc.addPage(); dessinerEntete(doc, pageW, HAUTEUR_ENTETE, reference, sousTitre); y = HAUTEUR_ENTETE + 14; }
    y = dessinerTitreSection(doc, "3", "Mouvements du dossier", MARGIN, y);
    autoTable(doc, {
      startY: y,
      theme: "striped",
      styles: { fontSize: 7.5, cellPadding: 2, textColor: SLATE_900, overflow: "linebreak" },
      headStyles: { fillColor: false, textColor: ARDOISE, fontStyle: "bold", fontSize: 7.5, lineWidth: 0.3, lineColor: BORD },
      head: [["Date", "Type", "Station", "Litres", "Prix/L", "Montant", "Commentaire"]],
      body: dossier.mouvements.map((m) => [
        fmtDateHeure(m.dateOperation),
        TYPES_LABELS[m.typeOperation] || m.typeOperation,
        m.stationService || "—",
        m.litres ? `${fmt(m.litres)} L` : "—",
        m.prixLitre ? `${fmt(m.prixLitre)} F` : "—",
        fmtMontant(m.montant),
        m.commentaire || "—",
      ]),
      columnStyles: {
        0: { cellWidth: 26 },
        1: { cellWidth: 20 },
        2: { cellWidth: 24 },
        3: { cellWidth: 16, halign: "right" },
        4: { cellWidth: 16, halign: "right" },
        5: { cellWidth: 22, halign: "right" },
        6: { cellWidth: "auto" },
      },
      margin: { left: MARGIN, right: MARGIN },
    });
    y = (doc as DocWithTable).lastAutoTable.finalY + 10;

    // 4. Reçus joints
    const recus = dossier.mouvements.flatMap((m) => m.recus);
    if (recus.length > 0) {
      if (y > 240) { doc.addPage(); dessinerEntete(doc, pageW, HAUTEUR_ENTETE, reference, sousTitre); y = HAUTEUR_ENTETE + 14; }
      y = dessinerTitreSection(doc, "4", "Reçus joints", MARGIN, y);
      autoTable(doc, {
        startY: y,
        theme: "grid",
        styles: { fontSize: 8, cellPadding: 2, textColor: SLATE_900, lineColor: BORD, lineWidth: 0.2 },
        headStyles: { fillColor: false, textColor: BLEU, fontStyle: "bold", fontSize: 8, lineWidth: 0.3, lineColor: BORD },
        head: [["Fichier", "Montant reçu", "Date"]],
        columnStyles: { 1: { halign: "right" }, 2: { halign: "right" } },
        body: recus.map((r) => [r.nomFichier || "Reçu", fmtMontant(r.montantRecu), fmtDate(r.dateRecu)]),
        margin: { left: MARGIN, right: MARGIN },
      });
      y = (doc as DocWithTable).lastAutoTable.finalY + 10;
    }

    // Signature
    if (y > 245) { doc.addPage(); dessinerEntete(doc, pageW, HAUTEUR_ENTETE, reference, sousTitre); y = HAUTEUR_ENTETE + 14; }
    const sigY = Math.max(y + 8, 250);
    doc.setDrawColor(...BORD);
    doc.setLineWidth(0.3);
    doc.rect(MARGIN, sigY, 85, 26);
    doc.rect(MARGIN + 91, sigY, 85, 26);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...SLATE_900);
    doc.text("Chauffeur", MARGIN + 3, sigY + 6);
    doc.text("Responsable exploitation", MARGIN + 94, sigY + 6);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...GRIS_FAIBLE);
    doc.text("Nom & signature :", MARGIN + 3, sigY + 15);
    doc.text("Date :", MARGIN + 3, sigY + 21);
    doc.text("Nom & signature :", MARGIN + 94, sigY + 15);
    doc.text("Date :", MARGIN + 94, sigY + 21);

    const nbPages = doc.getNumberOfPages();
    for (let p = 1; p <= nbPages; p++) {
      doc.setPage(p);
      dessinerPied(doc, pageW, p, nbPages);
    }

    const pdfBuffer = Buffer.from(doc.output("arraybuffer"));
    return new NextResponse(pdfBuffer, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="Dossier_Carburant_${dossier.id}.pdf"`,
      },
    });
  } catch (error) {
    console.error("Erreur GET /api/carburant/[id]/fiche:", error);
    return NextResponse.json({ error: "Erreur lors de la génération de la fiche" }, { status: 500 });
  }
}
