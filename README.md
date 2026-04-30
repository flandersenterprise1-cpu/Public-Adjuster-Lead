# Empire Damage Radar

California public-adjuster action platform. This branch (`claude/stage-0-parcel-data-exo4c`)
delivers **Sprint 1 + the Stage 0 parcel discovery layer** from the locked v5
spec.

> **Scope of this branch.** Event ingestion (NOAA + Cal Fire), Stage 0 parcel
> discovery (Regrid / county assessor / ATTOM, with PropertyRadar last-resort
> stub), geometry-confidence handling, integration audit log, and a basic
> event list + Mapbox map. Stage 1 (Data Axle), Stage 2 (PropertyRadar
> enrichment), scoring, campaigns, compliance gates, Apex Flow push, alerts,
> ROI dashboard, and the feedback loop are intentionally out of scope and
> live in follow-up branches.

## Stack

- Next.js 14 (App Router) on Vercel (TDFG team)
- Supabase Postgres + PostGIS + RLS (TDFG org, new project)
- Mapbox GL JS for the live map
- Vercel Cron for ingestion schedules
- TypeScript everywhere

## First-time setup

1. **Install deps**

   ```bash
   npm install
   ```

2. **Create Supabase project** inside the TDFG org. Copy the project URL and
   the service-role + anon keys into `.env.local`.

3. **Apply migrations** against that project:

   ```bash
   supabase db push
   ```

   The migrations live in `supabase/migrations/`:

   | File | Purpose |
   |---|---|
   | `0001_init_schema.sql` | Full schema from §6 of the spec (events, properties, leads, campaigns, suppressions, integration_logs, etc.). |
   | `0002_rls.sql` | Row-Level Security baseline. Service-role bypasses; admin + field_agent roles defined. |
   | `0003_insert_damage_event_rpc.sql` | RPC that converts GeoJSON to PostGIS geography on insert. Used by all ingestion adapters. |
   | `0004_events_geojson_view.sql` | View that exposes events with geometry as GeoJSON for client reads. |

4. **Configure env vars** — copy `.env.example` to `.env.local` and fill in:

   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `NEXT_PUBLIC_MAPBOX_TOKEN`
   - `REGRID_API_KEY` (Stage 0 primary; ATTOM key optional)
   - `CRON_SECRET` (Vercel sets this on the project; mirror in local env for `x-cron-key` testing)

5. **Run the dev server**

   ```bash
   npm run dev
   ```

## Cron schedules

Configured in `vercel.json`:

| Path | Schedule | Notes |
|---|---|---|
| `/api/cron/ingest-noaa` | `*/5 * * * *` | NWS active alerts for area=CA. Polygon → `exact`; SAME / county only → `zip_level` / `county_level`. |
| `/api/cron/ingest-calfire` | `*/5 * * * *` | Cal Fire incident JSON. Currently `radius_approx` based on acres burned. Sprint 5 upgrades active perimeters to `exact` via NIFC shapefiles. |

Both routes verify `Authorization: Bearer $CRON_SECRET` (Vercel Cron sets this
automatically). For local/manual triggers send `x-cron-key: $CRON_SECRET`.

## Stage 0 parcel discovery

`/lib/providers/parcelProvider.ts` is the router. It walks a fixed chain of
adapters, picking the first one whose `canServe(req)` returns true and falling
through on failure or zero-results.

| Order | Provider | When chosen |
|---|---|---|
| 1 | `countyAssessor` | All affected counties have a registered adapter. LA County is live; OC/SD/SB/Riverside/Ventura/SBA/Sacramento/Alameda are stubbed. |
| 2 | `regrid` | `REGRID_API_KEY` set. Primary for polygons + ZIP / county fallbacks. |
| 3 | `attom` | `ATTOM_API_KEY` set AND request has ZIP / county scope. |
| 4 | `propertyRadarParcel` | `PARCEL_PROVIDER_PR_LASTRESORT=enabled`. Stubbed pending cost-cap design. |

