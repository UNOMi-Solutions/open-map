// Import dotenv for hidden variables
import dotenv from "dotenv";
dotenv.config();

// Import Router so paths can be passed to index
import { response, Router } from "express";
const router = Router();

// Import axios
import axios from "axios";

// Import cheerio for web scraping
import * as cheerio from "cheerio";

import { getZipData } from "../utils/zipData.js";
import { getCached, mapWithConcurrency } from "../utils/dataCache.js";
import {
    fetchHomeInvasionState,
    getHomeInvasionDefinition,
    parseHomeInvasionQuery,
} from "../services/homeInvasion.js";

import {
    downloadGvaMassShootingsCsv,
    getDataHubRequester,
    normalizeGvaMassShooting,
    parseGvaCsv,
    readGvaSnapshot,
} from "../lib/gvaMassShootings.js";
import {
    downloadNamusMissingPersons,
    normalizeNamusMissingPerson,
    readNamusSnapshot,
} from "../lib/namusMissingPersons.js";
import { NIBRS_KIDNAPPING_SNAPSHOT_PATH, readNibrsKidnappingSnapshot } from "../lib/nibrsKidnappings.js";
import fs from "fs";

// Test Command
router.get('/test', (req, res) => {
    const testResponse = { "response": "Success: Viewing Crime Data" };
    res.json(testResponse);
});


// Array of all state abbreviations
// Ensures separation of date for ease of parsing on map
const US_STATE_ABBREVIATIONS = [
    "AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA",
    "HI","ID","IL","IN","IA","KS","KY","LA","ME","MD",
    "MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ",
    "NM","NY","NC","ND","OH","OK","OR","PA","RI","SC",
    "SD","TN","TX","UT","VT","VA","WA","WV","WI","WY"
];
// FBI CDE data is not always available for the current calendar year.
// Use a stable completed year by default, while still allowing ?year=YYYY.
const DEFAULT_CRIME_YEAR = "2023";

const FBI_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
// The FBI API answers a full 50-state fan-out with 429s, but one-at-a-time made
// an uncached request take most of a minute and the browser gave up first.
const FBI_STATE_CONCURRENCY = 4;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchFbiUrl(url, retries = 4) {
    for (let attempt = 0; attempt < retries; attempt++) {
        try {
            const response = await axios.get(url);
            return response.data;
        } catch (error) {
            const status = error.response?.status;
            if (status === 429 && attempt < retries - 1) {
                await sleep(1500 * (attempt + 1));
                continue;
            }
            throw error;
        }
    }
}

/** Fetch states a few at a time, staying under FBI api.data.gov rate limits (429). */
async function fetchAllStates(buildUrl) {
    const entries = await mapWithConcurrency(
        US_STATE_ABBREVIATIONS,
        FBI_STATE_CONCURRENCY,
        async (state) => [state, await fetchFbiUrl(buildUrl(state))]
    );
    return Object.fromEntries(entries);
}

/** Open NamUs missing persons cases, refreshed from NamUs once per TTL. */
function getMissingPersons() {
    return getCached("crime:missingPersons", FBI_CACHE_TTL_MS, async () => {
        const zipData = await getZipData();

        let rows;
        try {
            rows = await downloadNamusMissingPersons();
        } catch (error) {
            console.warn("[crime] NamUs unavailable, using bundled snapshot:", error.message);
            rows = await readNamusSnapshot();
        }

        return rows
            .map((row) => normalizeNamusMissingPerson(row, zipData))
            .filter((r) => r.id && r.dateOfLastContact);
    });
}

/** Gun Violence Archive mass shootings, refreshed from The Trace's Data Hub once per TTL. */
function getMassShootings() {
    return getCached("crime:massShootings", FBI_CACHE_TTL_MS, async () => {
        const zipData = await getZipData();

        let rows = null;
        if (getDataHubRequester()) {
            try {
                rows = await parseGvaCsv(await downloadGvaMassShootingsCsv());
                if (!rows.length || !("victims_killed" in rows[0])) throw new Error("Unexpected Data Hub CSV format");
            } catch (error) {
                console.warn("[crime] GVA Data Hub unavailable, using bundled snapshot:", error.message);
                rows = null;
            }
        }
        rows ??= await readGvaSnapshot();

        return rows
            .map((row) => normalizeGvaMassShooting(row, zipData))
            .filter((r) => r.id && r.date);
    });
}

