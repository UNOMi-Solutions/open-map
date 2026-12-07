import { apiGet, clearApiResponseCache } from "./apiClient";

const CACHE_PREFIX = "openmap-api-cache:v1:";
/** localStorage is typically ~5MB per origin; skip huge payloads (missing persons, police killings). */
const MAX_CACHE_BYTES = 4 * 1024 * 1024;

interface CacheEnvelope<T> {
  data: T;
  cachedAt: number;
}

/** Default TTLs for cached API responses (milliseconds). */
export const CACHE_TTL = {
  /** Crime aggregates, arrests, missing persons — changes infrequently. */
  CRIME: 24 * 60 * 60 * 1000,
  /** Provisional county health surveillance data. */
  HEALTH: 24 * 60 * 60 * 1000,
  /** Law enforcement incident datasets. */
  LAW_ENFORCEMENT: 24 * 60 * 60 * 1000,
  /** Global environment datasets (oil spills, data centers). */
  ENVIRONMENT_GLOBAL: 24 * 60 * 60 * 1000,
  /** Per-state environment datasets. */
  ENVIRONMENT_STATE: 12 * 60 * 60 * 1000,
  /** Earthquakes, wildfires, volcano alerts — sources publish updates within minutes to hours. */
  LIVE_HAZARDS: 60 * 60 * 1000,
  /** Air quality — refresh more often. */
  AIR_QUALITY: 2 * 60 * 60 * 1000,
  /** Groundwater measurements — refresh a few times per day. */
  GROUNDWATER: 12 * 60 * 60 * 1000,
  /** Invasive species occurrence data. */
  INVASIVE_SPECIES: 24 * 60 * 60 * 1000,
  /** Politics - refreshes infrequently */
  POLITICS: 24 * 60 * 60 * 1000,
  /** Census ACS economic estimates. */
  ECONOMICS: 24 * 60 * 60 * 1000,
  TEST: 24 * 60,
  /** NOISE POLLUTION - refreshes infrequently on a multi-year cycle */
  NOISE_TRANSPORTATION: 7 * 24 * 60 * 60 * 1000,
  /** BTS rural access to intercity transportation — multi-year release cycle. */
  RURAL_ACCESS: 30 * 24 * 60 * 60 * 1000,
  /** NASA GIBS layer metadata — NASA publishes a new day of imagery roughly daily. */
  NASA_LAYERS: 6 * 60 * 60 * 1000,
} as const;

function storageKey(key: string): string {
  return `${CACHE_PREFIX}${key}`;
}

function readCache<T>(key: string, ttlMs: number): T | null {
  try {
    const raw = localStorage.getItem(storageKey(key));
    if (!raw) return null;
    const envelope = JSON.parse(raw) as CacheEnvelope<T>;
    if (Date.now() - envelope.cachedAt > ttlMs) return null;
    return envelope.data;
  } catch {
    return null;
  }
}

function writeCache<T>(key: string, data: T): void {
  try {
    const envelope: CacheEnvelope<T> = { data, cachedAt: Date.now() };
    const serialized = JSON.stringify(envelope);
    if (serialized.length > MAX_CACHE_BYTES) {
      console.info(
        `[apiCache] Skipping localStorage cache for ${key} (${(serialized.length / 1024 / 1024).toFixed(1)}MB exceeds limit)`,
      );
      return;
    }
    localStorage.setItem(storageKey(key), serialized);
  } catch (err) {
    // A full localStorage blocks saving the login token. Drop cached responses
    // rather than keeping a session that account settings cannot use.
    console.warn("[apiCache] Failed to write cache for", key, err);
    clearApiResponseCache();
  }
}

/**
 * GET an API path, returning a cached copy from localStorage when still fresh.
 * @param cacheKey Stable identifier (e.g. `crime:murderByState`, `env:ghg:CA`)
 * @param path API path including query string if needed
 * @param ttlMs Max age before refetching
 * @param options.forceRefresh Skip a fresh cache entry and fetch again
 * @param options.timeoutMs Abort the API request after this many milliseconds
 */
export async function cachedApiGet<T>(
  cacheKey: string,
  path: string,
  ttlMs: number,
  options?: { forceRefresh?: boolean; timeoutMs?: number },
): Promise<T> {
  if (!options?.forceRefresh) {
    const cached = readCache<T>(cacheKey, ttlMs);
    if (cached !== null) return cached;
  }

  const requestOptions =
    options?.timeoutMs === undefined
      ? undefined
      : { signal: AbortSignal.timeout(options.timeoutMs) };
  const data = await apiGet<T>(path, requestOptions);
  writeCache(cacheKey, data);
  return data;
}

/** Parallel cached GETs — useful for per-state fetches (natural disasters, air quality). */
export async function cachedApiGetBatch<T>(
  requests: Array<{ cacheKey: string; path: string }>,
  ttlMs: number,
): Promise<T[]> {
  return Promise.all(
    requests.map(({ cacheKey, path }) => cachedApiGet<T>(cacheKey, path, ttlMs)),
  );
}

/** Remove a single cache entry (useful after data refresh scripts). */
export function invalidateApiCache(cacheKey: string): void {
  try {
    localStorage.removeItem(storageKey(cacheKey));
  } catch {
    /* ignore */
  }
}
