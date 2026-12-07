import type { FbiStateOffenseLayer } from "@/lib/fbiStateOffenses";

/**
 * All arrests by state from FBI UCR, via /api/v1/crime/arrestRateByState.
 * A person arrested twice counts twice. This is not a count of crimes.
 */
export const ARRESTS_LAYER_ID = "arrests";

export const ARRESTS_LAYER_IDS = new Set<string>([ARRESTS_LAYER_ID]);

export const ARRESTS_NOTE =
  "FBI, arrests per 100k people. One person can be arrested more than once, and many crimes never lead to an arrest.";

export const ARRESTS_LAYER: FbiStateOffenseLayer = {
  id: ARRESTS_LAYER_ID,
  endpoint: "arrestRateByState",
  label: "Arrests per 100k people",
  title: "Arrests",
  legendHeading: "State rate (FBI UCR)",
  sourceCredit: "FBI Crime Data Explorer — arrests, all offenses",
  underreportingNote: ARRESTS_NOTE,
  countNoun: "arrests",
};
