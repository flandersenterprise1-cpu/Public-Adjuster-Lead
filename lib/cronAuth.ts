import { NextRequest, NextResponse } from "next/server";

/**
 * Vercel Cron sends `Authorization: Bearer <CRON_SECRET>` automatically when
 * the env var is set on the project. We also allow an `x-cron-key` header for
 * local testing.
 */
export function verifyCronRequest(req: NextRequest): NextResponse | null {
  const expected = process.env.CRON_SECRET;
  if (!expected) {
    if (process.env.NODE_ENV === "production") {
      return NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 500 });
    }
    return null;
  }
  const auth = req.headers.get("authorization");
  const xKey = req.headers.get("x-cron-key");
  if (auth === `Bearer ${expected}` || xKey === expected) return null;
  return NextResponse.json({ error: "unauthorized" }, { status: 401 });
}
