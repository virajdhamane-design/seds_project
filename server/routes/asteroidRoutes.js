/**
 * Express API Routes for Near-Earth Asteroid Tracking System
 * All frontend requests go through these endpoints so the NASA API key stays hidden.
 */

const express = require('express');
const nasaConfig = require('../config/nasaConfig');
const {
  getDefaultDateRange,
  fetchAsteroidFeed,
  fetchAsteroidDetails,
  getCacheStats,
} = require('../services/nasaService');

const router = express.Router();

/**
 * GET /api/status
 * Returns non-sensitive server and API configuration status.
 */
router.get('/status', (req, res) => {
  res.json({
    ok: true,
    apiKeyConfigured: nasaConfig.isKeyConfigured(),
    usingDemoKey: nasaConfig.isDemoKey(),
    maxInclusiveDays: nasaConfig.maxInclusiveDays,
    defaultRange: getDefaultDateRange(),
    cache: getCacheStats(),
    serverTime: new Date().toISOString(),
  });
});

/**
 * GET /api/asteroids?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD&refresh=true
 * Proxies NASA NeoWs /feed API and returns normalized asteroid records + summary.
 */
router.get('/asteroids', async (req, res, next) => {
  try {
    const startDate = typeof req.query.start_date === 'string' ? req.query.start_date.trim() : '';
    const endDate = typeof req.query.end_date === 'string' ? req.query.end_date.trim() : '';
    const forceRefresh = req.query.refresh === 'true';

    const data = await fetchAsteroidFeed({
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      forceRefresh,
    });

    res.json(data);
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/asteroids/:id?refresh=true
 * Proxies NASA NeoWs /neo/:id to fetch complete orbital parameters and approach history.
 */
router.get('/asteroids/:id', async (req, res, next) => {
  try {
    const forceRefresh = req.query.refresh === 'true';
    const data = await fetchAsteroidDetails(req.params.id, { forceRefresh });
    res.json(data);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
