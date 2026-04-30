"use client";

import { useEffect, useRef } from "react";
import mapboxgl from "mapbox-gl";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import type { EventListRow } from "@/lib/data/events";

const FILL_COLOR_BY_TYPE: Record<string, string> = {
  fire: "#ef4444",
  flood: "#3b82f6",
  hail: "#a855f7",
  wind: "#f59e0b",
  earthquake: "#fb923c",
  psps: "#9ca3af",
};

interface EventsMapProps {
  mapboxToken: string;
  events: EventListRow[];
}

export function EventsMap({ mapboxToken, events }: EventsMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    mapboxgl.accessToken = mapboxToken;
    const map = new mapboxgl.Map({
      container: containerRef.current,
      style: "mapbox://styles/mapbox/dark-v11",
      center: [-119.4179, 36.7783], // CA centroid
      zoom: 5.5,
    });
    mapRef.current = map;

    map.on("load", () => {
      const features: Feature<Geometry, Record<string, unknown>>[] = events.map((e) => ({
        type: "Feature",
        geometry: e.geometry,
        properties: {
          id: e.id,
          title: e.title ?? e.event_type,
          event_type: e.event_type,
          severity: e.severity ?? "",
          confidence: e.geometry_confidence,
          confidence_score: e.geometry_confidence_score,
          properties_matched: e.properties_matched ?? 0,
          color: FILL_COLOR_BY_TYPE[e.event_type] ?? "#D4AF37",
        },
      }));

      const collection: FeatureCollection = { type: "FeatureCollection", features };
      map.addSource("events", { type: "geojson", data: collection });

      map.addLayer({
        id: "events-fill",
        type: "fill",
        source: "events",
        filter: ["in", ["geometry-type"], ["literal", ["Polygon", "MultiPolygon"]]],
        paint: {
          "fill-color": ["get", "color"],
          "fill-opacity": ["*", 0.25, ["get", "confidence_score"]],
          "fill-outline-color": ["get", "color"],
        },
      });

      map.addLayer({
        id: "events-points",
        type: "circle",
        source: "events",
        filter: ["==", ["geometry-type"], "Point"],
        paint: {
          "circle-color": ["get", "color"],
          "circle-radius": 6,
          "circle-opacity": 0.8,
          "circle-stroke-color": "#fff",
          "circle-stroke-width": 1,
        },
      });

      const popup = new mapboxgl.Popup({ closeButton: true, maxWidth: "300px" });
      const onClick = (
        ev: mapboxgl.MapMouseEvent & { features?: mapboxgl.MapboxGeoJSONFeature[] },
      ) => {
        const f = ev.features?.[0];
        if (!f) return;
        const p = f.properties as Record<string, unknown>;
        popup
          .setLngLat(ev.lngLat)
          .setHTML(
            `<div style="color:#111;font-family:Inter,sans-serif">
              <div style="font-weight:600">${escapeHtml(String(p.title ?? "Event"))}</div>
              <div style="font-size:12px;margin-top:4px">${escapeHtml(String(p.event_type))} · ${escapeHtml(String(p.severity ?? "—"))}</div>
              <div style="font-size:12px;margin-top:4px">Confidence: ${escapeHtml(String(p.confidence))} (${Number(p.confidence_score).toFixed(2)})</div>
              <div style="font-size:12px;margin-top:4px">Properties matched: ${escapeHtml(String(p.properties_matched ?? 0))}</div>
            </div>`,
          )
          .addTo(map);
      };
      map.on("click", "events-fill", onClick);
      map.on("click", "events-points", onClick);
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapboxToken]);

  return (
    <div
      ref={containerRef}
      className="h-[70vh] w-full overflow-hidden rounded border border-empire-line"
    />
  );
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
}
