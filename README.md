# 🐇 RabbitTree

**RabbitTree** is a modern, self-hosted rabbitry management platform built for **Web, iOS, and Android** (PWA + Capacitor) with full **Everbreed** parity — designed to deploy effortlessly on a **Pterodactyl Node.js VPS** in a single process.

---

## Feature Parity Highlights

- **Breeders & Herd Directory** — Full profiles (Prefix, Tattoo, ARBA Reg #, GC #, Sex, 50+ ARBA Breeds, Variety, Genotype decoder, DOB, Cage #, Weight history charts, Photo uploads, For-Sale listings).
- **Pedigrees (4–8 Gen) & Genetics Lab**
  - Interactive multi-generation pedigree tree (up to **8 generations** digitally, **4-generation** branded printable ARBA PDF certificate).
  - Inline ancestor creation directly on empty pedigree slots.
  - **Wright's Coefficient of Inbreeding (COI %)** + common ancestor breakdown.
  - **Test-Mating Simulator** with **Punnett Square Coat Color Predictor** (`A`, `B`, `C`, `D`, `E`, `En`, `V` loci).
  - **OCR Photo Pedigree Auto-Import** — Snap, upload, or paste (`Ctrl+V`) photos of paper ARBA/Evans pedigrees or cage cards using local Tesseract.js OCR (plus optional Vision AI boost via `GEMINI_API_KEY`) to auto-extract and import up to 4 generations directly into a new or existing rabbit.
  - Shareable public 8-gen pedigree URLs (`/p/:shareToken`) and JSON pedigree transfer export/import.
- **Litters, Kits & Growth Tracking**
  - Log breedings → automatically generates **Breed Chain** tasks (palpation, nest box, expected kindling, weaning, sexing).
  - Individual kit tracking (tattoo, sex, color, status: growing / kept / for sale / sold / butchered / fostered / died).
  - Multi-kit **Growth Curve Charts** (grams vs. age in days), **Harvest Dress-Out %** tracking, and one-click **Promote Kit to Breeder** (preserves Sire, Dam, DOB, and weight logs).
- **Tasks, Schedules & External Calendar Sync**
  - Automated Breed Chain templates (Standard ARBA & Meat Production built-in) + recurring barn chores.
  - **RFC 5545 iCalendar (`.ics`) feed** for direct subscription in Apple Calendar, Google Calendar, or Outlook.
- **Cage Cards & QR Code Scanner**
  - Customizable printable 2-up cage cards with scannable QR codes linking straight to each rabbit's profile.
  - Built-in live camera QR scanner & instant ear-tattoo barn lookup.
- **Health & Medical Tracker**
  - Treatments, medications, vaccines, illnesses, vet visits, automatic **Meat Withdrawal Alerts**, auto-created follow-up tasks, and automatic medical expense logging.
- **ARBA Shows & Grand Champion Leg Tracker**
  - Track placements, judges, class sizes, remarks, and automatic ARBA GC eligibility (3+ legs, ≥1 senior leg, ≥2 unique judges).
- **Finances Ledger, Breeder ROI & Contacts CRM**
  - Income & expense ledger, monthly cashflow chart, **Per-Breeder Profitability (ROI)** breakdown, and Buyer/Waitlist/Supplier/Vet directory.
- **Public Rabbitry Showcase & Data Portability**
  - Public rabbitry profile & available-for-sale showcase (`/r/:slug`).
  - Full JSON backup export + CSV exports (Rabbits, Litters, Finances).
  - Offline barn mode (client-side GET caching so records stay readable without Wi-Fi).

---

## Architecture

```
rabbittree/
├── packages/shared/   # Shared TypeScript types, Zod schemas, Genetics engine, Wright COI calculator
├── apps/api/          # Express 5 + SQLite (WAL) REST API + serves built web app in production
└── apps/web/          # React 19 + Vite + Tailwind v4 + Recharts + Capacitor (Web, iOS, Android)
```

---

## Local Development

Install Node.js 22.13 or newer before running these commands.

```bash
npm install
npm run dev
```
- Web UI: `http://localhost:5173`
- API Server: `http://localhost:3000/api/v1/healthcheck`

Run all unit & API integration tests:
```bash
npm test
npm run test:web
```

For responsive browser tests using a disposable database: build the app, run `npx playwright install chromium`, then `npm run test:browser`. Check the startup JavaScript budget with `npm run check:web-budget`.

On HTTPS, the web app caches its shell and core barn screens after a connected visit. The first visit needs a connection, and offline records must have been viewed or loaded earlier. The browser worker does not cache API or upload responses; app data uses RabbitTree’s separate offline cache. Native apps use their packaged web files instead.

---

## Deploying on Pterodactyl VPS (Node.js Egg)

RabbitTree runs the **REST API + SQLite database + built Web UI** from a **single Node.js process** and automatically respects Pterodactyl's `SERVER_PORT` (or `PORT`) environment variable.

1. Use a **Node.js 22.13 or later** Pterodactyl egg (Node.js 20 is not supported) and point the Git repo to `https://github.com/DWAA1660/rabittree`.
2. Set Environment Variables in Pterodactyl:
   - `NODE_ENV=production`
   - `JWT_SECRET=<long-random-secret>`
   - `PUBLIC_URL=https://your-domain.com`
   - `DATABASE_PATH=./data/rabbittree.db`
3. **Install / Build Command**:
   ```bash
   npm install && npm run build
   ```
4. **Startup Command**:
   ```bash
   npm start
   ```

Your SQLite database and uploaded photos persist safely inside `./data/`.

---

## Building Native iOS & Android Apps (Capacitor)

The `apps/web` frontend is pre-configured with Capacitor (`com.rabbittree.app`).

1. Point the native build to your public Pterodactyl VPS URL:
   ```bash
   cd apps/web
   VITE_API_BASE_URL=https://your-rabbittree-domain.com npm run build
   ```
   Use the publicly reachable HTTPS origin for this setting. If the public website and API use
   different origins, also set `VITE_PUBLIC_URL=https://your-public-rabbittree-domain.com` so
   shared links and printed QR codes point at the public website. Calendar subscriptions use
   the configured API host.
2. Add native platforms (one-time):
   ```bash
   npm install @capacitor/ios @capacitor/android
   npx cap add ios
   npx cap add android
   ```
3. Sync and open in Xcode / Android Studio:
   ```bash
   npx cap sync
   npx cap open ios      # macOS + Xcode
   npx cap open android  # Android Studio
   ```

### Password reset email

Set `PUBLIC_URL` to your public HTTPS origin, `RESEND_API_KEY` to an email-sending
key, and `PASSWORD_RESET_FROM` to a sender on your verified Resend domain. Restart
the API after setting these environment variables. Keep email click tracking disabled
for this sender so reset links are not rewritten by the provider. Without all three settings,
the reset form directs users to support; other sign-in flows are unaffected.
Reset links expire in 30 minutes, can only be used once, and invalidate existing
sessions when a password is changed. A new link can be sent after 5 minutes.

To verify delivery after deployment, request a reset for a disposable QA account whose
inbox you control. On desktop and mobile, open the email link, confirm the app removes
the token from the address bar, set a new password, and sign in with it. Reopen the same
email link and confirm it points to the request-new-link flow. On each native platform,
start from the app, open the email on that device, and complete the reset in the system
browser; then return to the app and sign in with the new password. Do not use a real user
account or include reset links, passwords, or API keys in QA records.
