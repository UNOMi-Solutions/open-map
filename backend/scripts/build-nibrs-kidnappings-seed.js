// Builds the bundled kidnapping/abduction set from the FBI's NIBRS state incident files.
// Usage: node scripts/build-nibrs-kidnappings-seed.js [--years=2022,2023,2024,2025] [--states=DE,RI]
// Each state-year summary is cached in backend/cache/nibrs so an interrupted run resumes;
// the zips themselves (about 1 GB per year nationally) are deleted once summarized.
import dotenv from "dotenv";
dotenv.config();

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import csvParser from "csv-parser";
import {
    NIBRS_KIDNAPPING_SNAPSHOT_PATH,
    NIBRS_STATES,
    downloadNibrsStateZip,
    fetchCdeAgencies,
    summarizeNibrsStateZip,
    writeNibrsKidnappingSnapshot,
} from "../lib/nibrsKidnappings.js";
import { STATE_CENTERS } from "../lib/usStateCenters.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = path.join(__dirname, "..", "cache", "nibrs");
const ZIP_CSV_PATH = path.join(__dirname, "..", "data", "USZipsWithLatLon_20231227.csv");
const DEFAULT_YEARS = [2022, 2023, 2024, 2025];
// More agencies than this on one exact point means the FBI used a parent organization's
// headquarters rather than the agency's own location.
const MAX_AGENCIES_PER_POINT = 2;

function parseListArg(name) {
    const arg = process.argv.find((a) => a.startsWith(`--${name}=`));
    return arg ? arg.slice(name.length + 3).split(",").map((s) => s.trim()).filter(Boolean) : null;
}

const years = (parseListArg("years") ?? DEFAULT_YEARS).map(Number);
const states = (parseListArg("states") ?? NIBRS_STATES).map((s) => s.toUpperCase());
const apiKey = process.env.FBI_CRIME_KEY?.trim();
if (!apiKey) throw new Error("FBI_CRIME_KEY must be set in backend/.env");

fs.mkdirSync(CACHE_DIR, { recursive: true });

function readJsonCache(name) {
    const file = path.join(CACHE_DIR, name);
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
}

function writeJsonCache(name, value) {
    fs.writeFileSync(path.join(CACHE_DIR, name), JSON.stringify(value));
}

async function summarizeStateYear(state, year) {
    const cacheName = `${state}-${year}.json`;
    const cached = readJsonCache(cacheName);
    if (cached) return cached;

    const zipPath = path.join(CACHE_DIR, `${state}-${year}.zip`);
    let summary;
    try {
        console.log(`[nibrs] downloading ${state} ${year}`);
        const available = await downloadNibrsStateZip(state, year, zipPath);
        summary = available
            ? { available: true, ...(await summarizeNibrsStateZip(zipPath)) }
            : { available: false, agencies: [], statsByOri: {}, unmatchedAgencyIncidents: 0 };
    } finally {
        fs.rmSync(zipPath, { force: true });
    }

    writeJsonCache(cacheName, summary);
    const victims = Object.values(summary.statsByOri).reduce((sum, s) => sum + s.victims, 0);
    console.log(`[nibrs] ${state} ${year}: ${summary.available ? `${victims} victims` : "no file published"}`);
    return summary;
}

function normalizeCounty(name) {
    return String(name ?? "")
        .toLowerCase()
        .replace(/\(.*?\)/g, "")
        .replace(/\bst\.?\s/g, "saint ")
        .replace(/\b(county|parish|borough|census area|city and borough|municipality)\b/g, "")
        .replace(/[^a-z0-9]/g, "");
}

async function loadCountyCenters() {
    const sums = new Map();
    await new Promise((resolve, reject) => {
        fs.createReadStream(ZIP_CSV_PATH)
            .pipe(csvParser())
            .on("data", (row) => {
                const key = `${row["admin code1"]}|${normalizeCounty(row["admin name2"])}`;
                const lat = Number(row.latitude);
                const lon = Number(row.longitude);
                if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
                const sum = sums.get(key) ?? { lat: 0, lon: 0, n: 0 };
                sum.lat += lat;
                sum.lon += lon;
                sum.n++;
                sums.set(key, sum);
            })
            .on("end", resolve)
            .on("error", reject);
    });
    return new Map([...sums].map(([key, s]) => [key, [s.lat / s.n, s.lon / s.n]]));
}

