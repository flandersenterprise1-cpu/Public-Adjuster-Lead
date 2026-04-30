import Link from "next/link";
import { listRecentEvents } from "@/lib/data/events";

export const dynamic = "force-dynamic";

const CONFIDENCE_BADGE: Record<string, string> = {
  exact: "bg-emerald-900 text-emerald-300",
  estimated: "bg-emerald-900/60 text-emerald-200",
  radius_approx: "bg-amber-900 text-amber-200",
  zip_level: "bg-orange-900 text-orange-200",
  county_level: "bg-red-900 text-red-200",
};

export default async function EventsPage() {
  let events: Awaited<ReturnType<typeof listRecentEvents>> = [];
  let error: string | null = null;
  try {
    events = await listRecentEvents(50);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="font-display text-3xl text-empire-gold">Damage Events</h1>
          <p className="text-sm text-neutral-400">
            Sprint 1 + Stage 0 view. NOAA + Cal Fire ingestion, parcel discovery via Regrid / county
            assessor / ATTOM.
          </p>
        </div>
        <Link
          href="/map"
          className="rounded border border-empire-gold px-4 py-2 text-sm text-empire-gold hover:bg-empire-gold hover:text-black"
        >
          Open map →
        </Link>
      </div>

      {error ? (
        <div className="rounded border border-red-900 bg-red-950/40 p-4 text-sm text-red-300">
          Failed to load events: {error}. Verify Supabase env vars and migrations are applied.
        </div>
      ) : null}

      {events.length === 0 && !error ? (
        <div className="rounded border border-empire-line bg-empire-ink p-8 text-center text-neutral-400">
          No events ingested yet. Run the NOAA / Cal Fire crons or wait for the first scheduled run.
        </div>
      ) : null}

      <div className="overflow-hidden rounded border border-empire-line">
        <table className="w-full text-sm">
          <thead className="bg-empire-ink text-left text-xs uppercase tracking-wide text-neutral-400">
            <tr>
              <th className="px-4 py-3">Event</th>
              <th className="px-4 py-3">Source</th>
              <th className="px-4 py-3">Severity</th>
              <th className="px-4 py-3">Confidence</th>
              <th className="px-4 py-3">Counties</th>
              <th className="px-4 py-3">Properties</th>
              <th className="px-4 py-3">Started</th>
            </tr>
          </thead>
          <tbody>
            {events.map((e) => (
              <tr key={e.id} className="border-t border-empire-line hover:bg-empire-ink/50">
                <td className="px-4 py-3">
                  <div className="font-medium text-neutral-100">{e.title ?? e.event_type}</div>
                  <div className="text-xs text-neutral-500">{e.event_type}</div>
                </td>
                <td className="px-4 py-3 uppercase text-neutral-400">{e.source}</td>
                <td className="px-4 py-3 text-neutral-300">{e.severity ?? "—"}</td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-block rounded px-2 py-1 text-xs ${CONFIDENCE_BADGE[e.geometry_confidence] ?? "bg-neutral-800 text-neutral-300"}`}
                  >
                    {e.geometry_confidence} ({e.geometry_confidence_score.toFixed(2)})
                  </span>
                </td>
                <td className="px-4 py-3 text-neutral-300">
                  {e.affected_counties?.slice(0, 2).join(", ") ?? "—"}
                </td>
                <td className="px-4 py-3 text-neutral-300">{e.properties_matched ?? 0}</td>
                <td className="px-4 py-3 text-neutral-400">
                  {new Date(e.started_at).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
