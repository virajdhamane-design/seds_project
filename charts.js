/**
 * Scientific Chart.js Figures
 * Minimal editorial gridlines, monospace ticks, clickable scatter inspection,
 * and a 140m PHA size threshold reference line.
 */

import { shortName, formatNumber } from './state.js';

const chartInstances = {
  telemetrySize: null,
  telemetryVel: null,
  telemetryDist: null,
  scatter: null,
  diameter: null,
  velocity: null,
  distance: null,
  hazard: null,
};

const PALETTE = {
  cyan: '#5ccfe6',
  cyanFill: 'rgba(92, 207, 230, 0.48)',
  indigo: '#8b7cf8',
  indigoFill: 'rgba(139, 124, 248, 0.48)',
  steel: '#6f8ab0',
  steelFill: 'rgba(111, 138, 176, 0.48)',
  safe: '#48b884',
  safeFill: 'rgba(72, 184, 132, 0.65)',
  warn: '#e09f3e',
  danger: '#e05a47',
  dangerFill: 'rgba(224, 90, 71, 0.72)',
  grid: 'rgba(186, 210, 245, 0.065)',
  axis: 'rgba(186, 210, 245, 0.16)',
  tick: '#8798b0',
  label: '#62738b',
  tooltipBg: 'rgba(8, 13, 25, 0.96)',
  tooltipBorder: 'rgba(92, 207, 230, 0.36)',
};

const phaThresholdPlugin = {
  id: 'phaThreshold',
  afterDatasetsDraw(chart, args, opts) {
    if (!opts?.enabled) return;
    const yScale = chart.scales.y;
    if (!yScale) return;
    const y = yScale.getPixelForValue(140);
    const { left, right, top, bottom } = chart.chartArea;
    if (y < top || y > bottom) return;

    const ctx = chart.ctx;
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(224, 159, 62, 0.65)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = "500 10px 'JetBrains Mono', monospace";
    ctx.fillStyle = '#e09f3e';
    ctx.textAlign = 'right';
    ctx.fillText('140 m PHA threshold', right - 6, y - 6);
    ctx.restore();
  },
};

function setupDefaults() {
  if (!window.Chart) return;
  const C = window.Chart;
  C.defaults.color = PALETTE.tick;
  C.defaults.font.family = "'JetBrains Mono', 'Inter', monospace";
  C.defaults.font.size = 10;
  C.defaults.borderColor = PALETTE.grid;
  C.defaults.elements.bar.borderRadius = 4;
  C.defaults.elements.bar.borderSkipped = false;
  C.defaults.plugins.tooltip.backgroundColor = PALETTE.tooltipBg;
  C.defaults.plugins.tooltip.borderColor = PALETTE.tooltipBorder;
  C.defaults.plugins.tooltip.borderWidth = 1;
  C.defaults.plugins.tooltip.padding = 11;
  C.defaults.plugins.tooltip.cornerRadius = 6;
  C.defaults.plugins.tooltip.titleColor = '#f3f6fb';
  C.defaults.plugins.tooltip.bodyColor = '#b4c2d4';
  C.defaults.plugins.tooltip.displayColors = true;
  C.defaults.plugins.tooltip.boxPadding = 5;
}

function destroy(key) {
  if (chartInstances[key]) {
    chartInstances[key].destroy();
    chartInstances[key] = null;
  }
}

