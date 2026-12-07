// import env file, and axios (automatic json)
import dotenv from "dotenv";
dotenv.config();

import axios from "axios"
import JSZip from "jszip"
import XLSX from "xlsx"
import Papa from "papaparse"

import { response, Router } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import superfundRoutes from "./superfund.js";
import energyPlantRoutes from "./energyPlants.js";
import sewageDischargeRoutes from "./sewageDischarge.js";
import environmentalRiskRoutes from "./environmentalRisks.js";
import { getStormEventsSummary, getTornadoes, getDebrisFlows } from "../lib/stormEvents.js";
import { getNationalRiskIndexSummary } from "../lib/nationalRiskIndex.js";
import { getWildfires } from "../lib/wildfires.js";
import { getVolcanoes } from "../lib/volcanoes.js";
import { getTsunamis } from "../lib/tsunamis.js";
import { getDroughtSummary } from "../lib/drought.js";
import { getLandslides } from "../lib/landslides.js";
import { getNasaLayers } from "../lib/nasaGibs.js";

import { getCached } from "../utils/dataCache.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const router = Router();

// Adds EPA Superfund sites to the already-mounted environment data routes.
router.use("/superfundSites", superfundRoutes);
// Solar, wind, and hydro generators share one complete EIA reporting snapshot.
router.use("/energyPlants", energyPlantRoutes);
router.use("/sewageDischarge", sewageDischargeRoutes);
router.use(environmentalRiskRoutes);

// Cache for GHG emissions data
let ghgEmissionsCache = null;

// Cache for oil spills data
let oilSpillsCache = null;
let heartDiseaseMortalityCache = null;
let heartDiseaseMortalityCacheAt = 0;
const HEART_DISEASE_MORTALITY_CACHE_MS = 24 * 60 * 60 * 1000;

// Test Command
router.get('/test', (req, res) => {
    const testResponse = { "response": "Success: Viewing Environment Data" };
    res.json(testResponse);
})

// US state centroids (approx) - for stateCode lookup when lat/long not provided
const US_STATE_CENTROIDS = {
    AL: [32.3182, -86.9023], AK: [64.8378, -153.4937], AZ: [34.0489, -111.0937], AR: [35.2010, -91.8318],
    CA: [36.7783, -119.4179], CO: [39.1130, -105.3110], CT: [41.6032, -73.0877], DE: [38.9108, -75.5277],
    FL: [27.6648, -81.5158], GA: [32.1574, -82.9071], HI: [19.8968, -155.5828], ID: [44.0682, -114.7420],
    IL: [40.6331, -89.3985], IN: [40.2672, -86.1349], IA: [41.8780, -93.0977], KS: [38.5266, -96.7265],
    KY: [37.6681, -84.6701], LA: [31.1695, -91.8678], ME: [45.2538, -69.4455], MD: [39.0458, -76.6413],
    MA: [42.4072, -71.3824], MI: [43.3266, -84.5361], MN: [46.7296, -94.6859], MS: [32.3547, -89.3985],
    MO: [37.9643, -91.8318], MT: [46.8797, -110.3626], NE: [41.4925, -99.9018], NV: [38.8026, -116.4194],
    NH: [43.1939, -71.5724], NJ: [40.0583, -74.4057], NM: [34.5199, -105.8701], NY: [43.2994, -74.2179],
    NC: [35.7596, -79.0193], ND: [47.5515, -101.0020], OH: [40.4173, -82.9071], OK: [35.0078, -97.0929],
    OR: [43.8041, -120.5542], PA: [41.2033, -77.1945], RI: [41.5801, -71.4774], SC: [33.8361, -81.1637],
    SD: [43.9695, -99.9018], TN: [35.5175, -86.5804], TX: [31.9686, -99.9018], UT: [39.3210, -111.0937],
    VT: [44.5588, -72.5778], VA: [37.4316, -78.6569], WA: [47.7511, -120.7401], WV: [38.5976, -80.4549],
    WI: [43.7844, -88.7879], WY: [43.0760, -107.2903]
};

// Params: lat & long OR stateCode
router.get('/airQuality', async (req, res) => {
    const { lat, long, stateCode } = req.query;

    let latitude, longitude;

    if (lat != null && long != null) {
        latitude = parseFloat(lat);
        longitude = parseFloat(long);
        if (isNaN(latitude) || isNaN(longitude)) {
            return res.status(400).json({ error: "Latitude and longitude must be numbers" });
        }
    } else if (stateCode) {
        const code = stateCode.toString().trim().toUpperCase();
        const centroid = US_STATE_CENTROIDS[code];
        if (!centroid) {
            return res.status(400).json({ error: `Unknown state code: ${stateCode}. Use a 2-letter US state code (e.g. WY, CA).` });
        }
        [latitude, longitude] = centroid;
    } else {
        return res.status(400).json({ error: "Provide either lat & long or stateCode (e.g. ?lat=41&long=-105 or ?stateCode=WY)" });
    }

    const token = process.env.AQICN_API_TOKEN;
    if (!token) {
        return res.status(500).json({ error: "AQICN_API_TOKEN is not configured. Add it to your .env file." });
    }

    try {
        const response = await axios.get(`https://api.waqi.info/feed/geo:${latitude};${longitude}/`, {
            params: { token }
        });
        res.json(response.data);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: "Failed to fetch air quality data" });
    }
});

// Retrieve current pollen risk and species data using latitude/longitude or state centroid
router.get('/pollen', async (req, res) => {
    const { lat, long, stateCode } = req.query;

    let latitude, longitude;

    if (lat != null && long != null) {
        latitude = parseFloat(lat);
        longitude = parseFloat(long);

        if (isNaN(latitude) || isNaN(longitude)) {
            return res.status(400).json({
                error: "Latitude and longitude must be numbers"
            });
        }
    } else if (stateCode) {
        const code = stateCode.toString().trim().toUpperCase();
        const centroid = US_STATE_CENTROIDS[code];

        if (!centroid) {
            return res.status(400).json({
                error: `Unknown state code: ${stateCode}. Use a 2-letter US state code.`
            });
        }

        [latitude, longitude] = centroid;
    } else {
        return res.status(400).json({
            error: "Provide either lat & long or stateCode"
        });
    }

    const apiKey = process.env.ATMOSPORE_API_KEY;

    if (!apiKey) {
        return res.status(500).json({
            error: "ATMOSPORE_API_KEY is not configured. Add it to your .env file."
        });
    }

    try {
        const today = new Date().toISOString().split("T")[0];

        const response = await axios.get(
            "https://pollenapi.com/v1/pollen",
            {
                params: {
                    lat: latitude,
                    lon: longitude,
                    dt: today,
                    forecast_days: 1,
                    species: "tree,grass,weed"
                },
                headers: {
                    "x-api-key": apiKey
                }
            }
        );

        const current = response.data?.data?.[0];

        if (!current) {
            return res.status(404).json({
                error: "No pollen data available for this location"
            });
        }

        const speciesList = Object.values(current.species || {});

const riskRank = {
    low: 1,
    moderate: 2,
    high: 3,
    "very high": 4,
    very_high: 4
};

const summarizeCategory = (category) => {
    const categorySpecies = speciesList.filter(
        (item) => item.category === category
    );

    if (categorySpecies.length === 0) {
        return {
            risk: "unknown",
            maxValue: 0
        };
    }

    const highestRiskSpecies = categorySpecies.reduce((highest, currentItem) => {
        const currentRisk =
            riskRank[currentItem.risk_level?.toLowerCase()] || 0;

        const highestRisk =
            riskRank[highest.risk_level?.toLowerCase()] || 0;

        return currentRisk > highestRisk ? currentItem : highest;
    });

    const maxValue = Math.max(
        ...categorySpecies.map((item) => Number(item.value) || 0)
    );

    return {
        risk: highestRiskSpecies.risk_level,
        maxValue: Number(maxValue.toFixed(3))
    };
};

const topSpecies = speciesList
    .filter((item) => Number(item.value) > 0)
    .sort((a, b) => Number(b.value) - Number(a.value))
    .slice(0, 5)
    .map((item) => ({
        name: item.display_name,
        category: item.category,
        value: item.value,
        risk: item.risk_level
    }));

res.json({
    location: response.data.meta.location,
    units: response.data.meta.units,
    date: current.date,
    overallRisk: current.overall_risk,
    categories: {
        tree: summarizeCategory("tree"),
        grass: summarizeCategory("grass"),
        weed: summarizeCategory("weed")
    },
    topSpecies
});

    } catch (error) {
        console.error(
            "Pollen API error:",
            error.response?.data || error.message
        );

        res.status(500).json({
            error: "Failed to fetch pollen data"
        });
    }
});

