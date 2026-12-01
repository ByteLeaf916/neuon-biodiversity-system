# Biodiversity Web Portal

React + TypeScript + Vite + Tailwind administrative and knowledge portal for the
Smart Ground-Truthing and Digital Biodiversity System.

The portal talks to the Express API in [`../backend`](../backend/README.md) and never to
MySQL/TiDB directly. All API calls go through `src/lib/api.ts`, which prefixes requests
with `VITE_API_URL` (default `http://localhost:3000/api`) and attaches the JWT access
token as a bearer header.

## Configuration

Copy `.env.example` to `.env` inside `biodiversity-web/`:

```sh
cp .env.example .env
```

| Variable | Purpose |
| --- | --- |
| `VITE_API_URL` | Base URL of the Express API, including the `/api` prefix |
| `VITE_CARTO_API_KEY` | CARTO basemap key used by the analytics map. This is a browser key: restrict it to allowed origins in the CARTO dashboard |

Vite inlines `VITE_*` values into the client bundle, so never place a secret in them.
Secrets belong in `backend/.env` only.

## Modules

| Area | Component |
| --- | --- |
| Authentication UI | `src/App.tsx` (login, refresh, password reset) |
| Admin dashboard | `src/components/AdminDashboard.tsx` (shared with the root PWA build) |
| Analytics and maps | `src/components/AnalyticsDashboard.tsx`, `src/components/ParkMap.tsx` |
| Field records / tagging | `src/components/TaggedPlantsDashboard.tsx`, `src/components/PlantCatalog.tsx` |
| IoT telemetry | `src/components/IoTDashboard.tsx` |

## Commands

```sh
npm ci
npm run dev     # Vite dev server on http://localhost:5173
npm run lint    # Oxlint
npm run build   # tsc -b && vite build
npm run preview # serve the production build
```

Local HTTPS (needed for camera/QR scanning on a physical phone) is provided by the
repository root's `compose.https.yaml` profile. See the root README for the full stack
instructions.
