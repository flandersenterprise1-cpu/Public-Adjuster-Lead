/**
 * Stage 2 — PropertyRadar premium enrichment.
 *
 * STUBBED in this branch. Wiring lives in the Stage-2 follow-up branch.
 */
export interface PropertyRadarEnrichment {
  estimatedValue?: number;
  estimatedEquity?: number;
  mortgageBalance?: number;
  mortgageHolder?: string;
  lastSaleDate?: string;
  lastSalePrice?: number;
  taxDelinquent?: boolean;
  yearBuilt?: number;
  squareFeet?: number;
  propertyType?: string;
}

export async function enrichWithPropertyRadar(_apnOrAddress: {
  apn?: string;
  street?: string;
  city?: string;
  state?: string;
  zip?: string;
}): Promise<PropertyRadarEnrichment | null> {
  return null;
}
