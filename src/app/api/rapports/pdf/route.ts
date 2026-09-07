import { NextRequest, NextResponse } from "next/server";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import fs from "fs";
import path from "path";

const MOIS_LABELS_LONGS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];

const ARDOISE: [number, number, number] = [15, 23, 42];
const BLEU: [number, number, number] = [14, 116, 189];
const GRIS_TEXTE: [number, number, number] = [51, 65, 85];
const GRIS_FAIBLE: [number, number, number] = [100, 116, 139];
const SLATE_900: [number, number, number] = [30, 41, 59];
const ROUGE: [number, number, number] = [185, 28, 28];
const VERT: [number, number, number] = [21, 128, 61];
const BORD: [number, number, number] = [203, 213, 225];

// Format ASCII simple (point comme separateur de milliers) : jsPDF/helvetica ne
// dispose pas du glyphe espace-fine-insecable utilise par toLocaleString("fr-FR").
const fmt = (n: number) => {
  const neg = n < 0;
  const digits = Math.round(Math.abs(n)).toString();
  const withSeparators = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return neg ? `-${withSeparators}` : withSeparators;
};

interface EvolutionMois {
  name: string;
  Carburant: number;
  Maintenance: number;
}
interface ComparatifCamion {
  immatriculation: string;
  chauffeurNom: string;
  kilometrage: number;
  carburant: number;
  litres: number;
  litresConsommes: number;
  kmParcourus: number;
  nbVoyages: number;
  reparation: number;
  coutTotal: number;
  consoMoyenne: number;
  dotationAnnuelle: number;
  budgetConsomme: number;
}
interface FrequenceCarburant {
  name: string;
  pleins: number;
  litres: number;
  montant: number;
}
interface FrequenceMaintenance {
  name: string;
  interventions: number;
  montant: number;
}

type DocWithTable = jsPDF & { lastAutoTable: { finalY: number } };

// Chargement du logo en cache (une seule lecture par process).
let logoDataUrl: string | null = null;
try {
  const candidates = ["logo-small.png", "logo.png"];
  for (const file of candidates) {
    const logoPath = path.join(process.cwd(), "public", file);
    if (fs.existsSync(logoPath)) {
      const b64 = fs.readFileSync(logoPath).toString("base64");
      logoDataUrl = `data:image/png;base64,${b64}`;
      break;
    }
  }
} catch {
  // logo indisponible : on continue sans
}

/** En-tête institutionnel répété sur chaque page (logo + titre + référence) */
function dessinerEntete(
  doc: jsPDF,
  pageW: number,
  hauteur: number,
  titre: string,
  reference: string,
  periodeLongue: string
) {
  if (logoDataUrl) {
    try {
      const largeurLogo = 20;
      const hLogo = Math.round((largeurLogo * 2) / 3);
      doc.addImage(logoDataUrl, "PNG", 14, hauteur / 2 - hLogo / 2 - 2, largeurLogo, hLogo);
    } catch {
      // logo non lisible : on ignore
    }
  }

  const textX = logoDataUrl ? 38 : 14;
  doc.setTextColor(...ARDOISE);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12.5);
  doc.text(titre, textX, hauteur / 2 - 4);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...GRIS_FAIBLE);
  doc.text(`${reference}  —  ${periodeLongue}`, textX, hauteur / 2 + 2.5);

  doc.setFontSize(7);
  doc.text("FleetGuardian — Direction Exploitation", pageW - 14, hauteur / 2 - 4, { align: "right" });

  doc.setDrawColor(...BORD);
  doc.setLineWidth(0.4);
  doc.line(14, hauteur, pageW - 14, hauteur);
}

/** Pied de page institutionnel avec pagination */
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

/** Titre de section numéroté, style rapport (pas de bandeau coloré) */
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

/** Écrit un paragraphe justifié et retourne le y final */
function ecrireParagraphe(doc: jsPDF, texte: string, x: number, y: number, largeurMax: number, interligne = 4.6): number {
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.3);
  doc.setTextColor(...GRIS_TEXTE);
  const lignes = doc.splitTextToSize(texte, largeurMax);
  doc.text(lignes, x, y);
  return y + lignes.length * interligne;
}

