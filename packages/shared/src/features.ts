/**
 * Single source of truth for RabbitTree's Feature Showcase (Home Page),
 * What's New Changelog, and Context-Aware In-App Help Center.
 *
 * Whenever a new feature is added to RabbitTree, update RABBITTREE_FEATURES,
 * RABBITTREE_CHANGELOG, and PAGE_HELP_GUIDES here so the Home Page and Help Menus
 * stay automatically in sync.
 */

export interface FeatureCatalogItem {
  id: string;
  title: string;
  badge: string;
  category: 'Core Herd' | 'Genetics & Pedigrees' | 'Breeding & Barn' | 'Business & Mobile';
  summary: string;
  highlights: string[];
  route: string;
  isNew?: boolean;
}

export interface ChangelogEntry {
  version: string;
  date: string;
  title: string;
  items: string[];
}

export interface PageHelpGuide {
  routePattern: string; // exact path or prefix match
  title: string;
  shortDescription: string;
  steps: string[];
  tips: string[];
  glossary?: Array<{ term: string; definition: string }>;
}

export const RABBITTREE_FEATURES: FeatureCatalogItem[] = [
  {
    id: 'for-sale-marketplace',
    title: 'For-Sale Marketplace & Live Route Matching',
    badge: 'Updated',
    category: 'Business & Mobile',
    summary:
      'Shop or list available breeding stock, show prospects, and meat rabbits with live matching to open Delivery Routes & Rabbit Trains based on how far the seller will drive to meet a route.',
    highlights: [
      'Shows how many open Delivery Routes & Rabbit Trains each for-sale bunny can ride on (with click-to-view stops, dates, and hole fees)',
      'Sellers set how many miles they are willing to drive to meet a delivery route — globally in Settings or per rabbit',
      'Filter by ARBA breed, sex, max price, Has Available Routes, and links straight to live 8-gen pedigrees',
    ],
    route: '/marketplace',
    isNew: true,
  },
  {
    id: 'barn-ops-inventory',
    title: 'Barn Map, Cage Sanitization & Feed Inventory',
    badge: 'Barn Ops',
    category: 'Breeding & Barn',
    summary:
      'Map every cage and grow-out pen in your barn, track live rabbit occupancy and sanitization schedules, and monitor feed, hay, bedding, and medical stock.',
    highlights: [
      'Visual Cage & Hutch Map auto-linked to live rabbit occupants with 1-click "Sanitized Today"',
      'Feed, Hay & Supply Inventory with low-stock alerts and quick +1 / -1 bag logging',
      'Full Edit & Delete controls on every cage and supply item',
    ],
    route: '/barn',
    isNew: true,
  },
  {
    id: 'production-reports',
    title: 'Breeder Production & Harvest Yield Reports',
    badge: 'New',
    category: 'Business & Mobile',
    summary:
      'Compare every doe and buck side-by-side on litter size, kit survival %, weaning weights, meat dress-out yield %, and net ROI.',
    highlights: [
      'Doe & Buck Production Leaderboard ranked by survival rate, litter average, and weaned kits',
      'Meat & Harvest Yield Report with total live weight, dressed weight, and avg dress-out %',
      'Printable Barn Summary Report for 4-H/FFA books, farm taxes, and breeding decisions',
    ],
    route: '/reports',
    isNew: true,
  },
  {
    id: 'delivery-routes-pickups',
    title: 'Delivery Routes, Show Runs & Barn Pickups',
    badge: 'Updated',
    category: 'Breeding & Barn',
    summary:
      'Plan multi-stop delivery routes ("rabbit trains") with verified towns & street addresses, date-and-time ETAs, spot reservations, broadcast announcements, and individual rider messaging.',
    highlights: [
      'Auto-search & click-to-verify Towns and Street Addresses with exact Date & Time ETAs and map links',
      'Spot Reservation system for Rabbit Trains with driver Approve/Decline and live carrier hole counts',
      'Broadcast Route Announcements to all reserved riders + 1-click Individual Direct Messaging',
    ],
    route: '/deliveries',
    isNew: true,
  },
  {
    id: 'community-connect',
    title: 'Rabbitry Social Feed, Profiles & Messaging',
    badge: 'Updated',
    category: 'Business & Mobile',
    summary:
      'Customize your rabbitry profile with a profile picture, cover banner, and bio — share posts across Breed Groups, follow breeders, and receive messages right from your public profile.',
    highlights: [
      'Social-style Rabbitry Profiles with custom profile pictures, cover banners, bios, and follower counts',
      'All Breeds feed plus 50+ ARBA Breed Groups with likes, comments, and attached rabbit cards',
      'Message any public profile — works for both signed-in breeders and public buyer inquiries',
    ],
    route: '/community',
    isNew: true,
  },
  {
    id: 'herd-management',
    title: 'Complete Herd & Breeder Profiles',
    badge: 'Everbreed Parity',
    category: 'Core Herd',
    summary:
      'Keep every buck, doe, junior, and external pedigree ancestor organized with tattoos, cages, visual growth Photo Logs, weights, and status history.',
    highlights: [
      '50+ ARBA-recognized breeds built in with searchable selector',
      'Visual Photo Log per rabbit with age tags, conformation notes, side-by-side comparison, and sale transfer',
      'Weight progression charts in ARBA lbs/oz, decimal lbs, kg, or grams + instant per-breeder ROI',
    ],
    route: '/rabbits',
  },
  {
    id: 'ocr-pedigree-import',
    title: 'Multi-Format OCR & PDF Pedigree Import',
    badge: 'Updated',
    category: 'Genetics & Pedigrees',
    summary:
      'Import pedigrees from digital or scanned PDFs, phone photos, screenshots (Ctrl+V), CSV spreadsheets, HTML certificates, or JSON — then preview & edit every rabbit visually before saving.',
    highlights: [
      'Direct digital PDF coordinate extraction + smart Tesseract OCR with upscaling, 90° rotation, B&W filter, and multi-column splitting',
      'Live interactive visual pedigree preview where you click any rabbit card to edit Name, Breeder, Tattoo, Weight, Variety, or Genotype before importing',
      'Supports Everbreed, Evans, Kintraks, ARBA sheets, Ahnentafel lists, CSV, JSON, and HTML files',
    ],
    route: '/ocr-import',
    isNew: true,
  },
  {
    id: 'pedigrees-coi',
    title: '6 Pedigree Export Themes, Sales Transfers & Wright COI',
    badge: 'Updated',
    category: 'Genetics & Pedigrees',
    summary:
      'Choose from 6 printable pedigree certificate themes (Classic ARBA Forest, Royal Championship Gold, Vintage Parchment, Ink-Saver Minimal, Botanical Farmhouse, Pastel Meadow), display Breeder Names, and transfer lineages on sale.',
    highlights: [
      '6 selectable pedigree export themes with Print/Save Themed PDF & standalone Styled HTML download',
      'Breeder Name printed on pedigree certificates and individual ancestor cards + preserved on sale transfers',
      'Sell & Transfer Pedigree + Photo Log directly to another breeder or via claim link + per-rabbit Public/Private toggle',
    ],
    route: '/pedigrees',
    isNew: true,
  },
  {
    id: 'genetics-lab',
    title: 'Test-Mating & Coat Color Genetics Lab',
    badge: 'Punnett Engine',
    category: 'Genetics & Pedigrees',
    summary:
      'Test-pair any buck and doe before breeding to preview projected COI %, shared ancestors, and predicted kit coat colors.',
    highlights: [
      'Full 7-locus coat genetics engine (A, B, C, D, E, En Broken, V Vienna)',
      'Automatic ARBA variety naming from genotype strings (e.g. aa BB CC Dd ee)',
      'Instant probability bars for every possible kit color outcome',
    ],
    route: '/pedigrees',
  },
  {
    id: 'litters-kits',
    title: 'Litters, Kit Growth Curves & Harvest Yield',
    badge: 'Meat & Show',
    category: 'Breeding & Barn',
    summary:
      'Track every litter from fall-offs and palpation through kindling, weaning, individual kit weights, dress-out yield, and promotions.',
    highlights: [
      'Auto-generate individual kit rosters on kindling with per-kit statuses',
      'Multi-kit growth curve charts comparing weight gain by age in days',
      'Live/dressed harvest dress-out % & one-click "Promote Kit to Breeder"',
    ],
    route: '/litters',
  },
  {
    id: 'breed-chains-ical',
    title: 'Automated Breed Chains & Calendar Sync',
    badge: 'iCal / .ics',
    category: 'Breeding & Barn',
    summary:
      'Recording a breeding automatically schedules palpation, nest box placement, kindling, weaning, and sexing milestones.',
    highlights: [
      'Standard ARBA 31-day & Meat Production breed chains built in',
      'Recurring barn chores (daily, weekly, biweekly, monthly) auto-respawn',
      'Subscribe via .ics link in Apple Calendar, Google Calendar, or Outlook',
    ],
    route: '/tasks',
  },
  {
    id: 'qr-cage-cards',
    title: 'Printable QR Cage Cards & Camera Scanner',
    badge: 'Barn Ready',
    category: 'Breeding & Barn',
    summary:
      'Design and print 2-up cage cards with scannable QR codes, then scan any hutch card with your phone to jump straight to that rabbit.',
    highlights: [
      'Color-coded Buck/Doe headers with cage #, tattoo, parents, and genotype',
      'Live camera QR scanner + instant ear-tattoo manual lookup',
      'Clean print stylesheet for crisp cards from any browser',
    ],
    route: '/cage-cards',
  },
  {
    id: 'health-withdrawal',
    title: 'Health Log & Meat Withdrawal Alerts',
    badge: 'Safety First',
    category: 'Breeding & Barn',
    summary:
      'Record treatments, medications, vaccines, illnesses, and vet visits with automatic withdrawal countdown alerts on your dashboard.',
    highlights: [
      'Tracks withdrawal days and flags clear dates for meat rabbits',
      'Automatically creates follow-up reminder tasks when follow-up date is set',
      'Optionally logs medical costs straight into your expense ledger',
    ],
    route: '/health',
  },
  {
    id: 'shows-legs',
    title: 'Upcoming Show Finder, Distance Filter & GC Legs',
    badge: 'Updated',
    category: 'Business & Mobile',
    summary:
      'Post and discover upcoming ARBA, specialty, and county fair shows near you filtered by location & mile radius, RSVP with fellow breeders, and track Grand Champion legs.',
    highlights: [
      'Post upcoming shows with verified town & fairgrounds addresses, sanctioned breeds, entry deadlines, and show secretary contacts',
      'Find nearby shows by verified town or GPS with distance radius filters (25–500 mi) and 1-click Going / Interested RSVPs',
      'Auto-checks GC criteria: 3+ legs, at least 1 senior leg, 2+ unique judges',
    ],
    route: '/shows',
    isNew: true,
  },
  {
    id: 'finances-crm',
    title: 'Finances, Breeder ROI & Waitlist CRM',
    badge: 'Accounting',
    category: 'Business & Mobile',
    summary:
      'Monitor feed, show, and equipment expenses against rabbit, meat, and manure revenue with per-breeder profitability.',
    highlights: [
      'Monthly Income vs. Expenses cashflow charts',
      'Per-breeder net ROI breakdown linked to individual rabbits and litters',
      'Buyer, waitlist, feed supplier, and rabbit-savvy vet contacts directory',
    ],
    route: '/finances',
  },
  {
    id: 'public-showcase-mobile',
    title: 'Public Showcase, Backups & Web/iOS/Android',
    badge: 'Cross-Platform',
    category: 'Business & Mobile',
    summary:
      'Publish an automatic For-Sale rabbitry page, export JSON/CSV backups anytime, and access your barn from Web, iOS, or Android.',
    highlights: [
      'Shareable public rabbitry showcase (/r/your-slug) with live pedigree links',
      'Offline Barn Mode caches records when Wi-Fi drops at the hutches',
      'Full data portability — export all rabbits, litters, and finances anytime',
    ],
    route: '/settings',
  },
];

