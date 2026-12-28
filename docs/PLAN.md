# Phase 1 — Plan: Trial Class Booking (Codeyoung assignment)

Status: **approved with changes** (see §0). Phase 2 implements the backend described here.

## 0. Changes after review

1. **No days off.** All 10 mentors work every day, so capacity really is 10 × 2 = **20 classes/day**. The earlier "one day off per week" seed would have averaged about 17/day, contradicting the capacity claim.
2. **No gap between shifts.** The UK/EU shift is extended to 14:30–00:30 IST (09:00–19:00 UTC), so it ends exactly when the Americas shift starts (00:30 IST = 19:00 UTC). Classes can start at every whole UTC hour from **09:00 through 02:00**, and 18:00 UTC is no longer missing. The 23:30 IST class (18:00 UTC) runs past IST midnight and **counts toward the IST date it starts on**. This is tested.
3. **Both parties get a confirmation message** with the class link, each in their own local time. The messages are mocked: written to a `notifications` outbox table in the same transaction as the booking, logged to the server console, and returned by the API.
4. **Mentor schedule page stays.** The `.ics` download is built only after everything else works.


Stack (fixed by the brief + your instructions): React + TypeScript (Vite) · Node.js + Express + TypeScript · SQLite · Luxon.

---

## 1. Requirements checklist

Taken from the assignment PDF (sections 2–7) plus your phase instructions.

### Functional (PDF §2–3)
- [ ] 10 mentors available for trial classes (seeded).
- [ ] Sized for ~20 parents booking per day.
- [ ] **Max 2 trial classes per mentor per day.**
- [ ] Parents (US/UK) and mentors (India) are in different time zones. **Local times are always shown to the relevant user.**
- [ ] **DST handled correctly**, no fixed UTC offsets for US/UK.
- [ ] When a parent books a slot, the system **automatically assigns an available mentor**.
- [ ] A **dummy class link** is generated for each booking.
- [ ] **No availability** → clear, customer-friendly error with **alternative slots**.

### UX (PDF §4)
- [ ] Time zone detected from the browser, and the parent can change it.
- [ ] Parent picks a date, then sees available times **in their local time**.
- [ ] System finds and assigns an eligible mentor.
- [ ] Confirmation shows the parent's local time, mentor details and the class link.
- [ ] The **mentor's copy** shows the same booking in the mentor's local time (IST).
- [ ] Unavailable slots say that no mentor is free and offer alternatives.
- [ ] Mobile friendly (your instruction).

### Technical (PDF §5 + your instructions)
- [ ] React frontend; Node backend; clear separation of concerns (routes → services → repositories).
- [ ] Lightweight DB (SQLite) with seed data.
- [ ] UTC storage + IANA zones only.
- [ ] Bookings are **transactional and enforced by DB constraints** (no double-booking, never more than 2 per day, even under concurrent requests).
- [ ] Input validation and clear, structured errors.

### Edge cases called out (PDF §6)
- [ ] Two parents booking the same mentor/slot at nearly the same time.
- [ ] Mentor reaching the daily limit.
- [ ] Bookings that cross a date boundary or a DST transition.
- [ ] Slot where all mentors are already booked.
- [ ] Different US time zones and the UK/Ireland DST rules.
- [ ] Unambiguous time display (zone abbreviation or equivalent).

### Submission (PDF §7)
- [ ] GitHub repo · README (install, configure, run, test, API docs, seed data, env vars) · TRANSCRIPT.md built from the real session log.

---

## 2. How similar booking systems handle this

I looked at the publicly documented behaviour of mainstream schedulers (Calendly, Cal.com, Google Calendar appointment schedules, Acuity). The patterns are similar:

