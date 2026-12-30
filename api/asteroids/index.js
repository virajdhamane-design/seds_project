/**
 * Vercel Serverless Function: GET /api/asteroids
 * Proxies NASA NeoWs /feed securely using process.env.NASA_API_KEY.
 */

const { fetchAsteroidFeed } = require('../../server/services/nasaService');
const { withErrorHandling } = require('../_lib/handler');

module.exports = withErrorHandling(async (req, res) => {
  const startDate = typeof req.query.start_date === 'string' ? req.query.start_date.trim() : '';
  const endDate = typeof req.query.end_date === 'string' ? req.query.end_date.trim() : '';
  const forceRefresh = req.query.refresh === 'true';

  const data = await fetchAsteroidFeed({
    startDate: startDate || undefined,
    endDate: endDate || undefined,
    forceRefresh,
  });

  if (!forceRefresh) {
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=60');
  } else {
    res.setHeader('Cache-Control', 'no-store');
  }

  return res.status(200).json(data);
});
