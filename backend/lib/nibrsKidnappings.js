// Kidnapping/abduction (NIBRS offense 100) victims by reporting agency, built from the
// FBI's NIBRS incident files: https://cde.ucr.cjis.gov/LATEST/webapp/#/pages/downloads
import axios from "axios";
import fs from "fs";
import path from "path";
import zlib from "zlib";
import { spawn, execFileSync } from "child_process";
import { pipeline } from "stream/promises";
import { fileURLToPath } from "url";
import csvParser from "csv-parser";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const NIBRS_KIDNAPPING_SNAPSHOT_PATH = path.join(__dirname, "..", "data", "nibrsKidnappings.json.gz");

const CDE_SIGNED_URL = "https://cde.ucr.cjis.gov/LATEST/s3/signedurl";
const CDE_AGENCY_URL = "https://api.usa.gov/crime/fbi/cde/agency/byStateAbbr";
const KIDNAPPING_OFFENSE_CODE = "100";
const REQUEST_TIMEOUT_MS = 60000;
const DOWNLOAD_TIMEOUT_MS = 30 * 60 * 1000;

export const NIBRS_STATES = [
    "AL","AK","AZ","AR","CA","CO","CT","DE","DC","FL","GA",
    "HI","ID","IL","IN","IA","KS","KY","LA","ME","MD",
    "MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ",
    "NM","NY","NC","ND","OH","OK","OR","PA","RI","SC",
    "SD","TN","TX","UT","VT","VA","WA","WV","WI","WY",
];

// Each victim is filed under the closest relationship they had to any offender.
const RELATIONSHIP_GROUPS = {
    family: ["CH", "PA", "SB", "GC", "GP", "IL", "OF", "SC", "SP", "SS", "CF", "FP", "FC"],
    partner: ["BG", "CS", "SE", "XS", "XR", "HR"],
    acquaintance: ["AQ", "BE", "EE", "ER", "FR", "NE", "OK", "CO"],
    stranger: ["ST"],
};
const RELATIONSHIP_PRIORITY = ["family", "partner", "acquaintance", "stranger"];
const RELATIONSHIP_BY_CODE = Object.fromEntries(
    Object.entries(RELATIONSHIP_GROUPS).flatMap(([group, codes]) => codes.map((code) => [code, group])),
);
const INFANT_AGE_CODES = new Set(["NN", "NB", "BB"]);
const TOP_LOCATIONS = 5;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function withRetries(label, task, attempts = 4) {
    for (let attempt = 1; ; attempt++) {
        try {
            return await task();
        } catch (error) {
            if (attempt >= attempts) throw error;
            console.warn(`[nibrs] ${label} failed (${error.message}), retry ${attempt}/${attempts - 1}`);
            await sleep(3000 * attempt);
        }
    }
}

/**
 * Downloads one state-year incident zip to `dest`. Returns false when the FBI has
 * no file for that state and year.
 */
export async function downloadNibrsStateZip(state, year, dest) {
    const key = `nibrs/incident/${year}/${state}-${year}.zip`;
    const url = await withRetries(`signed url ${key}`, async () => {
        const { data } = await axios.get(CDE_SIGNED_URL, { params: { key }, timeout: REQUEST_TIMEOUT_MS });
        return data?.[key] ?? null;
    });
    if (!url) return false;

    await withRetries(`download ${key}`, async () => {
        const response = await axios.get(url, { responseType: "stream", timeout: DOWNLOAD_TIMEOUT_MS });
        await pipeline(response.data, fs.createWriteStream(dest));
    });
    return true;
}

/** The FBI moves the CSVs between the zip root and nested folders from year to year. */
function listZipEntries(zipPath) {
    const names = execFileSync("unzip", ["-Z1", zipPath], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
    const byName = new Map();
    for (const entry of names.split("\n")) {
        const base = path.basename(entry.trim()).toLowerCase();
        if (base.endsWith(".csv")) byName.set(base, entry.trim());
    }
    return byName;
}

/** Streams rows of one CSV inside the zip, with lowercased headers. */
async function eachCsvRow(zipPath, entries, fileName, onRow) {
    const entry = entries.get(fileName.toLowerCase());
    if (!entry) throw new Error(`${path.basename(zipPath)} has no ${fileName}`);

    const unzip = spawn("unzip", ["-p", zipPath, entry]);
    const exited = new Promise((resolve, reject) => {
        unzip.on("error", reject);
        unzip.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`unzip exited ${code} on ${entry}`))));
    });
    const parser = csvParser({ mapHeaders: ({ header }) => header.trim().toLowerCase() });
    parser.on("data", onRow);
    await Promise.all([pipeline(unzip.stdout, parser), exited]);
}