/** Fills the slowest caches so the first visitor of a cold instance isn't the one who pays. */
export async function warmCrimeCache() {
    await getMissingPersons();
}

function hasValidFbiKey() {
    const key = process.env.FBI_CRIME_KEY?.trim();
    return key && !["your-", "replace-me", "changeme", "your_fbi_key_here"].some((p) =>
        key.toLowerCase().startsWith(p)
    );
}

function normalizeCrimeYear(year) {
    const value = String(year || DEFAULT_CRIME_YEAR);
    return /^\d{4}$/.test(value) ? value : DEFAULT_CRIME_YEAR;
}

function normalizeState(state) {
    const value = String(state || "").trim().toUpperCase();
    return US_STATE_ABBREVIATIONS.includes(value) ? value : null;
}

function handleFbiRouteError(res, error, label) {
    const status = error.response?.status;
    console.error(`[crime] ${label} failed:`, error.message);
    if (status === 429) {
        return res.status(429).json({
            success: false,
            message: "FBI crime API rate limit reached. Wait a minute and try again, or use cached production data.",
        });
    }
    return res.status(500).json({
        success: false,
        message: `Failed to fetch ${label} from FBI API: ${error}`,
    });
}

// Get general murder data for all states
// Takes in year as optional parameter, will output current year by default
router.get('/murderByState', async (req, res) => {
    if (!hasValidFbiKey()) {
        return res.status(503).json({
            success: false,
            message: "FBI_CRIME_KEY is not configured. Add a valid api.data.gov key to backend/.env and restart the server.",
        });
    }

    const year = normalizeCrimeYear(req.query.year);
    const requestedState = normalizeState(req.query.state);

    if (req.query.state && !requestedState) {
        return res.status(400).json({
            success: false,
            message: "Invalid state. Use a valid two-letter state abbreviation like AZ.",
        });
    }

    const cacheKey = requestedState ? `murder:${year}:${requestedState}` : `murder:${year}`;

    try {
        const murderJSON = await getCached(cacheKey, FBI_CACHE_TTL_MS, () =>
            requestedState
                ? fetchFbiUrl(`https://api.usa.gov/crime/fbi/cde/shr/state/${requestedState}?type=totals&from=01-${year}&to=12-${year}&API_KEY=${process.env.FBI_CRIME_KEY}`)
                : fetchAllStates((state) =>
                    `https://api.usa.gov/crime/fbi/cde/shr/state/${state}?type=totals&from=01-${year}&to=12-${year}&API_KEY=${process.env.FBI_CRIME_KEY}`,
                ),
        );
        
        res.json({
            success: true,
            source: "FBI Crime Data API",
            endpoint: "murderByState",
            year,
            state: requestedState || "all",
            data: murderJSON,
        });
        
    } catch (error) {
        handleFbiRouteError(res, error, "murderByState");
    }
});

