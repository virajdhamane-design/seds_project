/**
 * AEGIS Main Application
 * Orchestrates GSAP ScrollTrigger choreography, Three.js Earth hero,
 * live NASA NeoWs backend fetching, Chart.js figures, and the Explorer.
 */

import { fetchServerStatus, fetchAsteroids, fetchAsteroidDetail } from './api.js';
import { state } from './state.js';
import { renderTelemetryCharts, renderAnalyticsCharts } from './charts.js';
import { initSpaceView, updateSpaceView } from './spaceView.js';
import {
  setConnectionStatus,
  renderLoading,
  showError,
  clearError,
  renderSummary,
  renderHazardMonitoring,
  renderRecentObservations,
  renderCloseApproaches,
  renderExplorerTable,
  renderExplorerInspector,
  renderAboutStats,
  openAsteroidModal,
  updateAsteroidModal,
  closeAsteroidModal,
} from './ui.js';

let approachFilter = 'all';
let approachSort = 'date';
let analyticsFilter = 'all';

function initScrollExperience() {
  // Subtle translucent backing on top nav after leaving top of hero
  const nav = document.getElementById('siteNav');
  const navLinks = Array.from(document.querySelectorAll('.nav-link'));
  const sections = ['telemetry', 'approaches', 'analytics', 'explorer', 'about']
    .map((id) => document.getElementById(id))
    .filter(Boolean);

  const onScroll = () => {
    nav?.classList.toggle('scrolled', window.scrollY > 40);
    const probe = window.scrollY + 140;
    let activeId = '';
    for (const sec of sections) {
      if (sec.offsetTop <= probe) activeId = sec.id;
    }
    navLinks.forEach((link) => {
      link.classList.toggle('active', link.getAttribute('href') === `#${activeId}`);
    });
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  if (!window.gsap) return;
  const gsap = window.gsap;
  if (window.ScrollTrigger) gsap.registerPlugin(window.ScrollTrigger);

  // Elegant hero entrance
  gsap.from('.reveal-hero', {
    y: 24,
    opacity: 0,
    duration: 0.9,
    stagger: 0.09,
    ease: 'power3.out',
    clearProps: 'transform,opacity',
  });

  // Gentle scroll-linked fades for each editorial section
  if (window.ScrollTrigger) {
    document.querySelectorAll('.reveal-up').forEach((el) => {
      gsap.from(el, {
        y: 28,
        opacity: 0,
        duration: 0.75,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: el,
          start: 'top 86%',
          once: true,
        },
      });
    });

    document.querySelectorAll('.reveal-stagger').forEach((group) => {
      gsap.from(group.children, {
        y: 20,
        opacity: 0,
        duration: 0.65,
        stagger: 0.07,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: group,
          start: 'top 85%',
          once: true,
        },
      });
    });
  }
}

function syncDateInputs(s, e) {
  ['startDateInput', 'mobileStartDateInput'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = s;
  });
  ['endDateInput', 'mobileEndDateInput'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = e;
  });
}

async function loadEnrichedAsteroid(baseNeo) {
  if (state.detailCache.has(baseNeo.id)) {
    return { asteroid: state.detailCache.get(baseNeo.id), error: null };
  }
  try {
    const resp = await fetchAsteroidDetail(baseNeo.id);
    const enriched = {
      ...baseNeo,
      ...resp.asteroid,
      closeApproach: baseNeo.closeApproach || resp.asteroid.closeApproach,
    };
    state.detailCache.set(baseNeo.id, enriched);
    if (resp.meta?.rateLimit) {
      setConnectionStatus({
        status: 'online',
        label: 'LIVE',
        rateLimit: resp.meta.rateLimit,
        usingDemoKey: resp.meta.usingDemoKey,
      });
    }
    return { asteroid: enriched, error: null };
  } catch (err) {
    return { asteroid: baseNeo, error: `Orbital lookup failed: ${err.message}` };
  }
}

