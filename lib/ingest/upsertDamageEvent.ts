import type { Geometry } from "geojson";
import { confidenceScore } from "@/lib/geometry/confidence";
import type { GeometryConfidence } from "@/lib/providers/types";
import { supabaseServiceClient } from "@/lib/supabase/server";

export interface IngestDamageEventInput {
  source: "noaa" | "calfire" | "usgs" | "fema" | "caloes" | "pgepsps";
  sourceEventId: string;
  eventType: "fire" | "flood" | "hail" | "wind" | "earthquake" | "psps";
  severity?: "minor" | "moderate" | "severe" | "extreme";
  title?: string;
  description?: string;
  geometry: Geometry;
  geometryConfidence: GeometryConfidence;
  geometryMethod?: string;
  affectedZips?: string[];
  affectedCounties?: string[];
  startedAt: Date;
  endedAt?: Date;
  rawPayload: unknown;
}

export interface IngestResult {
  eventId: string;
  inserted: boolean;
}

/**
 * Idempotent insert keyed on (source, source_event_id). Returns whether the
 * event is new so callers can decide whether to trigger Stage 0 discovery.
 */
export async function upsertDamageEvent(input: IngestDamageEventInput): Promise<IngestResult> {
  const sb = supabaseServiceClient();

  const { data: existing } = await sb
    .from("damage_events")
    .select("id")
    .eq("source", input.source)
    .eq("source_event_id", input.sourceEventId)
    .maybeSingle();

  if (existing) {
    return { eventId: existing.id, inserted: false };
  }

  const score = confidenceScore(input.geometryConfidence);

  // Cast geometry to Postgres geography via ST_GeomFromGeoJSON. Supabase JS
  // doesn't expose raw SQL on insert, so we use a Postgres RPC pattern: we
  // store the GeoJSON in a JSON column placeholder and rely on a server-side
  // trigger... not available here. Easiest path is the `rpc` function below
  // which we register in the migration. We'll add it as a small migration.
  const { data, error } = await sb.rpc("insert_damage_event", {
    p_source: input.source,
    p_source_event_id: input.sourceEventId,
    p_event_type: input.eventType,
    p_severity: input.severity ?? null,
    p_title: input.title ?? null,
    p_description: input.description ?? null,
    p_geometry: input.geometry,
    p_geometry_confidence: input.geometryConfidence,
    p_geometry_method: input.geometryMethod ?? null,
    p_geometry_confidence_score: score,
    p_affected_zips: input.affectedZips ?? null,
    p_affected_counties: input.affectedCounties ?? null,
    p_started_at: input.startedAt.toISOString(),
    p_ended_at: input.endedAt?.toISOString() ?? null,
    p_raw_payload: input.rawPayload as object,
  });

  if (error || !data) {
    throw new Error(`damage_event insert failed: ${error?.message ?? "no id returned"}`);
  }

  return { eventId: data as string, inserted: true };
}