const offenseCodes = {
  "all": "all",
  "310": "All Other Offenses (Except Traffic)",
  "110": "Arson",
  "60": "Burglary",
  "330": "Curfew and Loitering Law Violations",
  "290": "Disorderly Conduct",
  "260": "Driving Under the Influence",
  "150": "Drug Abuse Violations",
  "158": "Drug Possession - Marijuana",
  "157": "Drug Possession - Opium or Cocaine or Their Derivatives",
  "160": "Drug Possession - Other - Dangerous Nonnarcotic Drugs",
  "159": "Drug Possession - Synthetic Narcotics",
  "153": "Drug Sale/Manufacturing - Marijuana",
  "152": "Drug Sale/Manufacturing - Opium or Cocaine or Their Derivatives",
  "155": "Drug Sale/Manufacturing - Other - Dangerous Nonnarcotic Drugs",
  "154": "Drug Sale/Manufacturing - Synthetic Narcotics",
  "280": "Drunkenness",
  "200": "Embezzlement",
  "180": "Forgery and Counterfeiting",
  "190": "Fraud",
  "173": "Gambling - All Other Gambling",
  "171": "Gambling - Bookmaking (Horse and Sport Book)",
  "172": "Gambling - Numbers and Lottery",
  "170": "Gambling",
  "70": "Larceny - Theft",
  "270": "Liquor Law Violations",
  "12": "Manslaughter by Negligence",
  "90": "Motor Vehicle Theft",
  "11": "Murder and Nonnegligent Homicide",
  "250": "Offenses Against the Family and Children",
  "140": "Prostitution and Commercialized Vice",
  "142": "Prostitution and Commercialized Vice - Assisting or Promoting Prostitution",
  "141": "Prostitution and Commercialized Vice - Prostitution",
  "143": "Prostitution and Commercialized Vice - Purchasing Prostitution",
  "23": "Rape",
  "30": "Robbery",
  "240": "Sex Offenses (Except Rape, and Prostitution and Commercialized Vice)",
  "55": "Simple Assault",
  "210": "Stolen Property: Buying, Receiving, Possessing",
  "300": "Vagrancy",
  "220": "Vandalism",
  "230": "Weapons: Carrying, Possessing, Etc."
};

async function respondWithArrests(req, res, endpoint, fixedOffenseCode = null) {
    if (!hasValidFbiKey()) {
        return res.status(503).json({
            success: false,
            message: "FBI_CRIME_KEY is not configured. Add a valid api.data.gov key to backend/.env and restart the server.",
        });
    }

    const year = normalizeCrimeYear(req.query.year);
    const requestedState = normalizeState(req.query.state);

    if (req.query.state && !requestedState) {
        return res.status(400).json({
            success: false,
            message: "Invalid state. Use a valid two-letter state abbreviation like AZ.",
        });
    }

    let offenseCode = fixedOffenseCode || req.query.offenseCode || "all";
    if (offenseCodes[offenseCode] == undefined) {
        offenseCode = "all";
    }

    const cacheKey = requestedState
        ? `arrests:${year}:${offenseCode}:${requestedState}`
        : `arrests:${year}:${offenseCode}`;

    try {
        const arrestsJSON = await getCached(cacheKey, FBI_CACHE_TTL_MS, () =>
            requestedState
                ? fetchFbiUrl(`https://api.usa.gov/crime/fbi/cde/arrest/state/${requestedState}/${offenseCode}?type=totals&from=01-${year}&to=12-${year}&API_KEY=${process.env.FBI_CRIME_KEY}`)
                : fetchAllStates((state) =>
                    `https://api.usa.gov/crime/fbi/cde/arrest/state/${state}/${offenseCode}?type=totals&from=01-${year}&to=12-${year}&API_KEY=${process.env.FBI_CRIME_KEY}`,
                ),
        );

        res.json({
            success: true,
            source: "FBI Crime Data API",
            endpoint,
            year,
            state: requestedState || "all",
            offenseCode,
            offenseLabel: offenseCodes[offenseCode],
            data: arrestsJSON,
        });
    } catch (error) {
        handleFbiRouteError(res, error, endpoint);
    }
}

// Get arrest data by state, year, and optional offense code.
router.get('/arrestsByState', (req, res) =>
    respondWithArrests(req, res, "arrestsByState"),
);

const DEFAULT_ARREST_RATE_YEAR = "2025";

