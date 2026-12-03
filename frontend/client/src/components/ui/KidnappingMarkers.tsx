// Kidnapping/abduction victims by reporting police agency (FBI NIBRS offense 100), one year at a time.
import L from "leaflet";
import { Marker, Popup } from "react-leaflet";
import { useEffect, useMemo, useState } from "react";
import { cachedApiGet, CACHE_TTL } from "@/lib/apiCache";
import {
  kidnappingYearForRange,
  kidnappingYearsRange,
  type KidnappingAgency,
  type KidnappingsResponse,
} from "@/lib/kidnappings";
import type { TimelineDateRange } from "@/lib/timeline";
import MarkerCompound from "./MarkerCompound";

type KidnappingMarkersProps = {
  setLoading: (loading: boolean) => void;
  timelineRange: TimelineDateRange | null;
  onDateRangeChange: (datasetId: string, range: TimelineDateRange | null) => void;
};

const RELATIONSHIP_LABELS: Array<[keyof KidnappingAgency["relationship"], string]> = [
  ["family", "Family member"],
  ["partner", "Partner or ex-partner"],
  ["acquaintance", "Acquaintance or otherwise known"],
  ["stranger", "Stranger"],
  ["unknown", "Relationship unknown"],
];

const iconCache = new Map<number, L.DivIcon>();

/** Circle sized by victims so the agencies with the most kidnappings stand out. */
function getIcon(victims: number): L.DivIcon {
  const size = Math.round(Math.min(40, 12 + Math.sqrt(victims) * 2.5));
  let icon = iconCache.get(size);
  if (!icon) {
    icon = L.divIcon({
      className: "kidnapping-marker",
      html: `<div style="
        width: ${size}px;
        height: ${size}px;
        background: rgba(147, 51, 234, 0.7);
        border: 2px solid #4c1d95;
        border-radius: 50%;
        box-shadow: 0 2px 6px rgba(0,0,0,0.35);
      "></div>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
      popupAnchor: [0, -size / 2],
    });
    iconCache.set(size, icon);
  }
  return icon;
}

function pct(part: number, whole: number): string {
  return whole ? `${Math.round((part / whole) * 100)}%` : "n/a";
}

function titleCase(value: string): string {
  return value.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

const KidnappingMarkers = ({ setLoading, timelineRange, onDateRangeChange }: KidnappingMarkersProps) => {
  const [years, setYears] = useState<number[]>([]);
  const [response, setResponse] = useState<KidnappingsResponse | null>(null);

  const year = kidnappingYearForRange(years, timelineRange);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    cachedApiGet<KidnappingsResponse>(
      `crime:kidnappings:nibrs:v2:${year ?? "latest"}`,
      `/api/v1/crime/kidnappings${year ? `?year=${year}` : ""}`,
      CACHE_TTL.CRIME,
    )
      .then((res) => {
        if (cancelled) return;
        setResponse(res);
        setYears((current) => (current.length ? current : res.years ?? []));
      })
      .catch((error) => {
        console.error("[KidnappingMarkers] Fetch error:", error);
        if (!cancelled) setResponse(null);
      })
      .finally(() => setLoading(false));
    return () => {
      cancelled = true;
      setLoading(false);
    };
  }, [year, setLoading]);

  useEffect(() => {
    onDateRangeChange("kidnappings", kidnappingYearsRange(years));
    return () => onDateRangeChange("kidnappings", null);
  }, [years, onDateRangeChange]);

  const agencies = useMemo(() => response?.data ?? [], [response]);

  return (
    <MarkerCompound>
      {agencies.map((agency) => {
        const coverage = response?.coverage[agency.state];
        const place = [agency.county && titleCase(agency.county), agency.state].filter(Boolean).join(", ");
        return (
          <Marker
            key={`${agency.ori}-${response?.year}`}
            position={[agency.latitude, agency.longitude]}
            icon={getIcon(agency.victims)}
          >
            <Popup>
              <div className="min-w-0 max-w-[300px] max-h-[320px] overflow-y-auto overflow-x-hidden break-words">
                <h3 className="text-base font-bold">{agency.name}</h3>
                {place && <p>{place}</p>}
                <p>
                  <strong>{response?.year} kidnapping victims:</strong> {agency.victims.toLocaleString()}
                  {agency.incidents !== agency.victims && ` (${agency.incidents.toLocaleString()} incidents)`}
                </p>
                {agency.population > 0 && (
                  <p>
                    <strong>Per 100k residents:</strong> {((agency.victims / agency.population) * 100000).toFixed(1)}
                  </p>
                )}
                <p>
                  <strong>Incidents cleared:</strong> {pct(agency.clearedIncidents, agency.incidents)}
                  {agency.arrestIncidents > 0 && ` (${pct(agency.arrestIncidents, agency.incidents)} by arrest)`}
                </p>
                {agency.attemptedVictims > 0 && (
                  <p><strong>Attempted, not completed:</strong> {agency.attemptedVictims}</p>
                )}
                <p className="mt-1"><strong>Victim was the offender's:</strong></p>
                <ul className="list-disc pl-4 text-xs">
                  {RELATIONSHIP_LABELS.filter(([key]) => agency.relationship[key] > 0).map(([key, label]) => (
                    <li key={key}>{label}: {agency.relationship[key]}</li>
                  ))}
                </ul>
                <p className="mt-1">
                  <strong>Victims:</strong> {agency.victimAge.under18} under 18, {agency.victimAge.adult} adult
                  {agency.victimAge.unknown > 0 && `, ${agency.victimAge.unknown} age unknown`}
                  {" · "}
                  {agency.victimSex.female} female, {agency.victimSex.male} male
                </p>
                {agency.locations.length > 0 && (
                  <p className="mt-1">
                    <strong>Where:</strong> {agency.locations.map((l) => `${l.name} (${l.victims})`).join(", ")}
                  </p>
                )}
                {coverage && coverage.agencies > 0 && (
                  <p className="mt-1 text-xs text-gray-500">
                    {coverage.reportingAgencies} of {coverage.agencies} {agency.state} agencies reported to NIBRS in {response?.year}.
                  </p>
                )}
                {agency.coordinatesApproximate && (
                  <p className="mt-1 text-xs text-gray-500">Approximate location: the FBI doesn't list this agency's own coordinates, so it's shown at the county center.</p>
                )}
                <p className="mt-1 text-xs text-gray-500">
                  Source: <a href={response?.sourceUrl} target="_blank" rel="noopener noreferrer">FBI NIBRS</a>
                </p>
              </div>
            </Popup>
          </Marker>
        );
      })}
    </MarkerCompound>
  );
};

export default KidnappingMarkers;
