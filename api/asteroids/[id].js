/**
 * Vercel Serverless Function: GET /api/asteroids/:id
 * Proxies NASA NeoWs /neo/:id securely using process.env.NASA_API_KEY.
 */

const { fetchAsteroidDetails } = require('../../server/services/nasaService');
const { withErrorHandling } = require('../_lib/handler');

module.exports = withErrorHandling(async (req, res) => {
  const id = typeof req.query.id === 'string' ? req.query.id.trim() : '';
  const forceRefresh = req.query.refresh === 'true';

  const data = await fetchAsteroidDetails(id, { forceRefresh });

  if (!forceRefresh) {
    res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate=120');
  } else {
    res.setHeader('Cache-Control', 'no-store');
  }

  return res.status(200).json(data);
});
