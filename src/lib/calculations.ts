import type { AnalysisInput, AnalysisResult, ScoreBreakdown } from "../types";
import { analyseLocation, analyseMarket } from "./market";
import { validateAnalysis } from "./validation";

const clamp = (value: number, min = 0, max = 100) => Math.min(max, Math.max(min, value));

function yieldScore(value: number) {
  // V5.7.6: Marktbasierte Nettorendite-Skala. Zwischen den Fixpunkten
  // wird linear interpoliert; ab 5.0 % ist der Score auf 100 gedeckelt.
  const points: Array<[number, number]> = [
    [1.0, 10],
    [1.5, 20],
    [2.0, 35],
    [2.5, 50],
    [3.0, 65],
    [3.5, 80],
    [4.0, 90],
    [4.5, 97],
    [5.0, 100],
  ];

  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value < 1.0) return Math.round(value * 10);
  if (value >= 5.0) return 100;

  for (let i = 1; i < points.length; i += 1) {
    const [x2, y2] = points[i];
    const [x1, y1] = points[i - 1];
    if (value <= x2) {
      const t = (value - x1) / (x2 - x1);
      return Math.round(y1 + t * (y2 - y1));
    }
  }
  return 100;
}

function equityScore(value: number) {
  // V5.7.6: Eigenkapitalrendite-Skala. Zwischen den Fixpunkten wird
  // linear interpoliert; ab 10 % ist der Score auf 100 gedeckelt.
  const points: Array<[number, number]> = [
    [0, 0],
    [2, 20],
    [4, 40],
    [5, 50],
    [6, 60],
    [7, 70],
    [8, 80],
    [9, 90],
    [10, 100],
  ];

  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 10) return 100;

  for (let i = 1; i < points.length; i += 1) {
    const [x2, y2] = points[i];
    const [x1, y1] = points[i - 1];
    if (value <= x2) {
      const t = (value - x1) / (x2 - x1);
      return Math.round(y1 + t * (y2 - y1));
    }
  }
  return 100;
}