// Yearly arrests for every offense, as a rate per 100k with reporting coverage.
// type=counts includes monthly arrest totals plus the population those agencies cover.
router.get('/arrestRateByState', async (req, res) => {
    if (!hasValidFbiKey()) {
        return res.status(503).json({
            success: false,
            message: "FBI_CRIME_KEY is not configured. Add a valid api.data.gov key to backend/.env and restart the server.",
        });
    }

    const year = normalizeCrimeYear(req.query.year || DEFAULT_ARREST_RATE_YEAR);

    try {
        const byState = await getCached(`arrestRate:${year}`, FBI_CACHE_TTL_MS, async () => {
            const raw = await fetchAllStates((state) =>
                `https://api.usa.gov/crime/fbi/cde/arrest/state/${state}/all?type=counts&from=01-${year}&to=12-${year}&API_KEY=${process.env.FBI_CRIME_KEY}`,
            );
            return Object.fromEntries(
                Object.entries(raw).map(([state, json]) => [state, summarizeCdeState(json)])
            );
        });

        res.json({
            success: true,
            source: "FBI Crime Data Explorer (UCR arrests)",
            sourceUrl: "https://cde.ucr.cjis.gov/",
            endpoint: "arrestRateByState",
            offense: "All arrests",
            year,
            data: byState,
        });
    } catch (error) {
        handleFbiRouteError(res, error, "arrestRateByState");
    }
});

// Get arson arrest data by state and year (FBI offense code 110).
router.get('/arsonByState', (req, res, next) => {
    // This client expects JSON, so avoid Express returning a body-less 304 for cached validators.
    res.set("Cache-Control", "no-store");
    delete req.headers["if-none-match"];
    delete req.headers["if-modified-since"];
    next();
}, (req, res) =>
    respondWithArrests(req, res, "arsonByState", "110"),
);

// Latest full year of NIBRS data published at the time this was written.
const DEFAULT_SHOPLIFTING_YEAR = "2025";
const NIBRS_SHOPLIFTING_CODE = "23C";

const sumSeries = (series) =>
    Object.values(series ?? {}).reduce((total, v) => total + (Number(v) || 0), 0);

const meanSeries = (series) => {
    const values = Object.values(series ?? {}).map(Number).filter(Number.isFinite);
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
};

/**
 * Collapses a monthly CDE state response (NIBRS or summarized) into one year.
 * CDE rates are per 100k residents of *reporting* agencies, so the rate uses the
 * covered population and coverage is reported alongside it. Some agencies report
 * their whole year in December, so only yearly totals are meaningful.
 */
function summarizeCdeState(json) {
    const populations = json?.populations ?? {};
    const name = Object.keys(populations.population ?? {}).find((k) => k !== "United States");
    if (!name) return null;

    // Offense endpoints nest counts under offenses.actuals ("Arizona Offenses").
    // The arrest counts endpoint puts them at the top level ("Arizona Arrests").
    const actuals = json?.offenses?.actuals ?? json?.actuals ?? {};
    const offenses = sumSeries(actuals[`${name} Offenses`] ?? actuals[`${name} Arrests`]);
    const population = meanSeries(populations.population[name]);
    const coveredPopulation = meanSeries(populations.participated_population?.[name]);

    return {
        name,
        offenses,
        population: Math.round(population),
        coveredPopulation: Math.round(coveredPopulation),
        coveragePct: population ? (coveredPopulation / population) * 100 : 0,
        ratePer100k: coveredPopulation ? (offenses / coveredPopulation) * 100000 : null,
    };
}

// Get yearly shoplifting (NIBRS offense 23C) totals, rates and reporting coverage for all states
// Takes in year as optional parameter
router.get('/shopliftingByState', async (req, res) => {
    if (!hasValidFbiKey()) {
        return res.status(503).json({
            success: false,
            message: "FBI_CRIME_KEY is not configured. Add a valid api.data.gov key to backend/.env and restart the server.",
        });
    }

    const year = normalizeCrimeYear(req.query.year || DEFAULT_SHOPLIFTING_YEAR);

    try {
        const byState = await getCached(`shoplifting:${year}`, FBI_CACHE_TTL_MS, async () => {
            const raw = await fetchAllStates((state) =>
                `https://api.usa.gov/crime/fbi/cde/nibrs/state/${state}/${NIBRS_SHOPLIFTING_CODE}?type=counts&from=01-${year}&to=12-${year}&API_KEY=${process.env.FBI_CRIME_KEY}`,
            );
            return Object.fromEntries(
                Object.entries(raw).map(([state, json]) => [state, summarizeCdeState(json)])
            );
        });

        res.json({
            success: true,
            source: "FBI Crime Data Explorer (NIBRS)",
            sourceUrl: "https://cde.ucr.cjis.gov/",
            endpoint: "shopliftingByState",
            offense: "Shoplifting (NIBRS 23C)",
            year,
            data: byState,
        });
    } catch (error) {
        handleFbiRouteError(res, error, "shopliftingByState");
    }
});

