import type { PedigreeLayoutStyle, PedigreeThemeId } from './pedigreeThemes.js';

export type Sex = 'buck' | 'doe' | 'unknown';

export type Species = 'rabbit' | 'cavy';

export type SpeciesMode = 'rabbits' | 'cavies' | 'both';

export type RabbitStatus =
  | 'active'
  | 'junior'
  | 'for_sale'
  | 'sold'
  | 'butchered'
  | 'deceased'
  | 'culled'
  | 'fostered'
  | 'archived';

export type RabbitOrigin = 'born_here' | 'purchased' | 'external';

export type WeightUnit = 'lbs_oz' | 'oz' | 'lbs' | 'kg' | 'g';

export type PalpationResult = 'pending' | 'positive' | 'negative';

export type LitterStatus = 'bred' | 'palpated' | 'kindled' | 'weaned' | 'archived' | 'missed';

export type KitStatus =
  | 'growing'
  | 'kept'
  | 'for_sale'
  | 'sold'
  | 'butchered'
  | 'died'
  | 'fostered';

export type TaskStatus = 'pending' | 'completed' | 'skipped';

export type TaskPriority = 'low' | 'normal' | 'high';

export type TaskRecurrence = 'none' | 'daily' | 'weekly' | 'biweekly' | 'monthly';

export type HealthRecordType =
  | 'treatment'
  | 'medication'
  | 'vaccination'
  | 'illness'
  | 'injury'
  | 'vet_visit'
  | 'grooming'
  | 'quarantine'
  | 'note';

export type TransactionType = 'income' | 'expense';

export type ContactType = 'buyer' | 'breeder' | 'supplier' | 'vet' | 'waitlist' | 'other';

export type WorkspaceStartView = 'barn' | 'shopping' | 'transport';

export interface RabbitrySettings {
  id: string;
  userId: string;
  name: string;
  slug: string;
  rabbitreeNumber: string;
  speciesMode: SpeciesMode;
  prefix: string;
  arbaNumber: string;
  ownerName: string;
  email: string;
  phone: string;
  location: string;
  locationLat?: number | null;
  locationLon?: number | null;
  maxRouteMeetMiles?: number;
  website: string;
  bio: string;
  avatarUrl: string | null;
  coverUrl: string | null;
  weightUnit: WeightUnit;
  currency: string;
  certificateLayoutStyle: PedigreeLayoutStyle;
  certificateThemeId: PedigreeThemeId;
  timeZone?: string | null;
  workspaceStartView?: WorkspaceStartView;
  publicProfileEnabled: boolean;
  calendarToken: string;
  createdAt: string;
  updatedAt: string;
}

export interface Rabbit {
  id: string;
  userId: string;
  prefix: string;
  name: string;
  species: Species;
  breederName: string;
  tattoo: string;
  registrationNumber: string;
  gcNumber: string;
  sex: Sex;
  breed: string;
  variety: string;
  genotype: string;
  dob: string | null;
  acquiredDate: string | null;
  weightGrams: number | null;
  cage: string;
  status: RabbitStatus;
  origin: RabbitOrigin;
  sireId: string | null;
  damId: string | null;
  litterId: string | null;
  priceCents: number | null;
  isPublicForSale: boolean;
  isPedigreePublic: boolean;
  routeMeetMiles?: number | null;
  dailyPelletOz?: number | null;
  photoUrl: string | null;
  notes: string;
  shareToken: string;
  createdAt: string;
  updatedAt: string;
  // Computed / joined helpers
  sireName?: string | null;
  damName?: string | null;
  legsCount?: number;
}

export interface WeightLog {
  id: string;
  rabbitId: string;
  weightGrams: number;
  recordedAt: string;
  notes: string;
}

export type PelletUnit = 'oz' | 'cups' | 'g';

export interface PelletLog {
  id: string;
  rabbitId: string;
  amount: number;
  unit: PelletUnit;
  amountOz: number;
  recordedAt: string;
  notes: string;
}

