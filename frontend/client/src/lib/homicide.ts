import type { FbiStateOffenseLayer } from "@/lib/fbiStateOffenses";

/**
 * Murder and nonnegligent manslaughter by state from the FBI's summarized UCR
 * data, via /api/v1/crime/homicideByState.
 */
export const HOMICIDE_LAYER_ID = "homicide";

export const HOMICIDE_LAYER_IDS = new Set<string>([HOMICIDE_LAYER_ID]);

export const HOMICIDE_NOTE =
  "FBI, reported murders and nonnegligent homicides per 100k people.";

export const HOMICIDE_LAYER: FbiStateOffenseLayer = {
  id: HOMICIDE_LAYER_ID,
  endpoint: "homicideByState",
  label: "Homicides per 100k people",
  title: "Homicide",
  legendHeading: "State rate (FBI UCR)",
  sourceCredit: "FBI Crime Data Explorer — murder and nonnegligent manslaughter",
  underreportingNote: HOMICIDE_NOTE,
  rateDecimals: 1,
  countNoun: "homicides",
};