// Retrieve Groundwater Quality Data


router.get("/groundwater", async (req, res) => {
    try {
        const year = (req.query.year || "").toString().trim();

        let datetime;

        if (year && year !== "all") {
            datetime = `${year}-01-01T00:00:00Z/${year}-12-31T23:59:59Z`;
        } else {
            const endDate = new Date();
            const startDate = new Date();
            startDate.setFullYear(endDate.getFullYear() - 1);

            datetime = `${startDate.toISOString()}/${endDate.toISOString()}`;
        }










        const response = await axios.get(
            "https://api.waterdata.usgs.gov/ogcapi/v1/collections/field-measurements/items",
            {
                params: {
                    parameter_code: "72019",
                    datetime,


                    limit: 100,
                    f: "json",
                },
            }
        );

        const groundwaterData = response.data.features
            .filter((feature) => {
                if (!feature.geometry?.coordinates) return false;

                const [longitude, latitude] = feature.geometry.coordinates;

                const continentalUS =
                    latitude >= 24 &&
                    latitude <= 50 &&
                    longitude >= -125 &&
                    longitude <= -66;

                const alaska =
                    latitude >= 51 &&
                    latitude <= 72 &&
                    longitude >= -170 &&
                    longitude <= -130;

                const hawaii =
                    latitude >= 18 &&
                    latitude <= 23 &&
                    longitude >= -161 &&
                    longitude <= -154;

                return continentalUS || alaska || hawaii;
            })
            .map((feature) => {
                const properties = feature.properties;
                const [longitude, latitude] = feature.geometry.coordinates;

                return {
                    siteId: properties.monitoring_location_id,
                    latitude,
                    longitude,
                    depth: Number(properties.value),
                    unit: properties.unit_of_measure,
                    measurementDate: properties.time,
                    approvalStatus: properties.approval_status,
                };
            });

        res.json({
            source: "USGS Water Data",
            parameterCode: "72019",
            description: "Depth to groundwater below land surface",
            count: groundwaterData.length,
            data: groundwaterData,
        });
    } catch (error) {
        console.error(
            "Groundwater API error:",
            error.response?.data || error.message
        );

        res.status(500).json({
            error: "Failed to fetch groundwater data",
        });
    }
});

// Retrieve invasive species occurrence data from USGS NAS
router.get("/invasive-species", async (req, res) => {
    try {
        const US_STATE_NAMES = new Set([
            "Alabama", "Alaska", "Arizona", "Arkansas", "California",
            "Colorado", "Connecticut", "Delaware", "Florida", "Georgia",
            "Hawaii", "Idaho", "Illinois", "Indiana", "Iowa",
            "Kansas", "Kentucky", "Louisiana", "Maine", "Maryland",
            "Massachusetts", "Michigan", "Minnesota", "Mississippi", "Missouri",
            "Montana", "Nebraska", "Nevada", "New Hampshire", "New Jersey",
            "New Mexico", "New York", "North Carolina", "North Dakota", "Ohio",
            "Oklahoma", "Oregon", "Pennsylvania", "Rhode Island", "South Carolina",
            "South Dakota", "Tennessee", "Texas", "Utah", "Vermont",
            "Virginia", "Washington", "West Virginia", "Wisconsin", "Wyoming",
            "District of Columbia"
        ]);
        const year = (req.query.year || "").toString().trim();
        const speciesIds = [514, 549, 551, 713, 963];

        const speciesResults = await Promise.all(
            speciesIds.map((speciesId) =>
                axios.get(
                    "https://nas.er.usgs.gov/api/v2/occurrence/search",
                    {
                        params: {
                            species_ID: speciesId,
                            limit: 100,
                            ...(year && year !== "all" ? { year } : {}),
                        },
                    }
                )
            )
        );

        const invasiveSpeciesData = speciesResults.flatMap((response) =>
            (response.data.results || [])
                .filter(
                    (record) =>
                        Number.isFinite(Number(record.decimalLatitude)) &&
                        Number.isFinite(Number(record.decimalLongitude)) &&
                        US_STATE_NAMES.has(record.state)
                )
                .map((record) => ({
                    occurrenceId: record.key,
                    speciesId: record.speciesID,
                    species: record.commonName,
                    scientificName: record.scientificName,
                    group: record.group,
                    latitude: Number(record.decimalLatitude),
                    longitude: Number(record.decimalLongitude),
                    state: record.state,
                    county: record.county,
                    locality: record.locality,
                    date: record.date,
                    year: record.year,
                    status: record.status,
                    recordType: record.recordType,
                }))
        );

        res.json({
            source: "USGS Nonindigenous Aquatic Species",
            count: invasiveSpeciesData.length,
            data: invasiveSpeciesData,
        });
    } catch (error) {
        console.error(
            "Invasive Species API error:",
            error.response?.data || error.message
        );

        res.status(500).json({
            error: "Failed to fetch invasive species data",
        });
    }
});

// Retrieve invasive plant occurrence data from EDDMapS
router.get("/invasive-plants", async (req, res) => {
    try {
        const year = (req.query.year || "").toString().trim();

        const whereParts = [
            "kingdom = 'Plantae'",
            "countryname = 'United States'"
        ];

        if (year && year !== "all") {
            whereParts.push(
                `obsdate >= TIMESTAMP '${year}-01-01 00:00:00'`
            );
            whereParts.push(
                `obsdate < TIMESTAMP '${Number(year) + 1}-01-01 00:00:00'`
            );
        }

        const response = await axios.get(
            "https://arcgis.eddmaps.org/arcgis/rest/services/Hosted/SirenPro/FeatureServer/0/query",
            {
                params: {
                    where: whereParts.join(" AND "),
                    outFields:
                        "eddsid,commonname,kingdom,genus,species,latitude,longitude,statename,countyname,obsdate,status",
                    returnGeometry: false,
                    resultRecordCount: 500,
                    f: "json",
                },
            }
        );

        const plantData = (response.data.features || [])
            .map((feature) => feature.attributes)
            .filter(
                (record) =>
                    Number.isFinite(Number(record.latitude)) &&
                    Number.isFinite(Number(record.longitude))
            )
            .map((record) => ({
                occurrenceId: record.eddsid,
                category: "Plants",
                species: record.commonname,
                scientificName: `${record.genus || ""} ${record.species || ""}`.trim(),
                latitude: Number(record.latitude),
                longitude: Number(record.longitude),
                state: record.statename,
                county: record.countyname,
                date: record.obsdate
                    ? new Date(record.obsdate).toISOString().split("T")[0]
                    : null,
                year: record.obsdate
                    ? new Date(record.obsdate).getUTCFullYear()
                    : null,
                status: record.status,
            }));

        res.json({
            source: "EDDMapS",
            category: "Plants",
            count: plantData.length,
            data: plantData,
        });
    } catch (error) {
        console.error(
            "EDDMapS invasive plants API error:",
            error.response?.data || error.message
        );

        res.status(500).json({
            error: "Failed to fetch invasive plant data",
        });
    }
});