export interface Litter {
  id: string;
  userId: string;
  code: string;
  species: Species;
  sireId: string | null;
  damId: string | null;
  sireNameSnapshot: string;
  damNameSnapshot: string;
  breed: string;
  bredDate: string;
  fallOffs: number;
  palpationDate: string | null;
  palpationResult: PalpationResult;
  expectedDueDate: string | null;
  kindleDate: string | null;
  weanDate: string | null;
  cage: string;
  bornAlive: number;
  bornDead: number;
  fosteredIn: number;
  fosteredOut: number;
  status: LitterStatus;
  chainTemplateId: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
  kitsCount?: number;
  aliveCount?: number;
}

export interface Kit {
  id: string;
  litterId: string;
  biologicalLitterId?: string;
  userId: string;
  name: string;
  tattoo: string;
  sex: Sex;
  variety: string;
  genotype: string;
  status: KitStatus;
  currentWeightGrams: number | null;
  liveWeightGrams: number | null;
  dressedWeightGrams: number | null;
  salePriceCents: number | null;
  promotedRabbitId: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
  weights?: KitWeightLog[];
}

export interface KitWeightLog {
  id: string;
  kitId: string;
  weightGrams: number;
  ageDays: number | null;
  recordedAt: string;
  notes: string;
}

export interface BreedChainStep {
  dayOffset: number;
  title: string;
  category: string;
  notes: string;
}

export interface BreedChainTemplate {
  id: string;
  userId: string;
  name: string;
  description: string;
  isDefault: boolean;
  steps: BreedChainStep[];
  createdAt: string;
}

export interface Task {
  id: string;
  userId: string;
  title: string;
  category: string;
  dueDate: string;
  status: TaskStatus;
  priority: TaskPriority;
  recurrence: TaskRecurrence;
  rabbitId: string | null;
  litterId: string | null;
  notes: string;
  completedAt: string | null;
  createdAt: string;
  rabbitName?: string | null;
  litterCode?: string | null;
  rabbitSpecies?: Species | null;
  litterSpecies?: Species | null;
}

export interface TaskCompletionData {
  action: 'palpation' | 'nest_box' | 'kindle' | 'wean' | 'litter_log' | 'weight' | 'health';
  date?: string;
  notes?: string;
  // Palpation
  palpationResult?: 'positive' | 'negative';
  // Kindling / Birth
  bornAlive?: number;
  bornDead?: number;
  // Weight
  weightGrams?: number;
  // Health
  recordType?: HealthRecordType;
  medication?: string;
  dosage?: string;
  withdrawalDays?: number;
}

export interface HealthRecord {
  id: string;
  userId: string;
  rabbitId: string;
  recordType: HealthRecordType;
  title: string;
  date: string;
  medication: string;
  dosage: string;
  withdrawalDays: number | null;
  followUpDate: string | null;
  costCents: number | null;
  notes: string;
  createdAt: string;
  rabbitName?: string | null;
}

export interface ShowRecord {
  id: string;
  userId: string;
  rabbitId: string;
  showName: string;
  showDate: string;
  location: string;
  judge: string;
  rabbitClass: string;
  placement: string;
  rabbitsInClass: number;
  exhibitorsInClass: number;
  wonLeg: boolean;
  legNumber: string;
  remarks: string;
  createdAt: string;
  rabbitName?: string | null;
}

export interface Contact {
  id: string;
  userId: string;
  name: string;
  rabbitryName: string;
  contactType: ContactType;
  email: string;
  phone: string;
  location: string;
  notes: string;
  createdAt: string;
}

export interface Transaction {
  id: string;
  userId: string;
  type: TransactionType;
  category: string;
  amountCents: number;
  date: string;
  description: string;
  rabbitId: string | null;
  litterId: string | null;
  contactId: string | null;
  createdAt: string;
  rabbitName?: string | null;
  litterCode?: string | null;
  contactName?: string | null;
}

export interface PedigreeNode {
  id: string | null;
  generation: number;
  position: string; // e.g. 'root', 'S', 'D', 'SS', 'SD', ...
  prefix: string;
  name: string;
  species?: Species;
  breederName: string;
  tattoo: string;
  registrationNumber: string;
  gcNumber: string;
  sex: Sex;
  breed: string;
  variety: string;
  genotype: string;
  dob: string | null;
  weightGrams: number | null;
  legsCount?: number;
  sire: PedigreeNode | null;
  dam: PedigreeNode | null;
}

export interface PedigreeAnalysis {
  coiPercent: number;
  completenessPercent: number;
  generationsPresent: number;
  commonAncestors: Array<{
    id: string;
    name: string;
    tattoo: string;
    contributionPercent: number;
  }>;
}

