import { NextRequest, NextResponse } from "next/server";
import { verifyCronRequest } from "@/lib/cronAuth";
import { discoverPropertiesForEvent } from "@/lib/enrichment/discoverPropertiesForEvent";
import { withIntegrationLog } from "@/lib/integrationLog";
import { upsertDamageEvent } from "@/lib/ingest/upsertDamageEvent";
import type { GeometryConfidence } from "@/lib/providers/types";
import type { Feature, Geometry } from "geojson";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * NOAA NWS Active Alerts — California only.
 * Docs: https://www.weather.gov/documentation/services-web-api
 */
export async function GET(req: NextRequest) {
  const blocked = verifyCronRequest(req);
  if (blocked) return blocked;

  const endpoint = "https://api.weather.gov/alerts/active?area=CA";
  const userAgent =
    process.env.NOAA_API_USER_AGENT ?? "EmpireDamageRadar/1.0 (admin@empiredamageradar.com)";

  const features = await withIntegrationLog<NwsAlert[]>(
    {
      direction: "provider_request",
      provider: "noaa",
      endpoint,
      httpMethod: "GET",
    },
    async () => {
      const res = await fetch(endpoint, {
        headers: { "User-Agent": userAgent, Accept: "application/geo+json" },
      });
      const data = (await res.json()) as { features?: NwsAlert[] };
      if (!res.ok) throw new Error(`NOAA ${res.status}`);
      return { data: data.features ?? [], statusCode: res.status };
    },
  );

  const ingested: string[] = [];
  const skipped: string[] = [];

  for (const f of features) {
    const props = f.properties ?? {};
    const eventType = mapEventType(props.event);
    if (!eventType) {
      skipped.push(props.id ?? "unknown");
      continue;
    }

    const geometry: Geometry | null = f.geometry ?? null;
    let geometryConfidence: GeometryConfidence;
    let geometryMethod: string;
    let resolvedGeometry: Geometry;

    if (geometry && (geometry.type === "Polygon" || geometry.type === "MultiPolygon")) {
      resolvedGeometry = geometry;
      geometryConfidence = "exact";
      geometryMethod = "exact_polygon";
    } else {
      // No polygon -> ZIP-level confidence using affected zones, with a
      // best-effort centroid placeholder geometry.
      const ugc = (props.geocode?.UGC ?? []) as string[];
      const zips = (props.geocode?.SAME ?? []) as string[];
      if (ugc.length === 0 && zips.length === 0) {
        skipped.push(props.id ?? "no-geo");
        continue;
      }
      resolvedGeometry = {
        type: "Point",
        coordinates: [-119.4179, 36.7783], // CA centroid placeholder
      };
      geometryConfidence = zips.length > 0 ? "zip_level" : "county_level";
      geometryMethod = zips.length > 0 ? "zip_centroid" : "county_level";
    }

    const severity = mapSeverity(props.severity);

    const result = await upsertDamageEvent({
      source: "noaa",
      sourceEventId: props.id ?? `${props.sender}-${props.sent}`,
      eventType,
      severity,
      title: props.headline ?? props.event,
      description: props.description ?? undefined,
      geometry: resolvedGeometry,
      geometryConfidence,
      geometryMethod,
      affectedZips: extractZips(props.geocode?.SAME),
      affectedCounties: extractCounties(props.areaDesc),
      startedAt: new Date(props.onset ?? props.effective ?? props.sent ?? Date.now()),
      endedAt: props.ends ? new Date(props.ends) : undefined,
      rawPayload: f as unknown as object,
    });

    if (result.inserted) {
      ingested.push(result.eventId);
      // Fire-and-forget Stage 0 discovery. Don't block the cron on it.
      discoverPropertiesForEvent(result.eventId).catch((err) => {
        console.error("Stage 0 discovery failed", result.eventId, err);
      });
    }
  }

  return NextResponse.json({ ok: true, ingested: ingested.length, skipped: skipped.length });
}

interface NwsAlert extends Feature<Geometry | null> {
  properties: {
    id?: string;
    sender?: string;
    sent?: string;
    onset?: string;
    effective?: string;
    ends?: string;
    event?: string;
    severity?: string;
    headline?: string;
    description?: string;
    areaDesc?: string;
    geocode?: { UGC?: string[]; SAME?: string[] };
  };
}

function mapEventType(event?: string): "fire" | "flood" | "hail" | "wind" | null {
  if (!event) return null;
  const e = event.toLowerCase();
  if (e.includes("fire") || e.includes("red flag")) return "fire";
  if (e.includes("flood")) return "flood";
  if (e.includes("hail")) return "hail";
  if (e.includes("wind") || e.includes("tornado") || e.includes("storm")) return "wind";
  return null;
}

function mapSeverity(s?: string): "minor" | "moderate" | "severe" | "extreme" | undefined {
  if (!s) return undefined;
  const lower = s.toLowerCase();
  if (lower === "extreme") return "extreme";
  if (lower === "severe") return "severe";
  if (lower === "moderate") return "moderate";
  if (lower === "minor") return "minor";
  return undefined;
}

function extractZips(same?: string[]): string[] | undefined {
  if (!same?.length) return undefined;
  // SAME codes are county FIPS, not ZIPs; placeholder for downstream mapping.
  return undefined;
}

function extractCounties(areaDesc?: string): string[] | undefined {
  if (!areaDesc) return undefined;
  return areaDesc
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
}
