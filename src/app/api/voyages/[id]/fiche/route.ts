import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import fs from "fs";
import path from "path";

type DocWithTable = jsPDF & { lastAutoTable: { finalY: number } };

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

    const voyage = await prisma.voyage.findUnique({
      where: { id },
      include: {
        camion: true,
        chauffeur: true,
        carburant: {
          include: {
            mouvements: {
              orderBy: { dateOperation: "asc" },
              include: { recus: true },
            },
          },
        },
      },
    });

    if (!voyage) {
      return NextResponse.json({ error: "Voyage introuvable" }, { status: 404 });
    }

    // Récupérer les réparations éventuelles (panne en route)
    const reparations = await prisma.reparation.findMany({
      where: {
        camionId: voyage.camionId,
        date: voyage.dateFin ? { gte: new Date(voyage.dateDebut), lte: new Date(voyage.dateFin) } : undefined,
      },
      include: { piecesChangees: true },
    });

    // Récupérer les documents liés au voyage (reçus péage, etc.)
    const documents = await prisma.document.findMany({
      where: { entiteType: "VOYAGE", entiteId: id },
    });

    // Logo (version allégée privilégiée pour un PDF plus léger)
    let logoDataUrl: string | null = null;
    try {
      for (const file of ["logo-small.png", "logo.png"]) {
        const logoPath = path.join(process.cwd(), "public", file);
        if (fs.existsSync(logoPath)) {
          const b64 = fs.readFileSync(logoPath).toString("base64");
          logoDataUrl = `data:image/png;base64,${b64}`;
          break;
        }
      }
    } catch {
      // Logo non disponible, on continue sans
    }

    const fmtDate = (d?: Date | string | null) =>
      d ? new Date(d).toLocaleDateString("fr-FR") : "—";
    const fmtDateHeure = (d?: Date | string | null) =>
      d ? new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
    const fmtMontant = (m?: number | null) => `${Math.round(m || 0).toLocaleString("fr-FR")} F`;

    const distance =
      voyage.kilometrageArrivee != null
        ? voyage.kilometrageArrivee - voyage.kilometrageDepart
        : null;

    // Consommation
    const litresConsommes = voyage.litresConsommes ?? null;
    const coutCarburant = voyage.coutCarburantReel ?? 0;
    const coutPeages = voyage.coutPeages ?? 0;
    const autresCouts = voyage.autresCouts ?? 0;
    const totalReel = coutCarburant + coutPeages + autresCouts;
    const prevision = voyage.montantPrevisionCarburant ?? 0;
    const ecart = prevision > 0 ? totalReel - prevision : null;
    const consoMoyenne =
      distance && distance > 0 && litresConsommes && litresConsommes > 0
        ? Math.round((litresConsommes / distance) * 1000) / 10
        : null;

    const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" }) as DocWithTable;

    // ═══════════════════════════════════════
    // EN-TÊTE AVEC LOGO
    // ═══════════════════════════════════════
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 210, 38, "F");

    // Ligne décorative bleue
    doc.setFillColor(59, 130, 246);
    doc.rect(0, 38, 210, 2, "F");

    // Logo
    if (logoDataUrl) {
      try {
        // Logo au format 3:2 (largeur:hauteur)
        const largeurLogo = 20;
        const hLogo = Math.round((largeurLogo * 2) / 3);
        doc.addImage(logoDataUrl, "PNG", 14, 10 - hLogo / 2, largeurLogo, hLogo);
      } catch {
        // ignore logo error
      }
    }

    const textStartX = logoDataUrl ? 40 : 14;

    // Titre
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(18);
    doc.setFont("helvetica", "bold");
    doc.text("RAPPORT DE VOYAGE", textStartX, 15);

    // Sous-titre
    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.text(`N° ${voyage.numeroVoyage}`, textStartX, 22);

    // Infos droite
    doc.setFontSize(9);
    doc.text(`Destination : ${voyage.destination}`, textStartX, 28);
    doc.text(`Statut : ${voyage.statut === "CLOTURE" ? "Clôturé" : "En cours"}`, textStartX, 33);

    // Date édition à droite
    doc.setFontSize(8);
    doc.text(`Édité le ${new Date().toLocaleDateString("fr-FR")}`, 196, 15, { align: "right" });
    if (voyage.dateFin) {
      doc.text(`Clôturé le ${fmtDate(voyage.dateFin)}`, 196, 20, { align: "right" });
    }

    let y = 48;

    // ═══════════════════════════════════════
    // SECTION 1 : INFORMATIONS GÉNÉRALES
    // ═══════════════════════════════════════
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.text("1. Informations générales", 14, y);

    autoTable(doc, {
      startY: y + 3,
      theme: "grid",
      styles: { fontSize: 9, cellPadding: 3, textColor: [30, 41, 59] },
      headStyles: { fillColor: [14, 165, 233], textColor: 255, fontStyle: "bold" },
      head: [["Élément", "Détail"]],
      body: [
        ["Véhicule", `${voyage.camion?.immatriculation || "—"} (${voyage.camion?.marque || ""} ${voyage.camion?.modele || ""})`],
        ["Chauffeur", voyage.chauffeur ? `${voyage.chauffeur.nom} ${voyage.chauffeur.prenom || ""}`.trim() : "Non assigné"],
        ["Apprenti", voyage.camion?.apprentiId ? "Assigné (voir fiche véhicule)" : "Aucun"],
        ["Date de départ", fmtDateHeure(voyage.dateDebut)],
        ["Date d'arrivée", voyage.dateFin ? fmtDateHeure(voyage.dateFin) : "—"],
        ["Kilométrage départ", `${voyage.kilometrageDepart.toLocaleString("fr-FR")} km`],
        ["Kilométrage arrivée", voyage.kilometrageArrivee ? `${voyage.kilometrageArrivee.toLocaleString("fr-FR")} km` : "—"],
        ["Distance parcourue", distance != null ? `${distance.toLocaleString("fr-FR")} km` : "—"],
        ["Type de carburant", voyage.typeCarburant || "Non défini"],
      ],
    });

    y = doc.lastAutoTable.finalY + 10;

    // ═══════════════════════════════════════
    // SECTION 2 : CONSOMMATION CARBURANT
    // ═══════════════════════════════════════
    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.text("2. Consommation carburant", 14, y);

    autoTable(doc, {
      startY: y + 3,
      theme: "grid",
      styles: { fontSize: 9, cellPadding: 3, textColor: [30, 41, 59] },
      headStyles: { fillColor: [22, 163, 74], textColor: 255, fontStyle: "bold" },
      head: [["Poste", "Montant"]],
      body: [
        ["Budget prévisionnel", fmtMontant(prevision)],
        ["Coût carburant réel", fmtMontant(coutCarburant)],
        ["Litres consommés", litresConsommes != null ? `${litresConsommes.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} L` : "—"],
        ["Consommation moyenne", consoMoyenne != null ? `${consoMoyenne} L/100 km` : "—"],
        ["Écart budget / réel", ecart != null ? `${ecart >= 0 ? "+" : "−"}${fmtMontant(Math.abs(ecart))}` : "—"],
      ],
    });

    y = doc.lastAutoTable.finalY + 10;

    // ═══════════════════════════════════════
    // SECTION 3 : FRAIS DU VOYAGE
    // ═══════════════════════════════════════
    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.text("3. Frais du voyage", 14, y);

    const fraisRows = [
      ["Carburant", fmtMontant(coutCarburant)],
      ["Péages", fmtMontant(coutPeages)],
    ];
    if (autresCouts > 0) fraisRows.push(["Autres frais", fmtMontant(autresCouts)]);

    const reparationsVoyage = reparations.filter((r) => r.statut === "terminee");
    const coutReparations = reparationsVoyage.reduce((s, r) => s + r.cout, 0);
    if (coutReparations > 0) fraisRows.push(["Réparations (panne en route)", fmtMontant(coutReparations)]);

    const totalFrais = coutCarburant + coutPeages + autresCouts + coutReparations;
    fraisRows.push(["TOTAL RÉEL", fmtMontant(totalFrais)]);
    if (prevision > 0) {
      fraisRows.push(["Budget prévu", fmtMontant(prevision)]);
      fraisRows.push(["Écart", `${ecart != null ? (ecart >= 0 ? "+" : "−") + fmtMontant(Math.abs(ecart)) : "—"}`]);
    }

    autoTable(doc, {
      startY: y + 3,
      theme: "grid",
      styles: { fontSize: 9, cellPadding: 3, textColor: [30, 41, 59] },
      headStyles: { fillColor: [99, 102, 241], textColor: 255, fontStyle: "bold" },
      head: [["Poste", "Montant (F CFA)"]],
      body: fraisRows,
      didParseCell: (data) => {
        if (data.row.index === fraisRows.length - 3 || data.row.index === fraisRows.length - 1) {
          data.cell.styles.fontStyle = "bold";
        }
      },
    });

    y = doc.lastAutoTable.finalY + 10;

    // ═══════════════════════════════════════
    // SECTION 4 : RÉPARATIONS EN ROUTE
    // ═══════════════════════════════════════
    if (reparationsVoyage.length > 0) {
      if (y > 230) { doc.addPage(); y = 20; }

      doc.setFontSize(12);
      doc.setFont("helvetica", "bold");
      doc.text("4. Pannes & réparations en route", 14, y);

      for (const rep of reparationsVoyage) {
        y += 6;
        doc.setFontSize(9);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(190, 18, 60);
        doc.text(`${fmtDate(rep.date)} — ${rep.garage}`, 14, y);
        y += 5;
        doc.setFont("helvetica", "normal");
        doc.setTextColor(30, 41, 59);
        const descLines = doc.splitTextToSize(rep.description, 182);
        doc.text(descLines, 14, y);
        y += descLines.length * 4 + 2;

        if (rep.piecesChangees.length > 0) {
          autoTable(doc, {
            startY: y,
            theme: "striped",
            styles: { fontSize: 8, cellPadding: 2 },
            headStyles: { fillColor: [190, 18, 60], textColor: 255 },
            head: [["Pièce", "Qté", "Prix unitaire", "Total"]],
            body: rep.piecesChangees.map((p) => [
              p.nom,
              String(p.quantite),
              fmtMontant(p.prixUnitaire),
              fmtMontant(p.quantite * p.prixUnitaire),
            ]),
          });
          y = doc.lastAutoTable.finalY + 4;
        }
      }
    }

    // ═══════════════════════════════════════
    // SECTION 5 : DOCUMENTS & REÇUS
    // ═══════════════════════════════════════
    if (documents.length > 0) {
      if (y > 240) { doc.addPage(); y = 20; }

      doc.setFontSize(12);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(15, 23, 42);
      doc.text("5. Documents joints", 14, y);

      autoTable(doc, {
        startY: y + 3,
        theme: "striped",
        styles: { fontSize: 8, cellPadding: 2 },
        headStyles: { fillColor: [15, 23, 42], textColor: 255 },
        head: [["Nom", "Type", "Date"]],
        body: documents.map((d) => [d.nom, d.type, fmtDate(d.createdAt)]),
      });
      y = doc.lastAutoTable.finalY + 10;
    }

    // ═══════════════════════════════════════
    // SECTION 6 : OBSERVATIONS
    // ═══════════════════════════════════════
    const obs = [voyage.observations, voyage.notesRetour].filter(Boolean).join("\n\n");
    if (obs) {
      if (y > 230) { doc.addPage(); y = 20; }

      doc.setFontSize(12);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(15, 23, 42);
      doc.text("6. Observations", 14, y);

      doc.setFontSize(9);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(30, 41, 59);
      const lines = doc.splitTextToSize(obs, 182);
      doc.text(lines, 14, y + 6);
      y += 6 + lines.length * 4 + 10;
    }

    // ═══════════════════════════════════════
    // SIGNATURES
    // ═══════════════════════════════════════
    if (y > 235) { doc.addPage(); y = 30; }

    const sigY = Math.max(y + 10, 248);
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.3);

    // Cadre conducteur
    doc.rect(14, sigY, 80, 30);
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(30, 41, 59);
    doc.text("Le Conducteur", 54, sigY + 5, { align: "center" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text("Nom & signature :", 18, sigY + 13);
    doc.text("Date :", 18, sigY + 19);

    // Cadre direction
    doc.rect(116, sigY, 80, 30);
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.text("La Direction / Exploitation", 156, sigY + 5, { align: "center" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text("Nom & signature :", 120, sigY + 13);
    doc.text("Date :", 120, sigY + 19);

    // ═══════════════════════════════════════
    // PIED DE PAGE
    // ═══════════════════════════════════════
    const pageCount = doc.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFontSize(7);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `FleetGuardian — Rapport de voyage ${voyage.numeroVoyage} — Page ${i}/${pageCount} — Document généré automatiquement`,
        14,
        292
      );
      // Ligne de séparation footer
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.2);
      doc.line(14, 289, 196, 289);
    }

    const pdfBuffer = Buffer.from(doc.output("arraybuffer"));

    return new NextResponse(pdfBuffer, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="Rapport_Voyage_${voyage.numeroVoyage}.pdf"`,
      },
    });
  } catch (error) {
    console.error("Erreur GET /api/voyages/[id]/fiche:", error);
    return NextResponse.json(
      { error: "Erreur lors de la génération du rapport de voyage" },
      { status: 500 }
    );
  }
}