// Retrieve invasive insect occurrence data from EDDMapS
router.get("/invasive-insects", async (req, res) => {
    try {
        const year = (req.query.year || "").toString().trim();

        const insectSpecies = [
            "spotted lanternfly",
            "emerald ash borer",
            "brown marmorated stink bug",
            "Asian tiger mosquito",
            "red imported fire ant",
        ];

        const speciesResults = await Promise.all(
            insectSpecies.map((commonName) => {
                const whereParts = [
                    `commonname = '${commonName.replace(/'/g, "''")}'`,
                    "countryname = 'United States'",
                    "status = 'Positive'",
                ];

                if (year && year !== "all") {
                    whereParts.push(
                        `obsdate >= TIMESTAMP '${year}-01-01 00:00:00'`
                    );
                    whereParts.push(
                        `obsdate < TIMESTAMP '${Number(year) + 1}-01-01 00:00:00'`
                    );
                }

                return axios.get(
                    "https://arcgis.eddmaps.org/arcgis/rest/services/Hosted/SirenPro/FeatureServer/0/query",
                    {
                        params: {
                            where: whereParts.join(" AND "),
                            outFields:
                                "eddsid,commonname,kingdom,genus,species,latitude,longitude,statename,countyname,obsdate,status",
                            returnGeometry: false,
                            resultRecordCount: 100,
                            f: "json",
                        },
                    }
                );
            })
        );

        const records = speciesResults.flatMap(
            (response) => response.data?.features || []
        );

        const data = records
            .map((feature) => feature.attributes)
            .filter(
                (record) =>
                    record.latitude !== null &&
                    record.longitude !== null
            )
            .map((record) => ({
                occurrenceId: record.eddsid,
                category: "Insects",
                species: record.commonname,
                scientificName:
                    `${record.genus || ""} ${record.species || ""}`.trim(),
                latitude: Number(record.latitude),
                longitude: Number(record.longitude),
                state: record.statename,
                county: record.countyname,
                date: record.obsdate
                    ? new Date(record.obsdate)
                          .toISOString()
                          .split("T")[0]
                    : null,
                year: record.obsdate
                    ? new Date(record.obsdate).getUTCFullYear()
                    : null,
                status: record.status,
            }));

        res.json({
            source: "EDDMapS",
            category: "Insects",
            count: data.length,
            data,
        });
    } catch (error) {
        console.error(
            "Error fetching invasive insect data:",
            error.message
        );

        res.status(500).json({
            error: "Failed to fetch invasive insect data",
        });
    }
});

// Retrieve invasive mammal occurrence data from EDDMapS
router.get("/invasive-mammals", async (req, res) => {
    try {
        const year = (req.query.year || "").toString().trim();

        const mammalSpecies = [
            "pig (feral), wild boar at large",
            "nutria",
            "European rabbit",
            "rhesus macaque",
            "black rat",
        ];

        const speciesResults = await Promise.all(
            mammalSpecies.map((commonName) => {
                const whereParts = [
                    `commonname = '${commonName.replace(/'/g, "''")}'`,
                    "countryname = 'United States'",
                    "status = 'Positive'",
                ];

                if (year && year !== "all") {
                    whereParts.push(
                        `obsdate >= TIMESTAMP '${year}-01-01 00:00:00'`
                    );
                    whereParts.push(
                        `obsdate < TIMESTAMP '${Number(year) + 1}-01-01 00:00:00'`
                    );
                }

                return axios.get(
                    "https://arcgis.eddmaps.org/arcgis/rest/services/Hosted/SirenPro/FeatureServer/0/query",
                    {
                        params: {
                            where: whereParts.join(" AND "),
                            outFields:
                                "eddsid,commonname,kingdom,genus,species,latitude,longitude,statename,countyname,obsdate,status",
                            returnGeometry: false,
                            resultRecordCount: 100,
                            f: "json",
                        },
                    }
                );
            })
        );

        const records = speciesResults.flatMap(
            (response) => response.data?.features || []
        );

        const data = records
            .map((feature) => feature.attributes)
            .filter(
                (record) =>
                    record.latitude !== null &&
                    record.longitude !== null
            )
            .map((record) => ({
                occurrenceId: record.eddsid,
                category: "Mammals",
                species: record.commonname,
                scientificName:
                    `${record.genus || ""} ${record.species || ""}`.trim(),
                latitude: Number(record.latitude),
                longitude: Number(record.longitude),
                state: record.statename,
                county: record.countyname,
                date: record.obsdate
                    ? new Date(record.obsdate)
                        .toISOString()
                        .split("T")[0]
                    : null,
                year: record.obsdate
                    ? new Date(record.obsdate).getUTCFullYear()
                    : null,
                status: record.status,
            }));

        res.json({
            source: "EDDMapS",
            category: "Mammals",
            count: data.length,
            data,
        });
    } catch (error) {
        console.error(
            "Error fetching invasive mammal data:",
            error.response?.data || error.message
        );

        res.status(500).json({
            error: "Failed to fetch invasive mammal data",
        });
    }
});

// Retrieve invasive reptile occurrence data from EDDMapS
router.get("/invasive-reptiles", async (req, res) => {
    try {
        const year = (req.query.year || "").toString().trim();

        const reptileSpecies = [
            "Burmese python",
            "green iguana",
            "Argentine black and white tegu",
            "brown anole",
            "Nile monitor",
        ];

        const speciesResults = await Promise.all(
            reptileSpecies.map((commonName) => {
                const whereParts = [
                    `commonname = '${commonName.replace(/'/g, "''")}'`,
                    "countryname = 'United States'",
                    "status = 'Positive'",
                ];

                if (year && year !== "all") {
                    whereParts.push(
                        `obsdate >= TIMESTAMP '${year}-01-01 00:00:00'`
                    );
                    whereParts.push(
                        `obsdate < TIMESTAMP '${Number(year) + 1}-01-01 00:00:00'`
                    );
                }

                return axios.get(
                    "https://arcgis.eddmaps.org/arcgis/rest/services/Hosted/SirenPro/FeatureServer/0/query",
                    {
                        params: {
                            where: whereParts.join(" AND "),
                            outFields:
                                "eddsid,commonname,kingdom,genus,species,latitude,longitude,statename,countyname,obsdate,status",
                            returnGeometry: false,
                            resultRecordCount: 100,
                            f: "json",
                        },
                    }
                );
            })
        );

        const records = speciesResults.flatMap(
            (response) => response.data?.features || []
        );

        const data = records
            .map((feature) => feature.attributes)
            .filter(
                (record) =>
                    record.latitude !== null &&
                    record.longitude !== null
            )
            .map((record) => ({
                occurrenceId: record.eddsid,
                category: "Reptiles",
                species: record.commonname,
                scientificName:
                    `${record.genus || ""} ${record.species || ""}`.trim(),
                latitude: Number(record.latitude),
                longitude: Number(record.longitude),
                state: record.statename,
                county: record.countyname,
                date: record.obsdate
                    ? new Date(record.obsdate)
                        .toISOString()
                        .split("T")[0]
                    : null,
                year: record.obsdate
                    ? new Date(record.obsdate).getUTCFullYear()
                    : null,
                status: record.status,
            }));

        res.json({
            source: "EDDMapS",
            category: "Reptiles",
            count: data.length,
            data,
        });
    } catch (error) {
        console.error(
            "Error fetching invasive reptile data:",
            error.response?.data || error.message
        );

        res.status(500).json({
            error: "Failed to fetch invasive reptile data",
        });
    }
});

// Retrieve invasive bird occurrence data from EDDMapS
router.get("/invasive-birds", async (req, res) => {
    try {
        const year = (req.query.year || "").toString().trim();

        const birdSpecies = [
            "european starling",
            "monk parakeet",
            "house sparrow",
            "mute swan",
            "Eurasian collared-dove",
        ];

        const speciesResults = await Promise.all(
            birdSpecies.map((commonName) => {
                const whereParts = [
                    `commonname = '${commonName.replace(/'/g, "''")}'`,
                    "countryname = 'United States'",
                    "status = 'Positive'",
                ];

                if (year && year !== "all") {
                    whereParts.push(
                        `obsdate >= TIMESTAMP '${year}-01-01 00:00:00'`
                    );
                    whereParts.push(
                        `obsdate < TIMESTAMP '${Number(year) + 1}-01-01 00:00:00'`
                    );
                }

                return axios.get(
                    "https://arcgis.eddmaps.org/arcgis/rest/services/Hosted/SirenPro/FeatureServer/0/query",
                    {
                        params: {
                            where: whereParts.join(" AND "),
                            outFields:
                                "eddsid,commonname,kingdom,genus,species,latitude,longitude,statename,countyname,obsdate,status",
                            returnGeometry: false,
                            resultRecordCount: 100,
                            f: "json",
                        },
                    }
                );
            })
        );

        const records = speciesResults.flatMap(
            (response) => response.data?.features || []
        );

        const data = records
            .map((feature) => feature.attributes)
            .filter(
                (record) =>
                    record.latitude !== null &&
                    record.longitude !== null
            )
            .map((record) => ({
                occurrenceId: record.eddsid,
                category: "Birds",
                species: record.commonname,
                scientificName:
                    `${record.genus || ""} ${record.species || ""}`.trim(),
                latitude: Number(record.latitude),
                longitude: Number(record.longitude),
                state: record.statename,
                county: record.countyname,
                date: record.obsdate
                    ? new Date(record.obsdate)
                        .toISOString()
                        .split("T")[0]
                    : null,
                year: record.obsdate
                    ? new Date(record.obsdate).getUTCFullYear()
                    : null,
                status: record.status,
            }));

        res.json({
            source: "EDDMapS",
            category: "Birds",
            count: data.length,
            data,
        });
    } catch (error) {
        console.error(
            "Error fetching invasive bird data:",
            error.response?.data || error.message
        );

        res.status(500).json({
            error: "Failed to fetch invasive bird data",
        });
    }
});

