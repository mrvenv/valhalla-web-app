# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

`valhalla-web` (package name) is the ReactJS demo app that runs on https://valhalla.openstreetmap.de. It is a SPA frontend over the [Valhalla](https://github.com/valhalla/valhalla/CLAUDE.md) routing engine — it builds Valhalla `/route`, `/isochrone`, `/locate`, and `/height` requests and renders results on a MapLibre map. There is no backend in this repo.

## Commands

```bash
npm run dev            # Vite dev server on http://localhost:3000 (alias: npm start)
npm run build          # Vite production build → ./build (NOT ./dist)
npm run preview        # Serve the production build

npm test               # Vitest (watch mode); single test: npx vitest run path/to/file.spec.ts
npm run test:coverage  # Vitest with v8 coverage
npm run test:e2e       # Playwright (chromium + firefox); auto-starts dev server if not running
npm run test:e2e -- --project=chromium   # Single browser
npm run test:e2e:ui    # Playwright Test UI
npm run test:e2e:headed -- --project=firefox

npm run lint           # ESLint
npm run typecheck      # tsc --noEmit
npm run prettier       # Format
npm run check          # prettier:check && lint  (run before opening a PR)
npm run check:deps     # taze: list outdated deps interactively
```

Husky `pre-commit` runs `npm run typecheck && npx lint-staged` (eslint --fix on `*.{js,jsx,ts,tsx}`, prettier on `*.{json,md,scss,yaml,yml}`). CI (`.github/workflows/playwright.yml`) runs typecheck → lint → vitest → playwright (chromium only) on every PR.

## Tech stack