export type CommunityPostType =
  | 'update'
  | 'for_sale'
  | 'litter_announcement'
  | 'show_win'
  | 'question'
  | 'transport';

export interface PostComment {
  id: string;
  postId: string;
  userId: string;
  authorRabbitryName: string;
  authorSlug: string;
  authorOwnerName: string;
  authorAvatarUrl: string | null;
  body: string;
  createdAt: string;
}

export interface CommunityPost {
  id: string;
  userId: string;
  authorRabbitryName: string;
  authorSlug: string;
  authorOwnerName: string;
  authorLocation: string;
  authorAvatarUrl: string | null;
  authorBio: string;
  postType: CommunityPostType;
  title: string;
  body: string;
  photoUrl: string | null;
  rabbitId: string | null;
  rabbitSummary: {
    id: string;
    prefix: string;
    name: string;
    breed: string;
    variety: string;
    sex: Sex;
    priceCents: number | null;
    shareToken: string;
    photoUrl: string | null;
  } | null;
  breedTag: string;
  locationTag: string;
  likesCount: number;
  likedByMe: boolean;
  commentsCount: number;
  comments: PostComment[];
  isFollowingAuthor: boolean;
  createdAt: string;
}

export interface BreederDirectoryItem {
  userId: string;
  rabbitryName: string;
  slug: string;
  rabbitreeNumber?: string;
  speciesMode?: SpeciesMode;
  prefix: string;
  ownerName: string;
  location: string;
  bio: string;
  avatarUrl: string | null;
  coverUrl: string | null;
  arbaNumber: string;
  breeds: string[];
  forSaleCount: number;
  postsCount: number;
  followersCount: number;
  isFollowing: boolean;
  isMe: boolean;
}

export interface MessageListingAttachment {
  id: string;
  userId: string;
  prefix: string;
  name: string;
  species: Species;
  breed: string;
  variety: string;
  sex: Sex;
  status: RabbitStatus;
  priceCents: number | null;
  isPublicForSale: boolean;
  isPedigreePublic: boolean;
  shareToken: string;
  photoUrl: string | null;
  currency: string;
}

