import { withIntegrationLog } from "@/lib/integrationLog";
import type { DiscoveredParcel, ParcelDiscoveryRequest, ParcelProvider } from "./types";

/**
 * County assessor adapter — Stage 0 free path.
 *
 * Each supported county exposes its parcel data differently. We register a
 * lookup per county; the router picks this provider when ALL affected
 * counties are covered. Unsupported counties fall through to Regrid.
 *
 * Currently live: LA County (ArcGIS REST). Other counties listed in §5
 * (Orange, San Diego, San Bernardino, Riverside, Ventura, Santa Barbara,
 * Sacramento, Alameda) are stubbed for follow-up branches.
 */
export const countyAssessorProvider: ParcelProvider = {
  name: "county_assessor",

  async canServe(req) {
    const counties = req.affectedCounties ?? [];
    if (counties.length === 0) return false;
    return counties.every((c) => isSupportedCounty(c));
  },

  async discover(req) {
    const all: DiscoveredParcel[] = [];
    for (const county of req.affectedCounties ?? []) {
      const adapter = countyAdapters[normalizeCounty(county)];
      if (!adapter) continue;
      const parcels = await adapter(req);
      all.push(...parcels);
    }
    return all;
  },
};

type CountyAdapter = (req: ParcelDiscoveryRequest) => Promise<DiscoveredParcel[]>;

const countyAdapters: Record<string, CountyAdapter> = {
  "los angeles": discoverLACounty,
  // Stubs — wire up in follow-up branches.
  orange: async () => [],
  "san diego": async () => [],
  "san bernardino": async () => [],
  riverside: async () => [],
  ventura: async () => [],
  "santa barbara": async () => [],
  sacramento: async () => [],
  alameda: async () => [],
};

function isSupportedCounty(county: string): boolean {
  return countyAdapters[normalizeCounty(county)] !== undefined;
}

function normalizeCounty(c: string): string {
  return c.toLowerCase().replace(/\s+county$/, "").trim();
}

/**
 * LA County Assessor — ArcGIS REST endpoint.
 * https://assessor.lacounty.gov/data
 */
async function discoverLACounty(req: ParcelDiscoveryRequest): Promise<DiscoveredParcel[]> {
  const base =
    "https://public.gis.lacounty.gov/public/rest/services/LACounty_Cache/LACounty_Parcel/MapServer/0/query";

  // ArcGIS supports `geometry` parameter as JSON for spatial intersection.
  const geom =
    req.geometry.type === "Polygon" || req.geometry.type === "MultiPolygon"
      ? JSON.stringify({
          rings:
            req.geometry.type === "Polygon"
              ? req.geometry.coordinates
              : req.geometry.coordinates.flat(),
          spatialReference: { wkid: 4326 },
        })
      : null;

  const params = new URLSearchParams({
    where: "1=1",
    outFields: "AIN,SitusFullAddress,SitusCity,SitusZIP,UseCodeDescription",
    returnGeometry: "true",
    f: "json",
    resultRecordCount: "5000",
  });
  if (geom) {
    params.set("geometry", geom);
    params.set("geometryType", "esriGeometryPolygon");
    params.set("spatialRel", "esriSpatialRelIntersects");
    params.set("inSR", "4326");
    params.set("outSR", "4326");
  }
  const endpoint = `${base}?${params.toString()}`;

  const json = await withIntegrationLog<ArcgisResponse>(
    {
      direction: "provider_request",
      provider: "county_assessor",
      endpoint,
      httpMethod: "GET",
      relatedType: "event",
      relatedId: req.eventId,
    },
    async () => {
      const res = await fetch(endpoint);
      const data = (await res.json()) as ArcgisResponse;
      if (!res.ok) throw new Error(`LA County ${res.status}`);
      return { data, statusCode: res.status };
    },
  );

  return (json.features ?? []).map((f) => {
    const a = f.attributes ?? {};
    const [lng, lat] = centroid(f.geometry);
    return {
      addressRaw: a.SitusFullAddress ?? "",
      street: a.SitusFullAddress ?? undefined,
      city: a.SitusCity ?? undefined,
      state: "CA",
      zip: a.SitusZIP ? String(a.SitusZIP).slice(0, 5) : undefined,
      county: "Los Angeles",
      apn: a.AIN ? String(a.AIN) : undefined,
      lat,
      lng,
      propertyType: a.UseCodeDescription ?? undefined,
      rawSource: f as unknown as Record<string, unknown>,
    } satisfies DiscoveredParcel;
  });
}

interface ArcgisFeature {
  attributes?: {
    AIN?: string | number;
    SitusFullAddress?: string;
    SitusCity?: string;
    SitusZIP?: string | number;
    UseCodeDescription?: string;
  };
  geometry?: { rings?: number[][][] };
}

interface ArcgisResponse {
  features?: ArcgisFeature[];
}

function centroid(g?: { rings?: number[][][] }): [number | undefined, number | undefined] {
  const ring = g?.rings?.[0];
  if (!ring || ring.length === 0) return [undefined, undefined];
  let sx = 0;
  let sy = 0;
  for (const [x, y] of ring) {
    sx += x;
    sy += y;
  }
  return [sx / ring.length, sy / ring.length];
}
