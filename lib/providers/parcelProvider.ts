import { attomProvider } from "./attom";
import { countyAssessorProvider } from "./countyAssessor";
import { propertyRadarParcelProvider } from "./propertyRadarParcel";
import { regridProvider } from "./regrid";
import type { DiscoveredParcel, ParcelDiscoveryRequest, ParcelProvider } from "./types";

/**
 * Stage 0 router — picks the cheapest viable provider for the request, with
 * fallback to the next provider if discovery fails or returns zero parcels.
 *
 * Priority order (per §4 of the spec):
 *   1. County assessor (free) — when ALL affected counties are supported
 *   2. Regrid (cheap) — primary
 *   3. ATTOM (paid) — fallback
 *   4. PropertyRadar parcel-search (paid, also our Stage 2 vendor) — last resort
 */
export const parcelProviderChain: ParcelProvider[] = [
  countyAssessorProvider,
  regridProvider,
  attomProvider,
  propertyRadarParcelProvider,
];

export interface ParcelDiscoveryResult {
  providerUsed: ParcelProvider["name"];
  parcels: DiscoveredParcel[];
  attempts: Array<{ provider: ParcelProvider["name"]; ok: boolean; error?: string; count?: number }>;
}

export async function discoverParcels(
  req: ParcelDiscoveryRequest,
): Promise<ParcelDiscoveryResult> {
  const attempts: ParcelDiscoveryResult["attempts"] = [];

  for (const provider of parcelProviderChain) {
    const eligible = await provider.canServe(req);
    if (!eligible) continue;

    try {
      const parcels = await provider.discover(req);
      attempts.push({ provider: provider.name, ok: true, count: parcels.length });
      if (parcels.length > 0) {
        return { providerUsed: provider.name, parcels, attempts };
      }
      // Zero results -> try next provider rather than declaring success.
    } catch (err) {
      attempts.push({
        provider: provider.name,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { providerUsed: parcelProviderChain[0].name, parcels: [], attempts };
}
