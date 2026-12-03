import type { FbiStateOffenseLayer } from "@/lib/fbiStateOffenses";

/**
 * Reported rapes by state from the FBI's summarized UCR data, via /api/v1/crime/rapeByState.
 */
export const RAPE_LAYER_ID = "rape";

export const RAPE_LAYER_IDS = new Set<string>([RAPE_LAYER_ID]);

export const RAPE_UNDERREPORTING_NOTE =
  "Most rapes are never reported to police, so this shows reported rates, not how often rape actually occurs. Differences between states partly reflect how willing victims are to report and how each state defines the crime.";

export const RAPE_LAYER: FbiStateOffenseLayer = {
  id: RAPE_LAYER_ID,
  endpoint: "rapeByState",
  label: "Reported rapes per 100k people",
  title: "Reported rape",
  legendHeading: "State rate (FBI UCR)",
  sourceCredit: "FBI Crime Data Explorer — rape (revised UCR definition)",
  underreportingNote: RAPE_UNDERREPORTING_NOTE,
};