// Retrieve invasive amphibian occurrence data from EDDMapS
router.get("/invasive-amphibians", async (req, res) => {
    try {
        const year = (req.query.year || "").toString().trim();

        const amphibianSpecies = [
            "Cuban treefrog",
            "cane toad",
            "American bullfrog",
            "African clawed frog",
        ];

        const speciesResults = await Promise.all(
            amphibianSpecies.map((commonName) => {
                const whereParts = [
                    `commonname = '${commonName.replace(/'/g, "''")}'`,
                    "countryname = 'United States'",
                    "status = 'Positive'",
                ];

                if (year && year !== "all") {
                    whereParts.push(
                        `obsdate >= TIMESTAMP '${year}-01-01 00:00:00'`
                    );
                    whereParts.push(
                        `obsdate < TIMESTAMP '${Number(year) + 1}-01-01 00:00:00'`
                    );
                }

                return axios.get(
                    "https://arcgis.eddmaps.org/arcgis/rest/services/Hosted/SirenPro/FeatureServer/0/query",
                    {
                        params: {
                            where: whereParts.join(" AND "),
                            outFields:
                                "eddsid,commonname,kingdom,genus,species,latitude,longitude,statename,countyname,obsdate,status",
                            returnGeometry: false,
                            resultRecordCount: 100,
                            f: "json",
                        },
                    }
                );
            })
        );

        const records = speciesResults.flatMap(
            (response) => response.data?.features || []
        );

        const data = records
            .map((feature) => feature.attributes)
            .filter(
                (record) =>
                    record.latitude !== null &&
                    record.longitude !== null
            )
            .map((record) => ({
                occurrenceId: record.eddsid,
                category: "Amphibians",
                species: record.commonname,
                scientificName:
                    `${record.genus || ""} ${record.species || ""}`.trim(),
                latitude: Number(record.latitude),
                longitude: Number(record.longitude),
                state: record.statename,
                county: record.countyname,
                date: record.obsdate
                    ? new Date(record.obsdate)
                        .toISOString()
                        .split("T")[0]
                    : null,
                year: record.obsdate
                    ? new Date(record.obsdate).getUTCFullYear()
                    : null,
                status: record.status,
            }));

        res.json({
            source: "EDDMapS",
            category: "Amphibians",
            count: data.length,
            data,
        });
    } catch (error) {
        console.error(
            "Error fetching invasive amphibian data:",
            error.response?.data || error.message
        );

        res.status(500).json({
            error: "Failed to fetch invasive amphibian data",
        });
    }
});

// Retrieve green house gas emissions from factories/mines in different industry sectors
router.get("/ghgEmissions", async (req, res) => {
    try {
      const stateCode = (req.query.stateCode || "").toString().trim().toUpperCase();
      const facilityNameQuery = (req.query.facilityName || "").toString().trim().toLowerCase();

      /*
      if (!stateCode) {
        return res.status(400).json({ error: "Please provide state code" });
      }
        */

      // Download + cache if needed
      if (!ghgEmissionsCache) {
        console.log("Downloading and processing GHG emissions data...");

        const response = await axios.get(
          "https://www.epa.gov/system/files/other-files/2024-10/2023_data_summary_spreadsheets.zip",
          { responseType: "arraybuffer" }
        );

        const unZip = await JSZip.loadAsync(response.data);
        const fileName = Object.keys(unZip.files).find(
          (name) =>
            name.toLowerCase().includes("ghgp_data_2023") && name.endsWith(".xlsx")
        );

        if (!fileName) {
          return res.status(404).json({ error: "File not found" });
        }

        const bytes = await unZip.files[fileName].async("arraybuffer");
        const workbook = XLSX.read(bytes, { type: "arraybuffer" });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        const rows = XLSX.utils.sheet_to_json(sheet, {
          header: 1,
          defval: "",
        });

        const headerRowIndex = 3;
        const headers = rows[headerRowIndex];
        const dataRows = rows.slice(headerRowIndex + 1);

        const jsonData = dataRows.map((row) => {
          const obj = {};
          headers.forEach((h, i) => {
            obj[h] = row[i];
          });
          return obj;
        });

        ghgEmissionsCache = jsonData;
        console.log("GHG emissions data cached successfully");
      }

      // Helper to get state abbreviation from a row
      const getRowStateCode = (row) => {
        const fromAbbrev = (row["State abbreviation"] || row["State Abbreviation"] || "").toString().trim().toUpperCase();
        const fromState = (row["State"] || "").toString().trim().toUpperCase();
        return fromAbbrev || fromState;
      };

      // Filter rows for this state
      let facilities = ghgEmissionsCache;

      // Optional: further filter by facility name if query provided
      if (facilityNameQuery) {
        facilities = facilities.filter((row) => {
          const facilityName = (row["Facility Name"] || "").toString().trim().toLowerCase();
          return facilityName.includes(facilityNameQuery);
        });
      }

      if (facilities.length === 0) {
        return res.status(404).json({ error: "No facilities found for this state" });
      }

      // Map to shape expected by GhgEmissionsMarkers.tsx
      const result = facilities.map((row, idx) => ({
        id: row["Facility ID"] || `${stateCode}-${idx}`,
        facilityName: row["Facility Name"] || "",
        industryType: row["Industry Type (sectors)"] || "",
        totalReportedDirectEmissions: row["Total reported direct emissions"] || "",
        co2EmissionsNonBiogenic: row["CO2 emissions (non-biogenic) "] || "",
        methaneEmissionsCH4: row["Methane (CH4) emissions "] || "",
        nitrousOxideEmissionsN2O: row["Nitrous Oxide (N2O) emissions"] || "",
        latitude: Number(row["Latitude"]),
        longitude: Number(row["Longitude"]),
      }));

      res.json({ ghgEmissions: result });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: error.message || "Internal server error" });
    }
  });

const facilityCodes = {
    1: "Hazardous Waste Combustion Facilities",
    3: "Municipal Solid Waste (MSW) Combustion Facilities",
    4: "Medical/ Biohazardous Waste Incinerators",
    6: "Municipal Solid Waste (MSW) Landfills",
    9: "Publicly Owned Treatment Works (POTW)",
    10: "Federally Owned Treatment Works (FOTW)",
    16: "Electric Arc Furnaces",
    21: "Commercial Radioactive Waste Disposal Facilities",
    22: "Federal Radioactive Waste Disposal Facilities",
    30: "Industrial Waste Landfills",
    31: "Sewage Sludge Incinerators",
    34: "Composting",
    41: "Sewage Treatment Plants",
    42: "Cement Kilns",
    43: "Industrial Solid Waste Incineration Units"
}

// Facility type IDs whose data is updated from 2024+
const facilityTypeIDs = [
    1,  // Hazardous Waste Combustion Facilities
    3,  // Municipal Solid Waste Landfills
    9,  // Publicly Owned Treatment Works
    10, // Federally Owned Treatment Works
    16, // Electric Arc Furnaces
    21, // Commercial Radioactive Waste Disposal Facilities
    22, // Federal Radioactive Waste Disposal Facilities
    30, // Industrial Waste Landfills
    31, // Sewage Sludge Incinerators
    34, // Composting
    41, // Sewage Treatment Plants
    42, // Cement Kilns
    43  // Industrial Solid Waste Incineration Units
]

const US_STATE_ABBREVIATIONS = [
    "AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA",
    "HI","ID","IL","IN","IA","KS","KY","LA","ME","MD",
    "MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ",
    "NM","NY","NC","ND","OH","OK","OR","PA","RI","SC",
    "SD","TN","TX","UT","VT","VA","WA","WV","WI","WY"
];