- **React 18** + **TypeScript** (strict, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`) + **Vite 7**
- **TanStack Router** (code-based, not file-based — see `src/routes.tsx`)
- **TanStack Query** for all Valhalla/Nominatim fetches
- **Zustand** + `immer` + `devtools` middleware for client state (3 stores in `src/stores/`)
- **Tailwind CSS v4** via `@tailwindcss/vite` + **shadcn/ui** (style `new-york`, base `slate`, lucide icons; see `components.json`)
- **maplibre-gl** + **react-map-gl** + `@watergis/maplibre-gl-terradraw` for drawing exclude-polygons
- **react-day-picker** (used by the shadcn `Calendar` primitive that powers the date/time button)
- **date-fns** for formatting
- **zod** for env/search-param/URL validation
- Path alias: `@/*` → `src/*`

## Architecture

### Entry & routing

```
src/index.tsx                      Mounts <RouterProvider> wrapped in TanStackQuery <Provider>
└─ src/routes.tsx                  Defines the router (code-based)
   └─ rootRoute → RootComponent    Renders <Outlet/> + dev-only TanStack devtools
      ├─ '/'                       beforeLoad redirects to '/directions'
      └─ '/$activeTab'             component=<App/>; validateSearch=zodValidator(searchParamsSchema)
                                   activeTab ∈ {'directions','isochrones','tiles'}; invalid → redirect
```

`<App/>` (`src/app.tsx`) wraps everything in `MapProvider` and renders the `RouteTabs` bar, `MapComponent` (in a wrapper below that bar), `RoutePlanner`, `SettingsPanel`, plus a sonner `<Toaster/>`.

URL search params are the source of truth for `profile` (costing model) and `style` (map style); a `retainSearchParams` middleware keeps them across tab switches. Schema is in `src/utils/route-schemas.ts`.

The map view is permalinked in the URL hash as `#map=zoom/lat/lng` (OSM format; `formatMapHash` / `parseMapHash` in `src/components/map/utils.ts`), written on every `moveEnd`. Initial view precedence: `#map=` > `localStorage['last_center']` > `VITE_CENTER_COORDS`. **The hash is ignored when `wps` is set**: the map fits to the response extent instead.

**Every `navigate()` / `redirect()` must pass `hash: true`**: TanStack Router drops the hash on any navigation that omits it, which silently wipes `#map=`. Navigations that only touch the hash must pass `search: true`, otherwise all non-retained search params (incl. `wps`) are dropped.

The Vite `base` is derived from `package.json` `homepage` (see `vite.config.ts → getBaseUrl()`), and the router uses `import.meta.env.BASE_URL`. The PR-preview workflow rewrites `homepage` before building so the bundle is served from `/{PR_NUMBER}/`.

### State

Four Zustand stores, each with `immer` + `devtools`:

- `src/stores/common-store.ts` — settings panel/directions panel open state, costing settings, dateTime, map-ready flag. `Profile` enum and `profileEnum` zod schema live here.
- `src/stores/directions-store.ts` — waypoints (with geocode results), route results, highlighted maneuver, optimized-route flag, active-route index.
- `src/stores/isochrones-store.ts` — input/result, range/interval/denoise/generalize, color palette, opacity.
- `src/stores/workspace-store.ts` — the user's project: custom trucks and routes. A route holds waypoints, profile, truck id and a full settings snapshot (route preferences such as `fuel_weight` live here, not on the truck). `openRouteIds` / `activeRouteId` are the browser-like route tabs. The only store with `persist` (`localStorage['valhalla_workspace']`, v2 with a migration from v1). `buildWorkspaceFile` / `parseWorkspaceFile` (zod-validated) are the JSON export/import format: all trucks (built-in included) and all routes; import merges by id and skips built-in trucks. Built-in trucks live in `src/utils/truck-presets.ts` (`BUILT_IN_TRUCKS`, `TRUCK_NUMERIC_PARAMS`: vehicle dimensions/weights/axles/top speed + hazmat).

Server-state lives in TanStack Query. The global `QueryClient` (`src/lib/tanstack-query/root-provider.tsx`) sets `refetchOnWindowFocus: false`, `retry: 1`, `staleTime: 5min`, `gcTime: 10min`. Query hooks are in `src/hooks/use-*-queries.ts`. The directions and isochrones queries are manual (`enabled: false`) and built on `useRestartableQuery`: its `refetch()` cancels a running fetch and restarts it with the latest inputs (plain TanStack `refetch()` joins a first, still-running fetch, so settings changed meanwhile were dropped). Their query functions must pass the `signal` to every `fetch` and skip store writes/toasts once it is aborted. They read inputs directly from Zustand stores via `useStore.getState()` and from the router via `router.state.location.search` rather than parameters — keep that pattern when adding new queries.

### Components

- `src/components/map/` — MapLibre map. `index.tsx` is the orchestrator; `parts/` holds map sublayers (route lines, isochrone polygons, hover popups, draw controls, marker icons). `valhalla-layers.ts` defines internal Valhalla edge/node/shortcut/access-restriction MVT layer IDs. The default Shortbread style is bundled (`map/styles/versatiles-colorful.json`), not served from `public/`: vector.openstreetmap.org only sends CORS headers for its sprites to whitelisted origins (localhost works, our deployments don't), so the sprite lives in `public/styles/sprites/` and `constants.ts` injects its absolute URL at runtime (MapLibre rejects relative sprite URLs). Glyphs come from `tiles.versatiles.org` (CORS `*`).
- `src/components/directions/`, `src/components/isochrones/`, `src/components/tiles/` — the three tab panels.
- Permalinks (`wps` URL param ↔ waypoints/isochrone center) are handled by `src/hooks/use-directions-permalink.ts` / `use-isochrones-permalink.ts`, called from `RoutePlanner`. They must **not** live inside the tab panels: `SheetContent` unmounts while the sidebar is closed (the default on mobile), so a pasted link would never load.
- `src/components/quick-settings.tsx` — left-sidebar "Quick Settings" collapsible panel. Hosts the most-used controls inline so they're visible without opening the advanced panel: ferry/highway/toll icon buttons (a state-decorated `IconEnumButton` for each), a `DateTimeButton`, and the directions language picker. Used by both the directions and isochrones tabs (the latter passes `showLanguage={false}`). Also owns the URL ↔ store sync for `use_highways`/`use_tolls`/`use_ferry`/`alternates`/`lang`. Renders the `SettingsButton` ("Advanced settings") at the bottom — that's the entry point to `SettingsPanel`.
- `src/components/project/` — `ProjectMenu` (top of the directions tab: collapsible "Project" with Routes / Vehicles lists and export/import) and `RouteTabs`, a Chrome-like tab strip of the open routes, fixed across the top of the whole app (rendered in `app.tsx`; `+` new blank route, `×` closes the tab but keeps the route, double-click renames). It is `h-10`, so the map wrapper and both side sheets start at `top-10`.
- `src/hooks/use-active-route-sync.ts` — `useActiveRouteSync` (called from `RoutePlanner`) ties the active tab to the app: switching tabs loads the route's settings, waypoints and profile and recalculates; every later change of settings, waypoints or profile is autosaved into the route shown. The truck id is only set explicitly (`useApplyTruck`). On page load a `wps` link opens in a new "Shared route" tab instead of overwriting the restored one; closing the last tab opens a blank one.
- `src/components/garage/` — the truck picker shown in QuickSettings for the truck profile, and the truck configurator dialog. Choosing a truck writes its specs into the costing settings of the active route (`useApplyTruck`, switching to the truck profile if needed); editing a built-in truck saves a copy.
- `src/components/settings-panel/` — full ("advanced") costing options panel. `settings-options.ts` holds `settingsInit`, `settingsInitTruckOverride`, the per-profile `profileSettings` / `generalSettings` lists, and the `languageOptions` / language storage helpers. `settings-panel.tsx` renders `Profile Settings` + `General Settings`, including the `alternates` slider (directions tab only, via `DIRECTIONS_ONLY_PARAMS`). `use_highways` / `use_tolls` / `use_ferry` are **0–1 sliders here and the single source of truth**: the QuickSettings icons are presets (no/yes/preferred → 0/0.5/1) that write the slider value, and they show a trigger-only "custom" state when the slider holds any other value. `QUICK_SETTING_PARAMS` are kept when `resetSettings` runs (cross-profile, URL-permalinked).
- `src/components/ui/` — shadcn/ui primitives (do not rename — they're tracked by `components.json`). `icon-enum-setting.tsx` (`IconEnumButton`), `date-time-button.tsx`, and `calendar.tsx` are the QuickSettings building blocks.
- `src/components/types.ts` — shared `PossibleSettings`, `ActiveWaypoint`, Valhalla response types.

### Backend integration

- **Valhalla base URL**: `getBaseUrl()` in `src/utils/base-url.ts` reads `localStorage['valhalla_base_url']` first, then falls back to `VITE_VALHALLA_URL`. The settings panel lets users override and `testConnection()` validates by hitting `/status` and checking `available_actions` includes `route` and `isochrone`.
- **Comparison mode**: a second, "original" (upstream) Valhalla server is configured via `VITE_VALHALLA_ORIGINAL_URL` (`getOriginalBaseUrl()`). Server Settings has presets to make either the new or the original server the main one, plus a "Comparison mode" switch (`compareMode` in `common-store`, persisted in `localStorage['valhalla_compare_mode']`). While it is on, `useDirectionsQuery` sends the same `/route` request to the original server as well (best-effort: failures only toast). The result lands in `directions-store.comparison`, is drawn as a dashed line (`map/parts/comparison-route-line.tsx`), and is diffed against the main route in `directions/comparison-card.tsx`. The original server has no fuel model, so when the main route returns `fuel`, the original route's geometry is POSTed to the main server's `/trace_route` (`map_snap`, same costing options; `buildFuelEstimateRequest` in `src/utils/valhalla.ts`) and the matched fuel fills in the original summary. The shape is densified to ≤ 1 km point gaps first: map matching breaks on longer gaps (straight highway segments) and `/trace_route` then silently returns only the trip up to the break. It is also split at the intermediate waypoints (`splitRouteAtWaypoints`) and each part traced separately, since matching likewise stops where the route turns back on itself (e.g. a dead end at a waypoint); lengths and fuel are summed. A match whose length deviates > 2 % from the original route is dropped with a toast. That needs raised `service_limits.trace.max_distance`/`max_shape` on the main server for long routes. Isochrones are not compared.
- **Client ID header**: Valhalla requests to the **default** or **original** server send `X-Client-Id: ${VITE_CLIENT_ID}` (via `getValhallaHeaders()` in `src/utils/valhalla.ts`). Requests to any custom server send no custom headers and no `Content-Type`, so they stay CORS-"simple": a bare `valhalla_service` (e.g. `localhost:8002`) answers OPTIONS preflights with 405; production only works because nginx answers them. `src/index.tsx` warns at startup if it's unset or `unknown-web-app`. Production CI sets it to `public-web-app`.
- **Nominatim**: `src/utils/nominatim.ts`, base URL from `VITE_NOMINATIM_URL`.

### Conventions

- **File and folder names are KEBAB_CASE**, enforced by `eslint-plugin-check-file`. Spec/test/`.d.ts`/config files are exempt. Test files are `*.spec.ts(x)` colocated next to source.
- Vitest uses `jsdom` + `pool: 'vmForks'`. Setup in `src/test-setup.ts` polyfills `ResizeObserver` and imports `@testing-library/jest-dom/vitest`.
- Don't edit `src/components/ui/*` to add app-specific behavior — wrap them. `lib/utils.ts` exports `cn()` (clsx + tailwind-merge).

## Environment variables

All build-time, prefixed `VITE_`. Defined in `.env`, typed in `src/vite-env.d.ts`:

| Var                          | Purpose                                                                          |
| ---------------------------- | -------------------------------------------------------------------------------- |
| `VITE_VALHALLA_URL`          | Valhalla server base URL (overridable via UI/localStorage)                       |
| `VITE_VALHALLA_ORIGINAL_URL` | Original Valhalla used as the comparison-mode baseline (default: osm.de)         |
| `VITE_NOMINATIM_URL`         | Nominatim server for geocoding                                                   |
| `VITE_TILE_SERVER_URL`       | Raster tile URL template `{z}/{x}/{y}.png`                                       |
| `VITE_CENTER_COORDS`         | Initial map center `"lat,lng"`                                                   |
| `VITE_DEFAULT_COSTING_MODEL` | Default profile (auto/bicycle/pedestrian/car/truck/bus/motor_scooter/motorcycle) |
| `VITE_CLIENT_ID`             | Sent as `X-Client-Id` on Valhalla requests                                       |

## Deployment

- **Production** (`.github/workflows/deploy.yml`): on push to `master`, builds with `VITE_CLIENT_ID=public-web-app` (written to `.env.production.local`) and rsyncs `./build/` to the host server over SSH.
- **PR previews**: `preview-build.yml` rewrites the `homepage` field in `package.json` to `https://valhalla-app-tests.gis-ops.com/<PR#>` before building; `preview-deploy.yml` consumes that artifact, generates an `.htaccess` for SPA rewrites, rsyncs to `<host>/<PR#>/`, posts a status check, and comments the URL. `preview-cleanup.yml` removes the directory when the PR closes.
- **Docker** (`Dockerfile` + `docker-compose.yml`): node:24-alpine builder → nginx:1.29-alpine serving `./build` on port 80. Build-args do not pass through to Vite, so `.env` values are baked at image build time.
- The `npm run deploy` script (`gh-pages`) is defined but **not** used by any workflow — production goes via rsync.

## Working with this team

- **Maintainability beats performance.** Don't micro-optimize at the cost of readable code; only reach for performance work when there's a (relevant) measurable problem.
- **Value code elegance.** Prefer clear, concise solutions over clever ones; small, well-named units over sprawling abstractions.
- **Variable names shouldn't be too generic.** Avoid `data`, `result`, `item`, `tmp` — pick names that say what the value actually is (`routeResponse`, `selectedWaypoint`, `decodedShape`).
- **Test new features the way a user would.** After adding or changing a feature, exercise the 90th-percentile happy path in the running app (dev server + browser) — not exhaustively, but enough to confirm the feature actually works end-to-end. Typecheck and unit tests prove the code compiles, not that the feature behaves. If you can't run it (no browser available, etc.), say so explicitly instead of claiming success.
- **Don't run the test suite unprompted.** Only run `vitest`, `playwright`, or `npm run check` when the user asks for it (or when it's the natural finish of a task that explicitly involves tests). After non-trivial changes, you're encouraged to _remind_ the user that tests are worth running — but leave the actual running to them. Typecheck (`tsc --noEmit`) is fine to run on your own as a sanity check.
- **Keep this file (and other docs) current.** After non-trivial changes — new architectural pieces, store/route restructures, build/deploy changes, env-var additions — update `CLAUDE.md` and any other affected docs as part of the same change.
- **Draft the commit message, but ask before committing.** Produce a descriptive but terse message yourself (concise over chatty, but the "why" should still be readable) — don't ask the user what to write. Do still ask before actually running `git commit`; as maintainers we prefer to approve the commit boundary ourselves. Commit messages are the one place we want AI-written prose in normal English; everything else AI writes (issue/PR bodies) goes in pirate english.
- **Issue and PR descriptions: write in pirate english.** When asked to draft an issue or PR description, do not ask for confirmation — output it directly in pirate english (see https://www.polytranslator.com/pirate-english/ for the target style). This applies only to issue/PR body text; commit messages and code stay in normal English.
