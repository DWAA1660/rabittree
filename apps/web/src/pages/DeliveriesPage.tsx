import { followDialogViewport } from '../lib/dialogViewport';
import { usePrintPage } from '../lib/printPage';
import { TransportWorkSummary } from '../components/TransportWorkSummary';
import { ReservationDecisionTimeline } from '../components/ReservationDecisionTimeline';
import { RouteHubDialog } from '../components/RouteHubDialog';
import { groupManagedRoutes, managedRouteGroups, requiresDriverDecision, transportView } from '../lib/transportWorkspace';
import { publicUrl } from '../lib/publicUrl';
import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  Calendar,
  ChevronDown,
  ChevronUp,
  Home,
  Info,
  PackageCheck,
  Route,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  DollarSign,
  ExternalLink,
  Lock,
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
  HANDOFF_LABELS,
  formatRouteEta,
  handoffPayment,
  parseHandoffCents,
  reservationAvailability,
  reservationRouteCities,
  reservationRouteRevision,
  stopEtaOutsideRoute,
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
import { ApiError, apiFetch, apiUrl } from '../lib/api';
import { HandoffRemovalAction } from '../components/HandoffRemovalAction';
import { useAuth } from '../context/AuthContext';
import { VerifiedPlaceInput } from '../components/VerifiedPlaceInput';
import { FlightDateRangePicker, FlightDateTimePicker } from '../components/FlightDateRangePicker';
import { SellTransferModal } from '../components/SellTransferModal';
import { RouteLoopMap } from '../components/RouteLoopMap';
import { deliveryItinerary, RouteItinerary } from '../components/RouteItinerary';
import { RouteAnnouncementComposer } from '../components/RouteAnnouncementComposer';

const PICKUP_TYPE_META = {
  barn_pickup: { description: 'The buyer collects the animal from your barn.', location: 'Barn pickup address', icon: Home, color: 'sage' },
  show_pickup: { description: 'You and the buyer meet at a show.', location: 'Show meeting location', icon: Users, color: 'wheat' },
  route_delivery: { description: 'You take the animal to the buyer or transporter.', location: 'Delivery or drop-off address', icon: Truck, color: 'blue' },
  incoming_pickup: { description: 'You collect an animal from a seller or transporter.', location: 'Your pickup address', icon: PackageCheck, color: 'violet' },
} as const;

type RouteRemovalPreview = {
  activeReservations: number;
  reservationHistory: number;
  activeHandoffs: number;
  handoffHistory: number;
  canDelete: boolean;
  revision: string;
};

const TRANSPORT_TABS = [
  { value: 'trains', label: 'Browse Routes', icon: Search },
  { value: 'dash', label: 'Dashboard', icon: Truck },
  { value: 'routes', label: 'My Routes', icon: Route },
  { value: 'pickups', label: 'Handoffs', icon: ArrowRightLeft },
] as const;

function newPickupForm() {
  return {
    pickupType: 'barn_pickup' as PickupType,
    routeId: '',
    reservationId: '',
    rabbitId: '',
    contactId: '',
    contactName: '',
    contactPhone: '',
    scheduledDate: new Date().toLocaleDateString('sv-SE'),
    timeWindow: '',
    location: '',
    priceDollars: '',
    depositDollars: '',
    notes: '',
  };
}