// Return information on the various waste sites
router.get('/wasteTreatmentDisposalSites', async(req, res) => {

    try {
        const allFacilities = [];

        /*
        if (!stateCode) {
            return res.status(400).json({ error: "Missing 'state code' query parameter"})
        }
            */

        for (const stateCode of US_STATE_ABBREVIATIONS) {
            const promises = facilityTypeIDs.map(facilityId =>
                axios.get("https://iwaste.epa.gov/api/facilities", {
                    params: {
                        facilityId: facilityId,
                        stateCode: stateCode,
                        format: "json"
                    }
                })
            )

            // Get all the responses from the api
            const responses = await Promise.all(promises)

            // set used instead of array for faster lookup
            const seenIds = new Set()

            // Store all the facilities in an array with no duplicates
            responses.forEach(response => {
                const data = response.data?.data ?? []
                data.forEach(facility => {
                    if (!seenIds.has(facility.id)) {
                        seenIds.add(facility.id)
                        allFacilities.push(facility)
                    }
                })
            })
        };

        console.log(allFacilities.length);

        // Clean data and format the response
        const result = allFacilities
            .filter(f => f.latitude != null && f.longitude != null)
            .map(f => {
                const facilitySubIds = (f.facilitySubtypeIds || "").toString().split(",").map(s => parseInt(s.trim(), 10)).filter(n => !isNaN(n))   // split up string and convert to numbers
                const facilityType = facilitySubIds.map(id => facilityCodes[id]).filter(Boolean).join(", ") || null    // map the ids to the facility codes
                return {
                    id: f.id,
                    name: f.name ?? null,
                    city: f.city ?? null,
                    county: f.county ?? null,
                    address: [f.streetAddress, f.city, f.stateCode, f.zipCode].filter(Boolean).join(", ") || null,
                    latitude: parseFloat(f.latitude),
                    longitude: parseFloat(f.longitude),
                    facilityType: facilityType || null
                }
            })
        console.log(result);
        res.json(result)

    } catch (error) {
        console.error(error)
        res.status(500).json({ error: "Failed to fetch facilities" })
    }

})

// Retrieve coal mine data inlcuding company, production type, and location
router.get('/coalmines', async(req, res) => {
    try {
        const stateCode = req.query.stateCode

        if(!stateCode) {
            return res.status(400).json({ error: "Missing 'state code' query parameter"})
        }

        // Fetch coal mine data
        const response = await axios.get("https://api.eia.gov/v2/coal/mine-production/data/", {
        params: {
            frequency: "annual",
            start: 2023,
            "data[]": [
              "latitude",
              "longitude",
              "operating-company",
              "production"
            ],
            "facets[mineStatusId][]": "ACT",
            "facets[stateId][]": stateCode,
            "sort[0][column]": "period",
            "sort[0][direction]": "desc",
            api_key: process.env.EIA_API_KEY
        }
    })

        // Trim response to only include the requested fields
        const trimResponse = response.data.response.data.map(mine => ({
            mineName: mine.mineName,
            mineTypeDescription: mine.mineTypeDescription,
            mineStatusDescription: mine.mineStatusDescription,
            latitude: mine.latitude,
            longitude: mine.longitude,
            operatingCompany: mine["operating-company"],
            production: mine.production,
            productionUnits: mine["productionunits"]
        }))

        res.json(trimResponse)

    } catch (error) {
        console.error(error);
        res.status(500).json({ error: error.message })
    }
})

router.get('/oilSpills', async (req, res) => {
    try {
        // Check if we have data is already downloaded
        if (!oilSpillsCache) {
            console.log("Downloading and processing oil spills data...");

            const url = "https://incidentnews.noaa.gov/raw/incidents.csv";

            // Fetch CSV as text
            const response = await axios.get(url, { responseType: "text" })
            const csvText = response.data

            // Parse CSV with papaparse
            const parsed = Papa.parse(csvText, {
                header: true,        // use first row as headers
                skipEmptyLines: true
            });

            // Cache the parsed data
            oilSpillsCache = parsed.data;
            console.log("Oil spills data cached successfully");
        }

        // Filter for spills in 2025 using cached data
        const spills2025 = oilSpillsCache.filter(row => {
            const dateStr = row.Date || row["open_date"] || "";
            if (!dateStr) return false;
            return new Date(dateStr).getFullYear() === 2025;
        });

        if (spills2025.length === 0) return res.status(404).json({ error: "No spills found for 2025" });

        // Return only the requested fields
        const allowedFields = ['id', 'open_date', 'name', 'location', 'lat', 'lon', 'threat', 'commodity', 'description'];
        const limitedSpills = spills2025.map(row => {
            const out = {};
            for (const key of allowedFields) {
                out[key] = row[key] ?? null;
            }
            return out;
        });

        res.json(limitedSpills);

    } catch (error) {
        console.error(error);
        res.status(500).json({ error: error.message });
    }
})


// Retrieve drinking water safety information and violations for public water systems
// Helps users understand if an area has safe drinking water or any violations
/*router.get('/drinkingWater', async(req, res) => {
    try {
        const stateCode = req.query.stateCode;
        const countyName = req.query.countyName;

        if(!stateCode) {
            return res.status(400).json({ error: "Missing 'stateCode' query parameter. Provide a 2-letter state code (e.g., 'CA', 'NY', 'TX')"})
        }

        // Build the EPA DMAP service URL
        // 'A' in pws_activity_code means Active systems
        // This query gets active water systems with their violations
        let url;
        if (countyName) {
            // Query by state and county
            url = `https://data.epa.gov/dmapservice/sdwis.water_system/state_code/equals/${stateCode}/county/equals/${encodeURIComponent(countyName)}/pws_activity_code/equals/A/left/sdwis.violation/pwsid/equals/pwsid/json`;
        } else {
            // Query by state only
            url = `https://data.epa.gov/dmapservice/sdwis.water_system/state_code/equals/${stateCode}/pws_activity_code/equals/A/left/sdwis.violation/pwsid/equals/pwsid/json`;
        }

        const response = await axios.get(url);
        const waterSystemsData = response.data;

        if (!waterSystemsData || waterSystemsData.length === 0) {
            return res.status(404).json({
                error: `No active public water systems found${countyName ? ` in ${countyName}, ${stateCode}` : ` in ${stateCode}`}`
            });
        }

        // Deduplicate facilities by pwsid (keep only one instance per facility)
        const uniqueFacilities = {};
        waterSystemsData.forEach(system => {
            const pwsid = system.pwsid;
            if (!uniqueFacilities[pwsid]) {
                uniqueFacilities[pwsid] = system;
            } else {
                // If duplicate found, merge violations from both
                const existingViolations = uniqueFacilities[pwsid].sdwis_violation || [];
                const newViolations = system.sdwis_violation || [];
                uniqueFacilities[pwsid].sdwis_violation = [...existingViolations, ...newViolations];
            }
        });

        // Process the data to provide clear safety information
        const processedSystems = Object.values(uniqueFacilities).map(system => {
            let violations = system.sdwis_violation || [];

            // Sort violations by date (most recent first)
            violations.sort((a, b) => {
                const dateA = new Date(a.violation_date || 0);
                const dateB = new Date(b.violation_date || 0);
                return dateB - dateA; // Most recent first
            });

            // Filter out violations without valid dates for display purposes
            const validViolations = violations.filter(v => {
                if (!v.violation_date) return false;
                const date = new Date(v.violation_date);
                return !isNaN(date.getTime());
            });

            // Get the most recent violation date
            const mostRecentDate = validViolations.length > 0 && validViolations[0].violation_date
                ? new Date(validViolations[0].violation_date)
                : null;

            // Categorize violations by type
            // Compliance status codes: 'O' = Open/Active violation, 'K' = Known violation, 'R' = Resolved
            const activeViolations = validViolations.filter(v =>
                v.compliance_status_code === 'O' || v.compliance_status_code === 'K'
            );

            const resolvedViolations = validViolations.filter(v =>
                v.compliance_status_code === 'R'
            );

            // Check for recent violations (within last 5 years) even if resolved
            const fiveYearsAgo = new Date();
            fiveYearsAgo.setFullYear(fiveYearsAgo.getFullYear() - 5);
            const recentResolvedViolations = resolvedViolations.filter(v => {
                const vDate = new Date(v.violation_date);
                return vDate >= fiveYearsAgo;
            });

            // Determine safety status based on active violations and recent past violations
            let safetyStatus = 'safe';
            let safetyMessage = 'No active violations detected';

            if (activeViolations.length > 0) {
                // Check for health-based violations (more serious)
                const healthViolations = activeViolations.filter(v =>
                    v.violation_category_code === 'H' ||
                    v.violation_category_code === 'M' ||
                    v.contaminant_code // MCL violations
                );

                if (healthViolations.length > 0) {
                    safetyStatus = 'unsafe';
                    safetyMessage = `Active health-based violations detected. ${activeViolations.length} total active violation(s)`;
                } else {
                    safetyStatus = 'caution';
                    safetyMessage = `Active monitoring/reporting violations. ${activeViolations.length} active violation(s)`;
                }
            } else if (recentResolvedViolations.length > 0) {
                // If no active violations but recent resolved ones, show caution
                safetyStatus = 'caution';
                safetyMessage = `No active violations, but ${recentResolvedViolations.length} violation(s) resolved in the past 5 years`;
            }

            // Include all violations (both active and resolved) in the response
            const allViolations = [...activeViolations, ...resolvedViolations].map(v => ({
                violationId: v.violation_id,
                violationDate: v.violation_date,
                violationCategory: v.violation_category_code,
                violationCategoryDescription: v.violation_category_code === 'H' ? 'Health-based' :
                                              v.violation_category_code === 'M' ? 'Monitoring' :
                                              v.violation_category_code === 'R' ? 'Reporting' : 'Other',
                contaminantCode: v.contaminant_code || null,
                contaminantName: v.contaminant_name || null,
                complianceStatus: v.compliance_status_code,
                complianceStatusDescription: v.compliance_status_code === 'O' ? 'Open/Active' :
                                              v.compliance_status_code === 'K' ? 'Known' : 'Resolved'
            }));

            return {
                pwsId: system.pwsid,
                systemName: system.pws_name || 'Unknown',
                systemType: system.pws_type_code || 'Unknown',
                city: system.city || 'Unknown',
                county: system.county || 'Unknown',
                state: system.state_code || stateCode,
                zipCode: system.zip_code || null,
                populationServed: system.population_served_count || null,
                safetyStatus: safetyStatus,
                safetyMessage: safetyMessage,
                activeViolationsCount: activeViolations.length,
                resolvedViolationsCount: resolvedViolations.length,
                totalViolationsCount: allViolations.length,
                violations: allViolations,
                mostRecentViolationDate: mostRecentDate ? mostRecentDate.toISOString().split('T')[0] : null
            };
        });

        // Calculate overall area safety summary
        const systemsWithViolations = processedSystems.filter(s => s.safetyStatus !== 'safe');
        const overallStatus = systemsWithViolations.length === 0 ? 'safe' :
                             processedSystems.some(s => s.safetyStatus === 'unsafe') ? 'unsafe' : 'caution';

        res.json({
            area: countyName ? `${countyName}, ${stateCode}` : stateCode,
            overallSafetyStatus: overallStatus,
            totalSystems: processedSystems.length,
            systemsWithViolations: systemsWithViolations.length,
            systems: processedSystems,
            summary: {
                safe: processedSystems.filter(s => s.safetyStatus === 'safe').length,
                caution: processedSystems.filter(s => s.safetyStatus === 'caution').length,
                unsafe: processedSystems.filter(s => s.safetyStatus === 'unsafe').length
            }
        });

    } catch (err) {
        console.error(err);
        if (err.response) {
            return res.status(err.response.status || 500).json({
                error: `Failed to fetch drinking water data: ${err.response.statusText || err.message}`
            });
        }
        res.status(500).json({ error: err.message || "Failed to fetch drinking water data" });
    }
})*/

