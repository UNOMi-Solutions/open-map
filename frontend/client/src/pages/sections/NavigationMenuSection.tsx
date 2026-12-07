import React from "react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { ChevronRight } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  CHOROPLETH_METRICS,
  ChoroplethMetricKey,
  HouseDistrictPartyMode,
} from "@/components/ui/LeafletMap";

import { CENSUS_AGE_GROUPS } from "@/lib/census-age-groups";
import { FBI_STATE_MIN_COVERAGE_PCT } from "@/lib/fbiStateOffenses";
import { HOMICIDE_LAYER_ID, HOMICIDE_NOTE } from "@/lib/homicide";
import { ARRESTS_LAYER_ID, ARRESTS_NOTE } from "@/lib/arrests";
import { SHOPLIFTING_LAYER_ID } from "@/lib/shoplifting";
import { RAPE_LAYER_ID, RAPE_UNDERREPORTING_NOTE } from "@/lib/rape";
import {
  HUMAN_TRAFFICKING_LAYER_ID,
  HUMAN_TRAFFICKING_UNDERREPORTING_NOTE,
} from "@/lib/humanTrafficking";
import { SUICIDE_FIREARM_LAYER_ID, SUICIDE_LAYER_ID } from "@/lib/suicide";
import { KIDNAPPINGS_LAYER_ID, KIDNAPPINGS_NOTE } from "@/lib/kidnappings";
import { NASA_GROUPS, NASA_LAYERS, NASA_PREFIX } from "@/lib/nasaLayers";
import {
  INCIDENT_MENU_ID,
  INCIDENT_TYPE_IDS,
  PATH_INCIDENT_LAYERS,
  POINT_INCIDENT_LAYERS,
  STORM_INCIDENT_LAYERS,
} from "@/lib/disaster-incidents";

interface NavigationMenuSectionProps {
  searchQuery: string;
  setSearchQuery: (value: string) => void;
  handleSearchTrigger: () => void;
  choroplethMetric: ChoroplethMetricKey;
  onChoroplethMetricChange: (value: ChoroplethMetricKey) => void;
  showChoropleth: boolean;
  onToggleChoropleth: () => void;

  showPoliceKillingData: boolean;
  onTogglePoliceKillingData: () => void;
  showPoliceShootings: boolean;
  onTogglePoliceShootings: () => void;

  onSetChoroplethActive: (active: boolean) => void;

  showHomeInvasionData: boolean;
  onToggleHomeInvasionData: () => void;
  homeInvasionYear: number;
  onHomeInvasionYearChange: (value: number) => void;

  showMissingPersonsData: boolean;
  onToggleMissingPersonsData: () => void;

  showConsentAgeData: boolean;
  onToggleConsentAgeData: () => void;
  selectedLayers?: string[];
  onLayerToggle?: (layerId: string, checked: boolean) => void;

  socialPovertyYear: number;
  onSocialPovertyYearChange: (year: number) => void;
  medianIncomeYear: number;
  onMedianIncomeYearChange: (year: number) => void;
  selectedDamHazard: string;
  onSelectedDamHazardChange: (hazard: string) => void;
  selectedDamYear: string;
  onSelectedDamYearChange: (year: string) => void;

  selectedGroundwaterYear: string;
  onSelectedGroundwaterYearChange: (year: string) => void;
  selectedInvasiveYear: string;
  onSelectedInvasiveYearChange: (year: string) => void;
  povertyYear: number | null;
  povertyLatestYear: number | null;
  povertyAvailableYears: number[];
  onPovertyYearChange: (year: number | null) => void;

  selectedAgeGroupId: string | null;
  onSelectedAgeGroupChange: (ageGroupId: string | null) => void;
  selectedRaceCensusId: string;
  onSelectedRaceCensusIdChange: (id: string) => void;
  selectedSexId: string | null;
  onSelectedSexIdChange: (id: string | null) => void;

  politicalLayerIds: string[];
  onPoliticalLayerToggle: (layerId: string, checked: boolean) => void;
  houseDistrictPartyMode: HouseDistrictPartyMode;
  onHouseDistrictPartyModeChange: (mode: HouseDistrictPartyMode) => void;
  onResetAllFilters: () => void;
}