function TransportDialog({ title, description, children, onClose }: {
  title: string;
  description?: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = React.useId();
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (!element.open) element.showModal();
    const detach = followDialogViewport(element);
    return () => { detach(); element.close(); };
  }, []);

  return (
    <dialog ref={dialog} className="transport-dialog" aria-labelledby={headingId} onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="transport-dialog-inner">
        <div className="transport-dialog-heading">
          <div><h2 id={headingId}>{title}</h2>{description && <p>{description}</p>}</div>
          <button type="button" onClick={onClose} className="workspace-icon-button" aria-label="Close"><X size={20} /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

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

function departureLabel(route: { departureDate: string; departureTimeZone?: string | null }): string {
  return `${route.departureDate} (${route.departureTimeZone || 'time zone not specified'})`;
}

const routeTimeZones = ['UTC', ...(Intl.supportedValuesOf?.('timeZone') || [
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix',
  'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu',
  'America/Halifax', 'America/St_Johns', 'Europe/London', 'Europe/Paris',
])];

function RouteZoneSelect({ label, value, onChange }: {
  label: string; value?: string | null; onChange: (value: string) => void;
}) {
  return (
    <label className="block">
      <span className="block text-xs font-semibold text-stone-600 mb-1">{label}</span>
      <select value={value || ''} onChange={(event) => onChange(event.target.value)}>
        <option value="">Not specified</option>
        {value && !routeTimeZones.includes(value) && <option value={value}>{value}</option>}
        {routeTimeZones.map((zone) => <option key={zone} value={zone}>{zone}</option>)}
      </select>
    </label>
  );
}

function reservationStopLabel(route: DeliveryRoute, city: string): string {
  const matches = route.stops.filter((stop) => stop.city === city && stop.eta);
  return matches.length === 1 ? `${city} — ${formatRouteEta(matches[0].eta, matches[0].timeZone)}` : city;
}

interface RouteStopDraft extends RouteStop {
  _key: string;
  cityLat?: number | null;
  cityLon?: number | null;
}

function makeStopKey(): string {
  return `stp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

type RouteChatTarget = { key: string; accountId: string; routeId: string; recipientId: string; name: string };
type RouteChatRead = { key: string; messages: DirectMessage[]; loading: boolean; error?: string };
type RouteChatWrite = { sending: boolean; error?: string };

interface RouteHubPayload {
  route: DeliveryRoute;
  isDriver: boolean;
  myReservation: RouteReservation | null;
  reservations: RouteReservation[];
  announcements: RouteAnnouncement[];
}

interface TransporterDashboardReservation extends RouteReservation {
  routeTitle: string;
  routeDepartureDate: string;
  routeReturnDate: string | null;
  routeOrigin: string;
  routeDestination: string;
  routeStatus: DeliveryRoute['status'];
  routeMaxDetourMiles: number;
  driverRabbitryName?: string;
}

export function DeliveriesPage() {
  const { openPrint, printing, printError, printStatus } = usePrintPage('RabbitTree transport trip sheet');
  const { user, settings } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const { hash } = useLocation();
  const plannerId = searchParams.get('planner');
  const tab = transportView(searchParams.get('tab'));
  const [dashRequestError, setDashRequestError] = useState(false);
  const [buyerRequestError, setBuyerRequestError] = useState(false);
  const [dashReservations, setDashReservations] = useState<TransporterDashboardReservation[]>([]);
  const [breederRequests, setBreederRequests] = useState<TransporterDashboardReservation[]>([]);
  const [breederRequestState, setBreederRequestState] = useState<'loading' | 'ready' | 'error'>('loading');
  const breederRequestGeneration = useRef(0);
  const [myBuyerRequests, setMyBuyerRequests] = useState<TransporterDashboardReservation[]>([]);
  const [sellerPickupEdits, setSellerPickupEdits] = useState<Record<string, string>>({});
  const [denyingTarget, setDenyingTarget] = useState<{ resId: string; label: string } | null>(null);
  const [denyReason, setDenyReason] = useState('');
  const [denyError, setDenyError] = useState('');
  const [tweakingTarget, setTweakingTarget] = useState<{ resId: string; label: string; currentDropoff: string } | null>(null);
  const [tweakDropoffText, setTweakDropoffText] = useState('');
  const [tweakError, setTweakError] = useState('');
  const [routeMapFile, setRouteMapFile] = useState<File | null>(null);
  const [routeMapPreview, setRouteMapPreview] = useState<string | null>(null);
  const [inspectingRoute, setInspectingRoute] = useState<DeliveryRoute | null>(null);
  const [loading, setLoading] = useState(true);
  const [showHowItWorks, setShowHowItWorks] = useState(true);
  const [pageError, setPageError] = useState('');
  const [transportLoaded, setTransportLoaded] = useState(false);
  const [trainSearchPending, setTrainSearchPending] = useState(false);
  const [trainSearchError, setTrainSearchError] = useState('');
  const [handoffFilter, setHandoffFilter] = useState<'upcoming' | 'history' | 'all'>('upcoming');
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
  const [pickupForm, setPickupForm] = useState(newPickupForm);
  const [pickupError, setPickupError] = useState('');
  const [allowHandoffCredit, setAllowHandoffCredit] = useState(false);
  const pickupPrice = parseHandoffCents(pickupForm.priceDollars);
  const pickupDeposit = parseHandoffCents(pickupForm.depositDollars);
  const payment = handoffPayment(pickupPrice, pickupDeposit, allowHandoffCredit);
  const paymentError = payment.priceError || payment.depositError || payment.creditError;
  const paymentId = React.useId();
  const [savingPickup, setSavingPickup] = useState(false);
  const [updatingPickup, setUpdatingPickup] = useState<string | null>(null);
  const isIncoming = pickupForm.pickupType === 'incoming_pickup';
  const contactRole = isIncoming ? 'Seller or driver' : pickupForm.pickupType === 'route_delivery' ? 'Buyer or driver' : 'Buyer';

  // Route Modal (with Town & Address Verification + Date/Time ETAs)
  const [loadedPlanner, setLoadedPlanner] = useState<string | null>(null);
  const [confirmRouteClose, setConfirmRouteClose] = useState(false);
  const [restoredRouteDraft, setRestoredRouteDraft] = useState(false);
  const [draftStorageFailed, setDraftStorageFailed] = useState(false);
  const routeDraftBaseline = useRef('');
  const showNewRoute = Boolean(user && plannerId && loadedPlanner === plannerId);
  const routeDraftKey = user && plannerId ? `rabbittree:route-draft:v1:${user.id}:${plannerId}` : null;
  const [editingRouteId, setEditingRouteId] = useState<string | null>(null);
  const [routeError, setRouteError] = useState('');
  const [savingRoute, setSavingRoute] = useState(false);
  const [routeForm, setRouteForm] = useState({
    title: '',
    routeType: 'show_run' as DeliveryRoute['routeType'],
    departureDate: new Date().toLocaleDateString('sv-SE'),
    departureTimeZone: '',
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
    acceptedSpecies: 'both' as 'rabbits' | 'cavies' | 'both',
    rabbitSpots: 6,
    cavySpots: 2,
    maxDetourMiles: 25,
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
        eta: `${new Date().toLocaleDateString('sv-SE')}T09:00`,
      },
    ] as RouteStopDraft[],
  });

  const routeFormJson = JSON.stringify(routeForm);
  const routeIsDirty = showNewRoute && routeFormJson !== routeDraftBaseline.current;

  useEffect(() => {
    if (!showNewRoute || !routeDraftKey) return;
    try {
      if (routeIsDirty) localStorage.setItem(routeDraftKey, routeFormJson);
      else localStorage.removeItem(routeDraftKey);
      setDraftStorageFailed(false);
    } catch {
      setDraftStorageFailed(true);
    }
  }, [showNewRoute, routeDraftKey, routeIsDirty, routeFormJson]);

  // Spot Reservation Modal (for Community Rabbit Trains)
  const [reservingRoute, setReservingRoute] = useState<DeliveryRoute | null>(null);
  const [pickupLocked, setPickupLocked] = useState(false);
  const [reserveSellerUserId, setReserveSellerUserId] = useState<string | null>(null);
  const [reserveRabbitId, setReserveRabbitId] = useState<string | null>(null);
  const [reserveForm, setReserveForm] = useState({
    stopCity: '',
    pickupCity: '',
    species: 'rabbit' as 'rabbit' | 'cavy',
    spotsRequested: 1,
    rabbitSummary: '',
    notes: '',
  });

  const [reserveError, setReserveError] = useState('');
  const [savingReservation, setSavingReservation] = useState(false);

  // Route Hub Modal (Announcements + Rider Reservations + Individual Messages)
  const [hubData, setHubData] = useState<RouteHubPayload | null>(null);
  const routeHubOpener = useRef<HTMLElement | null>(null);
  const [hubTab, setHubTab] = useState<'announcements' | 'riders'>('announcements');
  const [routeChatTarget, setRouteChatTarget] = useState<RouteChatTarget | null>(null);
  const [routeChatRead, setRouteChatRead] = useState<RouteChatRead | null>(null);
  const [routeChatDrafts, setRouteChatDrafts] = useState<Record<string, string>>({});
  const [routeChatWrites, setRouteChatWrites] = useState<Record<string, RouteChatWrite>>({});
  const routeChatTargetRef = useRef<RouteChatTarget | null>(null);
  const routeChatRequest = useRef<AbortController | null>(null);
  const routeChatSending = useRef(new Set<string>());
  const hubRevision = useRef(0);
  const currentHubRoute = useRef<string | null>(null);
  const activeChat = routeChatTarget?.accountId === user?.id && routeChatTarget?.routeId === hubData?.route.id
    ? routeChatTarget : null;
  const chatRead = activeChat?.key === routeChatRead?.key ? routeChatRead : null;
  const chatDraft = activeChat ? routeChatDrafts[activeChat.key] || '' : '';
  const chatWrite = activeChat ? routeChatWrites[activeChat.key] : undefined;

  useEffect(() => () => {
    hubRevision.current++;
    currentHubRoute.current = null;
    routeChatTargetRef.current = null;
    routeChatRequest.current?.abort();
  }, [user?.id]);
  const [routeRemoval, setRouteRemoval] = useState<{
    route: DeliveryRoute; preview?: RouteRemovalPreview; loading: boolean; error: string;
  } | null>(null);
  const routeRemovalRevision = useRef(0);
  const routeRemovalBusy = useRef(false);
  const [removingRoute, setRemovingRoute] = useState(false);
  const [routeRemovalNotice, setRouteRemovalNotice] = useState('');
  const [copiedRouteId, setCopiedRouteId] = useState<string | null>(null);
  const [hubError, setHubError] = useState('');
  const reserveCities = reservingRoute ? reservationRouteCities(reservingRoute) : [];
  const shouldLoadTrains = searchParams.get('q') || '';

  function copyRouteShareLink(routeId: string) {
    const url = publicUrl(`/routes/${routeId}`);
    navigator.clipboard?.writeText(url).then(() => {
      setCopiedRouteId(routeId);
      setTimeout(() => setCopiedRouteId((prev) => (prev === routeId ? null : prev)), 2000);
    });
  }

  async function loadBreederRequests() {
    const generation = ++breederRequestGeneration.current;
    setBreederRequestState('loading');
    try {
      const requests = await apiFetch<TransporterDashboardReservation[]>('/deliveries/breeder-requests', { offlineCache: false });
      if (generation !== breederRequestGeneration.current) return;
      setBreederRequests(requests);
      setBreederRequestState('ready');
    } catch {
      if (generation === breederRequestGeneration.current) setBreederRequestState('error');
    }
  }

  async function loadAll() {
    setPageError('');
    void loadBreederRequests();
    try {
      const [pk, mr, cr, rabs, cnts, dashRes, buyerRes] = await Promise.all([
        apiFetch<PickupHandoff[]>('/deliveries/pickups'),
        apiFetch<DeliveryRoute[]>('/deliveries/routes?scope=mine'),
        apiFetch<DeliveryRoute[]>(`/deliveries/routes?scope=community${trainSearch ? `&q=${encodeURIComponent(trainSearch)}` : ''}`),
        apiFetch<Rabbit[]>('/rabbits'),
        apiFetch<Contact[]>('/contacts'),
        apiFetch<TransporterDashboardReservation[]>('/deliveries/transporter-dashboard').catch(() => null),
        apiFetch<TransporterDashboardReservation[]>('/deliveries/my-requests').catch(() => null),
      ]);
      setPickups(pk);
      setMyRoutes(mr);
      setCommunityRoutes(cr);
      setRabbits(rabs);
      setContacts(cnts);
      setDashReservations(dashRes ?? []);
      setDashRequestError(dashRes === null);
      setMyBuyerRequests(buyerRes ?? []);
      setBuyerRequestError(buyerRes === null);
      setTransportLoaded(true);
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Transport records could not be loaded.');
    } finally {
      setLoading(false);
    }
  }

  function openReservation(
    route: DeliveryRoute,
    prefill?: { pickupCity: string; stopCity: string; rabbitSummary: string; sellerUserId?: string; rabbitId?: string }
  ) {
    setReserveError('');
    setReservingRoute(route);
    setPickupLocked(Boolean(prefill?.pickupCity?.trim()));
    setReserveSellerUserId(prefill?.sellerUserId || null);
    setReserveRabbitId(prefill?.rabbitId || null);
    setCustomStopText('');
    const hasSplit = (route.rabbitSpots || 0) > 0 || (route.cavySpots || 0) > 0;
    const openR =
      route.acceptedSpecies === 'cavies'
        ? 0
        : hasSplit
          ? Math.max(0, (route.rabbitSpots || 0) - (route.bookedRabbitSpots || 0))
          : Math.max(0, route.totalSpots - route.bookedSpots);
    const defaultSpecies: 'rabbit' | 'cavy' =
      route.acceptedSpecies === 'cavies' || (openR <= 0 && route.acceptedSpecies === 'both')
        ? 'cavy'
        : 'rabbit';
    setReserveForm({
      pickupCity: prefill?.pickupCity || '',
      stopCity: prefill?.stopCity || '',
      species: defaultSpecies,
      spotsRequested: 1,
      rabbitSummary: prefill?.rabbitSummary || '',
      notes: '',
    });
  }

  function openNewPickup({ rabbitId = '', contactName = '', routeId = '', pickup }: {
    rabbitId?: string;
    contactName?: string;
    routeId?: string;
    pickup?: { location: string; date: string; time: string; reservationId?: string };
  } = {}) {
    const rabbit = rabbits.find((item) => item.id === rabbitId);
    setAllowHandoffCredit(false);
    const initialForm = newPickupForm();
    const linkedRoute = myRoutes.find((item) => item.id === routeId && item.bookedSpots < item.totalSpots);
    setEditingPickupId(null);
    setPickupError('');
    setPickupLocationVerified(false);
    setPickupForm({
      ...initialForm,
      rabbitId: rabbit?.id || '',
      contactName,
      routeId: linkedRoute?.id || '',
      reservationId: pickup?.reservationId || '',
      pickupType: pickup ? 'incoming_pickup' : linkedRoute ? 'route_delivery' : 'barn_pickup',
      scheduledDate: pickup?.date || linkedRoute?.departureDate || initialForm.scheduledDate,
      location: pickup?.location || '',
      timeWindow: pickup?.time || '',
      priceDollars: rabbit?.priceCents ? String(rabbit.priceCents / 100) : '',
    });
    setShowNewPickup(true);
  }

  useEffect(() => { void loadAll(); }, [shouldLoadTrains]);

  useEffect(() => {
    if (loading) return;
    const next = new URLSearchParams(searchParams);
    const routeId = next.get('routeId');
    const hubId = next.get('hub');
    if (next.get('newHandoff') === '1') {
      openNewPickup({ rabbitId: next.get('rabbitId') || '', contactName: next.get('buyer') || '' });
      ['newHandoff', 'rabbitId', 'buyer'].forEach((key) => next.delete(key));
    } else if (routeId) {
      const target = communityRoutes.find((route) => route.id === routeId) || myRoutes.find((route) => route.id === routeId);
      if (target) {
        if (target.userId === user?.id || ['pending', 'approved'].includes(target.myReservationStatus || '')) {
          void openRouteHub(target.id, 'riders');
        } else {
          openReservation(target, {
            pickupCity: next.get('driverPickup') || '',
            stopCity: next.get('reserveStop') || '',
            rabbitSummary: next.get('rabbit') || '',
            sellerUserId: next.get('sellerUserId') || undefined,
            rabbitId: next.get('rabbitId') || undefined,
          });
        }
      } else {
        setPageError('This route is no longer available. Choose another route below.');
      }
      ['routeId', 'driverPickup', 'reserveStop', 'rabbit', 'sellerUserId', 'rabbitId'].forEach((key) => next.delete(key));
    } else if (hubId) {
      void openRouteHub(hubId, 'riders');
      next.delete('hub');
    } else {
      return;
    }
    setSearchParams(next, { replace: true });
  }, [loading, searchParams, communityRoutes, myRoutes, rabbits]);

  async function searchCommunityTrains(e: React.FormEvent) {
    e.preventDefault();
    if (trainSearchPending) return;
    setTrainSearchPending(true);
    setTrainSearchError('');
    try {
      const list = await apiFetch<DeliveryRoute[]>(
        `/deliveries/routes?scope=community${trainSearch ? `&q=${encodeURIComponent(trainSearch)}` : ''}`
      );
      setCommunityRoutes(list);
    } catch {
      setTrainSearchError('Could not load route search results. Try searching again.');
    } finally {
      setTrainSearchPending(false);
    }
  }

  function openEditPickup(p: PickupHandoff) {
    setAllowHandoffCredit(p.depositCents > p.priceCents);
    setEditingPickupId(p.id);
    setPickupError('');
    setPickupLocationVerified(false);
    setPickupForm({
      pickupType: p.pickupType,
      routeId: p.routeId || '',
      reservationId: '',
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
    setSearchParams((params) => {
      const next = new URLSearchParams(params);
      next.set('planner', 'new');
      return next;
    });
  }

  function openEditRoute(route: DeliveryRoute) {
    setSearchParams((params) => {
      const next = new URLSearchParams(params);
      next.set('planner', route.id);
      return next;
    });
  }

  function restoreRouteForm(fallback: typeof routeForm) {
    routeDraftBaseline.current = JSON.stringify(fallback);
    setRestoredRouteDraft(false);
    setConfirmRouteClose(false);
    try {
      const saved = routeDraftKey && localStorage.getItem(routeDraftKey);
      if (saved) {
        const draft = JSON.parse(saved);
        if (draft && typeof draft.title === 'string' && typeof draft.departureDate === 'string'
            && typeof draft.origin === 'string' && typeof draft.destination === 'string'
            && Array.isArray(draft.stops) && draft.stops.every((stop: unknown) =>
              stop && typeof stop === 'object' && 'city' in stop && typeof stop.city === 'string'
              && 'meetingSpot' in stop && typeof stop.meetingSpot === 'string'
              && 'eta' in stop && typeof stop.eta === 'string')) {
          setRouteForm({ ...fallback, ...draft });
          setRestoredRouteDraft(true);
          return;
        }
      }
    } catch {
      // Stored data can be unavailable or malformed. Opening a clean form still works.
    }
    setRouteForm(fallback);
  }

  function loadNewRouteForm() {
    const defaultDate = new Date().toLocaleDateString('sv-SE');
    setEditingRouteId(null);
    setRouteError('');
    restoreRouteForm({
      title: '',
      routeType: 'show_run',
      departureDate: defaultDate,
      departureTimeZone: '',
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
      acceptedSpecies: 'both',
      rabbitSpots: 6,
      cavySpots: 2,
      maxDetourMiles: 25,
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
    setRouteMapFile(null);
    setRouteMapPreview(null);
  }

  function loadExistingRouteForm(rt: DeliveryRoute) {
    setEditingRouteId(rt.id);
    setRouteError('');
    restoreRouteForm({
      title: rt.title,
      routeType: rt.routeType,
      departureDate: rt.departureDate,
      departureTimeZone: rt.departureTimeZone || '',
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
      acceptedSpecies: rt.acceptedSpecies || 'both',
      rabbitSpots: rt.rabbitSpots !== undefined && (rt.rabbitSpots > 0 || (rt.cavySpots || 0) > 0) ? rt.rabbitSpots : rt.totalSpots,
      cavySpots: rt.cavySpots ?? 0,
      maxDetourMiles: rt.maxDetourMiles ?? 25,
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
    setRouteMapFile(null);
    setRouteMapPreview(rt.mapImageUrl ? apiUrl(rt.mapImageUrl) : null);
  }

  useEffect(() => {
    if (!user || !plannerId) {
      setLoadedPlanner(null);
      setConfirmRouteClose(false);
      setRouteMapFile(null);
      setRouteMapPreview(null);
      return;
    }
    if (loadedPlanner === plannerId) return;
    if (plannerId === 'new') {
      loadNewRouteForm();
      setLoadedPlanner(plannerId);
    } else {
      const route = myRoutes.find((entry) => entry.id === plannerId);
      if (route) {
        loadExistingRouteForm(route);
        setLoadedPlanner(plannerId);
      }
    }
    // Initialize once per planner URL, not when the user types in the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, plannerId, loadedPlanner, myRoutes]);

  function closeRoutePlanner(discard: boolean) {
    if (discard && routeDraftKey) {
      try {
        localStorage.removeItem(routeDraftKey);
      } catch {
        setRouteError('Could not discard the local draft. Keep editing or try again.');
        return;
      }
    }
    setConfirmRouteClose(false);
    setLoadedPlanner(null);
    setRouteMapFile(null);
    setRouteMapPreview(null);
    setSearchParams((params) => {
      const next = new URLSearchParams(params);
      next.delete('planner');
      return next;
    }, { replace: true });
  }

  function requestRouteClose() {
    if (savingRoute) return;
    if (routeIsDirty || routeMapFile) setConfirmRouteClose(true);
    else closeRoutePlanner(false);
  }

  async function handleCreatePickup(e: React.FormEvent) {
    e.preventDefault();
    if (paymentError) return;
    const payload = {
      pickupType: pickupForm.pickupType,
      routeId: pickupForm.routeId || null,
      reservationId: pickupForm.reservationId || null,
      rabbitId: pickupForm.rabbitId || null,
      contactId: pickupForm.contactId || null,
      contactName: pickupForm.contactName,
      contactPhone: pickupForm.contactPhone,
      scheduledDate: pickupForm.scheduledDate,
      timeWindow: pickupForm.timeWindow,
      location: pickupForm.location,
      priceCents: pickupPrice,
      depositCents: pickupDeposit,
      allowCredit: allowHandoffCredit,
      notes: pickupForm.notes,
    };
    setPickupError('');
    setSavingPickup(true);
    try {
      await apiFetch(editingPickupId ? `/deliveries/pickups/${editingPickupId}` : '/deliveries/pickups', {
        method: editingPickupId ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      setShowNewPickup(false);
      setHandoffFilter('all');
      setSearchParams({ tab: 'pickups' });
      await loadAll();
    } catch (err) {
      setPickupError(err instanceof Error ? err.message : 'Could not save this handoff.');
    } finally {
      setSavingPickup(false);
    }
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

    if (!editingRouteId && !routeForm.departureTimeZone) {
      setRouteError('Select the local time zone at the departure town.');
      return;
    }
    const previousStops = myRoutes.find((route) => route.id === editingRouteId)?.stops || [];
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
      if (stopEtaOutsideRoute(s.eta, routeForm.departureDate, routeForm.returnDate)) {
        setRouteError(`Stop #${i + 1}: Pick an ETA within the route dates before saving.`);
        return;
      }
      if (!s.timeZone && !previousStops.some((stop) => stop.city === s.city && stop.eta === s.eta && !stop.timeZone)) {
        setRouteError(`Stop #${i + 1}: Select the time zone at this stop.`);
        return;
      }
    }

    const payload = {
      title: routeForm.title,
      routeType: routeForm.routeType,
      departureDate: routeForm.departureDate,
      departureTimeZone: routeForm.departureTimeZone || null,
      returnDate: routeForm.returnDate || null,
      origin: routeForm.origin,
      originLat: routeForm.originLat,
      originLon: routeForm.originLon,
      destination: routeForm.destination,
      destinationLat: routeForm.destinationLat,
      destinationLon: routeForm.destinationLon,
      totalSpots:
        routeForm.acceptedSpecies === 'rabbits'
          ? Math.max(1, Number(routeForm.rabbitSpots || 0))
          : routeForm.acceptedSpecies === 'cavies'
            ? Math.max(1, Number(routeForm.cavySpots || 0))
            : Math.max(1, Number(routeForm.rabbitSpots || 0) + Number(routeForm.cavySpots || 0)),
      acceptedSpecies: routeForm.acceptedSpecies,
      rabbitSpots: routeForm.acceptedSpecies === 'cavies' ? 0 : Math.max(0, Number(routeForm.rabbitSpots || 0)),
      cavySpots: routeForm.acceptedSpecies === 'rabbits' ? 0 : Math.max(0, Number(routeForm.cavySpots || 0)),
      maxDetourMiles: Math.max(0, Math.min(500, Number(routeForm.maxDetourMiles) || 0)),
      feePerHoleCents: routeForm.feeDollars ? Math.round(Number(routeForm.feeDollars) * 100) : null,
      isPublic: routeForm.isPublic,
      notes: routeForm.notes,
      stops: activeStops.map(({ _key: _unused, cityLat, cityLon, ...rest }) => ({
        ...rest,
        lat: rest.lat ?? cityLat ?? null,
        lon: rest.lon ?? cityLon ?? null,
      })),
    };

    setSavingRoute(true);
    try {
      const savedRoute = await apiFetch<DeliveryRoute>(
        editingRouteId ? `/deliveries/routes/${editingRouteId}` : '/deliveries/routes',
        {
          method: editingRouteId ? 'PUT' : 'POST',
          body: JSON.stringify(payload),
        }
      );
      if (routeMapFile && savedRoute?.id) {
        const fd = new FormData();
        fd.append('mapImage', routeMapFile);
        await apiFetch(`/deliveries/routes/${savedRoute.id}/map-image`, {
          method: 'POST',
          body: fd,
        });
      }
      if (routeDraftKey) {
        try { localStorage.removeItem(routeDraftKey); } catch { /* route already saved */ }
      }
      setEditingRouteId(null);
      setRouteMapFile(null);
      setRouteMapPreview(null);
      setLoadedPlanner(null);
      setSearchParams({ tab: 'trains' }, { replace: true });
      await loadAll();
    } catch (err) {
      setRouteError(err instanceof Error ? err.message : 'Could not save this route.');
    } finally {
      setSavingRoute(false);
    }
  }

  function clearChatSelection() {
    routeChatRequest.current?.abort();
    routeChatRequest.current = null;
    routeChatTargetRef.current = null;
    setRouteChatTarget(null);
    setRouteChatRead(null);
  }

  function closeRouteHub() {
    hubRevision.current++;
    currentHubRoute.current = null;
    clearChatSelection();
    setHubData(null);
  }

  async function openRouteHub(
    routeId: string,
    view: 'announcements' | 'riders' = 'announcements',
    preferred?: { recipientId: string; name: string },
  ) {
    if (!currentHubRoute.current) routeHubOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const revision = ++hubRevision.current;
    const data = await apiFetch<RouteHubPayload>(`/deliveries/routes/${routeId}/hub`).catch((error: unknown) => {
      if (hubRevision.current === revision) setPageError(error instanceof Error ? error.message : 'Could not open this route.');
      return null;
    });
    if (!data || hubRevision.current !== revision) return;
    if (currentHubRoute.current !== routeId) clearChatSelection();
    currentHubRoute.current = routeId;
    setHubData(data);
    setHubTab(view);
    if (preferred) {
      void loadInlineChat(routeId, preferred.recipientId, preferred.name);
    } else if (!data.isDriver && !routeChatTargetRef.current) {
      void loadInlineChat(routeId, data.route.userId, data.route.driverRabbitryName || 'Route Driver');
    }
  }

  async function loadInlineChat(routeId: string, recipientId: string, name: string) {
    const accountId = user?.id;
    if (!accountId || currentHubRoute.current !== routeId) return;
    const target: RouteChatTarget = {
      key: JSON.stringify([accountId, routeId, recipientId]), accountId, routeId, recipientId, name,
    };
    routeChatRequest.current?.abort();
    const request = new AbortController();
    routeChatRequest.current = request;
    routeChatTargetRef.current = target;
    setRouteChatTarget(target);
    setRouteChatRead({ key: target.key, messages: [], loading: true });
    const stillSelected = () => routeChatRequest.current === request && !request.signal.aborted;
    try {
      const { messages } = await apiFetch<{ messages: DirectMessage[] }>(`/community/messages/${encodeURIComponent(recipientId)}`, {
        signal: request.signal, cache: 'no-store', offlineCache: false,
      });
      if (stillSelected()) setRouteChatRead({ key: target.key, messages, loading: false });
    } catch {
      if (stillSelected()) setRouteChatRead({
        key: target.key, messages: [], loading: false, error: 'Could not load this conversation. Check your connection and try again.',
      });
    }
  }

  async function handleSendInlineChat(e: React.FormEvent) {
    e.preventDefault();
    if (!activeChat || !chatDraft.trim() || routeChatSending.current.has(activeChat.key)) return;
    const target = activeChat;
    const draft = chatDraft;
    routeChatSending.current.add(target.key);
    setRouteChatWrites((previous) => ({ ...previous, [target.key]: { sending: true } }));
    try {
      await apiFetch<DirectMessage>('/community/messages', {
        method: 'POST',
        body: JSON.stringify({ recipientUserId: target.recipientId, body: draft.trim() }),
      });
      setRouteChatDrafts((previous) => previous[target.key] === draft ? { ...previous, [target.key]: '' } : previous);
      if (routeChatTargetRef.current?.key === target.key) {
        // Cancel reads started before the send and load the confirmed history.
        void loadInlineChat(target.routeId, target.recipientId, target.name);
      }
      setRouteChatWrites((previous) => ({ ...previous, [target.key]: { sending: false } }));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not send this message.';
      setRouteChatWrites((previous) => ({ ...previous, [target.key]: { sending: false, error: message } }));
    } finally {
      routeChatSending.current.delete(target.key);
    }
  }

  const [customStopText, setCustomStopText] = useState('');
  const [customPickupText, setCustomPickupText] = useState('');

  async function handleReserveSpot(e: React.FormEvent) {
    e.preventDefault();
    if (!reservingRoute || savingReservation) return;
    const customPickupSelected = reserveForm.pickupCity === '__custom__';
    const usingCustomPickup = customPickupSelected || Boolean(reserveForm.pickupCity && !reserveCities.includes(reserveForm.pickupCity));
    const usingCustomStop = reserveForm.stopCity === '__custom__';
    const finalPickup = customPickupSelected ? customPickupText.trim() : reserveForm.pickupCity.trim();
    const finalStop = usingCustomStop ? customStopText.trim() : reserveForm.stopCity.trim();

    if (!finalPickup || !finalStop) {
      setReserveError('Please choose or enter both a pickup stop and your desired drop-off location.');
      return;
    }

    if (
      !usingCustomPickup &&
      !usingCustomStop &&
      reserveCities.includes(finalPickup) &&
      reserveCities.indexOf(finalPickup) > reserveCities.lastIndexOf(finalStop) &&
      !reservingRoute.returnDate
    ) {
      setReserveError('On a one-way route, choose a drop-off at or after the driver pickup.');
      return;
    }
    setReserveError('');
    setSavingReservation(true);
    const targetRoute = reservingRoute;
    const hadSeller = Boolean(reserveSellerUserId);
    try {
      await apiFetch(`/deliveries/routes/${targetRoute.id}/reservations`, {
        method: 'POST',
        body: JSON.stringify({
          ...reserveForm,
          expectedRouteRevision: reservationRouteRevision(targetRoute),
          pickupCity: finalPickup,
          stopCity: usingCustomStop ? `Custom stop request: ${finalStop}` : finalStop,
          isCustomStop: usingCustomPickup || usingCustomStop,
          sellerUserId: reserveSellerUserId,
          rabbitId: reserveRabbitId,
        }),
      });
      setReservingRoute(null);
      setPickupLocked(false);
      setReserveSellerUserId(null);
      setReserveRabbitId(null);
      setCustomPickupText('');
      setCustomStopText('');
      await loadAll();
      await openRouteHub(targetRoute.id, 'riders', hadSeller ? undefined : {
        recipientId: targetRoute.userId, name: targetRoute.driverRabbitryName || 'Transporter',
      });
    } catch (err) {
      const details = err instanceof ApiError && err.code === 'reservation_route_changed'
        ? err.responseBody as { route?: DeliveryRoute } | undefined : undefined;
      const refreshed = details?.route;
      if (refreshed && refreshed.id === targetRoute.id) {
        const nextCities = reservationRouteCities(refreshed);
        const pickupRemoved = !usingCustomPickup && !nextCities.includes(finalPickup);
        const stopRemoved = !usingCustomStop && !nextCities.includes(finalStop);
        const beforeCapacity = reservationAvailability(targetRoute, reserveForm.species);
        const afterCapacity = reservationAvailability(refreshed, reserveForm.species);
        const changes = [
          pickupRemoved ? `Pickup “${finalPickup}” was removed. Choose a new pickup.` :
            !usingCustomPickup && reservationStopLabel(targetRoute, finalPickup) !== reservationStopLabel(refreshed, finalPickup)
              ? `Pickup timing for “${finalPickup}” changed.` : '',
          stopRemoved ? `Drop-off “${finalStop}” was removed. Choose a new drop-off.` :
            !usingCustomStop && reservationStopLabel(targetRoute, finalStop) !== reservationStopLabel(refreshed, finalStop)
              ? `Drop-off timing for “${finalStop}” changed.` : '',
          beforeCapacity !== afterCapacity ? `Availability changed from ${beforeCapacity} to ${afterCapacity} open ${reserveForm.species} spaces.` : '',
        ].filter(Boolean);
        setReservingRoute((current) => current?.id === refreshed.id ? { ...current, ...refreshed } : current);
        setReserveForm((draft) => ({
          ...draft,
          ...(pickupRemoved && draft.pickupCity === finalPickup ? { pickupCity: '' } : {}),
          ...(stopRemoved && draft.stopCity === finalStop ? { stopCity: '' } : {}),
        }));
        setReserveError(`Route updated. ${changes.join(' ')} Your draft was kept; review the latest route before sending.`);
      } else {
        setReserveError(err instanceof Error ? err.message : 'Could not request transport.');
      }
    } finally {
      setSavingReservation(false);
    }
  }

  async function handleReservationStatus(
    resId: string,
    status: RouteReservation['status'],
    extra?: { declineReason?: string; pickupCity?: string; action?: 'tweak_dropoff' | 'approve_dropoff'; proposedDropoffCity?: string }
  ) {
    setHubError('');
    try {
      await apiFetch(`/deliveries/reservations/${resId}`, {
        method: 'PUT',
        body: JSON.stringify({ status, ...(extra || {}) }),
      });
      if (hubData) await openRouteHub(hubData.route.id, 'riders');
      await loadAll();
      return true;
    } catch (err) {
      setHubError(err instanceof Error ? err.message : 'Could not update the request.');
      return false;
    }
  }

  function openDenyModal(resId: string, label: string) {
    setDenyingTarget({ resId, label });
    setDenyReason('');
    setDenyError('');
  }

  async function handleConfirmDeny(e: React.FormEvent) {
    e.preventDefault();
    if (!denyingTarget) return;
    if (!denyReason.trim()) {
      setDenyError('Please state a reason for denying this transport request.');
      return;
    }
    setDenyError('');
    const ok = await handleReservationStatus(denyingTarget.resId, 'declined', { declineReason: denyReason.trim() });
    if (ok) {
      setDenyingTarget(null);
      setDenyReason('');
    } else {
      setDenyError('Could not deny this request. Please try again.');
    }
  }

  function openTweakDropoffModal(resId: string, label: string, currentDropoff: string) {
    setTweakingTarget({ resId, label, currentDropoff });
    setTweakDropoffText(currentDropoff);
    setTweakError('');
  }

  async function handleConfirmTweakDropoff(e: React.FormEvent) {
    e.preventDefault();
    if (!tweakingTarget) return;
    if (!tweakDropoffText.trim()) {
      setTweakError('Please enter the suggested drop-off location near the buyer.');
      return;
    }
    setTweakError('');
    const ok = await handleReservationStatus(tweakingTarget.resId, 'pending', {
      action: 'tweak_dropoff',
      proposedDropoffCity: tweakDropoffText.trim(),
    });
    if (ok) {
      setTweakingTarget(null);
      setTweakDropoffText('');
    } else {
      setTweakError('Could not send drop-off tweak. Please try again.');
    }
  }

  async function updatePickup(id: string, patch: Record<string, unknown>) {
    setUpdatingPickup(id);
    setPageError('');
    try {
      await apiFetch(`/deliveries/pickups/${id}`, { method: 'PUT', body: JSON.stringify(patch) });
      await loadAll();
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Could not update this handoff.');
    } finally {
      setUpdatingPickup(null);
    }
  }

  async function updateRouteStatus(id: string, status: DeliveryRoute['status']) {
    try {
      await apiFetch(`/deliveries/routes/${id}`, { method: 'PUT', body: JSON.stringify({ status }) });
      await loadAll();
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Could not update this route.');
    }
  }

  function closeRouteRemoval() {
    if (routeRemovalBusy.current) return;
    ++routeRemovalRevision.current;
    setRouteRemoval(null);
  }

  async function openRouteRemoval(route: DeliveryRoute) {
    if (routeRemovalBusy.current) return;
    const revision = ++routeRemovalRevision.current;
    setRouteRemovalNotice('');
    setRouteRemoval({ route, loading: true, error: '' });
    try {
      const preview = await apiFetch<RouteRemovalPreview>(`/deliveries/routes/${route.id}/removal-preview`, { cache: 'no-store' });
      if (routeRemovalRevision.current === revision) setRouteRemoval({ route, preview, loading: false, error: '' });
    } catch (err) {
      if (routeRemovalRevision.current === revision) setRouteRemoval({
        route, loading: false, error: err instanceof Error ? err.message : 'Could not check the route.',
      });
    }
  }

  async function removeRoute() {
    if (!routeRemoval?.preview || routeRemovalBusy.current) return;
    const { route, preview } = routeRemoval;
    routeRemovalBusy.current = true;
    setRemovingRoute(true);
    try {
      if (preview.canDelete) {
        await apiFetch(`/deliveries/routes/${route.id}`, { method: 'DELETE' });
      } else {
        await apiFetch(`/deliveries/routes/${route.id}/retire`, {
          method: 'POST', body: JSON.stringify({ revision: preview.revision }),
        });
      }
      setRouteRemoval(null);
      setRouteRemovalNotice(preview.canDelete ? 'Route deleted.' : 'Route closed. Its reservation and handoff history are retained.');
      void loadAll();
    } catch (err) {
      setRouteRemoval({
        route, loading: false, error: err instanceof Error ? err.message : 'Could not remove the route. Review the latest counts before retrying.',
      });
    } finally {
      routeRemovalBusy.current = false;
      setRemovingRoute(false);
    }
  }

  const upcomingPickups = pickups.filter((p) => ['scheduled', 'confirmed', 'in_transit'].includes(p.status));
  const history = pickups.filter((p) => p.status === 'completed' || p.status === 'cancelled');
  const visiblePickups = handoffFilter === 'all' ? pickups : handoffFilter === 'history' ? history : upcomingPickups;
  const totalBalanceDueCents = upcomingPickups
    .filter((p) => p.pickupType !== 'incoming_pickup')
    .reduce((acc, p) => acc + p.balanceDueCents, 0);
  const managedRoutes = groupManagedRoutes(myRoutes);
  const activeMyRoutes = managedRoutes.active;

  useEffect(() => {
    if (tab !== 'dash' || loading || !transportLoaded ||
      !['#buyer-transport-requests', '#seller-transport-requests', '#driver-transport-requests'].includes(hash)) return;
    const frame = window.requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView());
    return () => window.cancelAnimationFrame(frame);
  }, [hash, loading, tab, transportLoaded]);

  return (
    <div className="space-y-5">
      <header className="transport-heading no-print">
        <div>
          <h1 id="transport-page-heading" tabIndex={-1}>Transport</h1>
          <p>{tab === 'dash' ? 'Review requests and upcoming stops.' : 'Schedule handoffs, plan your own route, or book space with a driver.'}</p>
        </div>
        <div className="transport-actions">
          <button type="button" onClick={() => void openPrint()} disabled={printing || loading || !transportLoaded} className="workspace-button" aria-label="Print trip sheet" title="Print trip sheet"><Printer size={17} /></button>
          {tab !== 'dash' && <button type="button" onClick={openNewRouteModal} className="workspace-button"><Route size={17} /> Plan route</button>}
          <button type="button" onClick={() => openNewPickup()} className="workspace-button workspace-button-primary"><Plus size={17} /> Schedule handoff</button>
        </div>
      </header>

      {/* How Transport Works & Liability Disclaimer */}
      <section className="no-print bg-white rounded-2xl border border-[#E5E2D8] overflow-hidden shadow-xs" aria-label="How transport works and liability notice">
        <button
          type="button"
          onClick={() => setShowHowItWorks((v) => !v)}
          aria-expanded={showHowItWorks}
          className="w-full px-4 py-3 flex items-center justify-between gap-2 bg-[#F9F8F4] hover:bg-[#F3F1E8] transition text-left cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-[#1C241E]">
            <Info className="w-4 h-4 text-[#1B4332] shrink-0" />
            How Transport Works &amp; Important Liability Notice
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-stone-600 shrink-0">
            {showHowItWorks ? (
              <>Hide <ChevronUp className="w-3.5 h-3.5" /></>
            ) : (
              <>Show <ChevronDown className="w-3.5 h-3.5" /></>
            )}
          </span>
        </button>

        {showHowItWorks && (
          <div className="p-4 space-y-3 border-t border-[#E5E2D8]">
            <div className="grid sm:grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-xl bg-[#EDF6F0]/60 border border-[#B7E4C7] p-3 space-y-1">
                <div className="font-bold text-[#1B4332]">1. Buyer Requests a Hole</div>
                <p className="text-stone-700 leading-relaxed">
                  Browse open routes, choose a separate <strong>rabbit</strong> or <strong>cavy</strong> cage hole, and enter your desired drop-off spot.
                </p>
              </div>
              <div className="rounded-xl bg-indigo-50/60 border border-indigo-200 p-3 space-y-1">
                <div className="font-bold text-indigo-950">2. Seller Confirms Pickup</div>
                <p className="text-stone-700 leading-relaxed">
                  Requests go to the breeder/seller first to set their desired pickup spot near them and accept (or deny with a reason).
                </p>
              </div>
              <div className="rounded-xl bg-blue-50/60 border border-blue-200 p-3 space-y-1">
                <div className="font-bold text-blue-950">3. Transporter Finalizes</div>
                <p className="text-stone-700 leading-relaxed">
                  Once seller-approved, the transporter accepts, tweaks drop-off near the buyer for approval, or denies with a reason.
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-amber-50 border border-amber-300 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-amber-950 leading-relaxed">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <strong>Disclaimer — Independent Community Transport:</strong> RabbitTree only provides scheduling tools to connect buyers, breeders, and independent transporters. RabbitTree does not operate transport vehicles or guarantee any carrier, and is{' '}
                <strong>not responsible or liable for animal casualties, injuries, illness, escapes, delays, cancellations, payment disputes, or any other losses or damages</strong>{' '}
                before, during, or after transport. All arrangements, fees, carrier safety, and animal care are strictly between the buyer, seller, and transporter.
              </div>
            </div>
          </div>
        )}
      </section>

      {routeRemovalNotice && <p role="status" className="no-print text-sm text-stone-600">{routeRemovalNotice}</p>}
      {printError && <p role="alert" className="no-print text-sm text-red-700">{printError}</p>}
      {printStatus && <p role="status" className="no-print text-sm text-stone-600">{printStatus}</p>}

      <div className="transport-stats no-print">
        <div><span className="overview-icon sage"><ArrowRightLeft size={19} /></span><div><strong>{upcomingPickups.length}</strong><p>Upcoming handoffs</p></div></div>
        <div><span className="overview-icon blue"><Route size={19} /></span><div><strong>{activeMyRoutes.length}</strong><p>My active routes</p></div></div>
        <div><span className="overview-icon wheat"><DollarSign size={19} /></span><div><strong>{formatCurrency(totalBalanceDueCents, settings?.currency)}</strong><p>Buyer balances due</p></div></div>
      </div>

      <nav className="transport-tabs no-print" aria-label="Transport views">
        {TRANSPORT_TABS.map(({ value, label, icon: Icon }) => (
          <button type="button" key={value} aria-current={tab === value ? 'page' : undefined}
            onClick={() => setSearchParams({ tab: value })}><Icon size={17} />{label}</button>
        ))}
      </nav>

      {pageError && <div className="transport-error"><p role="alert">{pageError}</p>
        {!transportLoaded && <button type="button" className="workspace-button" onClick={() => { setLoading(true); void loadAll(); }}>Retry transport</button>}
      </div>}
      {loading && <p role="status" className="text-sm text-stone-600">Loading transport records…</p>}

      {/* Printable Header */}
      <div className="hidden print:block border-b-2 border-[#1B4332] pb-2 mb-4">
        <div className="text-lg font-bold">{settings?.name} — Transport Trip Sheet</div>
        <div className="text-xs text-stone-600">Printed {new Date().toLocaleDateString('sv-SE')}</div>
      </div>
      {tab !== 'routes' && tab !== 'pickups' && myRoutes.length > 0 && (
        <div className="hidden print:block">
          {myRoutes.map((route) => (
            <section key={route.id} className="print-break-inside-avoid mb-4">
              <h2 className="font-bold">{route.title}</h2>
              <p>Departs {departureLabel(route)} from {route.origin}</p>
              <ol className="list-decimal pl-6">
                {route.stops.map((stop, index) => (
                  <li key={index}>{stop.city}{stop.meetingSpot ? ` • ${stop.meetingSpot}` : ''}{stop.eta ? ` • ${formatRouteEta(stop.eta, stop.timeZone)}` : ''}</li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}

      {/* TAB 1: PICKUPS & HANDOFFS */}
      {tab === 'pickups' && transportLoaded && !loading && (
        <div className="space-y-3">
          <div className="transport-list-heading no-print">
            <h2>Scheduled handoffs</h2>
            <div className="transport-filters" aria-label="Filter handoffs">
              {(['upcoming', 'history', 'all'] as const).map((filter) => (
                <button key={filter} type="button" aria-pressed={handoffFilter === filter} onClick={() => setHandoffFilter(filter)}>
                  {filter === 'upcoming' ? 'Upcoming' : filter === 'history' ? 'History' : 'All'}
                </button>
              ))}
            </div>
          </div>
          {visiblePickups.length === 0 ? (
            <div className="transport-empty">
              <span className="overview-icon sage"><Truck size={21} /></span>
              <h3>{handoffFilter === 'history' ? 'No handoff history' : 'No handoffs scheduled'}</h3>
              {handoffFilter !== 'history' && <p>Set a time and place to meet a buyer, seller, or driver.</p>}
              {handoffFilter !== 'history' && <button type="button" className="workspace-button workspace-button-primary" onClick={() => openNewPickup()}><Plus size={17} /> Schedule handoff</button>}
            </div>
          ) : (
            visiblePickups.map((p) => {
              const typeMeta = PICKUP_TYPE_META[p.pickupType] || PICKUP_TYPE_META.barn_pickup;
              const isDone = p.status === 'completed' || p.status === 'cancelled';
              const incoming = p.pickupType === 'incoming_pickup';
              const HandoffIcon = typeMeta.icon;

              return (
                <div
                  key={p.id}
                  className="transport-handoff min-w-0 print-break-inside-avoid [overflow-wrap:anywhere]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 max-w-full flex-1 basis-52 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`overview-icon shrink-0 ${typeMeta.color}`}><HandoffIcon size={18} /></span>
                        <div className="min-w-0 max-w-full">
                          <div className="transport-type-label">{HANDOFF_LABELS[p.pickupType] || 'Handoff'}</div>
                        <span className="font-bold text-base text-[#1C241E]">
                          {p.rabbitName ? (
                            <Link to={`/rabbits/${p.rabbitId}`} className="hover:text-[#1B4332] hover:underline">
                              {p.rabbitName} {p.rabbitTattoo ? `(#${p.rabbitTattoo})` : ''}
                            </Link>
                          ) : (
                            p.contactName || 'Scheduled handoff'
                          )}
                        </span>
                        </div>
                        <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-full bg-stone-100 text-stone-700">
                          {p.status.replace('_', ' ')}
                        </span>
                      </div>

                      <div className="text-xs text-stone-600 flex flex-wrap items-center gap-x-4 gap-y-1 [&>*]:min-w-0 [&>*]:max-w-full">
                        <span className="inline-flex items-center gap-1 font-semibold text-stone-800">
                          <Calendar className="w-3.5 h-3.5 text-[#1B4332]" /> {new Date(`${p.scheduledDate}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                        </span>
                        {p.timeWindow && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-stone-400" /> {p.timeWindow}
                          </span>
                        )}
                        <span className="font-semibold">{incoming ? 'Seller or driver' : p.pickupType === 'route_delivery' ? 'Buyer or driver' : 'Buyer'}: {p.contactName}</span>
                        {p.contactPhone && (
                          <a href={`tel:${p.contactPhone}`} className="inline-flex items-center gap-1 text-[#1B4332] font-semibold hover:underline">
                            <Phone className="w-3 h-3" /> {p.contactPhone}
                          </a>
                        )}
                      </div>

                      {(p.location || p.routeTitle) && (
                        <div className="text-xs text-stone-600 flex flex-wrap items-center gap-3 [&>*]:min-w-0 [&>*]:max-w-full">
                          {p.location && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-[#1B4332] shrink-0" /> <span className="break-words min-w-0"><strong>{typeMeta.location}</strong> · {p.location}</span>
                            </span>
                          )}
                          {p.routeTitle && (
                            <Link to="/deliveries?tab=routes" className="inline-flex items-center gap-1 text-blue-700 font-semibold hover:underline">
                              <Route className="w-3.5 h-3.5 shrink-0" /> <span className="min-w-0">{p.routeTitle}</span>
                            </Link>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2 w-full sm:w-auto sm:text-right sm:min-w-[165px]">
                      <div className="text-[11px] text-stone-500">
                        {incoming ? 'Purchase price' : 'Sale price'} {formatCurrency(p.priceCents, settings?.currency)} · Deposit{' '}
                        {formatCurrency(p.depositCents, settings?.currency)}
                      </div>
                      <div className="text-sm font-extrabold mt-0.5">
                        {p.depositCents > p.priceCents ? (
                          <span className="text-emerald-700">Credit: {formatCurrency(p.depositCents - p.priceCents, settings?.currency)}</span>
                        ) : p.paidInFull || p.priceCents > 0 && p.balanceDueCents === 0 ? (
                          <span className="text-emerald-700">{p.priceCents ? 'Paid in full' : 'No payment entered'}</span>
                        ) : (
                          <span className="text-amber-700">
                            {p.priceCents === 0 ? 'No price set' : `${incoming ? 'You owe' : 'Buyer owes'} ${formatCurrency(p.balanceDueCents, settings?.currency)}`}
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
                          disabled={updatingPickup !== null}
                          checked={p.pedigreeReady}
                          onChange={(e) => updatePickup(p.id, { pedigreeReady: e.target.checked })}
                          className="accent-[#1B4332]"
                        />
                        Pedigree Ready
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={updatingPickup !== null}
                          checked={p.tattooChecked}
                          onChange={(e) => updatePickup(p.id, { tattooChecked: e.target.checked })}
                          className="accent-[#1B4332]"
                        />
                        Tattoo Verified
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={updatingPickup !== null}
                          checked={p.carrierReady}
                          onChange={(e) => updatePickup(p.id, { carrierReady: e.target.checked })}
                          className="accent-[#1B4332]"
                        />
                        Carrier &amp; Feed Bag Ready
                      </label>
                    </div>

                    <div className="no-print flex flex-wrap items-center gap-2">
                      {p.rabbitId && !incoming && p.status !== 'cancelled' && (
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
                          <ArrowRightLeft className="w-3.5 h-3.5" /> Transfer pedigree
                        </button>
                      )}
                      {!isDone && (
                        <button
                          disabled={updatingPickup !== null}
                          onClick={() => updatePickup(p.id, { completeAndRecordSale: true })}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> {incoming ? 'Complete & record purchase' : 'Complete & record sale'}
                        </button>
                      )}
                      <button
                        onClick={() => openEditPickup(p)}
                        className="p-1.5 rounded-lg text-stone-400 hover:text-[#1B4332] hover:bg-stone-100 cursor-pointer"
                        aria-label="Edit handoff" title="Edit handoff"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <HandoffRemovalAction pickupId={p.id} onRemoved={(cancelled) => {
                        if (cancelled) setHandoffFilter('history');
                        void loadAll();
                      }} />
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: MY ROUTES */}
      {tab === 'routes' && transportLoaded && !loading && (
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
            managedRouteGroups.map(({ key, label, empty }) => (
              <section key={key} aria-labelledby={`managed-routes-${key}`} className="space-y-3">
                <h2 id={`managed-routes-${key}`} className="text-base font-bold text-[#1C241E]">
                  {label} ({managedRoutes[key].length})
                </h2>
                {managedRoutes[key].length === 0 && <p className="text-sm text-stone-600">{empty}</p>}
                {managedRoutes[key].map((rt) => {
              const openSpots = Math.max(0, rt.totalSpots - rt.bookedSpots);
              return (
                <div key={rt.id} className="print-break-inside-avoid bg-white rounded-2xl border border-[#E5E2D8] overflow-hidden">
                  {rt.mapImageUrl && !rt.mapImageUrl.endsWith('.svg') ? (
                    <a
                      href={apiUrl(rt.mapImageUrl)}
                      target="_blank"
                      rel="noreferrer"
                      className="block border-b border-[#E5E2D8] bg-stone-100"
                    >
                      <img
                        src={apiUrl(rt.mapImageUrl)}
                        alt={`${rt.title} route map`}
                        className="w-full max-h-56 object-cover"
                      />
                    </a>
                  ) : (
                    <div className="border-b border-[#E5E2D8]">
                      <RouteLoopMap
                        title={rt.title}
                        origin={rt.origin}
                        originLat={rt.originLat}
                        originLon={rt.originLon}
                        destination={rt.destination}
                        destinationLat={rt.destinationLat}
                        destinationLon={rt.destinationLon}
                        stops={rt.stops}
                        heightClass="h-56"
                      />
                    </div>
                  )}
                  <div className="p-5 space-y-4">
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
                        <span>Departs: <strong>{departureLabel(rt)}</strong></span>
                        {rt.returnDate && <span>Returns: <strong>{rt.returnDate}</strong></span>}
                        {rt.feePerHoleCents ? (
                          <span className="inline-flex items-center gap-0.5 text-emerald-700 font-semibold">
                            <DollarSign className="w-3 h-3" />
                            {formatCurrency(rt.feePerHoleCents, settings?.currency)} / space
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
                      {rt.bookedSpots < rt.totalSpots && ['planned', 'open', 'in_transit'].includes(rt.status) && (
                        <button type="button" onClick={() => openNewPickup({ routeId: rt.id })} className="workspace-button">
                          <Plus size={15} /> Add handoff
                        </button>
                      )}
                      <button
                        type="button"
                        data-route-hub-return={rt.id}
                        onClick={() => { setHubError(''); void openRouteHub(rt.id, 'riders'); }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B4332] text-white text-xs font-bold hover:bg-[#2D6A4F] cursor-pointer"
                      >
                        <Megaphone className="w-3.5 h-3.5" /> Requests &amp; updates ({rt.reservationsCount || 0})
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
                        type="button"
                        aria-label={`Remove route ${rt.title}`}
                        onClick={() => void openRouteRemoval(rt)}
                        className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <RouteItinerary stops={deliveryItinerary(rt)} departure={departureLabel(rt)} notes={rt.notes} />

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600 pt-1 border-t border-stone-100">
                    <div>
                      Carrier spaces: <strong>{rt.bookedSpots}/{rt.totalSpots}</strong> booked ({openSpots} open) •{' '}
                      <strong>{rt.reservationsCount || 0}</strong> rider reservations
                    </div>
                    {rt.notes && <div className="italic text-stone-500">{rt.notes}</div>}
                  </div>
                  </div>
                </div>
              );
                })}
              </section>
            ))
          )}
        </div>
      )}

      {/* TAB 2B: TRANSPORTER DASHBOARD */}
      {tab === 'dash' && transportLoaded && !loading && (() => {
        const activeRouteIds = new Set(activeMyRoutes.map((route) => route.id));
        const pendingRequests = dashReservations.filter(requiresDriverDecision);
        const buyerDecisions = myBuyerRequests.filter((r) => r.workflowStage === 'buyer_confirm_dropoff').length;
        const sellerDecisions = breederRequests.filter((r) => r.status === 'pending' && r.sellerApproval === 'pending').length;
        const approvedManifest = dashReservations.filter((r) => r.status === 'approved' && activeRouteIds.has(r.routeId));
        const openRabbitTotal = activeMyRoutes.reduce((sum, rt) => {
          const hasSplit = (rt.rabbitSpots || 0) > 0 || (rt.cavySpots || 0) > 0;
          if (rt.acceptedSpecies === 'cavies') return sum;
          return sum + (hasSplit ? Math.max(0, (rt.rabbitSpots || 0) - (rt.bookedRabbitSpots || 0)) : Math.max(0, rt.totalSpots - rt.bookedSpots));
        }, 0);
        const openCavyTotal = activeMyRoutes.reduce((sum, rt) => {
          const hasSplit = (rt.rabbitSpots || 0) > 0 || (rt.cavySpots || 0) > 0;
          if (rt.acceptedSpecies === 'rabbits') return sum;
          return sum + (hasSplit ? Math.max(0, (rt.cavySpots || 0) - (rt.bookedCavySpots || 0)) : 0);
        }, 0);

        return (
          <div className="space-y-6">
            <TransportWorkSummary routes={myRoutes} driverRequests={dashRequestError ? null : pendingRequests.length}
              buyerDecisions={buyerDecisions} sellerDecisions={sellerDecisions} />
            {/* Quick KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white rounded-2xl border border-[#E5E2D8] p-4">
                <div className="text-[11px] font-bold uppercase tracking-wide text-stone-500">Active Routes</div>
                <div className="text-2xl font-extrabold text-[#1C241E] mt-1">{activeMyRoutes.length}</div>
                <div className="text-[11px] text-stone-500 mt-0.5">Currently open or in transit</div>
              </div>
              <div className={`rounded-2xl border p-4 ${pendingRequests.length > 0 ? 'bg-amber-50 border-amber-300' : 'bg-white border-[#E5E2D8]'}`}>
                <div className="text-[11px] font-bold uppercase tracking-wide text-amber-900">Pending Requests</div>
                <div className="text-2xl font-extrabold text-amber-950 mt-1">{dashRequestError ? '—' : pendingRequests.length}</div>
                <div className="text-[11px] text-amber-800 mt-0.5">Waiting for your Accept / Deny</div>
              </div>
              <div className="bg-[#EDF6F0] rounded-2xl border border-[#B7E4C7] p-4">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#1B4332]">Confirmed Pickups</div>
                <div className="text-2xl font-extrabold text-[#1B4332] mt-1">{dashRequestError ? '—' : approvedManifest.length}</div>
                <div className="text-[11px] text-[#2D6A4F] mt-0.5">Ready on your pickup/drop-off list</div>
              </div>
              <div className="bg-white rounded-2xl border border-[#E5E2D8] p-4">
                <div className="text-[11px] font-bold uppercase tracking-wide text-stone-500">Open Holes Left</div>
                <div className="text-lg font-extrabold text-[#1C241E] mt-1">
                  🐇 {openRabbitTotal} • 🐹 {openCavyTotal}
                </div>
                <div className="text-[11px] text-stone-500 mt-0.5">Across your active routes</div>
              </div>
            </div>

            {/* Buyer's Own Transport Requests (shows stage + Transporter Drop-Off Tweak Approval!) */}
            {myBuyerRequests.length === 0 ? (
              <div id="buyer-transport-requests" className="scroll-mt-20 bg-white rounded-2xl border border-blue-200 p-4">
                <h2 className="font-bold text-sm text-[#1C241E]">My Transport Requests</h2>
                <p className="text-sm text-stone-600">
                  {buyerRequestError ? 'Your requests could not be loaded.' : 'You have not requested transport yet.'}
                </p>
                {buyerRequestError ? (
                  <button type="button" className="workspace-button mt-2" onClick={() => void loadAll()}>Retry</button>
                ) : (
                  <Link to="/deliveries?tab=trains" className="text-sm font-semibold underline text-[#1B4332]">Browse available routes</Link>
                )}
              </div>
            ) : (
              <div id="buyer-transport-requests" className="scroll-mt-20 bg-white rounded-2xl border border-blue-200 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-blue-200 bg-blue-50/70">
                  <h2 className="font-bold text-sm text-blue-950">
                    My Transport Requests ({myBuyerRequests.filter((r) => r.workflowStage === 'buyer_confirm_dropoff').length > 0
                      ? `${myBuyerRequests.filter((r) => r.workflowStage === 'buyer_confirm_dropoff').length} Drop-Off Tweak Needs Your Approval`
                      : `${myBuyerRequests.length} Total`})
                  </h2>
                  <p className="text-[11px] text-blue-800">
                    Track your transport requests from Seller → Transporter → Confirmed.
                  </p>
                </div>
                <div className="divide-y divide-stone-100">
                  {myBuyerRequests.map((r) => {
                    const cleanDropoff = r.stopCity.replace(/^Custom stop request:\s*/i, '');
                    const cleanPickup = (r.pickupCity || '').replace(/^Custom stop request:\s*/i, '');
                    const stageLabel =
                      r.workflowStage === 'seller_review'
                        ? 'Step 1: Waiting on Seller'
                        : r.workflowStage === 'transporter_review'
                          ? 'Step 2: Sent to Transporter'
                          : r.workflowStage === 'buyer_confirm_dropoff'
                            ? 'Action Needed: Approve Tweaked Drop-Off'
                            : r.status === 'approved'
                              ? '✓ Confirmed'
                              : r.status === 'declined'
                                ? '✕ Denied'
                                : 'Cancelled';
                    return (
                      <div key={r.id} className="p-4 min-w-0 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#FAF9F5] [overflow-wrap:anywhere]">
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 [&>span]:min-w-0 [&>span]:max-w-full">
                            <span className="font-bold text-sm text-[#1C241E]">
                              {r.routeTitle} ({r.routeDepartureDate})
                            </span>
                            <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                              r.workflowStage === 'buyer_confirm_dropoff'
                                ? 'bg-amber-200 text-amber-950'
                                : r.status === 'approved'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : r.status === 'declined'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-blue-100 text-blue-800'
                            }`}>
                              {stageLabel}
                            </span>
                            <span className="text-[11px] font-semibold text-stone-600">
                              {r.species === 'cavy' ? '🐹' : '🐇'} {r.rabbitSummary || 'Animal'}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs [&>span]:min-w-0 [&>span]:max-w-full">
                            <span className="px-2 py-0.5 rounded-md bg-stone-100 font-semibold text-stone-700">
                              Pickup: {cleanPickup || r.routeOrigin}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 text-stone-400" />
                            <span className="px-2 py-0.5 rounded-md bg-blue-50 font-semibold text-blue-900">
                              Drop-off: {cleanDropoff}
                            </span>
                          </div>
                          {r.workflowStage === 'buyer_confirm_dropoff' && r.proposedDropoffCity && (
                            <div className="rounded-xl bg-amber-50 border border-amber-300 px-3 py-2 text-xs text-amber-950">
                              <strong>Transporter suggested a drop-off near you:</strong>{' '}
                              <span className="font-extrabold underline">{r.proposedDropoffCity}</span>
                            </div>
                          )}
                          {r.status === 'declined' && r.declineReason && (
                            <div className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                              <strong>Denied by {r.declinedBy === 'driver' ? 'Transporter' : r.declinedBy === 'seller' ? 'Seller' : 'Buyer'}:</strong> &ldquo;{r.declineReason}&rdquo;
                            </div>
                          )}
                          <ReservationDecisionTimeline reservationId={r.id} revision={JSON.stringify([r.status, r.workflowStage, r.pickupCity, r.proposedDropoffCity, r.declineReason])} />
                        </div>
                        {r.workflowStage === 'buyer_confirm_dropoff' && (
                          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 lg:shrink-0">
                            <button
                              type="button"
                              onClick={() => handleReservationStatus(r.id, 'approved', { action: 'approve_dropoff' })}
                              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                            >
                              ✓ Approve New Drop-Off
                            </button>
                            <button
                              type="button"
                              onClick={() => openDenyModal(r.id, `Tweaked drop-off: ${r.proposedDropoffCity}`)}
                              className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                            >
                              ✕ Decline
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {breederRequestState !== 'ready' && (
              <section className="rounded-2xl border border-indigo-200 bg-white p-4" aria-label="Seller transport request status">
                {breederRequestState === 'error' ? (
                  <>
                    <p role="alert" className="text-sm text-red-800">
                      Could not load seller transport requests.{breederRequests.length > 0 ? ' Showing the last loaded requests below.' : ''}
                    </p>
                    <button type="button" className="workspace-button mt-2" onClick={() => void loadBreederRequests()}>Retry seller requests</button>
                  </>
                ) : <p role="status" className="text-sm text-stone-600">Checking seller transport requests…</p>}
              </section>
            )}
            {breederRequestState === 'ready' && breederRequests.length === 0 && (
              <p className="text-sm text-stone-600">No seller transport requests.</p>
            )}
            {breederRequests.length > 0 && (
              <div id="seller-transport-requests" className="bg-white rounded-2xl border border-indigo-200 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-indigo-200 bg-indigo-50/70">
                  <h2 className="font-bold text-sm text-indigo-950">
                    Step 1 — Seller Transport Approvals ({breederRequests.filter((r) => r.status === 'pending' && r.sellerApproval === 'pending').length} Waiting on You)
                  </h2>
                  <p className="text-[11px] text-indigo-800">
                    Set your desired pickup location near you and accept to send the final request to the transporter (or deny with a reason).
                  </p>
                </div>
                <div className="divide-y divide-stone-100">
                  {breederRequests.map((r) => {
                    const cleanDropoff = r.stopCity.replace(/^Custom stop request:\s*/i, '');
                    const cleanPickup = (r.pickupCity || '').replace(/^Custom stop request:\s*/i, '');
                    const pickupDraft = sellerPickupEdits[r.id] ?? (cleanPickup || r.routeOrigin);
                    const isWaitingOnSeller = r.status === 'pending' && r.sellerApproval === 'pending';
                    return (
                      <div key={r.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#FAF9F5]">
                        <div className="space-y-2 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-sm text-[#1C241E]">
                              Buyer: {r.requesterRabbitryName || r.requesterOwnerName || 'Member'}
                            </span>
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#EDF6F0] text-[#1B4332]">
                              {r.species === 'cavy' ? '🐹' : '🐇'} {r.rabbitSummary || 'Animal'}
                            </span>
                            <span className="text-[11px] text-stone-500">
                              Transporter: <strong className="text-stone-700">{r.driverRabbitryName || 'Route Driver'}</strong> • {r.routeTitle} ({r.routeDepartureDate})
                            </span>
                          </div>
                          {isWaitingOnSeller ? (
                            <div className="grid sm:grid-cols-2 gap-2.5 bg-indigo-50/50 border border-indigo-200 rounded-xl p-2.5">
                              <div>
                                <label className="block text-[10px] font-bold uppercase text-indigo-900 mb-1">
                                  Your Desired Pickup Location (near you)
                                </label>
                                <input
                                  value={pickupDraft}
                                  onChange={(e) => setSellerPickupEdits((prev) => ({ ...prev, [r.id]: e.target.value }))}
                                  placeholder="Enter pickup city / meeting spot near you..."
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-indigo-300 bg-white text-xs font-semibold text-[#1C241E]"
                                />
                              </div>
                              <div>
                                <div className="text-[10px] font-bold uppercase text-stone-500 mb-1">Buyer&apos;s Desired Drop-Off</div>
                                <div className="px-2.5 py-1.5 rounded-lg bg-white border border-stone-200 text-xs font-semibold text-stone-800">
                                  {cleanDropoff}
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="px-2 py-0.5 rounded-md bg-stone-100 font-semibold text-stone-700">
                                Pickup: {cleanPickup || r.routeOrigin}
                              </span>
                              <ArrowRight className="w-3.5 h-3.5 text-stone-400" />
                              <span className="px-2 py-0.5 rounded-md bg-blue-50 font-semibold text-blue-900">
                                Drop-off: {cleanDropoff}
                              </span>
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className={`px-2 py-0.5 rounded-full font-bold ${
                              r.sellerApproval === 'approved' ? 'bg-emerald-100 text-emerald-800' : r.sellerApproval === 'declined' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'
                            }`}>
                              Seller (You): {r.sellerApproval === 'approved' ? '✓ Sent to Transporter' : r.sellerApproval === 'declined' ? '✕ Denied' : '⏳ Pending'}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full font-bold ${
                              r.driverApproval === 'approved' ? 'bg-emerald-100 text-emerald-800' : r.driverApproval === 'declined' ? 'bg-rose-100 text-rose-800' : 'bg-stone-100 text-stone-700'
                            }`}>
                              Transporter: {r.driverApproval === 'approved' ? '✓ Confirmed' : r.driverApproval === 'declined' ? '✕ Denied' : r.workflowStage === 'buyer_confirm_dropoff' ? '📍 Tweaked Drop-Off' : '⏳ Waiting'}
                            </span>
                          </div>
                          {r.status === 'declined' && r.declineReason && (
                            <div className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                              <strong>Denied by {r.declinedBy === 'driver' ? 'Transporter' : r.declinedBy === 'seller' ? 'Seller' : 'Buyer'}:</strong> &ldquo;{r.declineReason}&rdquo;
                            </div>
                          )}
                          <ReservationDecisionTimeline reservationId={r.id} revision={JSON.stringify([r.status, r.workflowStage, r.pickupCity, r.proposedDropoffCity, r.declineReason])} />
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {isWaitingOnSeller && (
                            <button
                              type="button"
                              onClick={() => handleReservationStatus(r.id, 'approved', { pickupCity: pickupDraft.trim() || cleanPickup })}
                              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                            >
                              ✓ Accept &amp; Send to Transporter
                            </button>
                          )}
                          {r.status !== 'declined' && r.status !== 'approved' && (
                            <button
                              type="button"
                              onClick={() => openDenyModal(r.id, `${r.requesterRabbitryName || 'Buyer'} — ${r.rabbitSummary || 'Transport'}`)}
                              className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                            >
                              ✕ Deny
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <>
                {dashReservations.length > 0 && (
                  <details className="space-y-3 rounded-2xl border border-[#E5E2D8] bg-white p-4">
                    <summary className="cursor-pointer font-bold">Driver reservation history</summary>
                    <ul className="space-y-2">
                      {dashReservations.map((r) => (
                        <li key={r.id} className="space-y-1">
                          <p className="break-words text-sm font-semibold">{r.routeTitle} · {r.requesterRabbitryName || 'Buyer'} · {r.rabbitSummary || 'Transport request'}</p>
                          <ReservationDecisionTimeline reservationId={r.id} revision={JSON.stringify([r.status, r.workflowStage, r.pickupCity, r.proposedDropoffCity, r.declineReason])} />
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {/* Incoming Requests Section */}
                <div id="driver-transport-requests" className="scroll-mt-20 bg-white rounded-2xl border border-[#E5E2D8] overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-stone-200 bg-amber-50/70 flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-bold text-sm text-[#1C241E]">
                        Incoming Hole Requests{dashRequestError ? '' : ` (${pendingRequests.length})`}
                      </h2>
                      <p className="text-[11px] text-stone-600">
                        Accept or deny each request — buyers can message you directly in chat.
                      </p>
                    </div>
                  </div>
                  {dashRequestError ? (
                    <div className="p-4 text-sm text-stone-700">
                      <p role="alert">Incoming requests could not be loaded.</p>
                      <button type="button" className="workspace-button mt-2" onClick={() => void loadAll()}>Retry requests</button>
                    </div>
                  ) : pendingRequests.length === 0 ? (
                    <div className="p-6 text-center text-xs text-stone-500">
                      All caught up! No pending transport requests right now.
                    </div>
                  ) : (
                    <div className="divide-y divide-stone-100">
                      {pendingRequests.map((r) => {
                        const isCustomDropoff = r.stopCity.startsWith('Custom stop request:');
                        const cleanDropoff = r.stopCity.replace(/^Custom stop request:\s*/i, '');
                        const cleanPickup = (r.pickupCity || '').replace(/^Custom stop request:\s*/i, '');
                        return (
                          <div key={r.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#FAF9F5]">
                            <div className="space-y-1.5 min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-sm text-[#1C241E]">
                                  {r.requesterRabbitryName || r.requesterOwnerName || 'Buyer'}
                                </span>
                                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#EDF6F0] text-[#1B4332]">
                                  {r.species === 'cavy' ? '🐹' : '🐇'} {r.spotsRequested} {r.species === 'cavy' ? 'Cavy' : 'Rabbit'} {r.spotsRequested === 1 ? 'Hole' : 'Holes'}
                                </span>
                                <span className="text-[11px] text-stone-500 font-semibold">
                                  Route: <strong className="text-stone-700">{r.routeTitle}</strong> ({r.routeDepartureDate})
                                </span>
                              </div>
                              <div className="text-xs font-semibold text-stone-800">
                                Animal: {r.rabbitSummary || 'Not specified'}
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-100 text-stone-800 font-semibold">
                                  <MapPin className="w-3 h-3 text-[#1B4332]" />
                                  Pick up: <strong>{cleanPickup || r.routeOrigin}</strong>
                                </span>
                                <ArrowRight className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                                <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold ${isCustomDropoff ? 'bg-amber-100 text-amber-950 border border-amber-300' : 'bg-blue-50 text-blue-900'}`}>
                                  <MapPin className="w-3 h-3 shrink-0" />
                                  Drop off: <strong>{cleanDropoff}</strong>
                                  {isCustomDropoff && (
                                    <span className="ml-1 px-1.5 py-0.2 rounded bg-amber-300 text-amber-950 text-[9px] font-extrabold uppercase">
                                      Custom
                                    </span>
                                  )}
                                </span>
                              </div>
                              {r.notes && <div className="text-xs text-stone-600 italic">&ldquo;{r.notes}&rdquo;</div>}
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                <span className={`px-2 py-0.5 rounded-full font-bold ${
                                  r.driverApproval === 'approved' ? 'bg-emerald-100 text-emerald-800' : r.driverApproval === 'declined' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'
                                }`}>
                                  Transporter (You): {r.driverApproval === 'approved' ? '✓ Accepted' : r.driverApproval === 'declined' ? '✕ Denied' : '⏳ Pending'}
                                </span>
                                {r.sellerApproval && r.sellerApproval !== 'not_required' && (
                                  <span className={`px-2 py-0.5 rounded-full font-bold ${
                                    r.sellerApproval === 'approved' ? 'bg-emerald-100 text-emerald-800' : r.sellerApproval === 'declined' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'
                                  }`}>
                                    Breeder{r.sellerRabbitryName ? ` (${r.sellerRabbitryName})` : ''}: {r.sellerApproval === 'approved' ? '✓ Accepted' : r.sellerApproval === 'declined' ? '✕ Denied' : '⏳ Pending'}
                                  </span>
                                )}
                              </div>
                              {r.workflowStage === 'buyer_confirm_dropoff' && r.proposedDropoffCity && (
                                <div className="text-xs bg-amber-50 border border-amber-300 text-amber-950 rounded-lg px-2.5 py-1.5">
                                  <strong>Waiting on buyer approval</strong> for tweaked drop-off: <strong>{r.proposedDropoffCity}</strong>
                                </div>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              {r.driverApproval !== 'approved' && r.workflowStage !== 'buyer_confirm_dropoff' && (
                                <button
                                  type="button"
                                  onClick={() => handleReservationStatus(r.id, 'approved')}
                                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                                >
                                  ✓ Accept
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openTweakDropoffModal(r.id, `${r.requesterRabbitryName || 'Buyer'} — ${r.rabbitSummary || 'Transport'}`, cleanDropoff)}
                                className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer"
                              >
                                📍 Tweak Drop-Off
                              </button>
                              <button
                                type="button"
                                onClick={() => openDenyModal(r.id, `${r.requesterRabbitryName || 'Buyer'} — ${r.rabbitSummary || 'Transport'}`)}
                                className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                              >
                                ✕ Deny
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await openRouteHub(r.routeId, 'riders', {
                                      recipientId: r.requesterUserId, name: r.requesterRabbitryName || r.requesterOwnerName || 'Rider',
                                    });
                                }}
                                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer"
                              >
                                <MessageSquare className="w-3.5 h-3.5" /> Chat
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Confirmed Pickup & Drop-off Manifest */}
                <div className="bg-white rounded-2xl border border-[#E5E2D8] overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-stone-200 bg-[#EDF6F0]/70 flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-bold text-sm text-[#1C241E]">
                        Pickup &amp; Drop-off Manifest ({approvedManifest.length} Confirmed)
                      </h2>
                      <p className="text-[11px] text-stone-600">
                        Quick list of who you&apos;re picking up, which animal is riding, and where to drop off.
                      </p>
                    </div>
                  </div>
                  {approvedManifest.length === 0 ? (
                    <div className="p-6 text-center text-xs text-stone-500">
                      No accepted riders yet. Once you accept a request above, it will appear in your pickup &amp; drop-off manifest.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-stone-50 border-b border-stone-200 text-[11px] uppercase tracking-wide text-stone-500">
                          <tr>
                            <th className="px-4 py-2.5">Route &amp; Date</th>
                            <th className="px-4 py-2.5">Who / Animal</th>
                            <th className="px-4 py-2.5">Pick Up From</th>
                            <th className="px-4 py-2.5">Drop Off To</th>
                            <th className="px-4 py-2.5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100">
                          {approvedManifest.map((r) => {
                            const isCustomDropoff = r.stopCity.startsWith('Custom stop request:');
                            const cleanDropoff = r.stopCity.replace(/^Custom stop request:\s*/i, '');
                            const cleanPickup = (r.pickupCity || '').replace(/^Custom stop request:\s*/i, '');
                            return (
                              <tr key={r.id} className="hover:bg-[#FAF9F5]">
                                <td className="px-4 py-3 whitespace-nowrap">
                                  <div className="font-bold text-[#1C241E]">{r.routeTitle}</div>
                                  <div className="text-[11px] text-stone-500">{r.routeDepartureDate}</div>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="font-bold text-[#1C241E]">
                                    {r.requesterRabbitryName || r.requesterOwnerName || 'Buyer'}
                                  </div>
                                  <div className="text-[11px] text-stone-700">
                                    {r.species === 'cavy' ? '🐹' : '🐇'} {r.spotsRequested} {r.species === 'cavy' ? 'cavy' : 'rabbit'} • {r.rabbitSummary || 'Animal'}
                                  </div>
                                </td>
                                <td className="px-4 py-3 font-semibold text-stone-800">
                                  {cleanPickup || r.routeOrigin}
                                </td>
                                <td className="px-4 py-3 font-semibold text-stone-800">
                                  {cleanDropoff}
                                  {isCustomDropoff && (
                                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-200 text-amber-950 text-[9px] font-extrabold uppercase">
                                      Custom
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await openRouteHub(r.routeId, 'riders', {
                                      recipientId: r.requesterUserId, name: r.requesterRabbitryName || r.requesterOwnerName || 'Rider',
                                    });
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#EDF6F0] hover:bg-[#D8F3DC] text-[#1B4332] text-[11px] font-bold cursor-pointer"
                                  >
                                    <MessageSquare className="w-3 h-3" /> Chat
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
            </>
          </div>
        );
      })()}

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
            <button type="submit" disabled={loading || !transportLoaded || trainSearchPending} className="px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer disabled:opacity-60">
              Search Routes
            </button>
          </form>

          {trainSearchPending ? <p role="status" className="text-sm text-stone-600">Searching routes…</p> :
           trainSearchError ? <p role="alert" className="transport-error">{trainSearchError}</p> :
           !transportLoaded || loading ? null : communityRoutes.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#E5E2D8] p-12 text-center text-sm text-stone-500">
              No open public Rabbit Trains match your search yet. Plan a route and mark it Public to share open carrier spots!
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {communityRoutes.map((rt) => {
                const openSpots = Math.max(0, rt.totalSpots - rt.bookedSpots);
                return (
                  <div
                    key={rt.id}
                    className="bg-white rounded-2xl border border-[#E5E2D8] hover:border-[#1B4332] hover:shadow-md transition overflow-hidden flex flex-col"
                  >
                    {/* Big Facebook-style Route Map Picture */}
                    <div className="border-b border-[#E5E2D8] relative">
                      {rt.mapImageUrl && !rt.mapImageUrl.endsWith('.svg') ? (
                        <button
                          type="button"
                          onClick={() => setInspectingRoute(rt)}
                          className="block w-full bg-stone-100 cursor-pointer"
                        >
                          <img
                            src={apiUrl(rt.mapImageUrl)}
                            alt={`${rt.title} loop map`}
                            className="w-full h-64 sm:h-72 object-cover"
                          />
                        </button>
                      ) : (
                        <RouteLoopMap
                          title={rt.title}
                          origin={rt.origin}
                          originLat={rt.originLat}
                          originLon={rt.originLon}
                          destination={rt.destination}
                          destinationLat={rt.destinationLat}
                          destinationLon={rt.destinationLon}
                          stops={rt.stops}
                          heightClass="h-64 sm:h-72"
                        />
                      )}
                    </div>

                    <details className="border-t border-stone-100">
                      <summary className="cursor-pointer px-4 py-2 text-xs font-semibold">Show stops and handoff details</summary>
                      <RouteItinerary stops={deliveryItinerary(rt)} departure={departureLabel(rt)} notes={rt.notes} />
                    </details>
                    {/* Minimal Clean Footer: Route Name + Key Info + Click to View Stops */}
                    <button
                      type="button"
                      onClick={() => setInspectingRoute(rt)}
                      data-route-hub-return={rt.id}
                    className="p-4 text-left hover:bg-[#FAFDFB] transition cursor-pointer flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="font-bold text-base text-[#1C241E] truncate">{rt.title}</h3>
                          <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                            {(() => {
                              const hasSplit = (rt.rabbitSpots || 0) > 0 || (rt.cavySpots || 0) > 0;
                              const openR = hasSplit ? Math.max(0, (rt.rabbitSpots || 0) - (rt.bookedRabbitSpots || 0)) : openSpots;
                              const openC = hasSplit ? Math.max(0, (rt.cavySpots || 0) - (rt.bookedCavySpots || 0)) : openSpots;
                              if (rt.acceptedSpecies === 'rabbits') return `🐇 ${openR} rabbit ${openR === 1 ? 'hole' : 'holes'}`;
                              if (rt.acceptedSpecies === 'cavies') return `🐹 ${openC} cavy ${openC === 1 ? 'hole' : 'holes'}`;
                              if (hasSplit) return `🐇 ${openR} rabbit • 🐹 ${openC} cavy`;
                              return `${openSpots} open ${openSpots === 1 ? 'hole' : 'holes'}`;
                            })()}
                          </span>
                        </div>
                        <div className="text-xs text-stone-500 mt-0.5 truncate">
                          {departureLabel(rt)}
                          {rt.returnDate ? ` – ${rt.returnDate}` : ''} • {rt.driverRabbitryName}
                          {rt.feePerHoleCents ? ` • ${formatCurrency(rt.feePerHoleCents, settings?.currency)}/hole` : ''}
                        </div>
                      </div>
                      <span className="shrink-0 text-xs font-bold text-[#1B4332] inline-flex items-center gap-1">
                        View stops <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ROUTE DETAILS & STOPS MODAL (opens when clicking a route card in Browse Routes) */}
      {inspectingRoute && (() => {
        const rt = inspectingRoute;
        const openSpots = Math.max(0, rt.totalSpots - rt.bookedSpots);
        const isMine = rt.userId === user?.id;
        const hasReserved = Boolean(rt.myReservationStatus && rt.myReservationStatus !== 'cancelled');
        return (
          <TransportDialog
            title={rt.title}
            description={`Route Director: ${rt.driverRabbitryName || 'Member'} • Departs ${departureLabel(rt)}${rt.returnDate ? ` – ${rt.returnDate}` : ''}`}
            onClose={() => setInspectingRoute(null)}
          >
            <div className="p-4 sm:p-5 space-y-4">
              {rt.mapImageUrl && !rt.mapImageUrl.endsWith('.svg') ? (
                <a
                  href={apiUrl(rt.mapImageUrl)}
                  target="_blank"
                  rel="noreferrer"
                  className="block rounded-xl overflow-hidden border border-stone-200 bg-stone-50"
                >
                  <img
                    src={apiUrl(rt.mapImageUrl)}
                    alt={`${rt.title} map`}
                    className="w-full max-h-72 object-cover"
                  />
                </a>
              ) : (
                <div className="rounded-xl overflow-hidden border border-stone-200">
                  <RouteLoopMap
                    title={rt.title}
                    origin={rt.origin}
                    originLat={rt.originLat}
                    originLon={rt.originLon}
                    destination={rt.destination}
                    destinationLat={rt.destinationLat}
                    destinationLon={rt.destinationLon}
                    stops={rt.stops}
                    heightClass="h-64 sm:h-72"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-1 rounded-full bg-[#EDF6F0] text-[#1B4332] font-bold">
                    {openSpots} of {rt.totalSpots} {rt.totalSpots === 1 ? 'hole' : 'holes'} open
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-900 border border-amber-200 font-bold">
                    {(() => {
                      const hasSplit = (rt.rabbitSpots || 0) > 0 || (rt.cavySpots || 0) > 0;
                      const openR = hasSplit ? Math.max(0, (rt.rabbitSpots || 0) - (rt.bookedRabbitSpots || 0)) : openSpots;
                      const openC = hasSplit ? Math.max(0, (rt.cavySpots || 0) - (rt.bookedCavySpots || 0)) : openSpots;
                      if (rt.acceptedSpecies === 'rabbits') return `🐇 ${openR}/${rt.rabbitSpots || rt.totalSpots} Rabbit Holes Open`;
                      if (rt.acceptedSpecies === 'cavies') return `🐹 ${openC}/${rt.cavySpots || rt.totalSpots} Cavy Holes Open`;
                      if (hasSplit) return `🐇 ${openR}/${rt.rabbitSpots || 0} Rabbit Holes • 🐹 ${openC}/${rt.cavySpots || 0} Cavy Holes`;
                      return '🐇🐹 Rabbits & Cavies';
                    })()}
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-stone-100 text-stone-700 font-bold">
                    {rt.feePerHoleCents ? `${formatCurrency(rt.feePerHoleCents, settings?.currency)} / hole` : 'Free / Show Meetup'}
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-purple-100 text-purple-800 font-bold">
                    {(rt.maxDetourMiles ?? 25) > 0
                      ? `±${rt.maxDetourMiles ?? 25} mi off-route detour`
                      : 'On-route stops only'}
                  </span>
                </div>
                <Link
                  to={`/r/${rt.driverSlug}`}
                  className="font-bold text-[#1B4332] hover:underline"
                >
                  View {rt.driverRabbitryName} →
                </Link>
              </div>

              <div className="text-sm font-bold text-[#1C241E]">
                {rt.origin} → {rt.destination}
              </div>

              <RouteItinerary stops={deliveryItinerary(rt)} departure={departureLabel(rt)} notes={rt.notes} />

              {rt.notes && (
                <div className="text-xs text-stone-600 bg-stone-50 rounded-xl p-3 border border-stone-200">
                  {rt.notes}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-200">
                <Link
                  to={`/routes/${rt.id}`}
                  onClick={() => setInspectingRoute(null)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#EDF6F0] hover:bg-[#D8F3DC] border border-[#B7E4C7] text-[#1B4332] text-xs font-bold"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  For-Sale Bunnies on Route ({rt.availableRabbitsCount || 0})
                </Link>

                <div className="flex flex-wrap items-center gap-2">
                  {isMine ? (
                    <button
                      type="button"
                      onClick={() => {
                        setInspectingRoute(null);
                        setHubError('');
                        void openRouteHub(rt.id, 'riders');
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer"
                    >
                      <Megaphone className="w-3.5 h-3.5" /> Manage Route ({rt.reservationsCount || 0})
                    </button>
                  ) : hasReserved ? (
                    <button
                      type="button"
                      onClick={() => {
                        setInspectingRoute(null);
                        setHubError('');
                        void openRouteHub(rt.id, 'riders');
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" /> Route Hub ({rt.myReservationStatus})
                    </button>
                  ) : (
                    <>
                      <Link
                        to={`/community?tab=messages&message=${encodeURIComponent(rt.userId)}&draft=${encodeURIComponent(`Hi! I saw your route "${rt.title}" (${departureLabel(rt)}) and wanted to ask about scheduling a hole.`)}`}
                        onClick={() => setInspectingRoute(null)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-semibold"
                      >
                        <MessageSquare className="w-3.5 h-3.5" /> Message Director
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setInspectingRoute(null);
                          openReservation(rt);
                        }}
                        disabled={rt.bookedSpots >= rt.totalSpots}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        <Plus className="w-3.5 h-3.5" /> {rt.bookedSpots >= rt.totalSpots ? 'Route full' : 'Request a Hole / Stop'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </TransportDialog>
        );
      })()}

      {routeRemoval && (
        <TransportDialog title="Remove route" description={routeRemoval.route.title} onClose={closeRouteRemoval}>
          <div className="transport-form">
            {routeRemoval.loading && <p role="status">Checking reservations and handoffs…</p>}
            {routeRemoval.error && <p role="alert" className="transport-error">{routeRemoval.error}</p>}
            {routeRemoval.preview && (
              <>
                <p><strong>{routeRemoval.preview.activeReservations}</strong> active {routeRemoval.preview.activeReservations === 1 ? 'reservation' : 'reservations'} · <strong>{routeRemoval.preview.activeHandoffs}</strong> active {routeRemoval.preview.activeHandoffs === 1 ? 'handoff' : 'handoffs'}</p>
                {routeRemoval.preview.canDelete ? <p>This permanently removes the route. Its share link will stop working.</p>
                  : routeRemoval.preview.activeHandoffs > 0
                    ? <p>Reschedule or cancel active handoffs before closing this route. This action will not change any handoffs.</p>
                    : <p>Closing makes the route private and keeps its history. {routeRemoval.preview.activeReservations > 0 && 'Active reservations will be cancelled and affected riders and sellers notified.'}</p>}
              </>
            )}
            <div className="transport-form-actions">
              <button type="button" autoFocus disabled={removingRoute} onClick={closeRouteRemoval} className="workspace-button">Keep route</button>
              {!routeRemoval.loading && !routeRemoval.preview && !removingRoute && (
                <button type="button" onClick={() => void openRouteRemoval(routeRemoval.route)} className="workspace-button">Refresh counts</button>
              )}
              {routeRemoval.preview && !routeRemoval.preview.canDelete && (
                <button type="button" disabled={removingRoute} onClick={() => {
                  closeRouteRemoval();
                  openEditRoute(routeRemoval.route);
                }} className="workspace-button">Edit or reschedule route</button>
              )}
              {routeRemoval.preview && routeRemoval.preview.activeHandoffs > 0 && (
                <button type="button" onClick={() => {
                  closeRouteRemoval();
                  setSearchParams({ tab: 'pickups' });
                }} className="workspace-button">Review handoffs</button>
              )}
              {routeRemoval.preview && routeRemoval.preview.activeHandoffs === 0 && (
                <button type="button" disabled={removingRoute} onClick={() => void removeRoute()} className="workspace-button">
                  {removingRoute ? 'Working…' : routeRemoval.preview.canDelete ? 'Delete route'
                    : routeRemoval.preview.activeReservations ? 'Cancel reservations and close route' : 'Close route and keep history'}
                </button>
              )}
            </div>
          </div>
        </TransportDialog>
      )}

      {reservingRoute && (
        <TransportDialog
          title="Request a Hole / Custom Stop"
          description={`${reservingRoute.title} • Departs ${departureLabel(reservingRoute)}`}
          onClose={() => {
            setReservingRoute(null);
            setPickupLocked(false);
            setReserveSellerUserId(null);
            setReserveRabbitId(null);
            setCustomStopText('');
          }}
        >
          <form onSubmit={handleReserveSpot} className="transport-form">
            {reservingRoute.mapImageUrl && !reservingRoute.mapImageUrl.endsWith('.svg') ? (
              <a
                href={apiUrl(reservingRoute.mapImageUrl)}
                target="_blank"
                rel="noreferrer"
                className="block rounded-xl overflow-hidden border border-stone-200 bg-stone-50"
                title="Click to open full map"
              >
                <img
                  src={apiUrl(reservingRoute.mapImageUrl)}
                  alt={`${reservingRoute.title} route map`}
                  className="w-full max-h-48 object-cover"
                />
              </a>
            ) : (
              <div className="rounded-xl overflow-hidden border border-stone-200">
                <RouteLoopMap
                  title={reservingRoute.title}
                  origin={reservingRoute.origin}
                  originLat={reservingRoute.originLat}
                  originLon={reservingRoute.originLon}
                  destination={reservingRoute.destination}
                  destinationLat={reservingRoute.destinationLat}
                  destinationLon={reservingRoute.destinationLon}
                  stops={reservingRoute.stops}
                  heightClass="h-52"
                />
              </div>
            )}
            <RouteItinerary stops={deliveryItinerary(reservingRoute)} departure={departureLabel(reservingRoute)} notes={reservingRoute.notes} />
            <div className="transport-fields transport-stop-fields">
              <label>
                <span>Driver pickup {pickupLocked && '(optional tweak)'}</span>
                <small>
                  {reserveSellerUserId
                    ? 'Pre-filled near the seller — you can tweak this pickup spot if wanted. The seller will confirm their desired pickup near them first.'
                    : 'Choose a listed stop or tweak the pickup spot if needed.'}
                </small>
                <select required value={reserveCities.includes(reserveForm.pickupCity) || reserveForm.pickupCity === '__custom__' || !reserveForm.pickupCity ? reserveForm.pickupCity : '__custom__'} onChange={(event) => {
                  const val = event.target.value;
                  if (val === '__custom__') {
                    setCustomPickupText(reserveForm.pickupCity === '__custom__' ? customPickupText : reserveForm.pickupCity);
                  }
                  setReserveForm({ ...reserveForm, pickupCity: val });
                  setReserveError('');
                }}>
                  <option value="">Choose pickup stop</option>
                  {reserveCities.map((city) => <option key={city} value={city}>{reservationStopLabel(reservingRoute, city)}</option>)}
                  <option value="__custom__">+ Tweak pickup location...</option>
                </select>
                {(reserveForm.pickupCity === '__custom__' || (reserveForm.pickupCity && !reserveCities.includes(reserveForm.pickupCity))) && (
                  <input
                    required
                    value={reserveForm.pickupCity === '__custom__' ? customPickupText : reserveForm.pickupCity}
                    onChange={(e) => {
                      if (reserveForm.pickupCity === '__custom__') {
                        setCustomPickupText(e.target.value);
                      } else {
                        setReserveForm({ ...reserveForm, pickupCity: e.target.value });
                      }
                    }}
                    placeholder="Enter tweaked pickup city or meeting spot..."
                    className="mt-2"
                  />
                )}
              </label>
              <label>
                <span>Driver drop-off</span>
                <small>
                  Choose a listed stop or request a drop-off anywhere
                  {(reservingRoute.maxDetourMiles ?? 25) > 0
                    ? ` (transporter detours up to ${reservingRoute.maxDetourMiles ?? 25} mi off-route).`
                    : ' (transporter prefers on-route stops).'}
                </small>
                <select required value={reserveForm.stopCity} onChange={(event) => {
                  setReserveForm({ ...reserveForm, stopCity: event.target.value });
                  setReserveError('');
                }}>
                  <option value="">Choose drop-off stop</option>
                  {reserveCities.map((city) => <option key={city} value={city}>{reservationStopLabel(reservingRoute, city)}</option>)}
                  <option value="__custom__">+ Request a custom drop-off anywhere...</option>
                </select>
                {reserveForm.stopCity === '__custom__' && (
                  <input
                    required
                    value={customStopText}
                    onChange={(e) => setCustomStopText(e.target.value)}
                    placeholder="Enter city, highway exit, or meeting spot..."
                    className="mt-2"
                  />
                )}
              </label>
            </div>
            {/* Non-interchangeable Rabbit vs Cavy Hole Picker */}
            {(() => {
              const hasSplit = (reservingRoute.rabbitSpots || 0) > 0 || (reservingRoute.cavySpots || 0) > 0;
              const openR =
                reservingRoute.acceptedSpecies === 'cavies'
                  ? 0
                  : hasSplit
                    ? Math.max(0, (reservingRoute.rabbitSpots || 0) - (reservingRoute.bookedRabbitSpots || 0))
                    : Math.max(0, reservingRoute.totalSpots - reservingRoute.bookedSpots);
              const openC =
                reservingRoute.acceptedSpecies === 'rabbits'
                  ? 0
                  : hasSplit
                    ? Math.max(0, (reservingRoute.cavySpots || 0) - (reservingRoute.bookedCavySpots || 0))
                    : Math.max(0, reservingRoute.totalSpots - reservingRoute.bookedSpots);
              const maxForSpecies = reserveForm.species === 'cavy' ? openC : openR;
              return (
                <>
                  <div className="space-y-1.5">
                    <span className="block text-xs font-bold text-stone-700">
                      Carrier Cage Type * <small className="font-normal text-stone-500">(rabbit &amp; cavy holes are separate)</small>
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={openR <= 0}
                        onClick={() => setReserveForm((f) => ({ ...f, species: 'rabbit', spotsRequested: Math.min(f.spotsRequested, Math.max(1, openR)) }))}
                        className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer transition disabled:opacity-45 disabled:cursor-not-allowed ${
                          reserveForm.species === 'rabbit'
                            ? 'bg-[#1B4332] text-white border-[#1B4332]'
                            : 'bg-white text-stone-700 border-stone-300'
                        }`}
                      >
                        🐇 Rabbit Hole ({openR} open)
                      </button>
                      <button
                        type="button"
                        disabled={openC <= 0}
                        onClick={() => setReserveForm((f) => ({ ...f, species: 'cavy', spotsRequested: Math.min(f.spotsRequested, Math.max(1, openC)) }))}
                        className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer transition disabled:opacity-45 disabled:cursor-not-allowed ${
                          reserveForm.species === 'cavy'
                            ? 'bg-amber-700 text-white border-amber-700'
                            : 'bg-white text-stone-700 border-stone-300'
                        }`}
                      >
                        🐹 Cavy Hole ({openC} open)
                      </button>
                    </div>
                  </div>
                  <div className="transport-fields">
                    <label>
                      <span>{reserveForm.species === 'cavy' ? 'Cavy holes' : 'Rabbit holes'}</span>
                      <input
                        type="number"
                        min="1"
                        max={Math.max(1, Math.min(20, maxForSpecies))}
                        value={reserveForm.spotsRequested}
                        onChange={(event) => setReserveForm({ ...reserveForm, spotsRequested: Number(event.target.value) })}
                        required
                      />
                    </label>
                    <label>
                      <span>Animals traveling</span>
                      <input
                        required
                        placeholder={reserveForm.species === 'cavy' ? 'e.g. 1 American Cavy' : 'e.g. 1 Mini Rex'}
                        value={reserveForm.rabbitSummary}
                        onChange={(event) => setReserveForm({ ...reserveForm, rabbitSummary: event.target.value })}
                      />
                    </label>
                  </div>
                </>
              );
            })()}
            <label><span>Notes for the driver</span>
              <textarea rows={2} placeholder="Contact details or meeting instructions" value={reserveForm.notes}
                onChange={(event) => setReserveForm({ ...reserveForm, notes: event.target.value })} />
            </label>
            <div className="p-3 rounded-xl bg-[#EDF6F0] border border-[#B7E4C7] text-xs text-[#1B4332] leading-snug">
              <strong>How this works:</strong>{' '}
              {reserveSellerUserId
                ? '1) Request goes to the rabbit seller first to set their desired pickup near them & accept → 2) Then it goes to the transporter to accept or tweak your drop-off near you → 3) If tweaked, you approve the new drop-off.'
                : 'Your request goes to the transporter, who can accept, tweak the drop-off near you for your approval, or deny with a reason.'}
            </div>
            {reserveError && <p role="alert" className="transport-error">{reserveError}</p>}
            <div className="transport-form-actions">
              <button type="button" className="workspace-button" onClick={() => setReservingRoute(null)}>Cancel</button>
              <button type="submit" className="workspace-button workspace-button-primary" disabled={savingReservation || reservationAvailability(reservingRoute, reserveForm.species) < 1}>
                {savingReservation ? 'Sending…' : 'Send Request & Open Chat'} <ArrowRight size={17} />
              </button>
            </div>
          </form>
        </TransportDialog>
      )}

      {/* MODAL: ROUTE HUB (BROADCAST ANNOUNCEMENTS + RESERVATIONS + INDIVIDUAL MESSAGING) */}
      {hubData && (
        <RouteHubDialog
          title={hubData.route.title}
          routeId={hubData.route.id}
          opener={routeHubOpener.current}
          mode={hubData.isDriver ? 'Driver view' : 'Rider view'}
          description={`${hubData.route.origin} → ${hubData.route.destination} · ${hubData.route.bookedSpots}/${hubData.route.totalSpots} spaces booked`}
          onClose={closeRouteHub}
        >
            {/* Hub Tabs */}
            <div className="px-4 sm:px-6 pt-3 pb-2 border-b border-stone-200 flex flex-wrap gap-2 bg-stone-50">
              <button
                onClick={() => setHubTab('announcements')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  hubTab === 'announcements' ? 'bg-[#1B4332] text-white' : 'bg-white border border-stone-200 text-stone-700'
                }`}
              >
                <Megaphone className="w-3.5 h-3.5" /> Announcements ({hubData.announcements.length})
              </button>
              <button
                onClick={() => setHubTab('riders')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  hubTab === 'riders' ? 'bg-[#1B4332] text-white' : 'bg-white border border-stone-200 text-stone-700'
                }`}
              >
                <Users className="w-3.5 h-3.5" />{' '}
                {hubData.isDriver
                  ? `Requests (${hubData.reservations.length})`
                  : 'My request'}
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-5">
              {hubError && <p role="alert" className="transport-error">{hubError}</p>}
              {/* Keep the composer mounted while switching between the hub tabs. */}
              {hubData.isDriver && (
                <div hidden={hubTab !== 'announcements'}>
                  <RouteAnnouncementComposer
                    key={hubData.route.id}
                    routeId={hubData.route.id}
                    routeTitle={hubData.route.title}
                    reservations={hubData.reservations}
                    onPublished={(announcement) => setHubData((current) => (
                      current?.route.id === announcement.routeId && !current.announcements.some((item) => item.id === announcement.id)
                        ? { ...current, announcements: [announcement, ...current.announcements] }
                        : current
                    ))}
                  />
                </div>
              )}
              {/* Broadcast Announcements Tab */}
              {hubTab === 'announcements' && (
                <div className="space-y-4">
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
                      hubData.reservations.map((r) => {
                        const isCustomPickup = (r.pickupCity || '').toLowerCase().startsWith('custom stop request:');
                        const isCustomDropoff = (r.stopCity || '').toLowerCase().startsWith('custom stop request:');
                        const cleanPickup = isCustomPickup ? r.pickupCity.replace(/^custom stop request:\s*/i, '') : r.pickupCity;
                        const cleanDropoff = isCustomDropoff ? r.stopCity.replace(/^custom stop request:\s*/i, '') : r.stopCity;
                        return (
                        <div
                          key={r.id}
                          className={`p-3.5 rounded-2xl border space-y-2.5 ${
                            r.status === 'pending'
                              ? 'border-amber-300 bg-amber-50/40'
                              : 'border-stone-200 bg-stone-50/70'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="text-[10px] font-bold uppercase tracking-wide text-stone-500">
                                Requested By
                              </div>
                              <div className="font-bold text-sm text-[#1C241E]">{r.requesterRabbitryName}</div>
                              <div className="text-xs text-stone-600">
                                {r.requesterOwnerName} {r.requesterPhone ? `• ${r.requesterPhone}` : ''}
                              </div>
                            </div>
                            <span
                              className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full shrink-0 ${
                                r.status === 'approved'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : r.status === 'pending'
                                    ? 'bg-amber-200 text-amber-950'
                                    : r.status === 'declined'
                                      ? 'bg-rose-100 text-rose-800'
                                      : 'bg-stone-200 text-stone-600'
                              }`}
                            >
                              {r.status === 'approved'
                                ? 'Accepted'
                                : r.status === 'declined'
                                  ? 'Denied'
                                  : r.status === 'pending'
                                    ? 'Pending — Action Needed'
                                    : r.status}
                            </span>
                          </div>

                          {/* Clear Animal & Hole Request Box */}
                          <div className="rounded-xl bg-white border border-stone-200 px-3 py-2 text-xs space-y-0.5">
                            <div className="font-bold text-[#1B4332]">
                              {r.species === 'cavy' ? '🐹' : '🐇'} {r.spotsRequested}{' '}
                              {r.species === 'cavy' ? 'Cavy' : 'Rabbit'} {r.spotsRequested === 1 ? 'Hole' : 'Holes'}
                            </div>
                            <div className="text-stone-800 font-semibold">
                              Animal(s): {r.rabbitSummary || 'Not specified'}
                            </div>
                          </div>

                          <div className="transport-request-stops">
                            {r.pickupCity ? (
                              <>
                                <div>
                                  <strong>
                                    Driver pickup{' '}
                                    {isCustomPickup && (
                                      <span className="ml-1 px-1.5 py-0.2 rounded bg-amber-200 text-amber-950 text-[9px] font-extrabold uppercase">
                                        Custom Stop
                                      </span>
                                    )}
                                  </strong>
                                  <span>{reservationStopLabel(hubData.route, cleanPickup)}</span>
                                </div>
                                <div>
                                  <strong>
                                    Driver drop-off{' '}
                                    {isCustomDropoff && (
                                      <span className="ml-1 px-1.5 py-0.2 rounded bg-amber-200 text-amber-950 text-[9px] font-extrabold uppercase">
                                        Custom Stop
                                      </span>
                                    )}
                                  </strong>
                                  <span>{reservationStopLabel(hubData.route, cleanDropoff)}</span>
                                </div>
                              </>
                            ) : (
                              <div>
                                <strong>
                                  Requested stop{' '}
                                  {isCustomDropoff && (
                                    <span className="ml-1 px-1.5 py-0.2 rounded bg-amber-200 text-amber-950 text-[9px] font-extrabold uppercase">
                                      Custom Stop
                                    </span>
                                  )}
                                </strong>
                                <span>{reservationStopLabel(hubData.route, cleanDropoff)}</span>
                              </div>
                            )}
                          </div>

                          {r.notes && <div className="text-xs text-stone-600 italic">&ldquo;{r.notes}&rdquo;</div>}

                          {/* Dual Approval Badges & Denial Reason */}
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                            <span className={`px-2 py-0.5 rounded-full font-bold ${
                              r.driverApproval === 'approved' ? 'bg-emerald-100 text-emerald-800' : r.driverApproval === 'declined' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'
                            }`}>
                              Transporter: {r.driverApproval === 'approved' ? '✓ Accepted' : r.driverApproval === 'declined' ? '✕ Denied' : '⏳ Pending'}
                            </span>
                            {r.sellerApproval && r.sellerApproval !== 'not_required' && (
                              <span className={`px-2 py-0.5 rounded-full font-bold ${
                                r.sellerApproval === 'approved' ? 'bg-emerald-100 text-emerald-800' : r.sellerApproval === 'declined' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'
                              }`}>
                                Breeder{r.sellerRabbitryName ? ` (${r.sellerRabbitryName})` : ''}: {r.sellerApproval === 'approved' ? '✓ Accepted' : r.sellerApproval === 'declined' ? '✕ Denied' : '⏳ Pending'}
                              </span>
                            )}
                          </div>
                          {r.status === 'declined' && r.declineReason && (
                            <div className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                              <strong>Denied by {r.declinedBy === 'driver' ? 'Transporter' : 'Breeder'}:</strong> &ldquo;{r.declineReason}&rdquo;
                            </div>
                          )}

                          {r.workflowStage === 'buyer_confirm_dropoff' && r.proposedDropoffCity && (
                            <div className="text-xs bg-amber-50 border border-amber-300 text-amber-950 rounded-lg px-2.5 py-2 space-y-1.5">
                              <div>
                                <strong>Transporter proposed a tweaked drop-off:</strong> <strong>{r.proposedDropoffCity}</strong>
                              </div>
                              {!hubData.isDriver && r.requesterUserId === user?.id && (
                                <div className="flex flex-wrap gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleReservationStatus(r.id, 'approved', { action: 'approve_dropoff' })}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                                  >
                                    ✓ Approve New Drop-Off
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openDenyModal(r.id, `Tweaked drop-off: ${r.proposedDropoffCity}`)}
                                    className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer"
                                  >
                                    ✕ Decline
                                  </button>
                                </div>
                              )}
                            </div>
                          )}

                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {hubData.isDriver ? (
                              <>
                                {r.driverApproval !== 'approved' && r.status !== 'declined' && r.workflowStage !== 'buyer_confirm_dropoff' && (
                                  <button
                                    onClick={() => handleReservationStatus(r.id, 'approved')}
                                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                                  >
                                    ✓ Accept
                                  </button>
                                )}
                                {r.status !== 'declined' && r.status !== 'approved' && (
                                  <button
                                    type="button"
                                    onClick={() => openTweakDropoffModal(r.id, `${r.requesterRabbitryName || 'Buyer'} — ${r.rabbitSummary || 'Transport'}`, cleanDropoff)}
                                    className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer"
                                  >
                                    📍 Tweak Drop-Off
                                  </button>
                                )}
                                {r.status !== 'declined' && (
                                  <button
                                    onClick={() => openDenyModal(r.id, `${r.requesterRabbitryName || 'Buyer'} — ${r.rabbitSummary || 'Transport'}`)}
                                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                                  >
                                    ✕ Deny
                                  </button>
                                )}
                                <button
                                  type="button"
                                  aria-label={`Message Rider: ${r.requesterRabbitryName || r.requesterOwnerName || 'Rider'}`}
                                  onClick={() => void loadInlineChat(hubData.route.id, r.requesterUserId, r.requesterRabbitryName || r.requesterOwnerName || 'Rider')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1B4332] text-white text-xs font-bold cursor-pointer"
                                >
                                  <MessageSquare className="w-3.5 h-3.5" /> Message Rider
                                </button>
                              </>
                            ) : (
                              <>
                                {r.status === 'approved' && r.pickupCity && (
                                  <button type="button" className="workspace-button" onClick={() => {
                                    const route = hubData.route;
                                    const dropOffStops = route.stops.filter((stop) => stop.city === r.stopCity);
                                    const stop = dropOffStops.length === 1 ? dropOffStops[0] : undefined;
                                    const orderedCities = [route.origin, ...route.stops.map((waypoint) => waypoint.city), route.destination];
                                    const returnDate = orderedCities.indexOf(r.pickupCity) > orderedCities.lastIndexOf(r.stopCity) ? route.returnDate : null;
                                    const [date, time] = stop?.eta.includes('T') ? stop.eta.split('T') : ['', stop?.eta || ''];
                                    openNewPickup({
                                      contactName: route.driverRabbitryName || route.driverOwnerName,
                                      pickup: {
                                        reservationId: r.id,
                                        location: stop?.meetingSpot || r.stopCity,
                                        date: returnDate || date || route.departureDate,
                                        time: returnDate ? '' : [time, stop?.timeZone].filter(Boolean).join(' '),
                                      },
                                    });
                                    closeRouteHub();
                                  }}><Calendar size={15} /> Schedule my pickup</button>
                                )}
                                <button
                                  onClick={() =>
                                    void loadInlineChat(hubData.route.id, hubData.route.userId, hubData.route.driverRabbitryName || 'Driver')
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
                        );
                      })
                    )}
                  </div>

                  {/* Inline 1-on-1 Direct Messaging Pane */}
                  <div role="region" aria-label="Route direct messaging" className="md:col-span-6 rounded-2xl border border-stone-200 flex flex-col min-h-[300px] overflow-hidden">
                    <div className="px-4 py-2.5 bg-stone-50 border-b border-stone-200 font-bold text-xs text-[#1C241E]">
                      {activeChat ? `Direct Message: ${activeChat.name}` : 'Individual Messaging'}
                    </div>
                    {activeChat ? (
                      <>
                        <div className="flex-1 p-3 space-y-2 overflow-y-auto max-h-60">
                          {chatRead?.loading ? (
                            <p role="status" className="text-sm text-stone-600">Loading this conversation…</p>
                          ) : chatRead?.error ? (
                            <div className="space-y-2">
                              <p role="alert" className="text-sm text-red-800">{chatRead.error}</p>
                              <button type="button" className="workspace-button"
                                onClick={() => void loadInlineChat(activeChat.routeId, activeChat.recipientId, activeChat.name)}>
                                Retry loading conversation
                              </button>
                            </div>
                          ) : !chatRead?.messages.length ? (
                            <div className="text-center text-xs text-stone-400 py-8">
                              Send a private message to coordinate exact hand-off details!
                            </div>
                          ) : (
                            chatRead.messages.map((m) => {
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
                        {chatWrite?.error && <p role="alert" className="px-3 text-sm text-red-800">{chatWrite.error} Your draft was kept. Try sending again.</p>}
                        <form onSubmit={handleSendInlineChat} className="p-2 border-t border-stone-200 flex gap-1.5">
                          <input
                            value={chatDraft}
                            aria-label="Private message draft"
                            disabled={chatWrite?.sending}
                            onChange={(e) => {
                              const value = e.currentTarget.value;
                              setRouteChatDrafts((previous) => ({ ...previous, [activeChat.key]: value }));
                            }}
                            placeholder="Write private message..."
                            className="flex-1 px-2.5 py-1.5 rounded-xl border border-stone-300 text-xs"
                          />
                          <button type="submit" aria-label="Send private message" disabled={chatWrite?.sending || !chatDraft.trim()}
                            className="px-3 py-1.5 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer disabled:opacity-50">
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
        </RouteHubDialog>
      )}

      {showNewPickup && (
        <TransportDialog title={editingPickupId ? 'Edit handoff' : 'Schedule handoff'}
          description="Choose who is collecting or delivering the animal." onClose={() => setShowNewPickup(false)}>
          <form onSubmit={handleCreatePickup} className="transport-form">
            <fieldset>
              <legend>Handoff type</legend>
              <div className="transport-type-grid">
                {(Object.keys(PICKUP_TYPE_META) as PickupType[]).map((type) => {
                  const { icon: Icon, color, description } = PICKUP_TYPE_META[type];
                  return (
                    <label key={type} className="transport-choice">
                      <input type="radio" name="handoff-type" value={type} checked={pickupForm.pickupType === type}
                        onChange={() => setPickupForm((draft) => ({
                          ...draft,
                          pickupType: type,
                          reservationId: type === 'incoming_pickup' ? draft.reservationId : '',
                        }))} />
                      <span className={`overview-icon ${color}`}><Icon size={16} /></span>
                      <span><strong>{HANDOFF_LABELS[type]}</strong><small>{description}</small></span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div className="transport-fields">
              <label><span>Animal record <small>Optional</small></span>
                <select value={pickupForm.rabbitId} onChange={(event) => {
                  const id = event.target.value;
                  const animal = rabbits.find((record) => record.id === id);
                  setPickupForm((form) => ({
                    ...form, rabbitId: id,
                    priceDollars: animal?.priceCents && !form.priceDollars && !isIncoming ? String(animal.priceCents / 100) : form.priceDollars,
                  }));
                }}>
                  <option value="">No linked animal</option>
                  {rabbits.map((animal) => <option key={animal.id} value={animal.id}>{animal.name}{animal.tattoo ? ` (${animal.tattoo})` : ''}</option>)}
                </select>
              </label>
              <label><span>My route <small>Optional</small></span>
                <select value={pickupForm.routeId} onChange={(event) => setPickupForm({ ...pickupForm, routeId: event.target.value })}>
                  <option value="">No linked route</option>
                  {myRoutes.map((route) => <option key={route.id} value={route.id} disabled={route.id !== pickupForm.routeId && (route.bookedSpots >= route.totalSpots || ['completed', 'cancelled'].includes(route.status))}>
                    {route.title} ({departureLabel(route)})
                  </option>)}
                </select>
              </label>
            </div>

            {contacts.length > 0 && (
              <label><span>Saved contact <small>Optional</small></span>
                <select value={pickupForm.contactId} onChange={(event) => {
                  const id = event.target.value;
                  const contact = contacts.find((item) => item.id === id);
                  setPickupForm((form) => ({ ...form, contactId: id, contactName: contact?.name || '', contactPhone: contact?.phone || '' }));
                }}>
                  <option value="">Enter contact manually</option>
                  {contacts.map((contact) => <option key={contact.id} value={contact.id}>{contact.name}</option>)}
                </select>
              </label>
            )}

            <div className="transport-fields">
              <label><span>{contactRole} name</span>
                <input required value={pickupForm.contactName} onChange={(event) => setPickupForm({ ...pickupForm, contactName: event.target.value })} />
              </label>
              <label><span>{contactRole} phone <small>Optional</small></span>
                <input type="tel" value={pickupForm.contactPhone} onChange={(event) => setPickupForm({ ...pickupForm, contactPhone: event.target.value })} />
              </label>
              <label><span>Date</span>
                <input type="date" required value={pickupForm.scheduledDate} onChange={(event) => setPickupForm({ ...pickupForm, scheduledDate: event.target.value })} />
              </label>
              <label><span>Time window <small>Optional</small></span>
                <input placeholder="e.g. 10–11 AM" value={pickupForm.timeWindow} onChange={(event) => setPickupForm({ ...pickupForm, timeWindow: event.target.value })} />
              </label>
            </div>

            <div>
              <label htmlFor="handoff-address">{PICKUP_TYPE_META[pickupForm.pickupType].location}</label>
              <VerifiedPlaceInput id="handoff-address" kind="address" value={pickupForm.location} verified={pickupLocationVerified} allowManual
                placeholder="Enter a street address or meeting spot" onChange={(result) => {
                  setPickupForm((form) => ({ ...form, location: result.value }));
                  setPickupLocationVerified(result.verified);
                }} />
            </div>

            <div className="transport-fields">
              <label><span>{isIncoming ? 'Purchase price' : 'Sale price'} <small>Optional</small></span>
                <input inputMode="decimal" value={pickupForm.priceDollars}
                  aria-invalid={Boolean(payment.priceError)} aria-describedby={`${paymentId}-price`}
                  onChange={(event) => {
                    setAllowHandoffCredit(false);
                    setPickupForm({ ...pickupForm, priceDollars: event.target.value });
                  }} />
                <small id={`${paymentId}-price`} className={payment.priceError ? 'text-red-700' : undefined}>
                  {payment.priceError || 'Leave blank if no price was agreed.'}
                </small>
              </label>
              <label><span>{isIncoming ? 'Deposit you paid' : 'Deposit received'} <small>Optional</small></span>
                <input inputMode="decimal" value={pickupForm.depositDollars}
                  aria-invalid={Boolean(payment.depositError || payment.creditError)} aria-describedby={`${paymentId}-deposit`}
                  onChange={(event) => {
                    setAllowHandoffCredit(false);
                    setPickupForm({ ...pickupForm, depositDollars: event.target.value });
                  }} />
                <small id={`${paymentId}-deposit`} className={payment.depositError || payment.creditError ? 'text-red-700' : undefined}>
                  {payment.depositError || payment.creditError || 'Leave blank if no deposit was paid.'}
                </small>
              </label>
            </div>
            {payment.creditCents > 0 && (
              <label className="flex flex-wrap items-center gap-2">
                <input type="checkbox" checked={allowHandoffCredit} onChange={(event) => setAllowHandoffCredit(event.target.checked)} />
                Record the excess {formatCurrency(payment.creditCents, settings?.currency)} as credit
              </label>
            )}
            <p role="status" className="font-semibold">
              {payment.priceError || payment.depositError ? 'Balance unavailable until the amounts are valid.'
                : payment.creditCents > 0
                  ? `Balance due: ${formatCurrency(0, settings?.currency)}. ${allowHandoffCredit ? 'Credit' : 'Unconfirmed overpayment'}: ${formatCurrency(payment.creditCents, settings?.currency)}.`
                  : pickupPrice === 0 ? 'No price set. No deposit.'
                  : payment.balanceCents === 0 ? 'Paid in full. Balance due: ' + formatCurrency(0, settings?.currency)
                  : `Balance due: ${formatCurrency(payment.balanceCents, settings?.currency)}.${pickupDeposit === 0 ? ' No deposit.' : ''}`}
            </p>
            <label><span>Handoff notes <small>Optional</small></span>
              <textarea rows={2} placeholder="Carrier, directions, or payment instructions" value={pickupForm.notes}
                onChange={(event) => setPickupForm({ ...pickupForm, notes: event.target.value })} />
            </label>
            {pickupError && <p role="alert" className="transport-error">{pickupError}</p>}
            <div className="transport-form-actions">
              <button type="button" className="workspace-button" onClick={() => setShowNewPickup(false)}>Cancel</button>
              <button type="submit" disabled={savingPickup || Boolean(paymentError)} className="workspace-button workspace-button-primary">
                {savingPickup ? 'Saving…' : editingPickupId ? 'Save changes' : 'Save handoff'}
              </button>
            </div>
          </form>
        </TransportDialog>
      )}

      {/* MODAL: PLAN / EDIT DELIVERY ROUTE WITH VERIFIED TOWNS, VERIFIED ADDRESSES & DATE/TIME ETAS */}
      {showNewRoute && (
        <TransportDialog title={editingRouteId ? 'Edit route' : 'Plan route'}
          description="Set the route, stops, and carrier space available to riders."
          onClose={() => confirmRouteClose ? setConfirmRouteClose(false) : requestRouteClose()}>

            {confirmRouteClose && (
              <section aria-label="Unsaved route draft" className="transport-form rounded-xl bg-amber-50">
                <p role="status">This route has unsaved changes. {draftStorageFailed ? 'Local draft storage is currently unavailable.' : 'You can keep the draft on this device and reopen it later.'}</p>
                {routeMapFile && <p>Unsent map images are not saved in drafts. You will need to choose the image again.</p>}
                <div className="transport-form-actions">
                  <button type="button" autoFocus onClick={() => setConfirmRouteClose(false)} className="workspace-button">Keep editing</button>
                  {!draftStorageFailed && <button type="button" onClick={() => closeRoutePlanner(false)} className="workspace-button">Keep draft and close</button>}
                  <button type="button" onClick={() => closeRoutePlanner(true)} className="workspace-button">Discard draft</button>
                </div>
                {routeError && <p role="alert" className="transport-error">{routeError}</p>}
              </section>
            )}
            <div hidden={confirmRouteClose}>
            {restoredRouteDraft && <p role="status" className="px-4 py-2 text-sm">Local draft restored. No route was saved or published.</p>}
            {draftStorageFailed && <p className="px-4 py-2 text-sm">Local draft storage is unavailable. Keep this form open until you can save.</p>}

            <form onSubmit={handleCreateRoute} className="transport-form">
              <div className="grid sm:grid-cols-3 gap-3">
                <input
                  required
                  aria-label="Route title"
                  placeholder="Route Title * (e.g. I-70 Spring Show Run)"
                  value={routeForm.title}
                  onChange={(e) => setRouteForm({ ...routeForm, title: e.target.value })}
                  className="sm:col-span-2 px-3 py-2 rounded-xl border border-stone-300 text-sm"
                />
                <select
                  aria-label="Route type"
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
                  <label className="block text-[11px] font-bold text-stone-700 mb-1" htmlFor="route-start-town">Start town</label>
                  <VerifiedPlaceInput
                    id="route-start-town"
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
                  <label className="block text-[11px] font-bold text-stone-700 mb-1" htmlFor="route-destination-town">Destination town</label>
                  <VerifiedPlaceInput
                    id="route-destination-town"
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
                    // Keep entered ETAs intact; only move placeholder stops with the date range.
                    stops: f.stops.map((st) =>
                      !st.city.trim() && !st.meetingSpot.trim()
                        ? { ...st, eta: `${st.leg === 'return' ? returnDate || departureDate : departureDate}${st.eta.slice(10)}` }
                        : st
                    ),
                  }));
                }}
              />

              <RouteZoneSelect
                label="Departure time zone (at the origin town)"
                value={routeForm.departureTimeZone}
                onChange={(departureTimeZone) => setRouteForm((form) => ({ ...form, departureTimeZone }))}
              />

              {/* Animals Accepted & Separate Rabbit / Cavy Holes */}
              <div className="space-y-2.5 rounded-2xl bg-[#F9F8F4] border border-[#E5E2D8] p-3.5">
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 mb-1.5">
                    Animals Accepted on This Route *
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'rabbits', label: '🐇 Rabbits Only' },
                      { id: 'cavies', label: '🐹 Cavies Only' },
                      { id: 'both', label: '🐇🐹 Both' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setRouteForm((f) => ({
                            ...f,
                            acceptedSpecies: opt.id as 'rabbits' | 'cavies' | 'both',
                            rabbitSpots: opt.id === 'cavies' ? 0 : Math.max(1, f.rabbitSpots || 4),
                            cavySpots: opt.id === 'rabbits' ? 0 : Math.max(1, f.cavySpots || 2),
                          }))
                        }
                        className={`py-2 px-2 rounded-xl border text-xs font-bold cursor-pointer transition ${
                          routeForm.acceptedSpecies === opt.id
                            ? 'bg-[#1B4332] text-white border-[#1B4332]'
                            : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid sm:grid-cols-3 gap-2.5">
                  {routeForm.acceptedSpecies !== 'cavies' && (
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600 mb-1">🐇 Rabbit Holes Open</label>
                      <input
                        type="number"
                        aria-label="Rabbit holes open"
                        min="0"
                        max="60"
                        value={routeForm.rabbitSpots}
                        onChange={(e) => setRouteForm({ ...routeForm, rabbitSpots: Number(e.target.value) })}
                        className="w-full px-2.5 py-2 rounded-xl border border-stone-300 bg-white text-sm"
                      />
                    </div>
                  )}
                  {routeForm.acceptedSpecies !== 'rabbits' && (
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600 mb-1">🐹 Cavy Holes Open</label>
                      <input
                        type="number"
                        aria-label="Cavy holes open"
                        min="0"
                        max="60"
                        value={routeForm.cavySpots}
                        onChange={(e) => setRouteForm({ ...routeForm, cavySpots: Number(e.target.value) })}
                        className="w-full px-2.5 py-2 rounded-xl border border-stone-300 bg-white text-sm"
                      />
                    </div>
                  )}
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 mb-1">Fee per Hole ($)</label>
                    <input
                      type="number"
                      min="0"
                      aria-label="Fee per carrier space"
                      step="0.01"
                      value={routeForm.feeDollars}
                      onChange={(e) => setRouteForm({ ...routeForm, feeDollars: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-xl border border-stone-300 bg-white text-sm"
                    />
                  </div>
                </div>
                {/* Off-Route Detour Radius */}
                <div className="pt-2 border-t border-stone-200 space-y-1.5">
                  <label className="block text-[11px] font-bold text-stone-700">
                    Off-Route Detour Radius (miles you&apos;re willing to go off course for pickup or drop-off)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="number"
                      min="0"
                      max="500"
                      aria-label="Off-route detour radius in miles"
                      value={routeForm.maxDetourMiles}
                      onChange={(e) => setRouteForm({ ...routeForm, maxDetourMiles: Number(e.target.value) })}
                      className="w-24 px-2.5 py-1.5 rounded-xl border border-stone-300 bg-white text-sm font-semibold"
                    />
                    <span className="text-xs text-stone-600">miles off course</span>
                    <div className="flex flex-wrap gap-1.5">
                      {[0, 15, 25, 50, 75, 100].map((mi) => (
                        <button
                          key={mi}
                          type="button"
                          onClick={() => setRouteForm({ ...routeForm, maxDetourMiles: mi })}
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold cursor-pointer ${
                            routeForm.maxDetourMiles === mi
                              ? 'bg-[#1B4332] text-white'
                              : 'bg-white border border-stone-200 text-stone-700 hover:border-[#1B4332]'
                          }`}
                        >
                          {mi === 0 ? 'On-route only' : `${mi} mi`}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Route Map Image Upload */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-stone-700">
                  Route Map Image (optional — upload screenshot of your loop route)
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-xs font-semibold text-stone-700 cursor-pointer">
                    <Plus className="w-3.5 h-3.5" /> {routeMapPreview ? 'Change Map Image' : 'Upload Route Map'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0] || null;
                        setRouteMapFile(file);
                        setRouteMapPreview(file ? URL.createObjectURL(file) : null);
                      }}
                    />
                  </label>
                  {routeMapPreview && (
                    <button
                      type="button"
                      onClick={() => {
                        setRouteMapFile(null);
                        setRouteMapPreview(null);
                      }}
                      className="text-xs font-semibold text-rose-700 hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
                {routeMapPreview && (
                  <img
                    src={routeMapPreview}
                    alt="Route map preview"
                    className="w-full max-h-48 object-cover rounded-xl border border-stone-200"
                  />
                )}
              </div>

              {/* Verified Multi-Stop Builder (To & From Stops) */}
              <div className="space-y-3 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-stone-700">
                    Route stops (Going To &amp; Coming Back)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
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
                              leg: 'outbound',
                              lat: null,
                              lon: null,
                              eta: `${f.departureDate}T12:00`,
                            },
                          ],
                        }))
                      }
                      className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 text-[11px] font-bold cursor-pointer"
                    >
                      + Add Stop (Going To)
                    </button>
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
                              leg: 'return',
                              lat: null,
                              lon: null,
                              eta: `${f.returnDate || f.departureDate}T12:00`,
                            },
                          ],
                        }))
                      }
                      className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-bold cursor-pointer"
                    >
                      + Add Stop (Coming Back)
                    </button>
                  </div>
                </div>

                {routeForm.stops.map((st, idx) => (
                  <div key={st._key} className="p-3.5 rounded-2xl bg-stone-50 border border-stone-200 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-[#1B4332]">Stop {idx + 1}</span>
                        <div className="inline-flex rounded-lg border border-stone-300 bg-white p-0.5 text-[10px] font-bold">
                          <button
                            type="button"
                            onClick={() =>
                              setRouteForm((f) => ({
                                ...f,
                                stops: f.stops.map((item) =>
                                  item._key === st._key ? { ...item, leg: 'outbound' } : item
                                ),
                              }))
                            }
                            className={`px-2 py-0.5 rounded-md cursor-pointer ${
                              (st.leg || 'outbound') === 'outbound'
                                ? 'bg-blue-600 text-white'
                                : 'text-stone-600 hover:bg-stone-100'
                            }`}
                          >
                            → Going To
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setRouteForm((f) => ({
                                ...f,
                                stops: f.stops.map((item) =>
                                  item._key === st._key ? { ...item, leg: 'return' } : item
                                ),
                              }))
                            }
                            className={`px-2 py-0.5 rounded-md cursor-pointer ${
                              st.leg === 'return'
                                ? 'bg-amber-600 text-white'
                                : 'text-stone-600 hover:bg-stone-100'
                            }`}
                          >
                            ← Coming Back
                          </button>
                        </div>
                      </div>
                      {routeForm.stops.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setRouteForm((f) => ({ ...f, stops: f.stops.filter((item) => item._key !== st._key) }))
                          }
                          aria-label={`Remove stop ${idx + 1}`}
                          className="workspace-icon-button hover:text-red-600"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    <div className="grid sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-semibold text-stone-500 mb-1">Stop town</label>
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
                                    ? { timeZone: null, meetingSpot: '', addressVerified: false, lat: null, lon: null }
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
                          timeZone={st.timeZone}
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
                      <RouteZoneSelect
                        label="ETA time zone (at this stop)"
                        value={st.timeZone}
                        onChange={(timeZone) => setRouteForm((form) => ({
                          ...form,
                          stops: form.stops.map((stop) => stop._key === st._key ? { ...stop, timeZone } : stop),
                        }))}
                      />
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
                Publish this route so breeders can request transport
              </label>

              <textarea
                rows={2}
                placeholder="Vehicle climate control, carrier sizing, pickup rules..."
                value={routeForm.notes}
                onChange={(e) => setRouteForm({ ...routeForm, notes: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />

              {routeError && <p role="alert" className="transport-error">{routeError}</p>}
              <div className="transport-form-actions">
                <button type="button" onClick={requestRouteClose} className="workspace-button">Cancel</button>
                <button type="submit" disabled={savingRoute} className="workspace-button workspace-button-primary">
                  {savingRoute ? 'Saving…' : editingRouteId ? 'Save changes' : 'Create route'}
                </button>
              </div>
            </form>
            </div>
        </TransportDialog>
      )}

      {transferPickup && (
        <SellTransferModal
          rabbit={transferPickup.rabbit}
          defaultBuyerName={transferPickup.buyerName}
          defaultSalePriceCents={transferPickup.priceCents}
          pedigreeOnly
          onClose={() => setTransferPickup(null)}
          onCreated={() => loadAll()}
        />
      )}

      {/* MODAL: TRANSPORTER TWEAKS DROP-OFF NEAR BUYER (SENDS TO BUYER FOR APPROVAL) */}
      {tweakingTarget && (
        <TransportDialog
          title="Tweak Drop-Off Location Near Buyer"
          description={tweakingTarget.label}
          onClose={() => {
            setTweakingTarget(null);
            setTweakDropoffText('');
            setTweakError('');
          }}
        >
          <form onSubmit={handleConfirmTweakDropoff} className="transport-form">
            <div className="text-xs text-stone-600 bg-stone-50 border border-stone-200 rounded-xl px-3 py-2">
              Buyer&apos;s original drop-off: <strong>{tweakingTarget.currentDropoff}</strong>
            </div>
            <label>
              <span>Suggested drop-off location near buyer *</span>
              <small>This will be sent to the buyer for their approval before confirming the hole.</small>
              <input
                required
                autoFocus
                value={tweakDropoffText}
                onChange={(e) => {
                  setTweakDropoffText(e.target.value);
                  setTweakError('');
                }}
                placeholder="e.g. Exit 269 Truck Stop, Fort Collins, CO"
              />
            </label>
            {tweakError && <p role="alert" className="transport-error">{tweakError}</p>}
            <div className="transport-form-actions">
              <button
                type="button"
                className="workspace-button"
                onClick={() => {
                  setTweakingTarget(null);
                  setTweakDropoffText('');
                  setTweakError('');
                }}
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer">
                Send to Buyer for Approval
              </button>
            </div>
          </form>
        </TransportDialog>
      )}

      {/* MODAL: REQUIRED REASON WHEN DENYING A TRANSPORT REQUEST */}
      {denyingTarget && (
        <TransportDialog
          title="Deny Transport Request"
          description={denyingTarget.label}
          onClose={() => {
            setDenyingTarget(null);
            setDenyReason('');
            setDenyError('');
          }}
        >
          <form onSubmit={handleConfirmDeny} className="transport-form">
            <label>
              <span>Reason for denying *</span>
              <small>A reason is required and will be shared with the buyer (and the other party).</small>
              <textarea
                required
                rows={3}
                autoFocus
                value={denyReason}
                onChange={(e) => {
                  setDenyReason(e.target.value);
                  setDenyError('');
                }}
                placeholder="e.g. Animal already sold, drop-off is too far off-route, or no matching carrier space..."
              />
            </label>
            {denyError && <p role="alert" className="transport-error">{denyError}</p>}
            <div className="transport-form-actions">
              <button
                type="button"
                className="workspace-button"
                onClick={() => {
                  setDenyingTarget(null);
                  setDenyReason('');
                  setDenyError('');
                }}
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer">
                Confirm Denial
              </button>
            </div>
          </form>
        </TransportDialog>
      )}
    </div>
  );
}