// Source: FEMA National Risk Index, county risk ratings for 18 hazards
router.get('/nationalRiskIndex', async (req, res) => {
    try {
        res.json(await getNationalRiskIndexSummary());
    } catch (error) {
        console.error('Error fetching FEMA National Risk Index:', error.message);
        res.status(500).json({ error: 'Unable to fetch National Risk Index data from FEMA' });
    }
});

// Source: NOAA NCEI Storm Events Database, county-level event counts since 2024
router.get('/stormEvents', async (req, res) => {
    try {
        res.json(await getStormEventsSummary());
    } catch (error) {
        console.error('Error building NOAA storm events summary:', error.message);
        res.status(500).json({ error: 'Unable to fetch storm events data from NOAA' });
    }
});

// Tornado county-path segments from the same Storm Events files (BEGIN/END lat-lon)
router.get('/tornadoes', async (req, res) => {
    try {
        res.json(await getTornadoes());
    } catch (error) {
        console.error('Error building NOAA tornado paths:', error.message);
        res.status(500).json({ error: 'Unable to fetch tornado data from NOAA' });
    }
});

// Debris-flow points from the same Storm Events files
router.get('/debrisFlows', async (req, res) => {
    try {
        res.json(await getDebrisFlows());
    } catch (error) {
        console.error('Error building NOAA debris flows:', error.message);
        res.status(500).json({ error: 'Unable to fetch debris flow data from NOAA' });
    }
});

// Source: NIFC WFIGS incident locations, wildfires of 100+ acres since 2024
router.get('/wildfires', async (req, res) => {
    try {
        res.json(await getWildfires());
    } catch (error) {
        console.error('Error fetching NIFC wildfires:', error.message);
        res.status(500).json({ error: 'Unable to fetch wildfire data from NIFC' });
    }
});

// Source: USGS Volcano Hazards Program (HANS), US volcanoes with current alert levels
router.get('/volcanoes', async (req, res) => {
    try {
        res.json(await getVolcanoes());
    } catch (error) {
        console.error('Error fetching USGS volcanoes:', error.message);
        res.status(500).json({ error: 'Unable to fetch volcano data from USGS' });
    }
});

// Source: NOAA NCEI Global Historical Tsunami Database, US runups since 1900
router.get('/tsunamis', async (req, res) => {
    try {
        res.json(await getTsunamis());
    } catch (error) {
        console.error('Error fetching NOAA tsunami runups:', error.message);
        res.status(500).json({ error: 'Unable to fetch tsunami data from NOAA' });
    }
});

// Source: USGS Landslide Inventories across the United States v3 (NASA events, fatalities, 2020+)
router.get('/landslides', async (req, res) => {
    try {
        res.json(await getLandslides());
    } catch (error) {
        console.error('Error fetching USGS landslides:', error.message);
        res.status(500).json({ error: 'Unable to fetch landslide data from USGS' });
    }
});

// Source: U.S. Drought Monitor, current county drought coverage
router.get('/drought', async (req, res) => {
    try {
        res.json(await getDroughtSummary());
    } catch (error) {
        console.error('Error fetching U.S. Drought Monitor data:', error.message);
        res.status(500).json({ error: 'Unable to fetch drought data from the U.S. Drought Monitor' });
    }
});

// Source: USGS Earthquake Hazards Program (FDSN event API), past 365 days, M2.5+
const EARTHQUAKE_CACHE_MS = 15 * 60 * 1000;
const EARTHQUAKE_MIN_MAGNITUDE = 2.5;
let earthquakesCache = null;

const US_STATE_NAMES = [
    'Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut', 'Delaware',
    'Florida', 'Georgia', 'Hawaii', 'Idaho', 'Illinois', 'Indiana', 'Iowa', 'Kansas', 'Kentucky',
    'Louisiana', 'Maine', 'Maryland', 'Massachusetts', 'Michigan', 'Minnesota', 'Mississippi', 'Missouri',
    'Montana', 'Nebraska', 'Nevada', 'New Hampshire', 'New Jersey', 'New Mexico', 'New York',
    'North Carolina', 'North Dakota', 'Ohio', 'Oklahoma', 'Oregon', 'Pennsylvania', 'Rhode Island',
    'South Carolina', 'South Dakota', 'Tennessee', 'Texas', 'Utah', 'Vermont', 'Virginia', 'Washington',
    'West Virginia', 'Wisconsin', 'Wyoming', 'Puerto Rico', 'U.S. Virgin Islands', 'Guam',
];
const US_PLACE_SUFFIXES = new Set([
    ...US_STATE_NAMES.map(name => name.toLowerCase()),
    ...Object.keys(US_STATE_CENTROIDS).map(code => code.toLowerCase()),
]);
const US_STATE_NAME_PATTERN = new RegExp(`\\b(${US_STATE_NAMES.join('|').replace(/\./g, '\\.')})\\b`, 'i');

// The USGS search box is rectangular and also catches Canada, Mexico and the Caribbean, so keep only
// events whose place text points at a US state/territory (including offshore ones like "off the coast of Oregon")
function isUSEarthquakePlace(place) {
    if (!place) return false;
    const suffix = place.split(', ').pop().trim().toLowerCase();
    if (US_PLACE_SUFFIXES.has(suffix)) return true;
    if (/aleutian|gulf of alaska/.test(suffix)) return true;
    return !place.includes(', ') && US_STATE_NAME_PATTERN.test(place);
}

