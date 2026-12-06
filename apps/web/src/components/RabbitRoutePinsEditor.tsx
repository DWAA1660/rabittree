import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, MapPin, Pin, Plus, Trash2, Truck } from 'lucide-react';
import type { DeliveryRoute, RabbitRoutePin } from '@rabbittree/shared';
import { apiFetch } from '../lib/api';

interface ClientWaypoint {
  index: number;
  city: string;
  meetingSpot: string;
  eta: string;
  kind: 'origin' | 'stop' | 'destination';
}

function normalizeCityToken(raw: string): string {
  return raw.toLowerCase().split(',')[0].replace(/[^a-z0-9\s]/g, '').trim();
}

export function buildClientRouteWaypoints(route: DeliveryRoute): ClientWaypoint[] {
  const list: Array<Omit<ClientWaypoint, 'index'>> = [];
  const originCity = (route.origin || '').trim();
  const destCity = (route.destination || '').trim();
  const originToken = normalizeCityToken(originCity);
  const destToken = normalizeCityToken(destCity);

  if (originCity) {
    list.push({ city: originCity, meetingSpot: '', eta: '', kind: 'origin' });
  }

  for (let i = 0; i < (route.stops || []).length; i++) {
    const st = route.stops[i];
    const stCity = (st.city || '').trim();
    if (!stCity) continue;
    const stToken = normalizeCityToken(stCity);
    if (i === 0 && list.length === 1 && originToken && stToken === originToken) {
      list[0] = {
        ...list[0],
        meetingSpot: st.meetingSpot || list[0].meetingSpot,
        eta: st.eta || list[0].eta,
      };
      continue;
    }
    list.push({
      city: stCity,
      meetingSpot: st.meetingSpot || '',
      eta: st.eta || '',
      kind: 'stop',
    });
  }

  if (destCity) {
    const last = list[list.length - 1];
    if (last && destToken && normalizeCityToken(last.city) === destToken && list.length > 1) {
      list[list.length - 1] = { ...last, kind: 'destination' };
    } else if (!last || !destToken || normalizeCityToken(last.city) !== destToken) {
      list.push({ city: destCity, meetingSpot: '', eta: '', kind: 'destination' });
    }
  }

  return list.map((wp, index) => ({ ...wp, index }));
}

interface RabbitRoutePinsEditorProps {
  rabbitId: string;
  onChanged?: () => void;
}

