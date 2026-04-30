import { withIntegrationLog } from "@/lib/integrationLog";
import type { DiscoveredParcel, ParcelDiscoveryRequest, ParcelProvider } from "./types";

const ATTOM_BASE = "https://api.gateway.attomdata.com/propertyapi/v1.0.0";

/**
 * ATTOM Property API adapter — Stage 0 fallback.
 *
 * ATTOM does not natively accept arbitrary GeoJSON polygons; it supports
 * polygon WKT for /property/snapshot and bounding-box / zip-based lookups.
 * For Stage 0 we fall back to ZIP-driven discovery, which is the realistic
 * path when ATTOM is the provider in play.
 */
export const attomProvider: ParcelProvider = {
  name: "attom",

  canServe(req) {
    if (!process.env.ATTOM_API_KEY) return false;
    // ATTOM is only useful when we have ZIP / county scoping or a small
    // bounding box. Skip it for raw-polygon requests and let Regrid handle
    // those as primary.
    return Boolean(req.affectedZips?.length || req.affectedCounties?.length);
  },

  async discover(req): Promise<DiscoveredParcel[]> {
    const apiKey = process.env.ATTOM_API_KEY;
    if (!apiKey) throw new Error("ATTOM_API_KEY not configured");

    const all: DiscoveredParcel[] = [];
    for (const zip of req.affectedZips ?? []) {
      const endpoint = `${ATTOM_BASE}/property/address?postalcode=${encodeURIComponent(zip)}&pagesize=500`;
      const json = await withIntegrationLog<AttomResponse>(
        {
          direction: "provider_request",
          provider: "attom",
          endpoint,
          httpMethod: "GET",
          relatedType: "event",
          relatedId: req.eventId,
        },
        async () => {
          const res = await fetch(endpoint, {
            headers: { apikey: apiKey, Accept: "application/json" },
          });
          const data = (await res.json()) as AttomResponse;
          if (!res.ok) throw new Error(`ATTOM ${res.status}`);
          return { data, statusCode: res.status };
        },
      );
      for (const p of json.property ?? []) all.push(toDiscovered(p));
    }
    return all;
  },
};

interface AttomProperty {
  address?: { line1?: string; locality?: string; postal1?: string; countrySubd?: string };
  identifier?: { apn?: string };
  location?: { latitude?: string | number; longitude?: string | number };
  summary?: { proptype?: string };
}

interface AttomResponse {
  property?: AttomProperty[];
}

function toDiscovered(p: AttomProperty): DiscoveredParcel {
  return {
    addressRaw: [p.address?.line1, p.address?.locality, p.address?.countrySubd, p.address?.postal1]
      .filter(Boolean)
      .join(", "),
    street: p.address?.line1,
    city: p.address?.locality,
    state: p.address?.countrySubd ?? "CA",
    zip: p.address?.postal1,
    apn: p.identifier?.apn,
    lat: numOrUndef(p.location?.latitude),
    lng: numOrUndef(p.location?.longitude),
    propertyType: p.summary?.proptype,
    rawSource: p as unknown as Record<string, unknown>,
  };
}

function numOrUndef(v: unknown): number | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : undefined;
}
