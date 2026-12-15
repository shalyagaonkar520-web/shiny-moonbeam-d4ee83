# YLP TAXI

A small taxi-booking system for **Yellapur, Karnataka**. It has three screens on one backend:

| Screen | URL | Who |
|---|---|---|
| Customer | `/` | Anyone: map, pickup, destination, fare, book, track, OTP |
| Driver | `/driver` | Drivers: online/offline, flashing ride alerts, accept, navigate, OTP, complete |
| Admin | `/admin` | Owner: stats, bookings, live map, drivers, fare settings, audit log |

> **Before paid passenger trips:** confirm the Karnataka transport permits, vehicle authorisation (commercial/taxi permits) and passenger insurance. Until then keep `TEST_MODE=true`, which puts a TEST MODE badge on every screen.

---

## 1. Folder structure

```
ylp-taxi/
├── server/                 Node.js + Express + Socket.IO + PostgreSQL
│   ├── migrations/001_init.sql   database schema (tables, indexes, constraints)
│   ├── src/
│   │   ├── index.js        start-up: database, migrations, first accounts, HTTP + socket
│   │   ├── app.js          Express app, security headers, routes, serves the web build
│   │   ├── config.js       every setting, read from environment variables
│   │   ├── db.js           pool, transactions, migration runner
│   │   ├── auth.js         bcrypt passwords, JWT cookies, roles, CSRF origin check
│   │   ├── rides.js        ride lifecycle (state machine, atomic accept, OTP, completion)
│   │   ├── fare.js         the only fare calculation
│   │   ├── otp.js          4-digit code: HMAC hash + encrypted copy for the customer screen
│   │   ├── geo.js          OpenStreetMap: Nominatim, Overpass, OSRM routing, caching
│   │   ├── telegram.js     Telegram notifications
│   │   ├── realtime.js     Socket.IO rooms (customer, driver, drivers, admins)
│   │   ├── jobs.js         expiry of unanswered requests, stale drivers, cache cleanup
│   │   ├── seed.js         creates the first admin/driver from environment variables
│   │   └── routes/         public, customer, auth, driver, admin
│   └── test/flow.test.js   backend tests on a real PostgreSQL
├── web/                    React + Vite + Tailwind + Leaflet
│   └── src/ customer/ driver/ admin/ common/
├── scripts/
│   ├── dev.mjs             runs API + web together for development
│   └── e2e-ui.mjs          browser test: customer, driver, admin sessions, all 17 steps
├── Dockerfile, docker-compose.yml, .env.example
```

## 2. Run it on your computer (development)

You need **Node.js 20 or newer**. PostgreSQL is optional in development: if `DATABASE_URL` is empty, a real PostgreSQL is started automatically in `ylp-taxi/.pgdata`.

```bash
cd ylp-taxi
npm install
cp .env.example .env        # then edit .env (see section 4); in development set NODE_ENV=development
npm run dev
```

- Customer: http://localhost:5180/
- Driver: http://localhost:5180/driver
- Admin: http://localhost:5180/admin

The first admin and driver are created from `BOOTSTRAP_*` in `.env`. They must change their password at first login.

To run it the production way on your computer: `npm run build && npm start`, then open http://localhost:4000.

## 3. Tests

```bash
npm test          # backend: 7 tests on a temporary real PostgreSQL
npm run build && npm run e2e   # browser: customer + driver + admin, the full 17-step scenario
```

The browser test needs Playwright with Chromium (`npx playwright install chromium`). Screenshots go to `e2e-shots/`. Both tests use throwaway accounts and a temporary database, and switch off outside map services so they give the same result every time.

## 4. Settings (`.env`)

