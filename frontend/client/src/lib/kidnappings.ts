import type { TimelineDateRange } from "@/lib/timeline";

/**
 * Kidnapping/abduction victims by reporting police agency from FBI NIBRS (offense 100),
 * via /api/v1/crime/kidnappings.
 */
export const KIDNAPPINGS_LAYER_ID = "kidnappings";

export const KIDNAPPINGS_NOTE =
  "FBI NIBRS kidnapping/abduction victims by reporting police agency, one marker per agency per year. Includes family and custody abductions, not only stranger kidnappings. Agencies that didn't report to NIBRS have no marker. Use the timeline to pick the year.";

export type KidnappingAgency = {
  ori: string;
  name: string;
  type: string | null;
  state: string;
  county: string | null;
  latitude: number;
  longitude: number;
  coordinatesApproximate: boolean;
  population: number;
  victims: number;
  incidents: number;
  attemptedVictims: number;
  clearedIncidents: number;
  arrestIncidents: number;
  relationship: { family: number; partner: number; acquaintance: number; stranger: number; unknown: number };
  victimAge: { under18: number; adult: number; unknown: number };
  victimSex: { female: number; male: number; unknown: number };
  locations: Array<{ name: string; victims: number }>;
};

export type KidnappingStateCoverage = {
  filePublished: boolean;
  agencies: number;
  reportingAgencies: number;
  population: number;
  reportingPopulation: number;
  victims: number;
};

export type KidnappingsResponse = {
  success: boolean;
  source: string;
  sourceUrl: string;
  year: number;
  years: number[];
  coverage: Record<string, KidnappingStateCoverage>;
  data: KidnappingAgency[];
};

/** The FBI publishes whole years, so the map shows the latest year that has ended by the end of the selection. */
export function kidnappingYearForRange(years: number[], range: TimelineDateRange | null): number | null {
  if (years.length === 0) return null;
  const sorted = [...years].sort((a, b) => a - b);
  if (!range) return sorted[sorted.length - 1];
  const ended = sorted.filter((year) => Date.UTC(year, 11, 31) <= range.end);
  return ended.length ? ended[ended.length - 1] : sorted[0];
}

export function kidnappingYearsRange(years: number[]): TimelineDateRange | null {
  if (years.length === 0) return null;
  return { start: Date.UTC(Math.min(...years), 0, 1), end: Date.UTC(Math.max(...years), 11, 31) };
}
