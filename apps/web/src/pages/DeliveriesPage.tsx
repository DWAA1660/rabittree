import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  CheckCircle2,
  Clock,
  DollarSign,
  MapPin,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  Printer,
  Search,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  formatCurrency,
  type Contact,
  type DeliveryRoute,
  type PickupHandoff,
  type PickupType,
  type Rabbit,
  type RouteStop,
} from '@rabbittree/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';

const PICKUP_TYPE_META: Record<PickupType, { label: string; color: string }> = {
  barn_pickup: { label: 'Barn Pickup', color: 'bg-emerald-100 text-emerald-800' },
  show_pickup: { label: 'Show Meetup', color: 'bg-amber-100 text-amber-800' },
  route_delivery: { label: 'Route Delivery', color: 'bg-blue-100 text-blue-800' },
  incoming_pickup: { label: 'Incoming Purchase', color: 'bg-purple-100 text-purple-800' },
};

const ROUTE_TYPE_LABELS: Record<DeliveryRoute['routeType'], string> = {
  delivery_run: 'Delivery Run',
  show_run: 'ARBA Show Run',
  rabbit_train: 'Rabbit Train',
};

export function DeliveriesPage() {
  const { user, settings } = useAuth();
  const [tab, setTab] = useState<'pickups' | 'routes' | 'trains'>('pickups');
  const [pickups, setPickups] = useState<PickupHandoff[]>([]);
  const [myRoutes, setMyRoutes] = useState<DeliveryRoute[]>([]);
  const [communityRoutes, setCommunityRoutes] = useState<DeliveryRoute[]>([]);
  const [rabbits, setRabbits] = useState<Rabbit[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [trainSearch, setTrainSearch] = useState('');

  // Modals
  const [showNewPickup, setShowNewPickup] = useState(false);
  const [editingPickupId, setEditingPickupId] = useState<string | null>(null);
  const [showNewRoute, setShowNewRoute] = useState(false);
  const [editingRouteId, setEditingRouteId] = useState<string | null>(null);

  // New Pickup form
  const [pickupForm, setPickupForm] = useState({
    pickupType: 'barn_pickup' as PickupType,
    routeId: '',
    rabbitId: '',
    contactId: '',
    contactName: '',
    contactPhone: '',
    scheduledDate: new Date().toISOString().slice(0, 10),
    timeWindow: '10:00 AM – 11:00 AM',
    location: '',
    priceDollars: '',
    depositDollars: '',
    notes: '',
  });

  // New Route form
  const [routeForm, setRouteForm] = useState({
    title: '',
    routeType: 'show_run' as DeliveryRoute['routeType'],
    departureDate: new Date().toISOString().slice(0, 10),
    returnDate: '',
    origin: settings?.location || '',
    destination: '',
    totalSpots: 6,
    feeDollars: '25',
    isPublic: true,
    notes: '',
    stops: [{ city: '', meetingSpot: '', eta: '' }] as RouteStop[],
  });

  async function loadAll() {
    const [pk, mr, cr, rabs, cnts] = await Promise.all([
      apiFetch<PickupHandoff[]>('/deliveries/pickups'),
      apiFetch<DeliveryRoute[]>('/deliveries/routes?scope=mine'),
      apiFetch<DeliveryRoute[]>(`/deliveries/routes?scope=community${trainSearch ? `&q=${encodeURIComponent(trainSearch)}` : ''}`),
      apiFetch<Rabbit[]>('/rabbits'),
      apiFetch<Contact[]>('/contacts'),
    ]);
    setPickups(pk);
    setMyRoutes(mr);
    setCommunityRoutes(cr);
    setRabbits(rabs);
    setContacts(cnts);
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function searchCommunityTrains(e: React.FormEvent) {
    e.preventDefault();
    const list = await apiFetch<DeliveryRoute[]>(
      `/deliveries/routes?scope=community${trainSearch ? `&q=${encodeURIComponent(trainSearch)}` : ''}`
    );
    setCommunityRoutes(list);
  }

  function openEditPickup(p: PickupHandoff) {
    setEditingPickupId(p.id);
    setPickupForm({
      pickupType: p.pickupType,
      routeId: p.routeId || '',
      rabbitId: p.rabbitId || '',
      contactId: p.contactId || '',
      contactName: p.contactName,
      contactPhone: p.contactPhone,
      scheduledDate: p.scheduledDate,
      timeWindow: p.timeWindow,
      location: p.location,
      priceDollars: p.priceCents ? String(p.priceCents / 100) : '',
      depositDollars: p.depositCents ? String(p.depositCents / 100) : '',
      notes: p.notes,
    });
    setShowNewPickup(true);
  }

  function openEditRoute(rt: DeliveryRoute) {
    setEditingRouteId(rt.id);
    setRouteForm({
      title: rt.title,
      routeType: rt.routeType,
      departureDate: rt.departureDate,
      returnDate: rt.returnDate || '',
      origin: rt.origin,
      destination: rt.destination,
      totalSpots: rt.totalSpots,
      feeDollars: rt.feePerHoleCents ? String(rt.feePerHoleCents / 100) : '',
      isPublic: rt.isPublic,
      notes: rt.notes,
      stops: rt.stops.length > 0 ? rt.stops.map((s) => ({ ...s })) : [{ city: '', meetingSpot: '', eta: '' }],
    });
    setShowNewRoute(true);
  }

  async function handleCreatePickup(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      pickupType: pickupForm.pickupType,
      routeId: pickupForm.routeId || null,
      rabbitId: pickupForm.rabbitId || null,
      contactId: pickupForm.contactId || null,
      contactName: pickupForm.contactName,
      contactPhone: pickupForm.contactPhone,
      scheduledDate: pickupForm.scheduledDate,
      timeWindow: pickupForm.timeWindow,
      location: pickupForm.location,
      priceCents: pickupForm.priceDollars ? Math.round(Number(pickupForm.priceDollars) * 100) : 0,
      depositCents: pickupForm.depositDollars ? Math.round(Number(pickupForm.depositDollars) * 100) : 0,
      notes: pickupForm.notes,
    };
    if (editingPickupId) {
      await apiFetch(`/deliveries/pickups/${editingPickupId}`, { method: 'PUT', body: JSON.stringify(payload) });
    } else {
      await apiFetch('/deliveries/pickups', { method: 'POST', body: JSON.stringify(payload) });
    }
    setEditingPickupId(null);
    setShowNewPickup(false);
    setPickupForm((f) => ({ ...f, rabbitId: '', contactId: '', contactName: '', contactPhone: '', location: '', priceDollars: '', depositDollars: '', notes: '' }));
    loadAll();
  }

  async function handleCreateRoute(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      title: routeForm.title,
      routeType: routeForm.routeType,
      departureDate: routeForm.departureDate,
      returnDate: routeForm.returnDate || null,
      origin: routeForm.origin,
      destination: routeForm.destination,
      totalSpots: Number(routeForm.totalSpots),
      feePerHoleCents: routeForm.feeDollars ? Math.round(Number(routeForm.feeDollars) * 100) : null,
      isPublic: routeForm.isPublic,
      notes: routeForm.notes,
      stops: routeForm.stops.filter((s) => s.city.trim()),
    };
    if (editingRouteId) {
      await apiFetch(`/deliveries/routes/${editingRouteId}`, { method: 'PUT', body: JSON.stringify(payload) });
    } else {
      await apiFetch('/deliveries/routes', { method: 'POST', body: JSON.stringify(payload) });
    }
    setEditingRouteId(null);
    setShowNewRoute(false);
    setRouteForm({
      title: '',
      routeType: 'show_run',
      departureDate: new Date().toISOString().slice(0, 10),
      returnDate: '',
      origin: settings?.location || '',
      destination: '',
      totalSpots: 6,
      feeDollars: '25',
      isPublic: true,
      notes: '',
      stops: [{ city: '', meetingSpot: '', eta: '' }],
    });
    loadAll();
  }

  async function updatePickup(id: string, patch: Record<string, any>) {
    await apiFetch(`/deliveries/pickups/${id}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    loadAll();
  }

  async function deletePickup(id: string) {
    if (!confirm('Delete this scheduled pickup/delivery?')) return;
    await apiFetch(`/deliveries/pickups/${id}`, { method: 'DELETE' });
    loadAll();
  }

  async function updateRouteStatus(id: string, status: DeliveryRoute['status']) {
    await apiFetch(`/deliveries/routes/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    });
    loadAll();
  }

  async function deleteRoute(id: string) {
    if (!confirm('Delete this route?')) return;
    await apiFetch(`/deliveries/routes/${id}`, { method: 'DELETE' });
    loadAll();
  }

  const upcomingPickups = pickups.filter((p) => ['scheduled', 'confirmed', 'in_transit'].includes(p.status));
  const totalBalanceDueCents = upcomingPickups
    .filter((p) => p.pickupType !== 'incoming_pickup')
    .reduce((acc, p) => acc + p.balanceDueCents, 0);
  const activeMyRoutes = myRoutes.filter((r) => ['planned', 'open', 'in_transit'].includes(r.status));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1C241E]">Delivery Routes &amp; Pickups</h1>
          <p className="text-sm text-stone-600">
            Schedule barn pickups, ARBA show hand-offs, multi-stop delivery runs, and community Rabbit Trains.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-stone-50 border border-[#E5E2D8] text-xs font-semibold text-stone-700 cursor-pointer"
          >
            <Printer className="w-4 h-4 text-[#1B4332]" /> Print Trip Sheet
          </button>
          <button
            onClick={() => setShowNewRoute(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-stone-50 border border-[#E5E2D8] text-xs font-bold text-[#1B4332] cursor-pointer"
          >
            <Truck className="w-4 h-4" /> Plan Route
          </button>
          <button
            onClick={() => setShowNewPickup(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Schedule Pickup
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-[#E5E2D8] p-4">
          <div className="text-xs font-semibold uppercase text-stone-500">Upcoming Pickups</div>
          <div className="text-2xl font-bold text-[#1C241E] mt-1">{upcomingPickups.length}</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E2D8] p-4">
          <div className="text-xs font-semibold uppercase text-stone-500">Balance Due at Handoff</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1">
            {formatCurrency(totalBalanceDueCents, settings?.currency)}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E2D8] p-4">
          <div className="text-xs font-semibold uppercase text-stone-500">My Active Routes</div>
          <div className="text-2xl font-bold text-[#1C241E] mt-1">{activeMyRoutes.length}</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E2D8] p-4">
          <div className="text-xs font-semibold uppercase text-stone-500">Open Rabbit Trains</div>
          <div className="text-2xl font-bold text-[#1B4332] mt-1">{communityRoutes.length}</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="no-print flex flex-wrap gap-1.5">
        <button
          onClick={() => setTab('pickups')}
          className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === 'pickups' ? 'bg-[#1B4332] text-white' : 'bg-white border border-[#E5E2D8] text-stone-700'
          }`}
        >
          Pickups &amp; Handoffs ({pickups.length})
        </button>
        <button
          onClick={() => setTab('routes')}
          className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === 'routes' ? 'bg-[#1B4332] text-white' : 'bg-white border border-[#E5E2D8] text-stone-700'
          }`}
        >
          My Delivery Routes ({myRoutes.length})
        </button>
        <button
          onClick={() => setTab('trains')}
          className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === 'trains' ? 'bg-[#1B4332] text-white' : 'bg-white border border-[#E5E2D8] text-stone-700'
          }`}
        >
          Community Rabbit Trains ({communityRoutes.length})
        </button>
      </div>

      {/* Printable Header (visible on Trip Sheet print) */}
      <div className="hidden print:block border-b-2 border-[#1B4332] pb-2 mb-4">
        <div className="text-lg font-bold">{settings?.name} — Delivery &amp; Pickup Trip Sheet</div>
        <div className="text-xs text-stone-600">Printed {new Date().toISOString().slice(0, 10)}</div>
      </div>

      {/* TAB 1: PICKUPS & HANDOFFS */}
      {tab === 'pickups' && (
        <div className="space-y-3">
          {pickups.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#E5E2D8] p-12 text-center space-y-2">
              <Truck className="w-10 h-10 text-stone-300 mx-auto" />
              <p className="font-semibold text-stone-700">No pickups or deliveries scheduled yet.</p>
              <button
                onClick={() => setShowNewPickup(true)}
                className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Schedule First Pickup
              </button>
            </div>
          ) : (
            pickups.map((p) => {
              const typeMeta = PICKUP_TYPE_META[p.pickupType] || PICKUP_TYPE_META.barn_pickup;
              const isDone = p.status === 'completed';

              return (
                <div
                  key={p.id}
                  className={`print-break-inside-avoid bg-white rounded-2xl border p-5 space-y-3.5 ${
                    isDone ? 'border-stone-200 opacity-75' : 'border-[#E5E2D8]'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full ${typeMeta.color}`}>
                          {typeMeta.label}
                        </span>
                        <span className="font-bold text-base text-[#1C241E]">
                          {p.rabbitName ? (
                            <Link to={`/rabbits/${p.rabbitId}`} className="hover:text-[#1B4332] hover:underline">
                              🐇 {p.rabbitName} {p.rabbitTattoo ? `(#${p.rabbitTattoo})` : ''}
                            </Link>
                          ) : (
                            'Scheduled Rabbit Handoff'
                          )}
                        </span>
                        <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-full bg-stone-100 text-stone-700">
                          {p.status.replace('_', ' ')}
                        </span>
                      </div>

                      <div className="text-xs text-stone-600 flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span className="inline-flex items-center gap-1 font-semibold text-stone-800">
                          <Calendar className="w-3.5 h-3.5 text-[#1B4332]" /> {p.scheduledDate}
                        </span>
                        {p.timeWindow && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-stone-400" /> {p.timeWindow}
                          </span>
                        )}
                        <span className="font-semibold">{p.contactName}</span>
                        {p.contactPhone && (
                          <a href={`tel:${p.contactPhone}`} className="inline-flex items-center gap-1 text-[#1B4332] font-semibold hover:underline">
                            <Phone className="w-3 h-3" /> {p.contactPhone}
                          </a>
                        )}
                      </div>

                      {(p.location || p.routeTitle) && (
                        <div className="text-xs text-stone-600 flex flex-wrap items-center gap-3">
                          {p.location && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-[#1B4332]" /> {p.location}
                            </span>
                          )}
                          {p.routeTitle && (
                            <span className="inline-flex items-center gap-1 text-blue-700 font-semibold">
                              <Truck className="w-3.5 h-3.5" /> Route: {p.routeTitle}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Payment Summary */}
                    <div className="bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2 text-right min-w-[165px]">
                      <div className="text-[11px] text-stone-500">
                        Price: {formatCurrency(p.priceCents, settings?.currency)} • Dep:{' '}
                        {formatCurrency(p.depositCents, settings?.currency)}
                      </div>
                      <div className="text-sm font-extrabold mt-0.5">
                        {p.paidInFull || p.balanceDueCents === 0 ? (
                          <span className="text-emerald-700">Paid in Full</span>
                        ) : (
                          <span className="text-amber-700">
                            Due at Pickup: {formatCurrency(p.balanceDueCents, settings?.currency)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {p.notes && <p className="text-xs text-stone-600 bg-stone-50 px-3 py-2 rounded-xl">{p.notes}</p>}

                  {/* Pre-Handoff Checklist + Actions */}
                  <div className="pt-2 border-t border-stone-100 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-stone-700">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={p.pedigreeReady}
                          onChange={(e) => updatePickup(p.id, { pedigreeReady: e.target.checked })}
                          className="accent-[#1B4332]"
                        />
                        Pedigree Ready
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={p.tattooChecked}
                          onChange={(e) => updatePickup(p.id, { tattooChecked: e.target.checked })}
                          className="accent-[#1B4332]"
                        />
                        Tattoo Verified
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={p.carrierReady}
                          onChange={(e) => updatePickup(p.id, { carrierReady: e.target.checked })}
                          className="accent-[#1B4332]"
                        />
                        Carrier &amp; Feed Bag Ready
                      </label>
                    </div>

                    <div className="no-print flex items-center gap-2">
                      {!isDone && (
                        <button
                          onClick={() => updatePickup(p.id, { completeAndRecordSale: true })}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Complete &amp; Record Sale
                        </button>
                      )}
                      <button
                        onClick={() => openEditPickup(p)}
                        className="p-1.5 rounded-lg text-stone-400 hover:text-[#1B4332] hover:bg-stone-100 cursor-pointer"
                        title="Edit pickup"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => deletePickup(p.id)}
                        className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 cursor-pointer"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: MY ROUTES */}
      {tab === 'routes' && (
        <div className="space-y-4">
          {myRoutes.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#E5E2D8] p-12 text-center space-y-2">
              <Truck className="w-10 h-10 text-stone-300 mx-auto" />
              <p className="font-semibold text-stone-700">No delivery routes or show runs planned yet.</p>
              <button
                onClick={() => setShowNewRoute(true)}
                className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Plan First Route
              </button>
            </div>
          ) : (
            myRoutes.map((rt) => {
              const openSpots = Math.max(0, rt.totalSpots - rt.bookedSpots);
              return (
                <div key={rt.id} className="print-break-inside-avoid bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-[#EDF6F0] text-[#1B4332]">
                          {ROUTE_TYPE_LABELS[rt.routeType]}
                        </span>
                        <h3 className="font-bold text-base text-[#1C241E]">{rt.title}</h3>
                        {rt.isPublic && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                            Public Rabbit Train
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-stone-600 mt-1 flex flex-wrap gap-3">
                        <span className="font-semibold text-stone-800">
                          {rt.origin} → {rt.destination}
                        </span>
                        <span>Departs: <strong>{rt.departureDate}</strong></span>
                        {rt.returnDate && <span>Returns: <strong>{rt.returnDate}</strong></span>}
                        {rt.feePerHoleCents ? (
                          <span className="inline-flex items-center gap-0.5 text-emerald-700 font-semibold">
                            <DollarSign className="w-3 h-3" />
                            {formatCurrency(rt.feePerHoleCents, settings?.currency)} / hole
                          </span>
                        ) : (
                          <span>Free / Meetup</span>
                        )}
                      </div>
                    </div>

                    <div className="no-print flex items-center gap-2">
                      <select
                        value={rt.status}
                        onChange={(e) => updateRouteStatus(rt.id, e.target.value as any)}
                        className="px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs font-semibold bg-white"
                      >
                        <option value="planned">Planned</option>
                        <option value="open">Open for Spots</option>
                        <option value="in_transit">In Transit</option>
                        <option value="completed">Completed</option>
                        <option value="cancelled">Cancelled</option>
                      </select>
                      <button
                        onClick={() => openEditRoute(rt)}
                        className="p-1.5 rounded-lg text-stone-400 hover:text-[#1B4332] hover:bg-stone-100 cursor-pointer"
                        title="Edit route"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => deleteRoute(rt.id)}
                        className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Stops Timeline */}
                  {rt.stops.length > 0 && (
                    <div className="grid sm:grid-cols-3 gap-2.5">
                      {rt.stops.map((st, idx) => (
                        <div key={idx} className="p-3 rounded-xl bg-[#F6F5F0] border border-[#E5E2D8] text-xs">
                          <div className="flex items-center justify-between font-bold text-[#1C241E]">
                            <span>Stop {idx + 1}: {st.city}</span>
                            {st.eta && <span className="text-[#1B4332]">{st.eta}</span>}
                          </div>
                          {st.meetingSpot && <div className="text-stone-600 mt-0.5">{st.meetingSpot}</div>}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600 pt-1 border-t border-stone-100">
                    <div>
                      Carrier Holes: <strong>{rt.bookedSpots}/{rt.totalSpots}</strong> booked ({openSpots} open) •{' '}
                      <strong>{rt.pickupsCount || 0}</strong> scheduled handoffs on this route
                    </div>
                    {rt.notes && <div className="italic text-stone-500">{rt.notes}</div>}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 3: COMMUNITY RABBIT TRAINS */}
      {tab === 'trains' && (
        <div className="space-y-4">
          <form onSubmit={searchCommunityTrains} className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={trainSearch}
                onChange={(e) => setTrainSearch(e.target.value)}
                placeholder="Search public rabbit trains by city, state, interstate, or ARBA show..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-200 text-sm"
              />
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer">
              Search Routes
            </button>
          </form>

          {communityRoutes.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#E5E2D8] p-12 text-center text-sm text-stone-500">
              No open public Rabbit Trains match your search yet. Plan a route and mark it Public to share open carrier spots!
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {communityRoutes.map((rt) => {
                const openSpots = Math.max(0, rt.totalSpots - rt.bookedSpots);
                const isMine = rt.userId === user?.id;
                return (
                  <div key={rt.id} className="bg-white rounded-2xl border border-[#E5E2D8] p-5 flex flex-col justify-between space-y-4">
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#EDF6F0] text-[#1B4332]">
                            {ROUTE_TYPE_LABELS[rt.routeType]}
                          </span>
                          <h3 className="font-bold text-base text-[#1C241E] mt-1">{rt.title}</h3>
                          <div className="text-xs text-stone-500">
                            Driver:{' '}
                            <Link to={`/r/${rt.driverSlug}`} className="font-semibold text-[#1B4332] hover:underline">
                              {rt.driverRabbitryName}
                            </Link>{' '}
                            • Departs <strong>{rt.departureDate}</strong>
                          </div>
                        </div>
                        <span className="shrink-0 text-xs font-bold px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200">
                          {openSpots} open {openSpots === 1 ? 'hole' : 'holes'}
                        </span>
                      </div>

                      <div className="text-sm font-semibold text-stone-800">
                        {rt.origin} → {rt.destination}
                      </div>

                      {rt.stops.length > 0 && (
                        <div className="space-y-1 text-xs text-stone-600">
                          {rt.stops.map((s, i) => (
                            <div key={i} className="flex items-center gap-1.5">
                              <MapPin className="w-3 h-3 text-[#1B4332] shrink-0" />
                              <span>
                                <strong>{s.city}</strong>
                                {s.meetingSpot ? ` — ${s.meetingSpot}` : ''}
                                {s.eta ? ` (${s.eta})` : ''}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {rt.notes && <p className="text-xs text-stone-500">{rt.notes}</p>}
                    </div>

                    <div className="pt-3 border-t border-stone-100 flex items-center justify-between">
                      <span className="text-xs font-bold text-stone-700">
                        {rt.feePerHoleCents ? `${formatCurrency(rt.feePerHoleCents, settings?.currency)} / hole` : 'Free / Show Meetup'}
                      </span>
                      {!isMine ? (
                        <Link
                          to={`/community?tab=messages&message=${rt.userId}`}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#1B4332] text-white text-xs font-bold hover:bg-[#2D6A4F]"
                        >
                          <MessageSquare className="w-3.5 h-3.5" /> Request Spot
                        </Link>
                      ) : (
                        <span className="text-xs font-semibold text-stone-400">Your Route</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL: SCHEDULE PICKUP / HANDOFF */}
      {showNewPickup && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-lg text-[#1C241E]">
                {editingPickupId ? 'Edit Pickup or Delivery' : 'Schedule Pickup or Delivery'}
              </h2>
              <button onClick={() => { setShowNewPickup(false); setEditingPickupId(null); }} className="p-1.5 rounded-lg hover:bg-stone-100 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreatePickup} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Handoff Type</label>
                  <select
                    value={pickupForm.pickupType}
                    onChange={(e) => setPickupForm({ ...pickupForm, pickupType: e.target.value as PickupType })}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
                  >
                    <option value="barn_pickup">Barn Pickup (at my rabbitry)</option>
                    <option value="show_pickup">ARBA Show Meetup</option>
                    <option value="route_delivery">Delivery Route / Rabbit Train</option>
                    <option value="incoming_pickup">Incoming Purchase (picking up)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Link to Route (optional)</label>
                  <select
                    value={pickupForm.routeId}
                    onChange={(e) => setPickupForm({ ...pickupForm, routeId: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
                  >
                    <option value="">No route (standalone)</option>
                    {myRoutes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title} ({r.departureDate})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Rabbit</label>
                  <select
                    value={pickupForm.rabbitId}
                    onChange={(e) => {
                      const rid = e.target.value;
                      const rab = rabbits.find((r) => r.id === rid);
                      setPickupForm((f) => ({
                        ...f,
                        rabbitId: rid,
                        priceDollars: rab?.priceCents && !f.priceDollars ? String(rab.priceCents / 100) : f.priceDollars,
                      }));
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
                  >
                    <option value="">Select rabbit (optional)</option>
                    {rabbits.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} {r.tattoo ? `(${r.tattoo})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Saved Contact</label>
                  <select
                    value={pickupForm.contactId}
                    onChange={(e) => {
                      const cid = e.target.value;
                      const c = contacts.find((x) => x.id === cid);
                      setPickupForm((f) => ({
                        ...f,
                        contactId: cid,
                        contactName: c ? c.name : f.contactName,
                        contactPhone: c ? c.phone : f.contactPhone,
                      }));
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
                  >
                    <option value="">Type manually below...</option>
                    {contacts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.contactType})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  placeholder="Buyer / Seller Name *"
                  value={pickupForm.contactName}
                  onChange={(e) => setPickupForm({ ...pickupForm, contactName: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
                <input
                  placeholder="Phone (for day-of texting)"
                  value={pickupForm.contactPhone}
                  onChange={(e) => setPickupForm({ ...pickupForm, contactPhone: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <input
                  type="date"
                  required
                  value={pickupForm.scheduledDate}
                  onChange={(e) => setPickupForm({ ...pickupForm, scheduledDate: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
                <input
                  placeholder="Time Window (e.g. 10–11 AM)"
                  value={pickupForm.timeWindow}
                  onChange={(e) => setPickupForm({ ...pickupForm, timeWindow: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>

              <input
                placeholder="Meeting Spot / Exit / Show Hall / Address"
                value={pickupForm.location}
                onChange={(e) => setPickupForm({ ...pickupForm, location: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />

              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Total Price ($)"
                  value={pickupForm.priceDollars}
                  onChange={(e) => setPickupForm({ ...pickupForm, priceDollars: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Deposit Paid ($)"
                  value={pickupForm.depositDollars}
                  onChange={(e) => setPickupForm({ ...pickupForm, depositDollars: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>

              <textarea
                rows={2}
                placeholder="Notes (transition feed, carrier instructions, cash/Venmo balance)..."
                value={pickupForm.notes}
                onChange={(e) => setPickupForm({ ...pickupForm, notes: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowNewPickup(false)} className="px-4 py-2 rounded-xl border border-stone-300 text-sm cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-[#1B4332] text-white text-sm font-bold cursor-pointer">
                  Save Pickup
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: PLAN DELIVERY ROUTE / RABBIT TRAIN */}
      {showNewRoute && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-xl w-full max-h-[92vh] overflow-y-auto p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-lg text-[#1C241E]">
                {editingRouteId ? 'Edit Delivery Route' : 'Plan Delivery Route / Rabbit Train'}
              </h2>
              <button onClick={() => { setShowNewRoute(false); setEditingRouteId(null); }} className="p-1.5 rounded-lg hover:bg-stone-100 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateRoute} className="space-y-3.5">
              <div className="grid sm:grid-cols-3 gap-3">
                <input
                  required
                  placeholder="Route Title * (e.g. I-70 Spring Show Run)"
                  value={routeForm.title}
                  onChange={(e) => setRouteForm({ ...routeForm, title: e.target.value })}
                  className="sm:col-span-2 px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
                <select
                  value={routeForm.routeType}
                  onChange={(e) => setRouteForm({ ...routeForm, routeType: e.target.value as any })}
                  className="px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
                >
                  <option value="show_run">ARBA Show Run</option>
                  <option value="delivery_run">Delivery Run</option>
                  <option value="rabbit_train">Rabbit Train</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  placeholder="Origin City/State *"
                  value={routeForm.origin}
                  onChange={(e) => setRouteForm({ ...routeForm, origin: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
                <input
                  required
                  placeholder="Destination City/Show *"
                  value={routeForm.destination}
                  onChange={(e) => setRouteForm({ ...routeForm, destination: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">Departure *</label>
                  <input
                    type="date"
                    required
                    value={routeForm.departureDate}
                    onChange={(e) => setRouteForm({ ...routeForm, departureDate: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-stone-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">Return</label>
                  <input
                    type="date"
                    value={routeForm.returnDate}
                    onChange={(e) => setRouteForm({ ...routeForm, returnDate: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-stone-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">Carrier Holes</label>
                  <input
                    type="number"
                    min="1"
                    max="60"
                    value={routeForm.totalSpots}
                    onChange={(e) => setRouteForm({ ...routeForm, totalSpots: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">Fee / Hole ($)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={routeForm.feeDollars}
                    onChange={(e) => setRouteForm({ ...routeForm, feeDollars: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
              </div>

              {/* Multi-stop builder */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-stone-700">Planned Stops Along Route</label>
                  <button
                    type="button"
                    onClick={() =>
                      setRouteForm((f) => ({ ...f, stops: [...f.stops, { city: '', meetingSpot: '', eta: '' }] }))
                    }
                    className="text-xs font-bold text-[#1B4332] hover:underline cursor-pointer"
                  >
                    + Add Stop
                  </button>
                </div>
                {routeForm.stops.map((st, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2">
                    <input
                      placeholder="City / State"
                      value={st.city}
                      onChange={(e) => {
                        const stops = [...routeForm.stops];
                        stops[idx] = { ...stops[idx], city: e.target.value };
                        setRouteForm({ ...routeForm, stops });
                      }}
                      className="col-span-4 px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs"
                    />
                    <input
                      placeholder="Exit / Truck Stop / Fairgrounds"
                      value={st.meetingSpot}
                      onChange={(e) => {
                        const stops = [...routeForm.stops];
                        stops[idx] = { ...stops[idx], meetingSpot: e.target.value };
                        setRouteForm({ ...routeForm, stops });
                      }}
                      className="col-span-5 px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs"
                    />
                    <input
                      placeholder="ETA"
                      value={st.eta}
                      onChange={(e) => {
                        const stops = [...routeForm.stops];
                        stops[idx] = { ...stops[idx], eta: e.target.value };
                        setRouteForm({ ...routeForm, stops });
                      }}
                      className="col-span-3 px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs"
                    />
                  </div>
                ))}
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-[#1B4332] bg-[#EDF6F0] border border-[#B7E4C7] p-3 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={routeForm.isPublic}
                  onChange={(e) => setRouteForm({ ...routeForm, isPublic: e.target.checked })}
                  className="accent-[#1B4332]"
                />
                Publish on Community Rabbit Trains board so nearby breeders can request open carrier holes
              </label>

              <textarea
                rows={2}
                placeholder="Vehicle climate control, carrier sizing, pickup rules..."
                value={routeForm.notes}
                onChange={(e) => setRouteForm({ ...routeForm, notes: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowNewRoute(false)} className="px-4 py-2 rounded-xl border border-stone-300 text-sm cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-[#1B4332] text-white text-sm font-bold cursor-pointer">
                  Save Route
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