async function readLookup(zipPath, entries, fileName, keyColumn, valueColumn) {
    const lookup = new Map();
    await eachCsvRow(zipPath, entries, fileName, (row) => lookup.set(row[keyColumn], row[valueColumn]));
    return lookup;
}

function emptyStats() {
    return {
        victims: 0,
        incidents: 0,
        attemptedVictims: 0,
        clearedIncidents: 0,
        arrestIncidents: 0,
        relationship: { family: 0, partner: 0, acquaintance: 0, stranger: 0, unknown: 0 },
        victimAge: { under18: 0, adult: 0, unknown: 0 },
        victimSex: { female: 0, male: 0, unknown: 0 },
        locations: {},
    };
}

function ageGroup(victim, ageCodes) {
    const code = ageCodes.get(victim.age_id);
    if (INFANT_AGE_CODES.has(code)) return "under18";
    const age = Number(victim.age_num);
    if (victim.age_num === "" || !Number.isFinite(age) || code === "00" || code === "NS") return "unknown";
    return age < 18 ? "under18" : "adult";
}

function relationshipGroup(codes) {
    const groups = new Set((codes ?? []).map((code) => RELATIONSHIP_BY_CODE[code]));
    return RELATIONSHIP_PRIORITY.find((group) => groups.has(group)) ?? "unknown";
}

function truthy(flag) {
    return ["y", "t", "true"].includes(String(flag ?? "").trim().toLowerCase());
}

/**
 * Reads one state-year zip and returns every agency it lists (with NIBRS participation)
 * plus kidnapping statistics for the agencies that reported any.
 */