async function handleOpenModalDetails(baseNeo) {
  if (state.detailCache.has(baseNeo.id)) {
    openAsteroidModal(state.detailCache.get(baseNeo.id));
    return;
  }
  openAsteroidModal(baseNeo, { loadingExtra: true });
  const { asteroid, error } = await loadEnrichedAsteroid(baseNeo);
  updateAsteroidModal(asteroid, { loadingExtra: false, extraError: error });
}

async function handleSelectExplorerRow(baseNeo) {
  state.selectedExplorerId = baseNeo.id;
  renderExplorerTable(handleSelectExplorerRow);

  if (state.detailCache.has(baseNeo.id)) {
    renderExplorerInspector(state.detailCache.get(baseNeo.id), { onExpandModal: handleOpenModalDetails });
    return;
  }
  renderExplorerInspector(baseNeo, { loadingExtra: true, onExpandModal: handleOpenModalDetails });
  const { asteroid, error } = await loadEnrichedAsteroid(baseNeo);
  if (state.selectedExplorerId === baseNeo.id) {
    renderExplorerInspector(asteroid, {
      loadingExtra: false,
      extraError: error,
      onExpandModal: handleOpenModalDetails,
    });
  }
}

function validateRange(s, e) {
  if (!s || !e) return 'Select both a start date and an end date.';
  const d1 = new Date(`${s}T00:00:00Z`);
  const d2 = new Date(`${e}T00:00:00Z`);
  if (Number.isNaN(d1.getTime()) || Number.isNaN(d2.getTime())) return 'Enter valid dates.';
  if (d1 > d2) return 'Start date cannot be later than end date.';
  const maxDays = state.serverStatus?.maxInclusiveDays || 7;
  const days = Math.round((d2 - d1) / (24 * 60 * 60 * 1000)) + 1;
  if (days > maxDays) return `NASA NeoWs allows a maximum of ${maxDays} days (selected ${days}).`;
  return null;
}

function renderAllSections() {
  renderSummary();
  renderTelemetryCharts(state.asteroids, handleOpenModalDetails);
  renderHazardMonitoring(handleOpenModalDetails);
  renderRecentObservations(handleOpenModalDetails);
  updateSpaceView(state.asteroids);
  renderCloseApproaches(approachFilter, approachSort, handleOpenModalDetails);
  renderAnalyticsCharts(state.asteroids, analyticsFilter, handleOpenModalDetails);
  renderExplorerTable(handleSelectExplorerRow);
  renderAboutStats();

  const exp = state.asteroids.find((a) => a.id === state.selectedExplorerId)
    || state.summary?.closestAsteroid
    || state.asteroids[0]
    || null;

  if (exp) {
    state.selectedExplorerId = exp.id;
    renderExplorerTable(handleSelectExplorerRow);
    renderExplorerInspector(state.detailCache.get(exp.id) || exp, { onExpandModal: handleOpenModalDetails });
  } else {
    renderExplorerInspector(null);
  }
}

async function loadAsteroids({ startDate, endDate, forceRefresh = false } = {}) {
  clearError();
  const s = startDate || state.dateRange.startDate;
  const e = endDate || state.dateRange.endDate;
  const err = validateRange(s, e);
  if (err) {
    showError('INVALID RANGE', err);
    return;
  }

  renderLoading(true);
  setConnectionStatus({ status: 'loading', label: 'SYNC' });

  try {
    const data = await fetchAsteroids({ startDate: s, endDate: e, forceRefresh });
    state.asteroids = data.asteroids || [];
    state.summary = data.summary || null;
    state.meta = data.meta || null;
    state.dateRange.startDate = data.meta?.startDate || s;
    state.dateRange.endDate = data.meta?.endDate || e;
    syncDateInputs(state.dateRange.startDate, state.dateRange.endDate);

    setConnectionStatus({
      status: 'online',
      label: 'LIVE',
      lastUpdated: data.meta?.lastUpdated,
      rateLimit: data.meta?.rateLimit,
      usingDemoKey: data.meta?.usingDemoKey,
    });

    renderAllSections();
  } catch (error) {
    setConnectionStatus({ status: 'error', label: 'ERROR' });
    showError('NASA API ERROR', error.message);
  } finally {
    renderLoading(false);
  }
}

