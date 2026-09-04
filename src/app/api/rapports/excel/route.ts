import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import ExcelJS from "exceljs";
import type { Prisma } from "@prisma/client";

const MOIS_COURTS = ["Jan", "Fév", "Mar", "Avr", "Mai", "Juin", "Juil", "Aoû", "Sep", "Oct", "Nov", "Déc"];

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const mois = searchParams.get("mois");
    const anneeStr = searchParams.get("annee") || String(new Date().getFullYear());
    const annee = parseInt(anneeStr);
    const camionIdsRaw = searchParams.get("camionIds");
    const camionIds = camionIdsRaw ? camionIdsRaw.split(",").map(Number).filter((n) => !isNaN(n)) : [];
    const typesRaw = searchParams.get("types");
    const types = typesRaw ? typesRaw.split(",").map((t) => t.trim().toLowerCase()) : ["carburant", "maintenance"];
    const inclureCarburant = types.includes("carburant");
    const inclureMaintenance = types.includes("maintenance");

    const dateFilter: Prisma.DateTimeFilter = {};
    if (mois) {
      const m = parseInt(mois);
      dateFilter.gte = new Date(annee, m - 1, 1);
      dateFilter.lt = new Date(annee, m, 1);
    } else {
      dateFilter.gte = new Date(annee, 0, 1);
      dateFilter.lt = new Date(annee + 1, 0, 1);
    }

    const camionFilter = camionIds.length > 0 ? { id: { in: camionIds } } : {};

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "FleetGuardian";
    workbook.lastModifiedBy = "FleetGuardian";
    workbook.created = new Date();
    workbook.modified = new Date();

    const borderStyle: Partial<ExcelJS.Borders> = {
      top: { style: "thin", color: { argb: "FFE2E8F0" } },
      left: { style: "thin", color: { argb: "FFE2E8F0" } },
      bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
      right: { style: "thin", color: { argb: "FFE2E8F0" } },
    };

    const headerFill: ExcelJS.Fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF0F172A" },
    };

    const headerFont: Partial<ExcelJS.Font> = {
      name: "Segoe UI",
      size: 11,
      bold: true,
      color: { argb: "FFFFFFFF" },
    };

    const zebraFill: ExcelJS.Fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFF8FAFC" },
    };

    // -------------------------------------------------------------
    // SHEET 1 : Synthèse Flotte
    // -------------------------------------------------------------
    const sheetSynthese = workbook.addWorksheet("Synthèse Flotte");
    sheetSynthese.views = [{ showGridLines: true }];

    const camions = await prisma.camion.findMany({
      where: camionFilter,
      include: {
        chauffeur: true,
        reparations: {
          where: { date: dateFilter },
        },
        carburants: {
          include: {
            mouvements: {
              where: { dateOperation: dateFilter },
            },
          },
        },
        voyages: {
          where: { dateDebut: dateFilter },
          orderBy: { dateDebut: "desc" },
        },
      },
    });

    const moisLabel = mois
      ? `${["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"][parseInt(mois) - 1]} ${annee}`
      : `Année ${annee}`;

    sheetSynthese.mergeCells("A2:I2");
    const titleCell = sheetSynthese.getCell("A2");
    titleCell.value = `RAPPORT D'EXPLOITATION FLOTTE - ${moisLabel.toUpperCase()}`;
    titleCell.font = { name: "Segoe UI", size: 16, bold: true, color: { argb: "FF1E3A8A" } };
    titleCell.alignment = { horizontal: "center", vertical: "middle" };
    sheetSynthese.getRow(2).height = 40;

    sheetSynthese.getCell("A3").value = `Généré le : ${new Date().toLocaleDateString("fr-FR")} à ${new Date().toLocaleTimeString("fr-FR")}`;
    sheetSynthese.getCell("A3").font = { name: "Segoe UI", size: 9, italic: true, color: { argb: "FF64748B" } };

    const tableHeaders = [
      "Immatriculation",
      "Chauffeur",
      "Kilométrage",
      "Voyages",
      "Litres achetés",
      "L consommés (voyages)",
      "L/100km",
      "Carburant (F)",
      "Maintenance (F)",
      "Exploitation (F)",
      "Dotation Annuelle (F)",
      "Budget Consommé (F)",
    ];

    const startRow = 6;
    const headerRow = sheetSynthese.getRow(startRow);
    headerRow.height = 28;

    tableHeaders.forEach((header, index) => {
      const cell = headerRow.getCell(index + 1);
      cell.value = header;
      cell.fill = headerFill;
      cell.font = headerFont;
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      cell.border = borderStyle;
    });

    let currentRow = startRow + 1;
    let sumCarburant = 0;
    let sumLitres = 0;
    let sumMaintenance = 0;
    let sumExploitation = 0;
    let sumBudgetConsomme = 0;

    for (const camion of camions) {
      const row = sheetSynthese.getRow(currentRow);
      row.height = 22;

      let totalCarburant = 0;
      let totalLitres = 0;
      for (const dossier of camion.carburants) {
        for (const m of dossier.mouvements) {
          totalCarburant += m.montant;
          totalLitres += m.litres || 0;
        }
      }

      const totalMaintenance = camion.reparations.reduce((sum, r) => sum + r.cout, 0);
      const totalExploitation = totalCarburant + totalMaintenance;

      // Consommation réelle issue des voyages clôturés
      let litresConsommes = 0;
      let kmParcourus = 0;
      for (const v of camion.voyages) {
        litresConsommes += v.litresConsommes || 0;
        const km = (v.kilometrageArrivee ?? 0) - v.kilometrageDepart;
        if (km > 0) kmParcourus += km;
      }
      const consoMoyenne =
        kmParcourus > 0 && litresConsommes > 0
          ? Math.round((litresConsommes / kmParcourus) * 1000) / 10
          : null;

      const budgetConsomme = totalCarburant + totalMaintenance;

      const chauffeurNom = camion.chauffeur
        ? `${camion.chauffeur.prenom || ""} ${camion.chauffeur.nom}`
        : "Non assigné";

      row.getCell(1).value = camion.immatriculation;
      row.getCell(2).value = chauffeurNom;
      row.getCell(3).value = camion.kilometrageActuel;
      row.getCell(4).value = camion.voyages.length;
      row.getCell(5).value = totalLitres;
      row.getCell(6).value = litresConsommes;
      row.getCell(7).value = consoMoyenne ?? "-";
      row.getCell(8).value = totalCarburant;
      row.getCell(9).value = totalMaintenance;
      row.getCell(10).value = totalExploitation;
      row.getCell(11).value = camion.dotationAnnuelle || 0;
      row.getCell(12).value = budgetConsomme;

      row.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
      row.getCell(2).alignment = { horizontal: "left", vertical: "middle" };
      row.getCell(3).alignment = { horizontal: "right", vertical: "middle" };
      row.getCell(3).numFmt = '#,##0" km"';
      row.getCell(4).alignment = { horizontal: "center", vertical: "middle" };
      row.getCell(5).alignment = { horizontal: "right", vertical: "middle" };
      row.getCell(5).numFmt = '#,##0.0" L"';
      row.getCell(6).alignment = { horizontal: "right", vertical: "middle" };
      row.getCell(6).numFmt = '#,##0.0" L"';
      row.getCell(7).alignment = { horizontal: "center", vertical: "middle" };
      row.getCell(8).alignment = { horizontal: "right", vertical: "middle" };
      row.getCell(8).numFmt = '#,##0" F"';
      row.getCell(9).alignment = { horizontal: "right", vertical: "middle" };
      row.getCell(9).numFmt = '#,##0" F"';
      row.getCell(10).alignment = { horizontal: "right", vertical: "middle" };
      row.getCell(10).numFmt = '#,##0" F"';
      row.getCell(11).alignment = { horizontal: "right", vertical: "middle" };
      row.getCell(11).numFmt = '#,##0" F"';
      row.getCell(12).alignment = { horizontal: "right", vertical: "middle" };
      row.getCell(12).numFmt = '#,##0" F"';

      for (let c = 1; c <= 12; c++) {
        const cell = row.getCell(c);
        cell.border = borderStyle;
        cell.font = { name: "Segoe UI", size: 10 };
        if (currentRow % 2 === 0) {
          cell.fill = zebraFill;
        }
      }

      sumCarburant += totalCarburant;
      sumLitres += totalLitres;
      sumMaintenance += totalMaintenance;
      sumExploitation += totalExploitation;
      sumBudgetConsomme += budgetConsomme;
      currentRow++;
    }

    const totalRow = sheetSynthese.getRow(currentRow);
    totalRow.height = 26;
    totalRow.getCell(1).value = "TOTAL FLOTTE";
    totalRow.getCell(1).font = { name: "Segoe UI", size: 10, bold: true };
    totalRow.getCell(1).alignment = { horizontal: "left", vertical: "middle" };
    totalRow.getCell(4).value = camions.reduce((s, c) => s + c.voyages.length, 0);
    totalRow.getCell(4).alignment = { horizontal: "center", vertical: "middle" };
    totalRow.getCell(5).value = sumLitres;
    totalRow.getCell(5).numFmt = '#,##0.0" L"';
    totalRow.getCell(8).value = sumCarburant;
    totalRow.getCell(8).numFmt = '#,##0" F"';
    totalRow.getCell(9).value = sumMaintenance;
    totalRow.getCell(9).numFmt = '#,##0" F"';
    totalRow.getCell(10).value = sumExploitation;
    totalRow.getCell(10).numFmt = '#,##0" F"';
    totalRow.getCell(12).value = sumBudgetConsomme;
    totalRow.getCell(12).numFmt = '#,##0" F"';

    for (let c = 1; c <= 12; c++) {
      const cell = totalRow.getCell(c);
      cell.border = borderStyle;
      cell.font = { name: "Segoe UI", size: 10, bold: true };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
    }

    sheetSynthese.columns.forEach((col) => {
      let maxLen = 0;
      col.eachCell!((cell) => {
        if (Number(cell.row) > 4 && cell.value) {
          const len = String(cell.value).length;
          if (len > maxLen) maxLen = len;
        }
      });
      col.width = Math.max(maxLen + 4, 12);
    });

    // -------------------------------------------------------------
    // SHEET 2 : Détails Carburant
    // -------------------------------------------------------------
    if (inclureCarburant) {
      const sheetCarburant = workbook.addWorksheet("Détails Carburant");
      sheetCarburant.views = [{ showGridLines: true }];

      const carbHeaders = [
        "Date",
        "Type Opération",
        "Montant (F)",
        "Commentaire",
        "N° Voyage",
        "Camion",
        "Chauffeur",
      ];

      const carbHeaderRow = sheetCarburant.getRow(1);
      carbHeaderRow.height = 28;
      carbHeaders.forEach((h, idx) => {
        const cell = carbHeaderRow.getCell(idx + 1);
        cell.value = h;
        cell.fill = headerFill;
        cell.font = headerFont;
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.border = borderStyle;
      });

      const whereCarb: Prisma.MouvementCarburantWhereInput = { dateOperation: dateFilter };
      if (camionIds.length > 0) {
        whereCarb.carburant = { camionId: { in: camionIds } };
      }

      const mouvementsRaw = await prisma.mouvementCarburant.findMany({
        where: whereCarb,
        orderBy: { dateOperation: "desc" },
        include: {
          carburant: {
            include: {
              camion: true,
              chauffeur: true,
              voyage: true,
            },
          },
        },
      });

      let carbRowIdx = 2;
      mouvementsRaw.forEach((m) => {
        const row = sheetCarburant.getRow(carbRowIdx);
        row.height = 20;

        const typesMap: Record<string, string> = {
          COMPLEMENT: "Complément",
          DEPENSE: "Dépense / Plein",
          AJUSTEMENT: "Ajustement",
          PREVISION: "Prévision",
        };

        const c = m.carburant;

        row.getCell(1).value = m.dateOperation;
        row.getCell(2).value = typesMap[m.typeOperation] || m.typeOperation;
        row.getCell(3).value = m.montant;
        row.getCell(4).value = m.commentaire || "-";
        row.getCell(5).value = c.voyage?.numeroVoyage || "-";
        row.getCell(6).value = c.camion?.immatriculation || "-";
        row.getCell(7).value = c.chauffeur ? `${c.chauffeur.prenom || ""} ${c.chauffeur.nom}` : "Non assigné";

        row.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
        row.getCell(1).numFmt = "yyyy-mm-dd hh:mm";
        row.getCell(2).alignment = { horizontal: "center", vertical: "middle" };
        row.getCell(3).alignment = { horizontal: "right", vertical: "middle" };
        row.getCell(3).numFmt = '#,##0" F"';
        row.getCell(4).alignment = { horizontal: "left", vertical: "middle" };
        row.getCell(5).alignment = { horizontal: "center", vertical: "middle" };
        row.getCell(6).alignment = { horizontal: "center", vertical: "middle" };
        row.getCell(7).alignment = { horizontal: "left", vertical: "middle" };

        for (let col = 1; col <= 7; col++) {
          const cell = row.getCell(col);
          cell.border = borderStyle;
          cell.font = { name: "Segoe UI", size: 10 };
          if (carbRowIdx % 2 === 0) {
            cell.fill = zebraFill;
          }
        }

        carbRowIdx++;
      });

      sheetCarburant.columns.forEach((col) => {
        let maxLen = 0;
        col.eachCell!((cell) => {
          if (cell.value) {
            const len = String(cell.value).length;
            if (len > maxLen) maxLen = len;
          }
        });
        col.width = Math.max(maxLen + 4, 12);
      });
    }

    // -------------------------------------------------------------
    // SHEET 3 : Maintenance & Réparations
    // -------------------------------------------------------------
    if (inclureMaintenance) {
      const sheetMaintenance = workbook.addWorksheet("Maintenance & Réparations");
      sheetMaintenance.views = [{ showGridLines: true }];

      const maintHeaders = [
        "Référence",
        "Camion",
        "Type",
        "Date Intervention",
        "Garage",
        "Description",
        "Coût Main d'Œuvre (F)",
        "Coût Total (F)",
      ];

      const maintHeaderRow = sheetMaintenance.getRow(1);
      maintHeaderRow.height = 28;
      maintHeaders.forEach((h, idx) => {
        const cell = maintHeaderRow.getCell(idx + 1);
        cell.value = h;
        cell.fill = headerFill;
        cell.font = headerFont;
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.border = borderStyle;
      });

      const whereRep: Prisma.ReparationWhereInput = { date: dateFilter };
      if (camionIds.length > 0) {
        whereRep.camionId = { in: camionIds };
      }

      const reparationsRaw = await prisma.reparation.findMany({
        where: whereRep,
        orderBy: { date: "desc" },
      });

      const repCamionIds = [...new Set(reparationsRaw.map((r) => r.camionId))];
      const camionsRep = repCamionIds.length > 0
        ? await prisma.camion.findMany({ where: { id: { in: repCamionIds } } })
        : [];
      const camionMapRep = new Map(camionsRep.map((c) => [c.id, c]));

      let maintRowIdx = 2;
      reparationsRaw.forEach((r) => {
        const row = sheetMaintenance.getRow(maintRowIdx);
        row.height = 20;
        const camion = camionMapRep.get(r.camionId);

        row.getCell(1).value = r.reference || `REP-${r.id.toString().padStart(4, "0")}`;
        row.getCell(2).value = camion?.immatriculation || "-";
        row.getCell(3).value = r.type;
        row.getCell(4).value = r.date;
        row.getCell(5).value = r.garage;
        row.getCell(6).value = r.description;
        row.getCell(7).value = r.mainOeuvreCout || 0;
        row.getCell(8).value = r.cout;

        row.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
        row.getCell(2).alignment = { horizontal: "center", vertical: "middle" };
        row.getCell(3).alignment = { horizontal: "center", vertical: "middle" };
        row.getCell(4).alignment = { horizontal: "center", vertical: "middle" };
        row.getCell(4).numFmt = "yyyy-mm-dd";
        row.getCell(5).alignment = { horizontal: "left", vertical: "middle" };
        row.getCell(6).alignment = { horizontal: "left", vertical: "middle" };
        row.getCell(7).alignment = { horizontal: "right", vertical: "middle" };
        row.getCell(7).numFmt = '#,##0" F"';
        row.getCell(8).alignment = { horizontal: "right", vertical: "middle" };
        row.getCell(8).numFmt = '#,##0" F"';

        for (let col = 1; col <= 8; col++) {
          const cell = row.getCell(col);
          cell.border = borderStyle;
          cell.font = { name: "Segoe UI", size: 10 };
          if (maintRowIdx % 2 === 0) {
            cell.fill = zebraFill;
          }
        }

        maintRowIdx++;
      });

      sheetMaintenance.columns.forEach((col) => {
        let maxLen = 0;
        col.eachCell!((cell) => {
          if (cell.value) {
            const len = String(cell.value).length;
            if (len > maxLen) maxLen = len;
          }
        });
        col.width = Math.max(maxLen + 4, 12);
      });
    }

    // -------------------------------------------------------------
    // SHEET 4 : Voyages & Carburant (consommation réelle)
    // -------------------------------------------------------------
    const sheetVoyages = workbook.addWorksheet("Voyages & Carburant");
    sheetVoyages.views = [{ showGridLines: true }];

    const voyHeaders = [
      "N° Voyage",
      "Camion",
      "Chauffeur",
      "Destination",
      "Date début",
      "Date fin",
      "Statut",
      "Type carburant",
      "Litres consommés",
      "Péages (F)",
      "Autres frais (F)",
      "Coût réel (F)",
      "Budget prévu (F)",
      "Écart (F)",
    ];

    const voyHeaderRow = sheetVoyages.getRow(1);
    voyHeaderRow.height = 28;
    voyHeaders.forEach((h, idx) => {
      const cell = voyHeaderRow.getCell(idx + 1);
      cell.value = h;
      cell.fill = headerFill;
      cell.font = headerFont;
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      cell.border = borderStyle;
    });

    const whereVoyage: Prisma.VoyageWhereInput = { dateDebut: dateFilter };
    if (camionIds.length > 0) {
      whereVoyage.camionId = { in: camionIds };
    }

    const voyagesRaw = await prisma.voyage.findMany({
      where: whereVoyage,
      orderBy: { dateDebut: "desc" },
      include: { camion: true, chauffeur: true },
    });

    let voyRowIdx = 2;
    let totPrev = 0;
    let totReel = 0;
    let totConsommes = 0;

    voyagesRaw.forEach((v) => {
      const row = sheetVoyages.getRow(voyRowIdx);
      row.height = 20;

      const coutReel = v.coutCarburantReel ?? null;
      const ecart = coutReel !== null ? coutReel - v.montantPrevisionCarburant : null;
      if (coutReel !== null) totReel += coutReel;
      totPrev += v.montantPrevisionCarburant;
      totConsommes += v.litresConsommes || 0;

      row.getCell(1).value = v.numeroVoyage;
      row.getCell(2).value = v.camion?.immatriculation || "-";
      row.getCell(3).value = v.chauffeur ? `${v.chauffeur.prenom || ""} ${v.chauffeur.nom}`.trim() : "Non assigné";
      row.getCell(4).value = v.destination;
      row.getCell(5).value = v.dateDebut;
      row.getCell(6).value = v.dateFin || "-";
      row.getCell(7).value = v.statut === "TERMINE" ? "Clôturé" : "En cours";
      row.getCell(8).value = v.typeCarburant || "-";
      row.getCell(9).value = v.litresConsommes ?? "-";
      row.getCell(10).value = v.coutPeages || 0;
      row.getCell(11).value = v.autresCouts || 0;
      row.getCell(12).value = coutReel ?? "-";
      row.getCell(13).value = v.montantPrevisionCarburant;
      row.getCell(14).value = ecart !== null ? ecart : "-";

      row.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
      row.getCell(2).alignment = { horizontal: "center", vertical: "middle" };
      row.getCell(3).alignment = { horizontal: "left", vertical: "middle" };
      row.getCell(5).alignment = { horizontal: "center", vertical: "middle" };
      row.getCell(5).numFmt = "yyyy-mm-dd";
      row.getCell(6).alignment = { horizontal: "center", vertical: "middle" };
      if (v.dateFin) row.getCell(6).numFmt = "yyyy-mm-dd";
      row.getCell(7).alignment = { horizontal: "center", vertical: "middle" };
      row.getCell(8).alignment = { horizontal: "center", vertical: "middle" };
      [9, 10, 11, 12].forEach((c) => {
        row.getCell(c).alignment = { horizontal: "right", vertical: "middle" };
        if (row.getCell(c).value !== "-" && typeof row.getCell(c).value === "number") {
          row.getCell(c).numFmt = c === 9 ? '#,##0.0" L"' : '#,##0" F"';
        }
      });
      [13, 14].forEach((c) => {
        row.getCell(c).alignment = { horizontal: "right", vertical: "middle" };
        if (row.getCell(c).value !== "-") {
          row.getCell(c).numFmt = '#,##0" F"';
        }
      });
      if (ecart !== null && ecart > 0) {
        row.getCell(14).font = { name: "Segoe UI", size: 10, color: { argb: "FFDC2626" } };
      } else if (ecart !== null && ecart <= 0) {
        row.getCell(14).font = { name: "Segoe UI", size: 10, color: { argb: "FF16A34A" } };
      }

      for (let col = 1; col <= 14; col++) {
        const cell = row.getCell(col);
        cell.border = borderStyle;
        if (!cell.font || cell.font.size !== 10 || !cell.font.name) {
          cell.font = { name: "Segoe UI", size: 10 };
        }
        if (voyRowIdx % 2 === 0) {
          cell.fill = zebraFill;
        }
      }

      voyRowIdx++;
    });

    // Ligne de totaux
    const voyTotalRow = sheetVoyages.getRow(voyRowIdx);
    voyTotalRow.height = 24;
    voyTotalRow.getCell(1).value = "TOTAUX";
    voyTotalRow.getCell(1).font = { name: "Segoe UI", size: 10, bold: true };
    voyTotalRow.getCell(12).value = totConsommes;
    voyTotalRow.getCell(12).numFmt = '#,##0.0" L"';
    voyTotalRow.getCell(13).value = totReel;
    voyTotalRow.getCell(13).numFmt = '#,##0" F"';
    voyTotalRow.getCell(14).value = totPrev;
    voyTotalRow.getCell(14).numFmt = '#,##0" F"';
    voyTotalRow.getCell(15).value = totReel - totPrev;
    voyTotalRow.getCell(15).numFmt = '#,##0" F"';
    for (let col = 1; col <= 15; col++) {
      const cell = voyTotalRow.getCell(col);
      cell.border = borderStyle;
      cell.font = { name: "Segoe UI", size: 10, bold: true };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
    }

    sheetVoyages.columns.forEach((col) => {
      let maxLen = 8;
      col.eachCell!((cell) => {
        if (cell.value && String(cell.value).length > maxLen) {
          maxLen = String(cell.value).length;
        }
      });
      col.width = Math.min(Math.max(maxLen + 4, 12), 30);
    });

    // -------------------------------------------------------------
    // SHEET 5 : Évolution mensuelle
    // -------------------------------------------------------------
    const sheetEvol = workbook.addWorksheet("Évolution Mensuelle");
    sheetEvol.views = [{ showGridLines: false }];

    sheetEvol.mergeCells("A1:F1");
    const evolTitle = sheetEvol.getCell("A1");
    evolTitle.value = `DÉPENSES MENSUELLES ${annee} — CARBURANT vs MAINTENANCE`;
    evolTitle.font = { name: "Segoe UI", size: 13, bold: true, color: { argb: "FF1E3A8A" } };
    evolTitle.alignment = { horizontal: "center", vertical: "middle" };
    sheetEvol.getRow(1).height = 30;

    const evolHeaders = ["Mois", "Carburant (F)", "Maintenance (F)", "Total (F)", "Litres achetés", "Visualisation"];
    const evolHeaderRow = sheetEvol.getRow(3);
    evolHeaderRow.height = 26;
    evolHeaders.forEach((h, idx) => {
      const cell = evolHeaderRow.getCell(idx + 1);
      cell.value = h;
      cell.fill = headerFill;
      cell.font = headerFont;
      cell.alignment = { horizontal: "center", vertical: "middle" };
      cell.border = borderStyle;
    });

    const carbParMois: number[] = Array(12).fill(0);
    const litresParMois: number[] = Array(12).fill(0);
    const maintParMois: number[] = Array(12).fill(0);

    camions.forEach((camion) => {
      camion.carburants.forEach((dossier) => {
        dossier.mouvements.forEach((m) => {
          if (m.dateOperation.getFullYear() === annee) {
            const moisM = m.dateOperation.getMonth();
            carbParMois[moisM] += m.montant;
            litresParMois[moisM] += m.litres || 0;
          }
        });
      });
      camion.reparations.forEach((r) => {
        if (r.date.getFullYear() === annee) {
          maintParMois[r.date.getMonth()] += r.cout;
        }
      });
    });

    const maxTotal = Math.max(
      1,
      ...carbParMois.map((c, i) => c + maintParMois[i])
    );

    MOIS_COURTS.forEach((label, i) => {
      const rowIdx = i + 4;
      const row = sheetEvol.getRow(rowIdx);
      row.height = 20;
      const totalMois = carbParMois[i] + maintParMois[i];
      row.getCell(1).value = `${label} ${annee}`;
      row.getCell(2).value = Math.round(carbParMois[i]);
      row.getCell(3).value = Math.round(maintParMois[i]);
      row.getCell(4).value = Math.round(totalMois);
      row.getCell(5).value = Math.round(litresParMois[i] * 10) / 10;
      [2, 3, 4].forEach((c) => {
        row.getCell(c).numFmt = '#,##0" F"';
        row.getCell(c).alignment = { horizontal: "right", vertical: "middle" };
      });
      row.getCell(5).numFmt = '#,##0.0" L"';
      row.getCell(5).alignment = { horizontal: "right", vertical: "middle" };

      // Barre de visualisation proportionnelle (caractères blocs)
      const nbBlocs = totalMois > 0 ? Math.max(1, Math.round((totalMois / maxTotal) * 20)) : 0;
      row.getCell(6).value = "\u2588".repeat(nbBlocs);
      row.getCell(6).alignment = { horizontal: "left", vertical: "middle" };

      for (let col = 1; col <= 6; col++) {
        const cell = row.getCell(col);
        cell.border = borderStyle;
        cell.font =
          col === 6
            ? { name: "Segoe UI", size: 10, bold: true, color: { argb: "FF0EA5E9" } }
            : { name: "Segoe UI", size: 10 };
      }
    });

    sheetEvol.columns.forEach((col, idx) => {
      col.width = idx === 0 ? 14 : 16;
    });

    const buffer = await workbook.xlsx.writeBuffer();

    return new NextResponse(buffer as ArrayBuffer, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="Rapport_Flotte_${annee}.xlsx"`,
      },
    });
  } catch (error) {
    console.error("Erreur génération Excel:", error);
    return NextResponse.json({ error: "Erreur lors de la génération du fichier Excel" }, { status: 500 });
  }
}