| Concern | Common approach | What I take from it |
|---|---|---|
| Host availability | Weekly recurring **availability rules in the host's own time zone** (e.g. "Mon–Fri 9–5, Asia/Kolkata"). | Mentor working hours are stored as weekly rules in the mentor's IANA zone. |
| Showing times | The invitee's zone is **auto-detected**, shown prominently, and **changeable** from a dropdown. | Same: detect it, persist it, and keep a visible zone picker. |
| Storage | Instants stored in **UTC**; converted to a zone only for display. | Same. |
| Limits | Per-event-type settings: **minimum scheduling notice**, **rolling date range** ("book up to N days ahead"), **max bookings per day**. Calendly and Google appointment schedules expose these directly. | Our 2-per-day limit, booking window and lead time are the same kind of setting. |
| Assigning a host | **Round-robin** across a team, tuned either for *availability* (anyone free) or *equal distribution*. | We assign whichever eligible mentor has the fewest bookings that day (equal distribution). |
| Races | The slot list is treated as **advisory**. Availability is re-checked atomically when the booking is written, and a conflict produces a "this time was just taken, pick another" message. | Same: re-check inside a DB transaction, enforce with constraints, and return alternatives on conflict. |

**What I'm deliberately not copying** (it would be over-engineering here): calendar sync (Google/Outlook), buffers, multi-seat events, payments, reminders, reschedule/cancel flows, and routing forms.

---

## 3. Architecture

```
repo/
├── server/                    Node + Express + TS
│   └── src/
│       ├── index.ts           boot: config → db → app.listen
│       ├── app.ts             createApp({ db, clock, config }) – DI for tests
│       ├── config.ts          env parsing + validation (zod)
│       ├── db/                connection (pragmas), schema/migrations, seed
│       ├── domain/            pure logic: time.ts (Luxon), slot grid, formatting, errors
│       ├── repositories/      SQL only: mentorRepository, bookingRepository
│       ├── services/          business rules: availabilityService, bookingService
│       ├── routes/            HTTP only: parse → call service → shape response
│       └── middleware/        validation (zod), error handler, 404
├── web/                       React + TS (Vite)
│   └── src/
│       ├── api/               typed fetch client + DTO types
│       ├── lib/time.ts        Luxon display helpers (abbrev + offset)
│       ├── components/        TimezonePicker, DateStrip, SlotGrid, BookingForm, …
│       └── pages/             BookPage, ConfirmationPage, MentorSchedulePage
└── docs/PLAN.md
```

Root `package.json` uses **npm workspaces** with scripts: `dev` (both apps together), `test`, `seed`, `build`.

**Layering rules**
- *Routes* know HTTP and nothing about SQL.
- *Services* own the business rules (availability, assignment, limits, window) and the transaction boundary.
- *Repositories* own SQL and nothing else.
- *Domain* is pure functions with no I/O, which makes the time-zone logic easy to unit test.

**Key libraries**
- `better-sqlite3`: synchronous and mature, with real transactions. Chosen over the built-in `node:sqlite`, which is still marked experimental.
- `luxon` on both server and client.
- `zod` for validating requests and env.
- `vitest` + `supertest` for tests.
- `react-router-dom` so the confirmation page has a shareable URL.

No UI kit: plain CSS, mobile-first.

**Clock injection.** Services take a `clock.now()` instead of calling `Date.now()`. Tests can then freeze time on DST-transition days.

**Dev setup.** Vite proxies `/api` to Express, so no CORS setup is needed in dev.

---

## 4. Database schema (SQLite)

