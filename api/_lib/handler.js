/**
 * Shared Vercel Serverless Helper
 * Applies consistent security/CORS headers, handles OPTIONS preflight,
 * and formats NASA NeoWs errors into clean JSON without exposing secrets.
 */

const { NasaApiError, redactSecrets } = require('../../server/services/nasaService');

function applyHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
}

function withErrorHandling(handler) {
  return async (req, res) => {
    applyHeaders(res);

    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }

    if (req.method !== 'GET') {
      return res.status(405).json({
        error: `Method ${req.method} is not allowed on this endpoint.`,
        code: 'METHOD_NOT_ALLOWED',
      });
    }

    try {
      return await handler(req, res);
    } catch (err) {
      if (err instanceof NasaApiError) {
        return res.status(err.statusCode).json({
          error: redactSecrets(err.message),
          code: err.code,
        });
      }

      console.error('[Vercel API Error]', redactSecrets(err?.message));
      return res.status(500).json({
        error: 'An unexpected server error occurred while contacting NASA NeoWs.',
        code: 'INTERNAL_SERVER_ERROR',
      });
    }
  };
}

module.exports = { withErrorHandling };
