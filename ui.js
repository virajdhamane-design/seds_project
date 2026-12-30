/**
 * AEGIS UI Renderer
 * Populates the cinematic hero ticker, editorial telemetry band, approaches ledger,
 * catalog explorer table, docked inspector, system status, and NASA record modal.
 */

import {
  state,
  escapeHtml,
  getSafeJplUrl,
  formatNumber,
  formatCompactKm,
  formatDiameterRange,
  formatVelocity,
  formatRefreshTime,
  getFilteredAsteroids,
} from './state.js';

let modalAsteroidRef = null;

function statusTag(neo) {
  if (neo.isPotentiallyHazardous) return '<span class="tag tag-hazard">PHA</span>';
  if (neo.isSentryObject) return '<span class="tag tag-warn">Sentry</span>';
  return '<span class="tag tag-safe">Nominal</span>';
}

function animateNumber(el, target) {
  if (!el || !Number.isFinite(target)) return;
  const start = Number(el.dataset.val || 0);
  el.dataset.val = String(target);
  if (start === target) {
    el.textContent = formatNumber(target);
    return;
  }
  const t0 = performance.now();
  const dur = 420;
  function tick(now) {
    const p = Math.min((now - t0) / dur, 1);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = formatNumber(Math.round(start + (target - start) * eased));
    if (p < 1) requestAnimationFrame(tick);
    else el.textContent = formatNumber(target);
  }
  requestAnimationFrame(tick);
}

export function setConnectionStatus({ status, label, lastUpdated, rateLimit, usingDemoKey }) {
  const dot = document.getElementById('connectionDot');
  const lbl = document.getElementById('connectionLabel');
  const updated = document.getElementById('lastUpdatedLabel');
  const quota = document.getElementById('stripQuotaInline');
  const demo = document.getElementById('demoKeyBanner');

  if (dot) {
    dot.classList.remove('online', 'error');
    if (status === 'online') dot.classList.add('online');
    if (status === 'error') dot.classList.add('error');
  }
  if (lbl) lbl.textContent = label;
  if (updated && lastUpdated !== undefined) updated.textContent = formatRefreshTime(lastUpdated);
  if (quota && rateLimit && rateLimit.remaining !== null && rateLimit.limit !== null) {
    quota.textContent = `Quota: ${rateLimit.remaining}/${rateLimit.limit}`;
  }
  if (demo && usingDemoKey !== undefined) demo.classList.toggle('hidden', !usingDemoKey);
}

export function renderLoading(isLoading) {
  document.getElementById('loadingBar')?.classList.toggle('hidden', !isLoading);
  const btn = document.getElementById('refreshBtn');
  if (btn) {
    btn.disabled = isLoading;
    btn.classList.toggle('is-spinning', isLoading);
  }
}

export function showError(title, message) {
  const banner = document.getElementById('errorBanner');
  if (!banner) return;
  document.getElementById('errorTitle').textContent = title;
  document.getElementById('errorMessage').textContent = message;
  banner.classList.remove('hidden');
}

export function clearError() {
  document.getElementById('errorBanner')?.classList.add('hidden');
}