```sql
PRAGMA foreign_keys = ON;   -- plus journal_mode = WAL, busy_timeout = 5000

CREATE TABLE mentors (
  id               INTEGER PRIMARY KEY,
  name             TEXT    NOT NULL,
  email            TEXT    NOT NULL UNIQUE,
  timezone         TEXT    NOT NULL,            -- IANA, e.g. 'Asia/Kolkata' (never an offset)
  expertise        TEXT    NOT NULL,            -- e.g. 'Python & Scratch'
  bio              TEXT    NOT NULL,
  years_experience INTEGER NOT NULL
);

-- Weekly working hours, expressed in the MENTOR'S local time zone.
CREATE TABLE mentor_availability (
  id         INTEGER PRIMARY KEY,
  mentor_id  INTEGER NOT NULL REFERENCES mentors(id) ON DELETE CASCADE,
  weekday          INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7),   -- ISO: 1 = Monday (day the shift STARTS)
  start_time       TEXT    NOT NULL,                                    -- 'HH:mm' mentor-local
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes BETWEEN 60 AND 1440)
  -- start + duration (not start/end) so a shift may run past midnight, e.g. 14:30 + 600 min = 14:30–00:30
);

CREATE TABLE bookings (
  id                TEXT    PRIMARY KEY,         -- random UUID (also an unguessable lookup key)
  mentor_id         INTEGER NOT NULL REFERENCES mentors(id),
  start_utc         TEXT    NOT NULL,            -- ISO-8601 UTC, 'YYYY-MM-DDTHH:mm:ss.SSSZ' (sorts lexically)
  end_utc           TEXT    NOT NULL,
  mentor_local_date TEXT    NOT NULL,            -- 'YYYY-MM-DD' in the mentor's zone = the "day" for the limit
  daily_seq         INTEGER NOT NULL CHECK (daily_seq IN (1, 2)),  -- 1st or 2nd class of that day
  parent_name       TEXT    NOT NULL,
  parent_email      TEXT    NOT NULL,            -- normalised: trimmed + lower-case
  child_name        TEXT    NOT NULL,
  parent_timezone   TEXT    NOT NULL,            -- IANA zone the parent booked in
  class_link        TEXT    NOT NULL UNIQUE,
  created_at        TEXT    NOT NULL,

  UNIQUE (mentor_id, start_utc),                       -- a mentor can't be double-booked
  UNIQUE (mentor_id, mentor_local_date, daily_seq),    -- ⇒ at most 2 per mentor per day
  UNIQUE (parent_email, start_utc)                     -- no duplicate submit / same parent twice in one slot
);
CREATE INDEX idx_bookings_start ON bookings(start_utc);

-- Mock outbox: one confirmation per recipient, written in the SAME transaction as the booking.
CREATE TABLE notifications (
  id              INTEGER PRIMARY KEY,
  booking_id      TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  recipient_role  TEXT NOT NULL CHECK (recipient_role IN ('parent', 'mentor')),
  recipient_name  TEXT NOT NULL,
  recipient_email TEXT NOT NULL,
  timezone        TEXT NOT NULL,             -- IANA zone the message is written in
  subject         TEXT NOT NULL,
  body            TEXT NOT NULL,             -- plain text, includes local time + abbreviation + class link
  created_at      TEXT NOT NULL,
  UNIQUE (booking_id, recipient_role)
);
CREATE INDEX idx_bookings_mentor_day ON bookings(mentor_id, mentor_local_date);
```