To add a new county assessor adapter: register a function in
`countyAdapters` inside `/lib/providers/countyAssessor.ts`. The router will
pick it up automatically.

### Geometry confidence

`/lib/geometry/confidence.ts` maps each confidence tier to a multiplier:

| Tier | Score | Examples |
|---|---|---|
| `exact` | 1.00 | NWS polygon, Cal Fire shapefile (Sprint 5) |
| `estimated` | 0.85 | NOAA storm with reported damage radius |
| `radius_approx` | 0.70 | Cal Fire incident lat/lng + acres-derived radius |
| `zip_level` | 0.55 | NWS alert with SAME-only scope |
| `county_level` | 0.40 | FEMA / Cal OES county-only declaration |

The score is stored on `damage_events.geometry_confidence_score` and lands on
each `leads.source_confidence_score`. Tier 1 lead scoring (next branch) will
use it as a multiplier so weak-boundary events naturally deprioritize.

## Audit trail

Every external provider call and inbound webhook writes a row to
`integration_logs` via `lib/integrationLog.ts`. The `withIntegrationLog`
helper wraps a provider fetch and records duration, status code, success, and
the request payload (auth headers redacted by the caller). Use it for every
new outbound call.

## Project layout

```
app/
  api/cron/ingest-noaa/route.ts       NWS active alerts
  api/cron/ingest-calfire/route.ts    Cal Fire incidents
  page.tsx                            Event list (home)
  map/page.tsx                        Mapbox map
components/
  EventsMap.tsx                       Mapbox client component
lib/
  cronAuth.ts                         Vercel Cron auth helper
  integrationLog.ts                   Audit-log helper + withIntegrationLog
  utils.ts                            cn(), normalizeAddress()
  data/events.ts                      Event read queries
  enrichment/discoverPropertiesForEvent.ts  Stage 0 orchestration
  geometry/confidence.ts              Confidence tier table
  ingest/upsertDamageEvent.ts         Idempotent insert via RPC
  providers/
    types.ts                          Shared parcel provider contract
    parcelProvider.ts                 Stage 0 router
    regrid.ts                         Stage 0 primary
    attom.ts                          Stage 0 fallback
    countyAssessor.ts                 Stage 0 free path (LA live)
    propertyRadarParcel.ts            Stage 0 last-resort (stub)
    dataaxle.ts                       Stage 1 (stub)
    propertyradar.ts                  Stage 2 (stub)
  supabase/server.ts                  Service-role client
supabase/migrations/                  SQL migrations (apply with supabase db push)
vercel.json                           Cron schedule
```

## Not included on this branch

Per the scoping decision, the following are deferred to follow-up branches:

- Stage 1 Data Axle enrichment (live API calls)
- Stage 2 PropertyRadar enrichment (live API calls)
- Tier 1 / Tier 2 scoring algorithm
- Campaign engine + script template system
- Compliance gates + DNC vendor + Top Dawg Blacklist
- Apex Flow push + outcome webhook
- First-mover alert system
- Composite priority sorting
- ROI dashboard + outcome-weighted feedback loop
- USGS / FEMA / Cal OES / PSPS ingestion
- Manual override controls (admin UI)
- CDI proclamation tracker + reopen campaigns

Each of those should land on its own branch named for its scope.

## Hand-off checklist

Before this branch is merged:

- [ ] Apply migrations to the new Supabase project (`supabase db push`)
- [ ] Verify the `damage_events_geojson` view returns rows for service-role reads
- [ ] Set `REGRID_API_KEY`, `NEXT_PUBLIC_MAPBOX_TOKEN`, `CRON_SECRET`,
      and Supabase keys on the Vercel project
- [ ] Trigger `/api/cron/ingest-noaa` manually and confirm rows land in
      `damage_events` with non-null `geometry_confidence`
- [ ] Confirm Stage 0 fires by checking `integration_logs` for `regrid` /
      `county_assessor` rows tied to the new event id
- [ ] Confirm `properties` and `leads` rows are upserted
- [ ] Open `/` and `/map` and confirm both render
