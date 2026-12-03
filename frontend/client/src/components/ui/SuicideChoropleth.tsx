// Suicide – county map of suicide deaths per 100k residents (CDC NCIPC, from NCHS death certificates).
// Deaths are counted in the county where the person lived, not where they died.
import L from "leaflet";
import { useMap } from "react-leaflet";
import { useEffect, useMemo, useState } from "react";
import type { FeatureCollection } from "geojson";
import { cachedApiGet, CACHE_TTL } from "@/lib/apiCache";
import {
  COUNTY_CHOROPLETH_STYLE,
  useCountyFeatures,
  type CountyFeature,
} from "@/lib/county-choropleth";
import { HEALTH_CHOROPLETH_COLORS_NEGATIVE } from "@/lib/health-places";
import {
  SUICIDE_INTENT_LABELS,
  SUICIDE_LATEST_PERIOD,
  SUICIDE_SOURCE_CREDIT,
  suicidePeriodForRange,
  type SuicideCountyRow,
  type SuicideIntent,
  type SuicidePeriodWindow,
  type SuicideResponse,
} from "@/lib/suicide";
import {
  getTimelineDateRange,
  parseTimelineDate,
  type TimelineDateRange,
} from "@/lib/timeline";

// Fixed upper bounds so colors mean the same thing across years; firearm rates run about half of all suicides
const BAND_UPPERS: Record<SuicideIntent, number[]> = {
  all: [10, 15, 20, 25, 30],
  firearm: [4, 8, 12, 16, 20],
};
const ZERO_COLOR = HEALTH_CHOROPLETH_COLORS_NEGATIVE[0];
const BAND_COLORS = HEALTH_CHOROPLETH_COLORS_NEGATIVE.slice(1);
const NO_DATA_COLOR = "#d4d4d8";

function colorFor(rate: number | null | undefined, uppers: number[]): string {
  if (rate == null) return NO_DATA_COLOR;
  if (rate <= 0) return ZERO_COLOR;
  const i = uppers.findIndex((upper) => rate < upper);
  return BAND_COLORS[i === -1 ? uppers.length : i];
}

function legendHtml(title: string, uppers: number[]): string {
  const step = 100 / BAND_COLORS.length;
  const stops = BAND_COLORS.map((color, i) => `${color} ${i * step}% ${(i + 1) * step}%`).join(", ");
  const labels = ["0", ...uppers.map(String), "higher"];
  return (
    `<h4>${title}</h4>` +
    `<div class="gradient-legend-bar" style="background:linear-gradient(to right, ${stops})"></div>` +
    `<div class="gradient-legend-labels">${labels.map((l) => `<span>${l}</span>`).join("")}</div>`
  );
}

const CRISIS_LINE_HTML = `Struggling? Call or text <strong>988</strong> (Suicide &amp; Crisis Lifeline), 24/7.`;

function popupHtml(
  row: SuicideCountyRow | undefined,
  countyName: string,
  intent: SuicideIntent,
  periodLabel: string,
): string {
  const footer = `<p style="margin:6px 0 0;font-size:11px;color:#555">${CRISIS_LINE_HTML}</p>`;
  if (!row) {
    return `<div style="min-width:200px"><h3 style="margin:0 0 6px;font-size:15px;font-weight:700">${countyName}</h3>
      <p style="margin:0;font-size:12px">No CDC record for this county (${periodLabel}).</p>${footer}</div>`;
  }
  const rate = row.rate == null ? "n/a" : row.rate.toFixed(1);
  return `
    <div style="min-width:220px">
      <h3 style="margin:0 0 6px;font-size:15px;font-weight:700">${row.name}, ${row.state}</h3>
      <p style="margin:0;font-size:12px">${SUICIDE_INTENT_LABELS[intent]} deaths per 100k residents: <strong>${rate}</strong></p>
      <p style="margin:2px 0 0;font-size:12px">Deaths: ${row.deaths}</p>
      ${
        row.modeled
          ? `<p style="margin:4px 0 0;font-size:12px;color:#92400e">Estimate: fewer than 10 deaths, so CDC modeled this rate using neighboring counties${row.modeledCi ? ` (95% CI ${row.modeledCi})` : ""}.</p>`
          : ""
      }
      <p style="margin:6px 0 0;font-size:11px;color:#777">CDC, ${periodLabel}</p>
      ${footer}
    </div>`;
}

