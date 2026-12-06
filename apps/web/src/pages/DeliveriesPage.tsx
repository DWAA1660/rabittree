import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRightLeft,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  DollarSign,
  ExternalLink,
  MapPin,
  Megaphone,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  Printer,
  Search,
  Send,
  ShoppingBag,
  Trash2,
  Truck,
  Users,
  X,
} from 'lucide-react';
import {
  formatCurrency,
  type Contact,
  type DeliveryRoute,
  type DirectMessage,
  type PickupHandoff,
  type PickupType,
  type Rabbit,
  type RouteAnnouncement,
  type RouteReservation,
  type RouteStop,
} from '@rabbittree/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { VerifiedPlaceInput } from '../components/VerifiedPlaceInput';
import { FlightDateRangePicker, FlightDateTimePicker } from '../components/FlightDateRangePicker';
import { SellTransferModal } from '../components/SellTransferModal';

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

function formatDateTimeEta(eta: string): string {
  if (!eta) return '';
  const dt = new Date(eta);
  if (Number.isNaN(dt.getTime())) return eta;
  return dt.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

interface RouteStopDraft extends RouteStop {
  _key: string;
  cityLat?: number | null;
  cityLon?: number | null;
}

function makeStopKey(): string {
  return `stp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

interface RouteHubPayload {
  route: DeliveryRoute;
  isDriver: boolean;
  myReservation: RouteReservation | null;
  reservations: RouteReservation[];
  announcements: RouteAnnouncement[];
}

export function DeliveriesPage() {
  const { user, settings } = useAuth();
  const [searchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const [tab, setTab] = useState<'pickups' | 'routes' | 'trains'>(
    initialTab === 'trains' || initialTab === 'routes' || initialTab === 'pickups' ? initialTab : 'pickups'
  );
  const [pickups, setPickups] = useState<PickupHandoff[]>([]);
  const [myRoutes, setMyRoutes] = useState<DeliveryRoute[]>([]);
  const [communityRoutes, setCommunityRoutes] = useState<DeliveryRoute[]>([]);
  const [rabbits, setRabbits] = useState<Rabbit[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [trainSearch, setTrainSearch] = useState(() => searchParams.get('q') || '');
  const [transferPickup, setTransferPickup] = useState<{
    rabbit: Rabbit;
    buyerName: string;
    priceCents: number;
  } | null>(null);

  // Pickup Modal
  const [showNewPickup, setShowNewPickup] = useState(false);
  const [editingPickupId, setEditingPickupId] = useState<string | null>(null);
  const [pickupLocationVerified, setPickupLocationVerified] = useState(false);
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

  // Route Modal (with Town & Address Verification + Date/Time ETAs)
  const [showNewRoute, setShowNewRoute] = useState(false);
  const [editingRouteId, setEditingRouteId] = useState<string | null>(null);
  const [routeError, setRouteError] = useState('');
  const [routeForm, setRouteForm] = useState({
    title: '',
    routeType: 'show_run' as DeliveryRoute['routeType'],
    departureDate: new Date().toISOString().slice(0, 10),
    returnDate: '',
    origin: '',
    originVerified: false,
    originLat: null as number | null,
    originLon: null as number | null,
    destination: '',
    destinationVerified: false,
    destinationLat: null as number | null,
    destinationLon: null as number | null,
    totalSpots: 6,
    feeDollars: '25',
    isPublic: true,
    notes: '',
    stops: [
      {
        _key: makeStopKey(),
        city: '',
        cityVerified: false,
        cityLat: null,
        cityLon: null,
        meetingSpot: '',
        addressVerified: false,
        lat: null,
        lon: null,
        eta: `${new Date().toISOString().slice(0, 10)}T09:00`,
      },
    ] as RouteStopDraft[],
  });

  // Spot Reservation Modal (for Community Rabbit Trains)
  const [reservingRoute, setReservingRoute] = useState<DeliveryRoute | null>(null);
  const [reserveForm, setReserveForm] = useState({
    stopCity: '',
    spotsRequested: 1,
    rabbitSummary: '',
    notes: '',
  });

  // Route Hub Modal (Announcements + Rider Reservations + Individual Messages)
  const [hubData, setHubData] = useState<RouteHubPayload | null>(null);
  const [hubTab, setHubTab] = useState<'announcements' | 'riders'>('announcements');
  const [announcementText, setAnnouncementText] = useState('');
  const [announcementStatus, setAnnouncementStatus] = useState('');
  const [activeChatUserId, setActiveChatUserId] = useState<string | null>(null);
  const [activeChatName, setActiveChatName] = useState('');
  const [chatMessages, setChatMessages] = useState<DirectMessage[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [copiedRouteId, setCopiedRouteId] = useState<string | null>(null);
  const autoOpenedReserveRef = useRef(false);

  function copyRouteShareLink(routeId: string) {
    const url = `${window.location.origin}/routes/${routeId}`;
    navigator.clipboard?.writeText(url).then(() => {
      setCopiedRouteId(routeId);
      setTimeout(() => setCopiedRouteId((prev) => (prev === routeId ? null : prev)), 2000);
    });
  }

  async function loadAll() {
    const [pk, mr, cr, rabs, cnts] = await Promise.all([
      apiFetch<PickupHandoff[]>('/deliveries/pickups'),
      apiFetch<DeliveryRoute[]>('/deliveries/routes?scope=mine'),
      apiFetch<DeliveryRoute[]>(
        `/deliveries/routes?scope=community${trainSearch ? `&q=${encodeURIComponent(trainSearch)}` : ''}`
      ),
      apiFetch<Rabbit[]>('/rabbits'),
      apiFetch<Contact[]>('/contacts'),
    ]);
    setPickups(pk);
    setMyRoutes(mr);
    setCommunityRoutes(cr);
    setRabbits(rabs);
    setContacts(cnts);

    // Pre-fill and open the Reserve Spot modal when linked from Marketplace or /routes/:id
    const targetRouteId = searchParams.get('routeId');
    if (targetRouteId && !autoOpenedReserveRef.current) {
      const target = cr.find((rt) => rt.id === targetRouteId);
      if (target && target.userId !== user?.id) {
        autoOpenedReserveRef.current = true;
        const prefillStop = searchParams.get('reserveStop') || target.stops[0]?.city || target.destination;
        const prefillRabbit = searchParams.get('rabbit') || '';
        setTab('trains');
        setReservingRoute(target);
        setReserveForm({
          stopCity: prefillStop,
          spotsRequested: 1,
          rabbitSummary: prefillRabbit,
          notes: '',
        });
      }
    }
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
    setPickupLocationVerified(Boolean(p.location));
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

  function openNewRouteModal() {
    const defaultDate = new Date().toISOString().slice(0, 10);
    setEditingRouteId(null);
    setRouteError('');
    setRouteForm({
      title: '',
      routeType: 'show_run',
      departureDate: defaultDate,
      returnDate: '',
      origin: '',
      originVerified: false,
      originLat: null,
      originLon: null,
      destination: '',
      destinationVerified: false,
      destinationLat: null,
      destinationLon: null,
      totalSpots: 6,
      feeDollars: '25',
      isPublic: true,
      notes: '',
      stops: [
        {
          _key: makeStopKey(),
          city: '',
          cityVerified: false,
          cityLat: null,
          cityLon: null,
          meetingSpot: '',
          addressVerified: false,
          lat: null,
          lon: null,
          eta: `${defaultDate}T09:00`,
        },
      ],
    });
    setShowNewRoute(true);
  }

  function openEditRoute(rt: DeliveryRoute) {
    setEditingRouteId(rt.id);
    setRouteError('');
    setRouteForm({
      title: rt.title,
      routeType: rt.routeType,
      departureDate: rt.departureDate,
      returnDate: rt.returnDate || '',
      origin: rt.origin,
      originVerified: true,
      originLat: rt.originLat ?? null,
      originLon: rt.originLon ?? null,
      destination: rt.destination,
      destinationVerified: true,
      destinationLat: rt.destinationLat ?? null,
      destinationLon: rt.destinationLon ?? null,
      totalSpots: rt.totalSpots,
      feeDollars: rt.feePerHoleCents ? String(rt.feePerHoleCents / 100) : '',
      isPublic: rt.isPublic,
      notes: rt.notes,
      stops:
        rt.stops.length > 0
          ? rt.stops.map((s) => ({
              ...s,
              _key: makeStopKey(),
              cityLat: s.lat ?? null,
              cityLon: s.lon ?? null,
              cityVerified: s.cityVerified ?? true,
              addressVerified: s.addressVerified ?? Boolean(s.meetingSpot),
            }))
          : [
              {
                _key: makeStopKey(),
                city: '',
                cityVerified: false,
                cityLat: null,
                cityLon: null,
                meetingSpot: '',
                addressVerified: false,
                lat: null,
                lon: null,
                eta: `${rt.departureDate}T09:00`,
              },
            ],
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
    setPickupLocationVerified(false);
    setPickupForm((f) => ({
      ...f,
      rabbitId: '',
      contactId: '',
      contactName: '',
      contactPhone: '',
      location: '',
      priceDollars: '',
      depositDollars: '',
      notes: '',
    }));
    loadAll();
  }

  async function handleCreateRoute(e: React.FormEvent) {
    e.preventDefault();
    setRouteError('');

    if (!routeForm.originVerified) {
      setRouteError('Please search and click a verified match for the Origin Town.');
      return;
    }
    if (!routeForm.destinationVerified) {
      setRouteError('Please search and click a verified match for the Destination Town.');
      return;
    }
    if (routeForm.returnDate && routeForm.returnDate < routeForm.departureDate) {
      setRouteError('Return Date must be on or after the Departure Date.');
      return;
    }

    const activeStops = routeForm.stops.filter((s) => s.city.trim() || s.meetingSpot.trim());
    for (let i = 0; i < activeStops.length; i++) {
      const s = activeStops[i];
      if (!s.cityVerified) {
        setRouteError(`Stop #${i + 1}: Please search and click a verified Town.`);
        return;
      }
      if (!s.addressVerified) {
        setRouteError(`Stop #${i + 1}: Please search and click a verified Street Address / Meeting Spot.`);
        return;
      }
      if (!s.eta || !s.eta.includes('T')) {
        setRouteError(`Stop #${i + 1}: Please select both Date and Time for the ETA.`);
        return;
      }
    }

    const payload = {
      title: routeForm.title,
      routeType: routeForm.routeType,
      departureDate: routeForm.departureDate,
      returnDate: routeForm.returnDate || null,
      origin: routeForm.origin,
      originLat: routeForm.originLat,
      originLon: routeForm.originLon,
      destination: routeForm.destination,
      destinationLat: routeForm.destinationLat,
      destinationLon: routeForm.destinationLon,
      totalSpots: Number(routeForm.totalSpots),
      feePerHoleCents: routeForm.feeDollars ? Math.round(Number(routeForm.feeDollars) * 100) : null,
      isPublic: routeForm.isPublic,
      notes: routeForm.notes,
      stops: activeStops.map(({ _key: _unused, cityLat, cityLon, ...rest }) => ({
        ...rest,
        lat: rest.lat ?? cityLat ?? null,
        lon: rest.lon ?? cityLon ?? null,
      })),
    };

    if (editingRouteId) {
      await apiFetch(`/deliveries/routes/${editingRouteId}`, { method: 'PUT', body: JSON.stringify(payload) });
    } else {
      await apiFetch('/deliveries/routes', { method: 'POST', body: JSON.stringify(payload) });
    }
    setEditingRouteId(null);
    setShowNewRoute(false);
    loadAll();
  }

  async function openRouteHub(routeId: string) {
    setAnnouncementStatus('');
    setActiveChatUserId(null);
    const data = await apiFetch<RouteHubPayload>(`/deliveries/routes/${routeId}/hub`);
    setHubData(data);
    setHubTab('announcements');
    // For riders, auto-load their 1-on-1 chat with the driver
    if (!data.isDriver) {
      loadInlineChat(data.route.userId, data.route.driverRabbitryName || 'Route Driver');
    }
  }

  async function loadInlineChat(otherUserId: string, partnerLabel: string) {
    setActiveChatUserId(otherUserId);
    setActiveChatName(partnerLabel);
    const res = await apiFetch<{ messages: DirectMessage[] }>(`/community/messages/${otherUserId}`);
    setChatMessages(res.messages);
  }

  async function handleSendInlineChat(e: React.FormEvent) {
    e.preventDefault();
    if (!activeChatUserId || !chatDraft.trim()) return;
    const sent = await apiFetch<DirectMessage>('/community/messages', {
      method: 'POST',
      body: JSON.stringify({ recipientUserId: activeChatUserId, body: chatDraft.trim() }),
    });
    setChatMessages((prev) => [...prev, sent]);
    setChatDraft('');
  }

  async function handleReserveSpot(e: React.FormEvent) {
    e.preventDefault();
    if (!reservingRoute) return;
    await apiFetch(`/deliveries/routes/${reservingRoute.id}/reservations`, {
      method: 'POST',
      body: JSON.stringify(reserveForm),
    });
    const rId = reservingRoute.id;
    setReservingRoute(null);
    await loadAll();
    openRouteHub(rId);
  }

  async function handleReservationStatus(resId: string, status: RouteReservation['status']) {
    await apiFetch(`/deliveries/reservations/${resId}`, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    });
    if (hubData) {
      await openRouteHub(hubData.route.id);
    }
    loadAll();
  }

  async function handlePostAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    if (!hubData || !announcementText.trim()) return;
    const res = await apiFetch<{ announcement: RouteAnnouncement; notifiedRidersCount: number }>(
      `/deliveries/routes/${hubData.route.id}/announcements`,
      { method: 'POST', body: JSON.stringify({ body: announcementText.trim() }) }
    );
    setAnnouncementText('');
    setAnnouncementStatus(
      `Broadcast sent to ${res.notifiedRidersCount} reserved rider${res.notifiedRidersCount === 1 ? '' : 's'}!`
    );
    openRouteHub(hubData.route.id);
  }

  async function updatePickup(id: string, patch: Record<string, any>) {
    await apiFetch(`/deliveries/pickups/${id}`, { method: 'PUT', body: JSON.stringify(patch) });
    loadAll();
  }

  async function deletePickup(id: string) {
    if (!confirm('Delete this scheduled pickup/delivery?')) return;
    await apiFetch(`/deliveries/pickups/${id}`, { method: 'DELETE' });
    loadAll();
  }

  async function updateRouteStatus(id: string, status: DeliveryRoute['status']) {
    await apiFetch(`/deliveries/routes/${id}`, { method: 'PUT', body: JSON.stringify({ status }) });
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
            Verified-address delivery routes with Date &amp; Time ETAs, spot reservations, broadcast announcements, and individual rider messaging.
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
            onClick={openNewRouteModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-stone-50 border border-[#E5E2D8] text-xs font-bold text-[#1B4332] cursor-pointer"
          >
            <Truck className="w-4 h-4" /> Plan Route
          </button>
          <button
            onClick={() => {
              setEditingPickupId(null);
              setPickupLocationVerified(false);
              setShowNewPickup(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Schedule Pickup
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs font-semibold uppercase text-stone-500 truncate">Upcoming Pickups</div>
          <div className="text-xl sm:text-2xl font-bold text-[#1C241E] mt-1">{upcomingPickups.length}</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs font-semibold uppercase text-stone-500 truncate">Balance Due</div>
          <div className="text-xl sm:text-2xl font-bold text-emerald-700 mt-1 truncate">
            {formatCurrency(totalBalanceDueCents, settings?.currency)}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs font-semibold uppercase text-stone-500 truncate">My Active Routes</div>
          <div className="text-xl sm:text-2xl font-bold text-[#1C241E] mt-1">{activeMyRoutes.length}</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs font-semibold uppercase text-stone-500 truncate">Rabbit Trains</div>
          <div className="text-xl sm:text-2xl font-bold text-[#1B4332] mt-1">{communityRoutes.length}</div>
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

      {/* Printable Header */}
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

                    <div className="bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2 w-full sm:w-auto sm:text-right sm:min-w-[165px]">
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

                    <div className="no-print flex flex-wrap items-center gap-2">
                      {p.rabbitId && p.pickupType !== 'incoming_pickup' && (
                        <button
                          onClick={() => {
                            const rab = rabbits.find((r) => r.id === p.rabbitId);
                            if (rab) {
                              setTransferPickup({
                                rabbit: rab,
                                buyerName: p.contactName,
                                priceCents: p.priceCents,
                              });
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-bold cursor-pointer"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5" /> Transfer Pedigree
                        </button>
                      )}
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
                onClick={openNewRouteModal}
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

                    <div className="no-print flex flex-wrap items-center gap-2">
                      <Link
                        to={`/routes/${rt.id}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EDF6F0] hover:bg-[#D8F3DC] text-[#1B4332] text-xs font-bold"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        Browse Rabbits ({rt.availableRabbitsCount || 0})
                      </Link>
                      {rt.isPublic && (
                        <button
                          type="button"
                          onClick={() => copyRouteShareLink(rt.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-semibold cursor-pointer"
                          title="Copy shareable route link for Facebook/groups"
                        >
                          {copiedRouteId === rt.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" /> Share Link
                            </>
                          )}
                        </button>
                      )}
                      <button
                        onClick={() => openRouteHub(rt.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B4332] text-white text-xs font-bold hover:bg-[#2D6A4F] cursor-pointer"
                      >
                        <Megaphone className="w-3.5 h-3.5" /> Riders &amp; Announcements ({rt.reservationsCount || 0})
                      </button>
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

                  {/* Verified Stops Timeline */}
                  {rt.stops.length > 0 && (
                    <div className="grid sm:grid-cols-3 gap-2.5">
                      {rt.stops.map((st, idx) => (
                        <div key={idx} className="p-3 rounded-xl bg-[#F6F5F0] border border-[#E5E2D8] text-xs space-y-1">
                          <div className="flex items-center justify-between gap-1 font-bold text-[#1C241E]">
                            <span className="truncate">Stop {idx + 1}: {st.city}</span>
                            {st.addressVerified && (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            )}
                          </div>
                          {st.eta && (
                            <div className="text-[11px] font-semibold text-[#1B4332] inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" /> {formatDateTimeEta(st.eta)}
                            </div>
                          )}
                          {st.meetingSpot && <div className="text-stone-600 leading-snug">{st.meetingSpot}</div>}
                          {st.lat && st.lon && (
                            <a
                              href={`https://www.openstreetmap.org/?mlat=${st.lat}&mlon=${st.lon}#map=15/${st.lat}/${st.lon}`}
                              target="_blank"
                              rel="noreferrer"
                              className="no-print inline-flex items-center gap-1 text-[10px] font-bold text-blue-700 hover:underline pt-0.5"
                            >
                              Open in Maps <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600 pt-1 border-t border-stone-100">
                    <div>
                      Carrier Holes: <strong>{rt.bookedSpots}/{rt.totalSpots}</strong> booked ({openSpots} open) •{' '}
                      <strong>{rt.reservationsCount || 0}</strong> rider reservations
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
                placeholder="Search public rabbit trains by verified town, state, or ARBA show..."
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
                const hasReserved = Boolean(rt.myReservationStatus && rt.myReservationStatus !== 'cancelled');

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
                        <div className="space-y-1.5 text-xs text-stone-600">
                          {rt.stops.map((s, i) => (
                            <div key={i} className="flex items-start gap-1.5">
                              <MapPin className="w-3.5 h-3.5 text-[#1B4332] shrink-0 mt-0.5" />
                              <div>
                                <strong>{s.city}</strong>
                                {s.eta ? ` • ${formatDateTimeEta(s.eta)}` : ''}
                                {s.meetingSpot ? <div className="text-[11px] text-stone-500">{s.meetingSpot}</div> : null}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {rt.notes && <p className="text-xs text-stone-500">{rt.notes}</p>}
                    </div>

                    <div className="pt-3 border-t border-stone-100 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Link
                          to={`/routes/${rt.id}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EDF6F0] hover:bg-[#D8F3DC] border border-[#B7E4C7] text-[#1B4332] text-xs font-bold"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" />
                          Browse For-Sale Rabbits Along Route ({rt.availableRabbitsCount || 0})
                        </Link>
                        <button
                          type="button"
                          onClick={() => copyRouteShareLink(rt.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-stone-200 hover:bg-stone-50 text-stone-600 text-[11px] font-semibold cursor-pointer"
                        >
                          {copiedRouteId === rt.id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" /> Share Link
                            </>
                          )}
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-stone-700">
                        {rt.feePerHoleCents ? `${formatCurrency(rt.feePerHoleCents, settings?.currency)} / hole` : 'Free / Show Meetup'}
                      </span>

                      {isMine ? (
                        <button
                          onClick={() => openRouteHub(rt.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#EDF6F0] text-[#1B4332] text-xs font-bold cursor-pointer"
                        >
                          <Megaphone className="w-3.5 h-3.5" /> Manage Route ({rt.reservationsCount || 0})
                        </button>
                      ) : hasReserved ? (
                        <button
                          onClick={() => openRouteHub(rt.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5" /> Route Hub &amp; Messages ({rt.myReservationStatus})
                        </button>
                      ) : (
                        <button
                          onClick={() => {
                            setReservingRoute(rt);
                            setReserveForm({
                              stopCity: rt.stops[0]?.city || rt.destination,
                              spotsRequested: 1,
                              rabbitSummary: '',
                              notes: '',
                            });
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#1B4332] text-white text-xs font-bold hover:bg-[#2D6A4F] cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" /> Reserve Spot
                        </button>
                      )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL: RESERVE SPOT ON RABBIT TRAIN */}
      {reservingRoute && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold text-base text-[#1C241E]">Reserve Spot on Rabbit Train</h2>
                <p className="text-xs text-stone-500">{reservingRoute.title}</p>
              </div>
              <button onClick={() => setReservingRoute(null)} className="p-1 rounded-lg hover:bg-stone-100 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleReserveSpot} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Pickup / Drop-off Stop</label>
                <select
                  value={reserveForm.stopCity}
                  onChange={(e) => setReserveForm({ ...reserveForm, stopCity: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
                >
                  {reservingRoute.origin &&
                    !reservingRoute.stops.some((s) => s.city.toLowerCase() === reservingRoute.origin.toLowerCase()) && (
                      <option value={reservingRoute.origin}>{reservingRoute.origin} (Origin)</option>
                    )}
                  {reservingRoute.stops.map((s, i) => (
                    <option key={i} value={s.city}>
                      {s.city} {s.eta ? `(${formatDateTimeEta(s.eta)})` : ''}
                    </option>
                  ))}
                  {!reservingRoute.stops.some((s) => s.city.toLowerCase() === reservingRoute.destination.toLowerCase()) && (
                    <option value={reservingRoute.destination}>{reservingRoute.destination} (Final Destination)</option>
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Carrier Holes Needed</label>
                <input
                  type="number"
                  min="1"
                  max={Math.max(1, reservingRoute.totalSpots - reservingRoute.bookedSpots)}
                  value={reserveForm.spotsRequested}
                  onChange={(e) => setReserveForm({ ...reserveForm, spotsRequested: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Rabbit(s) Traveling</label>
                <input
                  required
                  placeholder="e.g. 1 Holland Lop Sr Buck + 1 Mini Rex Jr Doe"
                  value={reserveForm.rabbitSummary}
                  onChange={(e) => setReserveForm({ ...reserveForm, rabbitSummary: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <textarea
                rows={2}
                placeholder="Vehicle description, phone contact, or pickup notes..."
                value={reserveForm.notes}
                onChange={(e) => setReserveForm({ ...reserveForm, notes: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setReservingRoute(null)} className="px-4 py-2 rounded-xl border border-stone-300 text-xs cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer">
                  Confirm Spot Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ROUTE HUB (BROADCAST ANNOUNCEMENTS + RESERVATIONS + INDIVIDUAL MESSAGING) */}
      {hubData && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto shadow-xl flex flex-col">
            <div className="px-6 py-4 bg-[#1B4332] text-white rounded-t-2xl flex items-center justify-between">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-[#B7E4C7] font-bold">
                  Route Communication Hub • {hubData.isDriver ? 'Driver View' : 'Reserved Rider View'}
                </div>
                <h2 className="font-bold text-lg">{hubData.route.title}</h2>
                <div className="text-xs text-[#D8F3DC]">
                  {hubData.route.origin} → {hubData.route.destination} • {hubData.route.bookedSpots}/{hubData.route.totalSpots} holes booked
                </div>
              </div>
              <button onClick={() => setHubData(null)} className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Hub Tabs */}
            <div className="px-6 pt-3 pb-2 border-b border-stone-200 flex gap-2 bg-stone-50">
              <button
                onClick={() => setHubTab('announcements')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  hubTab === 'announcements' ? 'bg-[#1B4332] text-white' : 'bg-white border border-stone-200 text-stone-700'
                }`}
              >
                <Megaphone className="w-3.5 h-3.5" /> Broadcast Announcements ({hubData.announcements.length})
              </button>
              <button
                onClick={() => setHubTab('riders')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  hubTab === 'riders' ? 'bg-[#1B4332] text-white' : 'bg-white border border-stone-200 text-stone-700'
                }`}
              >
                <Users className="w-3.5 h-3.5" />{' '}
                {hubData.isDriver
                  ? `Reserved Riders & 1-on-1 Chat (${hubData.reservations.length})`
                  : 'My Spot & Direct Message Driver'}
              </button>
            </div>

            <div className="p-6 space-y-5">
              {/* Broadcast Announcements Tab */}
              {hubTab === 'announcements' && (
                <div className="space-y-4">
                  {hubData.isDriver && (
                    <form onSubmit={handlePostAnnouncement} className="p-4 rounded-2xl bg-[#EDF6F0] border border-[#B7E4C7] space-y-2.5">
                      <div className="font-bold text-xs text-[#1B4332]">
                        Post Broadcast Announcement (notifies all reserved riders on this route)
                      </div>
                      <textarea
                        rows={2}
                        required
                        value={announcementText}
                        onChange={(e) => setAnnouncementText(e.target.value)}
                        placeholder="e.g. Leaving on schedule! Running 10 mins ahead for Fort Collins stop — parked by north gas pumps..."
                        className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-sm"
                      />
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-emerald-800">{announcementStatus}</span>
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer"
                        >
                          <Megaphone className="w-3.5 h-3.5" /> Send to All Riders
                        </button>
                      </div>
                    </form>
                  )}

                  {hubData.announcements.length === 0 ? (
                    <div className="text-center py-8 text-sm text-stone-500">
                      No road announcements posted yet. Updates on ETAs, traffic, or parking spots will appear here.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {hubData.announcements.map((a) => (
                        <div key={a.id} className="p-4 rounded-2xl bg-stone-50 border border-stone-200 space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-[#1B4332]">{a.senderRabbitryName} (Driver)</span>
                            <span className="text-stone-400">{formatDateTimeEta(a.createdAt)}</span>
                          </div>
                          <p className="text-sm text-stone-800 whitespace-pre-wrap">{a.body}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Riders & Individual Direct Messaging Tab */}
              {hubTab === 'riders' && (
                <div className="grid md:grid-cols-12 gap-4">
                  <div className="md:col-span-6 space-y-3">
                    {hubData.reservations.length === 0 ? (
                      <div className="p-6 rounded-2xl bg-stone-50 text-center text-xs text-stone-500">
                        No riders have reserved spots on this route yet.
                      </div>
                    ) : (
                      hubData.reservations.map((r) => (
                        <div key={r.id} className="p-3.5 rounded-2xl border border-stone-200 bg-stone-50/70 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="font-bold text-sm text-[#1C241E]">{r.requesterRabbitryName}</div>
                              <div className="text-xs text-stone-500">
                                {r.requesterOwnerName} {r.requesterPhone ? `• ${r.requesterPhone}` : ''}
                              </div>
                            </div>
                            <span
                              className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                                r.status === 'approved'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : r.status === 'pending'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-stone-200 text-stone-600'
                              }`}
                            >
                              {r.status}
                            </span>
                          </div>
                          <div className="text-xs text-stone-700">
                            <strong>Stop:</strong> {r.stopCity} • <strong>{r.spotsRequested}</strong> hole(s)
                            {r.rabbitSummary ? ` • ${r.rabbitSummary}` : ''}
                          </div>
                          {r.notes && <div className="text-xs text-stone-500 italic">&ldquo;{r.notes}&rdquo;</div>}

                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {hubData.isDriver ? (
                              <>
                                {r.status !== 'approved' && (
                                  <button
                                    onClick={() => handleReservationStatus(r.id, 'approved')}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                                  >
                                    Approve
                                  </button>
                                )}
                                {r.status !== 'declined' && (
                                  <button
                                    onClick={() => handleReservationStatus(r.id, 'declined')}
                                    className="px-2.5 py-1 rounded-lg bg-stone-200 text-stone-700 text-[11px] font-semibold cursor-pointer"
                                  >
                                    Decline
                                  </button>
                                )}
                                <button
                                  onClick={() => loadInlineChat(r.requesterUserId, r.requesterRabbitryName)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1B4332] text-white text-[11px] font-bold cursor-pointer"
                                >
                                  <MessageSquare className="w-3 h-3" /> Message Rider
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  onClick={() =>
                                    loadInlineChat(hubData.route.userId, hubData.route.driverRabbitryName || 'Driver')
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1B4332] text-white text-[11px] font-bold cursor-pointer"
                                >
                                  <MessageSquare className="w-3 h-3" /> Message Driver
                                </button>
                                {r.status !== 'cancelled' && (
                                  <button
                                    onClick={() => handleReservationStatus(r.id, 'cancelled')}
                                    className="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 text-[11px] font-semibold cursor-pointer"
                                  >
                                    Cancel Spot
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Inline 1-on-1 Direct Messaging Pane */}
                  <div className="md:col-span-6 rounded-2xl border border-stone-200 flex flex-col min-h-[300px] overflow-hidden">
                    <div className="px-4 py-2.5 bg-stone-50 border-b border-stone-200 font-bold text-xs text-[#1C241E]">
                      {activeChatUserId ? `Direct Message: ${activeChatName}` : 'Individual Messaging'}
                    </div>
                    {activeChatUserId ? (
                      <>
                        <div className="flex-1 p-3 space-y-2 overflow-y-auto max-h-60">
                          {chatMessages.length === 0 ? (
                            <div className="text-center text-xs text-stone-400 py-8">
                              Send a private message to coordinate exact hand-off details!
                            </div>
                          ) : (
                            chatMessages.map((m) => {
                              const isMe = m.senderUserId === user?.id;
                              return (
                                <div key={m.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                                  <div
                                    className={`max-w-[85%] px-3 py-1.5 rounded-2xl text-xs ${
                                      isMe ? 'bg-[#1B4332] text-white' : 'bg-stone-100 text-[#1C241E]'
                                    }`}
                                  >
                                    {m.body}
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>
                        <form onSubmit={handleSendInlineChat} className="p-2 border-t border-stone-200 flex gap-1.5">
                          <input
                            value={chatDraft}
                            onChange={(e) => setChatDraft(e.target.value)}
                            placeholder="Write private message..."
                            className="flex-1 px-2.5 py-1.5 rounded-xl border border-stone-300 text-xs"
                          />
                          <button type="submit" className="px-3 py-1.5 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer">
                            <Send className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      </>
                    ) : (
                      <div className="flex-1 flex items-center justify-center p-6 text-center text-xs text-stone-400">
                        Click &ldquo;Message Rider&rdquo; on any reservation to open a private 1-on-1 chat.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: SCHEDULE / EDIT PICKUP */}
      {showNewPickup && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6 shadow-xl space-y-4">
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

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Verified Pickup Address / Meeting Spot</label>
                <VerifiedPlaceInput
                  kind="address"
                  value={pickupForm.location}
                  verified={pickupLocationVerified}
                  placeholder="Search & click address, fairgrounds, or truck stop..."
                  onChange={(res) => {
                    setPickupForm((f) => ({ ...f, location: res.value }));
                    setPickupLocationVerified(res.verified);
                  }}
                />
              </div>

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

      {/* MODAL: PLAN / EDIT DELIVERY ROUTE WITH VERIFIED TOWNS, VERIFIED ADDRESSES & DATE/TIME ETAS */}
      {showNewRoute && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto p-4 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold text-lg text-[#1C241E]">
                  {editingRouteId ? 'Edit Delivery Route' : 'Plan Delivery Route / Rabbit Train'}
                </h2>
                <p className="text-xs text-stone-500">
                  Type to auto-search and click a suggestion to verify every town &amp; street address, and pick exact Date &amp; Time ETAs.
                </p>
              </div>
              <button onClick={() => { setShowNewRoute(false); setEditingRouteId(null); }} className="p-1.5 rounded-lg hover:bg-stone-100 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {routeError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" /> {routeError}
              </div>
            )}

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

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 mb-1">Origin Town / City (Verify) *</label>
                  <VerifiedPlaceInput
                    kind="city"
                    required
                    value={routeForm.origin}
                    verified={routeForm.originVerified}
                    placeholder="Type town & click to verify (e.g. Boulder, CO)"
                    onChange={(res) =>
                      setRouteForm((f) => ({
                        ...f,
                        origin: res.value,
                        originVerified: res.verified,
                        originLat: res.lat ?? null,
                        originLon: res.lon ?? null,
                      }))
                    }
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 mb-1">Destination Town / City (Verify) *</label>
                  <VerifiedPlaceInput
                    kind="city"
                    required
                    value={routeForm.destination}
                    verified={routeForm.destinationVerified}
                    placeholder="Type town & click to verify (e.g. Cheyenne, WY)"
                    onChange={(res) =>
                      setRouteForm((f) => ({
                        ...f,
                        destination: res.value,
                        destinationVerified: res.verified,
                        destinationLat: res.lat ?? null,
                        destinationLon: res.lon ?? null,
                      }))
                    }
                  />
                </div>
              </div>

              {/* Flight-Style Interactive Departure & Return Date Range Picker */}
              <FlightDateRangePicker
                departureDate={routeForm.departureDate}
                returnDate={routeForm.returnDate}
                onChange={({ departureDate, returnDate }) => {
                  setRouteForm((f) => ({
                    ...f,
                    departureDate,
                    returnDate,
                    // Auto-sync stop ETAs that were still on the old departure date
                    stops: f.stops.map((st) =>
                      st.eta && st.eta.startsWith(f.departureDate)
                        ? { ...st, eta: `${departureDate}${st.eta.slice(10)}` }
                        : st
                    ),
                  }));
                }}
              />

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">Carrier Holes</label>
                  <input
                    type="number"
                    min="1"
                    max="60"
                    value={routeForm.totalSpots}
                    onChange={(e) => setRouteForm({ ...routeForm, totalSpots: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 rounded-xl border border-stone-300 text-sm"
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
                    className="w-full px-2.5 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
              </div>

              {/* Verified Multi-Stop Builder */}
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-stone-700">
                    Verified Stops (Town + Street Address + Date &amp; Time ETA)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setRouteForm((f) => ({
                        ...f,
                        stops: [
                          ...f.stops,
                          {
                            _key: makeStopKey(),
                            city: '',
                            cityVerified: false,
                            cityLat: null,
                            cityLon: null,
                            meetingSpot: '',
                            addressVerified: false,
                            lat: null,
                            lon: null,
                            eta: `${f.departureDate}T12:00`,
                          },
                        ],
                      }))
                    }
                    className="text-xs font-bold text-[#1B4332] hover:underline cursor-pointer"
                  >
                    + Add Stop
                  </button>
                </div>

                {routeForm.stops.map((st, idx) => (
                  <div key={st._key} className="p-3.5 rounded-2xl bg-stone-50 border border-stone-200 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase text-[#1B4332]">Stop #{idx + 1}</span>
                      {routeForm.stops.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setRouteForm((f) => ({ ...f, stops: f.stops.filter((item) => item._key !== st._key) }))
                          }
                          className="text-stone-400 hover:text-red-500 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    <div className="grid sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-semibold text-stone-500 mb-1">Verified Town / City</label>
                        <VerifiedPlaceInput
                          kind="city"
                          value={st.city}
                          verified={Boolean(st.cityVerified)}
                          placeholder="Search & click town..."
                          onChange={(res) => {
                            setRouteForm((f) => ({
                              ...f,
                              stops: f.stops.map((item) => {
                                if (item._key !== st._key) return item;
                                const cityChanged = item.city !== res.value;
                                return {
                                  ...item,
                                  city: res.value,
                                  cityVerified: res.verified,
                                  cityLat: res.lat ?? null,
                                  cityLon: res.lon ?? null,
                                  // Reset street/venue when switching to a different town so old addresses never stick!
                                  ...(cityChanged
                                    ? { meetingSpot: '', addressVerified: false, lat: null, lon: null }
                                    : {}),
                                };
                              }),
                            }));
                          }}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-stone-500 mb-1">ETA (Date &amp; Time)</label>
                        <FlightDateTimePicker
                          value={st.eta}
                          routeStartDate={routeForm.departureDate}
                          routeEndDate={routeForm.returnDate || undefined}
                          onChange={(nextIso) => {
                            setRouteForm((f) => ({
                              ...f,
                              stops: f.stops.map((item) =>
                                item._key === st._key ? { ...item, eta: nextIso } : item
                              ),
                            }));
                          }}
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-stone-500 mb-1">
                        Verified Street Address, Fairgrounds, or Venue
                      </label>
                      <VerifiedPlaceInput
                        kind="address"
                        near={st.city}
                        nearLat={st.cityLat ?? null}
                        nearLon={st.cityLon ?? null}
                        value={st.meetingSpot}
                        verified={Boolean(st.addressVerified)}
                        placeholder="Search street, fairgrounds, expo center, Tractor Supply..."
                        onChange={(res) => {
                          setRouteForm((f) => ({
                            ...f,
                            stops: f.stops.map((item) =>
                              item._key === st._key
                                ? {
                                    ...item,
                                    meetingSpot: res.value,
                                    addressVerified: res.verified,
                                    lat: res.lat ?? null,
                                    lon: res.lon ?? null,
                                  }
                                : item
                            ),
                          }));
                        }}
                      />
                    </div>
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
                Publish on Community Rabbit Trains board so breeders can reserve spots &amp; receive route announcements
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
                  Save Verified Route
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {transferPickup && (
        <SellTransferModal
          rabbit={transferPickup.rabbit}
          defaultBuyerName={transferPickup.buyerName}
          defaultSalePriceCents={transferPickup.priceCents}
          onClose={() => setTransferPickup(null)}
          onCreated={() => loadAll()}
        />
      )}
    </div>
  );
}
