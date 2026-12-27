import type { AnalysisInput } from "../types";

export function withoutLocationData(form: AnalysisInput): AnalysisInput {
  return {
    ...form, openDataLocation: null, locationScore: 0,
    location: { publicTransportMinutes: 0, shoppingMinutes: 0, schoolMinutes: 0, motorwayMinutes: 0, noiseLevel: 50, municipalityDemand: 50, vacancyRisk: 50, microLocation: 50 }, regionalMarketPricePerSqm: 0,
    regionalMarketRentPerSqm: 0, marketDataRadiusKm: 0,
    rentalUnits: form.rentalUnits.map(unit => ({ ...unit, marketRentPerSqm: 0 })),
  };
}

