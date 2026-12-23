/**
 * NASA NeoWs Service Layer
 * Handles date validation, secure server-side API requests, short-term caching,
 * JSON normalization, and beginner-friendly error handling.
 */

const nasaConfig = require('../config/nasaConfig');

// In-memory caches to reduce repeated API calls and avoid hitting rate limits.
const feedCache = new Map();
const detailCache = new Map();

/**
 * Custom error class carrying an HTTP status code and safe user-facing message.
 */
class NasaApiError extends Error {
  constructor(message, statusCode = 500, code = 'NASA_API_ERROR') {
    super(message);
    this.name = 'NasaApiError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

/**
 * Removes any api_key query parameter if a message ever contains a URL.
 */
function redactSecrets(text) {
  return String(text || '').replace(/api_key=[^&\s]+/gi, 'api_key=[REDACTED]');
}

/**
 * Formats a Date object as YYYY-MM-DD in UTC.
 */
function formatDateISO(date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns default 7-day range: today through today + 6 days (inclusive = 7 days).
 */
function getDefaultDateRange() {
  const start = new Date();
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + (nasaConfig.maxInclusiveDays - 1));
  return {
    startDate: formatDateISO(start),
    endDate: formatDateISO(end),
  };
}

/**
 * Parses and validates a YYYY-MM-DD string, rejecting impossible dates like 2026-02-31.
 */
function parseValidDate(dateString, label) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString || '')) {
    throw new NasaApiError(
      `Invalid ${label}. Please use the YYYY-MM-DD format.`,
      400,
      'INVALID_DATE_FORMAT'
    );
  }

  const [year, month, day] = dateString.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new NasaApiError(
      `Invalid calendar date for ${label}: ${dateString}.`,
      400,
      'INVALID_DATE_VALUE'
    );
  }

  return date;
}

/**
 * Validates that start_date <= end_date and span is at most 7 inclusive days.
 */
function validateDateRange(startDate, endDate) {
  const start = parseValidDate(startDate, 'start_date');
  const end = parseValidDate(endDate, 'end_date');

  if (start > end) {
    throw new NasaApiError(
      'Start date cannot be later than end date.',
      400,
      'INVALID_DATE_RANGE'
    );
  }

  const msPerDay = 24 * 60 * 60 * 1000;
  const inclusiveDays = Math.round((end - start) / msPerDay) + 1;

  if (inclusiveDays > nasaConfig.maxInclusiveDays) {
    throw new NasaApiError(
      `NASA's NeoWs feed allows a maximum range of ${nasaConfig.maxInclusiveDays} days (you selected ${inclusiveDays} days).`,
      400,
      'DATE_RANGE_TOO_LARGE'
    );
  }

  return { startDate, endDate, inclusiveDays };
}

/**
 * Validates and normalizes NASA/JPL Small-Body Database links.
 * Returns null if the URL is missing or unsafe.
 */
function sanitizeJplUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;

  try {
    const parsed = new URL(rawUrl.trim());
    const allowedHosts = new Set(['ssd.jpl.nasa.gov', 'www.jpl.nasa.gov']);
    if (!allowedHosts.has(parsed.hostname.toLowerCase())) {
      return null;
    }
    if (parsed.protocol === 'http:') {
      parsed.protocol = 'https:';
    }
    if (parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Converts string numbers returned by NASA into finite JS numbers (or null).
 */
function toNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

/**
 * Normalizes one close approach entry from NASA's JSON.
 */
function normalizeCloseApproach(entry) {
  if (!entry) return null;
  const velocity = entry.relative_velocity || {};
  const distance = entry.miss_distance || {};

  return {
    closeApproachDate: entry.close_approach_date || null,
    closeApproachDateFull: entry.close_approach_date_full || null,
    epochDate: entry.epoch_date_close_approach || null,
    velocityKmPerSec: toNumber(velocity.kilometers_per_second),
    velocityKmPerHour: toNumber(velocity.kilometers_per_hour),
    velocityMph: toNumber(velocity.miles_per_hour),
    missDistanceKm: toNumber(distance.kilometers),
    missDistanceLunar: toNumber(distance.lunar),
    missDistanceAu: toNumber(distance.astronomical),
    missDistanceMiles: toNumber(distance.miles),
    orbitingBody: entry.orbiting_body || 'Unknown',
  };
}

/**
 * Normalizes orbital data from the NeoWs lookup endpoint (/neo/:id).
 */
function normalizeOrbitalData(raw) {
  if (!raw) return null;
  return {
    orbitId: raw.orbit_id || null,
    orbitDeterminationDate: raw.orbit_determination_date || null,
    firstObservationDate: raw.first_observation_date || null,
    lastObservationDate: raw.last_observation_date || null,
    dataArcInDays: toNumber(raw.data_arc_in_days),
    observationsUsed: toNumber(raw.observations_used),
    orbitUncertainty: raw.orbit_uncertainty || null,
    minimumOrbitIntersection: toNumber(raw.minimum_orbit_intersection),
    jupiterTisserandInvariant: toNumber(raw.jupiter_tisserand_invariant),
    epochOsculation: toNumber(raw.epoch_osculation),
    eccentricity: toNumber(raw.eccentricity),
    semiMajorAxis: toNumber(raw.semi_major_axis),
    inclination: toNumber(raw.inclination),
    ascendingNodeLongitude: toNumber(raw.ascending_node_longitude),
    orbitalPeriod: toNumber(raw.orbital_period),
    perihelionDistance: toNumber(raw.perihelion_distance),
    perihelionArgument: toNumber(raw.perihelion_argument),
    aphelionDistance: toNumber(raw.aphelion_distance),
    perihelionTime: toNumber(raw.perihelion_time),
    meanAnomaly: toNumber(raw.mean_anomaly),
    meanMotion: toNumber(raw.mean_motion),
    equinox: raw.equinox || null,
    orbitClass: raw.orbit_class
      ? {
          type: raw.orbit_class.orbit_class_type || null,
          description: raw.orbit_class.orbit_class_description || null,
          range: raw.orbit_class.orbit_class_range || null,
        }
      : null,
  };
}

/**
 * Normalizes a NASA Near-Earth Object record into a clean structure for the frontend.
 */
function normalizeAsteroid(raw, feedDate = null) {
  const diameter = raw.estimated_diameter || {};
  const approaches = Array.isArray(raw.close_approach_data)
    ? raw.close_approach_data.map(normalizeCloseApproach).filter(Boolean)
    : [];

  // Prefer the approach matching the feed date, or the first entry if unavailable.
  const primaryApproach =
    (feedDate && approaches.find((a) => a.closeApproachDate === feedDate)) ||
    approaches[0] ||
    null;

  return {
    id: String(raw.id || ''),
    neoReferenceId: String(raw.neo_reference_id || raw.id || ''),
    name: raw.name || 'Unnamed Asteroid',
    designation: raw.designation || null,
    nasaJplUrl: sanitizeJplUrl(raw.nasa_jpl_url),
    absoluteMagnitudeH: toNumber(raw.absolute_magnitude_h),
    isPotentiallyHazardous: Boolean(raw.is_potentially_hazardous_asteroid),
    isSentryObject: Boolean(raw.is_sentry_object),
    estimatedDiameter: {
      meters: {
        min: toNumber(diameter.meters?.estimated_diameter_min),
        max: toNumber(diameter.meters?.estimated_diameter_max),
      },
      kilometers: {
        min: toNumber(diameter.kilometers?.estimated_diameter_min),
        max: toNumber(diameter.kilometers?.estimated_diameter_max),
      },
      miles: {
        min: toNumber(diameter.miles?.estimated_diameter_min),
        max: toNumber(diameter.miles?.estimated_diameter_max),
      },
      feet: {
        min: toNumber(diameter.feet?.estimated_diameter_min),
        max: toNumber(diameter.feet?.estimated_diameter_max),
      },
    },
    closeApproach: primaryApproach,
    closeApproachCount: approaches.length,
    orbitalData: normalizeOrbitalData(raw.orbital_data),
    feedDate: feedDate || primaryApproach?.closeApproachDate || null,
  };
}

/**
 * Performs an authenticated fetch to NASA's API with timeout and clean error mapping.
 */
async function requestNasa(path, queryParams = {}) {
  const apiKey = nasaConfig.getApiKey();
  if (!nasaConfig.isKeyConfigured()) {
    throw new NasaApiError(
      'NASA API key is missing. Open your .env file, set NASA_API_KEY to your personal key from https://api.nasa.gov/, and restart the server.',
      500,
      'API_KEY_MISSING'
    );
  }

  const url = new URL(`${nasaConfig.baseUrl}${path}`);
  for (const [key, value] of Object.entries(queryParams)) {
    if (value !== undefined && value !== null && value !== '') {
      url.searchParams.set(key, value);
    }
  }
  url.searchParams.set('api_key', apiKey);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), nasaConfig.requestTimeoutMs);

  let response;
  try {
    response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Near-Earth-Asteroid-Tracker/1.0',
      },
    });
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new NasaApiError(
        'NASA API request timed out. Please try again in a moment.',
        504,
        'NASA_TIMEOUT'
      );
    }
    throw new NasaApiError(
      'Unable to reach NASA NeoWs API. Check your internet connection and try again.',
      503,
      'NASA_UNREACHABLE'
    );
  } finally {
    clearTimeout(timeout);
  }

  const rateLimit = {
    limit: toNumber(response.headers.get('x-ratelimit-limit')),
    remaining: toNumber(response.headers.get('x-ratelimit-remaining')),
  };

  if (!response.ok) {
    let nasaDetail = '';
    try {
      const errBody = await response.json();
      nasaDetail = errBody?.error?.message || errBody?.error_message || '';
    } catch {
      // Ignore JSON parsing failure on non-JSON error pages.
    }

    if (response.status === 429) {
      const hint = nasaConfig.isDemoKey()
        ? 'You are currently using DEMO_KEY, which has strict rate limits. Add your personal key from https://api.nasa.gov/ to your .env file.'
        : 'Please wait a short while before making another request.';
      throw new NasaApiError(
        `NASA API rate limit exceeded (HTTP 429). ${hint}`,
        429,
        'RATE_LIMIT_EXCEEDED'
      );
    }

    if (response.status === 403) {
      throw new NasaApiError(
        'NASA API rejected the API key (HTTP 403). Double-check NASA_API_KEY in your .env file and restart the server.',
        403,
        'INVALID_API_KEY'
      );
    }

    if (response.status === 404) {
      throw new NasaApiError(
        'Requested asteroid or resource was not found in NASA NeoWs.',
        404,
        'NOT_FOUND'
      );
    }

    if (response.status === 400) {
      throw new NasaApiError(
        redactSecrets(nasaDetail) || 'Invalid request parameters sent to NASA NeoWs API.',
        400,
        'BAD_REQUEST'
      );
    }

    throw new NasaApiError(
      `NASA NeoWs API returned an unexpected error (HTTP ${response.status}). Please try again later.`,
      502,
      'NASA_UPSTREAM_ERROR'
    );
  }

  const data = await response.json();
  return { data, rateLimit };
}

