/**
 * Frontend API Client
 * Communicates exclusively with our backend (/api/*) via relative paths
 * so it works identically on localhost and Vercel production.
 * Your NASA API key NEVER leaves the server or appears in frontend code.
 */

async function handleResponse(response, endpointLabel) {
  const contentType = response.headers.get('content-type') || '';
  let payload = null;
  let rawText = '';

  if (contentType.includes('application/json')) {
    try {
      payload = await response.json();
    } catch {
      // Malformed JSON
    }
  } else {
    try {
      rawText = await response.text();
    } catch {
      // Ignore read failure
    }
  }

  if (!response.ok) {
    const message =
      payload?.error ||
      (response.status === 404
        ? `API endpoint ${endpointLabel} was not found (HTTP 404). Ensure the backend serverless functions are deployed.`
        : `Request to ${endpointLabel} failed with HTTP ${response.status}.`);
    const error = new Error(message);
    error.status = response.status;
    error.code = payload?.code || 'REQUEST_FAILED';
    throw error;
  }

  if (!payload) {
    const snippet = rawText ? rawText.slice(0, 80).replace(/\s+/g, ' ') : 'empty body';
    throw new Error(
      `API endpoint ${endpointLabel} returned non-JSON response (${contentType || 'unknown'}: ${snippet}).`
    );
  }

  return payload;
}

export async function fetchServerStatus() {
  const response = await fetch('/api/status', {
    headers: { Accept: 'application/json' },
  });
  return handleResponse(response, '/api/status');
}

export async function fetchAsteroids({ startDate, endDate, forceRefresh = false } = {}) {
  const params = new URLSearchParams();
  if (startDate) params.set('start_date', startDate);
  if (endDate) params.set('end_date', endDate);
  if (forceRefresh) params.set('refresh', 'true');

  const query = params.toString();
  const url = `/api/asteroids${query ? `?${query}` : ''}`;
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
  });
  return handleResponse(response, '/api/asteroids');
}

export async function fetchAsteroidDetail(id, { forceRefresh = false } = {}) {
  const params = forceRefresh ? '?refresh=true' : '';
  const url = `/api/asteroids/${encodeURIComponent(id)}${params}`;
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
  });
  return handleResponse(response, '/api/asteroids/:id');
}
