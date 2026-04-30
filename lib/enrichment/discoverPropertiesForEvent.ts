import type { Geometry } from "geojson";
import { confidenceScore, matchReasonFor } from "@/lib/geometry/confidence";
import { discoverParcels } from "@/lib/providers/parcelProvider";
import type { GeometryConfidence } from "@/lib/providers/types";
import { supabaseServiceClient } from "@/lib/supabase/server";
import { logIntegrationCall } from "@/lib/integrationLog";
import { normalizeAddress } from "@/lib/utils";

export interface DiscoveryOutcome {
  eventId: string;
  providerUsed: string;
  parcelsFound: number;
  propertiesUpserted: number;
  leadsCreated: number;
}

/**
 * Stage 0 orchestration. Loads the event, runs parcel discovery, upserts
 * properties, and creates `leads` rows joining the event to each property
 * with a source-confidence score derived from the event's geometry confidence.
 *
 * Stages 1 (Data Axle) and 2 (PropertyRadar) are intentionally NOT triggered
 * here — they live in follow-up branches.
 */
export async function discoverPropertiesForEvent(eventId: string): Promise<DiscoveryOutcome> {
  const sb = supabaseServiceClient();

  const { data: event, error } = await sb
    .from("damage_events")
    .select(
      "id, geometry, geometry_confidence, geometry_confidence_score, affected_zips, affected_counties, title, event_type",
    )
    .eq("id", eventId)
    .single();

  if (error || !event) {
    throw new Error(`damage_event ${eventId} not found: ${error?.message ?? "missing"}`);
  }

  const confidence = (event.geometry_confidence ?? "estimated") as GeometryConfidence;
  const confidenceScoreVal = event.geometry_confidence_score ?? confidenceScore(confidence);

  const geometry = event.geometry as unknown as Geometry;
  const result = await discoverParcels({
    eventId,
    geometry,
    affectedZips: event.affected_zips ?? undefined,
    affectedCounties: event.affected_counties ?? undefined,
    geometryConfidence: confidence,
  });

  let propertiesUpserted = 0;
  let leadsCreated = 0;
  const matchReason = matchReasonFor(confidence);

  for (const parcel of result.parcels) {
    if (!parcel.addressRaw || !parcel.zip) continue;

    const addrNorm = normalizeAddress({
      street: parcel.street ?? parcel.addressRaw,
      city: parcel.city,
      state: parcel.state ?? "CA",
      zip: parcel.zip,
    });

    const location =
      parcel.lat !== undefined && parcel.lng !== undefined
        ? `SRID=4326;POINT(${parcel.lng} ${parcel.lat})`
        : null;

    const { data: prop, error: propErr } = await sb
      .from("properties")
      .upsert(
        {
          address_normalized: addrNorm,
          address_raw: parcel.addressRaw,
          city: parcel.city ?? null,
          state: parcel.state ?? "CA",
          zip: parcel.zip ?? null,
          county: parcel.county ?? null,
          location,
          apn: parcel.apn ?? null,
        },
        { onConflict: "address_normalized" },
      )
      .select("id")
      .single();

    if (propErr || !prop) {
      await logIntegrationCall({
        direction: "provider_response",
        provider: "internal",
        success: false,
        errorMessage: `property upsert failed: ${propErr?.message}`,
        relatedType: "event",
        relatedId: eventId,
      });
      continue;
    }
    propertiesUpserted += 1;

    const { error: leadErr } = await sb.from("leads").upsert(
      {
        damage_event_id: eventId,
        property_id: prop.id,
        source_confidence_score: confidenceScoreVal,
        match_reason: matchReason,
        call_priority_reason: `${event.title ?? event.event_type}: ${matchReason} (geometry confidence ${confidenceScoreVal.toFixed(2)})`,
        status: "new",
      },
      { onConflict: "damage_event_id,property_id", ignoreDuplicates: true },
    );

    if (!leadErr) leadsCreated += 1;
  }

  await sb.from("event_attribution").upsert(
    {
      damage_event_id: eventId,
      properties_matched: propertiesUpserted,
      last_updated_at: new Date().toISOString(),
    },
    { onConflict: "damage_event_id" },
  );

  await logIntegrationCall({
    direction: "provider_response",
    provider: "internal",
    relatedType: "event",
    relatedId: eventId,
    success: true,
    payload: {
      providerUsed: result.providerUsed,
      attempts: result.attempts,
      parcelsFound: result.parcels.length,
      propertiesUpserted,
      leadsCreated,
    },
  });

  return {
    eventId,
    providerUsed: result.providerUsed,
    parcelsFound: result.parcels.length,
    propertiesUpserted,
    leadsCreated,
  };
}
