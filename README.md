# Near-Earth Asteroid Tracking and Monitoring System (AEGIS)

A modern, beginner-friendly full-stack web application that retrieves **real-time Near-Earth Object (NEO) data** from **NASA's NeoWs API** and visualizes it in a space-monitoring control center dashboard.

Built with **HTML5, CSS3, Vanilla JavaScript, Chart.js, Three.js**, and a lightweight **Node.js + Express** backend that keeps your NASA API key hidden and secure.

---

## Features

- **Mission Overview Dashboard**: Total asteroids detected, potentially hazardous asteroids (PHA), closest approaching asteroid, largest asteroid, fastest object, and upcoming close approaches preview.
- **Asteroid Information Table**: Displays asteroid name & ID, estimated min/max diameter (meters & km), velocity (km/s & km/h), distance from Earth (km & lunar distances), closest approach date, and hazard status.
- **Search, Filtering & Sorting**: Search by asteroid name or ID, filter by All / Hazardous / Non-Hazardous, sort by date, distance, diameter, velocity, or name (ascending/descending), and pick custom date ranges (up to NASA's 7-day feed limit).
- **Detailed Asteroid Modal**: Click any asteroid to view all physical characteristics, close-approach telemetry, full orbital parameters (from NASA's NeoWs Lookup endpoint `/neo/:id`), close-approach history log, and a button to open NASA/JPL's Small-Body Database (when a valid link is available).
- **Interactive Charts (Chart.js)**:
  - Diameter comparison (min vs. max meters)
  - Velocity comparison (km/s)
  - Distance from Earth comparison (km)
  - Hazardous vs. non-hazardous distribution (doughnut chart)
- **3D Space View (Three.js)**: Interactive Earth surrounded by color-coded approaching asteroids with orbit rings, hover tooltips, click-to-inspect sidebar, pause/resume, and reset view controls. Clearly labeled as an **illustrative visualization** (not to true scale or exact orbital positions).
- **Upcoming Approaches**: Chronological timeline sorted by approach date and distance from Earth.
- **Secure Backend Proxy**: Your `NASA_API_KEY` stays in `.env` on the server and is never sent to browser JavaScript or committed to GitHub. Includes short-term caching to protect your API rate limit and clear error messages for HTTP 400, 403, 429, timeouts, and offline states.

---

## Project Structure

```text
SEDS_project/
├── .env                  # Your local environment variables (ignored by Git)
├── .env.example          # Safe template for .env
├── .gitignore            # Prevents committing .env and node_modules
├── package.json          # Project dependencies and run scripts
├── README.md             # Setup and usage guide
├── server/
│   ├── server.js         # Express entry point & static file server
│   ├── config/
│   │   └── nasaConfig.js # NASA API base URL, limits, and key helpers
│   ├── routes/
│   │   └── asteroidRoutes.js # /api/status, /api/asteroids, /api/asteroids/:id
│   └── services/
│       └── nasaService.js    # Date validation, caching, JSON parsing & errors
└── public/
    ├── index.html        # Main HTML5 structure
    ├── css/
    │   └── styles.css    # Dark space control-center theme & responsive layout
    └── js/
        ├── api.js        # Calls our local Express backend (/api/*)
        ├── state.js      # Shared app state, formatters, filter & sort logic
        ├── charts.js     # Chart.js visualizations
        ├── spaceView.js  # Three.js illustrative 3D Earth & asteroid scene
        ├── ui.js         # DOM rendering for cards, table, timeline & modal
        └── app.js        # Main event wiring and application startup
```

---

## Prerequisites

- **Node.js** (version 18 or higher recommended; Node 24 is already installed on this machine)
- **npm** (included with Node.js)
- A **NASA API key** (free from [https://api.nasa.gov/](https://api.nasa.gov/))

---

## How to Run Locally

### 1. Install dependencies
Open a terminal inside the project folder and run:

```bash
npm install
```

### 2. Add your NASA API key to `.env`
A `.env` file is already included with `DEMO_KEY` so you can test right away, but `DEMO_KEY` has strict hourly/daily rate limits.

Open `.env` and replace `DEMO_KEY` with your personal NASA API key:

```env
NASA_API_KEY=YOUR_ACTUAL_NASA_API_KEY
PORT=3000
```

> **Security Tip:** Never commit `.env` to GitHub. It is already listed inside `.gitignore`.

If you ever clone this project fresh, copy `.env.example` to `.env`:
```bash
cp .env.example .env
```

### 3. Start the server
```bash
npm start
```

### 4. Open the dashboard
Visit **[http://localhost:3000](http://localhost:3000)** in your browser.

For development with automatic restarts when you edit backend files:
```bash
npm run dev
```

---

## API Endpoints (Backend Proxy)

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/status` | Returns server status, whether a key is configured (`DEMO_KEY` flag, never the key itself), and default 7-day range. |
| `GET` | `/api/asteroids?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD` | Proxies NASA NeoWs `/feed` (max 7 inclusive days). Add `&refresh=true` to bypass the 5-minute cache. |
| `GET` | `/api/asteroids/:id` | Proxies NASA NeoWs `/neo/:id` for full orbital elements and close-approach history (cached 15 minutes). |

---

## Troubleshooting

- **"NASA API rate limit exceeded (HTTP 429)"**: `DEMO_KEY` only allows a small number of requests per hour. Add your personal API key from [api.nasa.gov](https://api.nasa.gov/) to `.env` and restart the server.
- **"NASA API rejected the API key (HTTP 403)"**: Double-check for extra spaces or typos in `NASA_API_KEY` inside `.env`.
- **"Maximum range of 7 days"**: NASA's NeoWs Feed API limits each query to 7 calendar days inclusive (for example, `2026-12-22` to `2026-12-28`).
- **3D view not displaying**: Make sure WebGL is enabled in your browser. All dashboard cards, table, and Chart.js visualizations work without WebGL.

---

## Notes & Disclaimers

- All asteroid data is retrieved live from **NASA's Near Earth Object Web Service (NeoWs)**.
- The **3D Space View** uses real asteroids from your current query, but sizes, distances, and orbital paths are **illustrative and scaled for clarity** rather than scientifically exact ephemeris positions.
