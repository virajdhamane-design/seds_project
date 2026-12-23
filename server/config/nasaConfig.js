/**
 * NASA NeoWs API Configuration
 * Keeps all API settings and environment variable access in one place.
 * The API key is ONLY ever read on the server and never sent to the browser.
 */

const nasaConfig = {
  baseUrl: 'https://api.nasa.gov/neo/rest/v1',
  // NASA NeoWs /feed supports a maximum of 7 calendar days inclusive per request.
  maxInclusiveDays: 7,
  // Cache feed responses for 5 minutes to protect your NASA API rate limit.
  feedCacheTtlMs: 5 * 60 * 1000,
  // Cache individual asteroid details for 15 minutes (orbital data changes rarely).
  detailCacheTtlMs: 15 * 60 * 1000,
  // Abort NASA requests that hang longer than 15 seconds.
  requestTimeoutMs: 15 * 1000,

  getApiKey() {
    return (process.env.NASA_API_KEY || '').trim();
  },

  isKeyConfigured() {
    const key = this.getApiKey();
    return Boolean(key && key !== 'your_nasa_api_key_here');
  },

  isDemoKey() {
    return this.getApiKey().toUpperCase() === 'DEMO_KEY';
  },
};

module.exports = nasaConfig;