const DEFAULT_HOMICIDE_YEAR = "2025";

// Yearly murder and nonnegligent manslaughter, as a rate per 100k with reporting coverage.
// Uses CDE's summarized homicide offense so every state is comparable, same shape as rape.
router.get('/homicideByState', async (req, res) => {
    if (!hasValidFbiKey()) {
        return res.status(503).json({
            success: false,
            message: "FBI_CRIME_KEY is not configured. Add a valid api.data.gov key to backend/.env and restart the server.",
        });
    }

    const year = normalizeCrimeYear(req.query.year || DEFAULT_HOMICIDE_YEAR);

    try {
        const byState = await getCached(`homicide:${year}`, FBI_CACHE_TTL_MS, async () => {
            const raw = await fetchAllStates((state) =>
                `https://api.usa.gov/crime/fbi/cde/summarized/state/${state}/homicide?from=01-${year}&to=12-${year}&API_KEY=${process.env.FBI_CRIME_KEY}`,
            );
            return Object.fromEntries(
                Object.entries(raw).map(([state, json]) => [state, summarizeCdeState(json)])
            );
        });

        res.json({
            success: true,
            source: "FBI Crime Data Explorer (summarized UCR)",
            sourceUrl: "https://cde.ucr.cjis.gov/",
            endpoint: "homicideByState",
            offense: "Murder and nonnegligent manslaughter",
            year,
            data: byState,
        });
    } catch (error) {
        handleFbiRouteError(res, error, "homicideByState");
    }
});

const DEFAULT_RAPE_YEAR = "2025";

// Get yearly reported rape totals, rates and reporting coverage for all states.
// Uses CDE's summarized "rape" offense (UCR revised definition), which combines
// NIBRS and legacy summary reporting so every state is comparable.
// Takes in year as optional parameter
router.get('/rapeByState', async (req, res) => {
    if (!hasValidFbiKey()) {
        return res.status(503).json({
            success: false,
            message: "FBI_CRIME_KEY is not configured. Add a valid api.data.gov key to backend/.env and restart the server.",
        });
    }

    const year = normalizeCrimeYear(req.query.year || DEFAULT_RAPE_YEAR);

    try {
        const byState = await getCached(`rape:${year}`, FBI_CACHE_TTL_MS, async () => {
            const raw = await fetchAllStates((state) =>
                `https://api.usa.gov/crime/fbi/cde/summarized/state/${state}/rape?from=01-${year}&to=12-${year}&API_KEY=${process.env.FBI_CRIME_KEY}`,
            );
            return Object.fromEntries(
                Object.entries(raw).map(([state, json]) => [state, summarizeCdeState(json)])
            );
        });

        res.json({
            success: true,
            source: "FBI Crime Data Explorer (summarized UCR)",
            sourceUrl: "https://cde.ucr.cjis.gov/",
            endpoint: "rapeByState",
            offense: "Rape (UCR revised definition)",
            year,
            data: byState,
        });
    } catch (error) {
        handleFbiRouteError(res, error, "rapeByState");
    }
});

const DEFAULT_HUMAN_TRAFFICKING_YEAR = "2025";
const NIBRS_HUMAN_TRAFFICKING_CODES = {
    commercialSexActs: "64A",
    involuntaryServitude: "64B",
};