export function RabbitRoutePinsEditor({ rabbitId, onChanged }: RabbitRoutePinsEditorProps) {
  const [pins, setPins] = useState<RabbitRoutePin[]>([]);
  const [routes, setRoutes] = useState<DeliveryRoute[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRouteId, setSelectedRouteId] = useState('');
  const [selectedStopIndex, setSelectedStopIndex] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!rabbitId) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    Promise.all([
      apiFetch<RabbitRoutePin[]>(`/rabbits/${rabbitId}/route-pins`).catch(() => []),
      apiFetch<DeliveryRoute[]>('/deliveries/routes?scope=community').catch(() => []),
    ])
      .then(([p, r]) => {
        if (cancelled) return;
        setPins(p);
        setRoutes(r.filter((rt) => rt.status === 'open' || rt.status === 'planned'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [rabbitId]);

  const selectedRoute = useMemo(
    () => routes.find((r) => r.id === selectedRouteId) || null,
    [routes, selectedRouteId]
  );

  const selectedWaypoints = useMemo(
    () => (selectedRoute ? buildClientRouteWaypoints(selectedRoute) : []),
    [selectedRoute]
  );

  const pinnedRouteIds = useMemo(() => new Set(pins.map((p) => p.routeId)), [pins]);
  const availableToPin = useMemo(
    () => routes.filter((r) => !pinnedRouteIds.has(r.id)),
    [routes, pinnedRouteIds]
  );

  async function handlePinRoute() {
    if (!selectedRoute || selectedStopIndex === '') return;
    const stopIdx = Number(selectedStopIndex);
    const wp = selectedWaypoints[stopIdx];
    if (!wp) return;

    setSaving(true);
    setError('');
    try {
      const created = await apiFetch<RabbitRoutePin>(`/rabbits/${rabbitId}/route-pins`, {
        method: 'POST',
        body: JSON.stringify({
          routeId: selectedRoute.id,
          boardingStopIndex: wp.index,
          boardingStopCity: wp.city,
          boardingStopSpot: wp.meetingSpot,
        }),
      });
      setPins((prev) => [...prev.filter((p) => p.routeId !== created.routeId), created]);
      setSelectedRouteId('');
      setSelectedStopIndex('');
      onChanged?.();
    } catch (e: any) {
      setError(e?.message || 'Could not pin delivery route');
    } finally {
      setSaving(false);
    }
  }

  async function handleUnpin(routeId: string) {
    setError('');
    try {
      await apiFetch(`/rabbits/${rabbitId}/route-pins/${routeId}`, { method: 'DELETE' });
      setPins((prev) => prev.filter((p) => p.routeId !== routeId));
      onChanged?.();
    } catch (e: any) {
      setError(e?.message || 'Could not remove pinned route');
    }
  }

  return (
    <div className="rounded-xl bg-blue-50/60 border border-blue-200 p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-bold text-blue-950 flex items-center gap-1.5">
          <Pin className="w-3.5 h-3.5 text-blue-700" />
          Pin Extra Delivery Routes (Optional)
        </div>
        {pins.length > 0 && (
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
            {pins.length} pinned
          </span>
        )}
      </div>
      <p className="text-[11px] text-stone-600">
        Attach specific open routes outside your auto-match radius and choose the exact stop where you&apos;ll drop this rabbit off.
      </p>

      {error && (
        <div className="text-[11px] font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
          {error}
        </div>
      )}

      {loading ? (
        <div className="text-[11px] text-stone-500">Loading open routes...</div>
      ) : (
        <>
          {pins.length > 0 && (
            <div className="space-y-1.5">
              {pins.map((pin) => (
                <div
                  key={pin.id}
                  className="bg-white rounded-xl border border-blue-200 px-2.5 py-2 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0 text-[11px] space-y-0.5">
                    <div className="font-bold text-[#1C241E] truncate flex items-center gap-1">
                      <Truck className="w-3 h-3 text-[#1B4332] shrink-0" />
                      {pin.routeTitle || 'Delivery Route'}
                    </div>
                    <div className="text-stone-600 truncate">
                      {pin.routeOrigin} → {pin.routeDestination}
                      {pin.routeDepartureDate ? (
                        <span className="inline-flex items-center gap-0.5 ml-1.5 text-stone-500">
                          <Calendar className="w-2.5 h-2.5" /> {pin.routeDepartureDate}
                        </span>
                      ) : null}
                    </div>
                    <div className="text-blue-800 font-semibold flex items-center gap-1">
                      <MapPin className="w-3 h-3 shrink-0" />
                      Drop-off stop: {pin.boardingStopCity}
                      {pin.boardingStopSpot ? ` (${pin.boardingStopSpot})` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleUnpin(pin.routeId)}
                    title="Remove pinned route"
                    className="p-1 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {availableToPin.length === 0 ? (
            <div className="text-[11px] text-stone-500 italic">
              {routes.length === 0
                ? 'No open public delivery routes are currently scheduled.'
                : 'All currently open public routes are already pinned to this rabbit.'}
            </div>
          ) : (
            <div className="space-y-2 pt-0.5">
              <div>
                <label className="block text-[10px] font-semibold text-stone-600 mb-1">
                  1. Choose an Open Public Route
                </label>
                <select
                  value={selectedRouteId}
                  onChange={(e) => {
                    setSelectedRouteId(e.target.value);
                    setSelectedStopIndex('');
                  }}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-stone-300 bg-white text-xs"
                >
                  <option value="">Select a delivery route...</option>
                  {availableToPin.map((rt) => (
                    <option key={rt.id} value={rt.id}>
                      {rt.title} ({rt.origin} → {rt.destination} • {rt.departureDate}
                      {rt.returnDate ? ' • Round-trip' : ''})
                    </option>
                  ))}
                </select>
              </div>

              {selectedRoute && (
                <div>
                  <label className="block text-[10px] font-semibold text-stone-600 mb-1">
                    2. Required: Select Your Drop-Off / Boarding Stop *
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={selectedStopIndex}
                      onChange={(e) => setSelectedStopIndex(e.target.value)}
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border border-stone-300 bg-white text-xs"
                    >
                      <option value="">Choose exact boarding stop...</option>
                      {selectedWaypoints.map((wp) => (
                        <option key={`${selectedRoute.id}-${wp.index}`} value={String(wp.index)}>
                          {wp.kind === 'origin'
                            ? `Origin: ${wp.city}`
                            : wp.kind === 'destination'
                              ? `Destination: ${wp.city}`
                              : `Stop #${wp.index}: ${wp.city}`}
                          {wp.meetingSpot ? ` — ${wp.meetingSpot}` : ''}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={selectedStopIndex === '' || saving}
                      onClick={handlePinRoute}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white text-xs font-bold cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" /> {saving ? 'Pinning...' : 'Pin'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