function objectQualityScore(input: AnalysisInput) {
  // V5.7.3: Objektqualität beantwortet ausschliesslich die Frage
  // "Wie gut ist das konkrete Objekt selbst?". Keine Lage-, Nachfrage-
  // oder Marktdaten fliessen in diesen Score ein.
  // Gewichtung: Substanz 40 %, Grundriss 20 %, Standard 15 %,
  // Ausstattung 10 %, Badezimmer 7 %, Parkierung 8 %.
  const currentYear = new Date().getFullYear();

  // Baujahr-Priorität: Nutzereingabe hat immer Vorrang. Nur wenn kein
  // Baujahr eingegeben wurde, darf das amtliche GWR/Open-Data-Baujahr
  // als Fallback für die Objektqualitätsberechnung verwendet werden.
  const openDataYear = Number(input.openDataLocation?.building?.constructionYear || 0);
  const effectiveYearBuilt = input.yearBuilt > 0 ? input.yearBuilt : openDataYear > 0 ? openDataYear : 0;

  // 1) Alter, Renovation & Zustand (40 %)
  const buildingAge = effectiveYearBuilt > 0 ? Math.max(0, currentYear - effectiveYearBuilt) : null;
  const buildingAgeScore = buildingAge === null ? 60
    : buildingAge <= 5 ? 100
    : buildingAge <= 15 ? 90
    : buildingAge <= 25 ? 78
    : buildingAge <= 35 ? 65
    : buildingAge <= 50 ? 50
    : 35;

  // Fehlende Renovationsangabe erzeugt weder Bonus noch pauschalen Malus:
  // sie übernimmt den altersbasierten Ausgangswert. Eine bekannte jüngere
  // Renovation kann die technische Substanz dagegen klar aufwerten.
  const renovationAge = input.renovatedYear > 0 ? Math.max(0, currentYear - input.renovatedYear) : null;
  const renovationScore = renovationAge === null ? buildingAgeScore
    : renovationAge <= 5 ? 100
    : renovationAge <= 10 ? 90
    : renovationAge <= 20 ? 75
    : renovationAge <= 30 ? 60
    : 45;

  const conditionScore = {
    sanierungsbeduerftig: 10,
    renovationsbeduerftig: 20,
    gepflegt: 75,
    modernisiert: 90,
    neuwertig: 100,
  }[input.condition];

  // Zustand ist der stärkste Einzelindikator, Baujahr und Renovation
  // liefern den technischen Kontext.
  const substanceScore = buildingAgeScore * 0.35 + renovationScore * 0.25 + conditionScore * 0.40;

  // 2) Grundriss & Flächeneffizienz (20 %)
  // Bewertet wird die sinnvolle Dimensionierung je Zimmerzahl. Mehr Fläche
  // ist nicht automatisch besser; deutliche Über- oder Unterdimensionierung
  // reduziert die funktionale Objektqualität.
  const rooms = Math.max(input.rooms || 0, 0.5);
  const targetRanges: Array<[number, number, number]> = [
    [1.0, 25, 40], [1.5, 30, 45], [2.0, 40, 55], [2.5, 55, 75],
    [3.0, 65, 85], [3.5, 70, 95], [4.0, 80, 105], [4.5, 90, 120],
    [5.0, 100, 135], [5.5, 115, 150], [6.0, 125, 170],
  ];
  const nearestRange = targetRanges.reduce((best, row) => Math.abs(row[0] - rooms) < Math.abs(best[0] - rooms) ? row : best, targetRanges[0]);
  const [, minArea, maxArea] = nearestRange;
  const area = Math.max(0, input.livingArea || 0);
  let layoutScore = 60;
  if (area > 0) {
    if (area >= minArea && area <= maxArea) layoutScore = 95;
    else if (area < minArea) {
      const deviation = (minArea - area) / minArea;
      layoutScore = deviation <= 0.10 ? 82 : deviation <= 0.20 ? 68 : 50;
    } else {
      const deviation = (area - maxArea) / maxArea;
      layoutScore = deviation <= 0.15 ? 82 : deviation <= 0.30 ? 65 : 50;
    }
  }

  // 3) Ausbaustandard (15 %)
  const standardScore = { einfach: 40, durchschnittlich: 65, gehoben: 85, luxus: 100 }[input.quality];

  // 4) Ausstattung (10 %): Komfort bleibt bewusst gedeckelt und kann eine
  // schwache Bausubstanz nicht überkompensieren.
  const features = new Set((Array.isArray(input.features) ? input.features : []).map((item) => item.toLowerCase()));
  const has = (...terms: string[]) => [...features].some((x) => terms.some((term) => x.includes(term)));
  let equipmentPoints = 20;
  if (has('balkon', 'terrasse', 'garten')) equipmentPoints += 20;
  if (has('lift')) equipmentPoints += 15;
  if (has('keller', 'reduit')) equipmentPoints += 10;
  if (has('waschmaschine')) equipmentPoints += 10;
  if (has('tumbler')) equipmentPoints += 7;
  if (has('minergie', 'energie')) equipmentPoints += 12;
  if (has('aussicht')) equipmentPoints += 4;
  if (has('whirlpool', 'pool', 'sauna')) equipmentPoints += 4;
  const equipmentScore = clamp(equipmentPoints);

  // 5) Badezimmer (7 %): relative Funktionalität zur Zimmerzahl.
  const bathrooms = Math.max(0, input.bathrooms || 0);
  let bathroomScore = 25;
  if (rooms <= 2.5) bathroomScore = bathrooms >= 1 ? 90 : 25;
  else if (rooms <= 3.5) bathroomScore = bathrooms >= 2 ? 100 : bathrooms === 1 ? 70 : 20;
  else if (rooms <= 4.5) bathroomScore = bathrooms >= 2 ? 100 : bathrooms === 1 ? 65 : 20;
  else bathroomScore = bathrooms >= 2 ? 100 : bathrooms === 1 ? 50 : 15;

  // 6) Parkierung (8 %): reine Objekteigenschaft. Solange HomeIQ nicht
  // zwischen Aussenparkplatz und Garage unterscheidet: 0 / 1 / >=2.
  const parkingScore = input.parkingSpaces >= 2 ? 100 : input.parkingSpaces === 1 ? 80 : 30;

  return Math.round(clamp(
    substanceScore * 0.40 +
    layoutScore * 0.20 +
    standardScore * 0.15 +
    equipmentScore * 0.10 +
    bathroomScore * 0.07 +
    parkingScore * 0.08
  ));
}