| Variable | Needed | What |
|---|---|---|
| `DATABASE_URL` | production | PostgreSQL connection string |
| `JWT_SECRET`, `OTP_SECRET` | production | random strings, 32+ characters |
| `BOOTSTRAP_ADMIN_EMAIL` / `_PASSWORD` | first start | first admin account |
| `BOOTSTRAP_DRIVER_EMAIL` / `_PASSWORD` | first start | first driver account |
| `TELEGRAM_BOT_TOKEN` | optional | from @BotFather |
| `TELEGRAM_DRIVER_CHAT_ID`, `TELEGRAM_ADMIN_CHAT_ID` | optional | where messages go |
| `NOMINATIM_CONTACT` | yes | a real email or website. Nominatim refuses requests without it (403) |
| `PUBLIC_URL` | production | your site address |
| `ROUTING_URL` | production | your OSRM server (the default public demo is for testing only) |
| `TILE_URL` | heavy use | a tile provider (the default OSM server is for light use only) |
| `TEST_MODE` | | `true` = TEST MODE badge; Telegram messages are printed if no bot is set |
| `SEARCH_TIMEOUT_SEC`, `OTP_TTL_MIN`, `OTP_MAX_ATTEMPTS` | | ride rules (defaults in `.env.example`) |
| `PLACES_RADIUS_KM`, `PLACES_TILES`, `PLACES_AUTO_SYNC`, `OVERPASS_URLS` | | the local place copy: every named OpenStreetMap place within 20 km of Yellapur, downloaded in 3×3 tiles from the listed Overpass servers (tried in order, retried until one answers), refreshed weekly. Count and refresh button in **Admin → Service area** |
| `PHOTON_URL` | | OpenStreetMap search made for typing (komoot's public server by default; fair use only) |
| `GPS_MAX_ACCURACY_M`, `GPS_MIN_STEP_M`, `GPS_MAX_KMH` | | distance counting during a ride: fixes worse than 50 m are ignored, moves under 15 m are drift, faster than 130 km/h is a GPS jump |
| `GEO_RATE_PER_MIN`, `BOOK_RATE_PER_10MIN` | | per-address limits on quotes/place search (60) and new bookings (8) |
| — | | **Admin → Ride rules**: "OTP only near the customer" and "Complete ride only near the destination", each on/off with a distance in metres (both on, 500 m, by default). `PICKUP_RADIUS_M` is no longer used. |
| `SERVICE_RADIUS_KM`, `MAX_TRIP_KM` | | only the starting values; the service area and longest trip are set in **Admin → Service area** (default: all over India, trips up to 40 km) |

Passwords, tokens and secrets live only in `.env` / the server environment. Nothing secret is in the web app or the repository.

## 5. Deploy (production)

YLP TAXI needs a server that keeps running, because of the live socket connections. It will not run on Vercel's free functions. Any small VPS (1 GB RAM) or a container host works.

**With Docker:**
```bash
cp .env.example .env    # fill in POSTGRES_PASSWORD, JWT_SECRET, OTP_SECRET, BOOTSTRAP_*, NOMINATIM_CONTACT, PUBLIC_URL
docker compose up -d --build
```
Put HTTPS in front with Caddy or nginx (for example Caddy: `taxi.example.com { reverse_proxy localhost:4000 }`). Keep `TRUST_PROXY=1`. HTTPS is required: phones only share GPS location over HTTPS.

**Without Docker:** install PostgreSQL (create the database with UTF-8 encoding), set `DATABASE_URL`, then `npm ci && npm run build && npm start` under a process manager (systemd or pm2).

Migrations run automatically on start (`npm run migrate -w server` runs them by hand). `npm run seed -w server` creates the first accounts without starting the server.

**OpenStreetMap services in production:**
- **Routing:** the public OSRM demo server is not for production. Run OSRM with the India/Karnataka extract (Docker image `osrm/osrm-backend`), or use a hosted OSRM-compatible service, and set `ROUTING_URL`. If routing is unreachable, the app falls back to a straight-line estimate and labels it as one.
- **Geocoding:** public Nominatim allows at most 1 request per second, which the server enforces, and it requires `NOMINATIM_CONTACT`. Results are cached in the database. For more traffic, self-host Nominatim or use a provider, and set `NOMINATIM_URL`.
- **Places:** search uses a local list of about 300 places within 20 km of Yellapur. It combines two open sources: 148 from **OpenStreetMap** (villages, roads, rivers, viewpoints; `npm run places:import -w server -- <southern-zone-latest.osm.pbf> --radius 20`, or the weekly Overpass refresh) and 152 shops, schools, banks, hotels and temples from **Overture Maps** (Meta, Microsoft, Foursquare; CDLA-Permissive-2.0 / Apache-2.0 / CC0). The Overture file is saved at `server/data/overture-yellapur.csv`; on a new server run `npm run places:overture -w server -- data/overture-yellapur.csv`. To refresh it: `pip install duckdb`, then `python server/scripts/overture_places.py <release> out.csv` (releases are listed at docs.overturemaps.org). The OpenStreetMap refresh never deletes the Overture rows. Google Maps data is not used: its terms do not allow copying or storing places. Place search only shows places within the admin-set distance of the pickup (default 20 km).
- **Tiles:** for real traffic use a tile provider and set `TILE_URL`. Keep the attribution, which the map shows.

## 6. How it works

**Ride states** (enforced only on the server):
`BOOKING_CREATED → DRIVER_SEARCHING → DRIVER_ACCEPTED → DRIVER_ARRIVING → PICKUP_OTP_VERIFIED → RIDE_IN_PROGRESS → COMPLETED`,
plus `CANCELLED`, `EXPIRED`, `NO_DRIVER_AVAILABLE`.

- **One driver per ride:** acceptance is a single `UPDATE … WHERE status='DRIVER_SEARCHING' AND driver_id IS NULL` in a transaction, so the first driver wins and everyone else gets "already taken". Unique indexes also stop a customer or a driver from having two live rides.
- **Fare:** calculated only on the server: `max(minimum, base + per_km × km) + additional`. The waiting charge (`waiting_per_min` after `free_wait_minutes`, counted from when the driver comes within 150 m of the pickup) is added at completion. Admin price changes apply to new bookings immediately. Each booking keeps the price list it was quoted with.
- **OTP:** 4 random digits, stored as an HMAC hash and checked on the server. An encrypted copy is kept so only the customer's own screen can show it. It never reaches the driver. It expires (`OTP_TTL_MIN`), locks after `OTP_MAX_ATTEMPTS` wrong tries, and the customer can generate a new one (up to 5 times). The driver must be within `PICKUP_RADIUS_M` of the pickup to verify it.
- **Unanswered requests** become `NO_DRIVER_AVAILABLE` after `SEARCH_TIMEOUT_SEC`. The customer can retry with one tap.
- **Live tracking:** the driver's phone sends GPS every few seconds while online. The customer and admin receive it over Socket.IO. If the socket drops, the customer screen polls every 10 s.
- **Driver alerts:** a flashing card, a repeating beep and vibration until the driver accepts or rejects, or the request expires. A system notification shows when the tab is in the background and the phone allows it. Sound starts only after the driver taps "Go online", because browsers block sound otherwise. Full background push with the screen off (Web Push/VAPID) is **not** built: keep the driver screen open.
- **Customers** have no password: name and mobile number, remembered by a secure cookie. The driver sees them only after accepting.
- **Security:** bcrypt (cost 12) password hashes. httpOnly SameSite JWT cookies. Accounts re-checked on every request. Role checks on every route and socket. Origin check on state-changing requests. Rate limits (login, booking, OTP, place search). Login lockout after 5 wrong passwords. Input validation (zod). Strict security headers (CSP). Audit log for admin actions.

## 7. API

All JSON. Staff and customer identity are cookies set by the server.

| Method | Path | Who | What |
|---|---|---|---|
| GET | `/api/config` | anyone | brand, map settings, current fare settings |
| GET | `/api/places/all` | anyone | named OpenStreetMap places inside Yellapur |
| GET | `/api/places/search?q=` | anyone | place search, limited to the service area |
| GET | `/api/places/reverse?lat=&lng=` | anyone | address for a point |
| POST | `/api/quote` `{pickup,drop}` | anyone | route, distance, time, fare (server-calculated) |
| POST | `/api/route` `{pickup,drop}` | anyone | route line only |
| POST | `/api/customer/session` `{name,phone}` | anyone | start/resume a customer session |
| POST | `/api/customer/bookings` `{pickup,drop}` | customer | book (creates ride ID, OTP, alerts drivers, Telegram) |
| GET | `/api/customer/bookings/active` | customer | current ride |
| GET | `/api/customer/bookings/:id` | customer | own ride |
| POST | `/api/customer/bookings/:id/cancel` | customer | cancel before pickup |
| POST | `/api/customer/bookings/:id/otp/regenerate` | customer | new pickup code |
| POST | `/api/auth/login` `{email,password,role}` | staff | log in |
| POST | `/api/auth/change-password` | staff | required at first login |
| POST | `/api/auth/logout`, GET `/api/auth/me` | staff | |
| GET | `/api/driver/state` | driver | profile, active ride, open requests, history |
| POST | `/api/driver/online` `{online}` | driver | go online/offline |
| POST | `/api/driver/location` `{lat,lng}` | driver | live position |
| POST | `/api/driver/bookings/:id/accept` `reject` `start` `verify-otp {otp}` `complete` `cancel` | driver | ride actions |
| GET | `/api/admin/stats` | admin | dashboard numbers |
| GET/PUT | `/api/admin/fare` | admin | fare settings |
| GET | `/api/admin/places` | admin | how many places are saved for search, by type, and the last download |
| POST | `/api/admin/places/sync` | admin | download the place list again now |
| GET/PUT | `/api/admin/ride-rules` | admin | location checks for the pickup OTP and for completing a ride (on/off + metres) |
| GET/PUT | `/api/admin/service-area` | admin | where bookings are allowed: `india`, or `radius` km around Yellapur; plus the longest trip |
| GET | `/api/admin/bookings?filter=all\|active\|completed\|cancelled` | admin | bookings |
| GET | `/api/admin/bookings/:id`, POST `…/cancel` | admin | detail with timeline, cancel |
| GET/POST | `/api/admin/drivers`, PATCH `/api/admin/drivers/:id` | admin | add, edit, (de)activate, reset password |
| GET | `/api/admin/live` | admin | online drivers + active rides |
| GET | `/api/admin/audit` | admin | admin action log |
| GET | `/api/health` | anyone | database check |

Socket.IO events (server → browser): `ride:new`, `ride:gone` (drivers); `booking:update` (customer, assigned driver, admins); `driver:location`; `booking:arrived`; `driver:status`; `fare:update`.

## Quick ride and app lock

- **Quick ride** is the default on the customer screen: only a pickup, the customer tells the rider where to go, and the fare is the meter (₹/km travelled, minimum fare). The top button switches to **Destination** (pickup + destination, approx fare shown). Quick rides skip the "complete only near the destination" rule.
- **App lock** (Admin → App lock): when on, customers see "Coming soon". The **Login with ID** button at the top accepts only IDs and passwords created on that admin screen (6+ characters, stored hashed; switching an ID off or removing it stops it at once). Riders and the admin are not affected. Endpoints: `POST /api/access/login`, `GET/PUT /api/admin/app-lock`, `POST/PUT/DELETE /api/admin/access-users`. Locked requests get HTTP 423 `app_locked`.