function validCoordinate(lat, lon) {
    return Number.isFinite(lat) && Number.isFinite(lon) && lat >= 17 && lat <= 72 && lon >= -180 && lon <= -60;
}

async function loadDirectory(state) {
    const cacheName = `agencies-${state}.json`;
    const cached = readJsonCache(cacheName);
    if (cached) return cached;
    const rows = await fetchCdeAgencies(state, apiKey);
    writeJsonCache(cacheName, rows);
    return rows;
}

const summaries = {};
for (const year of years) {
    for (const state of states) {
        (summaries[year] ??= {})[state] = await summarizeStateYear(state, year);
    }
}

const directory = new Map();
for (const state of states) {
    for (const row of await loadDirectory(state)) directory.set(row.ori, row);
}
const pointUse = new Map();
for (const row of directory.values()) {
    const lat = Number(row.latitude);
    const lon = Number(row.longitude);
    if (!validCoordinate(lat, lon)) continue;
    const key = `${lat},${lon}`;
    pointUse.set(key, (pointUse.get(key) ?? 0) + 1);
}
const countyCenters = await loadCountyCenters();

function locate(state, ori, county) {
    const listed = directory.get(ori);
    const lat = Number(listed?.latitude);
    const lon = Number(listed?.longitude);
    if (validCoordinate(lat, lon) && pointUse.get(`${lat},${lon}`) <= MAX_AGENCIES_PER_POINT) {
        return { latitude: lat, longitude: lon, coordinatesApproximate: false };
    }
    const firstCounty = String(county ?? listed?.counties ?? "").split(/[;,]/)[0];
    const center = countyCenters.get(`${state}|${normalizeCounty(firstCounty)}`);
    if (center) return { latitude: center[0], longitude: center[1], coordinatesApproximate: true };
    if (validCoordinate(lat, lon)) return { latitude: lat, longitude: lon, coordinatesApproximate: true };
    const stateCenter = STATE_CENTERS[state];
    return stateCenter
        ? { latitude: stateCenter[0], longitude: stateCenter[1], coordinatesApproximate: true }
        : { latitude: null, longitude: null, coordinatesApproximate: true };
}

const agencies = new Map();
const coverage = {};
for (const year of years) {
    coverage[year] = {};
    for (const state of states) {
        const summary = summaries[year][state];
        const reporting = summary.agencies.filter((a) => a.participated);
        coverage[year][state] = {
            filePublished: summary.available,
            agencies: summary.agencies.length,
            reportingAgencies: reporting.length,
            population: summary.agencies.reduce((sum, a) => sum + a.population, 0),
            reportingPopulation: reporting.reduce((sum, a) => sum + a.population, 0),
            victims: Object.values(summary.statsByOri).reduce((sum, s) => sum + s.victims, 0),
        };

        const agencyByOri = new Map(summary.agencies.map((a) => [a.ori, a]));
        for (const [ori, stats] of Object.entries(summary.statsByOri)) {
            const agency = agencyByOri.get(ori);
            if (!agencies.has(ori)) {
                const listed = directory.get(ori);
                agencies.set(ori, {
                    ori,
                    name: listed?.agency_name || agency?.name || ori,
                    type: listed?.agency_type_name || agency?.type || null,
                    state,
                    county: agency?.county ?? listed?.counties ?? null,
                    ...locate(state, ori, agency?.county),
                    years: {},
                });
            }
            agencies.get(ori).years[year] = { ...stats, population: agency?.population ?? 0 };
        }
    }
}

const rows = [...agencies.values()];
const approximate = rows.filter((a) => a.coordinatesApproximate).length;
writeNibrsKidnappingSnapshot({
    source: "FBI Crime Data Explorer, NIBRS incident files (offense 100, Kidnapping/Abduction)",
    sourceUrl: "https://cde.ucr.cjis.gov/LATEST/webapp/#/pages/downloads",
    generatedAt: new Date().toISOString(),
    years,
    coverage,
    agencies: rows,
});

for (const year of years) {
    const total = Object.values(coverage[year]).reduce((sum, c) => sum + c.victims, 0);
    const missing = Object.entries(coverage[year]).filter(([, c]) => !c.filePublished).map(([s]) => s);
    console.log(`[nibrs] ${year}: ${total} victims${missing.length ? `, no file for ${missing.join(",")}` : ""}`);
}
console.log(`[nibrs] wrote ${rows.length} agencies (${approximate} at approximate locations) to ${NIBRS_KIDNAPPING_SNAPSHOT_PATH}`);
