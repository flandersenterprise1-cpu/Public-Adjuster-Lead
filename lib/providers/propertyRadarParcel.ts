import type { ParcelProvider } from "./types";

/**
 * PropertyRadar parcel-search adapter — Stage 0 LAST RESORT.
 *
 * PropertyRadar is our paid Stage 2 enrichment provider. We only use it for
 * parcel discovery when every other Stage 0 provider has failed. Stubbed
 * intentionally — wiring it up requires deciding cost limits per discovery
 * call (PropertyRadar charges per record returned, not per query).
 */
export const propertyRadarParcelProvider: ParcelProvider = {
  name: "property_radar",
  canServe() {
    // Disabled by default. Set PARCEL_PROVIDER_PR_LASTRESORT=enabled to allow.
    return process.env.PARCEL_PROVIDER_PR_LASTRESORT === "enabled" && Boolean(process.env.PROPERTYRADAR_API_KEY);
  },
  async discover() {
    throw new Error(
      "PropertyRadar parcel-search is stubbed; enable PARCEL_PROVIDER_PR_LASTRESORT and implement before use.",
    );
  },
};
