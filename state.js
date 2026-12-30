/**
 * Shared Application State, Formatters, and Filtering/Sorting Helpers
 * Preserves all real NASA NeoWs fields without introducing any fake data.
 */

export const state = {
  asteroids: [],
  summary: null,
  meta: null,
  serverStatus: null,
  activeView: 'overview',
  selectedExplorerId: null,
  selectedSceneId: null,
  filters: {
    search: '',
    hazard: 'all', // 'all' | 'hazardous' | 'safe' | 'sentry'
    maxLunarDist: 'all', // 'all' | '5' | '15' | '40'
    minDiameterM: 0, // 0 | 50 | 140 | 500
    sortBy: 'date', // 'date' | 'distance' | 'diameter' | 'velocity' | 'magnitude' | 'name'
    sortDir: 'asc', // 'asc' | 'desc'
    approachSort: 'date', // 'date' | 'distance' | 'velocity'
  },
  dateRange: {
    startDate: '',
    endDate: '',
  },
  detailCache: new Map(),
};

/**
 * Escapes HTML special characters to safely display text from external APIs.
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Validates NASA/JPL external URLs before attaching them to an anchor tag.
 */
export function getSafeJplUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    const allowedHosts = new Set(['ssd.jpl.nasa.gov', 'www.jpl.nasa.gov']);
    return allowedHosts.has(parsed.hostname.toLowerCase()) ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function formatNumber(num, decimals = 0) {
  if (num === null || num === undefined || !Number.isFinite(Number(num))) return '—';
  return Number(num).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatCompactKm(km) {
  if (km === null || km === undefined || !Number.isFinite(Number(km))) return '—';
  const n = Number(km);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M km`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K km`;
  return `${formatNumber(n, 0)} km`;
}

export function formatDiameterRange(meters) {
  if (!meters || meters.min === null || meters.max === null) return '—';
  return `${formatNumber(meters.min, 0)}–${formatNumber(meters.max, 0)} m`;
}

export function formatVelocity(kmPerSec) {
  if (kmPerSec === null || kmPerSec === undefined || !Number.isFinite(Number(kmPerSec))) {
    return '—';
  }
  return `${Number(kmPerSec).toFixed(2)} km/s`;
}

export function formatRefreshTime(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Extracts the discovery/provisional year embedded in NASA asteroid designations
 * (e.g., "(2025 AB1)" -> 2025, "33342 (1998 WT24)" -> 1998).
 * Returns null if no standard 4-digit year is found.
 */
export function extractDiscoveryYear(neo) {
  const source = `${neo?.name || ''} ${neo?.designation || ''}`;
  const match = source.match(/\b(18|19|20)\d{2}\b/);
  return match ? Number(match[0]) : null;
}

/**
 * Returns a clean short label for chart axes.
 */
export function shortName(name, maxLen = 15) {
  if (!name) return 'Unknown';
  const cleaned = String(name).replace(/^\((.+)\)$/, '$1').trim();
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 1)}…` : cleaned;
}

/**
 * Filters and sorts asteroids based on current UI controls.
 */
export function getFilteredAsteroids({
  ignoreSearch = false,
  ignoreExtended = false,
  sortOverride = null,
} = {}) {
  const query = ignoreSearch ? '' : state.filters.search.trim().toLowerCase();
  const hazard = state.filters.hazard;
  const maxLd =
    ignoreExtended || state.filters.maxLunarDist === 'all'
      ? null
      : Number(state.filters.maxLunarDist);
  const minDiam = ignoreExtended ? 0 : Number(state.filters.minDiameterM) || 0;

  const filtered = state.asteroids.filter((neo) => {
    if (hazard === 'hazardous' && !neo.isPotentiallyHazardous) return false;
    if (hazard === 'safe' && neo.isPotentiallyHazardous) return false;
    if (hazard === 'sentry' && !neo.isSentryObject) return false;

    if (maxLd !== null) {
      const ld = neo.closeApproach?.missDistanceLunar;
      if (ld === null || ld === undefined || ld > maxLd) return false;
    }

    if (minDiam > 0) {
      const maxD = neo.estimatedDiameter?.meters?.max;
      if (maxD === null || maxD === undefined || maxD < minDiam) return false;
    }

    if (query) {
      const hay = `${neo.name} ${neo.id} ${neo.designation || ''}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  const sortBy = sortOverride?.sortBy || state.filters.sortBy;
  const sortDir = sortOverride?.sortDir || state.filters.sortDir;
  const dir = sortDir === 'asc' ? 1 : -1;

  filtered.sort((a, b) => {
    if (sortBy === 'name') {
      return a.name.localeCompare(b.name) * dir;
    }

    if (sortBy === 'distance') {
      const va = a.closeApproach?.missDistanceKm ?? Number.POSITIVE_INFINITY;
      const vb = b.closeApproach?.missDistanceKm ?? Number.POSITIVE_INFINITY;
      return (va - vb) * dir;
    }

    if (sortBy === 'diameter') {
      const va = a.estimatedDiameter?.meters?.max ?? -1;
      const vb = b.estimatedDiameter?.meters?.max ?? -1;
      return (va - vb) * dir;
    }

    if (sortBy === 'velocity') {
      const va = a.closeApproach?.velocityKmPerSec ?? -1;
      const vb = b.closeApproach?.velocityKmPerSec ?? -1;
      return (va - vb) * dir;
    }

    if (sortBy === 'magnitude') {
      const va = a.absoluteMagnitudeH ?? Number.POSITIVE_INFINITY;
      const vb = b.absoluteMagnitudeH ?? Number.POSITIVE_INFINITY;
      return (va - vb) * dir;
    }

    // Default: approach date, tie-break by distance ascending
    const ta = a.closeApproach?.epochDate ?? Number.POSITIVE_INFINITY;
    const tb = b.closeApproach?.epochDate ?? Number.POSITIVE_INFINITY;
    if (ta !== tb) return (ta - tb) * dir;
    const da = a.closeApproach?.missDistanceKm ?? Number.POSITIVE_INFINITY;
    const db = b.closeApproach?.missDistanceKm ?? Number.POSITIVE_INFINITY;
    return da - db;
  });

  return filtered;
}