/**
 * Computes dashboard summary metrics from a normalized asteroid array.
 */
function buildSummary(asteroids) {
  let hazardousCount = 0;
  let closest = null;
  let largest = null;
  let fastest = null;

  for (const neo of asteroids) {
    if (neo.isPotentiallyHazardous) hazardousCount += 1;

    const dist = neo.closeApproach?.missDistanceKm;
    if (dist !== null && dist !== undefined) {
      if (!closest || dist < closest.closeApproach.missDistanceKm) {
        closest = neo;
      }
    }

    const maxDiam = neo.estimatedDiameter?.meters?.max;
    if (maxDiam !== null && maxDiam !== undefined) {
      if (!largest || maxDiam > largest.estimatedDiameter.meters.max) {
        largest = neo;
      }
    }

    const vel = neo.closeApproach?.velocityKmPerSec;
    if (vel !== null && vel !== undefined) {
      if (!fastest || vel > fastest.closeApproach.velocityKmPerSec) {
        fastest = neo;
      }
    }
  }

  return {
    totalCount: asteroids.length,
    hazardousCount,
    nonHazardousCount: asteroids.length - hazardousCount,
    closestAsteroid: closest,
    largestAsteroid: largest,
    fastestAsteroid: fastest,
  };
}

/**
 * Fetches asteroid feed data for a date range from NASA NeoWs /feed.
 */