function wireEvents() {
  // Mobile menu
  document.getElementById('mobileMenuBtn')?.addEventListener('click', (e) => {
    const m = document.getElementById('mobileDrawer');
    const hidden = m.classList.toggle('hidden');
    e.currentTarget.setAttribute('aria-expanded', String(!hidden));
  });
  document.querySelectorAll('.mobile-link').forEach((link) => {
    link.addEventListener('click', () => {
      document.getElementById('mobileDrawer')?.classList.add('hidden');
      document.getElementById('mobileMenuBtn')?.setAttribute('aria-expanded', 'false');
    });
  });

  // Date range forms
  document.getElementById('dateRangeForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    loadAsteroids({
      startDate: document.getElementById('startDateInput').value,
      endDate: document.getElementById('endDateInput').value,
    });
  });
  document.getElementById('mobileDateRangeForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    document.getElementById('mobileDrawer')?.classList.add('hidden');
    loadAsteroids({
      startDate: document.getElementById('mobileStartDateInput').value,
      endDate: document.getElementById('mobileEndDateInput').value,
    });
  });

  document.getElementById('refreshBtn')?.addEventListener('click', () => loadAsteroids({ forceRefresh: true }));
  document.getElementById('retryBtn')?.addEventListener('click', () => loadAsteroids({ forceRefresh: true }));
  document.getElementById('dismissErrorBtn')?.addEventListener('click', clearError);

  document.getElementById('kpiClosestCard')?.addEventListener('click', () => {
    if (state.summary?.closestAsteroid) handleOpenModalDetails(state.summary.closestAsteroid);
  });
  document.getElementById('kpiLargestCard')?.addEventListener('click', () => {
    if (state.summary?.largestAsteroid) handleOpenModalDetails(state.summary.largestAsteroid);
  });

  // Approaches filter & sort
  document.querySelectorAll('[data-approach-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      approachFilter = btn.dataset.approachFilter;
      document.querySelectorAll('[data-approach-filter]').forEach((b) =>
        b.classList.toggle('active', b.dataset.approachFilter === approachFilter)
      );
      renderCloseApproaches(approachFilter, approachSort, handleOpenModalDetails);
    });
  });
  document.getElementById('approachSortSelect')?.addEventListener('change', (e) => {
    approachSort = e.target.value;
    renderCloseApproaches(approachFilter, approachSort, handleOpenModalDetails);
  });

  // Analytics filter
  document.querySelectorAll('[data-analytics-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      analyticsFilter = btn.dataset.analyticsFilter;
      document.querySelectorAll('[data-analytics-filter]').forEach((b) =>
        b.classList.toggle('active', b.dataset.analyticsFilter === analyticsFilter)
      );
      renderAnalyticsCharts(state.asteroids, analyticsFilter, handleOpenModalDetails);
    });
  });

  // Explorer search, filters, sorting
  document.getElementById('searchInput')?.addEventListener('input', (e) => {
    state.filters.search = e.target.value;
    renderExplorerTable(handleSelectExplorerRow);
  });
  document.querySelectorAll('[data-hazard-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filters.hazard = btn.dataset.hazardFilter;
      document.querySelectorAll('[data-hazard-filter]').forEach((b) =>
        b.classList.toggle('active', b.dataset.hazardFilter === state.filters.hazard)
      );
      renderExplorerTable(handleSelectExplorerRow);
    });
  });
  document.getElementById('distanceFilterSelect')?.addEventListener('change', (e) => {
    state.filters.maxLunarDist = e.target.value;
    renderExplorerTable(handleSelectExplorerRow);
  });
  document.getElementById('diameterFilterSelect')?.addEventListener('change', (e) => {
    state.filters.minDiameterM = Number(e.target.value) || 0;
    renderExplorerTable(handleSelectExplorerRow);
  });
  document.getElementById('sortBySelect')?.addEventListener('change', (e) => {
    state.filters.sortBy = e.target.value;
    state.filters.sortDir = e.target.value === 'diameter' || e.target.value === 'velocity' ? 'desc' : 'asc';
    document.getElementById('sortDirBtn')?.classList.toggle('asc', state.filters.sortDir === 'asc');
    renderExplorerTable(handleSelectExplorerRow);
  });
  document.getElementById('sortDirBtn')?.addEventListener('click', (e) => {
    state.filters.sortDir = state.filters.sortDir === 'asc' ? 'desc' : 'asc';
    e.currentTarget.classList.toggle('asc', state.filters.sortDir === 'asc');
    renderExplorerTable(handleSelectExplorerRow);
  });
  document.querySelectorAll('.sortable-table thead th[data-sort-col]').forEach((th) => {
    th.addEventListener('click', () => {
      const col = th.dataset.sortCol;
      if (state.filters.sortBy === col) state.filters.sortDir = state.filters.sortDir === 'asc' ? 'desc' : 'asc';
      else {
        state.filters.sortBy = col;
        state.filters.sortDir = col === 'diameter' || col === 'velocity' ? 'desc' : 'asc';
      }
      document.getElementById('sortBySelect').value = col;
      document.getElementById('sortDirBtn')?.classList.toggle('asc', state.filters.sortDir === 'asc');
      renderExplorerTable(handleSelectExplorerRow);
    });
  });
  document.getElementById('clearFiltersBtn')?.addEventListener('click', () => {
    state.filters.search = '';
    state.filters.hazard = 'all';
    state.filters.maxLunarDist = 'all';
    state.filters.minDiameterM = 0;
    state.filters.sortBy = 'date';
    state.filters.sortDir = 'asc';
    document.getElementById('searchInput').value = '';
    document.getElementById('distanceFilterSelect').value = 'all';
    document.getElementById('diameterFilterSelect').value = '0';
    document.getElementById('sortBySelect').value = 'date';
    document.getElementById('sortDirBtn')?.classList.add('asc');
    document.querySelectorAll('[data-hazard-filter]').forEach((b) =>
      b.classList.toggle('active', b.dataset.hazardFilter === 'all')
    );
    renderExplorerTable(handleSelectExplorerRow);
  });

  // Modal
  document.getElementById('closeModalBtn')?.addEventListener('click', closeAsteroidModal);
  document.getElementById('closeModalFooterBtn')?.addEventListener('click', closeAsteroidModal);
  document.getElementById('detailModalBackdrop')?.addEventListener('click', (e) => {
    if (e.target.id === 'detailModalBackdrop') closeAsteroidModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAsteroidModal();
  });
}

async function bootstrap() {
  wireEvents();
  document.getElementById('sortDirBtn')?.classList.add('asc');
  initSpaceView({ onOpenDetails: handleOpenModalDetails });
  initScrollExperience();

  try {
    const status = await fetchServerStatus();
    state.serverStatus = status;
    const s = status.defaultRange?.startDate || '';
    const e = status.defaultRange?.endDate || '';
    state.dateRange.startDate = s;
    state.dateRange.endDate = e;
    syncDateInputs(s, e);
    renderAboutStats();

    setConnectionStatus({
      status: status.apiKeyConfigured ? 'loading' : 'error',
      label: status.apiKeyConfigured ? 'SYNC' : 'NO KEY',
      usingDemoKey: status.usingDemoKey,
    });

    if (!status.apiKeyConfigured) {
      showError('MISSING KEY', 'Set NASA_API_KEY in .env and restart the server.');
      return;
    }
    await loadAsteroids({ startDate: s, endDate: e });
  } catch {
    setConnectionStatus({ status: 'error', label: 'OFFLINE' });
    showError('BACKEND OFFLINE', 'Start the Express server with "npm start" and click Retry.');
  }
}

bootstrap();
