# Sasiru repository integration

Source: Sasiru202/Neuon-Biodiversity-System at commit `4260c6da6d8a57133fa2a55158cad60229d955cd`.

## Imported and adapted

- Catalog layout, search by family/code, conservation-status filters, add/remove controls, and QR tag dialog.
- React Hook Form/Zod validation, case-insensitive duplicate-code rejection, removal confirmation, and reset.
- Browser session storage for demonstration changes across view navigation and refresh. This is not offline field-record storage or synchronization.
- Individual QR tag printing with a validated `neuon:demo:species:<code>` contract.
- Mobile field menu and scanner concepts, adapted from the Expo prototype into the proposal's React/Vite PWA at `/field`.
- Shared sample species lookup, camera/manual QR scanning, and offline caching of the application shell and sample catalog.

The original backend foundation, security middleware, Sequelize/migration tooling, MQTT/Socket.IO lifecycle, backend tests, frontend location, and Docker services are retained. The source admin dashboard already matches the local version.

The prototype's raw password login, unauthenticated database routes, hard-coded connection settings, committed dependencies, machine-local QR links, and broken/mismatched Expo project were excluded. No domain schema or authentication contract was invented.

## Proposal alignment

The supplied proposal specifies both a mobile field application and a web knowledge/admin system. Its technology selection and mobile test environment describe a React/Vite PWA with IndexedDB and Android Chrome (sections 6.1, 7.1, and 7.7). The `/field` mobile interface and root web portal share the existing frontend stack.

This integration is a foundation and demo workflow. Sign-in/RBAC, field record registration, photos/GPS capture, IndexedDB field storage, idempotent synchronization/conflict handling, public approved profiles, and AI still require implementation and shared contracts.

## Verification

Checks performed using Node.js 24.21.0:

- Frontend Oxlint and TypeScript/production PWA build.
- Three native Node.js QR contract tests covering round trips and malformed/untrusted tags.
- Backend ESLint and all 32 Jest/Supertest tests across five suites.
- Headless Chromium checks of login/reset navigation and validation; catalog search/status filters; required-field validation; duplicate-code rejection; add/remove/reset; refresh/session persistence; and QR print visibility.
- A generated QR screenshot was decoded with html5-qrcode to confirm its exact identifier payload.
- Mobile manual tag rejection/lookup and 375-pixel layout; simulated camera startup and track release after leaving the scanner.
- Manifest inspection, service-worker registration, offline mobile catalog reload, and confirmation that API requests are not served from offline caches.

Camera checks used a simulated Chromium media device. Physical Android installation/camera scanning, MySQL, Mosquitto, ESP32, and FastAPI were not tested. Browser session storage is not durable field-data storage. Production PWA/device use requires HTTPS.
