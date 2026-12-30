/**
 * Vercel Serverless Function: GET /api/status
 */

const nasaConfig = require('../server/config/nasaConfig');
const { getDefaultDateRange, getCacheStats } = require('../server/services/nasaService');
const { withErrorHandling } = require('./_lib/handler');

module.exports = withErrorHandling(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({
    ok: true,
    environment: 'vercel',
    apiKeyConfigured: nasaConfig.isKeyConfigured(),
    usingDemoKey: nasaConfig.isDemoKey(),
    maxInclusiveDays: nasaConfig.maxInclusiveDays,
    defaultRange: getDefaultDateRange(),
    cache: getCacheStats(),
    serverTime: new Date().toISOString(),
  });
});