export function renderTelemetryCharts(allAsteroids, onOpenDetails = null) {
  if (!window.Chart) return;
  setupDefaults();

  // A. Asteroid Size Distribution (Histogram of Max Estimated Diameter)
  const sizeCanvas = document.getElementById('telemetrySizeHistChart');
  if (sizeCanvas) {
    destroy('telemetrySize');
    const bins = [
      { label: '<25 m', min: 0, max: 25, count: 0 },
      { label: '25–50 m', min: 25, max: 50, count: 0 },
      { label: '50–140 m', min: 50, max: 140, count: 0 },
      { label: '140–500 m', min: 140, max: 500, count: 0 },
      { label: '>500 m', min: 500, max: Infinity, count: 0 },
    ];
    for (const neo of allAsteroids) {
      const d = neo.estimatedDiameter?.meters?.max;
      if (!Number.isFinite(d)) continue;
      const bin = bins.find((b) => d >= b.min && d < b.max);
      if (bin) bin.count += 1;
    }

    chartInstances.telemetrySize = new window.Chart(sizeCanvas, {
      type: 'bar',
      data: {
        labels: bins.map((b) => b.label),
        datasets: [
          {
            label: 'Asteroids',
            data: bins.map((b) => b.count),
            backgroundColor: bins.map((b) =>
              b.min >= 140 ? 'rgba(224, 159, 62, 0.58)' : PALETTE.cyanFill
            ),
            borderColor: bins.map((b) => (b.min >= 140 ? PALETTE.warn : PALETTE.cyan)),
            borderWidth: 1,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 550 },
        scales: {
          x: { grid: { display: false }, border: { color: PALETTE.axis } },
          y: {
            beginAtZero: true,
            grid: { color: PALETTE.grid },
            border: { color: PALETTE.axis },
            ticks: { precision: 0 },
            title: { display: true, text: 'Count', color: PALETTE.label },
          },
        },
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (ctx) => ` ${ctx.raw} objects` } },
        },
      },
    });
  }

  // B. Velocity Analysis (Fastest 10)
  const velCanvas = document.getElementById('telemetryVelChart');
  if (velCanvas) {
    destroy('telemetryVel');
    const byVel = [...allAsteroids]
      .filter((a) => Number.isFinite(a.closeApproach?.velocityKmPerSec))
      .sort((a, b) => b.closeApproach.velocityKmPerSec - a.closeApproach.velocityKmPerSec)
      .slice(0, 10);

    chartInstances.telemetryVel = new window.Chart(velCanvas, {
      type: 'bar',
      data: {
        labels: byVel.map((a) => shortName(a.name, 10)),
        datasets: [
          {
            label: 'Velocity (km/s)',
            data: byVel.map((a) => Number(a.closeApproach.velocityKmPerSec.toFixed(2))),
            backgroundColor: byVel.map((a) => (a.isPotentiallyHazardous ? PALETTE.dangerFill : PALETTE.indigoFill)),
            borderColor: byVel.map((a) => (a.isPotentiallyHazardous ? PALETTE.danger : PALETTE.indigo)),
            borderWidth: 1,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 550 },
        onClick(e, els) {
          if (els.length && onOpenDetails) onOpenDetails(byVel[els[0].index]);
        },
        scales: {
          x: { grid: { display: false }, border: { color: PALETTE.axis }, ticks: { maxRotation: 35 } },
          y: {
            beginAtZero: true,
            grid: { color: PALETTE.grid },
            border: { color: PALETTE.axis },
            title: { display: true, text: 'km/s', color: PALETTE.label },
          },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items) => byVel[items[0].dataIndex]?.name || '',
              label: (ctx) => ` ${ctx.raw} km/s`,
            },
          },
        },
      },
    });
  }

  // C. Approach Distance Analysis (Closest 10 in Lunar Distances)
  const distCanvas = document.getElementById('telemetryDistChart');
  if (distCanvas) {
    destroy('telemetryDist');
    const byDist = [...allAsteroids]
      .filter((a) => Number.isFinite(a.closeApproach?.missDistanceLunar))
      .sort((a, b) => a.closeApproach.missDistanceLunar - b.closeApproach.missDistanceLunar)
      .slice(0, 10);

    chartInstances.telemetryDist = new window.Chart(distCanvas, {
      type: 'bar',
      data: {
        labels: byDist.map((a) => shortName(a.name, 10)),
        datasets: [
          {
            label: 'Miss Distance (LD)',
            data: byDist.map((a) => Number(a.closeApproach.missDistanceLunar.toFixed(2))),
            backgroundColor: byDist.map((a) => (a.isPotentiallyHazardous ? PALETTE.dangerFill : PALETTE.cyanFill)),
            borderColor: byDist.map((a) => (a.isPotentiallyHazardous ? PALETTE.danger : PALETTE.cyan)),
            borderWidth: 1,
          },
        ],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 550 },
        onClick(e, els) {
          if (els.length && onOpenDetails) onOpenDetails(byDist[els[0].index]);
        },
        scales: {
          x: {
            beginAtZero: true,
            grid: { color: PALETTE.grid },
            border: { color: PALETTE.axis },
            title: { display: true, text: 'Lunar Distances (LD)', color: PALETTE.label },
          },
          y: { grid: { display: false }, border: { color: PALETTE.axis } },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items) => byDist[items[0].dataIndex]?.name || '',
              label: (ctx) => {
                const n = byDist[ctx.dataIndex];
                return ` ${ctx.raw} LD (${formatNumber(n?.closeApproach?.missDistanceKm)} km)`;
              },
            },
          },
        },
      },
    });
  }
}