export const RABBITTREE_CHANGELOG: ChangelogEntry[] = [
  {
    version: '0.16.0',
    date: '2026-12-06',
    title: 'Live Notifications Bell & Connected Facebook-Marketplace Style Listing Chat',
    items: [
      'Added a live Notifications Bell button in the top bar (Desktop & Mobile) showing unread counts for incoming messages, listing inquiries, pedigree transfers, and route spot requests — with 1-click jump straight into the conversation and Mark All Read',
      'Upgraded "Message Seller" on For-Sale rabbits and Public Profiles to a Facebook-Marketplace style Quick Inquiry modal with the rabbit listing card attached and 1-tap quick questions ("Is this bunny still available?", pickup/route inquiry, pedigree request)',
      'Conversations now show the attached rabbit listing card right in the thread list, pinned at the top of the chat, and inline on messages — with 1-click Seller actions inside chat to Mark Sold, Sell & Transfer Pedigree, or schedule pickup',
    ],
  },
  {
    version: '0.15.0',
    date: '2026-12-06',
    title: 'Full Caviary (Guinea Pig) Support, RabbitTree Numbers & Profile QR Codes, and True Offline Barn Sync',
    items: [
      'Added full ARBA Caviary adaptability: choose Rabbits, Cavies (Guinea Pigs), or Both in Sign Up or Settings — unlocks all 13 ARBA cavy breeds, Boar/Sow/Pup terminology, Ear Tag IDs, Ounces (oz) weight display, and an automatic 68-day Cavy Breed Chain with Day-21 boar pup separation alerts',
      'Assigned every Rabbitry & Caviary a unique RabbitTree Number (e.g. RT-482913) with a short scan URL (/rt/RT-XXXXXX), searchable across the Breeder Directory & Marketplace, plus downloadable/printable Show Table & Barn QR Code signs',
      'Eliminated top Everbreed app pain points: upgraded sessions to 180-day rolling auto-refresh (no weekly logouts or offline sign-outs), added a persistent Offline Write Queue + auto-sync when connection returns in the barn, and added automatic Breed Chain task deduplication + clean task resolution when archiving litters',
    ],
  },
  {
    version: '0.14.0',
    date: '2026-12-06',
    title: 'Available Delivery Route Counts on For-Sale Rabbits & Seller Route Meet Distance',
    items: [
      'Every For-Sale rabbit on the Marketplace and on Public Rabbitry Showcases now shows how many open Delivery Routes & Rabbit Trains that bunny can ride on, with a clickable breakdown of every matching route, nearest stop distance, dates, open spots, and fees',
      'Sellers can set the maximum distance (in miles) they are willing to drive to drop a rabbit off at a delivery route — both as a default in Rabbitry Settings and per individual rabbit when listing for sale',
      'Added a "Has Available Routes" filter and "Most Available Routes" sort option on the For-Sale Marketplace, plus verified pickup town coordinates in Settings and Delivery Route origin/destination geocoding',
    ],
  },
  {
    version: '0.13.0',
    date: '2026-12-06',
    title: 'Upcoming Community Shows Directory, Nearby Distance Filter & Show RSVPs',
    items: [
      'Added Upcoming Shows directory right inside the Shows tab so clubs and breeders can post upcoming ARBA, double/triple, specialty, county fair, and 4-H shows',
      'Added Nearby Location & Distance Radius filtering (25–500 miles from any verified town or your GPS location) plus Sanctioned Breed filtering and Nearest First sorting',
      'Added 1-click "Plan to Go" and "Interested" RSVPs showing which RabbitTree breeders are attending, auto-adding show day reminders to your calendar, and linking directly to Show Run route planning',
    ],
  },
  {
    version: '0.12.2',
    date: '2026-12-06',
    title: 'Flight-Style Route Date Range Picker & Fairgrounds/Venue Search',
    items: [
      'Replaced native date inputs on Route Planning with an interactive airport-flight style 2-month Departure & Return Date Range Picker (with working month/year navigation, auto-focus on the Departure month when selecting Return, range highlighting, and strict return >= departure validation)',
      'Added interactive Stop ETA Date & Time Pickers with quick-tap time slots',
      'Upgraded Verified Location search with Photon + Nominatim proximity-biased POI search plus 1-tap quick chips (Fairgrounds, Expo Center, Tractor Supply, Travel Stop, Walmart) so breeders find showgrounds, venues, and streets effortlessly',
    ],
  },
  {
    version: '0.12.1',
    date: '2026-12-06',
    title: 'Mobile Navigation & Small-Phone Responsiveness Overhaul',
    items: [
      'Renamed Dashboard to Barn with prominent 1-tap access to Litters & Kits, Record Breeding, OCR/PDF Import, Routes, and Cages & Feed',
      'Cleaned up the mobile bottom bar (Barn, Posts, For Sale, Breeders, More) — removed Litters from the bottom bar and fixed "For Sale" label truncation on small phones',
      'Completed a full small-screen (320px–390px) responsive audit across modals, date grids, KPI cards, search bars, action toolbars, and pedigree export certificates',
    ],
  },
  {
    version: '0.12.0',
    date: '2026-12-06',
    title: '6 Pedigree Export Themes, Breeder Names & Multi-Format OCR With Visual Preview Editor',
    items: [
      'Added 6 Pedigree Export Themes (Classic ARBA Forest, Royal Championship Gold, Vintage Parchment Heritage, Modern Ink-Saver Minimal, Botanical Farmhouse, and Pastel Meadow) with Print/Save Themed PDF and standalone Styled HTML export',
      'Added Breeder Name to every rabbit, ancestor, OCR import, sale transfer, and pedigree certificate header & cards',
      'Upgraded OCR & Import to accept PDFs (digital coordinate extraction + scanned PDF OCR), all image formats, CSV/TSV, JSON, and HTML files, fixing tall headers, desk margins, glued columns, ARBA dash weights (3-12), and sideways scans with 90° Rotate + Auto-Upscale + B&W filters',
      'Added a Live Interactive Pedigree Preview right on the Import screen so you can click and edit every detected rabbit before saving into your barn',
    ],
  },
  {
    version: '0.11.0',
    date: '2026-12-06',
    title: 'Rabbit Visual Photo Logs & Transfer With Sales',
    items: [
      'Added a dedicated Photo Log tab on every rabbit profile to track looks over time with Date Taken, auto-computed Age at Photo, Look Tags (Conformation, Growth, Show Table, Coat & Color, Ears & Crown, Nestbox), captions, and full-screen Lightbox',
      'Added Side-by-Side Photo Comparison so breeders can compare earlier vs. current photos to evaluate type, crown, ear carriage, and coat development',
      'Bundled Photo Logs directly into Sell & Transfer Pedigree so buyers preview and inherit the rabbit’s entire photo timeline alongside its 8-generation pedigree',
    ],
  },
  {
    version: '0.10.0',
    date: '2026-12-06',
    title: 'One-Click Pedigree Transfers When Selling Rabbits',
    items: [
      'Added "Sell & Transfer Pedigree" on every rabbit profile and on delivery pickups — send directly to another RabbitTree breeder or generate a shareable claim link (/transfer/token)',
      'Automatically snapshots up to 8 generations of pedigree ancestors, optionally marks the rabbit Sold, and logs sale income while preserving the seller’s historical breeding records',
      'Buyers preview the complete multi-generation tree and accept in 1 click to deep-clone the rabbit and all ancestors into their barn (with automatic shared-ancestor deduplication and incoming transfer notifications)',
    ],
  },
  {
    version: '0.9.0',
    date: '2026-12-06',
    title: 'Social Media Rabbitry Profiles, Public Profile Messaging & Pedigree Privacy',
    items: [
      'Upgraded Community & Public Profiles with custom Profile Pictures (avatars), Cover Banners, Bios, and social profile cards',
      'Enabled direct messaging on every public rabbitry profile (/r/slug) for both signed-in breeders and guest buyer inquiries',
      'Added Public / Private privacy controls on every rabbit pedigree so breeders choose which pedigrees are shareable online',
    ],
  },
  {
    version: '0.8.0',
    date: '2026-12-06',
    title: 'Verified Route Locations, Date/Time ETAs, Spot Reservations & Route Messaging',
    items: [
      'Upgraded Route Planning form with auto-search click-to-verify Towns, verified Street Addresses (with Open in Maps links), and Date & Time ETA pickers',
      'Added Rabbit Train Spot Reservations so breeders can reserve carrier holes at specific stops and drivers can Approve/Decline',
      'Added Route Hub with Broadcast Announcements to all reserved riders plus Individual Rider Messaging right from each route',
    ],
  },
  {
    version: '0.7.0',
    date: '2026-12-06',
    title: 'Dedicated For-Sale Marketplace Separated From Community Posts',
    items: [
      'Added a standalone For-Sale Marketplace (/marketplace) filterable by ARBA breed, sex, max price, location, and sort order',
      'Separated social Posts & Breed Groups (/community) cleanly from sale listings so neither page gets cluttered',
      'Added separate For Sale and Barn Posts tabs on every rabbitry’s Public Showcase (/r/slug)',
    ],
  },
  {
    version: '0.6.0',
    date: '2026-12-06',
    title: 'Deep Litter Journals, Batch Weighing, Barn Cages, Feed Inventory & Production Reports',
    items: [
      'Upgraded Litter Record Keeping with a timestamped Milestone Journal (eyes opened, fur pulled, tattooed, weaned, etc.), 1-screen Batch Kit Weigh-In, Survival %, and Harvest Yield summary',
      'Added Barn Ops page (/barn) with Cage/Hutch Map, live occupant tracking, Sanitization tracker, and Feed/Hay/Medical Inventory with low-stock alerts',
      'Added Production & Harvest Reports page (/reports) with Doe/Buck Performance Leaderboards, Meat Dress-Out Analytics, and Printable Barn Reports',
      'Added full JSON Backup Restore in Settings for complete 2-way data portability',
    ],
  },
  {
    version: '0.5.1',
    date: '2026-12-06',
    title: 'Full Edit Support Across Every Record',
    items: [
      'Added Edit buttons & modals for Rabbits, Weight Logs, Litters, Kits, Tasks, and custom Breed Chain Templates',
      'Added Edit buttons for Health Records, ARBA Show Entries, Finance Transactions, Contacts CRM, Community Posts, Delivery Routes, and Scheduled Pickups',
    ],
  },
  {
    version: '0.5.0',
    date: '2026-12-06',
    title: 'Delivery Routes, Rabbit Trains & Scheduled Pickups',
    items: [
      'Added dedicated Delivery Routes & Pickups page (/deliveries) built around real rabbitry transport workflows',
      'Added multi-stop Route & Show Run planner with open carrier spot counts, fees per hole, and public Rabbit Train sharing',
      'Added Pickup & Handoff tracker with Deposit / Balance Due at hand-off, Pedigree/Tattoo/Carrier checklists, auto-calendar reminders, and one-click Complete & Record Sale',
    ],
  },
  {
    version: '0.4.0',
    date: '2026-12-06',
    title: 'Rabbitry Community Feed, Breeder Connections & Direct Messages',
    items: [
      'Added Community Barn Feed with an "All Breeds" group plus dedicated Breed Groups so breeders can filter and post by breed',
      'Added post composer supporting photos, clickable linked rabbit cards, likes, and comments',
      'Added Breeder Directory to discover/connect with other rabbitries, Direct Messaging, and posts on Public Showcase pages (/r/slug)',
    ],
  },
  {
    version: '0.3.0',
    date: '2026-12-06',
    title: 'Feature Showcase Home Page & Interactive Help Center',
    items: [
      'Added interactive public Home Page with live Coat Color Genetics demo & feature explorer',
      'Added context-aware Help Drawer (?) on every screen with step-by-step guides & glossary',
      'Added full searchable Help Center (/help) and inline dismissible page guidance banners',
    ],
  },
  {
    version: '0.2.0',
    date: '2026-12-06',
    title: 'OCR Photo Pedigree Auto-Import',
    items: [
      'Added OCR Photo Pedigree Auto-Import with spatial & labeled 4-generation tree parsing',
      'Added Batch Scan mode, clipboard screenshot paste (Ctrl+V), and attach-to-existing-rabbit support',
      'Upgraded backend database engine for faster, rock-solid reliability',
    ],
  },
  {
    version: '0.1.0',
    date: '2026-12-06',
    title: 'Initial RabbitTree Release — Full Everbreed Parity',
    items: [
      'Launched Breeders, 4–8 Gen Pedigrees, Wright COI, Coat Genetics Lab, Litters & Kit Growth Charts',
      'Launched Automated Breed Chains, iCal (.ics) Sync, Printable QR Cage Cards, Health & ARBA Shows',
      'Launched Financial Ledger, Per-Breeder ROI, Contacts CRM, and Public For-Sale Showcase',
    ],
  },
];

