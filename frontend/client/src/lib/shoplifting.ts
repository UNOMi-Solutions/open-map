import type { FbiStateOffenseLayer } from "@/lib/fbiStateOffenses";

/**
 * Shoplifting by state from FBI NIBRS (offense 23C), via /api/v1/crime/shopliftingByState.
 */
export const SHOPLIFTING_LAYER_ID = "shoplifting";

export const SHOPLIFTING_LAYER_IDS = new Set<string>([SHOPLIFTING_LAYER_ID]);

export const SHOPLIFTING_LAYER: FbiStateOffenseLayer = {
  id: SHOPLIFTING_LAYER_ID,
  endpoint: "shopliftingByState",
  label: "Shoplifting reports per 100k people",
  title: "Shoplifting",
  legendHeading: "State rate (FBI NIBRS)",
  sourceCredit: "FBI Crime Data Explorer — NIBRS offense 23C",
  underreportingNote: "Most shoplifting is never reported to police.",
};
