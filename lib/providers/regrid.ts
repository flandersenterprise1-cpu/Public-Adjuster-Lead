import { withIntegrationLog } from "@/lib/integrationLog";
import type { DiscoveredParcel, ParcelDiscoveryRequest, ParcelProvider } from "./types";

const REGRID_BASE = "https://app.regrid.com/api/v2";

/**
 * Regrid Parcels API adapter — Stage 0 primary.
 * Docs: https://app.regrid.com/api/v2.html
 *
 * Strategy:
 *  - exact / estimated / radius_approx polygons -> POST /parcels with GeoJSON
 *  - zip_level -> GET /parcels?path=us/ca&zip=...
 *  - county_level -> GET /parcels?path=us/ca/{county}
 */
export const regridProvider: ParcelProvider = {
  name: "regrid",

  canServe(_req) {
    return Boolean(process.env.REGRID_API_KEY);
  },

  async discover(req: ParcelDiscoveryRequest): Promise<DiscoveredParcel[]> {
    const apiKey = process.env.REGRID_API_KEY;
    if (!apiKey) throw new Error("REGRID_API_KEY not configured");

    if (req.geometryConfidence === "zip_level" && req.affectedZips?.length) {
      return discoverByZips(apiKey, req);
    }
    if (req.geometryConfidence === "county_level" && req.affectedCounties?.length) {
      return discoverByCounties(apiKey, req);
    }
    return discoverByPolygon(apiKey, req);
  },
};

async function discoverByPolygon(
  apiKey: string,
  req: ParcelDiscoveryRequest,
): Promise<DiscoveredParcel[]> {
  const endpoint = `${REGRID_BASE}/parcels/query`;
  const body = { geojson: { type: "Feature", geometry: req.geometry, properties: {} }, limit: 5000 };

  const json = await withIntegrationLog<RegridResponse>(
    {
      direction: "provider_request",
      provider: "regrid",
      endpoint,
      httpMethod: "POST",
      payload: body,
      relatedType: "event",
      relatedId: req.eventId,
    },
    async () => {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as RegridResponse;
      if (!res.ok) {
        throw new Error(`Regrid ${res.status}: ${(data as { error?: string })?.error ?? res.statusText}`);
      }
      return { data, statusCode: res.status };
    },
  );

  return (json.parcels ?? []).map(parcelToDiscovered);
}

async function discoverByZips(
  apiKey: string,
  req: ParcelDiscoveryRequest,
): Promise<DiscoveredParcel[]> {
  const all: DiscoveredParcel[] = [];
  for (const zip of req.affectedZips ?? []) {
    const endpoint = `${REGRID_BASE}/parcels?path=us/ca&zip=${encodeURIComponent(zip)}&limit=5000`;
    const json = await withIntegrationLog<RegridResponse>(
      {
        direction: "provider_request",
        provider: "regrid",
        endpoint,
        httpMethod: "GET",
        relatedType: "event",
        relatedId: req.eventId,
      },
      async () => {
        const res = await fetch(endpoint, { headers: { Authorization: `Bearer ${apiKey}` } });
        const data = (await res.json()) as RegridResponse;
        if (!res.ok) throw new Error(`Regrid zip ${zip} ${res.status}`);
        return { data, statusCode: res.status };
      },
    );
    for (const p of json.parcels ?? []) all.push(parcelToDiscovered(p));
  }
  return all;
}

async function discoverByCounties(
  apiKey: string,
  req: ParcelDiscoveryRequest,
): Promise<DiscoveredParcel[]> {
  // County-level returns are gigantic; we cap at 5000 per county and apply the
  // confidence penalty downstream in scoring rather than fetching the full
  // assessor list. The lead score multiplier of 0.4 reflects the imprecision.
  const all: DiscoveredParcel[] = [];
  for (const county of req.affectedCounties ?? []) {
    const slug = county.toLowerCase().replace(/\s+county$/, "").replace(/\s+/g, "-");
    const endpoint = `${REGRID_BASE}/parcels?path=us/ca/${slug}&limit=5000`;
    const json = await withIntegrationLog<RegridResponse>(
      {
        direction: "provider_request",
        provider: "regrid",
        endpoint,
        httpMethod: "GET",
        relatedType: "event",
        relatedId: req.eventId,
      },
      async () => {
        const res = await fetch(endpoint, { headers: { Authorization: `Bearer ${apiKey}` } });
        const data = (await res.json()) as RegridResponse;
        if (!res.ok) throw new Error(`Regrid county ${county} ${res.status}`);
        return { data, statusCode: res.status };
      },
    );
    for (const p of json.parcels ?? []) all.push(parcelToDiscovered(p));
  }
  return all;
}

interface RegridParcelFields {
  address?: string;
  saddno?: string;
  saddstr?: string;
  scity?: string;
  county?: string;
  szip?: string;
  parcelnumb?: string;
  usedesc?: string;
  lat?: string | number;
  lon?: string | number;
}

interface RegridParcel {
  properties?: { fields?: RegridParcelFields };
  geometry?: { coordinates?: unknown };
}

interface RegridResponse {
  parcels?: RegridParcel[];
  error?: string;
}

function parcelToDiscovered(p: RegridParcel): DiscoveredParcel {
  const f = p.properties?.fields ?? {};
  const street = [f.saddno, f.saddstr].filter(Boolean).join(" ").trim() || undefined;
  return {
    addressRaw: f.address ?? [street, f.scity, "CA", f.szip].filter(Boolean).join(", "),
    street,
    city: f.scity ?? undefined,
    state: "CA",
    zip: f.szip ?? undefined,
    county: f.county ?? undefined,
    apn: f.parcelnumb ?? undefined,
    lat: numOrUndef(f.lat),
    lng: numOrUndef(f.lon),
    propertyType: f.usedesc ?? undefined,
    rawSource: p as unknown as Record<string, unknown>,
  };
}

function numOrUndef(v: unknown): number | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : undefined;
}