type Props = {
  firearmOnly?: boolean;
  setLoading?: (state: boolean) => void;
  timelineRange: TimelineDateRange | null;
  onDateRangeChange: (datasetId: string, range: TimelineDateRange | null) => void;
};

const SuicideChoropleth = ({
  firearmOnly = false,
  setLoading,
  timelineRange,
  onDateRangeChange,
}: Props) => {
  const map = useMap();
  const counties = useCountyFeatures();
  const intent: SuicideIntent = firearmOnly ? "firearm" : "all";
  const [periods, setPeriods] = useState<SuicidePeriodWindow[]>([]);
  const [data, setData] = useState<SuicideResponse | null>(null);

  const period = suicidePeriodForRange(periods, timelineRange) ?? SUICIDE_LATEST_PERIOD;

  useEffect(() => {
    let cancelled = false;
    setLoading?.(true);
    cachedApiGet<SuicideResponse>(
      `crime:suicideByCounty:v2:${intent}:${period}`,
      `/api/v1/crime/suicideByCounty?intent=${intent}&period=${period}`,
      CACHE_TTL.CRIME,
    )
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setPeriods((current) => (current.length ? current : d.periods));
      })
      .catch((err) => {
        console.error("[SuicideChoropleth] Fetch error:", err);
        if (!cancelled) setData(null);
      })
      .finally(() => setLoading?.(false));
    return () => {
      cancelled = true;
      setLoading?.(false);
    };
  }, [intent, period, setLoading]);

  useEffect(() => {
    onDateRangeChange(
      "suicide",
      getTimelineDateRange(periods.flatMap((p) => [parseTimelineDate(p.start), parseTimelineDate(p.end)])),
    );
    return () => onDateRangeChange("suicide", null);
  }, [periods, onDateRangeChange]);

  const byFips = useMemo(() => {
    const m = new Map<string, SuicideCountyRow>();
    for (const r of data?.rows ?? []) m.set(r.geoid, r);
    return m;
  }, [data]);

  useEffect(() => {
    if (!counties.length || !data) return;
    const uppers = BAND_UPPERS[data.intent];
    const rowFor = (feat: CountyFeature) => byFips.get(String(feat.id).padStart(5, "0"));

    const geoLayer = L.geoJSON(
      { type: "FeatureCollection", features: counties } as FeatureCollection,
      {
        style: (feat) => ({
          ...COUNTY_CHOROPLETH_STYLE,
          fillColor: colorFor(rowFor(feat as CountyFeature)?.rate, uppers),
        }),
        onEachFeature: (feat, layer) => {
          const county = feat as CountyFeature;
          layer.bindPopup(
            () => popupHtml(rowFor(county), county.properties.name, data.intent, data.periodLabel),
            { maxWidth: 300 },
          );
          layer.on({
            mouseover: (e) => {
              const t = e.target as L.Path;
              t.setStyle({ weight: 2, color: "#333", fillOpacity: 0.9 });
              t.bringToFront();
            },
            mouseout: (e) => geoLayer.resetStyle(e.target as L.Path),
          });
        },
      },
    );
    geoLayer.addTo(map);

    const legend = new L.Control({ position: "bottomright" });
    legend.onAdd = () => {
      const div = L.DomUtil.create("div", "choropleth-info gradient-legend");
      div.style.maxWidth = "260px";
      div.innerHTML =
        legendHtml(`${SUICIDE_INTENT_LABELS[data.intent]} deaths per 100k`, uppers) +
        `<div class="legend-note">Showing ${data.periodLabel}, the latest period ending within the timeline · counties with 1–9 deaths are CDC estimates · ${SUICIDE_SOURCE_CREDIT}</div>` +
        `<div class="legend-note">${CRISIS_LINE_HTML}</div>`;
      return div;
    };
    legend.addTo(map);

    return () => {
      map.removeLayer(geoLayer);
      map.removeControl(legend);
    };
  }, [counties, data, byFips, map]);

  return null;
};

export default SuicideChoropleth;
