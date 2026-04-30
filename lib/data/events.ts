import type { Geometry } from "geojson";
import { supabaseServiceClient } from "@/lib/supabase/server";

export interface EventListRow {
  id: string;
  source: string;
  event_type: string;
  severity: string | null;
  title: string | null;
  geometry_confidence: string;
  geometry_confidence_score: number;
  affected_counties: string[] | null;
  started_at: string;
  geometry: Geometry;
  properties_matched?: number;
}

export async function listRecentEvents(limit = 100): Promise<EventListRow[]> {
  const sb = supabaseServiceClient();
  const { data, error } = await sb
    .from("damage_events_geojson")
    .select(
      "id, source, event_type, severity, title, geometry_confidence, geometry_confidence_score, affected_counties, started_at, geometry_geojson",
    )
    .order("started_at", { ascending: false })
    .limit(limit);

  if (error) throw new Error(`listRecentEvents: ${error.message}`);

  const rows = data ?? [];
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const { data: attribution } = await sb
    .from("event_attribution")
    .select("damage_event_id, properties_matched")
    .in("damage_event_id", ids);

  const propsByEvent = new Map<string, number>();
  for (const a of attribution ?? []) {
    propsByEvent.set(a.damage_event_id, a.properties_matched ?? 0);
  }

  return rows.map((r) => ({
    id: r.id,
    source: r.source,
    event_type: r.event_type,
    severity: r.severity,
    title: r.title,
    geometry_confidence: r.geometry_confidence,
    geometry_confidence_score: Number(r.geometry_confidence_score ?? 0),
    affected_counties: r.affected_counties,
    started_at: r.started_at,
    geometry: r.geometry_geojson as Geometry,
    properties_matched: propsByEvent.get(r.id) ?? 0,
  }));
}