export function renderSummary() {
  const s = state.summary;
  const m = state.meta;

  if (m) {
    const hw = document.getElementById('heroWindow');
    if (hw) hw.textContent = `${m.startDate} → ${m.endDate}`;
    const eb = document.getElementById('explorerWindowBadge');
    if (eb) eb.textContent = `${m.startDate} → ${m.endDate}`;
  }

  if (!s) return;

  animateNumber(document.getElementById('heroTotal'), s.totalCount);
  animateNumber(document.getElementById('heroPha'), s.hazardousCount);
  document.getElementById('heroClosest').textContent = s.closestAsteroid
    ? formatCompactKm(s.closestAsteroid.closeApproach?.missDistanceKm)
    : '—';

  animateNumber(document.getElementById('kpiTotal'), s.totalCount);
  document.getElementById('kpiTotalMeta').textContent = m ? `${m.inclusiveDays}-day NASA NeoWs feed` : 'Selected span';

  animateNumber(document.getElementById('kpiHazardous'), s.hazardousCount);
  const pct = s.totalCount > 0 ? ((s.hazardousCount / s.totalCount) * 100).toFixed(1) : '0';
  document.getElementById('kpiHazardMeta').textContent = `${pct}% of tracked objects`;

  const c = s.closestAsteroid;
  document.getElementById('kpiClosest').textContent = c ? formatCompactKm(c.closeApproach?.missDistanceKm) : '—';
  document.getElementById('kpiClosestMeta').textContent = c
    ? `${c.name} · ${c.closeApproach?.missDistanceLunar?.toFixed(2) ?? '—'} LD`
    : '—';

  const lg = s.largestAsteroid;
  document.getElementById('kpiLargest').textContent = lg ? `${formatNumber(lg.estimatedDiameter?.meters?.max, 0)} m` : '—';
  document.getElementById('kpiLargestMeta').textContent = lg ? lg.name : '—';

  const f = s.fastestAsteroid;
  document.getElementById('stripFastest').textContent = f ? formatVelocity(f.closeApproach?.velocityKmPerSec) : '—';
  document.getElementById('stripFastestName').textContent = f ? f.name : '—';

  document.getElementById('stripCache').textContent = m?.fromCache ? 'cached · 5m TTL' : 'live NASA NeoWs';
}

export function renderHazardMonitoring(onOpenDetails) {
  const listEl = document.getElementById('telemetryHazardList');
  const badgeEl = document.getElementById('telemetryHazardBadge');
  if (!listEl) return;

  const phas = state.asteroids
    .filter((n) => n.isPotentiallyHazardous)
    .sort(
      (a, b) =>
        (a.closeApproach?.missDistanceKm ?? Infinity) -
        (b.closeApproach?.missDistanceKm ?? Infinity)
    );

  if (badgeEl) {
    badgeEl.textContent = `${phas.length} flagged`;
  }

  if (!phas.length) {
    listEl.innerHTML =
      '<div class="empty-msg" style="padding:24px 0;">No Potentially Hazardous Asteroids detected in this date window.</div>';
    return;
  }

  listEl.innerHTML = phas
    .map((neo) => {
      const a = neo.closeApproach || {};
      const ld = a.missDistanceLunar ? `${a.missDistanceLunar.toFixed(2)} LD` : '—';
      return `
        <button type="button" class="hazard-item" data-neo-id="${escapeHtml(neo.id)}">
          <div class="hazard-item-top">
            <span class="hazard-item-name">${escapeHtml(neo.name)}</span>
            <span class="tag tag-hazard">PHA</span>
          </div>
          <div class="hazard-item-meta mono">
            <span>${escapeHtml(a.closeApproachDate || '—')}</span>
            <span>${escapeHtml(formatCompactKm(a.missDistanceKm))} (${escapeHtml(ld)})</span>
            <span>${escapeHtml(formatVelocity(a.velocityKmPerSec))}</span>
            <span>Ø ${escapeHtml(formatDiameterRange(neo.estimatedDiameter?.meters))}</span>
          </div>
        </button>
      `;
    })
    .join('');

  bindRowClicks(listEl, onOpenDetails);
}

export function renderRecentObservations(onOpenDetails) {
  const tbody = document.getElementById('telemetryRecentBody');
  if (!tbody) return;

  const rows = [...state.asteroids]
    .sort((a, b) => (a.closeApproach?.epochDate ?? Infinity) - (b.closeApproach?.epochDate ?? Infinity))
    .slice(0, 8);

  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="empty-msg">No observations in this date window.</td></tr>';
    return;
  }

  tbody.innerHTML = rows
    .map((neo) => {
      const a = neo.closeApproach || {};
      return `
        <tr data-neo-id="${escapeHtml(neo.id)}" tabindex="0">
          <td>
            <span class="obj-primary">${escapeHtml(neo.name)}</span>
            <span class="obj-sub">${neo.isPotentiallyHazardous ? 'PHA' : 'Nominal'} · ID ${escapeHtml(neo.id)}</span>
          </td>
          <td class="mono">${escapeHtml(a.closeApproachDate || '—')}</td>
          <td class="num mono">${escapeHtml(formatDiameterRange(neo.estimatedDiameter?.meters))}</td>
          <td class="num mono">${escapeHtml(formatVelocity(a.velocityKmPerSec))}</td>
          <td class="num mono">
            ${escapeHtml(formatCompactKm(a.missDistanceKm))}
            <span class="obj-sub">${escapeHtml(a.missDistanceLunar ? `${a.missDistanceLunar.toFixed(2)} LD` : '')}</span>
          </td>
        </tr>
      `;
    })
    .join('');

  bindRowClicks(tbody, onOpenDetails);
}

