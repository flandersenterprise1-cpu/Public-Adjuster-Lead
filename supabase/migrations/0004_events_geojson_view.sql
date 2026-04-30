-- View that exposes damage_events with geometry as GeoJSON for client reads.
-- The PostGIS geography column is opaque to PostgREST; ST_AsGeoJSON projects
-- it to a string we can JSON-decode in app code.

create or replace view damage_events_geojson as
select
  id,
  source,
  source_event_id,
  event_type,
  severity,
  title,
  description,
  st_asgeojson(geometry::geometry)::jsonb as geometry_geojson,
  geometry_confidence,
  geometry_method,
  geometry_confidence_score,
  affected_zips,
  affected_counties,
  started_at,
  ended_at,
  paused,
  marked_false_positive,
  created_at
from damage_events
where paused = false and marked_false_positive = false;

grant select on damage_events_geojson to authenticated, anon, service_role;
