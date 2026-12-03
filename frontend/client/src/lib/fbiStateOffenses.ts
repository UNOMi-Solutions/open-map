/**
 * State-level FBI Crime Data Explorer offense layers, served by
 * /api/v1/crime/{endpoint} as yearly totals with reporting coverage.
 */

/**
 * States where reporting agencies cover less of the population than this are
 * left uncolored: the agencies that do report may not be representative.
 */
export const FBI_STATE_MIN_COVERAGE_PCT = 60;

export type FbiStateOffenseSummary = {
  name: string;
  offenses: number;
  population: number;
  coveredPopulation: number;
  coveragePct: number;
  ratePer100k: number | null;
};

export type FbiStateOffenseResponse = {
  year: string;
  data: Record<string, FbiStateOffenseSummary | null>;
};

export type FbiStateOffenseLayer = {
  id: string;
  /** Route under /api/v1/crime/ */
  endpoint: string;
  label: string;
  /** Short name for the map card and legend */
  title: string;
  legendHeading: string;
  sourceCredit: string;
  /** Shown in the legend: police data misses unreported offenses */
  underreportingNote: string;
  /** Decimal places for rates; rare offenses run well under 10 per 100k */
  rateDecimals?: number;
};

/**
 * Why a state is left uncolored, or null if its rate is shown. Zero offenses
 * from a well-covered state means its agencies record the crime under other
 * codes, not that it never happened.
 */
export function fbiStateGrayReason(
  s: FbiStateOffenseSummary,
): "lowCoverage" | "noneRecorded" | null {
  if (s.ratePer100k == null || s.coveragePct < FBI_STATE_MIN_COVERAGE_PCT) return "lowCoverage";
  if (s.offenses === 0) return "noneRecorded";
  return null;
}

export function formatFbiRate(layer: FbiStateOffenseLayer, rate: number): string {
  const decimals = layer.rateDecimals ?? 0;
  return rate.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** A few lines for the bottom-right legend when a state is selected. */
export function fbiStateSelectionHtml(opts: {
  summary: FbiStateOffenseSummary | null;
  year: string;
  nationalRate: number | null;
  layer: FbiStateOffenseLayer;
}): string {
  if (!opts.summary) {
    return `<div style="margin-bottom:6px;opacity:0.7">Click a state</div>`;
  }
  const summary = opts.summary;
  const year = opts.year ? ` (${escapeHtml(opts.year)})` : "";
  const gray = fbiStateGrayReason(summary);
  let rateLine = "Not colored";
  let detail = `${summary.offenses.toLocaleString()} reported · ${summary.coveragePct.toFixed(0)}% of residents covered`;
  if (gray === "lowCoverage") {
    detail = `Agencies cover ${summary.coveragePct.toFixed(0)}% of residents, under ${FBI_STATE_MIN_COVERAGE_PCT}%.`;
  } else if (gray === "noneRecorded") {
    detail = "Nothing was filed under these FBI codes.";
  } else if (summary.ratePer100k != null) {
    const rate = formatFbiRate(opts.layer, summary.ratePer100k);
    let compare = "";
    if (opts.nationalRate != null && opts.nationalRate > 0) {
      const pct = ((summary.ratePer100k - opts.nationalRate) / opts.nationalRate) * 100;
      const nation = formatFbiRate(opts.layer, opts.nationalRate);
      if (Math.abs(pct) < 5) compare = ` · close to the US rate of ${nation}`;
      else if (pct > 0) compare = ` · ${Math.round(pct)}% above the US rate of ${nation}`;
      else compare = ` · ${Math.round(Math.abs(pct))}% below the US rate of ${nation}`;
    }
    rateLine = `${rate} per 100k${compare}`;
  }
  return `<div style="margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid rgba(255,255,255,0.15)">
    <div style="font-weight:600">${escapeHtml(summary.name)}${year}</div>
    <div>${rateLine}</div>
    <div style="opacity:0.75">${detail}</div>
  </div>`;
}

/** Popup shown on the map when a state is clicked. */
export function fbiStatePopupHtml(opts: {
  summary: FbiStateOffenseSummary | null;
  year: string;
  nationalRate: number | null;
  layer: FbiStateOffenseLayer;
}): string {
  if (!opts.summary) {
    return `<div style="color:#0c1022;">No data for this state.</div>`;
  }
  const summary = opts.summary;
  const year = opts.year ? ` (${escapeHtml(opts.year)})` : "";
  const gray = fbiStateGrayReason(summary);
  let rateLine = "Not colored";
  let detail = `${summary.offenses.toLocaleString()} reported · ${summary.coveragePct.toFixed(0)}% of residents covered`;
  if (gray === "lowCoverage") {
    detail = `Agencies cover ${summary.coveragePct.toFixed(0)}% of residents, under ${FBI_STATE_MIN_COVERAGE_PCT}%.`;
  } else if (gray === "noneRecorded") {
    detail = "Nothing was filed under these FBI codes.";
  } else if (summary.ratePer100k != null) {
    const rate = formatFbiRate(opts.layer, summary.ratePer100k);
    let compare = "";
    if (opts.nationalRate != null && opts.nationalRate > 0) {
      const pct = ((summary.ratePer100k - opts.nationalRate) / opts.nationalRate) * 100;
      const nation = formatFbiRate(opts.layer, opts.nationalRate);
      if (Math.abs(pct) < 5) compare = ` Close to the US rate of ${nation}.`;
      else if (pct > 0) compare = ` ${Math.round(pct)}% above the US rate of ${nation}.`;
      else compare = ` ${Math.round(Math.abs(pct))}% below the US rate of ${nation}.`;
    }
    rateLine = `${rate} per 100k.${compare}`;
  }
  return `<div style="min-width:200px;color:#0c1022;font-size:13px;line-height:1.4;">
    <div style="font-weight:700;font-size:15px;margin-bottom:2px;">${escapeHtml(summary.name)}${year}</div>
    <div style="font-weight:600;margin-bottom:4px;">${escapeHtml(opts.layer.title)}</div>
    <div>${rateLine}</div>
    <div style="margin-top:4px;color:#334155;">${detail}</div>
  </div>`;
}
