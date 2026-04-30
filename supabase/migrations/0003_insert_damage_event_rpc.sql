-- RPC that accepts GeoJSON geometry and persists it as PostGIS geography.
-- Used by ingestion adapters because supabase-js cannot pass raw SQL on insert.

create or replace function insert_damage_event(
  p_source text,
  p_source_event_id text,
  p_event_type text,
  p_severity text,
  p_title text,
  p_description text,
  p_geometry jsonb,
  p_geometry_confidence text,
  p_geometry_method text,
  p_geometry_confidence_score numeric,
  p_affected_zips text[],
  p_affected_counties text[],
  p_started_at timestamptz,
  p_ended_at timestamptz,
  p_raw_payload jsonb
) returns uuid
language plpgsql
security definer
as $$
declare
  v_id uuid;
begin
  insert into damage_events (
    source, source_event_id, event_type, severity, title, description,
    geometry, geometry_confidence, geometry_method, geometry_confidence_score,
    affected_zips, affected_counties, started_at, ended_at, raw_payload
  ) values (
    p_source, p_source_event_id, p_event_type, p_severity, p_title, p_description,
    st_geogfromgeojson(p_geometry::text),
    p_geometry_confidence, p_geometry_method, p_geometry_confidence_score,
    p_affected_zips, p_affected_counties, p_started_at, p_ended_at, p_raw_payload
  )
  on conflict (source, source_event_id) do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from damage_events
      where source = p_source and source_event_id = p_source_event_id;
  end if;

  return v_id;
end;
$$;
