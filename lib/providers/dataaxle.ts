/**
 * Stage 1 — Data Axle Consumer API enrichment.
 *
 * STUBBED in this branch. Wiring lives in the Stage-1 follow-up branch.
 * The orchestrator references `enrichWithDataAxle` so the contract is fixed
 * here.
 */
export interface DataAxleEnrichment {
  ownerName?: string;
  ownerPhone?: string;
  ownerPhoneAlt?: string;
  ownerEmail?: string;
  ownerOccupied?: boolean;
  estimatedValueRange?: string;
  estimatedValueMidpoint?: number;
  lengthOfResidenceYears?: number;
  estimatedIncomeRange?: string;
  ageRange?: string;
}

export async function enrichWithDataAxle(_address: {
  street?: string;
  city?: string;
  state?: string;
  zip?: string;
}): Promise<DataAxleEnrichment | null> {
  // Implement in Stage-1 branch.
  return null;
}
