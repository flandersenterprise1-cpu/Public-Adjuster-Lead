import type { GeometryConfidence } from "@/lib/providers/types";

export const GEOMETRY_CONFIDENCE_SCORES: Record<GeometryConfidence, number> = {
  exact: 1.0,
  estimated: 0.85,
  radius_approx: 0.7,
  zip_level: 0.55,
  county_level: 0.4,
};

export function confidenceScore(c: GeometryConfidence): number {
  return GEOMETRY_CONFIDENCE_SCORES[c];
}

export function matchReasonFor(c: GeometryConfidence): string {
  switch (c) {
    case "exact":
      return "inside_exact_polygon";
    case "estimated":
      return "inside_estimated_area";
    case "radius_approx":
      return "radius_match";
    case "zip_level":
      return "same_zip_as_event";
    case "county_level":
      return "same_county_as_event";
  }
}