export function renderCloseApproaches(filterMode, sortMode, onOpenDetails) {
  const container = document.getElementById('approachesContainer');
  if (!container) return;

  const list = state.asteroids
    .filter((neo) => {
      if (filterMode === 'hazardous') return neo.isPotentiallyHazardous;
      if (filterMode === 'safe') return !neo.isPotentiallyHazardous;
      return true;
    })
    .sort((a, b) => {
      if (sortMode === 'distance') {
        return (a.closeApproach?.missDistanceKm ?? Infinity) - (b.closeApproach?.missDistanceKm ?? Infinity);
      }
      if (sortMode === 'velocity') {
        return (b.closeApproach?.velocityKmPerSec ?? -1) - (a.closeApproach?.velocityKmPerSec ?? -1);
      }
      const ta = a.closeApproach?.epochDate ?? Infinity;
      const tb = b.closeApproach?.epochDate ?? Infinity;
      if (ta !== tb) return ta - tb;
      return (a.closeApproach?.missDistanceKm ?? Infinity) - (b.closeApproach?.missDistanceKm ?? Infinity);
    });

  if (!list.length) {
    container.innerHTML = '<div class="empty-msg">No close approaches match this filter.</div>';
    return;
  }

  const maxLd = Math.max(...list.map((n) => n.closeApproach?.missDistanceLunar || 0), 1);

  if (sortMode !== 'date') {
    container.innerHTML = `
      <div>
        <div class="day-head mono">
          <strong>${sortMode === 'distance' ? 'RANKED BY PROXIMITY' : 'RANKED BY VELOCITY'}</strong>
          <span class="micro">${list.length} events</span>
        </div>
        ${list.map((n) => approachRowHtml(n, maxLd)).join('')}
      </div>
    `;
    bindRowClicks(container, onOpenDetails);
    return;
  }

  const groups = new Map();
  for (const neo of list) {
    const key = neo.closeApproach?.closeApproachDate || 'Unknown';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(neo);
  }

  container.innerHTML = Array.from(groups.entries())
    .map(
      ([dateKey, items]) => `
        <div>
          <div class="day-head mono">
            <strong>${escapeHtml(dateKey)}</strong>
            <span class="micro">${items.length} ${items.length === 1 ? 'approach' : 'approaches'}</span>
          </div>
          ${items.map((n) => approachRowHtml(n, maxLd)).join('')}
        </div>
      `
    )
    .join('');

  bindRowClicks(container, onOpenDetails);
}

function approachRowHtml(neo, maxLd) {
  const a = neo.closeApproach || {};
  const parts = (a.closeApproachDateFull || '').split(' ');
  const timeStr = parts.length > 1 ? `${parts[1]} UTC` : a.closeApproachDate || '—';
  const ld = a.missDistanceLunar ?? 0;
  const pct = Math.max(5, Math.min(100, Math.round((1 - ld / maxLd) * 100) || 5));

  return `
    <div class="approach-row" data-neo-id="${escapeHtml(neo.id)}" tabindex="0" role="button">
      <div class="mono" style="font-size:11px; color:var(--text-sec);">${escapeHtml(timeStr)}</div>
      <div>
        <span class="obj-primary">${escapeHtml(neo.name)}</span>
        <span class="obj-sub">Ø ${escapeHtml(formatDiameterRange(neo.estimatedDiameter?.meters))}</span>
      </div>
      <div class="mono hide-md">${escapeHtml(formatCompactKm(a.missDistanceKm))}</div>
      <div class="mono hide-md">${escapeHtml(formatVelocity(a.velocityKmPerSec))}</div>
      <div class="hide-md">
        <div class="prox-track"><div class="prox-fill ${neo.isPotentiallyHazardous ? 'hazard' : ''}" style="width:${pct}%"></div></div>
        <span class="mono micro">${escapeHtml(a.missDistanceLunar ? `${a.missDistanceLunar.toFixed(2)} LD` : '—')}</span>
      </div>
      <div style="text-align:right;">${statusTag(neo)}</div>
    </div>
  `;
}