router.get('/earthquakes', async (req, res) => {
    try {
        if (!earthquakesCache || Date.now() - earthquakesCache.fetchedAt > EARTHQUAKE_CACHE_MS) {
            const end = new Date();
            const start = new Date(end.getTime() - 365 * 24 * 60 * 60 * 1000);
            const response = await axios.get('https://earthquake.usgs.gov/fdsnws/event/1/query', {
                params: {
                    format: 'geojson',
                    eventtype: 'earthquake',
                    starttime: start.toISOString(),
                    endtime: end.toISOString(),
                    minmagnitude: EARTHQUAKE_MIN_MAGNITUDE,
                    minlatitude: 13,
                    maxlatitude: 72,
                    minlongitude: -180,
                    maxlongitude: -64,
                    orderby: 'time',
                },
                timeout: 60000,
            });

            const earthquakes = (response.data?.features ?? [])
                .filter(f => f.properties?.type === 'earthquake' && isUSEarthquakePlace(f.properties.place))
                // Trimmed to keep ~12k events under the frontend's localStorage cache limit;
                // the event page URL is rebuilt from the id on the client
                .map(f => ({
                    id: f.id,
                    magnitude: f.properties.mag,
                    place: f.properties.place,
                    time: f.properties.time,
                    longitude: Math.round(f.geometry.coordinates[0] * 1000) / 1000,
                    latitude: Math.round(f.geometry.coordinates[1] * 1000) / 1000,
                    depthKm: Math.round(f.geometry.coordinates[2] * 10) / 10,
                    feltReports: f.properties.felt,
                    tsunami: f.properties.tsunami === 1,
                }));

            earthquakesCache = {
                fetchedAt: Date.now(),
                body: {
                    dateRange: { start: start.toISOString(), end: end.toISOString() },
                    minMagnitude: EARTHQUAKE_MIN_MAGNITUDE,
                    totalEarthquakes: earthquakes.length,
                    earthquakes,
                },
            };
        }
        res.json(earthquakesCache.body);
    } catch (error) {
        console.error('Error fetching USGS earthquakes:', error.message);
        res.status(500).json({ error: 'Unable to fetch earthquake data from USGS' });
    }
});

// Retrieve earthquake events from the USGS Earthquake Catalog API
router.get('/earthquakeIncidents', async (req, res) => {
    try {
        const response = await axios.get('https://earthquake.usgs.gov/fdsnws/event/1/query', {
            params: {
                format: 'geojson',
                starttime: req.query.starttime || DISASTER_START_DATE,
                endtime: req.query.endtime || new Date().toISOString(),
                minmagnitude: req.query.minmagnitude || 2.5,
                // limits info to US only
                minlatitude: 18,
                maxlatitude: 72,
                minlongitude: -180,
                maxlongitude: -60,
                orderby: 'time',
                limit: 5000
            }
        });

        const incidents = (response.data?.features || [])
            .map((event) => {
                const coordinates = event.geometry?.coordinates || [];
                const properties = event.properties || {};
                const [longitude, latitude, depth] = coordinates;

                return {
                    id: event.id,
                    incidentType: 'Earthquake',
                    declarationTitle: properties.title || 'Earthquake',
                    incidentBeginDate: properties.time ? new Date(properties.time).toISOString() : null,
                    latitude,
                    longitude,
                    depth,
                    magnitude: properties.mag,
                    place: properties.place || null,
                    url: properties.url || null,
                    county: null
                };
            })
            .filter((incident) => Number.isFinite(incident.latitude) && Number.isFinite(incident.longitude));

        res.json({
            source: 'USGS Earthquake Catalog',
            totalIncidents: incidents.length,
            incidents
        });
    } catch (error) {
        console.error('Error fetching USGS earthquake data:', error.message);
        res.status(502).json({ error: 'Unable to fetch earthquake data from the USGS Earthquake Catalog API' });
    }
})

// Source: IM3 Open Source Data Center Atlas
// Data was manually downloaded so check for updates on the website
const DATACENTER_CSV_PATH = path.join(__dirname, "../datacenter.csv");

let dataCentersCache = null;

function loadDataCenters() {
    if (dataCentersCache) return dataCentersCache;

    // Read and parse csv file with papaparse
    const csvText = fs.readFileSync(DATACENTER_CSV_PATH, "utf-8");
    const parsed = Papa.parse(csvText, { header: true, skipEmptyLines: true });

    // Convert each row to an object (mainly for cleaning data)
    dataCentersCache = (parsed.data).map((row) => ({
        id: row.id || null,
        name: row.name || null,
        operator: row.operator || null,
        ref: row.ref || null,
        county: row.county || null,
        state: row.state_abb || row.state || null,
        state_abb: row.state_abb || null,
        sqft: row.sqft || null,
        lat: parseFloat(row.lat),
        lon: parseFloat(row.lon),
        type: row.type || null,
    })).filter((r) => !isNaN(r.lat) && !isNaN(r.lon));
    return dataCentersCache;
}

router.get("/dataCenters", async (req, res) => {
    try {
        const stateCode = (req.query.stateCode || "").toString().trim().toUpperCase();
        const allCenters = loadDataCenters();

        // show data centers for a specific state or all data centers if no state code is provided
        let dataCenters = stateCode
            ? allCenters.filter((r) => (r.state_abb || r.state || "").toUpperCase() === stateCode)
            : allCenters;

        if (stateCode && dataCenters.length === 0) {
            return res.status(404).json({ error: `No data centers found for state: ${stateCode}` });
        }

        res.json({
            source: "IM3 Open Source Data Center Atlas (MSD-LIVE)",
            attribution: "Data from OpenStreetMap, ODbL. Pacific Northwest National Laboratory, DOE.",
            total: dataCenters.length,
            dataCenters,
        });
    } catch (err) {
        console.error("Data centers route error:", err);
        if (err.code === "ENOENT") {
            return res.status(503).json({ error: "Data center dataset not available. Ensure datacenter.csv exists." });
        }
        res.status(500).json({ error: err.message || "Failed to load data center data" });
    }
})


const NOISE_SERVICE_ROOT =
  "https://tiles.arcgis.com/tiles/xOi1kZaI0eWDREZv/arcgis/rest/services";
const NOISE_SERVICES = [
  { region: "CONUS",  name: "NTAD_Noise_2022_CONUS_aviation_rail_road" },
  { region: "Alaska", name: "NTAD_Noise_2022_Alaska_aviation_rail_road" },
  { region: "Hawaii", name: "NTAD_Noise_2022_Hawaii_aviation_road" }, // Hawaii has no rail service in 2022.
];
const NOISE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// Metadata and legend for the BTS National Transportation Noise Map (2022).
router.get("/noiseTransportation", async (req, res) => {
  try {
    // cache holds the service metadata and legend
    const data = await getCached("environment:noiseTransportation:v2", NOISE_TTL_MS, async () => {
      const services = await Promise.all(
        NOISE_SERVICES.map(async ({ region, name }) => {
          const base = `${NOISE_SERVICE_ROOT}/${name}/MapServer`;
          const info = (await axios.get(base, { params: { f: "json" } })).data;
          return {
            region,
            sourceUrl: base,
            tileUrlTemplate: `${base}/tile/{z}/{y}/{x}`,
            maxNativeZoom: info.maxLOD ?? 12,
            fullExtent: info.fullExtent,  // Web Mercator
          };
        })
      );

      // Legend comes from the CONUS file. All three services share the same LAeq bands.
      const conusBase = `${NOISE_SERVICE_ROOT}/${NOISE_SERVICES[0].name}/MapServer`;
      const legend = (await axios.get(`${conusBase}/legend`, { params: { f: "json" } })).data;
      const imageLayer = (legend.layers ?? []).find((l) => l.type === "Raster Layer");

      // Per-service fields live in `services`; other fields share base meta data
      return {
        attribution: "US DOT BTS National Transportation Noise Map 2022",
        metric: "24-hour LAeq (dB), modeled",
        legend: (imageLayer?.legend ?? []).map((e) => ({
          label: e.label,
          imageData: e.imageData,
          contentType: e.contentType,
        })),
        services,
      };
    });
    res.json(data);
  } catch (err) {
    console.error("[environment/noiseTransportation]", err.message);
    res.status(502).json({ error: "Failed to fetch noise map metadata" });
  }
});

