import type { Feature, Geometry } from "geojson";

export interface DiscoveredParcel {
  addressRaw: string;
  street?: string;
  city?: string;
  state?: string;
  zip?: string;
  county?: string;
  apn?: string;
  lat?: number;
  lng?: number;
  propertyType?: string;
  rawSource: Record<string, unknown>;
}

export interface ParcelDiscoveryRequest {
  eventId: string;
  geometry: Geometry; // GeoJSON Geometry (Polygon / MultiPolygon / Point + radius separately)
  affectedZips?: string[];
  affectedCounties?: string[];
  geometryConfidence: GeometryConfidence;
}

export type GeometryConfidence =
  | "exact"
  | "estimated"
  | "radius_approx"
  | "zip_level"
  | "county_level";

export interface ParcelProvider {
  name:
    | "regrid"
    | "attom"
    | "county_assessor"
    | "property_radar";
  /**
   * Returns true if this provider can serve the given request.
   * Used by the router to pick the cheapest viable provider.
   */
  canServe(req: ParcelDiscoveryRequest): boolean | Promise<boolean>;
  discover(req: ParcelDiscoveryRequest): Promise<DiscoveredParcel[]>;
}

export type EventGeoFeature = Feature<Geometry, Record<string, unknown>>;
