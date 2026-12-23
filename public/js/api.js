/**
 * Frontend API Client
 * Communicates exclusively with our Express backend (/api/*).
 * Your NASA API key NEVER leaves the server or appears in frontend code.
 */

async function handleResponse(response) {
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    // Non-JSON error body
  }

  if (!response.ok) {
    const message =
      payload?.error || `Request failed with status ${response.status}. Please try again.`;
    const error = new Error(message);
    error.status = response.status;
    error.code = payload?.code || 'REQUEST_FAILED';
    throw error;
  }

  return payload;
}

export async function fetchServerStatus() {
  const response = await fetch('/api/status', {
    headers: { Accept: 'application/json' },
  });
  return handleResponse(response);
}

export async function fetchAsteroids({ startDate, endDate, forceRefresh = false } = {}) {
  const params = new URLSearchParams();
  if (startDate) params.set('start_date', startDate);
  if (endDate) params.set('end_date', endDate);
  if (forceRefresh) params.set('refresh', 'true');

  const query = params.toString();
  const response = await fetch(`/api/asteroids${query ? `?${query}` : ''}`, {
    headers: { Accept: 'application/json' },
  });
  return handleResponse(response);
}

export async function fetchAsteroidDetail(id, { forceRefresh = false } = {}) {
  const params = forceRefresh ? '?refresh=true' : '';
  const response = await fetch(`/api/asteroids/${encodeURIComponent(id)}${params}`, {
    headers: { Accept: 'application/json' },
  });
  return handleResponse(response);
}