export const PAGE_HELP_GUIDES: PageHelpGuide[] = [
  {
    routePattern: '/',
    title: 'Barn Overview',
    shortDescription:
      'Your daily barn command center showing active herd counts, litters & kits, due/overdue chores, withdrawal alerts, and profit summary.',
    steps: [
      'Check the top alert banner first for any active medication withdrawal windows before harvesting.',
      'Click the circle next to any upcoming barn task to check it off (recurring chores automatically schedule the next due date).',
      'Use the top Quick Action buttons to add a rabbit, scan a paper pedigree photo, record a breeding, or print QR cage cards.',
    ],
    tips: [
      'Every KPI card is clickable — click Active Herd, Active Litters, Barn Tasks, or Net Profit to jump directly to that section.',
      'If you lose Wi-Fi in the barn, RabbitTree switches to Offline Barn Mode so you can still view cached records.',
    ],
  },
  {
    routePattern: '/marketplace',
    title: 'Rabbits For Sale Marketplace',
    shortDescription:
      'Browse available rabbits across RabbitTree breeders by breed, sex, price, and location — or list your own rabbits for sale separately from social posts.',
    steps: [
      'Use the "Shop by Breed" panel on the left to browse All Breeds or narrow down to a specific ARBA breed.',
      'Filter by Sex, Max Price, or search by variety, city, or rabbitry name.',
      'Click "8-Gen Pedigree" on any rabbit to inspect its lineage, or "Message Seller" to inquire directly.',
      'Click "+ List a Rabbit For Sale" to publish one of your rabbits with a price and description, or use "Edit" / "Sold" on your own listings.',
    ],
    tips: [
      'Your For-Sale listings also appear automatically under the "For Sale" tab of your Public Rabbitry Showcase (/r/your-slug).',
    ],
  },
  {
    routePattern: '/barn',
    title: 'Barn Map, Cages & Feed Inventory',
    shortDescription:
      'Manage your physical cages/hutches (with automatic rabbit occupancy and sanitization dates) alongside feed, hay, bedding, and medical supply inventory.',
    steps: [
      'Add each cage or grow-out pen on the "Cage & Hutch Map" tab using the same Cage # you assign to rabbits (e.g., A-01, B-02).',
      'RabbitTree automatically displays which rabbits currently occupy each cage and highlights cages overdue for sanitization.',
      'Tap "Sanitized Today" after cleaning a hutch to log the date instantly.',
      'Switch to "Feed & Supply Inventory" to track pellet bags, hay bales, bedding, and medical supplies — use +/- buttons as you open bags and watch automatic Low Stock alerts.',
    ],
    tips: [
      'Mark empty quarantine pens with Status = Quarantine so incoming show or purchased stock stays isolated for 30 days.',
    ],
  },
  {
    routePattern: '/reports',
    title: 'Production Analytics & Harvest Reports',
    shortDescription:
      'Evaluate which does and bucks produce your healthiest, fastest-growing, most profitable litters, and print clean summary reports.',
    steps: [
      'Review the Doe & Buck Production Leaderboard to compare average litter size, kit survival rate %, total weaned kits, and net ROI.',
      'Inspect the Meat & Harvest Yield section for total processed fryers, live vs. dressed weight totals, and average dress-out percentage.',
      'Click "Print Barn Report" to save a clean PDF for annual records, 4-H/FFA project books, or farm accounting.',
    ],
    tips: [
      'Log kit weights and harvest weights inside each Litter page to keep your growth and dress-out averages razor-sharp.',
    ],
  },
  {
    routePattern: '/deliveries',
    title: 'Delivery Routes, Rabbit Trains & Pickups',
    shortDescription:
      'Coordinate barn pickups, ARBA show hand-offs, multi-stop delivery runs, and public community transport routes ("rabbit trains") in one place.',
    steps: [
      'Use "Plan Route" to map multi-stop delivery runs or show trips: type a town or street address, click a matching suggestion to mark it Verified, and choose exact Date & Time ETAs for each stop.',
      'On "Community Rabbit Trains", click "Reserve Spot" on any public route to pick your stop and carrier holes — once reserved, open the Route Hub to see driver announcements and message the driver directly.',
      'Drivers can click "Riders & Announcements" on any of their routes to Approve/Decline spot requests, send Broadcast Announcements to every reserved rider, or chat 1-on-1 with individual riders.',
      'Use "Pickups & Handoffs" to schedule barn pickups or show meetups with Deposit / Balance Due, Pedigree/Tattoo/Carrier checklists, and one-click Complete & Record Sale.',
    ],
    tips: [
      'Every scheduled pickup automatically creates a reminder on your Tasks list and syncs to your Apple/Google Calendar (.ics feed).',
      'Use the printable Trip Sheet button on any route to bring a clean paper manifest with stop times, buyer phone numbers, and balances due on the road.',
    ],
    glossary: [
      { term: 'Rabbit Train', definition: 'A community transport route where a breeder or transporter driving between cities or ARBA shows carries rabbits in spare carrier holes for other breeders.' },
      { term: 'Fee per Hole', definition: 'The transport cost charged per single carrier compartment ("hole") on a rabbit train.' },
    ],
  },
  {
    routePattern: '/community',
    title: 'Community Feed, Connections & Direct Messages',
    shortDescription:
      'Publish updates from your rabbitry, discover and follow other breeders, comment on posts, and message rabbitries directly.',
    steps: [
      'Use the Breed Groups panel on the left to view the "All Breeds" feed or filter into a specific ARBA Breed Group (e.g. Holland Lop, New Zealand, Mini Rex).',
      'Use the Post Composer to share updates, litter announcements, show wins, for-sale rabbits, questions, or transport requests with photos and linked rabbit cards.',
      'Open the "Connect" tab to search rabbitries by breed or location and click "Connect" to follow their posts.',
      'Use the "Messages" tab (or click "Message" on any rabbitry) to chat directly with other breeders about sales, stud services, or transport.',
    ],
    tips: [
      'Posts you publish here also appear automatically on your public rabbitry showcase page (/r/your-slug).',
      'Switch the feed filter to "Following" to focus strictly on updates from rabbitries you connected with.',
    ],
  },
  {
    routePattern: '/rabbits',
    title: 'Breeders & Herd Directory',
    shortDescription:
      'Manage every rabbit in your barn. Filter by sex, status, or search by name, ear tattoo, breed, color variety, or cage number.',
    steps: [
      'Click "+ Add Rabbit" to enter a new breeder manually, or "OCR Photo Import" to scan a paper pedigree photo.',
      'Check "Show pedigree-only ancestors" if you want to browse external grandparents/great-grandparents stored only for pedigree trees.',
      'Click any rabbit card to open its full profile, interactive 4–8 generation pedigree, weight chart, litters, and QR code.',
    ],
    tips: [
      'When entering a genotype (e.g., "aa BB CC Dd ee Enen"), RabbitTree automatically decodes the coat color phenotype underneath the input.',
      'Setting a rabbit status to "For Sale" automatically displays it on your Public Rabbitry Showcase page.',
    ],
    glossary: [
      { term: 'External Ancestor', definition: 'A rabbit you do not own (e.g., a great-grandsire) saved solely so it appears in pedigrees without cluttering your active herd count.' },
      { term: 'Ear Tattoo', definition: 'Unique permanent ID in the rabbit’s left ear used by ARBA shows and RabbitTree’s instant barn lookup.' },
    ],
  },
  {
    routePattern: '/rabbits/',
    title: 'Rabbit Profile & Pedigree Certificate',
    shortDescription:
      'Full individual record for one rabbit including photo upload, interactive 4–8 gen pedigree, weight curve, offspring, health logs, show legs, and net ROI.',
    steps: [
      'Hover or tap the rabbit’s avatar in the top-left to upload a photo straight from your phone or computer.',
      'Open the "Pedigree (4–8 Gen)" tab to inspect ancestors, click "+ Add" on any blank Sire/Dam slot, or click "Scan Pedigree Photo (OCR)" to auto-fill its tree.',
      'Click "Print 4-Gen PDF" for an ARBA-formatted printable certificate, or "Share 8-Gen Link" to copy a live web pedigree link for buyers.',
    ],
    tips: [
      'Click "Transfer JSON" on the Pedigree tab to export a portable file another RabbitTree user can import in one click.',
      'Log weights on the Weights tab to track junior growth toward ARBA senior weight standards.',
    ],
    glossary: [
      { term: 'Wright COI %', definition: 'Coefficient of Inbreeding — measures the probability that two alleles at a locus are identical by descent from shared ancestors (0% = outcross, 25% = full-sibling mating).' },
    ],
  },
  {
    routePattern: '/ocr-import',
    title: 'OCR Photo Pedigree Auto-Import',
    shortDescription:
      'Turn photos or screenshots of paper ARBA pedigrees, Evans sheets, or cage cards into structured digital rabbit & multi-generation pedigree records.',
    steps: [
      'Tap "Take Photo" on mobile, "Choose Image" on desktop, drag-and-drop a file, or press Ctrl+V to paste a screenshot.',
      'Wait a few seconds while Tesseract.js reads the text and maps bounding boxes into Subject, Parents, Grandparents, and Great-Grandparents.',
      'Choose whether to create a brand-new rabbit OR attach the scanned pedigree to an existing rabbit in your herd.',
      'Review and tweak any OCR typos (especially ear tattoos like 0 vs O), then click "Auto-Import Rabbit & Pedigree".',
    ],
    tips: [
      'Keep "Enhance contrast" checked for faint ink, xeroxed pedigrees, or dim barn lighting.',
      'Turn on "Batch mode" when digitizing a binder of paper pedigrees so you stay on this page between scans.',
      'You can also expand "Show / Edit Extracted OCR Text" to paste raw text copied from a PDF or Evans software and click "Re-Parse Text".',
    ],
  },
  {
    routePattern: '/pedigrees',
    title: 'Pedigree Studio & Test-Mating Lab',
    shortDescription:
      'Simulate potential pairings before breeding to evaluate inbreeding (COI %), inspect the projected 4-generation pedigree, and predict kit coat colors.',
    steps: [
      'Choose any Buck (Sire) and Doe (Dam) in the pair selector at the top.',
      'Check the Wright COI % badge and Shared Ancestors list to verify your linebreeding or outcrossing goals.',
      'Review the Punnett Square probability bars to see every expected kit coat color based on both parents’ genotypes.',
      'Scroll down to import a RabbitTree JSON pedigree file received from another breeder.',
    ],
    tips: [
      'Enter accurate genotypes on your bucks and does (e.g., "aa BB CC Dd ee Enen") for the sharpest color predictions.',
      'Unknown alleles can be written with an underscore (e.g., "A_ B_ C_ D_ E_").',
    ],
    glossary: [
      { term: 'A / B / C / D / E Loci', definition: 'The 5 core rabbit coat color genes: Agouti (A), Black/Chocolate (B), Color/Shaded/REW (C), Dense/Dilute (D), and Extension/Tort/Steel (E).' },
      { term: 'En & V Loci', definition: 'En controls Broken/Charlie spotting patterns (Enen = Broken, EnEn = Charlie). V controls Vienna/Blue-Eyed White (vv = BEW, Vv = Vienna carrier).' },
    ],
  },
  {
    routePattern: '/litters',
    title: 'Litters & Breeding Records',
    shortDescription:
      'Record breedings to kick off automated Breed Chains, monitor due dates, and track litters from kindling through weaning or harvest.',
    steps: [
      'Click "+ Record Breeding", select the Sire, Dam, Bred Date, fall-offs, and your preferred Breed Chain template.',
      'RabbitTree automatically calculates expected palpation (+14 days) and kindling (+31 days) dates and populates your Tasks list.',
      'Click any litter card to record palpation results, log kindling counts, weigh individual kits, or promote keepers to breeders.',
    ],
    tips: [
      'Use the "Meat Production Schedule" chain for commercial fryers, or "Standard ARBA Breed Chain" for show stock.',
    ],
  },
  {
    routePattern: '/litters/',
    title: 'Litter Detail, Kit Weights & Promotions',
    shortDescription:
      'Track every individual kit in a litter with tattoos, sexing, growth curves, harvest dress-out percentages, and one-click promotion to your main herd.',
    steps: [
      'Record palpation (Positive/Negative) at day 14, then enter Kindle Date and Born Alive/Dead counts to auto-generate kit rows.',
      'Click "Weigh" on any kit to log weights — RabbitTree calculates age in days automatically and plots every kit on the growth curve chart.',
      'Set a kit’s status to "Butchered" to enter Live & Dressed weights and see automatic Dress-Out %.',
      'Click "Promote" on any keeper kit to graduate it into your Breeders directory with Sire, Dam, DOB, and weight history already linked.',
    ],
    tips: [
      'Inline-edit kit tattoos and varieties directly in the table — changes save automatically when you tap outside the box.',
    ],
    glossary: [
      { term: 'Dress-Out %', definition: 'Dressed carcass weight divided by live weight × 100. Commercial meat rabbits typically yield 55%–62%.' },
    ],
  },
  {
    routePattern: '/tasks',
    title: 'Tasks, Breed Chains & Calendar Sync',
    shortDescription:
      'Stay ahead of palpations, nest boxes, kindlings, weaning dates, and recurring barn chores — synced directly to your phone’s calendar.',
    steps: [
      'Use the quick-add bar to create one-time or recurring barn chores (daily, weekly, biweekly, or monthly).',
      'Click the circle beside a task to complete it. Recurring tasks automatically create the next scheduled occurrence.',
      'Click "Copy iCal URL" and add it as a subscribed calendar in Apple Calendar, Google Calendar, or Outlook.',
      'Switch to the "Breed Chain Templates" tab to inspect the automated day-offset schedules triggered on each breeding.',
    ],
    tips: [
      'On iPhone: Settings → Calendar → Accounts → Add Account → Other → Add Subscribed Calendar, then paste your RabbitTree iCal URL.',
    ],
  },
  {
    routePattern: '/cage-cards',
    title: 'Printable QR Cage Cards & Barn Scanner',
    shortDescription:
      'Print clean 2-up cage cards with scannable QR codes and use your phone camera or ear tattoo lookup right at the hutches.',
    steps: [
      'Toggle which rabbits you want to print and choose whether to show Sire/Dam and Genotype on each card.',
      'Click "Print Cage Cards" — RabbitTree hides navigation menus automatically for crisp 2-up printing or PDF saving.',
      'At the barn, type an ear tattoo into Instant Barn Lookup or tap "Scan QR with Camera" to open that rabbit’s profile immediately.',
    ],
    tips: [
      'Laminate printed cage cards or slip them into clear plastic badge holders to keep them dry in the barn.',
    ],
  },
  {
    routePattern: '/health',
    title: 'Health & Medical Tracker',
    shortDescription:
      'Document treatments, medications, vaccinations, illnesses, and vet visits with built-in meat withdrawal tracking.',
    steps: [
      'Select a rabbit, record type, date, and treatment details on the left form.',
      'Enter Withdrawal Days for any medication given to meat stock — active withdrawal alerts will appear automatically on your Dashboard.',
      'Add a Follow-Up Date to auto-create a high-priority reminder task, and enter a Cost to automatically log it in your Finance expenses.',
    ],
    tips: [
      'Always verify medication withdrawal periods with your veterinarian for meat animals.',
    ],
  },
  {
    routePattern: '/shows',
    title: 'ARBA Shows & Grand Champion Legs',
    shortDescription:
      'Track show entries, placements, judges, and automatic ARBA Grand Champion leg qualification progress.',
    steps: [
      'Select your rabbit, enter the show name, judge, class (Senior / 6-8 / Junior), placement, and class size.',
      'Check "ARBA Leg Won" if the win met ARBA requirements (at least 5 rabbits and 3 exhibitors).',
      'Watch the Grand Champion Leg Tracker cards at the top automatically flag rabbits as "GC Eligible" once they hit 3+ legs with at least 1 senior leg and 2+ unique judges.',
    ],
    tips: [
      'Record judge remarks right after the show so you can reference coat, crown, and type feedback when planning future pairings.',
    ],
  },
  {
    routePattern: '/finances',
    title: 'Finances, Breeder ROI & Contacts CRM',
    shortDescription:
      'Track every dollar coming in and out of your rabbitry, measure per-breeder profitability, and manage buyers, waitlists, suppliers, and vets.',
    steps: [
      'Log Income (rabbit sales, meat, manure, stud fees) and Expenses (feed, hay, cages, shows, medical) on the Ledger tab.',
      'Link transactions to a specific Rabbit or Contact so RabbitTree can calculate exact Per-Breeder Profitability (ROI).',
      'Open "Charts & Breeder ROI" to view monthly cashflow bars and see which breeders generate the strongest net return.',
      'Use the "Contacts & Waitlist" tab to keep buyer inquiries, repeat customers, feed mills, and rabbit vets in one place.',
    ],
    tips: [
      'Export your full ledger as a CSV anytime from Settings for tax prep or spreadsheet analysis.',
    ],
  },
  {
    routePattern: '/settings',
    title: 'Rabbitry Settings, Showcase & Backups',
    shortDescription:
      'Customize your pedigree branding, preferred weight units, currency, public rabbitry showcase URL, and full data backups.',
    steps: [
      'Update your Rabbitry Name, Pedigree Prefix, ARBA #, and contact details — these appear on printed 4-gen pedigrees and your public showcase.',
      'Choose your preferred weight display unit (ARBA lbs & oz, decimal lbs, kg, or grams) and currency.',
      'Download a complete JSON backup or CSV spreadsheets of your Rabbits, Litters, and Finances anytime.',
    ],
    tips: [
      'Toggle "Enable Public Rabbitry Showcase" and share your /r/your-slug link on Facebook, Instagram, or your website so buyers can browse available rabbits and view live 8-gen pedigrees.',
    ],
  },
];

export function getHelpGuideForPath(pathname: string): PageHelpGuide {
  if (pathname === '/' || pathname === '') {
    return PAGE_HELP_GUIDES[0];
  }
  // Exact match first
  const exact = PAGE_HELP_GUIDES.find((g) => g.routePattern === pathname);
  if (exact) return exact;
  // Prefix match (e.g. /rabbits/rab_123 -> /rabbits/)
  const prefix = PAGE_HELP_GUIDES.find(
    (g) => g.routePattern.endsWith('/') && g.routePattern !== '/' && pathname.startsWith(g.routePattern)
  );
  if (prefix) return prefix;
  return PAGE_HELP_GUIDES[0];
}