export function renderAnalyticsCharts(allAsteroids, analyticsFilter = 'all', onOpenDetails = null) {
  if (!window.Chart) return;
  setupDefaults();

  const list = allAsteroids.filter((neo) => {
    if (analyticsFilter === 'hazardous') return neo.isPotentiallyHazardous;
    if (analyticsFilter === 'safe') return !neo.isPotentiallyHazardous;
    return true;
  });

  // FIG. 01: Scatter (Distance vs Max Diameter)
  const scatterCanvas = document.getElementById('scatterChart');
  if (scatterCanvas) {
    destroy('scatter');
    const valid = list.filter(
      (a) =>
        Number.isFinite(a.closeApproach?.missDistanceLunar) &&
        a.closeApproach.missDistanceLunar > 0 &&
        Number.isFinite(a.estimatedDiameter?.meters?.max) &&
        a.estimatedDiameter.meters.max > 0
    );

    chartInstances.scatter = new window.Chart(scatterCanvas, {
      type: 'scatter',
      plugins: [phaThresholdPlugin],
      data: {
        datasets: [
          {
            label: 'Nominal NEO',
            data: valid.filter((a) => !a.isPotentiallyHazardous).map((neo) => ({
              x: Number(neo.closeApproach.missDistanceLunar.toFixed(2)),
              y: Number(neo.estimatedDiameter.meters.max.toFixed(1)),
              neo,
            })),
            backgroundColor: PALETTE.cyanFill,
            borderColor: PALETTE.cyan,
            borderWidth: 1,
            pointRadius: 5,
            pointHoverRadius: 7,
          },
          {
            label: 'Potentially Hazardous (PHA)',
            data: valid.filter((a) => a.isPotentiallyHazardous).map((neo) => ({
              x: Number(neo.closeApproach.missDistanceLunar.toFixed(2)),
              y: Number(neo.estimatedDiameter.meters.max.toFixed(1)),
              neo,
            })),
            backgroundColor: PALETTE.dangerFill,
            borderColor: PALETTE.danger,
            borderWidth: 1.2,
            pointRadius: 6,
            pointHoverRadius: 8,
            pointStyle: 'triangle',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        onClick(e, els) {
          if (!els.length || !onOpenDetails) return;
          const pt = this.data.datasets[els[0].datasetIndex].data[els[0].index];
          if (pt?.neo) onOpenDetails(pt.neo);
        },
        onHover(e, els) { e.native.target.style.cursor = els.length ? 'pointer' : 'default'; },
        scales: {
          x: {
            type: 'logarithmic',
            title: { display: true, text: 'Miss Distance (Lunar Distances, log)', color: PALETTE.label },
            grid: { color: PALETTE.grid },
            border: { color: PALETTE.axis },
            ticks: { callback: (v) => (v >= 1 ? `${v} LD` : v.toFixed(1)) },
          },
          y: {
            type: 'logarithmic',
            title: { display: true, text: 'Max Estimated Diameter (m, log)', color: PALETTE.label },
            grid: { color: PALETTE.grid },
            border: { color: PALETTE.axis },
            ticks: { callback: (v) => `${formatNumber(v)} m` },
          },
        },
        plugins: {
          phaThreshold: { enabled: true },
          legend: { position: 'top', align: 'start', labels: { color: '#b4c2d4', boxWidth: 10 } },
          tooltip: {
            callbacks: {
              title: (items) => items[0]?.raw?.neo?.name || '',
              label(ctx) {
                const n = ctx.raw?.neo;
                if (!n) return '';
                return [
                  ` Distance: ${ctx.raw.x} LD (${formatNumber(n.closeApproach?.missDistanceKm)} km)`,
                  ` Diameter: ${formatNumber(ctx.raw.y, 1)} m`,
                  ` Velocity: ${n.closeApproach?.velocityKmPerSec?.toFixed(2) ?? '—'} km/s`,
                ];
              },
            },
          },
        },
      },
    });
  }

  // FIG. 02: Diameter Envelope
  const diamCanvas = document.getElementById('diameterChart');
  if (diamCanvas) {
    destroy('diameter');
    const bySize = [...list]
      .filter((a) => Number.isFinite(a.estimatedDiameter?.meters?.max))
      .sort((a, b) => b.estimatedDiameter.meters.max - a.estimatedDiameter.meters.max)
      .slice(0, 12);

    chartInstances.diameter = new window.Chart(diamCanvas, {
      type: 'bar',
      data: {
        labels: bySize.map((a) => shortName(a.name, 12)),
        datasets: [
          { label: 'Min Ø (m)', data: bySize.map((a) => Math.round(a.estimatedDiameter.meters.min || 0)), backgroundColor: PALETTE.indigoFill, borderColor: PALETTE.indigo, borderWidth: 1 },
          { label: 'Max Ø (m)', data: bySize.map((a) => Math.round(a.estimatedDiameter.meters.max || 0)), backgroundColor: PALETTE.cyanFill, borderColor: PALETTE.cyan, borderWidth: 1 },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { grid: { display: false }, border: { color: PALETTE.axis }, ticks: { maxRotation: 35 } },
          y: { beginAtZero: true, grid: { color: PALETTE.grid }, border: { color: PALETTE.axis }, title: { display: true, text: 'Meters', color: PALETTE.label } },
        },
        plugins: { legend: { position: 'top', align: 'start', labels: { boxWidth: 10 } } },
      },
    });
  }

  // FIG. 03: Relative Velocity
  const velCanvas = document.getElementById('velocityChart');
  if (velCanvas) {
    destroy('velocity');
    const byVel = [...list]
      .filter((a) => Number.isFinite(a.closeApproach?.velocityKmPerSec))
      .sort((a, b) => b.closeApproach.velocityKmPerSec - a.closeApproach.velocityKmPerSec)
      .slice(0, 12);

    chartInstances.velocity = new window.Chart(velCanvas, {
      type: 'bar',
      data: {
        labels: byVel.map((a) => shortName(a.name, 12)),
        datasets: [{
          label: 'Velocity (km/s)',
          data: byVel.map((a) => Number(a.closeApproach.velocityKmPerSec.toFixed(2))),
          backgroundColor: byVel.map((a) => (a.isPotentiallyHazardous ? PALETTE.dangerFill : PALETTE.cyanFill)),
          borderColor: byVel.map((a) => (a.isPotentiallyHazardous ? PALETTE.danger : PALETTE.cyan)),
          borderWidth: 1,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { grid: { display: false }, border: { color: PALETTE.axis }, ticks: { maxRotation: 35 } },
          y: { beginAtZero: true, grid: { color: PALETTE.grid }, border: { color: PALETTE.axis }, title: { display: true, text: 'km/s', color: PALETTE.label } },
        },
        plugins: { legend: { display: false } },
      },
    });
  }

  // FIG. 04: Miss Distance
  const distCanvas = document.getElementById('distanceChart');
  if (distCanvas) {
    destroy('distance');
    const byDist = [...list]
      .filter((a) => Number.isFinite(a.closeApproach?.missDistanceKm))
      .sort((a, b) => a.closeApproach.missDistanceKm - b.closeApproach.missDistanceKm)
      .slice(0, 12);

    chartInstances.distance = new window.Chart(distCanvas, {
      type: 'bar',
      data: {
        labels: byDist.map((a) => shortName(a.name, 14)),
        datasets: [{
          label: 'Miss Distance (km)',
          data: byDist.map((a) => Math.round(a.closeApproach.missDistanceKm)),
          backgroundColor: byDist.map((a) => (a.isPotentiallyHazardous ? PALETTE.dangerFill : PALETTE.indigoFill)),
          borderColor: byDist.map((a) => (a.isPotentiallyHazardous ? PALETTE.danger : PALETTE.indigo)),
          borderWidth: 1,
        }],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { beginAtZero: true, grid: { color: PALETTE.grid }, border: { color: PALETTE.axis }, ticks: { callback: (v) => `${(v / 1_000_000).toFixed(1)}M` }, title: { display: true, text: 'Kilometers from Earth', color: PALETTE.label } },
          y: { grid: { display: false }, border: { color: PALETTE.axis } },
        },
        plugins: { legend: { display: false } },
      },
    });
  }

  // FIG. 05: Hazard Doughnut
  const hazCanvas = document.getElementById('hazardChart');
  if (hazCanvas) {
    destroy('hazard');
    const pha = allAsteroids.filter((a) => a.isPotentiallyHazardous).length;
    const sentry = allAsteroids.filter((a) => a.isSentryObject && !a.isPotentiallyHazardous).length;
    const safe = Math.max(allAsteroids.length - pha - sentry, 0);

    chartInstances.hazard = new window.Chart(hazCanvas, {
      type: 'doughnut',
      data: {
        labels: sentry > 0 ? ['Nominal NEO', 'Sentry', 'Hazardous (PHA)'] : ['Nominal NEO', 'Hazardous (PHA)'],
        datasets: [{
          data: sentry > 0 ? [safe, sentry, pha] : [safe, pha],
          backgroundColor: sentry > 0 ? [PALETTE.safeFill, 'rgba(224,159,62,0.7)', PALETTE.dangerFill] : [PALETTE.safeFill, PALETTE.dangerFill],
          borderColor: sentry > 0 ? [PALETTE.safe, PALETTE.warn, PALETTE.danger] : [PALETTE.safe, PALETTE.danger],
          borderWidth: 1.5,
          hoverOffset: 6,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '68%',
        plugins: { legend: { position: 'bottom', labels: { color: '#b4c2d4', boxWidth: 10, padding: 16 } } },
      },
    });
  }
}