export const NavigationMenuSection = ({ 
  searchQuery, 
  setSearchQuery, 
  handleSearchTrigger,
  choroplethMetric,
  onChoroplethMetricChange,
  showChoropleth,
  onToggleChoropleth,

  showPoliceKillingData,
  onTogglePoliceKillingData,
  showPoliceShootings,
  onTogglePoliceShootings,

  onSetChoroplethActive,

  showHomeInvasionData,
  onToggleHomeInvasionData,
  homeInvasionYear,
  onHomeInvasionYearChange,

  showMissingPersonsData,
  onToggleMissingPersonsData,

  showConsentAgeData,
  onToggleConsentAgeData,
  selectedLayers = [],
  onLayerToggle,

  socialPovertyYear,
  onSocialPovertyYearChange,
  medianIncomeYear,
  onMedianIncomeYearChange,
  selectedDamHazard,
  onSelectedDamHazardChange,
  selectedDamYear,
  onSelectedDamYearChange,

  selectedGroundwaterYear,
  onSelectedGroundwaterYearChange,
  selectedInvasiveYear,
  onSelectedInvasiveYearChange,
  povertyYear,
  povertyLatestYear,
  povertyAvailableYears,
  onPovertyYearChange,

  selectedAgeGroupId,
  onSelectedAgeGroupChange,
  selectedRaceCensusId,
  onSelectedRaceCensusIdChange,
  selectedSexId,
  onSelectedSexIdChange,
  politicalLayerIds,
  onPoliticalLayerToggle,
  houseDistrictPartyMode,
  onHouseDistrictPartyModeChange,
  onResetAllFilters,
}: NavigationMenuSectionProps): JSX.Element => {
  type LayerOption = { id: string; label: string };
  type SubFilter = { heading: string; options: LayerOption[] };

  const environmentItems: LayerOption[] = [
    { id: "oil-spills", label: "Oil Spills" },
    { id: "oil-drilling-locations", label: "Oil Drilling Locations" },
    { id: "data-centers", label: "Data Centers" },
    { id: "national-risk-index", label: "Disaster Risk (FEMA NRI)" },
    { id: INCIDENT_MENU_ID, label: "Natural Disaster Incidents" },
    { id: "air-quality", label: "Air Quality" },
    { id: "dams", label: "Dams" },
    { id: "ghg-emissions", label: "GHG Emissions" },
    { id: "waste-treatment-disposal", label: "Waste Treatment & Disposal" },
    // Superfund is the EPA-backed subset of the requested Toxic Area datapoint.
    { id: "superfund-sites", label: "Toxic Area — Superfund Sites" },
    // Energy technology filters share the existing reset and saved-profile state.
    { id: "energy-plants", label: "Energy Plants — Solar, Wind & Hydro" },
    { id: "sewage-discharge", label: "Sewage Discharge — CSO Outfalls" },
    { id: "fracking-locations", label: "Fracking Locations" },
    { id: "industrial-runoff", label: "Industrial Runoff — Water Releases" },
    { id: "toxic-water-supply", label: "Toxic Water Supply — Health Violations" },
    { id: "groundwater-levels", label: "Groundwater Levels" },
    { id: "invasive-species-group", label: "Invasive Species" },
    { id: "noise-pollution", label: "Noise Pollution (Transportation)" },

    // { id: "toxic-spills", label: "Toxic Spills" },
    // { id: "toxic-area", label: "Toxic Area" },
  ];

  const incidentTypeItems: LayerOption[] = [
    ...PATH_INCIDENT_LAYERS.map(({ id, label }) => ({ id, label })),
    ...STORM_INCIDENT_LAYERS.map(({ id, label }) => ({ id, label })),
    ...POINT_INCIDENT_LAYERS.map(({ id, label }) => ({ id, label })),

    // { id: "toxic-spills", label: "Toxic Spills" },
    // { id: "toxic-area", label: "Toxic Area" },
  ];

  // Category data for Transportation section
  const transportationItems = [
    { id: "rural-access", label: "Rural Access to Intercity Transportation" },
  ];

  // Sub-filters for Natural Disaster Incidents (matches backend incident types)
  const naturalDisasterIncidentTypes = [
    { id: "nd-type:Flood", label: "Flood" },
    { id: "nd-type:Fire", label: "Fire" },
    { id: "nd-type:Hurricane", label: "Hurricane" },
    { id: "nd-type:Tornado", label: "Tornado" },
    { id: "nd-type:Severe Storm", label: "Severe Storm" },
    { id: "nd-type:Winter Storm", label: "Winter Storm" },
    { id: "nd-type:Earthquake", label: "Earthquake" },
    { id: "nd-type:Tropical Storm", label: "Tropical Storm" },
    { id: "nd-type:Coastal Storm", label: "Coastal Storm" },
    { id: "nd-type:Snowstorm", label: "Snowstorm" },
    { id: "nd-type:Severe Ice Storm", label: "Severe Ice Storm" },
    { id: "nd-type:Mud/Landslide", label: "Mud/Landslide" },
    { id: "nd-type:Dam/Levee Break", label: "Dam/Levee Break" },
    { id: "nd-type:Straight-Line Winds", label: "Straight-Line Winds" },
    { id: "nd-type:Tropical Depression", label: "Tropical Depression" },
    { id: "nd-type:Biological", label: "Biological" },
    { id: "nd-type:Other", label: "Other" },
  ];

  const incidentMenuOpen =
    selectedLayers.includes(INCIDENT_MENU_ID) ||
    selectedLayers.some((id) => INCIDENT_TYPE_IDS.has(id));

  const nationalRiskIndexHazards: LayerOption[] = [
    { id: "nri-hz:AVLN", label: "Avalanche" },
    { id: "nri-hz:CFLD", label: "Coastal Flooding" },
    { id: "nri-hz:CWAV", label: "Cold Wave" },
    { id: "nri-hz:DRGT", label: "Drought" },
    { id: "nri-hz:ERQK", label: "Earthquake" },
    { id: "nri-hz:HAIL", label: "Hail" },
    { id: "nri-hz:HWAV", label: "Heat Wave" },
    { id: "nri-hz:HRCN", label: "Hurricane" },
    { id: "nri-hz:ISTM", label: "Ice Storm" },
    { id: "nri-hz:IFLD", label: "Inland Flooding" },
    { id: "nri-hz:LNDS", label: "Landslide" },
    { id: "nri-hz:LTNG", label: "Lightning" },
    { id: "nri-hz:SWND", label: "Strong Wind" },
    { id: "nri-hz:TRND", label: "Tornado" },
    { id: "nri-hz:TSUN", label: "Tsunami" },
    { id: "nri-hz:VLCN", label: "Volcanic Activity" },
    { id: "nri-hz:WFIR", label: "Wildfire" },
    { id: "nri-hz:WNTW", label: "Winter Weather" },
  ];

  const earthquakeMagnitudeFilters: LayerOption[] = [
    { id: "eq-mag:3", label: "M3+" },
    { id: "eq-mag:4", label: "M4+" },
    { id: "eq-mag:5", label: "M5+" },
  ];

  const volcanoAlertFilters: LayerOption[] = [
    { id: "vo-alert:ADVISORY", label: "Advisory+" },
    { id: "vo-alert:WATCH", label: "Watch+" },
    { id: "vo-alert:WARNING", label: "Warning" },
  ];

  const wildfireAcreFilters: LayerOption[] = [
    { id: "wf-acres:1000", label: "1K+ acres" },
    { id: "wf-acres:10000", label: "10K+ acres" },
    { id: "wf-acres:100000", label: "100K+ acres" },
  ];

  const droughtCategoryFilters: LayerOption[] = [
    { id: "dr-cat:0", label: "D0 Abnormally Dry+" },
    { id: "dr-cat:1", label: "D1 Moderate+" },
    { id: "dr-cat:2", label: "D2 Severe+" },
    { id: "dr-cat:3", label: "D3 Extreme+" },
    { id: "dr-cat:4", label: "D4 Exceptional" },
  ];

  const environmentSubFilters: Record<string, SubFilter> = {
    "national-risk-index": { heading: "Filter by hazard:", options: nationalRiskIndexHazards },
    earthquakes: { heading: "Minimum magnitude:", options: earthquakeMagnitudeFilters },
    volcanoes: { heading: "Minimum alert:", options: volcanoAlertFilters },
    wildfires: { heading: "Minimum size:", options: wildfireAcreFilters },
    drought: { heading: "Drought category:", options: droughtCategoryFilters },
  };

  const renderSubFilters = (itemId: string, subFilters: Record<string, SubFilter>) =>
    subFilters[itemId] && selectedLayers.includes(itemId) ? (
      <div className="ml-6 mt-2 mb-2">
        <span className="text-white/70 text-[11px] block mb-1 [font-family:'Futura PT']">
          {subFilters[itemId].heading}
        </span>
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {subFilters[itemId].options.map((sub) => (
            <div key={sub.id} className="flex items-center mt-0.5">
              <Checkbox
                id={sub.id}
                className="h-3.5 w-3.5 border border-white/60 bg-white/10 text-white"
                checked={selectedLayers.includes(sub.id)}
                onCheckedChange={(checked) => onLayerToggle?.(sub.id, checked === true)}
              />
              <label
                htmlFor={sub.id}
                className="ml-2 text-white/90 text-[11px] leading-[100%] [font-family:'Futura PT']"
              >
                {sub.label}
              </label>
            </div>
          ))}
        </div>
      </div>
    ) : null;

  const renderLayerList = (items: LayerOption[], subFilters: Record<string, SubFilter>) => (
    <div className="ml-4">
      {items.map((item) =>
        item.id === INCIDENT_MENU_ID ? (
          <div key={item.id}>
            <div className="flex items-center mt-1.5">
              <Checkbox
                id={item.id}
                className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                checked={incidentMenuOpen}
                onCheckedChange={(checked) => onLayerToggle?.(item.id, checked === true)}
              />
              <label
                htmlFor={item.id}
                className="ml-[15px] text-white text-[12px] font-normal leading-[100%] [font-family:'Futura PT']"
              >
                {item.label}
              </label>
            </div>
            {incidentMenuOpen && (
              <div className="ml-6 mt-2 mb-2">
                <span className="text-white/70 text-[11px] block mb-1 [font-family:'Futura PT']">
                  Choose a type to show on the map:
                </span>
                {incidentTypeItems.map((type) => (
                  <div key={type.id}>
                    <div className="flex items-center mt-1">
                      <Checkbox
                        id={type.id}
                        className="h-3.5 w-3.5 border border-white/60 bg-white/10 text-white"
                        checked={selectedLayers.includes(type.id)}
                        onCheckedChange={(checked) => onLayerToggle?.(type.id, checked === true)}
                      />
                      <label
                        htmlFor={type.id}
                        className="ml-2 text-white/90 text-[11px] leading-[100%] [font-family:'Futura PT']"
                      >
                        {type.label}
                      </label>
                    </div>
                    {renderSubFilters(type.id, subFilters)}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div key={item.id}>
            <div className="flex items-center mt-1.5">
              <Checkbox
                id={item.id}
                className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                checked={selectedLayers.includes(item.id)}
                onCheckedChange={(checked) => onLayerToggle?.(item.id, checked === true)}
              />
              <label
                htmlFor={item.id}
                className="ml-[15px] text-white text-[12px] font-normal leading-[100%] [font-family:'Futura PT']"
              >
                {item.label}
              </label>
            </div>
            {item.id === "energy-plants" && selectedLayers.includes("energy-plants") && (
              <div className="ml-6 mt-2 mb-2">
                <span className="text-white/70 text-[11px] block mb-1 [font-family:'Futura PT']">Plant types:</span>
                <div className="flex flex-wrap gap-x-3 gap-y-1">
                  {["solar", "wind", "hydro"].map((type) => (
                    <div key={type} className="flex items-center mt-0.5">
                      <Checkbox id={`energy-type-${type}`} className="h-3.5 w-3.5 border border-white/60 bg-white/10 text-white"
                        checked={!selectedLayers.includes(`energy-hide:${type}`)}
                        onCheckedChange={(checked) => onLayerToggle?.(`energy-hide:${type}`, checked !== true)} />
                      <label htmlFor={`energy-type-${type}`} className="ml-2 text-white/90 text-[11px] leading-[100%] capitalize [font-family:'Futura PT']">{type}</label>
                    </div>
                  ))}
                </div>
              </div>
            )}

                        {/* Dams filters */}
                        {item.id === "dams" && selectedLayers.includes("dams") && (
              <div className="ml-8 mt-2 mb-2 space-y-2">
                <div>
                  <label className="text-white text-[12px] font-normal [font-family:'Futura PT'] mr-2">
                    Hazard:
                  </label>
                  <select
                    value={selectedDamHazard}
                    onChange={(e) => onSelectedDamHazardChange(e.target.value)}
                    className="bg-white text-black text-[12px] rounded px-2 py-1"
                  >
                    <option value="all">All Hazards</option>
                    <option value="High">High</option>
                    <option value="Significant">Significant</option>
                    <option value="Low">Low</option>
                  </select>
                </div>

                  <div>
                    <label className="text-white text-[12px] font-normal [font-family:'Futura PT'] mr-2">
                      Year:
                    </label>
                    <select
                      value={selectedDamYear}
                      onChange={(e) => onSelectedDamYearChange(e.target.value)}
                      className="bg-white text-black text-[12px] rounded px-2 py-1"
                    >
                      <option value="all">All Years</option>
                      {Array.from(
                        { length: new Date().getFullYear() - 1800 + 1 },
                        (_, i) => new Date().getFullYear() - i
                      ).map((year) => (
                        <option key={year} value={year}>
                          {year}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

            {item.id === "groundwater-levels" &&
              selectedLayers.includes("groundwater-levels") && (
                <div className="ml-6 mt-2 mb-2">
                  <span className="text-white/70 text-[11px] block mb-1 [font-family:'Futura PT']">
                    Year:
                  </span>
                  <select
                    value={selectedGroundwaterYear}
                    onChange={(e) =>
                      onSelectedGroundwaterYearChange(e.target.value)
                    }
                    className="bg-white text-black text-[11px] rounded px-2 py-1"
                  >
                    <option value="all">All Years</option>
                    {Array.from(
                      { length: new Date().getFullYear() - 1970 + 1 },
                      (_, i) => new Date().getFullYear() - i
                    ).map((year) => (
                      <option key={year} value={year}>
                        {year}
                      </option>
                    ))}
                  </select>
                </div>
              )}

            {item.id === "invasive-species-group" &&
              selectedLayers.includes("invasive-species-group") && (
                <div className="ml-6 mt-2 mb-2">
                  <span className="text-white/70 text-[11px] block mb-1 [font-family:'Futura PT']">
                    Year:
                  </span>

                  <select
                    value={selectedInvasiveYear}
                    onChange={(e) =>
                      onSelectedInvasiveYearChange(e.target.value)
                    }
                    className="bg-white text-black text-[11px] rounded px-2 py-1 mb-2"
                  >
                    <option value="all">All Years</option>
                    {Array.from(
                      { length: new Date().getFullYear() - 1970 + 1 },
                      (_, i) => new Date().getFullYear() - i
                    ).map((year) => (
                      <option key={year} value={year}>
                        {year}
                      </option>
                    ))}
                  </select>

                  {[
                    ["invasive-species", "Aquatic"],
                    ["invasive-plants", "Plants"],
                    ["invasive-insects", "Insects"],
                    ["invasive-reptiles", "Reptiles"],
                    ["invasive-birds", "Birds"],
                    ["invasive-amphibians", "Amphibians"],
                    ["invasive-mammals", "Mammals"],
                  ].map(([id, label]) => (
                    <div key={id} className="flex items-center mt-1.5">
                      <Checkbox
                        id={id}
                        className="h-3.5 w-3.5 border border-white/60 bg-white/10 text-white"
                        checked={selectedLayers.includes(id)}
                        onCheckedChange={(checked) =>
                          onLayerToggle?.(id, checked === true)
                        }
                      />
                      <label
                        htmlFor={id}
                        className="ml-2 text-white/90 text-[11px] leading-[100%] [font-family:'Futura PT']"
                      >
                        {label}
                      </label>
                    </div>
                  ))}
                </div>
              )}

            {renderSubFilters(item.id, subFilters)}
          </div>
        ),
      )}
    </div>
  );

  // Health category items (checkbox state via selectedLayers; map layers not wired yet)
  const healthItems = [
    { id: "heart-disease", label: "Heart Disease" },
    { id: "cancer", label: "Cancer" },
    { id: "breast-cancer", label: "Breast Cancer" },
    { id: "diabetes", label: "Diabetes" },
    // { id: "pre-diabetic", label: "Pre-diabetic" },
    { id: "colon-cancer", label: "Colon Cancer" },
    // { id: "prostate-cancer", label: "Prostate Cancer" },
    // { id: "aids", label: "AIDS" },
    // { id: "hiv", label: "HIV" },
    // { id: "std", label: "STD" },
    { id: "obesity", label: "Obesity" },
    // { id: "smallpox", label: "Small Pox" },
    // { id: "covid-19", label: "Covid 19" },
    { id: "lung-cancer", label: "Lung Cancer" },
    { id: "kidney-disease", label: "Kidney Disease" },
    { id: "smokers", label: "Smokers" },
    // { id: "cannabis-smokers", label: "Cannabis Smokers" },
    // { id: "illegal-hard-drug-use", label: "Illegal/Hard drug use" },
    // { id: "healthy-eating", label: "Healthy eating" },
    { id: "alcoholism", label: "Alcoholism" },
    { id: "drug-overdose-deaths", label: "Drug Overdose Deaths" },
    { id: "mental-health", label: "Mental Health" },
    { id: "best-healthcare-coverage", label: "Best healthcare coverage" },
    { id: "worst-healthcare-coverage", label: "Worst Healthcare Coverage" },
    { id: "most-out-of-shape-population", label: "Most out of shape population" },
    { id: "healthiest-population", label: "Healthiest Population" },
  ];

  // Real Estate filter options
  const realEstateFilters = [
    { id: "city", label: "City" },
    { id: "county", label: "County" },
    { id: "state", label: "State" },
  ];

  // Real Estate category items
  const realEstateItems = [
    { id: "safest", label: "Safest" },
    { id: "most-crime", label: "Most Crime" },
    { id: "healthiest-environment", label: "Healthiest Environment" },
    { id: "wealthiest", label: "Wealthiest" },
    { id: "disenfranchised", label: "Disenfranchised" },
  ];

  /** Social tab: layer id matches MainPage / SPLC choropleth wiring (`most-racist`). */
  const socialMapItems = [
    {
      id: "most-racist",
      label: "SPLC hate & antigovernment groups (by state HQ)",
    },
    { id: "poverty-rate", label: "Poverty Rate" },
    { id: "median-income", label: "Median Household Income" },
  ];

  // Census category items
  const censusItems = [
    { id: "all", label: "All" },
    { id: "black", label: "Black" },
    { id: "latin-hispanic", label: "Latin/ Hispanic" },
    { id: "white", label: "White" },
    { id: "asian", label: "Asian" },
    { id: "east-asian", label: "East Asian" },
    { id: "arab", label: "Arab" },
  ];

  // Sex category items (separate subcategory like age)
  const censusSexItems = [
    { id: "male", label: "Male" },
    { id: "female", label: "Female" },
  ];

  // Crime items
  const crimeItems = [
    { id: "arson", label: "Arson" },
  ];

  const politicalTopics = [
    { id: "senators", label: "Senators" },
    // { id: "mayors", label: "Mayors" },
    { id: "house", label: "House of Representatives" },
    // { id: "supreme-court", label: "Supreme Court" },
    // { id: "president", label: "President" },
    // { id: "vice-president", label: "Vice President" },
    // { id: "governors", label: "Governors" },
    { id: "gerrymandering", label: "Jerry Mandering" },
    { id: "red-blue-district", label: "Red/Blue district (House of Representatives)" },
    { id: "electoral-college", label: "Electoral College (by state)" },
  ];

  const wiredPoliticalMapIds = new Set([
    "senators",
    "governors",
    "president",
    "vice-president",
    "house",
    "supreme-court",
    "gerrymandering",
    "red-blue-district",
    "electoral-college",
  ]);
  const unwiredPoliticalSelections = politicalLayerIds.filter(
    (id) => !wiredPoliticalMapIds.has(id)
  );

  // Collapsed categories
  const collapsedCategories = [
    // { id: "crime", label: "Crime" },
    { id: "health", label: "Health" },
    { id: "economics", label: "Economics" },
    { id: "social", label: "Social" },
    { id: "politics", label: "Politics" },
  ];
  const metricEntries = Object.entries(
    CHOROPLETH_METRICS
  ) as Array<[ChoroplethMetricKey, { label: string; unit: "%" | "yrs" }]>;
  const censusMetricMap: Record<string, ChoroplethMetricKey | null> = {
    all: null,
    white: "pct_white",
    "latin-hispanic": "pct_hispanic",
    black: "pct_black",
    asian: "pct_asian",
    "east-asian": "pct_east_asian",
    arab: "pct_arab",
  };

  const metricToCensusId: Record<ChoroplethMetricKey, string> = {
    pct_white: "white",
    pct_hispanic: "latin-hispanic",
    pct_black: "black",
    pct_asian: "asian",
    pct_east_asian: "east-asian",
    pct_arab: "arab",
    pct_male: "male",
    pct_female: "female",
    median_age: "all",
  };
  const activeCensusId = showChoropleth
    ? metricToCensusId[choroplethMetric]
    : "all";

  /** One category active at a time: gray out others when one is selected */
  const hasRaceSelection = selectedRaceCensusId !== "all";
  const hasAgeSelection = selectedAgeGroupId != null;
  const hasSexSelection = selectedSexId != null;
  const raceSectionDisabled = hasAgeSelection || hasSexSelection;
  const ageSectionDisabled = hasRaceSelection || hasSexSelection;
  const sexSectionDisabled = hasRaceSelection || hasAgeSelection;

  return (
    <div className="absolute inset-0 flex w-full flex-col">
      <div className="absolute inset-0 bg-[#06012A]/80 pointer-events-none" />
      <div className="relative z-10 flex min-h-0 flex-1 flex-col">
      {/* OpenMap Logo */}
      <div className="flex justify-center pt-7">
        <img
          className="h-[35px] w-[175px] object-contain"
          alt="OpenMap Logo"
          src="/figmaAssets/openmap-logo.svg"
        />
      </div>

      {/* Search input */}
      <div className="mt-8 flex items-center justify-center gap-4">
        <Input
          className="h-9 w-[258px] bg-white text-black border border-white"
          placeholder="Search..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "Return") {
              e.preventDefault();
              e.stopPropagation();
              handleSearchTrigger();
            }
          }}
        />
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            handleSearchTrigger();
          }}
        >
          <img
            className="w-[20px] h-[20px] filter brightness-0 invert"
            alt="Search"
            src="/figmaAssets/text.svg"
          />
        </button>
      </div>

      {/* fills the space under the search box; only the accordion list below scrolls */}
      <div className="mt-12 flex min-h-0 flex-1 flex-col px-12">
        <h2 className="text-[17px] text-white font-semibold font-futura leading-[100%] text-center">
          Search Categories
        </h2>

        <div className="mt-4 flex flex-col items-center gap-2.5">
          <div className="flex items-center justify-center gap-0">
            <Checkbox
              id="hide-unused"
              className="h-4 w-4 border border-white/70 bg-white/10 text-white"
            />
            <label
              htmlFor="hide-unused"
              className="ml-0 pl-2 text-white text-[12px] font-normal font-futura leading-[100%]"
            >
              Hide Unused Tabs
            </label>
          </div>
          <button
            type="button"
            onClick={onResetAllFilters}
            className="text-white text-[12px] font-normal font-futura leading-[100%] border border-white/40 rounded-md px-3 py-1.5 hover:bg-white/10 focus:outline-none focus:ring-1 focus:ring-white/40"
          >
            Reset all filters
          </button>
        </div>
      {/* Scrollable accordion area */}
      <div className="mt-8 ml-6 mr-6 min-h-0 flex-1 overflow-y-auto overscroll-contain pb-6 pr-4">
        <Accordion type="multiple" className="w-full">
        <AccordionItem value="environment" className="border-0">
          <AccordionTrigger className="py-3 hover:no-underline accordion-trigger">
            <div className="flex items-center">
              <ChevronRight className="accordion-arrow" />
              <span className="text-[20.15px] text-white font-normal font-futura leading-[100%]">
                Environment
              </span>
            </div>
          </AccordionTrigger>
          <AccordionContent className="pt-0 pb-0">
            {renderLayerList(environmentItems, environmentSubFilters)}
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="satellite" className="border-0">
          <AccordionTrigger className="py-3 hover:no-underline accordion-trigger">
            <div className="flex items-center">
              <ChevronRight className="accordion-arrow" />
              <span className="text-[20.15px] text-white font-normal font-futura leading-[100%]">
                Satellite (NASA)
              </span>
            </div>
          </AccordionTrigger>
          <AccordionContent className="pt-0 pb-0">
            {NASA_GROUPS.map((group) => (
              <div key={group} className="mb-2">
                <span className="ml-4 text-white/70 text-[11px] block mt-2 [font-family:'Futura PT']">
                  {group}
                </span>
                {renderLayerList(
                  NASA_LAYERS.filter((l) => l.group === group).map((l) => ({
                    id: NASA_PREFIX + l.id,
                    label: l.title,
                  })),
                  {},
                )}
              </div>
            ))}
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="transportation" className="border-0">
          <AccordionTrigger className="py-3 hover:no-underline accordion-trigger">
            <div className="flex items-center">
              <ChevronRight className="accordion-arrow" />
              <span className="text-[20.15px] text-white font-normal font-futura leading-[100%]">
                Transportation
              </span>
            </div>
          </AccordionTrigger>
          <AccordionContent className="pt-0 pb-0">
            <div className="ml-4">
              {transportationItems.map((item) => (
                <div key={item.id} className="flex items-center mt-1.5">
                  <Checkbox
                    id={item.id}
                    className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                    checked={selectedLayers.includes(item.id)}
                    onCheckedChange={(checked) => onLayerToggle?.(item.id, checked === true)}
                  />
                  <label
                    htmlFor={item.id}
                    className="ml-[15px] text-white text-[12px] font-normal leading-[100%] [font-family:'Futura PT']"
                  >
                    {item.label}
                  </label>
                </div>
              ))}
            </div>
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="crime" className="border-0">
          <AccordionTrigger className="py-3 hover:no-underline accordion-trigger">
            <div className="flex items-center">
              <ChevronRight className="accordion-arrow" />
              <span className="text-[20.15px] text-white font-normal font-futura leading-[100%]">
                Crime
              </span>
            </div>
          </AccordionTrigger>
          <AccordionContent className="pt-0 pb-0">
            <div className="ml-4">
              {crimeItems.map((item) => (
                <div key={item.id} className="mt-2 flex items-center">
                  <Checkbox
                    id={item.id}
                    checked={selectedLayers.includes(item.id)}
                    onCheckedChange={(checked) =>
                      onLayerToggle?.(item.id, checked === true)
                    }
                    className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                  />
                  <label
                    htmlFor={item.id}
                    className="ml-[15px] text-white text-[12px] font-normal leading-[100%] [font-family:'Futura PT']"
                  >
                    {item.label}
                  </label>
                </div>
              ))}

              <div className="mt-2 flex items-center">
                <Checkbox
                  id={HOMICIDE_LAYER_ID}
                  className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                  checked={selectedLayers.includes(HOMICIDE_LAYER_ID)}
                  onCheckedChange={(checked) => onLayerToggle?.(HOMICIDE_LAYER_ID, checked === true)}
                />
                <label
                  htmlFor={HOMICIDE_LAYER_ID}
                  className="ml-[15px] text-white text-[12px] font-normal leading-[100%] [font-family:'Futura_PT_Book]"
                >
                  Homicide
                </label>
              </div>
              {selectedLayers.includes(HOMICIDE_LAYER_ID) && (
                <p className="ml-[31px] mt-1 text-[11px] text-white/60 leading-snug [font-family:'Futura PT']">
                  {HOMICIDE_NOTE} Gray states have under {FBI_STATE_MIN_COVERAGE_PCT}% of residents covered by reporting agencies.
                </p>
              )}
            </div>

            {/* Controls the Home Invasions layer and reporting year. */}
            <div className="ml-4">
              <div className="mt-2 flex items-center left">
                <Checkbox
                  id="home-invasion-data"
                  checked={showHomeInvasionData}
                  onCheckedChange={onToggleHomeInvasionData}
                  className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                />
                <label
                  htmlFor="home-invasion-data"
                  className="ml-[15px] text-white text-[12px] font-normal leading-[100%] [font-family:'Futura_PT_Book]"
                >
                  Home Invasions
                </label>
              </div>

              {showHomeInvasionData && (
                <div className="mt-2 flex w-full max-w-[240px] flex-col gap-2">
                  <label className="text-[11px] text-white/80">
                    Year
                    <select
                      aria-label="Home invasion year"
                      className="mt-1 w-full rounded-md border border-white/70 bg-white/10 px-2 py-1 text-[11px] text-white outline-none focus:border-white focus:ring-1 focus:ring-white/40"
                      value={homeInvasionYear}
                      onChange={(event) => onHomeInvasionYearChange(Number(event.target.value))}
                    >
                      {Array.from({ length: 12 }, (_, index) => 2026 - index).map((year) => (
                        <option className="text-black" key={year} value={year}>
                          {year === 2026 ? "2026 (YTD)" : year}
                        </option>
                      ))}
                    </select>
                  </label>
                  {homeInvasionYear === 2026 && (
                    <p className="text-[10px] leading-3 text-white/60">
                      Year-to-date FBI data; totals may change as agencies submit updates.
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="ml-4">
              <div className="mt-2 flex items-center">
                <Checkbox
                  id={ARRESTS_LAYER_ID}
                  className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                  checked={selectedLayers.includes(ARRESTS_LAYER_ID)}
                  onCheckedChange={(checked) => onLayerToggle?.(ARRESTS_LAYER_ID, checked === true)}
                />
                <label
                  htmlFor={ARRESTS_LAYER_ID}
                  className="ml-[15px] text-white text-[12px] font-normal leading-[100%] [font-family:'Futura_PT_Book]"
                >
                  Arrests
                </label>
              </div>
              {selectedLayers.includes(ARRESTS_LAYER_ID) && (
                <p className="ml-[31px] mt-1 text-[11px] text-white/60 leading-snug [font-family:'Futura PT']">
                  {ARRESTS_NOTE} Gray states have under {FBI_STATE_MIN_COVERAGE_PCT}% of residents covered by reporting agencies.
                </p>
              )}
            </div>

            <div className="ml-4">
              <div className="mt-2 flex items-center">
                <Checkbox
                  id={SHOPLIFTING_LAYER_ID}
                  className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                  checked={selectedLayers.includes(SHOPLIFTING_LAYER_ID)}
                  onCheckedChange={(checked) => onLayerToggle?.(SHOPLIFTING_LAYER_ID, checked === true)}
                />
                <label
                  htmlFor={SHOPLIFTING_LAYER_ID}
                  className="ml-[15px] text-white text-[12px] font-normal leading-[100%] [font-family:'Futura_PT_Book]"
                >
                  Shoplifting
                </label>
              </div>
              {selectedLayers.includes(SHOPLIFTING_LAYER_ID) && (
                <p className="ml-[31px] mt-1 text-[11px] text-white/60 leading-snug [font-family:'Futura PT']">
                  FBI NIBRS, reports per 100k people. Gray states have under {FBI_STATE_MIN_COVERAGE_PCT}% of residents covered by reporting agencies.
                </p>
              )}
            </div>

            <div className="ml-4">
              <div className="mt-2 flex items-center">
                <Checkbox
                  id={RAPE_LAYER_ID}
                  className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                  checked={selectedLayers.includes(RAPE_LAYER_ID)}
                  onCheckedChange={(checked) => onLayerToggle?.(RAPE_LAYER_ID, checked === true)}
                />
                <label
                  htmlFor={RAPE_LAYER_ID}
                  className="ml-[15px] text-white text-[12px] font-normal leading-[100%] [font-family:'Futura_PT_Book]"
                >
                  Rape
                </label>
              </div>
              {selectedLayers.includes(RAPE_LAYER_ID) && (
                <p className="ml-[31px] mt-1 text-[11px] text-white/60 leading-snug [font-family:'Futura PT']">
                  FBI, reported rapes per 100k people. {RAPE_UNDERREPORTING_NOTE} Gray states have under {FBI_STATE_MIN_COVERAGE_PCT}% of residents covered by reporting agencies.
                </p>
              )}
            </div>

            <div className="ml-4">
              <div className="mt-2 flex items-center">
                <Checkbox
                  id={HUMAN_TRAFFICKING_LAYER_ID}
                  className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                  checked={selectedLayers.includes(HUMAN_TRAFFICKING_LAYER_ID)}
                  onCheckedChange={(checked) => onLayerToggle?.(HUMAN_TRAFFICKING_LAYER_ID, checked === true)}
                />
                <label
                  htmlFor={HUMAN_TRAFFICKING_LAYER_ID}
                  className="ml-[15px] text-white text-[12px] font-normal leading-[100%] [font-family:'Futura_PT_Book]"
                >
                  Human Trafficking
                </label>
              </div>
              {selectedLayers.includes(HUMAN_TRAFFICKING_LAYER_ID) && (
                <p className="ml-[31px] mt-1 text-[11px] text-white/60 leading-snug [font-family:'Futura PT']">
                  FBI NIBRS, commercial sex and forced labor offenses per 100k people. {HUMAN_TRAFFICKING_UNDERREPORTING_NOTE} Gray states have under {FBI_STATE_MIN_COVERAGE_PCT}% of residents covered by reporting agencies, or recorded no offenses under these codes.
                </p>
              )}
            </div>

            <div className="ml-4">
              <div className="mt-2 flex items-center left">
                <Checkbox
                  id="missing-persons-data"
                  checked={showMissingPersonsData}
                  onCheckedChange={() =>
                    onToggleMissingPersonsData()
                  }                  
                  className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                />

                <label className="ml-[15px] text-white text-[12px] font-normal leading-[100%] [font-family:'Futura_PT_Book]">
                  Missing Persons
                </label>
              </div>
            </div>

            <div className="ml-4">
              <div className="mt-2 flex items-center">
                <Checkbox
                  id={SUICIDE_LAYER_ID}
                  className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                  checked={selectedLayers.includes(SUICIDE_LAYER_ID)}
                  onCheckedChange={(checked) => onLayerToggle?.(SUICIDE_LAYER_ID, checked === true)}
                />
                <label
                  htmlFor={SUICIDE_LAYER_ID}
                  className="ml-[15px] text-white text-[12px] font-normal leading-[100%] [font-family:'Futura_PT_Book]"
                >
                  Suicide
                </label>
              </div>
              {selectedLayers.includes(SUICIDE_LAYER_ID) && (
                <p className="ml-[31px] mt-1 text-[11px] text-white/60 leading-snug [font-family:'Futura PT']">
                  CDC death certificates, deaths per 100k by county, 2019–present. Use the timeline to pick the year. Crisis support: call or text 988.
                </p>
              )}
              {selectedLayers.includes(SUICIDE_LAYER_ID) && (
                <div className="ml-6 mt-2 mb-1 flex items-center">
                  <Checkbox
                    id={SUICIDE_FIREARM_LAYER_ID}
                    className="h-3.5 w-3.5 border border-white/60 bg-white/10 text-white"
                    checked={selectedLayers.includes(SUICIDE_FIREARM_LAYER_ID)}
                    onCheckedChange={(checked) => onLayerToggle?.(SUICIDE_FIREARM_LAYER_ID, checked === true)}
                  />
                  <label
                    htmlFor={SUICIDE_FIREARM_LAYER_ID}
                    className="ml-2 text-white/90 text-[11px] leading-[100%] [font-family:'Futura PT']"
                  >
                    Firearm suicides only
                  </label>
                </div>
              )}
            </div>

            <div className="ml-4">
              <div className="mt-2 flex items-center">
                <Checkbox
                  id="mass-shootings"
                  className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                  checked={selectedLayers.includes("mass-shootings")}
                  onCheckedChange={(checked) => onLayerToggle?.("mass-shootings", checked === true)}
                />
                <label
                  htmlFor="mass-shootings"
                  className="ml-[15px] text-white text-[12px] font-normal leading-[100%] [font-family:'Futura_PT_Book]"
                >
                  Mass Shootings
                </label>
              </div>
              {selectedLayers.includes("mass-shootings") && (
                <p className="ml-[31px] mt-1 text-[11px] text-white/60 leading-snug [font-family:'Futura PT']">
                  Gun Violence Archive, 2014–present. 4+ victims shot. Circle size = total victims.
                </p>
              )}
            </div>

            <div className="ml-4">
              <div className="mt-2 flex items-center">
                <Checkbox
                  id={KIDNAPPINGS_LAYER_ID}
                  className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                  checked={selectedLayers.includes(KIDNAPPINGS_LAYER_ID)}
                  onCheckedChange={(checked) => onLayerToggle?.(KIDNAPPINGS_LAYER_ID, checked === true)}
                />
                <label
                  htmlFor={KIDNAPPINGS_LAYER_ID}
                  className="ml-[15px] text-white text-[12px] font-normal leading-[100%] [font-family:'Futura_PT_Book]"
                >
                  Kidnappings
                </label>
              </div>
              {selectedLayers.includes(KIDNAPPINGS_LAYER_ID) && (
                <p className="ml-[31px] mt-1 text-[11px] text-white/60 leading-snug [font-family:'Futura PT']">
                  {KIDNAPPINGS_NOTE} Circle size = victims.
                </p>
              )}
            </div>

            <div className="ml-4">
              <div className="mt-2 flex items-center left">
                <Checkbox
                  id="police-killings"
                  checked={showPoliceKillingData}
                  onCheckedChange={() =>
                    onTogglePoliceKillingData()
                  }
                  className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                />

                <span className="ml-[15px] text-white text-[12px] font-normal leading-[100%] [font-family:'Futura_PT_Book]">
                  Police Killings
                </span>
              </div>
              <div className="mt-2 flex items-center">
                <Checkbox
                  id="fatal-police-shootings"
                  checked={showPoliceShootings}
                  onCheckedChange={onTogglePoliceShootings}
                  className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                />
                <label htmlFor="fatal-police-shootings" className="ml-[15px] text-white text-[12px] font-normal leading-[100%] [font-family:'Futura_PT_Book]">
                  Fatal Police Shootings
                </label>
              </div>
            </div>

            <div className="ml-4">
              <div className="mt-2 flex items-center">
                <Checkbox
                  id="alpr-cameras"
                  className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                  checked={selectedLayers.includes("alpr-cameras")}
                  onCheckedChange={(checked) => onLayerToggle?.("alpr-cameras", checked === true)}
                />
                <label
                  htmlFor="alpr-cameras"
                  className="ml-[15px] text-white text-[12px] font-normal leading-[100%] [font-family:'Futura_PT_Book]"
                >
                  ALPR Cameras
                </label>
              </div>
              {selectedLayers.includes("alpr-cameras") && (
                <p className="ml-[31px] mt-1 text-[11px] text-white/60 leading-snug [font-family:'Futura PT']">
                  OpenStreetMap. Visible at any zoom.
                </p>
              )}
              {selectedLayers.includes("alpr-cameras") && (
                <div className="ml-6 mt-2 mb-1 flex items-center">
                  <Checkbox
                    id="alpr-flock-only"
                    className="h-3.5 w-3.5 border border-white/60 bg-white/10 text-white"
                    checked={selectedLayers.includes("alpr-flock-only")}
                    onCheckedChange={(checked) => onLayerToggle?.("alpr-flock-only", checked === true)}
                  />
                  <label
                    htmlFor="alpr-flock-only"
                    className="ml-2 text-white/90 text-[11px] leading-[100%] [font-family:'Futura PT']"
                  >
                    Flock Safety only
                  </label>
                </div>
              )}
            </div>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="economy" className="border-0">
          <AccordionTrigger className="py-3 hover:no-underline accordion-trigger">
            <div className="flex items-center">
              <ChevronRight className="accordion-arrow" />
              <span className="text-[20.15px] text-white font-normal font-futura leading-[100%]">
                Economic
              </span>
            </div>
          </AccordionTrigger>
          <AccordionContent className="pt-0 pb-0">
            <div className="ml-4">
              {[
                { id: "income", label: "Annual Income" },
                { id: "high-income-households", label: "High-income households ($200k+)" },
                { id: "unemployment", label: "Unemployment Rate" },
                { id: "poverty-stricken-areas", label: "Poverty-Stricken Areas" },
              ].map((item) => (
                <div key={item.id} className="mt-1.5">
                  <div className="flex items-center">
                    <Checkbox
                      id={`economy-${item.id}`}
                      className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                      checked={selectedLayers.includes(item.id)}
                      onCheckedChange={(checked) =>
                        onLayerToggle?.(item.id, checked === true)
                      }
                    />
                    <label
                      htmlFor={`economy-${item.id}`}
                      className="ml-[15px] text-white text-[12px] font-normal leading-[100%] [font-family:'Futura PT']"
                    >
                      {item.label}
                    </label>
                  </div>
                  {item.id === "poverty-stricken-areas"
                    && selectedLayers.includes(item.id) && (
                      <label className="ml-[31px] mt-2 flex items-center gap-2 text-[11px] text-white/80">
                        Estimate year
                        <select
                          aria-label="Poverty estimate year"
                          className="rounded-md border border-white/70 bg-[#0c1022] text-white text-[11px] px-2 py-1 outline-none focus:ring-1 focus:ring-white/40"
                          value={povertyYear == null ? "latest" : String(povertyYear)}
                          onChange={(event) => {
                            onPovertyYearChange(
                              event.target.value === "latest"
                                ? null
                                : Number(event.target.value),
                            );
                          }}
                        >
                          <option value="latest">
                            {povertyLatestYear == null
                              ? "Most recent"
                              : `Most recent (${povertyLatestYear})`}
                          </option>
                          {povertyAvailableYears
                            .filter((year) => year !== povertyLatestYear)
                            .slice()
                            .sort((a, b) => b - a)
                            .map((year) => (
                              <option className="text-black" key={year} value={year}>
                                {year}
                              </option>
                            ))}
                        </select>
                      </label>
                    )}
                </div>
              ))}
              <div className="mt-1.5 flex items-center">
                <Checkbox
                  id="economics-billionaires"
                  className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                  checked={selectedLayers.includes("billionaires")}
                  onCheckedChange={(checked) =>
                    onLayerToggle?.("billionaires", checked === true)
                  }
                />
                <label
                  htmlFor="economics-billionaires"
                  className="ml-[15px] text-white text-[12px] font-normal leading-[100%] [font-family:'Futura PT']"
                >
                  Billionaires
                </label>
              </div>
              <div className="mt-1.5 flex items-center pb-2">
                <Checkbox
                  id="economics-sp500"
                  className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                  checked={selectedLayers.includes("sp500")}
                  onCheckedChange={(checked) =>
                    onLayerToggle?.("sp500", checked === true)
                  }
                />
                <label
                  htmlFor="economics-sp500"
                  className="ml-[15px] text-white text-[12px] font-normal leading-[100%] [font-family:'Futura PT']"
                >
                  S&amp;P 500 Companies
                </label>
              </div>
            </div>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="social" className="border-0">
          <AccordionTrigger className="py-3 hover:no-underline accordion-trigger">
            <div className="flex items-center">
              <ChevronRight className="accordion-arrow" />
                <span className="text-[20.15px] text-white font-normal font-futura leading-[100%]">
                  Social
              </span>
            </div>
          </AccordionTrigger>
          <AccordionContent className="pt-0 pb-0">
            <div className="ml-4">
              <div className="mt-2 flex items-center left">
                <Checkbox
                  id="consent-age"
                  checked={showConsentAgeData}
                  onCheckedChange={() =>
                    onToggleConsentAgeData()
                  }                  
                  className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                />

                <span className="ml-[15px] text-white text-[12px] font-normal leading-[100%] [font-family:'Futura_PT_Book]">
                  Age of Consent
                </span>
              </div>

              {socialMapItems.map((item) => (
                <div key={item.id} className="mt-2">
                  <div className="flex items-center">
                  <Checkbox
                    id={`social-${item.id}`}
                    checked={selectedLayers.includes(item.id)}
                    onCheckedChange={(c) =>
                      onLayerToggle?.(item.id, c === true)
                    }
                    className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                  />
                  <label
                    htmlFor={`social-${item.id}`}
                    className="ml-[15px] text-white text-[12px] font-normal leading-snug [font-family:'Futura PT]"
                  >
                    {item.label}
                  </label>
                </div>

                  {item.id === "poverty-rate" &&
                    selectedLayers.includes("poverty-rate") && (
                      <div className="ml-8 mt-2">
                        <label htmlFor="social-poverty-year" className="text-white text-xs mr-2">
                          Year:
                        </label>
                        <select
                          id="social-poverty-year"
                          value={socialPovertyYear}
                          onChange={(e) => onSocialPovertyYearChange(Number(e.target.value))}
                          className="bg-slate-800 text-white rounded p-1 text-xs"
                        >
                          {[2025, ...Array.from({ length: 25 }, (_, i) => 2024 - i), 1999, 1998, 1997, 1995, 1993, 1989].map((year) => (
                            <option key={year} value={year}>{year}</option>
                          ))}
                        </select>
                      </div>
                    )}

                  {item.id === "median-income" &&
                    selectedLayers.includes("median-income") && (
                      <div className="ml-8 mt-2">
                        <label htmlFor="median-income-year" className="text-white text-xs mr-2">
                          Year:
                        </label>
                        <select
                          id="median-income-year"
                          value={medianIncomeYear}
                          onChange={(e) => onMedianIncomeYearChange(Number(e.target.value))}
                          className="bg-slate-800 text-white rounded p-1 text-xs"
                        >
                          {[2025, ...Array.from({length: 25}, (_, i) => 2024 - i), 1999, 1998, 1997, 1995, 1993, 1989].map((year) => (
                            <option key={year} value={year}>{year}</option>
                          ))}
                        </select>
                      </div>
                    )}
                </div>
              ))}
            </div>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="health" className="border-0">
          <AccordionTrigger className="py-3 hover:no-underline accordion-trigger">
            <div className="flex items-center">
              <ChevronRight className="accordion-arrow" />
              <span className="text-[20.15px] text-white font-normal font-futura leading-[100%]">
                Health
              </span>
            </div>
          </AccordionTrigger>
          <AccordionContent className="pt-0 pb-0">
            <div className="ml-4">
              {healthItems.map((item) => (
                <div key={item.id} className="flex items-center mt-1.5">
                  <Checkbox
                    id={item.id}
                    className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                    checked={selectedLayers.includes(item.id)}
                    onCheckedChange={(checked) =>
                      onLayerToggle?.(item.id, checked === true)
                    }
                  />
                  <label
                    htmlFor={item.id}
                    className="ml-[15px] text-white text-[12px] font-normal leading-[100%] [font-family:'Futura PT']"
                  >
                    {item.label}
                  </label>
                </div>
              ))}
            </div>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="political" className="border-0">
          <AccordionTrigger className="py-3 hover:no-underline accordion-trigger">
            <div className="flex items-center">
              <ChevronRight className="accordion-arrow" />
              <span className="text-[20.15px] text-white font-normal font-futura leading-[100%]">
                Political
              </span>
            </div>
          </AccordionTrigger>
          <AccordionContent className="pt-0 pb-0">
            <div className="ml-4 pb-2">
              {politicalTopics.map((item) =>
                item.id === "red-blue-district" ? (
                  <div key={item.id} className="mt-1.5">
                    <div className="flex items-center">
                      <Checkbox
                        id={`political-${item.id}`}
                        className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                        checked={politicalLayerIds.includes(item.id)}
                        onCheckedChange={(checked) =>
                          onPoliticalLayerToggle(item.id, checked === true)
                        }
                      />
                      <label
                        htmlFor={`political-${item.id}`}
                        className="ml-[15px] text-white text-[12px] font-normal leading-[100%] [font-family:'Futura PT']"
                      >
                        {item.label}
                      </label>
                    </div>
                    {politicalLayerIds.includes("red-blue-district") && (
                      <label className="mt-2 ml-7 block">
                        <span className="text-white/70 text-[11px] block mb-1 [font-family:'Futura PT']">
                          Show
                        </span>
                        <select
                          className="w-full max-w-[240px] rounded-md border border-white/70 bg-white/10 text-white text-[11px] px-2 py-1 outline-none focus:ring-1 focus:ring-white/40 focus:border-white"
                          value={houseDistrictPartyMode}
                          onChange={(e) =>
                            onHouseDistrictPartyModeChange(
                              e.target.value as HouseDistrictPartyMode
                            )
                          }
                        >
                          <option className="text-black" value="both">
                            Both (red and blue)
                          </option>
                          <option className="text-black" value="red">
                            Red districts only
                          </option>
                          <option className="text-black" value="blue">
                            Blue districts only
                          </option>
                        </select>
                      </label>
                    )}
                  </div>
                ) : (
                  <div key={item.id} className="flex items-center mt-1.5">
                    <Checkbox
                      id={`political-${item.id}`}
                      className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                      checked={politicalLayerIds.includes(item.id)}
                      onCheckedChange={(checked) =>
                        onPoliticalLayerToggle(item.id, checked === true)
                      }
                    />
                    <label
                      htmlFor={`political-${item.id}`}
                      className="ml-[15px] text-white text-[12px] font-normal leading-[100%] [font-family:'Futura PT']"
                    >
                      {item.label}
                    </label>
                  </div>
                )
              )}
              {politicalLayerIds.includes("governors") && (
                <p className="mt-2 text-white/60 text-[10px] leading-snug max-w-[280px]">
                  One pin per state (current governor); green ring on the map. Refresh:{" "}
                  <code className="text-white/80">npm run data:governors</code>
                </p>
              )}
              {politicalLayerIds.includes("red-blue-district") && (
                <p className="mt-2 text-white/60 text-[10px] leading-snug max-w-[280px]">
                  119th district shapes (Census); party from current voting members where
                  listed. Vacant seats and non‑R/D members appear slate when &quot;Both&quot;
                  is selected.
                </p>
              )}
              {politicalLayerIds.includes("house") && (
                <p className="mt-2 text-white/60 text-[10px] leading-snug max-w-[280px]">
                  One pin per voting district (50 states only; 435 apportioned seats).
                  Non-voting delegates (D.C., territories) are excluded. Pin count can
                  be under 435 when seats are vacant.
                </p>
              )}
              {politicalLayerIds.includes("supreme-court") && (
                <p className="mt-2 text-white/60 text-[10px] leading-snug max-w-[280px]">
                  Nine current justices; pins use birth/home-state anchors (spread when
                  multiple share a state). Chief Justice stacks above when overlapping.
                </p>
              )}
              {politicalLayerIds.includes("gerrymandering") && (
                <p className="mt-2 text-white/60 text-[10px] leading-snug max-w-[280px]">
                  Every current U.S. House district (119th Congress) is drawn from Census shapes
                  so you can see full boundaries—not counties. Violet pins mark educational case
                  spots; tap a district or pin for details.
                </p>
              )}
              {politicalLayerIds.includes("electoral-college") && (
                <p className="mt-2 text-white/60 text-[10px] leading-snug max-w-[280px]">
                  2024 presidential results by state: red/blue by statewide winner, darker =
                  larger margin (CNN-style). Contiguous 48 + DC; Alaska &amp; Hawaii same
                  data in corner insets.
                </p>
              )}
              {unwiredPoliticalSelections.length > 0 && (
                <p className="mt-2 text-white/60 text-[10px] leading-snug max-w-[280px]">
                  Map layer for this topic is not wired yet.
                </p>
              )}
            </div>
          </AccordionContent>
        </AccordionItem>

{/* 
        {collapsedCategories.map((category) => (
          <AccordionItem
            key={category.id}
            value={category.id}
            className="border-0"
          >
            <AccordionTrigger className="py-3 hover:no-underline accordion-trigger">
              <div className="flex items-center">
                <ChevronRight className="accordion-arrow" />
                <span className="text-[17px] text-white font-normal leading-[100%] [font-family:'Futura_PT_Book]">
                {/* <img
                  className="w-1.5 h-[11px] mr-1"
                  alt="Graphics"
                  src="/figmaAssets/graphics-1.svg"
                />
                <span className="text-[22.8px] text-white font-normal leading-[100%] [font-family:'Futura_PT_Book]">
                {category.label}
                </span>
              </div>
            </AccordionTrigger>
          </AccordionItem>
        ))} */}

        <AccordionItem value="census" className="border-0">
          <AccordionTrigger className="py-3 hover:no-underline accordion-trigger">
            <div className="flex items-center">
              <ChevronRight className="accordion-arrow" />
              {/* <span className="text-[17px] text-white font-normal [font-family:'Futura PT]">
              {/* <img
                className="w-[11px] h-1.5 mr-1.5"
                alt="Graphics"
                src="/figmaAssets/graphics.svg"
              /> */}
              <span className="text-[20.15px] text-white font-normal [font-family:'Futura PT]">
                Census
              </span>
            </div>
          </AccordionTrigger>
          <AccordionContent className="pt-0 pb-0">
            <div className="ml-4 pb-24">
              {/* Subcategory: By race */}
              <span className="text-white/70 text-[11px] font-futura block mt-1 mb-1">
                By race
              </span>
              {censusItems.map((item) => {
                const metricKey = censusMetricMap[item.id] ?? null;
                const isActive = selectedRaceCensusId === item.id;
                return (
                  <div
                    key={item.id}
                    className={`flex items-center mt-1.5 ${raceSectionDisabled ? "opacity-50 pointer-events-none" : ""}`}
                  >
                    <Checkbox
                      id={item.id}
                      className="h-4 w-4 border border-white/70 bg-white/10 text-white"
                      checked={isActive}
                      disabled={raceSectionDisabled || (metricKey == null && item.id !== "all")}
                      onCheckedChange={(checked) => {
                        if (item.id === "all") {
                          if (checked) {
                            onSelectedRaceCensusIdChange("all");
                            onSelectedAgeGroupChange(null);
                            onSelectedSexIdChange(null);
                            onSetChoroplethActive(false);
                          }
                          return;
                        }
                        if (!metricKey) return;
                        const next = Boolean(checked);
                        if (next) {
                          onSelectedRaceCensusIdChange(item.id);
                          onChoroplethMetricChange(metricKey);
                          onSelectedAgeGroupChange(null);
                          onSelectedSexIdChange(null);
                          onSetChoroplethActive(true);
                        } else {
                          onSelectedRaceCensusIdChange("all");
                          if (!selectedAgeGroupId && !selectedSexId)
                            onSetChoroplethActive(false);
                        }
                      }}
                    />
                    <label
                      htmlFor={item.id}
                      className="ml-[15px] text-white text-[12px] font-normal leading-[100%] [font-family:'Futura PT]"
                    >
                      {item.label}
                    </label>
                  </div>
                );
              })}
              {/* Subcategory: By age (total population, separate from race) */}
              <span className={`text-white/70 text-[11px] font-futura block mt-4 mb-1 ${ageSectionDisabled ? "opacity-50" : ""}`}>
                By age
              </span>
              {CENSUS_AGE_GROUPS.map((age) => (
                <div
                  key={age.id}
                  className={`flex items-center mt-0.5 ${ageSectionDisabled ? "opacity-50 pointer-events-none" : ""}`}
                >
                  <Checkbox
                    id={`census-age-${age.id}`}
                    className="h-3.5 w-3.5 border border-white/60 bg-white/10 text-white"
                    checked={selectedAgeGroupId === age.id}
                    disabled={ageSectionDisabled}
                    onCheckedChange={(checked) => {
                      if (checked) {
                        onSelectedRaceCensusIdChange("all");
                        onSelectedSexIdChange(null);
                        onSelectedAgeGroupChange(age.id);
                        onSetChoroplethActive(true);
                      } else {
                        onSelectedAgeGroupChange(null);
                        if (selectedRaceCensusId === "all" && !selectedSexId)
                          onSetChoroplethActive(false);
                      }
                    }}
                  />
                  <label
                    htmlFor={`census-age-${age.id}`}
                    className="ml-2 text-white/90 text-[11px] leading-[100%]"
                  >
                    {age.label}
                  </label>
                </div>
              ))}
              {/* Subcategory: By sex */}
              <span className={`text-white/70 text-[11px] font-futura block mt-4 mb-1 ${sexSectionDisabled ? "opacity-50" : ""}`}>
                By sex
              </span>
              {censusSexItems.map((sex) => (
                <div
                  key={sex.id}
                  className={`flex items-center mt-0.5 ${sexSectionDisabled ? "opacity-50 pointer-events-none" : ""}`}
                >
                  <Checkbox
                    id={`census-sex-${sex.id}`}
                    className="h-3.5 w-3.5 border border-white/60 bg-white/10 text-white"
                    checked={selectedSexId === sex.id}
                    disabled={sexSectionDisabled}
                    onCheckedChange={(checked) => {
                      if (checked) {
                        onSelectedRaceCensusIdChange("all");
                        onSelectedAgeGroupChange(null);
                        onSelectedSexIdChange(sex.id);
                        onSetChoroplethActive(true);
                      } else {
                        onSelectedSexIdChange(null);
                        if (selectedRaceCensusId === "all" && !selectedAgeGroupId)
                          onSetChoroplethActive(false);
                      }
                    }}
                  />
                  <label
                    htmlFor={`census-sex-${sex.id}`}
                    className="ml-2 text-white/90 text-[11px] leading-[100%]"
                  >
                    {sex.label}
                  </label>
                </div>
              ))}
            </div>
          </AccordionContent>
        </AccordionItem>
        </Accordion>
      </div>
    </div>
    </div>
    </div>
  );
};
