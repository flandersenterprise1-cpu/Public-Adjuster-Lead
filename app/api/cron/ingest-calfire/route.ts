import { NextRequest, NextResponse } from "next/server";
import { verifyCronRequest } from "@/lib/cronAuth";
import { discoverPropertiesForEvent } from "@/lib/enrichment/discoverPropertiesForEvent";
import { withIntegrationLog } from "@/lib/integrationLog";
import { upsertDamageEvent } from "@/lib/ingest/upsertDamageEvent";
import type { GeometryConfidence } from "@/lib/providers/types";
import type { Geometry } from "geojson";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Cal Fire active incidents feed.
 * Public JSON endpoint: https://incidents.fire.ca.gov/umbraco/Api/IncidentApi/GetIncidents
 *
 * Cal Fire publishes perimeter shapefiles separately (NIFC / CALFIRE_FRAP).
 * For Sprint 1 we ingest the incident metadata + lat/lng with `radius_approx`
 * confidence; in Sprint 5 we'll wire up the perimeter feed and upgrade
 * matching incidents to `exact`.
 */
export async function GET(req: NextRequest) {
  const blocked = verifyCronRequest(req);
  if (blocked) return blocked;

  const endpoint = "https://incidents.fire.ca.gov/umbraco/Api/IncidentApi/GetIncidents";

  const incidents = await withIntegrationLog<CalFireIncident[]>(
    {
      direction: "provider_request",
      provider: "calfire",
      endpoint,
      httpMethod: "GET",
    },
    async () => {
      const res = await fetch(endpoint, { headers: { Accept: "application/json" } });
      const data = (await res.json()) as CalFireIncident[];
      if (!res.ok) throw new Error(`Cal Fire ${res.status}`);
      return { data, statusCode: res.status };
    },
  );

  const active = incidents.filter((i) => i.IsActive && i.Latitude && i.Longitude);

  let ingested = 0;
  for (const inc of active) {
    const radiusMiles = estimateRadiusMiles(inc.AcresBurned);
    const polygon = circleToPolygon(inc.Longitude, inc.Latitude, radiusMiles);

    const geometry: Geometry = polygon;
    const geometryConfidence: GeometryConfidence = "radius_approx";
    const severity = severityFromAcres(inc.AcresBurned);

    const result = await upsertDamageEvent({
      source: "calfire",
      sourceEventId: inc.UniqueId ?? inc.Name ?? `${inc.Latitude},${inc.Longitude}`,
      eventType: "fire",
      severity,
      title: inc.Name ?? "Cal Fire Incident",
      description: inc.Location,
      geometry,
      geometryConfidence,
      geometryMethod: "radius_approximation",
      affectedCounties: inc.County ? [inc.County] : undefined,
      startedAt: new Date(inc.Started ?? inc.StartedDateOnly ?? Date.now()),
      endedAt: inc.IsActive ? undefined : inc.Updated ? new Date(inc.Updated) : undefined,
      rawPayload: inc as unknown as object,
    });

    if (result.inserted) {
      ingested += 1;
      discoverPropertiesForEvent(result.eventId).catch((err) => {
        console.error("Stage 0 discovery failed", result.eventId, err);
      });
    }
  }

  return NextResponse.json({ ok: true, ingested, total: active.length });
}

interface CalFireIncident {
  UniqueId?: string;
  Name?: string;
  Location?: string;
  County?: string;
  Latitude: number;
  Longitude: number;
  AcresBurned?: number;
  IsActive?: boolean;
  Started?: string;
  StartedDateOnly?: string;
  Updated?: string;
}

function severityFromAcres(acres?: number): "minor" | "moderate" | "severe" | "extreme" {
  if (!acres) return "moderate";
  if (acres >= 10000) return "extreme";
  if (acres >= 1000) return "severe";
  if (acres >= 100) return "moderate";
  return "minor";
}

function estimateRadiusMiles(acres?: number): number {
  // Square root of (acres / pi) gives radius in chains; normalise to miles.
  // Floor at 1 mile to keep small fires geocoded.
  if (!acres || acres < 10) return 1;
  const sqMiles = acres / 640;
  const radius = Math.sqrt(sqMiles / Math.PI);
  return Math.max(1, Math.min(radius, 25));
}

function circleToPolygon(lng: number, lat: number, radiusMiles: number): Geometry {
  const earthRadiusMiles = 3958.8;
  const steps = 32;
  const ring: number[][] = [];
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * 2 * Math.PI;
    const dx = (radiusMiles * Math.cos(theta)) / (earthRadiusMiles * Math.cos((lat * Math.PI) / 180));
    const dy = (radiusMiles * Math.sin(theta)) / earthRadiusMiles;
    ring.push([lng + (dx * 180) / Math.PI, lat + (dy * 180) / Math.PI]);
  }
  return { type: "Polygon", coordinates: [ring] };
}
