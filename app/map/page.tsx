import { listRecentEvents } from "@/lib/data/events";
import { EventsMap } from "@/components/EventsMap";

export const dynamic = "force-dynamic";

export default async function MapPage() {
  const events = await listRecentEvents(200).catch(() => []);
  const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-3xl text-empire-gold">Live Map</h1>
        <p className="text-sm text-neutral-400">
          Active damage events with geometry confidence. Click a polygon for details.
        </p>
      </div>

      {!mapboxToken ? (
        <div className="rounded border border-amber-900 bg-amber-950/40 p-4 text-sm text-amber-200">
          Set <code>NEXT_PUBLIC_MAPBOX_TOKEN</code> to enable the map.
        </div>
      ) : (
        <EventsMap mapboxToken={mapboxToken} events={events} />
      )}
    </div>
  );
}