function marketabilityScore(input: AnalysisInput) {
  // V5.7.5: Marktfähigkeit = Marktgängigkeit des konkreten Wohnsegments.
  // Bewusst getrennt von Objektqualität (Substanz/Ausstattung) und Lagequalität.
  // Keine Doppelgewichtung von Balkon, Parkplatz, Keller, Zustand, ÖV, Leerstand etc.

  const roomSegmentScore = (rooms: number) => {
    if (rooms === 3.5) return 100;
    if (rooms === 2.5) return 95;
    if (rooms === 4.5) return 90;
    if (rooms === 1.5) return 80;
    if (rooms === 5.5) return 75;
    if (rooms === 1) return 65;
    if (rooms >= 6) return 60;
    // Zwischenwerte / ungewöhnliche Eingaben konservativ interpolieren.
    if (rooms > 2.5 && rooms < 4.5) return 95;
    if (rooms > 1.5 && rooms < 5.5) return 85;
    return 60;
  };

  const targetArea = (rooms: number): [number, number] => {
    if (rooms <= 1.5) return [35, 55];
    if (rooms <= 2.5) return [50, 75];
    if (rooms <= 3.5) return [70, 95];
    if (rooms <= 4.5) return [90, 120];
    if (rooms <= 5.5) return [115, 150];
    return [Math.max(130, rooms * 22), Math.max(170, rooms * 30)];
  };

  const areaFitScore = (rooms: number, area: number) => {
    if (!rooms || !area) return 60;
    const [min, max] = targetArea(rooms);
    if (area >= min && area <= max) return 100;

    // V5.7.5: symmetrische, progressive Flächenpassung.
    // Zu kleine und zu grosse Wohnungen werden bei gleicher relativer
    // Abweichung von ihrem Zimmersegment identisch bewertet.
    const deviation = area < min ? (min - area) / min : (area - max) / max;
    if (deviation <= 0.10) return 85;
    if (deviation <= 0.25) return 70;
    if (deviation <= 0.40) return 50;
    if (deviation <= 0.60) return 25;
    return 10;
  };

  const extremeAreaMismatch = (rooms: number, area: number) => {
    if (!rooms || !area) return false;
    const [min, max] = targetArea(rooms);
    const deviation = area < min ? (min - area) / min : area > max ? (area - max) / max : 0;
    return deviation > 0.40;
  };

  const floorScore = (floor: string) => {
    const value = (floor || "").toLowerCase();
    if (value.includes("attika") || value.includes("ph") || value.includes("penthouse")) return 95;
    if (value.includes("dach")) return 80;
    if (value === "eg" || value.includes("erdgeschoss")) return 85;
    if (value.includes("1.") || value.includes("2.") || value.includes("3.")) return 100;
    // Falls später höhere Etagen ergänzt werden: mit Lift wäre die Zugänglichkeit
    // separat zu beurteilen. Unbekannte Stockwerke werden neutral behandelt.
    return 85;
  };

  const typeScore = input.propertyType === "wohnung"
    ? 100
    : input.propertyType === "mfh"
      ? 85
      : 80; // EFH, Doppelhaus und Reihenhaus

  // Beim MFH wird die Marktgängigkeit aus dem Wohnungsmix abgeleitet. Dadurch
  // profitieren marktgängige 2.5–4.5-Zimmer-Einheiten, ohne Ausstattung/Lage doppelt zu zählen.
  if (input.propertyType === "mfh" && input.rentalUnits.length) {
    const totalArea = input.rentalUnits.reduce((sum, unit) => sum + Math.max(unit.livingArea, 0), 0);
    const weighted = (selector: (unit: AnalysisInput["rentalUnits"][number]) => number) => {
      if (totalArea <= 0) return input.rentalUnits.reduce((sum, unit) => sum + selector(unit), 0) / input.rentalUnits.length;
      return input.rentalUnits.reduce((sum, unit) => sum + selector(unit) * Math.max(unit.livingArea, 0), 0) / totalArea;
    };
    const rooms = weighted((unit) => roomSegmentScore(unit.rooms));
    const area = weighted((unit) => areaFitScore(unit.rooms, unit.livingArea));
    const floors = weighted((unit) => floorScore(unit.floor));
    const rawScore = clamp(rooms * 0.35 + area * 0.30 + typeScore * 0.20 + floors * 0.15);
    const hasExtremeMismatch = input.rentalUnits.some((unit) => extremeAreaMismatch(unit.rooms, unit.livingArea));
    return Math.round(hasExtremeMismatch ? Math.min(rawScore, 60) : rawScore);
  }

  const rooms = roomSegmentScore(input.rooms);
  const area = areaFitScore(input.rooms, input.livingArea);
  const floor = floorScore(input.floor);
  const rawScore = clamp(rooms * 0.35 + area * 0.30 + typeScore * 0.20 + floor * 0.15);

  // Plausibilitätsdeckel für extreme Zimmer-/Flächen-Kombinationen.
  // Die Faktor-Gewichtungen 35/30/20/15 bleiben unverändert.
  return Math.round(extremeAreaMismatch(input.rooms, input.livingArea) ? Math.min(rawScore, 60) : rawScore);
}