export function renderExplorerTable(onSelectRow) {
  const tbody = document.getElementById('asteroidTableBody');
  const countEl = document.getElementById('resultsCountLabel');
  if (!tbody) return;

  const list = getFilteredAsteroids();
  if (countEl) countEl.textContent = `${list.length} of ${state.asteroids.length} objects`;

  document.querySelectorAll('.sortable-table thead th[data-sort-col]').forEach((th) => {
    th.classList.toggle('sorted', th.dataset.sortCol === state.filters.sortBy);
  });

  if (!list.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="empty-msg">No asteroids match the active filters.</td></tr>';
    return;
  }

  tbody.innerHTML = list
    .map((neo) => {
      const a = neo.closeApproach || {};
      const sel = neo.id === state.selectedExplorerId ? 'selected' : '';
      return `
        <tr class="${sel}" data-neo-id="${escapeHtml(neo.id)}" tabindex="0">
          <td>
            <span class="obj-primary">${escapeHtml(neo.name)}</span>
            <span class="obj-sub">ID ${escapeHtml(neo.id)}</span>
          </td>
          <td class="num mono">${escapeHtml(formatDiameterRange(neo.estimatedDiameter?.meters))}</td>
          <td class="num mono">${escapeHtml(formatVelocity(a.velocityKmPerSec))}</td>
          <td class="num mono">
            ${escapeHtml(a.missDistanceKm ? `${formatNumber(a.missDistanceKm, 0)} km` : '—')}
            <span class="obj-sub">${escapeHtml(a.missDistanceLunar ? `${a.missDistanceLunar.toFixed(2)} LD` : '')}</span>
          </td>
          <td class="mono">${escapeHtml(a.closeApproachDate || '—')}</td>
          <td class="num mono">${escapeHtml(neo.absoluteMagnitudeH !== null ? neo.absoluteMagnitudeH.toFixed(1) : '—')}</td>
          <td>${statusTag(neo)}</td>
        </tr>
      `;
    })
    .join('');

  bindRowClicks(tbody, onSelectRow);
}

