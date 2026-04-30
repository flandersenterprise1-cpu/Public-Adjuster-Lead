import { supabaseServiceClient } from "@/lib/supabase/server";

export type IntegrationDirection =
  | "outbound_to_apex"
  | "inbound_from_apex"
  | "provider_request"
  | "provider_response"
  | "admin_action";

export type IntegrationProvider =
  | "regrid"
  | "attom"
  | "county_assessor"
  | "data_axle"
  | "property_radar"
  | "noaa"
  | "calfire"
  | "usgs"
  | "fema"
  | "caloes"
  | "pgepsps"
  | "twilio"
  | "resend"
  | "dnc_vendor"
  | "apex_flow"
  | "internal";

export interface LogIntegrationCallParams {
  direction: IntegrationDirection;
  provider: IntegrationProvider;
  endpoint?: string;
  httpMethod?: string;
  statusCode?: number;
  payload?: unknown;
  headers?: Record<string, string>;
  success: boolean;
  errorMessage?: string;
  durationMs?: number;
  relatedType?: "campaign" | "lead" | "event" | "property";
  relatedId?: string;
}

export async function logIntegrationCall(params: LogIntegrationCallParams): Promise<void> {
  try {
    const sb = supabaseServiceClient();
    await sb.from("integration_logs").insert({
      direction: params.direction,
      provider: params.provider,
      related_id: params.relatedId ?? null,
      related_type: params.relatedType ?? null,
      endpoint: params.endpoint ?? null,
      http_method: params.httpMethod ?? null,
      status_code: params.statusCode ?? null,
      payload: params.payload ?? null,
      headers: params.headers ?? null,
      success: params.success,
      error_message: params.errorMessage ?? null,
      duration_ms: params.durationMs ?? null,
    });
  } catch (err) {
    // Logging must never break the main flow.
    console.error("[integration_logs] insert failed", err);
  }
}

export async function withIntegrationLog<T>(
  meta: Omit<LogIntegrationCallParams, "success" | "durationMs" | "statusCode" | "errorMessage">,
  fn: () => Promise<{ data: T; statusCode?: number }>,
): Promise<T> {
  const startedAt = Date.now();
  try {
    const { data, statusCode } = await fn();
    await logIntegrationCall({
      ...meta,
      success: true,
      statusCode,
      durationMs: Date.now() - startedAt,
    });
    return data;
  } catch (err) {
    await logIntegrationCall({
      ...meta,
      success: false,
      errorMessage: err instanceof Error ? err.message : String(err),
      durationMs: Date.now() - startedAt,
    });
    throw err;
  }
}
