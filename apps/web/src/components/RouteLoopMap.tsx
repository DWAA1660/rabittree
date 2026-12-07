import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ExternalLink } from 'lucide-react';
import { apiFetch } from '../lib/api';

export interface RouteMapStopInput {
  city: string;
  meetingSpot?: string;
  eta?: string;
  lat?: number | null;
  lon?: number | null;
}

export interface RouteLoopMapProps {
  title: string;
  origin: string;
  originLat?: number | null;
  originLon?: number | null;
  destination: string;
  destinationLat?: number | null;
  destinationLon?: number | null;
  stops: RouteMapStopInput[];
  heightClass?: string;
}

interface PinPoint {
  letter: string;
  city: string;
  meetingSpot?: string;
  eta?: string;
  lat: number;
  lon: number;
}

function createRedPinIcon(letter: string, cityLabel: string): L.DivIcon {
  const shortCity = escapeHtml(cityLabel.split(',')[0].trim());
  const html = `
    <div style="position:relative;display:flex;flex-direction:column;align-items:center;pointer-events:auto;">
      <div style="position:relative;width:30px;height:38px;display:flex;flex-direction:column;align-items:center;">
        <svg width="26" height="34" viewBox="0 0 26 34" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 2px 3px rgba(0,0,0,0.32));">
          <path d="M13 1C6.37 1 1 6.37 1 13C1 21.6 13 33 13 33C13 33 25 21.6 25 13C25 6.37 19.63 1 13 1Z" fill="#D93025" stroke="#8C1D18" stroke-width="1.5"/>
          <circle cx="13" cy="12.5" r="4.5" fill="#7F1D1D" fill-opacity="0.45"/>
        </svg>
        <div style="position:absolute;bottom:0;left:50%;transform:translateX(-50%);width:18px;height:18px;border-radius:9999px;background:#0B66FF;border:2px solid #FFFFFF;color:#FFFFFF;font-size:10px;font-weight:800;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 3px rgba(0,0,0,0.4);font-family:system-ui,sans-serif;">
          ${letter}
        </div>
      </div>
      <div style="margin-top:2px;padding:1px 6px;border-radius:6px;background:rgba(255,255,255,0.92);border:1px solid #D6D3C7;color:#1C241E;font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 1px 2px rgba(0,0,0,0.1);font-family:system-ui,sans-serif;">
        ${shortCity}
      </div>
    </div>
  `;
  return L.divIcon({
    html,
    className: '',
    iconSize: [90, 56],
    iconAnchor: [45, 36],
    popupAnchor: [0, -34],
  });
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function RouteLoopMap({
  title,
  origin,
  originLat,
  originLon,
  destination,
  destinationLat,
  destinationLon,
  stops,
  heightClass = 'h-60',
}: RouteLoopMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const [distanceMiles, setDistanceMiles] = useState<number | null>(null);

  // Build ordered routing coordinates (including closing loop back to destination if same as origin)
  const { routingCoords, uniquePins, googleMapsUrl } = useMemo(() => {
    const rawWaypoints: Array<{ city: string; meetingSpot?: string; eta?: string; lat: number; lon: number }> = [];

    if (originLat != null && originLon != null && Number.isFinite(Number(originLat)) && Number.isFinite(Number(originLon))) {
      rawWaypoints.push({ city: origin || 'Start', lat: Number(originLat), lon: Number(originLon) });
    }

    for (const st of stops || []) {
      if (st.lat != null && st.lon != null && Number.isFinite(Number(st.lat)) && Number.isFinite(Number(st.lon))) {
        const prev = rawWaypoints[rawWaypoints.length - 1];
        if (prev && Math.abs(prev.lat - Number(st.lat)) < 0.005 && Math.abs(prev.lon - Number(st.lon)) < 0.005) {
          if (!prev.meetingSpot && st.meetingSpot) prev.meetingSpot = st.meetingSpot;
          if (!prev.eta && st.eta) prev.eta = st.eta;
          continue;
        }
        rawWaypoints.push({
          city: st.city,
          meetingSpot: st.meetingSpot,
          eta: st.eta,
          lat: Number(st.lat),
          lon: Number(st.lon),
        });
      }
    }

    if (
      destinationLat != null &&
      destinationLon != null &&
      Number.isFinite(Number(destinationLat)) &&
      Number.isFinite(Number(destinationLon))
    ) {
      const dLat = Number(destinationLat);
      const dLon = Number(destinationLon);
      const last = rawWaypoints[rawWaypoints.length - 1];
      if (!last || Math.abs(last.lat - dLat) > 0.005 || Math.abs(last.lon - dLon) > 0.005) {
        rawWaypoints.push({ city: destination || 'Finish', lat: dLat, lon: dLon });
      }
    }

    // Deduplicate pins so a loop returning to Start doesn't stack two pins on top of A
    const pins: PinPoint[] = [];
    for (const wp of rawWaypoints) {
      const alreadyPinned = pins.some(
        (p) => Math.abs(p.lat - wp.lat) < 0.01 && Math.abs(p.lon - wp.lon) < 0.01
      );
      if (!alreadyPinned) {
        pins.push({
          letter: String.fromCharCode(65 + (pins.length % 26)),
          ...wp,
        });
      }
    }

    const gUrl =
      rawWaypoints.length >= 2
        ? `https://www.google.com/maps/dir/${rawWaypoints.map((w) => `${w.lat},${w.lon}`).join('/')}`
        : '';

    return {
      routingCoords: rawWaypoints.map((w) => [w.lon, w.lat] as [number, number]),
      uniquePins: pins,
      googleMapsUrl: gUrl,
    };
  }, [origin, originLat, originLon, destination, destinationLat, destinationLon, stops]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || uniquePins.length < 1) return;

    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const map = L.map(el, {
      zoomControl: true,
      scrollWheelZoom: false,
      attributionControl: false,
    });
    mapRef.current = map;

    const layerGroup = L.featureGroup().addTo(map);

    // Draw pin markers with clean city name badges
    for (const pin of uniquePins) {
      const popupHtml = `
        <div style="font-family:system-ui,sans-serif;font-size:12px;line-height:1.35;">
          <div style="font-weight:700;color:#1C241E;">Stop ${pin.letter}: ${escapeHtml(pin.city)}</div>
          ${pin.meetingSpot ? `<div style="color:#57534E;margin-top:2px;">${escapeHtml(pin.meetingSpot)}</div>` : ''}
        </div>
      `;
      L.marker([pin.lat, pin.lon], { icon: createRedPinIcon(pin.letter, pin.city) })
        .bindPopup(popupHtml)
        .addTo(layerGroup);
    }

    // Initial fallback line so the map renders instantaneously while OSRM road geometry loads
    const fallbackLatLngs: Array<[number, number]> = routingCoords.map(([lon, lat]) => [lat, lon]);
    let casingLine: L.Polyline | null = null;
    let routeLine: L.Polyline | null = null;

    if (fallbackLatLngs.length >= 2) {
      casingLine = L.polyline(fallbackLatLngs, {
        color: '#0842A0',
        weight: 7,
        opacity: 0.45,
        lineJoin: 'round',
        lineCap: 'round',
      }).addTo(layerGroup);

      routeLine = L.polyline(fallbackLatLngs, {
        color: '#0B66FF',
        weight: 5,
        opacity: 0.96,
        lineJoin: 'round',
        lineCap: 'round',
      }).addTo(layerGroup);
    }

    if (uniquePins.length === 1) {
      map.setView([uniquePins[0].lat, uniquePins[0].lon], 10);
    } else {
      map.fitBounds(layerGroup.getBounds(), { padding: [34, 34] });
    }

    // Fetch real highway road geometry from our cached OSRM backend endpoint
    let cancelled = false;
    if (routingCoords.length >= 2) {
      const pointsParam = routingCoords.map(([lon, lat]) => `${lon.toFixed(5)},${lat.toFixed(5)}`).join(';');
      apiFetch<{ coordinates: Array<[number, number]>; distanceMiles: number | null }>(
        `/public/route-geometry?points=${encodeURIComponent(pointsParam)}`
      )
        .then((res) => {
          if (cancelled || !mapRef.current) return;
          if (Array.isArray(res.coordinates) && res.coordinates.length >= 2) {
            casingLine?.setLatLngs(res.coordinates);
            routeLine?.setLatLngs(res.coordinates);
            map.fitBounds(layerGroup.getBounds(), { padding: [30, 30] });
          }
          if (res.distanceMiles) setDistanceMiles(res.distanceMiles);
        })
        .catch(() => {
          // Fallback line already drawn
        });
    }

    return () => {
      cancelled = true;
      map.remove();
      mapRef.current = null;
    };
  }, [routingCoords, uniquePins]);

  if (uniquePins.length < 2) return null;

  return (
    <div className={`relative w-full ${heightClass} bg-[#F5F4EC] overflow-hidden`}>
      {/* Subtle Bunny Line-Art Watermark on Plain Background */}
      <svg
        viewBox="0 0 200 160"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="pointer-events-none select-none absolute inset-0 m-auto w-44 h-36 opacity-[0.14] text-[#1B4332]"
        aria-hidden="true"
      >
        {/* Soft bunny silhouette line drawing */}
        <path
          d="M116 42 C110 18 122 10 130 22 C136 32 132 48 126 56 M132 44 C138 20 152 16 154 30 C156 42 146 54 138 60"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <path
          d="M52 118 C40 116 36 102 44 96 C50 92 56 96 58 100 C62 76 84 62 110 64 C122 65 130 60 138 62 C152 65 162 76 160 88 C158 98 148 104 138 106 L142 122 C143 127 139 130 132 130 L64 130 C54 130 50 124 52 118 Z"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="144" cy="79" r="3" fill="currentColor" />
        <path d="M158 88 Q154 92 150 90" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      </svg>

      <div
        ref={containerRef}
        className="w-full h-full z-10 [&.leaflet-container]:!bg-transparent"
        aria-label={`${title} driving route map`}
      />

      {distanceMiles && (
        <div className="absolute bottom-2 left-2 z-[400] px-2.5 py-1 rounded-lg bg-white/95 border border-stone-300 shadow-xs text-[11px] font-bold text-[#1C241E] pointer-events-none">
          ~{distanceMiles.toLocaleString()} mi route
        </div>
      )}

      {googleMapsUrl && (
        <a
          href={googleMapsUrl}
          target="_blank"
          rel="noreferrer"
          className="absolute top-2 right-2 z-[400] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/95 hover:bg-white border border-stone-300 shadow-xs text-[11px] font-bold text-[#0B66FF]"
        >
          Google Maps <ExternalLink className="w-3 h-3" />
        </a>
      )}
    </div>
  );
}