export function renderExplorerInspector(neo, { loadingExtra = false, extraError = null, onExpandModal = null } = {}) {
  const pane = document.getElementById('explorerInspector');
  if (!pane) return;

  if (!neo) {
    pane.innerHTML = '<div class="inspector-empty mono">Select an asteroid to inspect telemetry</div>';
    return;
  }

  const a = neo.closeApproach || {};
  const d = neo.estimatedDiameter || {};
  const orb = neo.orbitalData;
  const safeJpl = getSafeJplUrl(neo.nasaJplUrl);

  pane.innerHTML = `
    <div style="margin-bottom:14px;">
      <div style="display:flex; gap:6px; margin-bottom:8px;">
        ${statusTag(neo)}
        ${neo.isSentryObject && neo.isPotentiallyHazardous ? '<span class="tag tag-sentry">Sentry</span>' : ''}
      </div>
      <h3 style="margin:0; font-family:var(--font-display); font-size:20px; font-weight:500;">${escapeHtml(neo.name)}</h3>
      <div class="mono micro">NASA ID ${escapeHtml(neo.neoReferenceId || neo.id)}</div>
    </div>

    <div class="kv-list">
      <div class="kv-row"><span>Diameter (m)</span><span class="mono">${escapeHtml(formatDiameterRange(d.meters))}</span></div>
      <div class="kv-row"><span>Magnitude (H)</span><span class="mono">${escapeHtml(neo.absoluteMagnitudeH !== null ? `${neo.absoluteMagnitudeH} mag` : '—')}</span></div>
      <div class="kv-row"><span>Approach Date</span><span class="mono">${escapeHtml(a.closeApproachDate || '—')}</span></div>
      <div class="kv-row"><span>Miss Distance</span><span class="mono">${escapeHtml(formatCompactKm(a.missDistanceKm))}</span></div>
      <div class="kv-row"><span>Lunar Dist.</span><span class="mono">${escapeHtml(a.missDistanceLunar ? `${a.missDistanceLunar.toFixed(2)} LD` : '—')}</span></div>
      <div class="kv-row"><span>Velocity</span><span class="mono">${escapeHtml(formatVelocity(a.velocityKmPerSec))}</span></div>
    </div>

    <div class="mono micro" style="margin:18px 0 6px; color:var(--cyan);">ORBITAL ELEMENTS</div>
    ${
      loadingExtra
        ? '<div class="inline-loading"><span class="spinner-sm"></span><span>Querying NASA lookup…</span></div>'
        : extraError
          ? `<div class="note-line warn">${escapeHtml(extraError)}</div>`
          : orb
            ? `
              <div class="kv-list">
                <div class="kv-row"><span>Orbit Class</span><span class="mono">${escapeHtml(orb.orbitClass?.type || '—')}</span></div>
                <div class="kv-row"><span>Eccentricity</span><span class="mono">${escapeHtml(orb.eccentricity !== null ? orb.eccentricity.toFixed(4) : '—')}</span></div>
                <div class="kv-row"><span>Inclination</span><span class="mono">${escapeHtml(orb.inclination !== null ? `${orb.inclination.toFixed(2)}°` : '—')}</span></div>
                <div class="kv-row"><span>Period</span><span class="mono">${escapeHtml(orb.orbitalPeriod !== null ? `${orb.orbitalPeriod.toFixed(1)} d` : '—')}</span></div>
                <div class="kv-row"><span>MOID</span><span class="mono">${escapeHtml(orb.minimumOrbitIntersection !== null ? `${orb.minimumOrbitIntersection.toFixed(5)} AU` : '—')}</span></div>
              </div>
            `
            : '<div class="micro">Orbital data unavailable.</div>'
    }

    <div style="display:flex; flex-direction:column; gap:8px; margin-top:18px;">
      <button type="button" class="btn-outline" id="inspectorExpandBtn">Full Record &amp; History</button>
      ${safeJpl ? `<a href="${escapeHtml(safeJpl)}" target="_blank" rel="noopener noreferrer" class="btn-outline accent">NASA/JPL Small-Body DB ↗</a>` : ''}
    </div>
  `;

  document.getElementById('inspectorExpandBtn')?.addEventListener('click', () => {
    if (onExpandModal) onExpandModal(neo);
  });
}

export function renderAboutStats() {
  const el = document.getElementById('aboutServerStats');
  if (!el) return;
  const st = state.serverStatus;
  const m = state.meta;
  const quota = m?.rateLimit?.remaining !== null && m?.rateLimit?.limit !== null && m?.rateLimit
    ? `${m.rateLimit.remaining} / ${m.rateLimit.limit}`
    : '—';

  el.innerHTML = `
    <div class="kv-row"><span>API Key Configured</span><span class="mono">${st?.apiKeyConfigured ? 'Yes' : 'No'}</span></div>
    <div class="kv-row"><span>Key Mode</span><span class="mono">${st?.usingDemoKey ? 'DEMO_KEY' : st?.apiKeyConfigured ? 'Personal NASA Key' : '—'}</span></div>
    <div class="kv-row"><span>API Quota Remaining</span><span class="mono">${escapeHtml(quota)}</span></div>
    <div class="kv-row"><span>Active Window</span><span class="mono">${escapeHtml(m ? `${m.startDate} → ${m.endDate}` : '—')}</span></div>
    <div class="kv-row"><span>Last Sync</span><span class="mono">${escapeHtml(formatRefreshTime(m?.lastUpdated))}</span></div>
  `;
}

