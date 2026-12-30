/**
 * Copies required frontend vendor libraries from node_modules into public/vendor/
 * so Vercel's static Edge CDN serves Chart.js, Three.js, GSAP, and world-atlas
 * without needing a running Express static server.
 */

const fs = require('fs');
const path = require('path');

const rootDir = path.join(__dirname, '..');
const vendorRoot = path.join(rootDir, 'public', 'vendor');

const copies = [
  ['node_modules/chart.js/dist', 'chart.js'],
  ['node_modules/three/build', 'three'],
  ['node_modules/three/examples/jsm/controls', 'three-addons/controls'],
  ['node_modules/world-atlas', 'world-atlas'],
  ['node_modules/topojson-client/dist', 'topojson-client'],
  ['node_modules/gsap/dist', 'gsap'],
];

fs.rmSync(vendorRoot, { recursive: true, force: true });

for (const [srcRel, destRel] of copies) {
  const src = path.join(rootDir, srcRel);
  const dest = path.join(vendorRoot, destRel);
  if (!fs.existsSync(src)) {
    console.warn(`[copy-vendor] Warning: source not found: ${srcRel}`);
    continue;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true });
}

console.log('[copy-vendor] Prepared public/vendor assets for production.');