// Get yearly human trafficking totals (NIBRS 64A + 64B), rates and reporting coverage for all states.
// Human trafficking is NIBRS-only, so coverage reflects NIBRS-reporting agencies.
// Takes in year as optional parameter
router.get('/humanTraffickingByState', async (req, res) => {
    if (!hasValidFbiKey()) {
        return res.status(503).json({
            success: false,
            message: "FBI_CRIME_KEY is not configured. Add a valid api.data.gov key to backend/.env and restart the server.",
        });
    }

    const year = normalizeCrimeYear(req.query.year || DEFAULT_HUMAN_TRAFFICKING_YEAR);

    try {
        const byState = await getCached(`humanTrafficking:${year}`, FBI_CACHE_TTL_MS, async () => {
            const byType = {};
            for (const [type, code] of Object.entries(NIBRS_HUMAN_TRAFFICKING_CODES)) {
                byType[type] = await fetchAllStates((state) =>
                    `https://api.usa.gov/crime/fbi/cde/nibrs/state/${state}/${code}?type=counts&from=01-${year}&to=12-${year}&API_KEY=${process.env.FBI_CRIME_KEY}`,
                );
            }

            return Object.fromEntries(US_STATE_ABBREVIATIONS.map((state) => {
                const sex = summarizeCdeState(byType.commercialSexActs[state]);
                const labor = summarizeCdeState(byType.involuntaryServitude[state]);
                const base = sex ?? labor;
                if (!base) return [state, null];
                const offenses = (sex?.offenses ?? 0) + (labor?.offenses ?? 0);
                return [state, {
                    ...base,
                    offenses,
                    commercialSexActs: sex?.offenses ?? 0,
                    involuntaryServitude: labor?.offenses ?? 0,
                    ratePer100k: base.coveredPopulation ? (offenses / base.coveredPopulation) * 100000 : null,
                }];
            }));
        });

        res.json({
            success: true,
            source: "FBI Crime Data Explorer (NIBRS)",
            sourceUrl: "https://cde.ucr.cjis.gov/",
            endpoint: "humanTraffickingByState",
            offense: "Human trafficking (NIBRS 64A commercial sex acts + 64B involuntary servitude)",
            year,
            data: byState,
        });
    } catch (error) {
        handleFbiRouteError(res, error, "humanTraffickingByState");
    }
});

// CDC "Mapping Injury, Overdose, and Violence - County" (NCHS NVSS death certificates)
const CDC_INJURY_COUNTY_URL = "https://data.cdc.gov/resource/psx4-wq38.json";
const SUICIDE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // yearly rows are final; the TTM period refreshes roughly monthly
// "TTM" is the most recent trailing twelve months, labelled by ttm_date_range
const SUICIDE_PERIODS = ["2019", "2020", "2021", "2022", "2023", "2024", "TTM"];
const DEFAULT_SUICIDE_PERIOD = "2024";
const SUICIDE_INTENTS = {
    all: "All_Suicide",
    firearm: "FA_Suicide",
};

