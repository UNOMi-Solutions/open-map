import type { FbiStateOffenseLayer } from "@/lib/fbiStateOffenses";

/**
 * Human trafficking offenses by state from FBI NIBRS (64A commercial sex acts +
 * 64B involuntary servitude), via /api/v1/crime/humanTraffickingByState.
 */
export const HUMAN_TRAFFICKING_LAYER_ID = "human-trafficking";

export const HUMAN_TRAFFICKING_LAYER_IDS = new Set<string>([HUMAN_TRAFFICKING_LAYER_ID]);

export const HUMAN_TRAFFICKING_UNDERREPORTING_NOTE =
  "Most trafficking is never identified by police, so this shows recorded offenses, not how much trafficking occurs. Differences between states largely reflect how actively agencies investigate and classify trafficking.";

export const HUMAN_TRAFFICKING_LAYER: FbiStateOffenseLayer = {
  id: HUMAN_TRAFFICKING_LAYER_ID,
  endpoint: "humanTraffickingByState",
  label: "Reported human trafficking offenses per 100k people",
  title: "Human trafficking",
  legendHeading: "State rate (FBI NIBRS)",
  sourceCredit: "FBI Crime Data Explorer — human trafficking (NIBRS 64A + 64B)",
  underreportingNote: HUMAN_TRAFFICKING_UNDERREPORTING_NOTE,
  rateDecimals: 1,
};
