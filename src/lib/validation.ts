import type { AnalysisInput } from "../types";

export function validateAnalysis(input: AnalysisInput): string[] {
  const errors: string[] = [];
  const nonnegative = (label: string, v: number) => {
    if (!Number.isFinite(v) || v < 0) errors.push(label + " muss eine gültige, nicht negative Zahl sein.");
  };
  const positive = (label: string, v: number) => {
    if (!Number.isFinite(v) || v <= 0) errors.push(label + " muss grösser als 0 sein.");
  };
  positive("Kaufpreis", input.purchasePrice);
  for (const [label, v] of [
    ["Kaufnebenkosten", input.ancillaryCosts], ["Eigenkapital", input.equity],
    ["Hypothekarzins", input.interestRate], ["Amortisation", input.amortizationRate],
    ["Betriebskosten", input.annualOperatingCosts], ["Unterhalt / Rückstellungen", input.annualMaintenance],
    ["Landfläche", input.landArea], ["Parkplätze", input.parkingSpaces], ["Badezimmer", input.bathrooms],
    ["Baujahr", input.yearBuilt], ["Renovationsjahr", input.renovatedYear],
  ] as [string, number][]) nonnegative(label, v);
  if (input.equity > input.purchasePrice + input.ancillaryCosts) errors.push("Eigenkapital darf die Gesamtinvestition nicht übersteigen.");
  if (input.interestRate > 100 || input.amortizationRate > 100) errors.push("Zins und Amortisation dürfen höchstens 100 % betragen.");
  if (input.propertyType === "mfh") {
    if (!input.rentalUnits.length) errors.push("Mindestens eine Wohneinheit erfassen.");
    for (const [index, unit] of input.rentalUnits.entries()) {
      const label = "Wohnung " + (index + 1);
      positive(label + " – Wohnfläche", unit.livingArea);
      positive(label + " – Zimmer", unit.rooms);
      nonnegative(label + " – Nettomiete", unit.currentMonthlyRent);
      nonnegative(label + " – Parkplatzmiete", unit.parkingMonthlyRent || 0);
      nonnegative(label + " – Mietbenchmark", unit.marketRentPerSqm || 0);
    }
  } else {
    positive("Wohnfläche", input.livingArea);
    positive("Zimmerzahl", input.rooms);
    nonnegative("Nettomiete", input.monthlyRent);
    nonnegative("Parkplatzmiete", input.parkingMonthlyRent || 0);
  }
  return errors;
}