function cdcAppTokenHeaders() {
    const token = process.env.HEALTHDATA_API_KEY?.trim();
    if (!token || ["your-", "replace-me", "changeme"].some((p) => token.toLowerCase().startsWith(p))) return {};
    return { "X-App-Token": token };
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

// "July, 2025 to June, 2026" -> { start: "2025-07-01", end: "2026-06-30" }
function parseTtmDateRange(label) {
    const match = /^(\w+),?\s+(\d{4})\s+to\s+(\w+),?\s+(\d{4})$/i.exec(String(label ?? "").trim());
    if (!match) return null;
    const startMonth = MONTHS.indexOf(match[1].toLowerCase());
    const endMonth = MONTHS.indexOf(match[3].toLowerCase());
    if (startMonth < 0 || endMonth < 0) return null;
    const iso = (d) => d.toISOString().slice(0, 10);
    return {
        start: iso(new Date(Date.UTC(Number(match[2]), startMonth, 1))),
        end: iso(new Date(Date.UTC(Number(match[4]), endMonth + 1, 0))),
    };
}

// Date window covered by each period, so the frontend can place them on the timeline
async function getSuicidePeriodWindows() {
    const ttmLabel = await getCached("suicide:ttmDateRange", SUICIDE_TTL_MS, async () => {
        const response = await axios.get(CDC_INJURY_COUNTY_URL, {
            params: { $select: "ttm_date_range", $where: "period='TTM'", $limit: 1 },
            headers: cdcAppTokenHeaders(),
            timeout: 30000,
        });
        return response.data[0]?.ttm_date_range ?? null;
    });
    const ttm = parseTtmDateRange(ttmLabel);
    return SUICIDE_PERIODS.flatMap((period) => {
        if (period !== "TTM") {
            return [{ period, label: period, start: `${period}-01-01`, end: `${period}-12-31` }];
        }
        return ttm ? [{ period, label: ttmLabel, ...ttm }] : [];
    });
}

// Get suicide deaths and rates per 100k by county of residence
// Takes in period (year or TTM) and intent (all | firearm) as optional parameters
router.get('/suicideByCounty', async (req, res) => {
    const period = String(req.query.period || DEFAULT_SUICIDE_PERIOD).toUpperCase();
    const intentKey = String(req.query.intent || "all").toLowerCase();
    const intent = SUICIDE_INTENTS[intentKey];

    if (!SUICIDE_PERIODS.includes(period)) {
        return res.status(400).json({
            success: false,
            message: `Unsupported period ${period}. Available: ${SUICIDE_PERIODS.join(", ")}`,
        });
    }
    if (!intent) {
        return res.status(400).json({
            success: false,
            message: `Unsupported intent ${intentKey}. Available: ${Object.keys(SUICIDE_INTENTS).join(", ")}`,
        });
    }

    try {
        const result = await getCached(`suicide:${intent}:${period}`, SUICIDE_TTL_MS, async () => {
            const response = await axios.get(CDC_INJURY_COUNTY_URL, {
                params: {
                    $select: "geoid,name,st_name,count_sup,rate,rate_m,rate_m_ci,ttm_date_range",
                    $where: `intent='${intent}' AND period='${period}'`,
                    $limit: 5000, // ~3,140 counties
                },
                headers: cdcAppTokenHeaders(),
                timeout: 30000,
            });
            const rows = response.data.map((d) => {
                const rate = Number(d.rate);
                return {
                    geoid: String(d.geoid).padStart(5, "0"),
                    name: d.name,
                    state: d.st_name,
                    // "1-9" when suppressed for privacy, otherwise an exact count
                    deaths: d.count_sup,
                    rate: Number.isFinite(rate) ? rate : null,
                    // CDC models the rate from neighboring counties when there were 1-9 deaths
                    modeled: Number(d.rate_m) === 1,
                    modeledCi: d.rate_m_ci ?? null,
                };
            });
            return { rows, ttmDateRange: response.data[0]?.ttm_date_range ?? null };
        });
        const periods = await getSuicidePeriodWindows();

        res.json({
            success: true,
            source: "CDC NCIPC, Mapping Injury, Overdose, and Violence (NCHS National Vital Statistics System)",
            sourceUrl: "https://data.cdc.gov/d/psx4-wq38",
            intent: intentKey,
            period,
            periodLabel: period === "TTM" ? result.ttmDateRange ?? "Last 12 months" : period,
            periods,
            total: result.rows.length,
            rows: result.rows,
        });
    } catch (error) {
        console.error("[crime/suicideByCounty]", error.message);
        res.status(502).json({ success: false, message: "Failed to fetch suicide data from CDC" });
    }
});

// Returns residential robbery and burglary totals for one state and year.
router.get('/homeInvasionsByState', async (req, res) => {
    if (!hasValidFbiKey()) {
        return res.status(503).json({
            success: false,
            message: "FBI_CRIME_KEY is not configured. Add a valid api.data.gov key to backend/.env and restart the server.",
        });
    }

    const parsed = parseHomeInvasionQuery(req.query);
    if (parsed.error) {
        return res.status(400).json({ success: false, message: parsed.error });
    }

    const requestedState = normalizeState(req.query.state);
    if (!requestedState) {
        return res.status(400).json({
            success: false,
            message: req.query.state
                ? "Invalid state. Use a valid two-letter state abbreviation like AZ."
                : "State is required. Use a two-letter state abbreviation like AZ.",
        });
    }

    const { year } = parsed;
    const cacheKey = `home-invasions:${year}:${requestedState}`;
    const fetchState = (state) => fetchHomeInvasionState({
        state,
        year,
        apiKey: process.env.FBI_CRIME_KEY,
        baseUrl: process.env.FBI_CDE_BASE_URL,
        fetchJson: fetchFbiUrl,
    });

    try {
        const data = await getCached(cacheKey, FBI_CACHE_TTL_MS, () =>
            fetchState(requestedState),
        );

        res.json({
            success: true,
            source: "FBI National Incident-Based Reporting System (NIBRS)",
            sourceUrl: "https://cde.ucr.cjis.gov/",
            endpoint: "homeInvasionsByState",
            year,
            provisional: year === 2026,
            state: requestedState,
            definition: getHomeInvasionDefinition(),
            data,
        });
    } catch (error) {
        handleFbiRouteError(res, error, "homeInvasionsByState");
    }
});

// Get open US missing persons cases
// Taken from NamUs: https://www.namus.gov/MissingPersons/Search
router.get('/missingPersons', async (req, res) => {
    try {
        const cases = await getMissingPersons();
        res.json({
            success: true,
            source: "NamUs (National Missing and Unidentified Persons System)",
            sourceUrl: "https://www.namus.gov/MissingPersons/Search",
            count: cases.length,
            data: cases,
        });
    } catch (error) {
        console.error("[crime] missingPersons failed:", error.message);
        res.status(500).json({ success: false, message: "Failed to load missing persons data" });
    }
});

// Reloads when the seed script rewrites the snapshot, so a running server picks up a new build.
let kidnappingSnapshotCache = null;
async function getKidnappingSnapshot() {
    const { mtimeMs } = await fs.promises.stat(NIBRS_KIDNAPPING_SNAPSHOT_PATH);
    if (!kidnappingSnapshotCache || kidnappingSnapshotCache.mtimeMs !== mtimeMs) {
        kidnappingSnapshotCache = { mtimeMs, snapshot: await readNibrsKidnappingSnapshot() };
    }
    return kidnappingSnapshotCache.snapshot;
}

// Get kidnapping/abduction victims by reporting agency for one year (FBI NIBRS offense 100)
// Built offline by npm run seed:kidnappings from the FBI's NIBRS state incident files
// Takes in year as optional parameter, defaulting to the latest year in the snapshot
router.get('/kidnappings', async (req, res) => {
    try {
        const snapshot = await getKidnappingSnapshot();
        const latest = Math.max(...snapshot.years);
        const year = req.query.year ? Number(req.query.year) : latest;
        if (!snapshot.years.includes(year)) {
            return res.status(400).json({
                success: false,
                message: `Unsupported year ${req.query.year}. Available: ${snapshot.years.join(", ")}`,
            });
        }

        const data = snapshot.agencies
            .filter((agency) => agency.years[year] && agency.latitude != null)
            .map(({ years, ...agency }) => ({ ...agency, ...years[year] }));

        res.json({
            success: true,
            source: snapshot.source,
            sourceUrl: snapshot.sourceUrl,
            year,
            years: snapshot.years,
            coverage: snapshot.coverage[year],
            count: data.length,
            data,
        });
    } catch (error) {
        console.error("[crime] kidnappings failed:", error.message);
        res.status(500).json({ success: false, message: "Failed to load kidnapping data" });
    }
});

// Get US mass shootings (4+ victims shot), 2014 to present
// Taken from the Gun Violence Archive via The Trace: https://datahub.thetrace.org/dataset/mass-shootings/
router.get('/massShootings', async (req, res) => {
    try {
        const incidents = await getMassShootings();
        res.json({
            success: true,
            source: "Gun Violence Archive (via The Trace Gun Violence Data Hub)",
            sourceUrl: "https://datahub.thetrace.org/dataset/mass-shootings/",
            count: incidents.length,
            data: incidents,
        });
    } catch (error) {
        console.error("[crime] massShootings failed:", error.message);
        res.status(500).json({ success: false, message: "Failed to load mass shooting data" });
    }
});

export default router;