export async function summarizeNibrsStateZip(zipPath) {
    const entries = listZipEntries(zipPath);

    const offenseNames = await readLookup(zipPath, entries, "NIBRS_OFFENSE_TYPE.csv", "offense_code", "offense_name");
    if (!/kidnap/i.test(offenseNames.get(KIDNAPPING_OFFENSE_CODE) ?? "")) {
        throw new Error(`Offense ${KIDNAPPING_OFFENSE_CODE} is "${offenseNames.get(KIDNAPPING_OFFENSE_CODE)}", not kidnapping`);
    }
    const locationNames = await readLookup(zipPath, entries, "NIBRS_LOCATION_TYPE.csv", "location_id", "location_name");
    const relationshipCodes = await readLookup(zipPath, entries, "NIBRS_RELATIONSHIP.csv", "relationship_id", "relationship_code");
    const ageCodes = await readLookup(zipPath, entries, "NIBRS_AGE.csv", "age_id", "age_code");
    const clearedExceptCodes = await readLookup(zipPath, entries, "NIBRS_CLEARED_EXCEPT.csv", "cleared_except_id", "cleared_except_code");

    const offenses = new Map();
    await eachCsvRow(zipPath, entries, "NIBRS_OFFENSE.csv", (row) => {
        if (row.offense_code?.trim() === KIDNAPPING_OFFENSE_CODE) offenses.set(row.offense_id, row);
    });
    const incidentIds = new Set([...offenses.values()].map((o) => o.incident_id));

    const incidents = new Map();
    await eachCsvRow(zipPath, entries, "NIBRS_incident.csv", (row) => {
        if (incidentIds.has(row.incident_id)) incidents.set(row.incident_id, row);
    });

    const victimOffenses = [];
    await eachCsvRow(zipPath, entries, "NIBRS_VICTIM_OFFENSE.csv", (row) => {
        if (offenses.has(row.offense_id)) victimOffenses.push(row);
    });
    const victimIds = new Set(victimOffenses.map((vo) => vo.victim_id));

    const victims = new Map();
    await eachCsvRow(zipPath, entries, "NIBRS_VICTIM.csv", (row) => {
        if (victimIds.has(row.victim_id)) victims.set(row.victim_id, row);
    });

    const relationships = new Map();
    await eachCsvRow(zipPath, entries, "NIBRS_VICTIM_OFFENDER_REL.csv", (row) => {
        if (!victimIds.has(row.victim_id)) return;
        const code = relationshipCodes.get(row.relationship_id);
        if (!relationships.has(row.victim_id)) relationships.set(row.victim_id, []);
        if (code) relationships.get(row.victim_id).push(code);
    });

    const arrestedIncidents = new Set();
    await eachCsvRow(zipPath, entries, "NIBRS_ARRESTEE.csv", (row) => {
        if (incidentIds.has(row.incident_id)) arrestedIncidents.add(row.incident_id);
    });

    const agencies = new Map();
    await eachCsvRow(zipPath, entries, "agencies.csv", (row) => {
        agencies.set(row.agency_id, {
            ori: row.ori,
            name: [row.pub_agency_name, row.pub_agency_unit].filter(Boolean).join(": ") || row.ucr_agency_name,
            type: row.agency_type_name || null,
            county: row.county_name || null,
            population: Number(row.population) || 0,
            participated: truthy(row.nibrs_participated),
        });
    });

    const statsByOri = {};
    const statsFor = (incident) => {
        const ori = agencies.get(incident.agency_id)?.ori;
        if (!ori) return null;
        return (statsByOri[ori] ??= emptyStats());
    };

    let unmatchedAgencyIncidents = 0;
    for (const incidentId of incidentIds) {
        const incident = incidents.get(incidentId);
        const stats = incident && statsFor(incident);
        if (!stats) {
            unmatchedAgencyIncidents++;
            continue;
        }
        stats.incidents++;
        const arrested = arrestedIncidents.has(incidentId);
        const exceptional = (clearedExceptCodes.get(incident.cleared_except_id) ?? "N") !== "N";
        if (arrested) stats.arrestIncidents++;
        if (arrested || exceptional) stats.clearedIncidents++;
    }

    for (const { victim_id: victimId, offense_id: offenseId } of victimOffenses) {
        const offense = offenses.get(offenseId);
        const incident = incidents.get(offense.incident_id);
        const stats = incident && statsFor(incident);
        if (!stats) continue;
        const victim = victims.get(victimId) ?? {};

        stats.victims++;
        if (offense.attempt_complete_flag?.trim().toUpperCase() === "A") stats.attemptedVictims++;
        stats.relationship[relationshipGroup(relationships.get(victimId))]++;
        stats.victimAge[ageGroup(victim, ageCodes)]++;
        const sex = victim.sex_code?.trim().toUpperCase();
        stats.victimSex[sex === "F" ? "female" : sex === "M" ? "male" : "unknown"]++;
        const location = locationNames.get(offense.location_id) ?? "Unknown";
        stats.locations[location] = (stats.locations[location] ?? 0) + 1;
    }

    for (const stats of Object.values(statsByOri)) {
        stats.locations = Object.entries(stats.locations)
            .sort((a, b) => b[1] - a[1])
            .slice(0, TOP_LOCATIONS)
            .map(([name, victims]) => ({ name, victims }));
    }

    return {
        agencies: [...agencies.values()],
        statsByOri,
        unmatchedAgencyIncidents,
    };
}

/** FBI agency directory for one state: ORI, display name and (often approximate) coordinates. */
export async function fetchCdeAgencies(state, apiKey) {
    const { data } = await withRetries(`agencies ${state}`, () =>
        axios.get(`${CDE_AGENCY_URL}/${state}`, { params: { API_KEY: apiKey }, timeout: REQUEST_TIMEOUT_MS }),
    );
    return Object.values(data ?? {}).flat();
}

export function writeNibrsKidnappingSnapshot(snapshot) {
    fs.mkdirSync(path.dirname(NIBRS_KIDNAPPING_SNAPSHOT_PATH), { recursive: true });
    fs.writeFileSync(NIBRS_KIDNAPPING_SNAPSHOT_PATH, zlib.gzipSync(Buffer.from(JSON.stringify(snapshot))));
}

export async function readNibrsKidnappingSnapshot() {
    if (!fs.existsSync(NIBRS_KIDNAPPING_SNAPSHOT_PATH)) {
        throw new Error(`No bundled NIBRS kidnapping snapshot at ${NIBRS_KIDNAPPING_SNAPSHOT_PATH}; run npm run seed:kidnappings`);
    }
    const json = zlib.gunzipSync(await fs.promises.readFile(NIBRS_KIDNAPPING_SNAPSHOT_PATH));
    return JSON.parse(json);
}