export function calculateAnalysis(input: AnalysisInput): AnalysisResult {
  const locationAnalysis = analyseLocation(input);
  const marketAnalysis = analyseMarket(input, locationAnalysis);
  const totalInvestment = input.purchasePrice + input.ancillaryCosts;
  const mortgage = Math.max(totalInvestment - input.equity, 0);
  const monthlyRent = input.propertyType === "mfh" && input.rentalUnits.length
    ? input.rentalUnits.reduce((sum, unit) => sum + unit.currentMonthlyRent + (unit.parkingMonthlyRent || 0), 0)
    : input.monthlyRent + (input.parkingMonthlyRent || 0);
  const annualRent = monthlyRent * 12;
  // Bruttorendite als klassische Vergleichskennzahl auf den Kaufpreis.
  const grossYield = input.purchasePrice > 0 ? (annualRent / input.purchasePrice) * 100 : 0;
  const netIncomeBeforeFinancing = annualRent - input.annualOperatingCosts - input.annualMaintenance;
  // Konservative Nettorendite auf dem effektiv gebundenen Gesamtinvestment.
  const netYield = totalInvestment > 0 ? (netIncomeBeforeFinancing / totalInvestment) * 100 : 0;
  const annualInterest = mortgage * input.interestRate / 100;
  const annualAmortization = mortgage * input.amortizationRate / 100;
  const annualCashflow = netIncomeBeforeFinancing - annualInterest - annualAmortization;
  const monthlyCashflow = annualCashflow / 12;
  // Eigenkapitalrendite: Nettoertrag nach Finanzierungskosten, Amortisation ist
  // Vermögensumschichtung und wird nicht als Aufwand abgezogen.
  const annualEquityIncome = netIncomeBeforeFinancing - annualInterest;
  const equityReturn = input.equity > 0 ? annualEquityIncome / input.equity * 100 : 0;
  // Cash-on-Cash bleibt als Liquiditätskennzahl nach Zins und Amortisation sichtbar.
  const cashOnCashReturn = input.equity > 0 ? annualCashflow / input.equity * 100 : 0;
  // Belehnung bezieht sich auf den Kaufpreis/Objektwert, nicht auf Erwerbsnebenkosten.
  const ltv = input.purchasePrice > 0 ? mortgage / input.purchasePrice * 100 : 0;
  const totalArea = input.propertyType === "mfh" && input.rentalUnits.length
    ? input.rentalUnits.reduce((sum, unit) => sum + unit.livingArea, 0)
    : input.livingArea;
  const pricePerSqm = totalArea > 0 ? input.purchasePrice / totalArea : 0;

  const scoreBreakdown: ScoreBreakdown = {
    netYield: Math.round(yieldScore(netYield)),
    equityReturn: Math.round(equityScore(equityReturn)),
    location: locationAnalysis.score,
    objectQuality: objectQualityScore(input),
    marketability: marketabilityScore(input),
  };
  const score = Math.round(
    scoreBreakdown.netYield * 0.35 +
    scoreBreakdown.equityReturn * 0.20 +
    scoreBreakdown.location * 0.25 +
    scoreBreakdown.objectQuality * 0.12 +
    scoreBreakdown.marketability * 0.08
  );

  const marketPriceOkay = marketAnalysis.marketValueAvailable && marketAnalysis.priceDifferencePercent > -8;
  const validationErrors = validateAnalysis(input);
  // The score retains its existing weights. Only the strongest recommendation
  // is gated by liquidity, financing risk and documented location/market evidence.
  const evidence = input.openDataLocation?.evidence;
  const vacancyKnown = typeof evidence?.vacancyRate === "number" && Number.isFinite(evidence.vacancyRate) && evidence.vacancyRate >= 0 && evidence.vacancyRate <= 100;
  const locationOkay = locationAnalysis.dataCoverage >= 70 && vacancyKnown && evidence!.vacancyRate! <= 2;
  const purchaseRecommendationOkay = validationErrors.length === 0 && marketPriceOkay && locationOkay &&
    monthlyCashflow > 0 && ltv <= 75 && input.equity > 0;
  // 5-stufige Kaufempfehlung. Eine direkte Kaufempfehlung setzt neben
  // einem HomeIQ Score von mindestens 80 weiterhin mindestens 3.4 %
  // Nettorendite sowie eine unauffällige Preisprüfung voraus.
  const recommendation = validationErrors.length ? "Kauf aktuell nicht empfohlen" : score >= 80 && netYield >= 3.4 && purchaseRecommendationOkay
    ? "Kauf empfehlenswert"
    : score >= 65
      ? "Kauf interessant – Details prüfen"
      : score >= 50
        ? "Kauf neutral – Chancen und Risiken abwägen"
        : score >= 35
          ? "Kauf aktuell eher nicht empfohlen"
          : "Kauf aktuell nicht empfohlen";
  // V5.8.2: Score-Badge und Gesamtbewertung verwenden dieselbe
  // 5-stufige Kaufempfehlung wie der Hero-Badge.
  const rating = recommendation;

  const positives: string[] = [];
  const negatives: string[] = [];
  if (netYield >= 4) positives.push(`Attraktive Nettorendite (${netYield.toFixed(1)} %)`);
  else if (netYield >= 3.3) positives.push(`Solide Nettorendite (${netYield.toFixed(1)} %)`);
  else negatives.push(`Tiefe Nettorendite (${netYield.toFixed(1)} %)`);
  if (equityReturn >= 8) positives.push(`Starke Eigenkapitalrendite (${equityReturn.toFixed(1)} %)`);
  else if (equityReturn < 4) negatives.push(`Schwache Eigenkapitalrendite (${equityReturn.toFixed(1)} %)`);
  if (monthlyCashflow > 500) positives.push("Deutlich positiver monatlicher Cashflow");
  else if (monthlyCashflow < 0) negatives.push("Negativer monatlicher Cashflow");
  if (locationAnalysis.score >= 75) positives.push(locationAnalysis.rating);
  else if (locationAnalysis.score < 50) negatives.push(locationAnalysis.rating);
  if (marketAnalysis.marketValueAvailable && marketAnalysis.priceDifferencePercent >= 8) positives.push("Kaufpreis unter geschätztem Marktwert");
  else if (marketAnalysis.marketValueAvailable && marketAnalysis.priceDifferencePercent <= -8) negatives.push("Kaufpreis über geschätztem Marktwert");
  if (marketAnalysis.marketRentAvailable && marketAnalysis.rentDifferencePercent <= -6) positives.push("Erkennbares Marktmietpotenzial");
  else if (marketAnalysis.marketRentAvailable && marketAnalysis.rentDifferencePercent >= 6) negatives.push("Aktuelle Miete über geschätztem Marktniveau");
  if (!marketAnalysis.marketValueAvailable) negatives.push("Marktwertprüfung nicht verfügbar");
  if (locationAnalysis.dataCoverage < 70 || !vacancyKnown) negatives.push("Lagedaten unvollständig – Bewertung eingeschränkt");
  if (vacancyKnown && evidence!.vacancyRate! > 2) negatives.push("Erhöhtes Leerstandsrisiko");
  if (ltv > 75) negatives.push("Belehnung über 75 % – Finanzierung prüfen");
  if (validationErrors.length) negatives.push("Ungültige Eingaben – " + validationErrors.join(" "));

  if (scoreBreakdown.objectQuality < 50) negatives.push("Erhöhter Sanierungs- oder Unterhaltsbedarf möglich");
  if (scoreBreakdown.marketability < 50) negatives.push("Eingeschränkte Marktgängigkeit des Objektsegments");

  return { input, totalInvestment, mortgage, annualRent, grossYield, netYield, annualInterest, annualAmortization, annualCashflow, monthlyCashflow, cashOnCashReturn, equityReturn, ltv, pricePerSqm, score, scoreBreakdown, rating, recommendation, positives: validationErrors.length ? [] : positives, negatives, locationAnalysis, marketAnalysis };
}