export interface DirectMessage {
  id: string;
  senderUserId: string;
  recipientUserId: string;
  rabbitId: string | null;
  rabbitSummary?: MessageListingAttachment | null;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export interface MessageThread {
  otherUserId: string;
  rabbitryName: string;
  slug: string;
  ownerName: string;
  location: string;
  avatarUrl: string | null;
  lastMessage: string;
  lastMessageAt: string;
  unreadCount: number;
  latestListing?: MessageListingAttachment | null;
}

export interface PublicInquiry {
  id: string;
  recipientUserId: string;
  senderName: string;
  senderEmail: string;
  senderPhone: string;
  rabbitId?: string | null;
  rabbitSummary?: MessageListingAttachment | null;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export type NotificationKind = 'message' | 'inquiry' | 'transfer' | 'reservation';

export interface NotificationItem {
  id: string;
  kind: NotificationKind;
  title: string;
  subtitle: string;
  body: string;
  unread: boolean;
  unreadCount?: number;
  avatarUrl?: string | null;
  listing?: MessageListingAttachment | null;
  actionUrl: string;
  createdAt: string;
}

export interface NotificationsPayload {
  readThrough?: string; // Server snapshot for safe retries of Mark all read.
  unreadCount: number;
  dmUnreadCount: number;
  inquiryUnreadCount: number;
  transferPendingCount: number;
  reservationPendingCount: number;
  items: NotificationItem[];
}

export type RouteStatus = 'planned' | 'open' | 'in_transit' | 'completed' | 'cancelled';

export interface RouteStop {
  city: string;
  cityVerified?: boolean;
  meetingSpot: string;
  addressVerified?: boolean;
  leg?: 'outbound' | 'return';
  lat?: number | null;
  lon?: number | null;
  timeZone?: string | null; // IANA zone at the stop, not the device timezone
  eta: string; // ISO datetime-local e.g. '2026-12-20T09:30'
}

export interface RouteReservation {
  id: string;
  routeId: string;
  requesterUserId: string;
  requesterRabbitryName: string;
  requesterSlug: string;
  requesterOwnerName: string;
  requesterPhone: string;
  stopCity: string; // Driver drop-off for new reservations; older requests stored one unspecified stop
  pickupCity: string;
  spotsRequested: number;
  species?: 'rabbit' | 'cavy';
  rabbitSummary: string;
  sellerUserId?: string | null;
  sellerRabbitryName?: string;
  rabbitId?: string | null;
  driverApproval?: 'pending' | 'approved' | 'declined';
  sellerApproval?: 'not_required' | 'pending' | 'approved' | 'declined';
  workflowStage?: 'seller_review' | 'transporter_review' | 'buyer_confirm_dropoff' | 'confirmed' | 'declined' | 'cancelled';
  proposedDropoffCity?: string;
  declineReason?: string;
  declinedBy?: 'driver' | 'seller' | 'buyer' | null;
  status: 'pending' | 'approved' | 'declined' | 'cancelled';
  notes: string;
  createdAt: string;
}

export interface RouteAnnouncement {
  id: string;
  routeId: string;
  senderUserId: string;
  senderRabbitryName: string;
  body: string;
  createdAt: string;
}

export interface DeliveryRoute {
  id: string;
  userId: string;
  driverRabbitryName?: string;
  driverSlug?: string;
  driverOwnerName?: string;
  mapImageUrl?: string | null;
  title: string;
  routeType: 'delivery_run' | 'show_run' | 'rabbit_train';
  departureDate: string;
  departureTimeZone?: string | null;
  returnDate: string | null;
  origin: string;
  originVerified?: boolean;
  originLat?: number | null;
  originLon?: number | null;
  destination: string;
  destinationVerified?: boolean;
  destinationLat?: number | null;
  destinationLon?: number | null;
  stops: RouteStop[];
  totalSpots: number;
  bookedSpots: number;
  acceptedSpecies?: 'rabbits' | 'cavies' | 'both';
  rabbitSpots?: number;
  cavySpots?: number;
  bookedRabbitSpots?: number;
  bookedCavySpots?: number;
  maxDetourMiles?: number;
  feePerHoleCents: number | null;
  isPublic: boolean;
  status: RouteStatus;
  notes: string;
  createdAt: string;
  pickupsCount?: number;
  reservationsCount?: number;
  myReservationStatus?: RouteReservation['status'] | null;
  availableRabbitsCount?: number;
}

export interface RouteWaypoint {
  index: number;
  city: string;
  meetingSpot: string;
  eta: string;
  timeZone?: string | null;
  lat: number | null;
  lon: number | null;
  kind: 'origin' | 'stop' | 'destination';
}

export interface RabbitRoutePin {
  id: string;
  rabbitId: string;
  routeId: string;
  boardingStopIndex: number;
  boardingStopCity: string;
  boardingStopSpot: string;
  createdAt: string;
  routeTitle?: string;
  routeDepartureDate?: string;
  routeReturnDate?: string | null;
  routeOrigin?: string;
  routeDestination?: string;
  driverRabbitryName?: string;
  feePerHoleCents?: number | null;
  openSpots?: number;
}

export interface AvailableRouteSummary {
  id: string;
  title: string;
  routeType: DeliveryRoute['routeType'];
  departureDate: string;
  departureTimeZone?: string | null;
  returnDate: string | null;
  mapImageUrl?: string | null;
  isRoundTrip?: boolean;
  origin: string;
  originLat?: number | null;
  originLon?: number | null;
  destination: string;
  destinationLat?: number | null;
  destinationLon?: number | null;
  driverUserId: string;
  driverRabbitryName: string;
  driverSlug: string;
  openSpots: number;
  totalSpots: number;
  maxDetourMiles?: number;
  feePerHoleCents: number | null;
  nearestStopCity: string;
  nearestStopSpot: string;
  distanceMiles: number | null;
  isSellerRoute: boolean;
  isPinned?: boolean;
  sellerStopIndex?: number;
  buyerStopIndex?: number | null;
  buyerPickupCity?: string | null;
  buyerPickupSpot?: string | null;
  buyerDistanceMiles?: number | null;
  direction?: 'outbound' | 'return' | 'same_stop' | null;
  stops: Array<{ city: string; meetingSpot: string; eta: string; timeZone?: string | null; lat?: number | null; lon?: number | null }>;
}

export interface MarketplaceListing extends Rabbit {
  rabbitryName: string;
  rabbitrySlug: string;
  rabbitreeNumber?: string;
  rabbitryOwner: string;
  rabbitryLocation: string;
  sellerLocationLat?: number | null;
  sellerLocationLon?: number | null;
  effectiveRouteMeetMiles: number;
  availableRoutesCount: number;
  availableRoutes: AvailableRouteSummary[];
  pinnedRoutes?: RabbitRoutePin[];
  localPickupDistanceMiles?: number | null;
  isLocalPickupEligible?: boolean;
  rabbitryEmail: string;
  rabbitryPhone: string;
  weightUnit: WeightUnit;
  currency: string;
  photos?: string[];
}

export interface RouteAvailableRabbit extends Rabbit {
  rabbitryName: string;
  rabbitrySlug: string;
  rabbitreeNumber?: string;
  rabbitryOwner: string;
  rabbitryLocation: string;
  rabbitryEmail: string;
  rabbitryPhone: string;
  weightUnit: WeightUnit;
  currency: string;
  effectiveRouteMeetMiles: number;
  matchType: 'seller_route' | 'pinned' | 'auto_radius';
  boardingStopIndex: number;
  boardingStopCity: string;
  boardingStopSpot: string;
  sellerDistanceMiles: number | null;
}

export interface PublicRouteDetail {
  route: {
    id: string;
    userId: string;
    title: string;
    routeType: DeliveryRoute['routeType'];
    departureDate: string;
    departureTimeZone?: string | null;
    returnDate: string | null;
    isRoundTrip: boolean;
    origin: string;
    destination: string;
    waypoints: RouteWaypoint[];
    totalSpots: number;
    bookedSpots: number;
    openSpots: number;
    feePerHoleCents: number | null;
    status: RouteStatus;
    notes: string;
    driverRabbitryName: string;
    driverSlug: string;
    driverOwnerName: string;
    driverLocation: string;
    currency: string;
  };
  listings: RouteAvailableRabbit[];
  breeds: Array<{ breed: string; count: number }>;
}

export type PickupType = 'barn_pickup' | 'show_pickup' | 'route_delivery' | 'incoming_pickup';
export type PickupStatus = 'scheduled' | 'confirmed' | 'in_transit' | 'completed' | 'cancelled';

export interface PickupHandoff {
  id: string;
  userId: string;
  routeId: string | null;
  routeTitle?: string | null;
  rabbitId: string | null;
  rabbitName?: string | null;
  rabbitTattoo?: string | null;
  contactId: string | null;
  contactName: string;
  contactPhone: string;
  pickupType: PickupType;
  scheduledDate: string;
  timeWindow: string;
  location: string;
  priceCents: number;
  depositCents: number;
  balanceDueCents: number;
  paidInFull: boolean;
  pedigreeReady: boolean;
  tattooChecked: boolean;
  carrierReady: boolean;
  status: PickupStatus;
  notes: string;
  createdAt: string;
}

export type LitterLogEventType =
  | 'nest_box_in'
  | 'fur_pulled'
  | 'kindled'
  | 'eyes_opened'
  | 'out_of_nest'
  | 'fostered'
  | 'tattooed'
  | 'sexed'
  | 'weaned'
  | 'harvested'
  | 'health'
  | 'note';

export interface LitterLog {
  id: string;
  fosterMove?: {
    kitId: string | null;
    sourceLitterId: string | null;
    destinationLitterId: string | null;
    sourceCode: string;
    destinationCode: string;
  };
  litterId: string;
  userId: string;
  eventType: LitterLogEventType;
  eventDate: string;
  title: string;
  notes: string;
  createdAt: string;
}

export type CageType = 'breeder_doe' | 'breeder_buck' | 'grow_out' | 'kindling' | 'quarantine' | 'conditioning';

export interface BarnCage {
  id: string;
  userId: string;
  code: string;
  section: string;
  cageType: CageType;
  dimensions: string;
  lastSanitizedAt: string | null;
  sanitationIntervalDays: number;
  status: 'active' | 'maintenance' | 'quarantine';
  notes: string;
  createdAt: string;
  occupants?: Array<{ id: string; name: string; tattoo: string; sex: Sex; breed: string }>;
}

export type InventoryCategory = 'feed' | 'hay' | 'bedding' | 'medical' | 'equipment' | 'supplies' | 'other';

export interface InventoryAdjustment {
  id: string;
  quantityBefore: number;
  quantityAfter: number;
  delta: number;
  unit: string;
  reason: string;
  createdAt: string;
  undoOf: string | null;
  undoUntil: string | null;
}

export interface InventoryItem {
  id: string;
  userId: string;
  name: string;
  category: InventoryCategory;
  quantity: number;
  unit: string;
  reorderLevel: number;
  unitCostCents: number | null;
  supplier: string;
  lastRestockedAt: string | null;
  archivedAt?: string | null;
  recentAdjustments?: InventoryAdjustment[];
  notes: string;
  createdAt: string;
}

export type RabbitPhotoTag =
  | 'conformation'
  | 'growth'
  | 'show_table'
  | 'coat_color'
  | 'ears_crown'
  | 'nestbox'
  | 'general';

export interface RabbitPhoto {
  id: string;
  rabbitId: string;
  userId: string;
  photoUrl: string;
  takenDate: string;
  ageLabel: string;
  tag: RabbitPhotoTag;
  caption: string;
  isProfilePhoto: boolean;
  createdAt: string;
}

export type PedigreeTransferStatus = 'pending' | 'accepted' | 'declined' | 'cancelled';

export interface PedigreeTransfer {
  id: string;
  transferToken: string;
  sellerUserId: string;
  sellerRabbitryName: string;
  sellerSlug: string;
  sellerOwnerName: string;
  sellerLocation: string;
  sellerAvatarUrl?: string | null;
  recipientUserId: string | null;
  recipientRabbitryName?: string | null;
  recipientSlug?: string | null;
  buyerName: string;
  buyerEmail: string;
  sourceRabbitId: string | null;
  importedRabbitId: string | null;
  rabbitName: string;
  rabbitPrefix: string;
  rabbitBreed: string;
  rabbitVariety: string;
  rabbitTattoo: string;
  rabbitSex: Sex;
  rabbitPhotoUrl: string | null;
  salePriceCents: number | null;
  notes: string;
  status: PedigreeTransferStatus;
  ancestorsCount: number;
  photosCount: number;
  createdAt: string;
  acceptedAt: string | null;
}

export type UpcomingShowType =
  | 'arba_all_breed'
  | 'double_show'
  | 'specialty'
  | 'convention'
  | 'county_fair'
  | 'youth_4h';

export interface PublicShowDetail {
  id: string;
  title: string;
  clubName: string;
  city: string;
  venueName: string;
  address: string;
  startDate: string;
  startTime: string;
  endDate: string | null;
  endTime: string;
  entryDeadline: string | null;
  cancelled: boolean;
}

export interface UpcomingShow {
  id: string;
  userId: string;
  hostRabbitryName: string;
  hostSlug: string;
  hostOwnerName: string;
  title: string;
  publiclyListed?: boolean;
  cancelled?: boolean;
  clubName: string;
  showType: UpcomingShowType;
  showTypes: UpcomingShowType[];
  startDate: string;
  startTime: string;
  endDate: string | null;
  endTime: string;
  photoUrl: string | null;
  city: string;
  venueName: string;
  address: string;
  lat: number | null;
  lon: number | null;
  sanctionedBreeds: string[];
  entryDeadline: string | null;
  entryFeeText: string;
  secretaryName: string;
  secretaryEmail: string;
  catalogUrl: string;
  notes: string;
  attendeesCount: number;
  interestedCount: number;
  myRsvp: 'going' | 'interested' | null;
  myEntriesCount?: number;
  distanceMiles: number | null;
  distanceOriginLabel?: string;
  attendees: Array<{
    userId: string;
    rabbitryName: string;
    slug: string;
    status: 'going' | 'interested';
    bringingCount: number;
  }>;
  createdAt: string;
}

export interface ShowEntryItem {
  id: string;
  showId: string;
  userId: string;
  rabbitId: string;
  rabbitName: string;
  prefix: string;
  species: Species;
  tattoo: string;
  breed: string;
  variety: string;
  sex: Sex;
  weightGrams: number | null;
  entryClass: string;
  notes: string;
  createdAt: string;
}