/** Compose la synthèse rédigée de la période, à partir des données réelles */
function composerSynthese(data: PdfData, periodeLongue: string, showCarburant: boolean, showMaintenance: boolean): string {
  const phrases: string[] = [];

  phrases.push(
    `Sur la période « ${periodeLongue} », le périmètre analysé couvre ${data.totalCamions} véhicule(s), dont ${data.camionsEnService} en service. Les charges d'exploitation cumulées s'établissent à ${fmt(data.coutTotalExploitation)} F CFA.`
  );

  if (showCarburant && showMaintenance) {
    const partCarb = data.coutTotalExploitation > 0 ? Math.round((data.coutCarburant / data.coutTotalExploitation) * 100) : 0;
    phrases.push(
      `Le carburant représente ${fmt(data.coutCarburant)} F CFA (${partCarb} % des charges) et la maintenance ${fmt(data.coutReparations)} F CFA (${100 - partCarb} % des charges).`
    );
  } else if (showCarburant) {
    phrases.push(`Les dépenses de carburant sur la période s'élèvent à ${fmt(data.coutCarburant)} F CFA (rapport filtré sur le poste carburant).`);
  } else if (showMaintenance) {
    phrases.push(`Les dépenses de maintenance sur la période s'élèvent à ${fmt(data.coutReparations)} F CFA (rapport filtré sur le poste maintenance).`);
  }

  const referenceBudget = data.budgetGlobal > 0 ? data.budgetGlobal : data.dotationTotale || 0;
  if (referenceBudget > 0) {
    const taux = Math.round((data.budgetConsommeGlobal / referenceBudget) * 100);
    if (taux >= 100) {
      phrases.push(
        `Le budget alloué de ${fmt(referenceBudget)} F CFA est dépassé : ${fmt(data.budgetConsommeGlobal)} F CFA ont été consommés, soit un taux d'utilisation de ${taux} %. Une revue budgétaire est recommandée.`
      );
    } else {
      phrases.push(
        `Le budget alloué de ${fmt(referenceBudget)} F CFA affiche un taux de consommation de ${taux} % (${fmt(data.budgetConsommeGlobal)} F CFA engagés, ${fmt(Math.max(0, referenceBudget - data.budgetConsommeGlobal))} F CFA restants).`
      );
    }
  }

  if (data.statsVoyages && data.statsVoyages.nombre > 0) {
    const s = data.statsVoyages;
    phrases.push(
      `${s.nombre} voyage(s) ont été enregistrés sur la période, dont ${s.nombreTermines} clôturé(s). La consommation réelle relevée sur les voyages clôturés s'établit à ${fmt(s.litresConsommesTotal)} litres, pour ${fmt(s.litresAchetesTotal)} litres achetés sur la période.`
    );
  }

  if (showMaintenance) {
    phrases.push(
      data.nbAlertesMaintenance > 0
        ? `${data.nbAlertesMaintenance} intervention(s) de maintenance planifiée(s) sont actuellement en retard et nécessitent une action prioritaire.`
        : `Aucune maintenance planifiée n'est en retard sur le périmètre analysé.`
    );
  }

  const vehiculesDepassement = (data.budgetParVehicule || []).filter((v) => v.dotation > 0 && v.consomme > v.dotation);
  if (vehiculesDepassement.length > 0) {
    const noms = vehiculesDepassement.slice(0, 4).map((v) => v.immatriculation).join(", ");
    phrases.push(
      `${vehiculesDepassement.length} véhicule(s) dépassent leur dotation budgétaire annuelle individuelle : ${noms}${vehiculesDepassement.length > 4 ? ", entre autres" : ""}.`
    );
  }

  return phrases.join(" ");
}

