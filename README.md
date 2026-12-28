# Trial Class Booking

A booking app for free trial classes. A parent in the US, UK or Ireland picks a date and a time in their own time zone. The system assigns one of 10 mentors in India, enforces a limit of 2 classes per mentor per day, and confirms the class to both sides. Each side sees the time in their own zone, and the class gets a dummy link.

- **Frontend:** React + TypeScript (Vite), plain CSS, mobile-first
- **Backend:** Node.js + Express + TypeScript
- **Database:** SQLite via `better-sqlite3`
- **Time handling:** Luxon, with UTC storage and IANA zones only
- **Validation:** zod
- **Tests:** vitest + supertest (server), vitest + Testing Library (web)

The design reasoning, requirements checklist and edge-case table are in [docs/PLAN.md](docs/PLAN.md). This README describes what the code does today.

## Contents

1. [Prerequisites](#prerequisites)
2. [Install](#install)
3. [Configure](#configure)
4. [Run](#run)
5. [Test](#test)
6. [Seed data](#seed-data)
7. [Environment variables](#environment-variables)
8. [API](#api)
9. [Architecture](#architecture)
10. [Assumptions](#assumptions)
11. [Trade-offs](#trade-offs)
12. [Known limitations](#known-limitations)
13. [How similar booking systems work](#how-similar-booking-systems-work)
14. [What I chose not to build](#what-i-chose-not-to-build)

## Prerequisites

- **Node.js 20 or newer** (the `engines` field requires `>=20`; the setup below was verified on Node 24).
- **npm 10 or newer**, which comes with Node. The repo uses npm workspaces.
- A C/C++ toolchain is only needed if `better-sqlite3` has no prebuilt binary for your platform. On the verified setup, `npm ci` installed with no compiler.
- No external database or services. SQLite is a file, created on first run.

## Install

```bash
npm ci          # installs the root, server/ and web/ workspaces together
```

Use `npm install` instead if you want to update the lockfile.

## Configure

The defaults work out of the box, so configuration is optional.

The server reads **plain process environment variables**. It does not load a `.env` file, so export variables in your shell or put them before the command:

```bash
PORT=4100 BOOKING_WINDOW_DAYS=21 npm run dev:server
```

All variables are listed under [Environment variables](#environment-variables). They are validated at start-up, and the server exits with a readable message if one is invalid.

The one web setting is `API_URL`, which is where the Vite dev and preview servers proxy `/api` requests. It defaults to `http://localhost:4000`. Set it if you change the API `PORT`:

```bash
API_URL=http://localhost:4100 npm run dev:web
```

## Run

### Development (both apps)

```bash
npm run dev
```

| Service | URL |
|---|---|
| Web (Vite) | http://localhost:5173 |
| API (Express, auto-restarts) | http://localhost:4000 |

Vite proxies `/api` to the API, so there is no CORS setup. On the first start the server seeds the 10 mentors if the database is empty. You can also run one app on its own with `npm run dev:server` or `npm run dev:web`.

Routes in the web app:

| Route | Page |
|---|---|
| `/` | Pick a time zone, a date and a slot, then book |
| `/bookings/:id` | Confirmation: parent's local time, mentor, class link, both confirmation messages |
| `/mentors` | Mentor schedule in IST, with "N of 2 classes today" |

### Production-style build

```bash
npm run build                          # type-checks and builds both workspaces
npm start -w server                    # API on :4000, runs server/dist
npm run preview -w web                 # static web build on :4173, proxies /api to :4000
```

`npm start` needs `npm run build` first. The server does not serve the web build. Put a static host or reverse proxy in front of both for a real deployment.

### Where the database goes

`DATABASE_PATH` is relative to the **server's working directory**. Through the npm scripts that is `server/`, so the default database is `server/data/booking.db` (plus `-wal` and `-shm` files). `data/` and `*.db*` are git-ignored. Delete the folder to start over.

## Test

```bash
npm test                 # server and web
npm run typecheck        # tsc --noEmit in both workspaces
npm test -w server       # server only
npm test -w web          # web only
```

The last full run: 8 server test files (97 tests) and 2 web test files (17 tests), all passing. The server tests use in-memory SQLite and an injected, frozen clock, so they do not depend on today's date or on the machine's time zone. They cover:

| File | What it covers |
|---|---|
| `time.test.ts` | IANA validation, formatting, abbreviation-plus-offset labels, slot generation |
| `dst.test.ts` | US and UK/Ireland DST, "gap weeks" when the two differ, Arizona and Hawaii (no DST), 23-hour and 25-hour days, the repeated 1 AM hour, Irish vs Indian "IST" |
| `dateBoundary.test.ts` | Parent date ≠ UTC date ≠ IST date, and the daily limit following the IST date |
| `dailyLimit.test.ts` | Third booking refused, load spread between mentors |
| `fullyBooked.test.ts` | Full slot returns 409 with alternatives; nothing left in the window |
| `availability.test.ts` | Slots, availability, alternatives and mentors endpoints |
| `booking.test.ts` | Booking validation and errors, the IST-midnight class, parallel in-process requests |
| `concurrency.test.ts` | A real race across separate SQLite connections using worker threads on a file database, plus direct constraint checks that bypass the application code |
| `web/src/lib/time.test.ts`, `web/src/pages/BookPage.test.tsx` | Display helpers and the booking page states |

## Seed data

`npm run seed` is a thin wrapper over `server/src/db/seed.ts`. Extra arguments go after `--`:

```bash
npm run seed                    # seed the 10 mentors if the database has none
npm run seed -- --reset         # wipe all data (bookings, notifications, mentors), then re-seed
npm run seed -- --demo          # also create demo bookings so "fully booked" states are visible
npm run seed -- --reset --demo  # clean slate plus demo bookings
```

The server also seeds mentors automatically on first start, so seeding by hand is optional.

**Mentors.** There are 10, all in `Asia/Kolkata`, working **every day** in two back-to-back shifts defined in `server/src/db/seedData.ts`:

| Shift | Mentors | IST | UTC | Class start times (UTC) |
|---|---|---|---|---|
| UK/EU | Ananya Sharma, Rohan Mehta, Priya Iyer, Arjun Nair, Kavya Reddy | 14:30–00:30 | 09:00–19:00 | 09:00 … 18:00 |
| Americas | Vikram Singh, Sneha Kulkarni, Aditya Rao, Meera Pillai, Karan Joshi | 00:30–08:30 | 19:00–03:00 | 19:00 … 02:00 |

The shifts meet exactly, so every whole-hour UTC start from 09:00 to 02:00 is bookable and there is no gap. Start times from 03:00 to 08:00 UTC are not offered by design. 10 mentors × 2 classes means a capacity of **20 classes per IST day**.

**Demo bookings (`--demo`).** They are relative to today's date in IST, so they never go stale:

- In 2 days, the 21:30 IST class is fully booked (all 5 UK/EU mentors).
- In 3 days, the 20:30 and 21:30 IST classes are fully booked. Every UK/EU mentor then has 2 classes, so the whole UK/EU shift is unavailable that day.

## Environment variables

Defined and validated in `server/src/config.ts`.

| Variable | Default | Allowed | Meaning |
|---|---|---|---|
| `PORT` | `4000` | 1–65535 | API port |
| `DATABASE_PATH` | `./data/booking.db` | any path | SQLite file, relative to the server's working directory. The folder is created if missing. `:memory:` works but is wiped on exit |
| `BOOKING_WINDOW_DAYS` | `14` | 1–90 | How far ahead parents can book |
| `MIN_NOTICE_MINUTES` | `120` | 0–10080 | Minimum lead time before a class starts |
| `CLASS_LINK_BASE_URL` | `https://class.codeyoung.example` | valid URL | Base for the dummy class links. A trailing slash is removed |
| `API_URL` | `http://localhost:4000` | URL | Web workspace only: where Vite proxies `/api` |

## API

Base path: `/api`. All requests and responses are JSON. The server uses the **server clock** for "now" and never trusts the client's.

Time rules for every endpoint:

- `startUtc` is an ISO-8601 instant, for example `2027-03-16T20:00:00Z`. Offsets such as `-04:00` are accepted and normalised to UTC.
- `timezone` must be an **IANA name** (`America/New_York`). Abbreviations like `EST` and offsets like `UTC+5` are rejected.
- Classes are 60 minutes and start on whole UTC hours.
- Bookings are made by UTC instant, never by local wall-clock time. That removes the ambiguous and nonexistent times around DST changes.

### Errors

Every error has the same shape:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "…", "details": [] } }
```

`details` is present only when there is more to say.

| HTTP | `code` | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Bad or missing fields, invalid email, invalid time zone, bad date, malformed JSON. `details` is `[{ field, message }]` |
| 404 | `NOT_FOUND` | Unknown booking, mentor or route |
| 409 | `SLOT_UNAVAILABLE` | No mentor is free. `details.reason` is `FULLY_BOOKED` or `NO_MENTOR_WORKING`. `details.alternatives` lists the nearest open slots |
| 409 | `DUPLICATE_BOOKING` | This email already has a class at that time (for example a double-click) |
| 422 | `SLOT_NOT_ON_GRID` | `startUtc` is not a whole-hour slot |
| 422 | `OUTSIDE_BOOKING_WINDOW` | In the past, sooner than the minimum notice, or beyond the window. `details` has `windowStartUtc` and `windowEndUtc` |
| 500 | `INTERNAL_ERROR` | Unexpected. The detail is logged on the server only |

### `GET /api/health`

```json
{ "status": "ok" }
```

### `GET /api/config`

Public booking rules for the UI.

```json
{ "slotMinutes": 60, "maxClassesPerMentorPerDay": 2, "bookingWindowDays": 14, "minNoticeMinutes": 120 }
```

### `GET /api/availability?timezone=America/New_York`

Every parent-local day in the booking window, with its open-slot count. This drives the date strip.

```json
{
  "timezone": "America/New_York",
  "bookingWindow": { "startUtc": "…", "endUtc": "…" },
  "days": [{ "date": "2026-12-30", "availableSlots": 18, "totalSlots": 18 }]
}
```

### `GET /api/slots?date=2026-12-30&timezone=America/New_York`

Every slot on that **parent-local** date that any mentor works, including full ones (`available: false`) so the UI can explain them. `nextAvailable` is set only when the day has no open slot.

```json
{
  "date": "2026-12-30",
  "timezone": "America/New_York",
  "slots": [{ "startUtc": "2026-12-30T20:00:00.000Z", "endUtc": "2026-12-30T21:00:00.000Z", "available": true }],
  "nextAvailable": null
}
```

On DST days the parent's day is 23 or 25 hours long, and both 1 AM slots appear on a fall-back night.

### `GET /api/alternatives?startUtc=2026-12-30T20:00:00Z`

The nearest open slots (up to 6, before or after) to a time, in chronological order. This is the same logic used for the 409 response.

```json
{ "alternatives": [{ "startUtc": "…", "endUtc": "…", "available": true }] }
```

### `POST /api/bookings`

```json
{
  "startUtc": "2026-12-30T20:00:00Z",
  "timezone": "America/New_York",
  "parentName": "Jo Smith",
  "parentEmail": "jo@example.com",
  "childName": "Sam"
}
```

Names are trimmed and limited to 100 characters. The email is trimmed and lower-cased. Returns **201**:

```json
{
  "booking": {
    "id": "ac30b099-5556-4e7c-bd01-baa2d24bcfda",
    "startUtc": "2026-12-30T20:00:00.000Z",
    "endUtc": "2026-12-30T21:00:00.000Z",
    "classLink": "https://class.codeyoung.example/trial/-hI6UjM8R16H",
    "createdAt": "2026-12-28T20:09:03.554Z",
    "parent": { "name": "Jo Smith", "email": "jo@example.com", "childName": "Sam", "timezone": "America/New_York" },
    "mentor": { "id": 6, "name": "Vikram Singh", "expertise": "Python & AI basics", "bio": "…", "yearsExperience": 9, "timezone": "Asia/Kolkata" },
    "parentView": {
      "timezone": "America/New_York", "date": "Wed, 30 Dec 2026",
      "startTime": "3:00 PM", "endTime": "4:00 PM", "abbreviation": "EST", "utcOffset": "UTC-5",
      "endsNextDay": false,
      "label": "Wed, 30 Dec 2026, 3:00 PM – 4:00 PM EST (UTC-5)",
      "startLocalIso": "2026-12-30T15:00:00.000-05:00"
    },
    "mentorView": {
      "timezone": "Asia/Kolkata", "date": "Thu, 31 Dec 2026",
      "startTime": "1:30 AM", "endTime": "2:30 AM", "abbreviation": "IST", "utcOffset": "UTC+5:30",
      "endsNextDay": false,
      "label": "Thu, 31 Dec 2026, 1:30 AM – 2:30 AM IST (UTC+5:30)",
      "startLocalIso": "2026-12-31T01:30:00.000+05:30"
    },
    "notifications": [
      { "recipientRole": "parent", "recipientName": "Jo Smith", "recipientEmail": "jo@example.com", "timezone": "America/New_York", "subject": "Trial class confirmed: …", "body": "…", "createdAt": "…" },
      { "recipientRole": "mentor", "recipientName": "Vikram Singh", "recipientEmail": "v•••@mentors.codeyoung.example", "timezone": "Asia/Kolkata", "subject": "New trial class: …", "body": "…", "createdAt": "…" }
    ]
  }
}
```

The two `notifications` are the mocked confirmation messages. Each is written in the recipient's own time zone with the class link, and the mentor's address is masked in the response. A booking and its messages are written in the same transaction, so one can't exist without the other. After commit, the server logs them to the console as `[mock-notify] …`.

Example error, a full slot (409):

```json
{
  "error": {
    "code": "SLOT_UNAVAILABLE",
    "message": "Sorry, all our mentors are booked at this time. Please choose one of the nearby times below.",
    "details": {
      "reason": "FULLY_BOOKED",
      "requestedStartUtc": "2026-12-31T16:00:00.000Z",
      "alternatives": [{ "startUtc": "2026-12-31T13:00:00.000Z", "endUtc": "2026-12-31T14:00:00.000Z", "available": true }]
    }
  }
}
```

### `GET /api/bookings/:id`

Re-opens a confirmation. The response is `{ "booking": { … } }` in the same shape as above. `:id` must be a UUID; anything else is a 400, and an unknown id is a 404.

### `GET /api/mentors`

The public mentor list: `{ "mentors": [{ id, name, expertise, bio, yearsExperience, timezone }] }`. Email addresses are never included.

### `GET /api/mentors/:id/schedule?from=2026-12-30&to=2027-01-05`

A mentor's classes grouped by the **mentor-local day they start on**, which is the day the 2-class limit applies to. `from` and `to` are optional dates in the mentor's zone. They default to today through today plus the booking window, and the range is limited to 62 days.

```json
{
  "mentor": { "id": 1, "name": "Ananya Sharma", "…": "…" },
  "timezone": "Asia/Kolkata",
  "days": [
    {
      "date": "2026-12-31",
      "classCount": 1,
      "maxClasses": 2,
      "classes": [{ "bookingId": "…", "startUtc": "…", "endUtc": "…", "childName": "Demo Child 1", "parentTimezone": "Europe/London", "mentorView": { "…": "…" }, "parentView": { "…": "…" } }]
    }
  ]
}
```

It deliberately leaves out the parent's name, email and the class link (see [Known limitations](#known-limitations)).

### Trying it with curl

```bash
curl -s "localhost:4000/api/availability?timezone=America/New_York"
curl -s -X POST localhost:4000/api/bookings -H 'content-type: application/json' \
  -d '{"startUtc":"2026-12-30T20:00:00Z","timezone":"America/New_York","parentName":"Jo","parentEmail":"jo@example.com","childName":"Sam"}'
```

Use a date inside your booking window, because the one above will be in the past by the time you read this.

## Architecture

```
.
├── server/                    Node + Express + TypeScript
│   ├── src/
│   │   ├── index.ts           boot: config → db → seed-if-empty → listen
│   │   ├── app.ts             buildServices() / createApp(): dependency injection (db, config, clock, notifier)
│   │   ├── config.ts          env parsing + validation (zod)
│   │   ├── db/                connection (pragmas), schema + migrations, seed CLI, seed data
│   │   ├── domain/            pure logic, no I/O: time (Luxon), rules, errors, clock, message text
│   │   ├── repositories/      SQL only: mentorRepository, bookingRepository
│   │   ├── services/          business rules: availability, booking (the transaction), mentor, notifier, DTOs
│   │   ├── routes/            HTTP only: parse → call service → shape response
│   │   └── http/              zod validation helper + error/404 handlers
│   └── test/                  vitest + supertest (+ a worker-thread race)
├── web/                       React + TypeScript (Vite)
│   └── src/
│       ├── api/               typed fetch client + DTO types
│       ├── lib/               time/zone display helpers
│       ├── hooks/             useApi, useTimezone
│       ├── components/        TimezonePicker, DateStrip, SlotGrid, BookingForm, Alternatives, …
│       └── pages/             BookPage, ConfirmationPage, MentorSchedulePage
└── docs/PLAN.md              requirements, design, edge cases
```

**Layering.** Routes know HTTP and nothing about SQL. Services own the business rules and the transaction boundary. Repositories own SQL. The domain layer is pure functions. The clock, database, config and notifier are all injected, so tests can freeze time on a DST-transition day or swap in an in-memory database.

**Time model.**

- Instants are stored as UTC ISO strings. Time zones are IANA names. Nothing is stored or computed with a fixed offset.
- Mentor working hours are weekly rules in the **mentor's** zone (start time plus duration, so a shift can pass midnight). Slots are generated from those rules with Luxon, so a US or UK DST change correctly moves the parent-local time of a fixed IST shift. A 21:30 IST class is 11:00 AM EST in winter and 12:00 PM EDT in summer.
- A parent's "day" is `[startOf('day'), +1 day)` in the parent's zone.
- Every displayed time carries an abbreviation and a UTC offset (`4:00 PM EDT (UTC-4)`). The offset keeps Ireland's "IST" distinct from India's "IST". If Node's Intl data has no abbreviation for a zone, only the offset is shown.

**How a booking is made (race-safe).** `BookingService.book()` does the following:

1. Validates the input, then checks the slot is on the grid and inside the booking window.
2. Opens a `BEGIN IMMEDIATE` transaction, which takes SQLite's write lock up front. Concurrent writers, including other processes, queue behind it and each re-reads fresh state.
3. Computes the eligible mentors for the slot: working, not already booked then, and under the daily limit. They are ordered by fewest classes that day, then by id.
4. Inserts a booking and its two notifications for the first mentor that works. If a UNIQUE constraint rejects the insert, it moves to the next mentor.
5. If nobody works, it throws `SLOT_UNAVAILABLE` with alternatives.

The database enforces the invariants, whatever the application code does:

| Constraint | Guarantees |
|---|---|
| `UNIQUE(mentor_id, start_utc)` | A mentor is never double-booked. Because classes sit on a one-hour UTC grid, equal start means overlap |
| `CHECK(daily_seq IN (1,2))` + `UNIQUE(mentor_id, mentor_local_date, daily_seq)` | Never more than 2 classes per mentor per mentor-local day. Each booking claims one of two "capacity tokens" |
| `UNIQUE(parent_email, start_utc)` | No duplicate submissions |
| `UNIQUE(booking_id, recipient_role)` on `notifications` | One message per recipient |

SQLite runs with `foreign_keys = ON`, `journal_mode = WAL` and `busy_timeout = 5000`. The schema is applied by a small migration runner tracked with SQLite's `user_version`.

**Availability is computed on read** from the working-hours rules and existing bookings, and there is no slots table to keep in sync. The slot list is advisory: it is recomputed inside the write transaction, and the constraints have the final word.

## Assumptions

| Topic | Assumption |
|---|---|
| Class length | 60 minutes, no buffer between classes. Classes start on whole UTC hours, so US and UK parents see round times |
| Mentor zone | All 10 are `Asia/Kolkata`, but the zone is stored per mentor and the code never assumes IST |
| Working hours | Two seeded shifts, every day, no days off (see [Seed data](#seed-data)) |
| The "day" for the 2-class limit | The mentor's local calendar date **on which the class starts**. The 23:30–00:30 IST class therefore counts toward the day it starts |
| Booking window | From now + 2 hours to 14 days ahead (both configurable), measured on the server clock |
| Mentor matching | Any mentor can teach any trial; there is no subject or age matching. The least-loaded mentor that day is assigned |
| Parents | No accounts. An email address identifies the parent. A booking can't be cancelled or rescheduled |
| Notifications | Mocked: stored in an outbox table, logged to the console and returned by the API. Nothing is emailed |
| Class link | `${CLASS_LINK_BASE_URL}/trial/<random token>`. It is a dummy link |
| Capacity vs demand | 10 mentors × 2 classes = 20 classes per IST day, matching the ~20 parents/day target. Popular slots do fill up, so the "full" and "alternatives" states are core to the product |

## Trade-offs

| Decision | Chosen | Instead of | Why, and the cost |
|---|---|---|---|
| Database | SQLite (WAL, `BEGIN IMMEDIATE`) | Postgres | Zero setup, and constraints plus immediate transactions give real correctness. The cost is a single writer on a single node. Postgres would bring row locks, exclusion constraints and horizontal scaling, and the repositories keep that swap contained |
| Slot grid | Fixed 60-minute UTC-hour grid | Free-form start times | A plain UNIQUE constraint can then prevent overlaps, and parents see round times. The cost is flexibility: no 45-minute classes or :15 starts without changing the grid |
| Daily limit | `daily_seq` capacity tokens + UNIQUE/CHECK | A trigger that counts rows, or an application-only check | It is declarative and race-proof across processes. The cost is that the number 2 lives in the schema as well as in code, so changing it needs a migration |
| Availability | Computed on read | A materialised slots table | No sync jobs and no stale rows. At 10 mentors × 14 days it is cheap. At large scale a slots table would make sense |
| Assignment | Fewest classes that day, then lowest id | Random, or "most constrained mentor first" | Simple, fair and deterministic, so it is testable. Smarter packing that keeps more slots open is future work |
| Full slots | Shown and explained | Hidden | The product should say why a time isn't available and offer alternatives |
| Mentor's copy | Formatted on the server | Client only | It is what the mentor would get by email, so the server is the authority |
| API types | Duplicated in `web/src/api/types.ts` | A shared package or OpenAPI codegen | Avoids build plumbing for about 8 types. With a bigger API I would switch to codegen |
| Stored time | UTC ISO text | Local time + zone | Readable, sortable, unambiguous. See the tz-rule limitation below |
| Auth | None | Parent and mentor login | Out of scope. Booking ids are unguessable UUIDs, so a confirmation URL works as a private link |

## Known limitations

**Security and privacy**

- **No login.** Anyone with the app's URL can open any mentor's schedule, and anyone with a booking id can view that booking. In production, mentors would sign in and the schedule endpoint would be restricted to the signed-in mentor. Parents would verify their email, for example with a magic link.
- **What is already protected.** Booking ids are UUID v4 values from `crypto.randomUUID()` and the API rejects non-UUIDs. Class-link tokens are 72 random bits. The parent never sees the mentor's email, and the mentor's address is masked in booking responses. The public schedule omits the parent's name, email and class link. Request bodies are capped at 10 kB.
- **No rate limiting or CAPTCHA** on `POST /api/bookings`, so one client could fill every slot. A real deployment would add per-IP and per-email limits and one trial per child.
- Confirmation links never expire and can't be revoked.
- No HTTPS or security headers are configured. Those belong in a reverse proxy.

**Product**

- No cancel, reschedule, payments, reminders or real email/WhatsApp delivery. The notifications are an outbox plus a console log, with no sender worker.
- No `.ics` "add to calendar" download. It was an optional extra, and I did not build it.
- No subject, age or language matching between child and mentor.
- No mentor-side tooling: working hours are changed by editing seed data or the database.
- Parents can't be offered times from 03:00 to 08:00 UTC because no mentor works then. This is intentional, since those are not realistic class times for children in the US or UK.
- The slot list is advisory. If a slot fills while a parent types their details, they get a friendly 409 with alternatives rather than a held reservation. Nothing is "held" during checkout.

**Technical**

- **One server, one writer.** SQLite and `BEGIN IMMEDIATE` are right for this scale. Several app instances can share one database file on the same machine, but not across machines.
- **Time-zone rule changes.** Stored times are UTC instants. If a government changes its DST rules after a booking is made, the instant stays fixed and the local wall-clock time shown can shift. Calendar apps avoid this by storing local time plus zone for future events, which was judged overkill here.
- **Abbreviations depend on Node's Intl data.** Some zones show only an offset (for example `UTC+1` for Dublin) instead of a name. Times are always still unambiguous because the offset is always shown.
- The web app's API types are hand-duplicated and could drift from the server's.
- The server does not serve the built web app.
- `npm start` runs plain `node` on the build output and has no process manager, log rotation or metrics.

## How similar booking systems work

I looked at the publicly documented behaviour of mainstream schedulers (Calendly, Cal.com, Google Calendar appointment schedules, Acuity). They follow similar patterns, and this project borrows the useful ones:

| Concern | Common approach | What I took |
|---|---|---|
| Host availability | Weekly recurring availability rules in the **host's own** time zone ("Mon–Fri 9–5, Asia/Kolkata") | Mentor hours are weekly rules in the mentor's IANA zone |
| Showing times | The invitee's zone is auto-detected, shown prominently and changeable from a dropdown | The browser zone is detected, remembered, and always changeable from a visible picker |
| Storage | Instants in UTC, converted only for display | Same |
| Limits | Per-event settings: minimum notice, a rolling date range, a max number of bookings per day | The 2-per-day limit, booking window and lead time are the same kind of setting |
| Assigning a host | Round-robin across a team, tuned for availability or equal distribution | Equal distribution: the least-loaded eligible mentor |
| Races | The slot list is advisory; availability is re-checked atomically at write time, and a conflict gives a "just taken, pick another" message | Re-checked in a database transaction, enforced by constraints, with alternatives returned on conflict |

## What I chose not to build

These are all things real schedulers have. I skipped them deliberately, to keep the scope on the core problem of time zones, DST and safe assignment:

- Calendar sync (Google or Outlook) and `.ics` files
- Buffers between classes and variable-length classes
- Multi-seat or group events
- Payments
- Reminders and follow-up emails; real email or WhatsApp delivery
- Cancel and reschedule flows
- Routing forms or subject/age-based mentor matching
- Accounts, login and an admin console
- A shared-types package or generated API client
- Rate limiting, CAPTCHA and production hosting concerns (HTTPS, observability, deployment)