**How the constraints make concurrency safe**
- **Double booking.** Every class is exactly one slot on a global grid (see §5), so two bookings for the same mentor overlap only if they share `start_utc`. `UNIQUE(mentor_id, start_utc)` therefore rules out overlaps completely. (Postgres would need an exclusion constraint for free-form times; SQLite has no equivalent, which is one reason for the grid.)
- **Daily limit.** A plain `CHECK` can't count rows, so each booking takes one of two "capacity tokens" (`daily_seq` 1 or 2) for its mentor and day. The `CHECK` together with `UNIQUE(mentor_id, mentor_local_date, daily_seq)` makes a third booking impossible at the schema level, whatever the application code does.
- **Transaction.** `bookingService.book()` runs inside `BEGIN IMMEDIATE` (better-sqlite3's `.immediate()` transaction). That takes the write lock up front, so concurrent writers, including other processes, serialise and each one reads fresh state.
  1. Re-validate the slot (on the grid, inside the window, within working hours).
  2. List eligible mentors, ordered by fewest bookings that day, then by id.
  3. For each candidate, `INSERT` with the next free `daily_seq`. If a UNIQUE constraint fires, try the next candidate.
  4. If no candidate works, raise `SLOT_UNAVAILABLE` and return alternatives.

  SQLite aborts only the failing statement, not the whole transaction, so the loop is safe.
- **No `parents` table.** For a trial-booking flow without accounts, parent details live on the booking. Normalising them is easy later if accounts are added.

---

## 5. Time model

- **Slot grid.** Classes last 60 minutes and start on whole UTC hours. Every US and UK zone has a whole-hour offset, so parents always see round times (4:00 PM, not 4:30 PM). IST is UTC+5:30, so mentors see :30 times (e.g. 9:30 PM IST); mentor working hours are seeded on the half hour in IST to match.
- **Generating slots.** For each mentor and each date in range (in the mentor's zone), each rule becomes `DateTime.fromObject({...date, hour, minute}, { zone: mentor.timezone })`. Luxon steps through it in 60-minute increments, and the result is converted to UTC. Because the rules live in the mentor's zone, a US or UK DST change correctly moves the parent-local time of a fixed IST shift. For example, a class at 21:30 IST is 11:00 AM EST in winter and 12:00 PM EDT in summer.
- **The parent's "day".** `[startOf('day'), startOf('day') + 1 day)` in the parent's zone, computed with Luxon. DST days therefore come out as 23 or 25 hours long, and both 1:00 AM slots on a fall-back night appear, marked EDT and EST.
- **Bookings are made by UTC instant (`startUtc`), never by local wall-clock time.** Nonexistent times (2:30 AM on spring-forward day) and ambiguous ones (1:30 AM on fall-back night) never reach the API, so this whole class of bug disappears.
- **Display.** Always time + abbreviation + UTC offset, e.g. `Tue, 16 Mar · 4:00 PM EDT (UTC−4)` and `9:30 PM IST (UTC+5:30)`. I checked Node's Intl data: abbreviations depend on the locale (`BST` only appears with `en-GB`, India's `IST` only with `en-IN`, Dublin only ever gets `GMT+1`). The helper tries the zone's natural English locale and falls back to the plain offset. Pairing with the offset also handles **Ireland's "IST" (Irish Standard Time) clashing with India's "IST"**.
- **Validation.** Zones are checked with `IANAZone.isValidZone`. Deprecated aliases such as `Asia/Calcutta` or `US/Eastern` are accepted because tzdb resolves them.

---

## 6. API design

All responses are JSON. Errors always look like `{ "error": { "code", "message", "details"? } }`.

| Method & path | Purpose |
|---|---|
| `GET /api/health` | Liveness check. |
| `GET /api/config` | Public booking rules (slot length, daily limit, window, notice) for the UI. |
| `GET /api/availability?timezone=America/New_York` | Every parent-local day in the booking window with its count of open slots → `{ timezone, days: [{ date, availableSlots }] }`. Drives the date strip; days with no slots are disabled. |
| `GET /api/slots?date=2027-03-14&timezone=America/New_York` | Every grid slot on that parent-local date during working hours → `{ date, timezone, slots: [{ startUtc, endUtc, available }], nextAvailable: { date, startUtc } \| null }`. Full slots are **included** with `available:false`, so the UI can explain them rather than silently hiding them. |
| `GET /api/alternatives?startUtc=…` | The nearest open slots to a time (used when a parent taps a full slot; same logic as the 409 response). |
| `POST /api/bookings` | Body `{ startUtc, timezone, parentName, parentEmail, childName }` → **201** `{ booking }` (see below). |
| `GET /api/bookings/:id` | Re-open a confirmation (shareable URL). |
| `GET /api/mentors` | Public mentor list (name, expertise, bio, timezone). |
| `GET /api/mentors/:id/schedule?from=&to=` | The mentor's bookings, rendered in the mentor's zone (the "mentor's view"). No parent contact details or class links (see §10a). |

**Booking response.** The server formats both copies, so what the mentor "receives" is decided authoritatively on the server, as an email would be:
```json
{
  "booking": {
    "id": "…uuid…", "startUtc": "2027-03-16T20:00:00.000Z", "endUtc": "…", "classLink": "https://class.codeyoung.example/trial/…",
    "mentor": { "id": 3, "name": "…", "expertise": "…", "bio": "…", "timezone": "Asia/Kolkata" },
    "parentView": { "timezone": "America/New_York", "date": "Tue, 16 Mar 2027", "time": "4:00 PM – 5:00 PM", "abbreviation": "EDT", "utcOffset": "UTC−4" },
    "mentorView": { "timezone": "Asia/Kolkata", "date": "Wed, 17 Mar 2027", "time": "1:30 AM – 2:30 AM", "abbreviation": "IST", "utcOffset": "UTC+5:30" },
    "notifications": [
      { "recipientRole": "parent", "recipientEmail": "…", "timezone": "America/New_York", "subject": "Trial class confirmed: Tue, 16 Mar, 4:00 PM EDT", "body": "…class link…" },
      { "recipientRole": "mentor", "recipientEmail": "…", "timezone": "Asia/Kolkata",     "subject": "New trial class: Wed, 17 Mar, 1:30 AM IST",      "body": "…class link…" }
    ]
  }
}
```

The two messages are the "mocked" delivery. A real system would have a worker read the outbox and send email or WhatsApp, and because the rows are written in the booking transaction, a booking can never exist without its messages.

**Error codes**

| HTTP | code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Bad or missing fields, invalid email, invalid IANA zone, unparseable date. `details` lists each field error. |
| 422 | `SLOT_NOT_ON_GRID` | `startUtc` is not a whole-hour slot. |
| 422 | `OUTSIDE_BOOKING_WINDOW` | In the past, sooner than the minimum notice, or beyond the window. |
| 409 | `SLOT_UNAVAILABLE` | No mentor free. `details.reason` is `FULLY_BOOKED` (all booked or at their daily limit) or `NO_MENTOR_WORKING` (outside every shift). Includes `details.alternatives: [{ startUtc, endUtc }]`, the nearest open slots. |
| 409 | `DUPLICATE_BOOKING` | This email already has a class at that time (e.g. a double-click). |
| 404 | `NOT_FOUND` | Unknown booking or mentor, or unknown route. |
| 500 | `INTERNAL_ERROR` | Logged on the server with no stack trace in the response. |

**Alternatives.** The open slots in the window nearest to the requested time (before or after), up to 6, returned in chronological order.

---

## 7. Assumptions (all configurable or easy to change)

| Topic | Assumption | Why |
|---|---|---|
| **Class length** | 60 min, no buffer between classes. | A typical kids' trial includes intro, a short lesson and Q&A. Back-to-back classes are acceptable because each mentor teaches at most 2 a day. |
| **Mentor time zone** | All 10 are `Asia/Kolkata`, but the zone is stored per mentor and the code never assumes IST. | The PDF says mentors are in India; storing it keeps the design general. |
| **Working hours** | Two seeded shifts in IST, **every day, no days off**. **UK/EU shift** 14:30–00:30 IST (09:00–19:00 UTC; class starts 09:00–18:00 UTC): UK after-school and weekend hours, plus US mornings. **Americas shift** 00:30–08:30 IST (19:00–03:00 UTC; class starts 19:00–02:00 UTC): US East and West after-school hours. 5 mentors each. Together they cover every whole-hour start from 09:00 to 02:00 UTC with no gap. Not covered: 03:00–08:00 UTC starts (US late night, UK 3–9 AM), which are not realistic times for a child's class. | The UK/EU shift ends exactly when the Americas shift begins. |
| **"Day" for the 2-class limit** | The **mentor's local calendar date (IST) on which the class *starts***, stored as `mentor_local_date`. The 23:30–00:30 IST class therefore counts toward the day it starts, not the next one. | The limit protects mentor workload, so it belongs to the mentor's day, not the parent's day or the UTC day. With these shifts every class in a shift starts on the same IST date as the shift itself, so "start date" and "shift" agree. |
| **Booking window** | From **now + 2 h** (minimum notice) to **14 days** ahead, rolling. Enforced on the server using the server clock. | Gives the mentor prep time and keeps the list short. Env: `MIN_NOTICE_MINUTES`, `BOOKING_WINDOW_DAYS`. |
| **Mentor matching** | All mentors can teach any trial (no subject or age matching). Assignment goes to the eligible mentor with the fewest bookings that day, ties broken by id. | Equal distribution is fair and deterministic, which makes it testable. |
| **Parents** | No accounts or auth; email identifies the parent. No cancel or reschedule. | Out of scope for the brief. The schema allows a `status` column plus partial unique indexes later. |
| **Notifications** | Not sent. The "mentor's copy" is rendered in the UI and API instead of emailed. | The brief only asks that the mentor receives the info in their local time. |
| **Class link** | `${CLASS_LINK_BASE_URL}/trial/<random token>`. | A dummy link, as the brief allows. |
| **Capacity vs demand** | All 10 mentors work every day: 10 × 2 = **20 classes per IST day**, the same as ~20 parents/day. | Popular slots *will* fill up, so the empty, full and alternatives states are core UX, not polish. |

---

## 8. Edge cases and how each is handled

| # | Edge case | Handling | Covered by test (Phase 4) |
|---|---|---|---|
| 1 | Two parents book the same slot at the same moment | `BEGIN IMMEDIATE` + `UNIQUE(mentor_id,start_utc)`. The second parent is assigned **another free mentor** if there is one, otherwise gets 409 with alternatives. | Parallel requests, plus a multi-connection race using worker threads on a file DB. |
| 2 | Concurrent bookings would push a mentor to a 3rd class | `daily_seq ∈ {1,2}` + UNIQUE. | Race test + direct constraint test. |
| 3 | Mentor already has 2 classes today | Excluded from eligibility. Their other slots that day disappear unless another mentor covers them. | ✔ |
| 4 | Every mentor booked for a slot | Shown as "Fully booked"; POST → 409 + nearest alternatives. | ✔ |
| 5 | US DST (2nd Sun Mar / 1st Sun Nov) | Rules in IST, display in the parent's IANA zone, so the parent-local time moves by an hour, correctly. | Spring forward and fall back, New_York & Los_Angeles. |
| 6 | UK/Ireland DST (last Sun Mar / last Sun Oct) | Same. | London & Dublin. |
| 7 | **"DST gap" weeks** (US has changed, UK hasn't: US–UK gap is 4 h, not 5) | Handled naturally because each zone is converted independently. | ✔ |
| 8 | Zones without DST (America/Phoenix, Pacific/Honolulu) | Handled by tzdb. | ✔ |
| 9 | 23 h / 25 h parent days; the repeated 1 AM hour | Day bounds computed in-zone; both 1 AM slots listed with their abbreviations. | ✔ |
| 10 | Date boundaries (e.g. 8 PM PT Monday = 9:30 AM IST Tuesday) | Slot list uses the parent's date; the limit uses `mentor_local_date`. The confirmation shows both dates. | ✔ |
| 11 | Past, too-soon, or too-far slots | 422 `OUTSIDE_BOOKING_WINDOW`; the slot list never offers them. | ✔ |
| 12 | Off-grid or malformed `startUtc`, or one with an offset (`…-04:00`) | Offsets accepted and normalised to UTC; off-grid → 422; malformed → 400. | ✔ |
| 13 | Invalid zone (`EST`, `UTC+5`, `Mars/Base`) | 400 `VALIDATION_ERROR`. Fixed abbreviations like `EST` are rejected on purpose. | ✔ |
| 14 | Double-click / resubmit | `UNIQUE(parent_email,start_utc)` → 409 `DUPLICATE_BOOKING`; the button is also disabled while a request is in flight. | ✔ |
| 15 | Stale slot list (slot taken while the parent fills in the form) | 409 → the UI shows a friendly message and alternatives, and refreshes the grid. | UI + API |
| 16 | Parent changes zone mid-flow | The selection is a UTC instant, so it stays the same class and is simply re-rendered. | UI |
| 17 | Wrong client clock | The server clock is the only authority for "now". | — |
| 18 | Ambiguous abbreviations (Irish vs Indian "IST") | Always shown with the UTC offset and the zone name in the picker. | ✔ (formatter) |
| 19 | Class crossing IST midnight (23:30–00:30 IST = 18:00 UTC) | `mentor_local_date` is the IST date of the **start**. Two classes on day D, including the 23:30 one, block a third on D but leave the mentor's next day untouched. | ✔ |
| 20 | Both parties notified | Parent and mentor messages are written in the booking transaction (`UNIQUE(booking_id, recipient_role)`), each in the recipient's zone with the class link. | ✔ |

---

## 9. Frontend UX (Phase 3 preview)

One page, three steps, mobile-first:

1. **Header bar:** "Times shown in **New York (EDT, UTC−4)** · Change". The zone is detected with `Intl…resolvedOptions().timeZone`, stored in `localStorage`, and changed from a searchable picker (common US/UK/IE zones pinned at the top, then all zones).
2. **Date strip:** the next 14 days, each showing "N slots" or "Full". Full days are visually muted, and a "Next available: Thu 18 Mar →" shortcut appears.
3. **Slot grid:** available times are buttons; full ones are greyed out and labelled "No mentor free". Tapping a full one shows the nearest alternatives.
4. **Details form** (parent name, email, child's name) with inline validation, then "Book trial class".
5. **Confirmation page** (`/bookings/:id`): the parent's local time with abbreviation and offset, mentor card, class link (copy and open), and **both confirmation messages**: "Your confirmation" in the parent's zone and "Mentor's copy (IST)" in the mentor's zone, each with the class link. "Add to calendar" (.ics) is built only after everything else works.
6. **Error and empty states:** "Someone just booked the last mentor at 4:00 PM. Here are the nearest times:" with one-tap alternatives; a network-error retry; and a no-slots-this-day message pointing to the next available day.
7. **Mentor schedule page** (`/mentors`): pick a mentor and see upcoming classes in IST with "1 of 2 classes today". Handy for demoing the limit.

The `.ics` download is optional and is done last, only if everything else works.

---

## 10. Trade-offs

| Decision | Chosen | Alternative | Why |
|---|---|---|---|
| Database | **SQLite** (WAL, `BEGIN IMMEDIATE`) | Postgres | Zero setup, and constraints + immediate transactions give correctness. Cost: a single writer and a single node. Moving to Postgres would bring row locks, exclusion constraints and horizontal scaling; the repositories keep that swap contained. |
| Time slots | **Fixed 60-min UTC-hour grid** | Free-form start times | Lets a plain UNIQUE constraint prevent overlaps, and gives parents round local times. Cost: less flexibility (no 45-min classes or :15 starts without changing the grid). |
| Daily limit enforcement | **Capacity tokens (`daily_seq`) + UNIQUE/CHECK** | Trigger counting rows · app-only check | Declarative and race-proof even across processes. Cost: the limit "2" lives in the schema as well as in config; changing it means a migration, which is acceptable for a business rule. |
| Availability | **Computed on read** from rules and bookings | A materialised `slots` table | No sync jobs and no stale rows. At 10 mentors × 14 days it is trivially cheap. A slots table would make sense at large scale. |
| Assignment | **Fewest bookings that day** | Random · "most constrained mentor first" (maximises how many slots stay open) | Simple, fair and deterministic. Smarter packing is noted as future work. |
| Full slots | **Shown and explained** | Hidden | The brief explicitly wants unavailable slots explained along with alternatives. |
| Formatting the mentor copy | **On the server** | Client only | That copy is what the mentor would get by email, so it should be authoritative. The client still formats the slot grid locally for responsiveness. |
| Shared API types | **Duplicated in `web/src/api/types.ts`** | Shared workspace package or OpenAPI codegen | Avoids build plumbing for about 8 types. If the API grew, I'd switch to codegen. |
| Storing time as | **UTC ISO text** | Epoch integers · local time + zone | Readable, sorts correctly, unambiguous. Known limitation: if a government changes tz rules after a booking, the UTC instant stays fixed and the local wall time may shift. Calendar apps avoid this by storing local time + zone for future events, which is overkill here. |
| Auth | **None** | Parent and mentor login | Out of scope. Booking ids are unguessable UUIDs, so a confirmation URL works as a capability link. |

---

## 10a. Security and privacy: what's protected, and known limitations

**What's in place**
- **Booking ids can't be guessed.** They are UUID v4 values from Node's cryptographically secure generator (`crypto.randomUUID()`, 122 random bits), and the API rejects anything that isn't a valid UUID. The confirmation URL `/bookings/:id` therefore works as a private link: only someone who was given the id can open it. Class-link tokens are 72 random bits (`randomBytes(9)`).
- **The parent never sees the mentor's email.** Booking responses only include public mentor fields (name, expertise, bio, years of experience, time zone). The mentor's confirmation is shown for the demo, but its recipient address is masked (`a•••@mentors.codeyoung.example`). The full address is kept only in the notifications outbox, which would be used for delivery.
- **The mentor schedule leaks no parent contact details.** `GET /api/mentors/:id/schedule` returns times, the child's first name and the parent's time zone. It does **not** return the parent's name, email or the class link; the mentor receives those in their own confirmation message.
- **Nothing sensitive is committed.** `node_modules/`, `.env` and the SQLite files (`data/`, `*.db`, `*.db-wal`, `*.db-shm`) are git-ignored, and this has been checked.
- All input is validated with zod, and request bodies are capped at 10 kB.

**Known limitations (out of scope for this assignment)**
- **There is no login for parents or mentors.** Anyone with the app's URL can open any mentor's schedule, and anyone with a booking id can see that booking. In production:
  - Mentors would sign in, and the schedule endpoint (with full student and parent details plus class links) would be restricted to the signed-in mentor.
  - Parents would verify their email, e.g. with a magic link, before managing bookings.
  - Admin tooling would be separate.
- There is no rate limiting or CAPTCHA on `POST /api/bookings`, so one client could fill every slot. A real deployment would add per-IP/email rate limits and limit each child to one trial.
- Confirmation links never expire and can't be revoked.
- No HTTPS or security headers are configured. These belong in a reverse proxy in front of the app.



| Var | Default | Meaning |
|---|---|---|
| `PORT` | `4000` | API port |
| `DATABASE_PATH` | `./data/booking.db` | SQLite file (`:memory:` in tests) |
| `BOOKING_WINDOW_DAYS` | `14` | How far ahead parents can book |
| `MIN_NOTICE_MINUTES` | `120` | Minimum lead time |
| `CLASS_LINK_BASE_URL` | `https://class.codeyoung.example` | Base for dummy class links |

## 12. Phase plan

1. ✅ **Plan** (this doc)
2. **Backend:** schema/migrations, seed (10 mentors working daily + rules, optional demo bookings so full states are visible), services, routes, validation, error handling, notification outbox, plus tests for the core rules.
3. **Frontend:** flow above, responsive, all states.
4. **Tests:** DST (US + UK/IE), date boundaries, daily limit, full slots, concurrency (in-process + worker-thread race); run and fix.
5. **Docs:** README.
6. **TRANSCRIPT.md** from the session's JSONL log (it exists on disk), with secrets redacted.