async function fetchAsteroidFeed({ startDate, endDate, forceRefresh = false }) {
  const defaults = getDefaultDateRange();
  const resolvedStart = startDate || defaults.startDate;
  const resolvedEnd = endDate || defaults.endDate;

  const validated = validateDateRange(resolvedStart, resolvedEnd);
  const cacheKey = `${validated.startDate}_${validated.endDate}`;

  if (!forceRefresh) {
    const cached = feedCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < nasaConfig.feedCacheTtlMs) {
      return {
        ...cached.payload,
        meta: {
          ...cached.payload.meta,
          fromCache: true,
        },
      };
    }
  }

  const { data, rateLimit } = await requestNasa('/feed', {
    start_date: validated.startDate,
    end_date: validated.endDate,
  });

  const nearEarthObjects = data.near_earth_objects || {};
  const asteroids = [];

  for (const [dateKey, list] of Object.entries(nearEarthObjects)) {
    if (!Array.isArray(list)) continue;
    for (const rawNeo of list) {
      asteroids.push(normalizeAsteroid(rawNeo, dateKey));
    }
  }

  // Sort by approach date ascending, then miss distance ascending.
  asteroids.sort((a, b) => {
    const timeA = a.closeApproach?.epochDate ?? Number.POSITIVE_INFINITY;
    const timeB = b.closeApproach?.epochDate ?? Number.POSITIVE_INFINITY;
    if (timeA !== timeB) return timeA - timeB;
    const distA = a.closeApproach?.missDistanceKm ?? Number.POSITIVE_INFINITY;
    const distB = b.closeApproach?.missDistanceKm ?? Number.POSITIVE_INFINITY;
    return distA - distB;
  });

  const payload = {
    summary: buildSummary(asteroids),
    asteroids,
    meta: {
      startDate: validated.startDate,
      endDate: validated.endDate,
      inclusiveDays: validated.inclusiveDays,
      elementCount: toNumber(data.element_count) ?? asteroids.length,
      lastUpdated: new Date().toISOString(),
      fromCache: false,
      usingDemoKey: nasaConfig.isDemoKey(),
      rateLimit,
      source: 'NASA NeoWs Feed API',
    },
  };

  feedCache.set(cacheKey, { timestamp: Date.now(), payload });
  return payload;
}

/**
 * Fetches full asteroid details (including orbital data & full approach history)
 * from NASA NeoWs /neo/:id.
 */
async function fetchAsteroidDetails(id, { forceRefresh = false } = {}) {
  const cleanId = String(id || '').trim();
  if (!/^\d+$/.test(cleanId)) {
    throw new NasaApiError(
      'Invalid asteroid ID. NASA NeoWs IDs contain digits only.',
      400,
      'INVALID_ASTEROID_ID'
    );
  }

  if (!forceRefresh) {
    const cached = detailCache.get(cleanId);
    if (cached && Date.now() - cached.timestamp < nasaConfig.detailCacheTtlMs) {
      return {
        ...cached.payload,
        meta: {
          ...cached.payload.meta,
          fromCache: true,
        },
      };
    }
  }

  const { data, rateLimit } = await requestNasa(`/neo/${cleanId}`);
  const normalized = normalizeAsteroid(data);
  const allApproaches = Array.isArray(data.close_approach_data)
    ? data.close_approach_data.map(normalizeCloseApproach).filter(Boolean)
    : [];

  // Sort approaches chronologically and keep track of closest overall + next upcoming.
  const nowEpoch = Date.now();
  const upcomingApproaches = allApproaches
    .filter((a) => (a.epochDate || 0) >= nowEpoch)
    .sort((a, b) => (a.epochDate || 0) - (b.epochDate || 0));

  const pastApproaches = allApproaches
    .filter((a) => (a.epochDate || 0) < nowEpoch)
    .sort((a, b) => (b.epochDate || 0) - (a.epochDate || 0));

  const payload = {
    asteroid: {
      ...normalized,
      closeApproachHistory: allApproaches,
      upcomingApproaches: upcomingApproaches.slice(0, 15),
      recentPastApproaches: pastApproaches.slice(0, 10),
    },
    meta: {
      lastUpdated: new Date().toISOString(),
      fromCache: false,
      usingDemoKey: nasaConfig.isDemoKey(),
      rateLimit,
      source: 'NASA NeoWs Lookup API',
    },
  };

  detailCache.set(cleanId, { timestamp: Date.now(), payload });
  return payload;
}

function getCacheStats() {
  return {
    feedEntries: feedCache.size,
    detailEntries: detailCache.size,
  };
}

module.exports = {
  NasaApiError,
  getDefaultDateRange,
  fetchAsteroidFeed,
  fetchAsteroidDetails,
  getCacheStats,
  redactSecrets,
};
