import type { TimelineDateRange } from "@/lib/timeline";

/**
 * Suicide deaths by county from CDC NCIPC, via /api/v1/crime/suicideByCounty.
 */
export const SUICIDE_LAYER_ID = "suicide";
/** Sub-filter under the suicide layer: show firearm suicides instead of all suicides */
export const SUICIDE_FIREARM_LAYER_ID = "suicide-firearm-only";

export const SUICIDE_LAYER_IDS = new Set<string>([SUICIDE_LAYER_ID]);

/** Trailing twelve months, the most recent period CDC publishes */
export const SUICIDE_LATEST_PERIOD = "TTM";

export type SuicideIntent = "all" | "firearm";

export const SUICIDE_INTENT_LABELS: Record<SuicideIntent, string> = {
  all: "Suicide",
  firearm: "Firearm suicide",
};

export const SUICIDE_SOURCE_CREDIT = "CDC NCIPC (NCHS death certificates)";

export type SuicideCountyRow = {
  geoid: string;
  name: string;
  state: string;
  /** Exact count, or "1-9" when suppressed for privacy */
  deaths: string;
  /** Deaths per 100k residents */
  rate: number | null;
  /** Rate was modeled from neighboring counties because there were 1-9 deaths */
  modeled: boolean;
  modeledCi: string | null;
};

export type SuicidePeriodWindow = {
  period: string;
  label: string;
  /** ISO dates (YYYY-MM-DD) */
  start: string;
  end: string;
};

export type SuicideResponse = {
  intent: SuicideIntent;
  period: string;
  periodLabel: string;
  periods: SuicidePeriodWindow[];
  rows: SuicideCountyRow[];
};

/**
 * CDC only publishes whole periods, so the map shows the most recent period
 * that has ended by the end of the timeline selection.
 */
export function suicidePeriodForRange(
  periods: SuicidePeriodWindow[],
  range: TimelineDateRange | null,
): string | null {
  if (periods.length === 0) return null;
  if (!range) return periods[periods.length - 1].period;
  const ended = periods.filter((p) => Date.parse(p.end) <= range.end);
  if (ended.length === 0) return periods[0].period;
  return ended.reduce((latest, p) => (Date.parse(p.end) > Date.parse(latest.end) ? p : latest)).period;
}
