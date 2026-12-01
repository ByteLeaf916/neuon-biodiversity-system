# COS30049 — Project Neon AI

React, TypeScript, and Vite frontend for the biodiversity system.

The new [backend foundation](backend/README.md) lives in `backend/` with its own dependencies and tests. Authentication, domain workflows, and database schema are not implemented yet.

The frontend includes a plant catalog and admin dashboard with mock data. Login currently requests `http://localhost:5000/api/login`; the foundation API defaults to port 3000 and does not implement that endpoint. Login integration requires an agreed authentication contract. Password reset remains simulated, and the local "Remember device" marker is not an authentication credential.

## Catalog and QR demo

Use **Preview demo plant catalog** on the login page (or `?demo=catalog`) to try the non-sensitive sample catalog without a backend login. This opens only the demo catalog, not the administration dashboard.

The catalog supports search by common/scientific name, family, and species code; conservation-status filters; validated additions with unique codes; confirmed removal; and printing an individual QR tag. Changes live in browser `sessionStorage`, survive navigation and refresh in the same tab, and can be discarded with **Reset demo records**. They are not database records, offline synchronization, or shared data. Do not enter sensitive field data into the demo.

QR tags encode `neuon:demo:species:<code>` and are visibly marked as demo identifiers. They do not link to a public species profile or claim that field lookup is implemented.

These catalog features were adapted from Sasiru202's `Neuon-Biodiversity-System`, commit `4260c6da6d8a57133fa2a55158cad60229d955cd`. The existing backend foundation and Docker layout are retained. The prototype's plaintext login, unauthenticated database mutations, hard-coded database/client addresses, committed dependencies, and broken Expo layout were not imported. Its admin dashboard already matches this repository.

## Mobile field application

The proposal specifies a React/Vite PWA for the mobile field application (sections 6.1, 7.1, and 7.7), alongside the web knowledge/admin portal. Open `/field` or choose **Open mobile field app demo** on the login page. Sasiru's mobile dashboard/scanner concepts are adapted to the existing stack rather than introducing a separate Expo application.

The mobile demo has a field menu, a searchable sample species catalog, camera QR scanning, and manual tag entry. It uses the same demo tag format and sample catalog as the web portal. Unsupported tags are rejected, and unknown demo species show an explicit error. Scanning does not navigate to arbitrary QR URLs. Camera access is requested only when **Start camera** is pressed and is released when leaving the scanner or after a successful scan.

Production builds generate a PWA manifest and service worker that cache the application shell, scanner module, and sample species for offline use after an initial successful visit. The cache excludes API routes and contains no authenticated API responses. External species photographs are not cached. Updates wait until existing tabs close rather than reloading an active session.

Use Node.js 24, run `npm ci`, then `npm run build` and `npm run preview` to test the PWA. The dev server does not register a service worker. Installation, service workers, and camera access on a physical phone require HTTPS; `localhost` is sufficient for desktop development. The default Docker localhost bindings do not expose the app to phones. The **Network available** badge reports browser connectivity, not backend readiness.

This integration supplies the mobile app foundation and demo QR/catalog workflow. Authentication/RBAC, photos/GPS capture, persistent offline field records in IndexedDB, UUID reconciliation/synchronization, approved public profiles, and AI remain unimplemented and require the shared contracts described in `AGENTS.md`.

Run `npm run test:qr` for the QR contract's Node.js native tests. There is no React component test runner configured.

## Run with Docker

Install and start Docker Desktop with Linux containers enabled. Run these commands from the project directory; Node.js does not need to be installed locally.

```sh
docker compose up --build -d web
```

Open http://localhost:5173. Source files are mounted into the container and changes reload automatically. File polling is enabled for Docker Desktop on Windows. After changing dependencies in `package.json` or `package-lock.json`, run the same command again to rebuild.

The Analytics map uses CARTO Voyager tiles. Request a basemap key at [CARTO Basemaps](https://carto.com/basemaps/apikey/) and set `VITE_CARTO_API_KEY=your-key` in the project-root `.env` file (ignored by Git). Recreate the development web container to load it:

```sh
docker compose up -d --force-recreate web
```

For production builds, provide `VITE_CARTO_API_KEY` in the environment when building. This key is sent to browsers, so restrict its allowed websites in the CARTO dashboard.

```sh
docker compose logs -f web
docker compose exec web npm run lint
docker compose exec web npm run build
```

## Production container

Build the static frontend and serve it using Nginx, including fallback routing for client-side pages:

```sh
docker compose --profile production up --build -d production
```

Open http://localhost:8081. Rebuild after source changes. This container serves only the frontend; it does not proxy backend requests.

Both ports bind to localhost. Override `DEV_PORT` or `PROD_PORT` in your shell if a port is already in use. For example, in PowerShell: `$env:DEV_PORT = '5174'` before starting the development container.

Stop and remove the frontend containers (add `--profile backend` to include the optional API):

```sh
docker compose --profile production down
```

## Original Vite template notes

# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