type PdfData = {
  error?: string;
  coutCarburant: number;
  coutReparations: number;
  coutTotalExploitation: number;
  totalCamions: number;
  camionsEnService: number;
  nbAlertesMaintenance: number;
  evolutionMensuelle: EvolutionMois[];
  comparatifCamions: ComparatifCamion[];
  frequenceCarburant: FrequenceCarburant[];
  frequenceMaintenance: FrequenceMaintenance[];
  budgetGlobal: number;
  budgetConsommeGlobal: number;
  budgetRestantGlobal: number;
  dotationTotale?: number;
  budgetParVehicule?: { immatriculation: string; dotation: number; consomme: number }[];
  statsVoyages?: {
    nombre: number;
    nombreTermines: number;
    litresAchetesTotal: number;
    litresConsommesTotal: number;
    budgetPrevisionTotal: number;
    coutReelTotal: number;
  };
};

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const mois = searchParams.get("mois");
    const annee = searchParams.get("annee") || String(new Date().getFullYear());
    const camionIds = searchParams.get("camionIds") || "";
    const typesRaw = searchParams.get("types");
    const types = typesRaw ? typesRaw.split(",") : ["carburant", "maintenance"];
    const showCarburant = types.includes("carburant");
    const showMaintenance = types.includes("maintenance");

    const query = new URLSearchParams();
    if (mois) query.append("mois", mois);
    query.append("annee", annee);
    if (camionIds) query.append("camionIds", camionIds);
    if (typesRaw) query.append("types", typesRaw);

    const baseUrl = request.nextUrl.origin;
    const rapportRes = await fetch(`${baseUrl}/api/rapports?${query.toString()}`);
    const data: PdfData = await rapportRes.json();

    if (data.error) {
      return NextResponse.json({ error: String(data.error) }, { status: 500 });
    }

    const periodeLongue = mois
      ? `${MOIS_LABELS_LONGS[parseInt(mois) - 1]} ${annee}`
      : `Année ${annee}`;
    const nomPeriode = mois ? `${annee}-${String(mois).padStart(2, "0")}` : annee;
    const reference = `REF. FG-${annee}${mois ? String(mois).padStart(2, "0") : "00"}-${String(Date.now()).slice(-5)}`;

    const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    const pageW = 210;
    const MARGIN = 14;
    const LARGEUR_UTILE = pageW - MARGIN * 2;
    const HAUTEUR_ENTETE = 26;

    const perimetre = camionIds
      ? `${data.comparatifCamions.length} véhicule(s) sélectionné(s)`
      : `${data.totalCamions} véhicule(s) — flotte entière`;

    // ═════════════════════════════════════════════════════════
    // PAGE 1 — SYNTHÈSE ET ANALYSE
    // ═════════════════════════════════════════════════════════
    dessinerEntete(doc, pageW, HAUTEUR_ENTETE, "RAPPORT D'EXPLOITATION DE LA FLOTTE", reference, periodeLongue);

    let y = HAUTEUR_ENTETE + 14;

    // Bloc d'identification, style courrier administratif
    doc.setFontSize(8.5);
    doc.setTextColor(...GRIS_FAIBLE);
    doc.setFont("helvetica", "normal");
    doc.text(`Destinataire : Direction Générale`, MARGIN, y);
    doc.text(`Périmètre : ${perimetre}`, pageW - MARGIN, y, { align: "right" });
    y += 4.5;
    doc.text(`Objet : bilan d'exploitation et de consommation de la flotte de camions`, MARGIN, y);
    doc.text(`Édité le ${new Date().toLocaleDateString("fr-FR")}`, pageW - MARGIN, y, { align: "right" });
    y += 8;
    doc.setDrawColor(...BORD);
    doc.setLineWidth(0.3);
    doc.line(MARGIN, y, pageW - MARGIN, y);
    y += 8;

    // 1. Synthèse rédigée
    y = dessinerTitreSection(doc, "1", "Synthèse", MARGIN, y);
    const synthese = composerSynthese(data, periodeLongue, showCarburant, showMaintenance);
    y = ecrireParagraphe(doc, synthese, MARGIN, y, LARGEUR_UTILE) + 8;

    // 2. Tableau de synthèse financière (formel, pas de cartes colorées)
    y = dessinerTitreSection(doc, "2", "Synthèse financière", MARGIN, y);

    const lignesSynthese: string[][] = [["Charges d'exploitation totales", `${fmt(data.coutTotalExploitation)} F CFA`]];
    if (showCarburant) lignesSynthese.push(["Dont carburant", `${fmt(data.coutCarburant)} F CFA`]);
    if (showMaintenance) lignesSynthese.push(["Dont maintenance & réparations", `${fmt(data.coutReparations)} F CFA`]);
    if (data.statsVoyages) {
      lignesSynthese.push(["Litres achetés sur la période", `${fmt(data.statsVoyages.litresAchetesTotal)} L`]);
      lignesSynthese.push(["Litres consommés (voyages clôturés)", `${fmt(data.statsVoyages.litresConsommesTotal)} L`]);
    }
    const referenceBudget = data.budgetGlobal > 0 ? data.budgetGlobal : data.dotationTotale || 0;
    if (referenceBudget > 0) {
      const taux = Math.round((data.budgetConsommeGlobal / referenceBudget) * 100);
      lignesSynthese.push(["Budget alloué", `${fmt(referenceBudget)} F CFA`]);
      lignesSynthese.push(["Budget consommé", `${fmt(data.budgetConsommeGlobal)} F CFA  (${taux} %)`]);
      lignesSynthese.push(["Budget restant", `${fmt(Math.max(0, referenceBudget - data.budgetConsommeGlobal))} F CFA`]);
    }
    if (showMaintenance) {
      lignesSynthese.push(["Maintenances en retard", String(data.nbAlertesMaintenance)]);
    }

    autoTable(doc, {
      startY: y,
      theme: "grid",
      styles: { fontSize: 9, cellPadding: 3, textColor: SLATE_900, lineColor: BORD, lineWidth: 0.2 },
      head: [["Indicateur", "Valeur"]],
      headStyles: { fillColor: false, textColor: ARDOISE, fontStyle: "bold", fontSize: 8.5, lineWidth: 0.3, lineColor: BORD },
      columnStyles: { 0: { cellWidth: 110 }, 1: { halign: "right", fontStyle: "bold" } },
      body: lignesSynthese,
      margin: { left: MARGIN, right: MARGIN },
    });
    y = (doc as DocWithTable).lastAutoTable.finalY + 10;

    // 3. Évolution mensuelle (tableau, plus lisible et plus formel qu'un graphique)
    if (y > 210) { doc.addPage(); dessinerEntete(doc, pageW, HAUTEUR_ENTETE, "RAPPORT D'EXPLOITATION DE LA FLOTTE", reference, periodeLongue); y = HAUTEUR_ENTETE + 14; }
    y = dessinerTitreSection(doc, "3", "Évolution mensuelle des charges", MARGIN, y);

    autoTable(doc, {
      startY: y,
      theme: "striped",
      styles: { fontSize: 8, cellPadding: 2, textColor: SLATE_900 },
      headStyles: { fillColor: false, textColor: ARDOISE, fontStyle: "bold", fontSize: 8, lineWidth: 0.3, lineColor: BORD },
      head: [["Mois", ...(showCarburant ? ["Carburant (F)"] : []), ...(showMaintenance ? ["Maintenance (F)"] : []), "Total (F)"]],
      body: (data.evolutionMensuelle || []).map((m) => {
        const total = (showCarburant ? m.Carburant : 0) + (showMaintenance ? m.Maintenance : 0);
        return [
          m.name,
          ...(showCarburant ? [fmt(m.Carburant)] : []),
          ...(showMaintenance ? [fmt(m.Maintenance)] : []),
          fmt(total),
        ];
      }),
      columnStyles: { 0: { halign: "left" } },
      margin: { left: MARGIN, right: MARGIN },
      didParseCell: (hookData) => {
        if (hookData.section === "body" && hookData.column.index > 0) {
          hookData.cell.styles.halign = "right";
        }
      },
    });
    y = (doc as DocWithTable).lastAutoTable.finalY + 10;

    // ═════════════════════════════════════════════════════════
    // PAGE 2 — PERFORMANCE PAR VÉHICULE
    // ═════════════════════════════════════════════════════════
    doc.addPage();
    dessinerEntete(doc, pageW, HAUTEUR_ENTETE, "RAPPORT D'EXPLOITATION DE LA FLOTTE", reference, periodeLongue);
    let y2 = HAUTEUR_ENTETE + 14;

    y2 = dessinerTitreSection(doc, "4", "Performance par véhicule", MARGIN, y2);

    autoTable(doc, {
      startY: y2,
      head: [["Camion", "Chauffeur", "Km actuel", "Voyages", "L achetés", "L consommés", "L/100km", "Carburant (F)", "Maint. (F)", "Total (F)"]],
      body: (data.comparatifCamions || []).map((c) => [
        c.immatriculation,
        c.chauffeurNom,
        fmt(c.kilometrage),
        String(c.nbVoyages || 0),
        c.litres > 0 ? fmt(c.litres) : "—",
        c.litresConsommes > 0 ? fmt(c.litresConsommes) : "—",
        c.consoMoyenne > 0 ? String(c.consoMoyenne) : "—",
        fmt(c.carburant),
        fmt(c.reparation),
        fmt(c.coutTotal),
      ]),
      theme: "striped",
      headStyles: { fillColor: false, textColor: ARDOISE, fontStyle: "bold", fontSize: 8, lineWidth: 0.3, lineColor: BORD },
      styles: { fontSize: 8.5, cellPadding: 2.2, textColor: SLATE_900 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        2: { halign: "right" },
        3: { halign: "center" },
        4: { halign: "right" },
        5: { halign: "right" },
        6: { halign: "center" },
        7: { halign: "right" },
        8: { halign: "right" },
        9: { halign: "right" },
      },
      margin: { left: MARGIN, right: MARGIN },
    });

    y2 = (doc as DocWithTable).lastAutoTable.finalY + 12;

    // Tableau budget par véhicule
    if ((data.budgetParVehicule || []).length > 0) {
      if (y2 > 230) { doc.addPage(); dessinerEntete(doc, pageW, HAUTEUR_ENTETE, "RAPPORT D'EXPLOITATION DE LA FLOTTE", reference, periodeLongue); y2 = HAUTEUR_ENTETE + 14; }
      y2 = dessinerTitreSection(doc, "5", "Budget par véhicule", MARGIN, y2);

      autoTable(doc, {
        startY: y2,
        head: [["Véhicule", "Dotation annuelle (F)", "Consommé (F)", "Restant (F)", "Taux"]],
        body: data.budgetParVehicule!.map((b) => [
          b.immatriculation,
          fmt(b.dotation),
          fmt(b.consomme),
          fmt(b.dotation - b.consomme),
          b.dotation > 0 ? `${Math.round((b.consomme / b.dotation) * 100)}%` : "—",
        ]),
        theme: "grid",
        headStyles: { fillColor: false, textColor: ARDOISE, fontStyle: "bold", fontSize: 8, lineWidth: 0.3, lineColor: BORD },
        styles: { fontSize: 8.5, cellPadding: 2.2, textColor: SLATE_900, lineColor: BORD, lineWidth: 0.2 },
        columnStyles: {
          1: { halign: "right" },
          2: { halign: "right" },
          3: { halign: "right" },
          4: { halign: "center", fontStyle: "bold" },
        },
        margin: { left: MARGIN, right: MARGIN },
        didParseCell: (hookData) => {
          if (hookData.section === "body" && hookData.column.index === 4) {
            const raw = hookData.cell.raw as string;
            const pct = parseInt(raw);
            if (!isNaN(pct)) {
              hookData.cell.styles.textColor = pct >= 100 ? ROUGE : pct >= 80 ? [180, 130, 20] : VERT;
            }
          }
        },
      });
    }

    // ═════════════════════════════════════════════════════════
    // PAGE 3 — FRÉQUENCE DES OPÉRATIONS
    // ═════════════════════════════════════════════════════════
    if (showCarburant || showMaintenance) {
      doc.addPage();
      dessinerEntete(doc, pageW, HAUTEUR_ENTETE, "RAPPORT D'EXPLOITATION DE LA FLOTTE", reference, periodeLongue);
      let y3 = HAUTEUR_ENTETE + 14;

      y3 = dessinerTitreSection(doc, "6", "Fréquence des opérations", MARGIN, y3);
      y3 = ecrireParagraphe(
        doc,
        `Ce tableau détaille, mois par mois, le nombre d'opérations enregistrées ${showCarburant && showMaintenance ? "d'approvisionnement en carburant et d'interventions de maintenance" : showCarburant ? "d'approvisionnement en carburant" : "d'interventions de maintenance"}, ainsi que les montants associés.`,
        MARGIN,
        y3,
        LARGEUR_UTILE
      ) + 6;

      if (showCarburant) {
        autoTable(doc, {
          startY: y3,
          head: [["Mois", "Approvisionnements", "Litres achetés", "Montant (F)"]],
          body: (data.frequenceCarburant || []).map((f) => [
            f.name,
            String(f.pleins),
            f.litres > 0 ? fmt(f.litres) : "—",
            f.montant > 0 ? fmt(f.montant) : "—",
          ]),
          theme: "grid",
          headStyles: { fillColor: false, textColor: BLEU, fontStyle: "bold", fontSize: 8, lineWidth: 0.3, lineColor: BORD },
          styles: { fontSize: 8, cellPadding: 1.8, textColor: SLATE_900, lineColor: BORD, lineWidth: 0.2 },
          columnStyles: { 1: { halign: "center" }, 2: { halign: "right" }, 3: { halign: "right" } },
          margin: { left: MARGIN, right: MARGIN },
        });
        y3 = (doc as DocWithTable).lastAutoTable.finalY + 10;
      }

      if (showMaintenance) {
        if (y3 > 250) { doc.addPage(); dessinerEntete(doc, pageW, HAUTEUR_ENTETE, "RAPPORT D'EXPLOITATION DE LA FLOTTE", reference, periodeLongue); y3 = HAUTEUR_ENTETE + 14; }
        doc.setFont("helvetica", "bold");
        doc.setFontSize(9.5);
        doc.setTextColor(...ARDOISE);
        doc.text("Interventions de maintenance par mois", MARGIN, y3);
        y3 += 5;

        autoTable(doc, {
          startY: y3,
          head: [["Mois", "Interventions", "Montant (F)"]],
          body: (data.frequenceMaintenance || []).map((f) => [
            f.name,
            String(f.interventions),
            f.montant > 0 ? fmt(f.montant) : "—",
          ]),
          theme: "grid",
          headStyles: { fillColor: false, textColor: ARDOISE, fontStyle: "bold", fontSize: 8, lineWidth: 0.3, lineColor: BORD },
          styles: { fontSize: 8, cellPadding: 1.8, textColor: SLATE_900, lineColor: BORD, lineWidth: 0.2 },
          columnStyles: { 1: { halign: "center" }, 2: { halign: "right" } },
          margin: { left: MARGIN, right: MARGIN },
        });
      }
    }

    // ═════════════════════════════════════════════════════════
    // SIGNATURE / VALIDATION
    // ═════════════════════════════════════════════════════════
    const nbPagesAvantSignature = doc.getNumberOfPages();
    doc.setPage(nbPagesAvantSignature);
    let ySig = (doc as DocWithTable).lastAutoTable ? (doc as DocWithTable).lastAutoTable.finalY + 16 : 250;
    if (ySig > 250) {
      doc.addPage();
      dessinerEntete(doc, pageW, HAUTEUR_ENTETE, "RAPPORT D'EXPLOITATION DE LA FLOTTE", reference, periodeLongue);
      ySig = HAUTEUR_ENTETE + 20;
    }
    doc.setDrawColor(...BORD);
    doc.setLineWidth(0.3);
    doc.rect(MARGIN, ySig, LARGEUR_UTILE / 2 - 3, 26);
    doc.rect(MARGIN + LARGEUR_UTILE / 2 + 3, ySig, LARGEUR_UTILE / 2 - 3, 26);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...SLATE_900);
    doc.text("Préparé par — Direction Exploitation", MARGIN + 3, ySig + 6);
    doc.text("Validé par — Direction Générale", MARGIN + LARGEUR_UTILE / 2 + 6, ySig + 6);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...GRIS_FAIBLE);
    doc.text("Nom & signature :", MARGIN + 3, ySig + 15);
    doc.text("Date :", MARGIN + 3, ySig + 21);
    doc.text("Nom & signature :", MARGIN + LARGEUR_UTILE / 2 + 6, ySig + 15);
    doc.text("Date :", MARGIN + LARGEUR_UTILE / 2 + 6, ySig + 21);

    // Pieds de page sur toutes les pages (numérotation réelle)
    const nbPages = doc.getNumberOfPages();
    for (let p = 1; p <= nbPages; p++) {
      doc.setPage(p);
      dessinerPied(doc, pageW, p, nbPages);
    }

    const pdfBuffer = Buffer.from(doc.output("arraybuffer"));

    return new NextResponse(pdfBuffer, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="Rapport_Flotte_${nomPeriode}.pdf"`,
      },
    });
  } catch (error) {
    console.error("Erreur GET /api/rapports/pdf:", error);
    return NextResponse.json({ error: "Erreur lors de la génération du PDF" }, { status: 500 });
  }
}
