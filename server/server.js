/**
 * Near-Earth Asteroid Tracking and Monitoring System
 * Backend Express Server
 *
 * Responsibilities:
 * 1. Load NASA_API_KEY securely from .env (never exposed to browser JS).
 * 2. Proxy NASA NeoWs API endpoints under /api/*.
 * 3. Serve the HTML/CSS/JS frontend and local Chart.js / Three.js assets.
 */

require('dotenv').config();

const path = require('path');
const express = require('express');
const asteroidRoutes = require('./routes/asteroidRoutes');
const nasaConfig = require('./config/nasaConfig');
const { NasaApiError, redactSecrets } = require('./services/nasaService');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const rootDir = path.join(__dirname, '..');

// Basic hardening headers for local/production safety.
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(express.json());

// Serve frontend libraries locally from node_modules (works offline & avoids CDN failures).
app.use(
  '/vendor/chart.js',
  express.static(path.join(rootDir, 'node_modules', 'chart.js', 'dist'))
);
app.use(
  '/vendor/three',
  express.static(path.join(rootDir, 'node_modules', 'three', 'build'))
);
app.use(
  '/vendor/three-addons',
  express.static(path.join(rootDir, 'node_modules', 'three', 'examples', 'jsm'))
);
app.use(
  '/vendor/world-atlas',
  express.static(path.join(rootDir, 'node_modules', 'world-atlas'))
);
app.use(
  '/vendor/topojson-client',
  express.static(path.join(rootDir, 'node_modules', 'topojson-client', 'dist'))
);
app.use(
  '/vendor/gsap',
  express.static(path.join(rootDir, 'node_modules', 'gsap', 'dist'))
);

// Mount backend API routes.
app.use('/api', asteroidRoutes);

// Return JSON 404 for unknown API paths.
app.use('/api', (req, res) => {
  res.status(404).json({
    error: 'API endpoint not found.',
    code: 'ENDPOINT_NOT_FOUND',
  });
});

// Serve static frontend files.
app.use(express.static(path.join(rootDir, 'public')));

// Fallback route so navigating to the root always loads the dashboard.
app.get('*', (req, res) => {
  res.sendFile(path.join(rootDir, 'public', 'index.html'));
});

// Centralized error handler — keeps error responses clean and never leaks secrets.
app.use((err, req, res, next) => {
  if (err instanceof NasaApiError) {
    return res.status(err.statusCode).json({
      error: redactSecrets(err.message),
      code: err.code,
    });
  }

  console.error('[Server Error]', redactSecrets(err.message));
  return res.status(500).json({
    error: 'An unexpected server error occurred. Please check the server console.',
    code: 'INTERNAL_SERVER_ERROR',
  });
});

app.listen(PORT, () => {
  const keyStatus = !nasaConfig.isKeyConfigured()
    ? 'MISSING (set NASA_API_KEY in .env)'
    : nasaConfig.isDemoKey()
      ? 'DEMO_KEY active (replace with your personal key in .env for higher limits)'
      : 'Personal NASA API key configured';

  console.log('');
  console.log('======================================================');
  console.log('  Near-Earth Asteroid Tracking and Monitoring System  ');
  console.log('======================================================');
  console.log(`  Local URL : http://localhost:${PORT}`);
  console.log(`  API Key   : ${keyStatus}`);
  console.log('======================================================');
  console.log('');
});