function bindRowClicks(container, handler) {
  if (!container || !handler) return;
  container.querySelectorAll('[data-neo-id]').forEach((el) => {
    const run = () => {
      const id = el.getAttribute('data-neo-id');
      const found = state.asteroids.find((n) => n.id === id);
      if (found) handler(found);
    };
    el.addEventListener('click', run);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); run(); }
    });
  });
}

function detailCell(label, val) {
  return `<div class="detail-cell"><span class="detail-label">${escapeHtml(label)}</span><span class="detail-val">${escapeHtml(val ?? '—')}</span></div>`;
}

export function openAsteroidModal(neo, { loadingExtra = false, extraError = null } = {}) {
  modalAsteroidRef = neo;
  const backdrop = document.getElementById('detailModalBackdrop');
  if (!backdrop) return;

  document.getElementById('modalAsteroidName').textContent = neo.name;
  document.getElementById('modalAsteroidId').textContent = `NASA Neo Reference ID: ${neo.neoReferenceId || neo.id}${neo.designation ? ` · ${neo.designation}` : ''}`;
  document.getElementById('modalBadges').innerHTML = `${statusTag(neo)}${neo.isSentryObject ? ' <span class="tag tag-sentry">Sentry</span>' : ''}`;

  const jpl = document.getElementById('modalJplLink');
  const safe = getSafeJplUrl(neo.nasaJplUrl);
  if (jpl) {
    if (safe) { jpl.href = safe; jpl.classList.remove('hidden'); }
    else { jpl.removeAttribute('href'); jpl.classList.add('hidden'); }
  }

  const d = neo.estimatedDiameter || {};
  const a = neo.closeApproach || {};
  const orb = neo.orbitalData;
  const history = Array.isArray(neo.closeApproachHistory) ? neo.closeApproachHistory : [];
  const hasUpcoming = Array.isArray(neo.upcomingApproaches) && neo.upcomingApproaches.length > 0;
  const rows = (hasUpcoming ? neo.upcomingApproaches : history).slice(0, 10);

  document.getElementById('modalBody').innerHTML = `
    <section>
      <h3 class="modal-sec-title">Physical Characteristics</h3>
      <div class="detail-grid">
        ${detailCell('Diameter (m)', formatDiameterRange(d.meters))}
        ${detailCell('Diameter (km)', d.kilometers?.min !== null ? `${d.kilometers.min.toFixed(3)}–${d.kilometers.max.toFixed(3)} km` : '—')}
        ${detailCell('Diameter (ft)', d.feet?.min !== null ? `${formatNumber(d.feet.min, 0)}–${formatNumber(d.feet.max, 0)} ft` : '—')}
        ${detailCell('Magnitude (H)', neo.absoluteMagnitudeH !== null ? `${neo.absoluteMagnitudeH} mag` : '—')}
        ${detailCell('PHA Status', neo.isPotentiallyHazardous ? 'Potentially Hazardous' : 'Nominal')}
        ${detailCell('Sentry Object', neo.isSentryObject ? 'Yes' : 'No')}
      </div>
    </section>
    <section>
      <h3 class="modal-sec-title">Close Approach Telemetry</h3>
      <div class="detail-grid">
        ${detailCell('Date (UTC)', a.closeApproachDateFull || a.closeApproachDate || '—')}
        ${detailCell('Orbiting Body', a.orbitingBody || 'Earth')}
        ${detailCell('Velocity (km/s)', formatVelocity(a.velocityKmPerSec))}
        ${detailCell('Velocity (km/h)', a.velocityKmPerHour ? `${formatNumber(a.velocityKmPerHour, 0)} km/h` : '—')}
        ${detailCell('Miss Distance (km)', a.missDistanceKm ? `${formatNumber(a.missDistanceKm, 0)} km` : '—')}
        ${detailCell('Lunar Distance', a.missDistanceLunar ? `${a.missDistanceLunar.toFixed(2)} LD` : '—')}
        ${detailCell('Astronomical Units', a.missDistanceAu ? `${a.missDistanceAu.toFixed(5)} AU` : '—')}
        ${detailCell('Miss Distance (mi)', a.missDistanceMiles ? `${formatNumber(a.missDistanceMiles, 0)} mi` : '—')}
        ${detailCell('Velocity (mph)', a.velocityMph ? `${formatNumber(a.velocityMph, 0)} mph` : '—')}
      </div>
    </section>
    <section>
      <h3 class="modal-sec-title">Orbital Parameters</h3>
      ${
        loadingExtra
          ? '<div class="inline-loading"><span class="spinner-sm"></span><span>Fetching NASA /neo orbital elements…</span></div>'
          : extraError
            ? `<div class="note-line warn">${escapeHtml(extraError)}</div>`
            : orb
              ? `
                ${orb.orbitClass?.description ? `<div class="note-line"><strong>${escapeHtml(orb.orbitClass.type || 'Class')}:</strong> ${escapeHtml(orb.orbitClass.description)}</div>` : ''}
                <div class="detail-grid">
                  ${detailCell('Orbit ID', orb.orbitId)}
                  ${detailCell('Uncertainty (0–9)', orb.orbitUncertainty)}
                  ${detailCell('Observations', orb.observationsUsed ? formatNumber(orb.observationsUsed) : '—')}
                  ${detailCell('Eccentricity (e)', orb.eccentricity !== null ? orb.eccentricity.toFixed(5) : '—')}
                  ${detailCell('Semi-Major Axis', orb.semiMajorAxis !== null ? `${orb.semiMajorAxis.toFixed(4)} AU` : '—')}
                  ${detailCell('Inclination (i)', orb.inclination !== null ? `${orb.inclination.toFixed(3)}°` : '—')}
                  ${detailCell('Orbital Period', orb.orbitalPeriod !== null ? `${orb.orbitalPeriod.toFixed(2)} d` : '—')}
                  ${detailCell('Perihelion (q)', orb.perihelionDistance !== null ? `${orb.perihelionDistance.toFixed(4)} AU` : '—')}
                  ${detailCell('Aphelion (Q)', orb.aphelionDistance !== null ? `${orb.aphelionDistance.toFixed(4)} AU` : '—')}
                  ${detailCell('MOID', orb.minimumOrbitIntersection !== null ? `${orb.minimumOrbitIntersection.toFixed(5)} AU` : '—')}
                  ${detailCell('First Obs.', orb.firstObservationDate)}
                  ${detailCell('Last Obs.', orb.lastObservationDate)}
                </div>
              `
              : '<div class="note-line">Orbital data unavailable for this record.</div>'
      }
    </section>
    ${
      rows.length
        ? `
          <section>
            <h3 class="modal-sec-title">${hasUpcoming ? 'Upcoming Approaches' : 'Close Approach History'}</h3>
            <div class="table-scroll">
              <table class="data-table">
                <thead><tr><th>Date</th><th>Body</th><th class="num">Velocity</th><th class="num">Distance</th><th class="num">LD</th></tr></thead>
                <tbody>
                  ${rows.map((r) => `<tr><td class="mono">${escapeHtml(r.closeApproachDate || '—')}</td><td>${escapeHtml(r.orbitingBody || '—')}</td><td class="num mono">${escapeHtml(formatVelocity(r.velocityKmPerSec))}</td><td class="num mono">${escapeHtml(r.missDistanceKm ? `${formatNumber(r.missDistanceKm, 0)} km` : '—')}</td><td class="num mono">${escapeHtml(r.missDistanceLunar ? `${r.missDistanceLunar.toFixed(2)} LD` : '—')}</td></tr>`).join('')}
                </tbody>
              </table>
            </div>
          </section>
        `
        : ''
    }
  `;

  backdrop.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

export function updateAsteroidModal(neo, options = {}) {
  if (!modalAsteroidRef || modalAsteroidRef.id !== neo.id) return;
  openAsteroidModal(neo, options);
}

export function closeAsteroidModal() {
  modalAsteroidRef = null;
  document.getElementById('detailModalBackdrop')?.classList.add('hidden');
  document.body.style.overflow = '';
}