// NASA GIBS satellite layers:
// tile template, available dates and legend for each requested GIBS identifier Read from NASA's WMTS capabilities (cached 6 h).
// Tiles are loaded by browser from gibs.earthdata.nasa.gov, no key
router.get("/nasaLayers", async (req, res) => {
  try {
    const ids = String(req.query.ids ?? "").split(",").map((id) => id.trim()).filter(Boolean);
    if (!ids.length) return res.status(400).json({ error: "ids query parameter is required" });
    res.json(await getNasaLayers(ids));
  } catch (err) {
    console.error("[environment/nasaLayers]", err.message);
    res.status(502).json({ error: "Failed to fetch NASA GIBS layer metadata" });
  }
});

router.get("/heartDiseaseMortality", async (_req, res) => {
    try {
        if (
            !heartDiseaseMortalityCache ||
            Date.now() - heartDiseaseMortalityCacheAt > HEART_DISEASE_MORTALITY_CACHE_MS
        ) {
            const response = await axios.get(
                "https://data.cdc.gov/resource/55yu-xksw.json",
                {
                    params: {
                        "$select": "year,locationabbr,locationdesc,data_value,data_value_unit,data_value_type,locationid,y_lat,x_lon,georeference",
                        "$where": "geographiclevel='County' AND stratification1='Overall' AND stratification2='Overall' AND data_value IS NOT NULL",
                        "$limit": 50000,
                    },
                }
            );

            if (!Array.isArray(response.data)) {
                throw new Error("Unexpected CDC API response");
            }

            heartDiseaseMortalityCache = response.data.filter((row) => {
                const coordinates = row.georeference?.coordinates;
                return (
                    Number.isFinite(Number(row.data_value)) &&
                    Array.isArray(coordinates) &&
                    coordinates.length === 2
                );
            });
            heartDiseaseMortalityCacheAt = Date.now();
        }

        res.json(heartDiseaseMortalityCache);
    } catch (error) {
        console.error("[environment/heartDiseaseMortality]", error.message);
        res.status(502).json({ error: "Failed to fetch heart disease mortality data" });
    }
});

let breastCancerIncidenceCache = null;
let breastCancerIncidenceCacheAt = 0;
const BREAST_CANCER_INCIDENCE_CACHE_MS = 24 * 60 * 60 * 1000;

router.get("/breastCancerIncidence", async (req, res) => {
    try {
        const cacheExpired =
            Date.now() - breastCancerIncidenceCacheAt >
            BREAST_CANCER_INCIDENCE_CACHE_MS;

        if (!breastCancerIncidenceCache || cacheExpired) {
            const response = await axios.get(
                "https://services.arcgis.com/n902V8mYALGk0qHD/arcgis/rest/services/NCI_State_Breast_Cancer_Incidence_Rates/FeatureServer/0/query",
                {
                    params: {
                        where: "1=1",
                        outFields:
                            "STATE_NAME,STATE_ABBR,AllAge_F_AA_Rate,AllAge_F_Lower_CI,AllAge_F_Upper_CI,AllAge_F_Average_Count",
                        returnGeometry: true,
                        outSR: 4326,
                        f: "geojson",
                    },
                    timeout: 30000,
                },
            );

            if (
                response.data?.type !== "FeatureCollection" ||
                !Array.isArray(response.data.features)
            ) {
                throw new Error("ArcGIS returned an invalid GeoJSON response");
            }

            breastCancerIncidenceCache = response.data;
            breastCancerIncidenceCacheAt = Date.now();
        }

        res.json(breastCancerIncidenceCache);
    } catch (err) {
        console.error("[environment/breastCancerIncidence]", err.message);
        res.status(502).json({
            error: "Failed to fetch breast cancer incidence data",
        });
    }
});

let oilDrillingLocationsCache = null;
let oilDrillingLocationsCacheAt = 0;
const OIL_DRILLING_LOCATIONS_CACHE_MS = 24 * 60 * 60 * 1000;

router.get("/oilDrillingLocations", async (_req, res) => {
    try {
        if (
            !oilDrillingLocationsCache ||
            Date.now() - oilDrillingLocationsCacheAt > OIL_DRILLING_LOCATIONS_CACHE_MS
        ) {
            const url = "https://gis.boem.gov/server/rest/services/BOEM_BSEE/MMC_Layers/MapServer/1/query";
            const pageSize = 10000;
            const features = [];
            let offset = 0;

            while (true) {
                const response = await axios.get(url, {
                    params: {
                        where: "1=1",
                        outFields: "OBJECTID,API_NUMBER,OPERATOR,WELL_NAME,SPUD_DATE,TYPE_CODE_DESC,STATUS_DESCRIPTION,DEPTH",
                        returnGeometry: true,
                        outSR: 4326,
                        resultOffset: offset,
                        resultRecordCount: pageSize,
                        f: "geojson",
                    },
                    timeout: 60000,
                });
                const data = response.data;

                if (data.error) {
                    throw new Error(data.error.message || "BOEM query failed");
                }
                if (!Array.isArray(data.features)) {
                    throw new Error("BOEM returned an unexpected response");
                }

                features.push(...data.features);
                const hasMore =
                    data.exceededTransferLimit === true ||
                    data.properties?.exceededTransferLimit === true;
                if (
                    data.features.length === 0 ||
                    (!hasMore && data.features.length < pageSize)
                ) {
                    break;
                }
                offset += data.features.length;
            }

            oilDrillingLocationsCache = { type: "FeatureCollection", features };
            oilDrillingLocationsCacheAt = Date.now();
        }

        res.json(oilDrillingLocationsCache);
    } catch (error) {
        console.error("Oil drilling locations route error:", error);
        res.status(502).json({ error: "Failed to fetch BOEM well locations" });
    }
});

// Retreive Dam Data
router.get("/dams", async (req, res) => {
    try {
        const hazard = (req.query.hazard || "all").toString().trim();

        const allowedHazards = ["all", "High", "Significant", "Low"];
        const selectedHazard = allowedHazards.includes(hazard) ? hazard : "all";

        const yearRaw = (req.query.year || "all").toString().trim();
        const parsedYear = Number.parseInt(yearRaw, 10);

        const selectedYear =
            yearRaw === "all" || !Number.isInteger(parsedYear)
                ? "all"
                : parsedYear;

        let where =
            selectedHazard === "all"
                ? "HAZARD_POTENTIAL IN ('High','Significant','Low')"
                : `HAZARD_POTENTIAL='${selectedHazard}'`;

        if (selectedYear !== "all") {
            where += ` AND YEAR_COMPLETED=${selectedYear}`;
        }

        const response = await axios.get(
            "https://geospatial.sec.usace.army.mil/dls/rest/services/NID/National_Inventory_of_Dams_Public_Service/FeatureServer/0/query",
            {
                params: {
                    where,
                    outFields:
                        "NIDID,NAME,LATITUDE,LONGITUDE,STATE,CITY,RIVER_OR_STREAM,PRIMARY_PURPOSE,DAM_HEIGHT,YEAR_COMPLETED,HAZARD_POTENTIAL,CONDITION_ASSESSMENT,OPERATIONAL_STATUS",
                    returnGeometry: true,
                    f: "geojson",
                    resultRecordCount: 2000,
                },
            }
        );

        const damData = (response.data.features || [])
            .map((feature) => {
                const props = feature.properties || {};
                const coords = feature.geometry?.coordinates || [];

                return {
                    id: props.NIDID,
                    name: props.NAME,
                    latitude: props.LATITUDE ?? coords[1],
                    longitude: props.LONGITUDE ?? coords[0],
                    state: props.STATE,
                    city: props.CITY,
                    river: props.RIVER_OR_STREAM,
                    primaryPurpose: props.PRIMARY_PURPOSE,
                    damHeight: props.DAM_HEIGHT,
                    yearCompleted: props.YEAR_COMPLETED,
                    hazardPotential: props.HAZARD_POTENTIAL,
                    conditionAssessment: props.CONDITION_ASSESSMENT,
                    operationalStatus: props.OPERATIONAL_STATUS,
                };
            })
            .filter(
                (item) =>
                    Number.isFinite(item.latitude) &&
                    Number.isFinite(item.longitude)
            );

        res.json({
            description: "USACE National Inventory of Dams",
            hazard: selectedHazard,
            year: selectedYear,
            count: damData.length,
            data: damData,
        });
    } catch (error) {
        console.error("Dam API error:", error.message);

        res.status(500).json({
            error: "Failed to fetch dam data",
        });
    }
});

export default router;
