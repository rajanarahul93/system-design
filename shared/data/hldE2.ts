import type { Problem, Section } from '../types';

// Every HLD problem uses the same 19 deep-dive sections, in this order.
const TITLES = [
  'Requirements gathering', 'Capacity estimation', 'Traffic estimation', 'API design', 'Database selection',
  'Database schema', 'Architecture', 'Caching', 'Load balancing', 'Message queues', 'Sharding', 'Replication',
  'CDN', 'Consistency', 'Availability', 'Fault tolerance', 'Scalability', 'Bottlenecks', 'Trade-offs',
];
const sections = (...bodies: string[]): Section[] => {
  if (bodies.length !== TITLES.length) throw new Error(`hld sections: expected ${TITLES.length}, got ${bodies.length}`);
  return TITLES.map((title, i) => ({ title, body: bodies[i].trim() }));
};

export const hldE2: Problem[] = [
  // ───────────────────────────────────────────── Google Calendar
  {
    slug: 'google-calendar',
    kind: 'HLD',
    title: 'Design Google Calendar',
    difficulty: 'Medium',
    tags: ['scheduling', 'time-zones', 'notifications', 'sharding', 'consistency'],
    companies: ['Google', 'LinkedIn'],
    summary: 'Design a calendar for 500M users with recurring events, invites/RSVP, free-busy lookup, reminders and multi-device sync.',
    statement: `## Design Google Calendar

Users create events on one or more calendars they own, invite other people, and see a day/week/month view across all calendars they subscribe to. Events can **recur** ("every 2nd Tuesday until June", "weekdays at 9:00 in America/New_York"), have **guests who RSVP**, and fire **reminders** (push, email) before they start. Users can check **free/busy** for colleagues to find a meeting slot, and edits must sync to web, Android and iOS within seconds.

**Scale:** 500M monthly users, 100M daily active, ~2 calendars and ~25 events created per user per month, guest lists averaging 4 people (some all-hands invites go to 20,000 people). Each DAU opens the calendar ~10 times a day.

**Focus on:**
- How you model and store recurring events and exceptions ("this instance moved to 3pm") without materialising infinite rows.
- Time zones and daylight-saving transitions.
- Fan-out of an invite to guests' calendars and RSVP propagation back to the organiser.
- A reminder system that fires hundreds of thousands of notifications per minute on time.
- Free/busy queries across many users and offline-capable incremental sync.

**Out of scope:** room/resource booking optimisation, video-conferencing, the UI rendering itself, CalDAV interop details (mention only).`,
    functional: [
      'Create, update, delete single and recurring events (RRULE) with per-instance exceptions',
      'Invite guests (internal and external email); guests RSVP yes/no/maybe and the organiser sees responses',
      'Day/week/month views across all owned and subscribed calendars for any date range',
      'Reminders via push notification and email N minutes before start, per user per event',
      'Free/busy lookup for a set of users over a time window to find a common slot',
      'Share a calendar with another user/group with permission levels (free-busy only, read, edit, manage)',
      'Incremental multi-device sync: a client asks "what changed since token X"',
    ],
    nonFunctional: [
      'Calendar view p99 < 200ms for a one-week range; free/busy for 10 users p99 < 300ms',
      'Reminders fire within 30s of their scheduled time, with no duplicates visible to the user (dedupe)',
      'Write availability 99.99%; no lost events (RPO 0 within a region)',
      'Edits visible on the user\'s other devices within 5s; guests within 30s',
      'Handle ~1B event writes/month and 1B view reads/day; 20k-guest invites without blocking the organiser',
      'Correct behaviour across DST transitions and time-zone changes (IANA tz database)',
    ],
    clarifyingQuestions: [
      { q: 'How far into the future do recurring events extend?', a: 'Possibly forever (no end date). We must not materialise infinite instances; expand on read within the requested window.' },
      { q: 'Do guests get a copy of the event on their calendar, or a pointer?', a: 'They see it on their calendar and can set personal reminders/colour, but the organiser owns the canonical details. Model as one event + per-attendee rows.' },
      { q: 'Are external (non-Google) guests supported?', a: 'Yes, via email with an iCalendar (.ics) attachment and RSVP links; they do not get calendar rows on our side.' },
      { q: 'How fresh must free/busy be?', a: 'A few seconds of staleness is acceptable; it is advisory, the booking itself is just an invite.' },
      { q: 'What is the largest invite?', a: 'All-hands invites of ~20k guests in an enterprise domain; mailing-list invites are expanded at send time.' },
      { q: 'Offline editing on mobile?', a: 'Yes: clients queue edits and sync later; conflicts resolved last-writer-wins per field with an etag check for the organiser.' },
    ],
    hints: [
      'Start with the data model: what is an event, what is an instance of a recurring event, and what belongs to the attendee rather than the event?',
      'Do not store every occurrence of a weekly meeting forever. Store the RRULE plus exceptions, and expand on read for the requested window.',
      'Store start times as local wall-clock time + IANA time zone for recurring events; convert to UTC only when expanding. Why does UTC-only break at DST?',
      'Reads are per user and per time range. Shard by user/calendar id and index by (calendar_id, start, end). Precompute a per-user busy-interval index for free/busy.',
      'Invites and RSVPs are fan-out writes: write the event once, enqueue attendee updates to Kafka, and process them asynchronously for big guest lists.',
      'Reminders are a delayed-job problem: a time-bucketed scheduler table (minute buckets) scanned by workers, idempotent sends keyed by (event, instance, user, reminder), and re-scheduling when events change.',
    ],
    sections: sections(
      `
**Functional (in scope):** single + recurring events (RFC 5545 RRULE, EXDATE, per-instance overrides), guest invites and RSVP, multi-calendar views, sharing ACLs, reminders (push/email), free/busy, incremental sync.

**Non-functional:** read-heavy (views ≫ writes), low-latency range queries, strong per-event consistency for the organiser, eventual consistency for guests, reminders that are on time and not duplicated, correct time-zone handling.

**Assumptions:** 500M MAU, 100M DAU, 25 events created/user/month, avg 4 guests, max 20k guests. Each DAU opens the app ~10 times/day.

**Out of scope:** room optimisation, video links, UI. Mention CalDAV/iCal export as an adapter on top of the same API.
`,
      `
**Events:** only active users create events, so use DAU as creators: 100M × 25 events/month = **2.5B events/month ≈ 30B/year** (using 500M MAU would overcount 5x).

Per event row ≈ 1 KB (title, description avg 300B, location, RRULE, tz, organiser, etag) → 2.5B × 1 KB = **2.5 TB/month, ~30 TB/year**.

**Attendee rows:** avg 4 guests × 30B = 120B rows/year × 100 B = **12 TB/year**.

**Recurring:** ~30% of events recur; stored once (not expanded), so no blow-up.

**Busy index:** per user, next 12 months of expanded busy intervals (start,end = 16 B). 100M active users × ~1,000 intervals × 16 B ≈ **1.6 TB** — fits in a sharded Redis/Bigtable layer.

**Reminders:** each instance-attendee pair ~1-2 reminders; scheduler rows for the next 24h only: ~100M users × 6 events/day × 1.5 ≈ **900M rows/day**, ~100 B each = 90 GB rolling.

With 3x replication: ~130 TB/year raw.
`,
      `
~~~
Event writes:  2.5B/month / 2.6M s   ≈ 1,000 writes/s   (peak ×5 Monday 9am ≈ 5k/s)
Attendee fan-out: ×4                  ≈ 4,000 row writes/s (peak 20k/s)
View reads:   100M DAU × 10 / 86,400  ≈ 11.6k reads/s    (peak ×3 ≈ 35k/s)
Sync polls/pushes: 100M × 3 devices × ~20/day ≈ 70k/s (mostly "no change")
Free/busy:    ~2k queries/s, each for 2-20 users
Reminders:    ~900M/day ≈ 10k/s avg, but bursty at :00 and :30 → 500k in the minute before 9:00
~~~

The **reminder burst** at round hours (everyone's meetings start at 9:00, 10:00) is the dominant peak: plan for ~50x average for 60 seconds. Sync is the highest raw QPS but cheap if served from a change-log index with a "nothing new" fast path.
`,
      `
~~~http
POST   /v1/calendars/{calId}/events
  { "summary", "start": {"dateTime":"2027-03-09T09:00:00","timeZone":"America/New_York"},
    "end": {...}, "recurrence": ["RRULE:FREQ=WEEKLY;BYDAY=TU;UNTIL=20270601T000000Z"],
    "attendees": [{"email":"a@x.com"}], "reminders": [{"method":"popup","minutes":10}] }
  Idempotency-Key: <uuid>  → 201 { "id", "etag" }

GET    /v1/calendars/{calId}/events?timeMin=&timeMax=&singleEvents=true&pageToken=
  → expanded instances in window, sorted by start
PATCH  /v1/calendars/{calId}/events/{eventId}            If-Match: <etag>   → 412 on conflict
PATCH  /v1/calendars/{calId}/events/{eventId}/instances/{originalStart}   (this instance only)
POST   /v1/calendars/{calId}/events/{eventId}:split?from=  ("this and following")
POST   /v1/events/{eventId}/rsvp { "response": "accepted|declined|tentative" }
POST   /v1/freeBusy { "timeMin", "timeMax", "items": [{"id":"u1"},{"id":"u2"}] }
GET    /v1/calendars/{calId}/events?syncToken=abc   → changed/deleted items + nextSyncToken
POST   /v1/calendars/{calId}/acl { "scope": "user:b@x.com", "role": "reader" }
~~~

- **etag / If-Match** for optimistic concurrency on edits; **syncToken** for incremental sync (410 Gone forces a full resync).
- Recurring edits have three modes: this instance (override row), this-and-following (split the series at a date: end old RRULE with UNTIL, create a new series), all (edit master).
`,
      `
| Data | Store | Why |
|---|---|---|
| Events, attendees, calendars, ACLs | **Spanner** (or sharded **Postgres/MySQL** via Vitess) | Relational, multi-row transactions (event + attendee rows), secondary indexes on time ranges |
| Per-user busy intervals | **Redis** (sorted sets by start) / Bigtable | Fast range scans for free/busy without expanding RRULEs |
| Change log for sync | Spanner table per calendar ordered by commit timestamp | Monotonic sync tokens |
| Reminder schedule | **Cassandra** time-bucketed table | Huge write rate, TTL, partition by minute bucket |
| Search ("dentist") | **Elasticsearch** | Full-text over title/description per user |
| Fan-out / events | **Kafka** | Async invite fan-out, reminder rescheduling, email |

Google itself uses Spanner; in an interview a sharded relational DB keyed by calendar_id is the boring right answer because the access pattern is "by calendar, by time range" with transactional updates.
`,
      `
~~~sql
calendars (calendar_id PK, owner_id, name, default_tz, color)
calendar_acl (calendar_id, principal_id, role ENUM('freebusy','reader','writer','owner'), PK(calendar_id, principal_id))

events (
  event_id      UUID PK,
  calendar_id   BIGINT,            -- organiser's calendar (shard key)
  summary TEXT, description TEXT, location TEXT,
  start_local   TIMESTAMP,          -- wall-clock
  end_local     TIMESTAMP,
  tz            VARCHAR(64),        -- IANA, e.g. 'Europe/London'
  start_utc     TIMESTAMP, end_utc TIMESTAMP,   -- first instance, for indexing
  rrule         TEXT NULL,          -- 'FREQ=WEEKLY;BYDAY=TU'
  series_end_utc TIMESTAMP NULL,    -- NULL = infinite
  exdates       TIMESTAMP[],
  etag BIGINT, updated_at TIMESTAMP, deleted BOOLEAN
)
INDEX (calendar_id, start_utc), INDEX (calendar_id, series_end_utc)

event_overrides (event_id, original_start_utc, new_start, new_end, summary..., cancelled, PK(event_id, original_start_utc))

attendees (event_id, user_id/email, rsvp ENUM, is_organizer, personal_reminders JSON, PK(event_id, user_id))
user_event_index (user_id, event_id, calendar_id, start_utc, series_end_utc)   -- "events I am invited to", sharded by user_id

reminder_jobs (bucket_minute, shard, fire_at, event_id, instance_start, user_id, method, PK((bucket_minute, shard), fire_at, event_id, user_id))
changes (calendar_id, commit_ts, event_id, op)   -- sync log
~~~

**Range query for a window:** non-recurring events with start_utc < timeMax AND end_utc > timeMin, plus recurring masters with start_utc < timeMax AND (series_end_utc IS NULL OR series_end_utc > timeMin) → expand RRULE in the app, apply exdates and overrides.
`,
      `
**Write path:** Client → API Gateway (auth, rate limit) → **Event Service** → transaction: insert event + organiser attendee row + change-log row → publish "event.changed" to **Kafka** → return 201 with etag.

**Fan-out consumers (Kafka):**
- **Invite Service:** for each guest writes user_event_index rows (batched, 1k per txn for 20k-guest events), sends push/email with .ics to external guests.
- **Busy Index Builder:** expands the series for the next 12 months and updates each attendee's busy sorted set in Redis.
- **Reminder Scheduler:** computes reminder fire times for the next 24-48h and writes reminder_jobs rows; a daily roller extends the horizon for long-running series.
- **Sync Notifier:** pushes "calendar changed" via FCM/APNs/WebSocket so devices pull with their syncToken.

**Read path:** Calendar View Service fetches the user's calendars (ACL), then for each calendar queries events in the window from the shard, expands recurrences with an RRULE library (e.g. ical4j / python-dateutil), merges overrides, and returns sorted instances. Results for "this week" are cached.

**Reminder delivery:** Reminder Workers own a set of shards; each minute they scan bucket (now+1min), and send via the **Notification Service** (push/email) with idempotency key (event_id, instance_start, user_id, method).
`,
      `
- **View cache:** Redis key view:{user}:{weekStart} → expanded instances JSON, TTL 10 min, invalidated by event.changed for any calendar in the user's set (keep a reverse map calendar → subscribed users; for huge shared calendars just rely on TTL).
- **Busy index** itself is a precomputed cache: free/busy reads ZRANGEBYSCORE busy:{user} timeMin timeMax for each requested user — no RRULE expansion on the hot path.
- **ACL cache** in-process (30s TTL) because every read checks permissions.
- **Client-side cache:** mobile apps hold a local SQLite copy of ±3 months and sync deltas; most "opens" never hit the server except for a cheap sync check (syncToken unchanged → 304).
- **RRULE expansion memoisation:** cache expanded instances per (event_id, etag, month) since popular recurring series (company all-hands) are expanded for thousands of viewers.
`,
      `
- Global L7 load balancer (GFE/Envoy) routes to the nearest region; services are stateless behind it, round-robin / least-request.
- **Shard-aware routing** for the Event Service: a router maps calendar_id → shard (Vitess vtgate / Spanner handles this internally).
- Separate pools for the view/read path, the write path and the sync endpoint so a sync storm (devices waking at 8am) cannot starve writes.
- Reminder Workers are not load-balanced by HTTP: they claim **shards of the reminder table via leases** in ZooKeeper/etcd, so each bucket shard has exactly one active owner and rebalances on worker death.
- WebSocket/long-poll connections for web clients use consistent hashing on user_id at the LB so a user's tabs land on the same gateway.
`,
      `
**Kafka topics:**
- event.changed (key = event_id, ordering per event) — consumed by Invite, Busy Index, Reminder Scheduler, Search Indexer, Sync Notifier.
- rsvp.changed (key = event_id) — updates attendee row, notifies organiser, updates the guest's busy index (declined → remove busy).
- notifications.outbound — push/email jobs for the Notification Service.

**Why async:** a 20k-guest all-hands would otherwise make the organiser wait for 20k row writes and emails. The organiser's write commits once; guests converge within seconds.

**Idempotency:** consumers are at-least-once; every write uses the event etag — a consumer ignores a message whose etag is older than what it already applied. Emails dedupe by (event_id, etag, recipient).

Large fan-out is chunked: the Invite Service splits 20k attendees into 200 tasks of 100 on a work queue so retries are small.
`,
      `
- **Events / calendars / ACL:** shard by **calendar_id** — every read and write of an event names its calendar. A user's primary calendar id embeds the user's shard, so their own data is co-located.
- **user_event_index:** shard by **user_id** (the guest's view "events I'm invited to") — this is the denormalised fan-out table that avoids scatter-gather across organisers' shards.
- **Busy index:** Redis Cluster sharded by user_id; free/busy for 10 users = 10 parallel key reads.
- **Reminder jobs:** partition key (bucket_minute, shard 0..255) so the 9:00 burst is spread across 256 partitions and 256 workers instead of one hot partition.
- **Hot calendars** (a company holiday calendar subscribed by 100k users) are read-heavy but small → cache them aggressively; they do not need special sharding.
`,
      `
- Spanner / Postgres: synchronous replication across 3 zones in a region (Paxos in Spanner; sync standby + Patroni for Postgres) → RPO 0 for event writes.
- Cross-region: Spanner multi-region configuration, or async replicas per region with the user's home region as the write leader. Calendar users are geographically sticky so a home-region model works.
- Redis busy index: primary + replica; it is rebuildable from the events tables, so losing it costs only recomputation.
- Cassandra reminder table: RF=3, LOCAL_QUORUM writes and reads.
- Kafka: RF=3, min.insync.replicas=2, acks=all for event.changed (losing it would mean guests never see an event).
`,
      `
- Static web app bundles (JS/CSS/fonts, icons) served from the **CDN** with content-hashed filenames and long max-age.
- Event attachments and images (Drive links) are served by the file service's CDN, not ours.
- **Public calendars** (e.g. "US Holidays", sports schedules) are exported as .ics feeds that can be cached at the edge for an hour — millions of subscribers fetch the same file.
- Personal event data is **never** CDN-cached (private, per user); it goes through the API with Cache-Control: private.
- Time-zone database (IANA tzdata) ships with clients and servers; updates (governments change DST rules) are rolled out like a config push, and the busy index is recomputed for affected zones.
`,
      `
- **Organiser's event:** strong consistency — a single-row transaction with etag (optimistic concurrency). Two editors racing: the second gets 412 Precondition Failed and refetches.
- **Guest views and busy index:** eventual consistency, converged within seconds via Kafka consumers. A guest might see the old time for a few seconds — acceptable.
- **RSVP:** each attendee owns their row, so RSVPs never conflict with organiser edits (field-level ownership). Organiser edits that change time reset RSVPs to "needsAction" for affected guests.
- **Sync tokens** are based on monotonic commit timestamps (Spanner TrueTime / a per-shard sequence), so a client never misses a change; deletions are kept as tombstones for 30 days, after which old tokens get 410 Gone → full resync.
- **Offline edits:** client sends If-Match with the etag it last saw; on conflict the server returns the current version and the client merges (last-writer-wins per field, prompting the user only if the same field changed).
`,
      `
- Target 99.99% for read and write. Reads can be served from replicas/caches; the mobile app works offline from its local store.
- Multi-AZ for every tier; multi-region failover of the home-region leader within minutes (Spanner does this automatically).
- **Graceful degradation:** if the busy index is down, free/busy falls back to on-the-fly expansion from events (slower, rate-limited). If the Invite Service lags, the organiser's own event is still saved.
- Reminders are the most visible availability feature: run the reminder workers in every region with shard leases, so a region loss reassigns shards to another region within 30s.
- Email to external guests can be delayed minutes without user-visible harm; push reminders cannot.
`,
      `
- **Reminder worker crash:** its lease expires (10s), another worker takes the shard and rescans the current and previous bucket. Sends are idempotent via a sent-log keyed (event_id, instance_start, user_id, method) with a 48h TTL → no duplicates, no misses.
- **Event edited after reminders scheduled:** Reminder Scheduler deletes old jobs and writes new ones on event.changed; the worker also re-reads the event at fire time and skips if etag changed or the event was cancelled/declined.
- **Kafka consumer lag:** monitored; busy index and invites are rebuilt by replaying from offsets. A nightly reconciliation job compares attendees table vs user_event_index and repairs drift.
- **Partial fan-out failure** on a 20k invite: chunked tasks are retried independently; each chunk write is an idempotent upsert.
- **Bad tzdata push:** versioned; can roll back and recompute affected busy intervals.
`,
      `
- Stateless API tiers autoscale on RPS; DB shards split as calendars grow (Vitess resharding / Spanner auto-split).
- Recurring events never expand into storage, so storage grows with events created, not with time.
- The biggest scaling lever is **client sync**: 70k/s sync checks are mostly "no change" → served from a per-calendar latest-commit-ts cache in Redis without touching the DB.
- 10x growth: add DB shards and Redis nodes, increase reminder bucket shards from 256 to 2,048, partition Kafka topics further (event.changed with 512 partitions).
- Enterprise domains with 100k users: free/busy across a whole team is capped (e.g. 50 users per query) and uses parallel fan-out.
`,
      `
- **Reminder burst at the top of the hour** → pre-compute jobs 24h ahead and spread across many bucket shards; workers prefetch the next bucket 30s early and send with fire_at precision.
- **Huge recurring series viewed by many** (daily stand-up of a 5k-person org) → memoised expansion per etag.
- **Big invites** → chunked async fan-out; organiser not blocked.
- **"This and following" edits** on long series → split into two series instead of rewriting thousands of overrides.
- **Free/busy across 50 people** → precomputed busy sorted sets, parallel reads, and returning merged busy blocks rather than event details (also a privacy requirement).
- **DST bugs** → always expand in the event's IANA zone, then convert to UTC; never add 24h to a UTC timestamp to get "tomorrow 9am".
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Recurring storage | Materialise every instance | Store RRULE + exceptions, expand on read | **B**: infinite series, cheap edits; cost is CPU on read, mitigated by caching |
| Time storage | UTC only | Local wall time + IANA tz (+ UTC for indexing) | **B**: "9am every Tuesday" must stay 9am across DST |
| Guest copy | Copy event per guest | One canonical event + attendee rows + per-user index | **B**: one source of truth, cheap edits; needs fan-out index |
| Invite fan-out | Synchronous | Async via Kafka | **Async**: organiser latency independent of guest count |
| Free/busy | Expand on query | Precomputed busy index | **Precompute**: fast reads, staleness of seconds |
| Conflicts | Locks | etag optimistic concurrency + LWW per field | **etag**: rare conflicts, offline-friendly |
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'Web / Mobile Calendar App', kind: 'client' },
        { id: 'gw', label: 'API Gateway', kind: 'apigateway' },
        { id: 'auth', label: 'Auth Service (OAuth)', kind: 'auth' },
        { id: 'event', label: 'Event Service', kind: 'microservice' },
        { id: 'view', label: 'Calendar View Service', kind: 'microservice' },
        { id: 'fb', label: 'Free/Busy Service', kind: 'microservice' },
        { id: 'db', label: 'Events DB (Spanner / sharded Postgres)', kind: 'postgres' },
        { id: 'kafka', label: 'Kafka (event.changed)', kind: 'kafka' },
        { id: 'invite', label: 'Invite Service', kind: 'worker' },
        { id: 'busy', label: 'Busy Index (Redis)', kind: 'redis' },
        { id: 'sched', label: 'Reminder Scheduler', kind: 'worker' },
        { id: 'jobs', label: 'Reminder Jobs (Cassandra)', kind: 'cassandra' },
        { id: 'notify', label: 'Notification Service (push/email)', kind: 'notification' },
        { id: 'cache', label: 'View Cache (Redis)', kind: 'cache' },
      ],
      edges: [
        { from: 'client', to: 'gw', label: 'HTTPS' },
        { from: 'gw', to: 'auth', label: 'verify token' },
        { from: 'gw', to: 'event', label: 'create/edit' },
        { from: 'gw', to: 'view', label: 'list window' },
        { from: 'gw', to: 'fb', label: 'freeBusy' },
        { from: 'event', to: 'db', label: 'txn + etag' },
        { from: 'event', to: 'kafka', label: 'publish change' },
        { from: 'view', to: 'cache', label: 'read-through' },
        { from: 'view', to: 'db', label: 'range query' },
        { from: 'fb', to: 'busy', label: 'ZRANGEBYSCORE' },
        { from: 'kafka', to: 'invite', label: 'fan-out' },
        { from: 'kafka', to: 'sched', label: 'reschedule' },
        { from: 'invite', to: 'busy', label: 'update busy' },
        { from: 'invite', to: 'notify', label: 'invite email' },
        { from: 'sched', to: 'jobs', label: 'write bucket' },
        { from: 'jobs', to: 'notify', label: 'due reminders' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['recurring', 'rrule', 'rsvp', 'reminder', 'free/busy', 'time zone', 'sync'] },
      { dimension: 'API design', keywords: ['timemin', 'synctoken', 'etag', 'if-match', 'instances', 'idempotency'] },
      { dimension: 'Database design', keywords: ['calendar_id', 'attendees', 'overrides', 'exdates', 'start_utc', 'user_event_index'] },
      { dimension: 'Scalability', keywords: ['shard', 'fan-out', 'kafka', 'busy index', 'bucket', 'expand on read'] },
      { dimension: 'Fault tolerance', keywords: ['lease', 'idempotent', 'replica', 'reconciliation', 'tombstone', 'multi-az'] },
      { dimension: 'Concurrency', keywords: ['optimistic concurrency', 'etag', '412', 'last-writer-wins', 'conflict'] },
      { dimension: 'Trade-offs', keywords: ['materialise', 'dst', 'iana', 'eventual consistency', 'async', 'precompute'] },
      { dimension: 'Communication', keywords: ['out of scope', 'decision', 'option a', 'pick', 'peak'] },
    ],
    followUps: [
      'A user in London has a weekly 9am meeting and the UK changes to summer time. Walk through how every view and reminder stays correct.',
      'The organiser changes "this and all following" instances of a 3-year daily series. What do you write to the database?',
      'How do you guarantee a reminder fires exactly once if a worker crashes mid-send?',
      'Design "find a time" for 15 people across 4 time zones with working hours.',
      'A 20k-person all-hands is moved by 30 minutes. How long until everyone sees it, and what is the load?',
      'How does incremental sync work after a device has been offline for 3 months?',
      'How would you support delegated access (an assistant managing an executive\'s calendar)?',
    ],
    whatIf: [
      'A government announces DST abolition with two weeks\' notice and the IANA tzdata changes.',
      'The reminder Cassandra cluster is unavailable for 10 minutes spanning 9:00 Monday morning.',
      'An organiser with a 50k-member mailing list sends an invite, then deletes the event 5 seconds later.',
      'Two assistants edit the same executive meeting\'s time from different devices while one is offline.',
      'Product asks for "smart scheduling" that books the best slot automatically for 1,000 interview loops a day.',
    ],
    next: ['hld-notification-service', 'chat-application'],
  },
  // ───────────────────────────────────────────── Netflix concurrent stream limit
  {
    slug: 'netflix-concurrent-streams',
    kind: 'HLD',
    title: 'Netflix: Limit the Number of Screens Each User Can Watch',
    difficulty: 'Medium',
    tags: ['concurrency', 'distributed-locking', 'leases', 'consistency', 'multi-region'],
    companies: ['Some FAANG'],
    summary: 'Enforce "N simultaneous screens per plan" for 250M accounts with stream leases, heartbeats and a race-free Nth-stream check.',
    statement: `## Netflix: Limit the Number of Screens Each User Can Watch

A Netflix account's plan allows a fixed number of **concurrent streams**: Basic = 1, Standard = 2, Premium = 4. When a member presses Play on a device, the system must decide whether the account already has N active streams. If it does, the device shows "Too many people are using your account right now" and optionally lets the user **stop playback on another device** (a "kick").

**Scale:** 250M accounts, ~600M registered devices, peak **25M concurrent streams** globally (evening in each region), ~150k play starts per second at peak, playback sessions lasting 5 minutes to 4 hours. Devices include TVs, consoles, phones (which go to sleep, lose network in tunnels, and come back) and browsers.

**Focus on:**
- How a stream is represented (a lease with a TTL and heartbeats) and how stale streams expire when a device crashes or loses network.
- The race when two family members press Play at the same moment for the last slot.
- Multi-region: an account's members may be in different regions (one in Europe, one in the US) and regions can partition.
- Fail-open vs fail-closed when the limiter itself is down — this is revenue and customer-experience critical.
- Kicking a stream on another device and making that device actually stop.

**Out of scope:** video encoding/CDN delivery (Open Connect), DRM licence internals beyond how they hook into the check, billing.`,
    functional: [
      'On play start, acquire a stream slot for the account if active streams < plan limit; otherwise reject with the list of active devices',
      'Devices send heartbeats every ~30-60s while playing; a lease expires if heartbeats stop (crash, network loss)',
      'Explicit release on stop/pause-timeout/app close frees the slot immediately',
      'Show active streams (device name, title, location) and allow a member to stop another device\'s stream',
      'Plan upgrades/downgrades take effect on the next acquire (and optionally immediately for downgrades)',
      'The same device resuming or seeking must not consume a second slot (idempotent per device/session)',
      'Downloads for offline viewing have a separate per-device download limit (mention only)',
    ],
    nonFunctional: [
      'Acquire decision p99 < 50ms (it sits on the play-start critical path, budget ~1s total)',
      'Handle 150k acquires/s and ~500k heartbeats/s at peak (25M streams / 60s ≈ 420k/s)',
      'Never allow more than N + 1 streams for more than one heartbeat interval, even under races',
      'Stale slot released within 2 minutes of a device going silent',
      'Availability 99.99%; on limiter outage, fail-open (playback continues) with audit',
      'Multi-region: no cross-region round trip on the heartbeat path',
    ],
    clarifyingQuestions: [
      { q: 'Is the limit strict? What if we briefly allow N+1?', a: 'Slight over-allowance for seconds during a partition is acceptable; blocking a paying user wrongly is worse. Target strict in the normal case.' },
      { q: 'What counts as a stream — does paused playback hold a slot?', a: 'Yes for a while: paused streams keep heartbeating for up to ~15 minutes, then release.' },
      { q: 'How do we identify a device and session?', a: 'Device id from the device registration (ESN) plus a playback session id generated on play start.' },
      { q: 'Should a device that loses network for 20 seconds lose its slot?', a: 'No. TTL should be ~2-3 heartbeat intervals (e.g. 90-120s) so short drops do not kick viewers.' },
      { q: 'Where is the check enforced?', a: 'In the playback licence / manifest flow: no slot, no DRM licence. Heartbeats also renew the licence so a kicked device stops within one renewal.' },
      { q: 'Are profiles relevant?', a: 'No, the limit is per account, not per profile.' },
    ],
    hints: [
      'Model each active playback as a lease: (account, session_id, device, expires_at). What happens when the device dies silently?',
      'Heartbeats extend the lease. Choose the TTL relative to the heartbeat interval so brief network blips do not drop the slot.',
      'The Nth-stream race: two devices check "count < N" at the same time and both insert. You need an atomic check-and-insert per account.',
      'Redis with a Lua script over a per-account sorted set (score = expiry) gives atomic "remove expired, count, add" in one step. Alternatively a conditional write with a version number in DynamoDB.',
      'Tie enforcement to the DRM licence: the licence is short-lived and renewed with the heartbeat, so a rejected or kicked device actually stops.',
      'Multi-region: home the account\'s counter in one region (by account id) and accept a cross-region acquire only on play start; heartbeats can go local with async reconciliation. Decide fail-open vs fail-closed explicitly.',
    ],
    sections: sections(
      `
**Functional:** acquire slot on play, heartbeat/renew, release on stop, list active streams, kick another device, plan-based limit (1/2/4), idempotent re-acquire for the same session.

**Non-functional:** low-latency acquire (< 50ms p99) on the play path, high heartbeat throughput, bounded over-allowance (≤ N+1 briefly), fast expiry of dead streams (≤ 2 min), fail-open when the service is unhealthy, multi-region.

**Key assumptions:** peak 25M concurrent streams, 150k play starts/s, heartbeat every 60s, lease TTL 120s, paused streams release after 15 min of pause.

**Out of scope:** video delivery, encoding, billing. The DRM licence server is in scope only as the enforcement hook.
`,
      `
**Active leases:** 25M concurrent streams × ~150 B (account_id 8B, session_id 16B, device_id 16B, device name/title/geo ~80B, expires_at 8B) ≈ **3.75 GB** of hot state. Tiny: fits comfortably in a Redis cluster even with 3x overhead (~12 GB).

**Accounts with any stream:** ~15M at peak; per-account sorted set overhead ~200 B → +3 GB.

**Session history / audit** (for fraud and password-sharing analytics): 150k starts/s at peak, avg ~50k/s × 86,400 ≈ **4.3B events/day** × 200 B ≈ **860 GB/day** into Kafka → S3, compressed ~150 GB/day.

**Plan table:** 250M accounts × 50 B ≈ 12.5 GB, cached.

The hot state is small; the challenge is **throughput and atomicity**, not storage.
`,
      `
~~~
Play starts:  peak 150k/s  (avg ~40k/s)
Heartbeats:   25M streams / 60s interval ≈ 420k/s at peak
Releases:     ≈ play starts ≈ 150k/s
List/kick:    small (< 5k/s)
Total ops on the lease store ≈ 720k/s at peak
~~~

Per region (3 big regions, roughly by timezone the peak rotates): ~250-350k ops/s per region at its local evening peak. A Redis Cluster of 30 primaries handles ~100k ops/s each with Lua → ~3x headroom.

**Bandwidth:** heartbeat ≈ 300 B request → 420k × 300 B ≈ 126 MB/s inbound globally. Negligible relative to video.

Latency budget: play start has ~1s for manifest + licence + first segment; the slot check gets ≤ 50ms.
`,
      `
~~~http
POST /v1/streams/acquire
  Authorization: Bearer <device token>
  { "account_id", "device_id", "session_id": "uuid-from-device", "title_id", "plan_hint" }
  → 200 { "lease_id", "expires_at", "heartbeat_interval_s": 60, "licence": "<drm>" }
  → 409 { "error": "STREAM_LIMIT", "limit": 2, "active": [{ "session_id", "device_name": "Living Room TV", "title", "country", "started_at" }] }

POST /v1/streams/{session_id}/heartbeat   { "position_s", "state": "playing|paused" }
  → 200 { "expires_at", "licence_renewal" }   |  410 Gone (lease revoked/kicked → stop playback)

POST /v1/streams/{session_id}/release      → 204 (idempotent)
GET  /v1/accounts/{id}/streams             → active streams
POST /v1/accounts/{id}/streams/{session_id}:kick   → 202 (target gets 410 on next heartbeat / push)
~~~

- **Idempotent acquire:** the device generates session_id; repeating acquire with the same session_id renews instead of adding a second slot (handles client retries and seeks).
- 409 carries the active list so the UI can offer "stop watching on Living Room TV".
`,
      `
| Need | Choice | Why |
|---|---|---|
| Active leases, atomic count-and-add | **Redis Cluster** (sorted set per account + Lua) | Sub-ms, atomic scripts, TTL semantics, 100k+ ops/s per shard |
| Durable fallback / multi-region source of truth | **DynamoDB** global table or Cassandra (LWT) | Conditional writes, survives Redis loss |
| Plan limits | Account service DB (MySQL) + cache | Changes rarely |
| Audit / analytics of sessions | **Kafka** → S3 / data lake | Password-sharing detection, debugging disputes |
| Kick delivery | Push channel (existing device messaging) | Stop the device fast |

Why not a relational row lock per account? 150k acquires/s with SELECT ... FOR UPDATE across regions is heavy; Redis Lua gives the same serialisation per account at far lower latency. The lease state is **soft state**: losing it means everyone re-acquires on next heartbeat, which is recoverable.
`,
      `
~~~
# Redis (hash tag keeps both keys on one shard)
streams:{acct123}      ZSET   member = session_id, score = expires_at_ms
stream:{acct123}:s-9f2 HASH   device_id, device_name, title_id, country, started_at, state
plan:{acct123}         STRING limit (cached from Account DB, TTL 10 min)
revoked:{acct123}      SET    session_ids kicked (TTL 5 min)

# DynamoDB (durable, optional per-region reconciliation)
account_streams
  PK account_id
  attributes: version (number), sessions: map<session_id, {device_id, expires_at, region}>
  conditional update: version = :expected

# Kafka topic stream-events: { account_id, session_id, device_id, type: acquire|renew|release|expire|kick|reject, ts, region }
~~~

**Acquire Lua (atomic per account):**
~~~
ZREMRANGEBYSCORE streams:{a} -inf now        -- drop expired leases
if ZSCORE streams:{a} session ~= nil then ZADD streams:{a} now+ttl session; return OK  -- idempotent renew
if ZCARD streams:{a} >= limit then return REJECT + ZRANGE list
ZADD streams:{a} now+ttl session; HSET details; EXPIRE keys ttl*2; return OK
~~~
`,
      `
**Play start:** Device → API Gateway → **Playback Service** (manifest) → **Stream Limiter Service** acquire → on OK → **DRM Licence Service** issues a short-lived licence (e.g. valid 2-3 minutes) bound to session_id → playback starts.

**Heartbeat:** every 60s the device calls heartbeat; the limiter runs ZADD XX (only if member exists) to extend expiry and checks the revoked set. On success the licence is renewed. If the session is missing (expired or kicked) → 410 and the player stops; the licence also stops renewing, so even a hacked client stops within one licence period.

**Release:** stop/close calls release (ZREM). If the device crashes, expiry after TTL (120s) frees the slot: no sweeper needed because every acquire removes expired members first (lazy expiry).

**Kick:** member taps "stop on Living Room TV" → limiter ZREMs that session and adds it to revoked set → push message to the target device → device stops; worst case it learns on its next heartbeat.

**Events:** every acquire/reject/release goes to **Kafka** for analytics (password-sharing signals, rejection rate dashboards) — async, off the critical path.
`,
      `
- **Plan limit cache:** in-process cache of plan:{acct} with 10-minute TTL plus invalidation event on plan change (upgrade should apply immediately → publish plan.changed and delete keys).
- The lease store itself is an in-memory store (Redis) — it is the cache and the primary for soft state; DynamoDB only for durability/regional reconciliation if required.
- **Device metadata** (device names) cached at the limiter to fill the 409 active list without calling the device registry.
- **Negative cache:** none — rejections must reflect real-time state.
- Client side: the player caches its lease_id and expires_at, so it can resume after a seek or brief pause without re-acquiring.
`,
      `
- Global GeoDNS → regional L7 load balancers → stateless Stream Limiter instances (round-robin).
- The limiter routes each request to the Redis shard by **hash tag {account_id}**, so all ops for an account serialise on one shard — this is what makes the Lua script race-free.
- Heartbeats are the bulk of traffic; put them on a dedicated, lightweight endpoint pool (and gRPC/HTTP2 keep-alive) so a heartbeat storm after a network outage (millions of devices reconnect) cannot starve acquires.
- **Jittered heartbeats:** server returns heartbeat_interval_s with ±10% jitter to avoid synchronised waves after a regional reconnect.
- Load shedding: if the limiter is overloaded, shed heartbeats first (return 200 with extended expiry) — never shed acquires into a reject.
`,
      `
- **Kafka stream-events** (key = account_id): acquire, renew (sampled 1/10 to cut volume), release, expire, kick, reject. Consumers:
  - Analytics → S3 data lake (password sharing detection, "household" features).
  - Monitoring → rejection rate per region/device type (a spike = bug or outage).
  - Reconciliation → rebuild per-account state into DynamoDB for cross-region view.
- **Kick fan-out** via the device push channel (the same one used for "remote control" features); asynchronous and best-effort, backstopped by heartbeat 410.
- **Plan changes** arrive on a plan.changed topic from billing; the limiter consumer updates the cache. On downgrade (4 → 2) with 4 active streams, do not kill streams mid-movie; just block new acquires until below the limit.

The critical acquire/heartbeat path never waits on a queue.
`,
      `
- **Shard by account_id** — the only key every operation needs. Redis Cluster 16,384 slots; hash tag {account_id} keeps the ZSET and detail hashes together.
- Even distribution: accounts are uniform; the largest account has at most 4 members in the set, so no hot keys (unlike, say, a celebrity in a social feed).
- 25M leases over 30 shards ≈ 830k leases per shard — trivial memory; the shard count is driven by ops/s, not size.
- DynamoDB table partitioned by account_id as well.
- Shard count scaling: Redis Cluster resharding moves slots online; during migration, MOVED/ASK redirects are handled by the client.
`,
      `
- Each Redis primary has 1-2 replicas in other AZs; automatic failover (cluster mode).
- **Replication is async**, so a failover can lose the last few hundred ms of acquires. Consequence: a slot might appear free briefly → at worst N+1 streams until the next heartbeat re-acquires (heartbeat on a missing session does a re-acquire attempt — "renew or acquire"). Acceptable per the requirement.
- Optionally use **WAIT 1 5** after acquire for the last-slot case only (synchronous ack from one replica) to shrink that window, costing ~1ms.
- Multi-region: the account has a **home region** (by account_id hash or billing country). Acquire is routed to the home region's Redis (one cross-region RTT of ~80ms on play start only, acceptable). Heartbeats are written locally and replicated asynchronously; the home region treats a session as alive if either it or the replicated heartbeat is fresh.
`,
      `
- The CDN (Open Connect) serves video bytes and is **not** where the limit is enforced — but it cooperates: video segment URLs are signed, short-lived tokens tied to the playback session, so a device without a valid lease stops getting fresh manifest/URL tokens.
- The DRM licence is the real enforcement point: licences valid ~2-3 minutes, renewed only via a successful heartbeat.
- The limiter API itself is dynamic and personal → never CDN cached.
- Edge PoPs can terminate TLS for heartbeat calls to cut handshake latency for 420k/s of small requests (keep-alive connections from edge to origin).
`,
      `
- **Per-account linearisability inside a region:** all operations on an account execute on one Redis primary in a Lua script → no two acquires interleave, so the Nth-stream race (two family members pressing Play at once for the last slot) has a single winner. The loser gets 409 with the winner in the active list.
- **Across regions:** acquire goes to the home region (strong for the decision). If the home region is unreachable, fall back to the local region with a local count (possible over-allowance during a partition — bounded by number of regions × N, accepted and logged).
- **Expiry is time-based**, so clocks matter: use the Redis server's time (redis.call('TIME')) inside the script, never the device's clock.
- **Idempotency** via client session_id: retries and duplicate acquires converge to one lease.
- Analytics are eventually consistent.
`,
      `
- **Fail-open policy:** if the limiter is unavailable or slow (> 100ms), the Playback Service allows playback and issues a licence with a short validity, logging "unenforced" events. Blocking 25M paying viewers because a counter is down is far worse than letting a few accounts exceed N for minutes.
- Circuit breaker around the limiter in the Playback Service (Hystrix/Resilience4j style); limiter outages are paged.
- Multi-AZ Redis with replicas, multi-region deployment; on loss of a whole region, accounts homed there fail over to a secondary home region; their leases are rebuilt as devices heartbeat ("renew or acquire").
- Graceful degradation order: drop analytics events → extend heartbeat interval (120s) to cut load → fail open.
`,
      `
- **Device crash / network loss:** no release call; lease expires after TTL (120s) and the next acquire's ZREMRANGEBYSCORE clears it. Paused-but-alive devices keep the slot up to 15 minutes, then the client releases.
- **Redis primary failover:** recent leases may be lost; devices' next heartbeat returns "unknown session" → limiter re-acquires on their behalf if a slot is free (renew-or-acquire). Rare N+1 is accepted.
- **Client retries:** idempotent session_id prevents double counting.
- **Kick message lost:** the target stops at its next heartbeat (≤ 60s) or licence expiry (≤ 3 min).
- **Clock skew between regions:** expiry uses server time of the home shard; replicated heartbeats carry server timestamps.
- **Thundering herd after an ISP outage:** millions of heartbeats + acquires at once → jitter, renew-or-acquire on heartbeat so devices do not all go through the heavier play-start path.
`,
      `
- Stateless limiter instances autoscale on RPS.
- Redis Cluster scales horizontally by adding shards; at 720k ops/s globally, ~30 primaries is enough; at 10x (household features, more devices), 300 primaries or move heartbeats to a cheaper path.
- **Reduce heartbeat volume:** piggyback heartbeats on licence renewals and segment fetches; longer interval (60s → 120s) with TTL 300s halves load at the cost of slower stale-slot release.
- The design generalises to "N concurrent X per account" (concurrent game sessions, API concurrency limits) — same lease + Lua pattern.
`,
      `
- **Heartbeat throughput** dominates (420k/s) → dedicated endpoint, connection reuse, sampling of renew events into Kafka, and lazy expiry instead of a sweeper.
- **Last-slot race** → solved by per-account atomic Lua; without it, check-then-insert across two app servers lets both in.
- **Cross-region acquires** add ~80ms on play start only — acceptable; never on heartbeat.
- **Reconnect storms** after outages → jitter + renew-or-acquire + load shedding of heartbeats (extend expiry instead of failing).
- **Reject false positives** (a TV that crashed still holds the slot for 2 minutes) → show the active list with "stop this device" so users self-serve; tune TTL.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Stream state | Counter (INCR/DECR) | Set of leases with expiry | **Leases**: a crashed device never DECRs; leases self-heal |
| Atomicity | DB row lock (SELECT FOR UPDATE) | Redis Lua per account | **Lua**: sub-ms, same per-key serialisation |
| TTL length | Short (60s): fast release, more false kicks | Long (300s): fewer kicks, slower release | **~120s** with 60s heartbeat |
| Outage behaviour | Fail-closed (strict) | Fail-open (availability) | **Fail-open** with audit; revenue loss < customer churn |
| Multi-region | Global consensus (Spanner) per acquire | Home region + local heartbeats | **Home region**: one RTT on play start only |
| Enforcement | Trust client | Bind to DRM licence renewal | **DRM**: a modified client still stops |
`,
    ),
    reference: {
      nodes: [
        { id: 'device', label: 'Device (TV / phone / browser player)', kind: 'client' },
        { id: 'lb', label: 'Regional Load Balancer', kind: 'loadbalancer' },
        { id: 'gw', label: 'API Gateway', kind: 'apigateway' },
        { id: 'play', label: 'Playback Service', kind: 'microservice' },
        { id: 'limiter', label: 'Stream Limiter Service', kind: 'microservice' },
        { id: 'redis', label: 'Lease Store (Redis Cluster, ZSET per account)', kind: 'redis' },
        { id: 'drm', label: 'DRM Licence Service', kind: 'auth' },
        { id: 'acct', label: 'Account / Plan DB', kind: 'mysql' },
        { id: 'dynamo', label: 'Durable Stream State (DynamoDB global table)', kind: 'dynamodb' },
        { id: 'kafka', label: 'Kafka (stream-events)', kind: 'kafka' },
        { id: 'push', label: 'Device Push (kick)', kind: 'notification' },
        { id: 'cdn', label: 'Open Connect CDN (signed URLs)', kind: 'cdn' },
        { id: 'mon', label: 'Monitoring (reject rate)', kind: 'monitoring' },
      ],
      edges: [
        { from: 'device', to: 'lb', label: 'play / heartbeat' },
        { from: 'lb', to: 'gw', label: 'HTTPS' },
        { from: 'gw', to: 'play', label: 'start playback' },
        { from: 'gw', to: 'limiter', label: 'heartbeat' },
        { from: 'play', to: 'limiter', label: 'acquire' },
        { from: 'limiter', to: 'redis', label: 'Lua check-and-add' },
        { from: 'limiter', to: 'acct', label: 'plan limit' },
        { from: 'limiter', to: 'dynamo', label: 'reconcile' },
        { from: 'play', to: 'drm', label: 'issue licence' },
        { from: 'limiter', to: 'kafka', label: 'events' },
        { from: 'limiter', to: 'push', label: 'kick' },
        { from: 'push', to: 'device', label: 'stop' },
        { from: 'device', to: 'cdn', label: 'video segments' },
        { from: 'kafka', to: 'mon', label: 'metrics' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['plan limit', 'heartbeat', 'release', 'kick', 'active streams', 'paused'] },
      { dimension: 'API design', keywords: ['acquire', 'session_id', '409', '410', 'idempotent', 'heartbeat'] },
      { dimension: 'Database design', keywords: ['sorted set', 'zset', 'expires_at', 'hash tag', 'account_id', 'conditional'] },
      { dimension: 'Concurrency', keywords: ['race', 'lua', 'atomic', 'last slot', 'serialise', 'n+1'] },
      { dimension: 'Scalability', keywords: ['shard', 'redis cluster', 'lazy expiry', 'jitter', 'stateless', 'ops/s'] },
      { dimension: 'Fault tolerance', keywords: ['lease', 'ttl', 'fail-open', 'failover', 'renew-or-acquire', 'circuit breaker'] },
      { dimension: 'Trade-offs', keywords: ['counter', 'drm', 'home region', 'fail-closed', 'over-allowance', 'ttl length'] },
      { dimension: 'Communication', keywords: ['out of scope', 'decision', 'option a', 'pick', 'peak'] },
    ],
    followUps: [
      'Two devices press Play at the same millisecond for the last slot on different app servers. Prove only one wins.',
      'Why not just INCR on play and DECR on stop? What breaks?',
      'A member is on a plane with downloads, then lands and streams. How do offline downloads interact with the limit?',
      'The home region of an account is unreachable. What do you do on play start, and what is the worst-case over-allowance?',
      'How do you stop a modified client that ignores the 410 and keeps playing?',
      'Product wants to detect password sharing outside the household. What data from this system helps?',
      'How would you change the design if the limit were 100 concurrent sessions for an enterprise account?',
    ],
    whatIf: [
      'A Redis primary fails over and loses the last 500ms of writes during the Sunday evening peak.',
      'A popular TV model has a firmware bug that never sends release and heartbeats every 5 seconds.',
      'An ISP outage drops 3M devices, which all reconnect within the same 20 seconds.',
      'A member downgrades from Premium (4) to Basic (1) while 4 streams are playing.',
      'Legal requires the limit to be strictly enforced (never N+1) in one country.',
    ],
    next: ['netflix', 'distributed-rate-limiter'],
  },
  // ───────────────────────────────────────────── Credit card processing
  {
    slug: 'credit-card-processing',
    kind: 'HLD',
    title: 'Design a Credit Card Processing System',
    difficulty: 'Hard',
    tags: ['payments', 'idempotency', 'ledger', 'consistency', 'security'],
    companies: ['Stripe', 'Paytm', 'PayPal', 'Databricks', 'Capital One'],
    summary: 'Design a card acquirer/processor: authorization, capture, clearing and settlement through card networks, with tokenization, idempotency, a double-entry ledger and reconciliation.',
    statement: `## Design a Credit Card Processing System

You are building the **processor/acquirer side** of card payments (think Stripe, Adyen, PayPal Braintree): merchants send you card payments, you route them to card networks (Visa, Mastercard, Amex, RuPay) and issuing banks, and you pay the merchants out.

The lifecycle to design:
1. **Authorization** — real-time: the issuer approves/declines and places a hold (target < 2s end to end, network round trip ~300-800ms).
2. **Capture** — the merchant confirms the amount (immediately for e-commerce, later for hotels/ride-hailing, partial captures allowed).
3. **Clearing** — daily batch files sent to the networks with all captured transactions.
4. **Settlement** — the network moves money from issuers to us (net of interchange), and we pay merchants (net of our fees) T+1/T+2.
5. **Refunds, voids, chargebacks/disputes.**

**Scale:** 2B transactions/day at peak season (Black Friday ~60k auth/s peak), 5M merchants, 30+ currencies.

**Focus on:** idempotency (a merchant retry must never charge twice), the authorization state machine, card data security (**tokenization, PCI-DSS scope reduction**), a **double-entry ledger** that always balances, **reconciliation** against network settlement files, fraud scoring within the auth latency budget, and what happens when the network times out.

**Out of scope:** the merchant checkout UI, issuing cards, KYC onboarding of merchants (mention only). This is about the processing engine, not a generic "checkout payment service".`,
    functional: [
      'Authorize a card payment (amount, currency, card token, merchant) and return approve/decline with an auth code',
      'Capture full or partial amounts of an authorization; void an uncaptured authorization; auth expires after ~7 days',
      'Refund full or partially captured payments',
      'Tokenize card numbers (PAN) in a PCI vault; merchants and most services only see tokens',
      'Clearing: submit captured transactions to card networks in daily batch files; ingest network settlement files',
      'Settle funds to merchants (net of fees) on a payout schedule; double-entry ledger for every money movement',
      'Fraud/risk scoring on every authorization; 3-D Secure step-up when risk is high',
      'Handle chargebacks/disputes: debit merchant balance, collect evidence, represent',
    ],
    nonFunctional: [
      'Authorization p99 < 1.5s including issuer; our own overhead < 150ms',
      'Exactly-once effect: a retried request with the same Idempotency-Key never creates a second charge',
      'Ledger always balances (sum of debits = sum of credits); zero lost transactions (RPO 0)',
      'Availability 99.999% for authorization (~5 min/yr); clearing/settlement batch can tolerate hours',
      'Peak 60k auth/s, 2B transactions/day; 7-10 year retention for audit',
      'PCI-DSS Level 1: PAN encrypted at rest with HSM-held keys, minimal systems in scope',
    ],
    clarifyingQuestions: [
      { q: 'Are we the acquirer, the network or the issuer?', a: 'The acquirer/processor: we face merchants and connect to Visa/Mastercard networks; issuers are external.' },
      { q: 'Do we need separate authorize and capture?', a: 'Yes. Both "auth + capture in one call" (sale) and delayed/partial capture must be supported.' },
      { q: 'What is the settlement timeline?', a: 'Networks clear daily; funds arrive T+1/T+2; merchants paid on a daily or weekly schedule.' },
      { q: 'Multi-currency?', a: 'Yes, presentment in 30+ currencies; FX done at settlement; the ledger stores minor units per currency.' },
      { q: 'What happens if the network times out on an auth?', a: 'The outcome is unknown: we must reverse (send an auth reversal) or query, never blindly retry as a new auth.' },
      { q: 'Fraud latency budget?', a: 'About 50ms for the risk score on the auth path; heavier models run asynchronously.' },
    ],
    hints: [
      'Draw the money lifecycle first: authorize → capture → clear → settle → payout. Which steps are real-time and which are batch?',
      'Every merchant request carries an Idempotency-Key. Where do you store it, and what do you return when the same key arrives twice while the first is still in flight?',
      'Model a payment as a state machine (created, authorized, captured, refunded, voided, failed) and persist each transition before calling the network.',
      'Keep card numbers out of most systems: a PCI vault with HSM-held keys returns tokens; only the network gateway detokenizes.',
      'Money is recorded as immutable double-entry ledger entries per account (merchant balance, receivable from network, fees, refunds). Balances are derived.',
      'Networks time out and send settlement files later. You need auth reversals for unknown outcomes and a daily reconciliation job matching internal records with network files.',
    ],
    sections: sections(
      `
**Actors:** cardholder, merchant, us (acquirer/processor), card network (Visa/Mastercard), issuing bank.

**Functional:** authorize, capture (full/partial), void, refund, tokenize, clearing file generation, settlement ingestion, merchant payouts, disputes/chargebacks, fraud scoring, 3-D Secure.

**Non-functional:** exactly-once money effects, strong consistency for payment state and ledger, 99.999% auth availability, < 150ms internal overhead, PCI-DSS compliance, full auditability (append-only, 7-10 year retention).

**Out of scope:** checkout UI, card issuing, merchant KYC/underwriting, crypto. Distinct from a generic checkout payment service: we own the network integration, clearing and settlement.
`,
      `
**Transactions:** 2B/day at peak (avg ~800M/day). Each payment record ≈ 1 KB (ids, merchant, token, amount, currency, state, network refs, risk score, timestamps).
~~~
800M/day × 1 KB         = 800 GB/day  ≈ 290 TB/year
Ledger: ~4 entries/payment (auth hold, capture, fee, settlement) × 200 B = 800 B → 640 GB/day
State transitions/events: ~5 per payment × 300 B = 1.2 TB/day into Kafka (7-day retention ≈ 8.4 TB)
~~~
**10-year retention** of payments + ledger ≈ 5 PB → hot 90 days in the OLTP DB (~130 TB), older data in S3/Glacier as Parquet for audit and disputes.

**Vault:** ~3B unique cards × 200 B encrypted record ≈ **600 GB** — small, but the most protected data store.

**Idempotency keys:** retained 24-72h: 2B × 300 B ≈ 600 GB in a TTL store.
`,
      `
~~~
Avg auth:  800M / 86,400        ≈ 9.3k/s
Peak auth: Black Friday ×6      ≈ 60k/s
Captures:  ≈ auths (most are sale = auth+capture)
Refunds:   ~3% of payments      ≈ 300/s avg
Network calls: 1 per auth, 300-800ms each → in-flight concurrency at peak = 60k × 0.6s ≈ 36k concurrent requests
Clearing: one batch per network per cut-off; ~800M records/day → files of tens of GB
~~~

**Concurrency is the key number:** 36k outstanding network calls means async, non-blocking I/O (Netty / Go) on the network gateway, and connection pools sized per network endpoint. Network links are leased lines with ISO 8583 sessions; each network connection carries many multiplexed messages matched by STAN/RRN.
`,
      `
~~~http
POST /v1/payments
  Idempotency-Key: 7c9e...        (required)
  { "amount": 4999, "currency": "USD", "payment_method": "tok_4f8a...", "capture": false,
    "merchant_reference": "order-123", "three_ds": {...} }
→ 201 { "id": "pay_123", "status": "authorized", "auth_code": "A1B2C3", "network_txn_id": "..." }
→ 402 { "status": "declined", "decline_code": "insufficient_funds" }
→ 409 { "error": "idempotency_key_in_use" }   (same key, still processing)
→ 422 same key with a different body

POST /v1/payments/pay_123/capture   { "amount": 4500 }     → status captured (partial)
POST /v1/payments/pay_123/void                              → status voided (sends auth reversal)
POST /v1/refunds { "payment": "pay_123", "amount": 1000 }   Idempotency-Key required
POST /v1/tokens  (from client-side SDK / iframe directly to the vault) { "pan", "exp", "cvc" } → { "token": "tok_..." }
GET  /v1/payments/pay_123
Webhooks → merchant: payment.captured, charge.refunded, charge.dispute.created, payout.paid
~~~

- Amounts in **integer minor units** (cents), never floats.
- The idempotency key + merchant_id is the dedupe key; the stored response is replayed for repeats.
- The PAN never touches the merchant's servers: client SDK posts it straight to the vault (shrinks the merchant's PCI scope to SAQ-A).
`,
      `
| Data | Store | Why |
|---|---|---|
| Payments, state machine, idempotency | **PostgreSQL** (sharded by merchant_id, e.g. Citus/Vitess-MySQL) or **Spanner/CockroachDB** | ACID transactions, unique constraints, strong consistency |
| Ledger entries | Postgres append-only tables (same shard as payment, or dedicated ledger service) | Double-entry needs atomic multi-row inserts |
| Card vault | Separate, isolated DB (Postgres) with envelope encryption, keys in **HSM** (AWS CloudHSM/Thales) | PCI scope isolation |
| Idempotency fast path | **Redis** (24h TTL) in front of the DB unique constraint | Cheap duplicate detection |
| Events | **Kafka** | State transitions to webhooks, ledger, risk, analytics |
| Risk features | Redis / feature store | Velocity counters in < 10ms |
| Clearing/settlement files, archives | **S3** with object lock (WORM) | Immutable audit |

NoSQL with eventual consistency is wrong for the money path: a double capture or a lost ledger entry is unacceptable. Use a relational, strongly consistent store and scale by sharding.
`,
      `
~~~sql
payments (
  id            TEXT PRIMARY KEY,          -- pay_...
  merchant_id   BIGINT NOT NULL,           -- shard key
  amount        BIGINT NOT NULL,           -- minor units
  currency      CHAR(3),
  captured_amount BIGINT DEFAULT 0, refunded_amount BIGINT DEFAULT 0,
  card_token    TEXT, bin CHAR(8), last4 CHAR(4), network VARCHAR(16),
  status        TEXT CHECK (status IN ('created','authorizing','authorized','captured','partially_refunded','refunded','voided','declined','failed','unknown')),
  auth_code TEXT, network_txn_id TEXT, stan INT, rrn TEXT,
  risk_score SMALLINT, version INT, created_at, updated_at
)

idempotency_keys (merchant_id, key, request_hash, payment_id, response JSONB, status, created_at,
  PRIMARY KEY (merchant_id, key))

payment_events (payment_id, seq, from_status, to_status, payload, created_at, PK(payment_id, seq))  -- audit trail

ledger_accounts (account_id, owner_type, owner_id, currency, type ENUM('asset','liability','revenue','expense'))
ledger_entries (
  entry_id, txn_id, account_id, direction ENUM('debit','credit'), amount BIGINT, currency, created_at
)  -- invariant per txn_id: sum(debit) = sum(credit); rows are insert-only

vault_cards (token PK, pan_ciphertext BYTEA, dek_wrapped BYTEA, key_version, exp_month, exp_year, fingerprint)  -- separate DB

settlement_records (network, file_date, network_txn_id, amount, interchange_fee, matched_payment_id, status)
~~~

**Example ledger txn for a $49.99 capture with $1.75 fee:** debit Receivable:Visa 4999; credit MerchantBalance:m_42 4824; credit Revenue:Fees 175.
`,
      `
**Auth path:** Merchant → API Gateway (API key auth, rate limit) → **Payment Service**:
1. Idempotency check (Redis, then INSERT into idempotency_keys with a unique constraint — the DB is the real guard).
2. Insert payment with status authorizing (commit **before** the network call).
3. **Risk Service** scores (velocity, device, BIN country, ML model) in < 50ms; may require 3-D Secure.
4. **Network Gateway** (inside the PCI zone) detokenizes via the **Vault**, builds an ISO 8583 0100 auth message, sends over the Visa/Mastercard connection, waits (timeout ~5s).
5. Persist result (authorized/declined) + ledger hold entry; publish payment.authorized to **Kafka**; respond.

**Capture:** state transition authorized → captured, ledger entries, enqueue for clearing (no network call for most dual-message networks).

**Batch side (Clearing & Settlement Service):** at each network cut-off, generate clearing files (Visa Base II / Mastercard IPM) from captured-but-unsubmitted transactions; upload via SFTP; ingest daily settlement/reconciliation files; **Reconciliation Service** matches each line to payments and ledger; **Payout Service** computes merchant net balance and sends ACH/SEPA/wire payouts.

**Webhook Service** consumes Kafka and notifies merchants with retries.
`,
      `
- **Idempotency fast path:** Redis key idem:{merchant}:{key} → status/response, TTL 24h; the DB unique constraint remains the source of truth (Redis is only an optimisation).
- **BIN table cache** (card BIN → network, issuer country, debit/credit) in-process, refreshed daily — used for routing and fees on every auth.
- **Merchant config cache** (fees, MCC, risk limits, payout schedule) in-process with 60s TTL.
- **Risk velocity counters** in Redis (cards/IP/device per minute/hour) — written on every auth.
- **Never cache** payment status for writes; reads of GET /payments can use a read replica with care (stale reads can show authorizing for a few ms).
- Tokens are never cached outside the vault in plaintext PAN form; the network gateway detokenizes per request (HSM-backed, ~1-2ms).
`,
      `
- Merchants → global anycast/GeoDNS → regional L7 LBs → stateless Payment Service instances (least-outstanding-requests, since auth latency varies 200ms-5s).
- **Network Gateway** keeps long-lived TCP/ISO 8583 connections to each network's endpoints (primary + backup data centres). Load balancing is across these connections with health checks (network echo/sign-on 0800 messages).
- **Issuer/network routing:** for co-badged debit cards (e.g. Visa + local network), choose the cheapest/most reliable network (least-cost routing) — a business-level load balancer.
- Bulkheads: separate thread pools/connection pools per network so a slow Amex endpoint does not exhaust capacity for Visa.
- Merchant-level rate limiting at the gateway protects against a single merchant's runaway retries.
`,
      `
**Kafka topics** (key = payment_id for ordering): payment.events (every state transition), ledger.postings, risk.signals, webhook.outbound.

- **Transactional outbox:** the Payment Service writes the state change and an outbox row in the same DB transaction; a relay (Debezium CDC) publishes to Kafka. No dual-write where the DB commits but the event is lost.
- **Consumers:** Webhook Service (retries with exponential backoff for up to 3 days, signed payloads), Clearing Service (accumulates captured transactions per network cut-off), Analytics/data warehouse, Fraud model training, Notifications.
- **Reversal queue:** auths with unknown outcome (network timeout) go to a durable queue processed by the Reversal Worker, which sends 0400 reversal messages with retries until acknowledged.
- Consumers are idempotent on (payment_id, seq).
`,
      `
- Payments, idempotency keys and per-merchant ledger accounts are sharded by **merchant_id** → a payment and its idempotency row live on one shard → single-shard ACID transaction.
- Very large merchants (Amazon-scale) would create a hot shard → split by (merchant_id, hash(payment_id) mod K) for those merchants; their idempotency key table must use the same split so key + payment stay together.
- **Ledger:** the house accounts (Receivable:Visa, Revenue:Fees) are hot, written by every payment → do not update a single balance row; append entries and compute balances by periodic roll-ups, or split into sub-accounts (Revenue:Fees:shard-17) aggregated in reporting.
- **Vault:** shard by token hash; small enough for a few shards with heavy isolation.
- Clearing files are partitioned by network and cut-off window, processed in parallel chunks.
`,
      `
- Payment DB: synchronous replication to at least one other AZ (Postgres sync standby / Spanner Paxos) → **RPO 0**; a committed auth is never lost on failover.
- Multi-region: merchants are homed to a region; for 99.999% the auth path must survive a region loss → either a globally consistent DB (Spanner/CockroachDB with ~10-30ms extra commit latency) or active-passive regions with fast failover and idempotency keys preventing duplicates on retry to the other region.
- Kafka: RF=3, min.insync.replicas=2, acks=all.
- Vault: replicated with HSM clusters in each region (keys never leave HSMs; key material is replicated via the HSM vendor's secure cloning).
- Archives in S3 with cross-region replication and Object Lock for immutability.
`,
      `
- There is little for a CDN to do on the money path — payment APIs are dynamic, authenticated and must not be cached.
- The CDN serves the **client-side payment SDK / hosted card field iframe** (static JS), with Subresource Integrity hashes; the iframe posts card data directly to the vault domain, so merchant pages never see the PAN.
- Edge TLS termination and DDoS protection (Cloudflare/Akamai) in front of the API gateway reduce handshake latency for merchants globally and absorb attacks.
- 3-D Secure challenge pages (issuer-hosted) are outside our CDN; our 3DS server's static assets can be edge cached.
`,
      `
- **Strong consistency** for payment state and ledger: every state transition is a conditional update (UPDATE ... WHERE id = ? AND status = 'authorized' AND version = ?), so two concurrent captures cannot both succeed.
- **Idempotency:** INSERT into idempotency_keys with PRIMARY KEY(merchant_id, key). Second request with the same key: if completed → replay the stored response; if in progress → 409; if the body differs → 422.
- **Exactly-once money movement** = at-least-once delivery + idempotent processing everywhere: merchant retries, Kafka consumers, network reversals and payouts all carry stable ids.
- **Unknown outcomes:** a network timeout leaves status unknown; never retry as a fresh auth. Send a reversal (0400) for the original STAN/RRN, or query; if the issuer approved, the reversal releases the hold.
- **Ledger invariant** enforced in the posting transaction: entries for a txn_id must sum to zero, checked before commit.
- Downstream (webhooks, analytics, payouts) is eventually consistent.
`,
      `
- Authorization target 99.999%: multi-AZ, multi-region active-active for stateless tiers, redundant network connections to two network data centres each.
- **Stand-in processing:** if an issuer is down, networks perform stand-in authorization (STIP) under configured limits — we surface that as a normal approval.
- **Graceful degradation:** if the risk ML model is slow, fall back to rules-only scoring with a timeout of 50ms rather than failing the payment; if webhooks lag, payments still complete.
- Separate failure domains: auth path vs batch (clearing/settlement/payouts) vs merchant dashboard. A dashboard outage must never affect auth.
- Maintenance windows of networks/issuers are known; route around or queue captures (captures are not real-time).
`,
      `
- **Crash after network call, before DB write:** on restart, a sweeper finds payments stuck in authorizing older than 30s → send reversal or query the network by STAN/RRN → resolve to authorized or failed. The merchant's retry with the same idempotency key returns the resolved result.
- **Network timeout:** mark unknown, enqueue reversal, return a decline/"processing error" to the merchant. Better to lose a sale than double-charge.
- **Duplicate merchant retries:** idempotency key → same response, no second network call.
- **Kafka outage:** outbox rows accumulate in the DB and are relayed later; no events lost.
- **Clearing file rejected by network:** files are regenerated idempotently from DB state; each transaction has a clearing status (pending, submitted, accepted, rejected).
- **Reconciliation breaks:** nightly matching of internal captures vs network settlement lines vs bank statement. Unmatched items (missing, amount mismatch, duplicate) go to an exceptions queue for automated retry and ops review. Ledger and bank balances must reconcile to the cent daily.
`,
      `
- Stateless API and Network Gateway tiers scale horizontally; network connection count scales with in-flight auths (36k concurrent at peak).
- Payment DB scales by adding merchant shards; hot-merchant splitting for the largest.
- Ledger append rate (~3k entries/s avg, 250k/s peak) scales by sharding accounts and avoiding hot balance rows.
- Batch jobs (clearing, reconciliation) are embarrassingly parallel by network and merchant range — Spark or partitioned workers over S3 data.
- Black Friday: pre-scale 6x, freeze deploys, raise network connection limits by agreement with the networks.
`,
      `
- **Network latency (300-800ms)** dominates auth latency — non-blocking I/O and enough concurrent connections; our own overhead must stay < 150ms.
- **Hot ledger accounts** (Revenue, Receivable:Visa) → append-only entries + sub-account sharding, no single balance row update.
- **Idempotency table** at 60k/s → single-shard insert co-located with the payment; Redis fast path for duplicates.
- **Vault/HSM throughput** for detokenization at 60k/s → HSM clusters sized for peak, DEK caching in the vault process (wrapped keys unwrapped once, short-lived in memory).
- **Clearing cut-off pressure** → continuous accumulation through the day so the cut-off job only finalises a file instead of scanning the whole day.
- **Fraud model latency** → precomputed features and a 50ms budget with rule fallback.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Store | NoSQL (eventual) | Relational / NewSQL (ACID) | **ACID**: money cannot be eventually right |
| Card data | Store PAN in payments DB | Tokenize in isolated vault | **Vault**: shrinks PCI scope to a few services |
| Network timeout | Retry auth | Reverse and fail | **Reverse**: avoids double holds/charges |
| Balance | Mutable balance column | Double-entry append-only ledger | **Ledger**: auditable, reconcilable; balance derived |
| Events | Dual write DB + Kafka | Transactional outbox | **Outbox**: no lost events |
| Multi-region | Spanner global commit (+latency) | Home region + failover | Depends on SLO; Spanner if 99.999% across regions |
| Fraud | Full ML inline | Fast score inline + heavy async | **Hybrid** within the 50ms budget |
`,
    ),
    reference: {
      nodes: [
        { id: 'merchant', label: 'Merchant Server / Client SDK', kind: 'client' },
        { id: 'gw', label: 'API Gateway (API keys, rate limit)', kind: 'apigateway' },
        { id: 'pay', label: 'Payment Service (state machine)', kind: 'microservice' },
        { id: 'idem', label: 'Idempotency Cache (Redis)', kind: 'redis' },
        { id: 'db', label: 'Payments + Ledger DB (Postgres, sharded)', kind: 'postgres' },
        { id: 'risk', label: 'Risk / Fraud Service', kind: 'microservice' },
        { id: 'vault', label: 'Card Vault (tokenization, HSM)', kind: 'auth' },
        { id: 'netgw', label: 'Network Gateway (ISO 8583)', kind: 'payment' },
        { id: 'kafka', label: 'Kafka (payment events, outbox)', kind: 'kafka' },
        { id: 'clearing', label: 'Clearing & Settlement Service', kind: 'worker' },
        { id: 'recon', label: 'Reconciliation Service', kind: 'worker' },
        { id: 's3', label: 'S3 (clearing/settlement files, WORM)', kind: 's3' },
        { id: 'webhook', label: 'Webhook Service', kind: 'notification' },
        { id: 'payout', label: 'Payout Service (ACH/SEPA)', kind: 'worker' },
      ],
      edges: [
        { from: 'merchant', to: 'vault', label: 'tokenize PAN' },
        { from: 'merchant', to: 'gw', label: 'POST /payments' },
        { from: 'gw', to: 'pay', label: 'authorize' },
        { from: 'pay', to: 'idem', label: 'dedupe key' },
        { from: 'pay', to: 'db', label: 'txn + outbox' },
        { from: 'pay', to: 'risk', label: 'score' },
        { from: 'pay', to: 'netgw', label: 'auth request' },
        { from: 'netgw', to: 'vault', label: 'detokenize' },
        { from: 'db', to: 'kafka', label: 'CDC relay' },
        { from: 'kafka', to: 'webhook', label: 'events' },
        { from: 'kafka', to: 'clearing', label: 'captured txns' },
        { from: 'clearing', to: 's3', label: 'clearing files' },
        { from: 'recon', to: 's3', label: 'settlement files' },
        { from: 'recon', to: 'db', label: 'match + ledger' },
        { from: 'payout', to: 'db', label: 'merchant balance' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['authorization', 'capture', 'clearing', 'settlement', 'refund', 'chargeback'] },
      { dimension: 'API design', keywords: ['idempotency-key', 'post /v1/payments', 'capture', 'void', 'minor units', 'webhook'] },
      { dimension: 'Database design', keywords: ['double-entry', 'ledger_entries', 'debit', 'credit', 'idempotency_keys', 'state machine'] },
      { dimension: 'Scalability', keywords: ['shard', 'merchant_id', 'hot', 'non-blocking', 'append-only', 'stateless'] },
      { dimension: 'Fault tolerance', keywords: ['reversal', 'timeout', 'unknown', 'reconciliation', 'outbox', 'rpo 0'] },
      { dimension: 'Concurrency', keywords: ['conditional update', 'version', 'unique constraint', 'exactly-once', 'in progress'] },
      { dimension: 'Trade-offs', keywords: ['tokenize', 'pci', 'vault', 'hsm', 'acid', 'eventual'] },
      { dimension: 'Communication', keywords: ['out of scope', 'decision', 'option a', 'pick', 'peak'] },
    ],
    followUps: [
      'The Visa connection times out after you sent the auth. Walk through exactly what the system does and what the merchant sees.',
      'A merchant retries POST /payments with the same Idempotency-Key while the first request is still waiting on the network. What happens?',
      'Explain the ledger entries for authorize, capture, refund and a chargeback on a $100 payment with a 2.9% fee.',
      'The daily Visa settlement file is $12,345.67 lower than your captured total. How do you find the cause?',
      'How do you minimise PCI scope across 300 microservices?',
      'Support a hotel that authorizes $500, then captures $620 after incidentals. What are the rules and the flow?',
      'How do you make the auth path survive the loss of an entire region with no double charges?',
    ],
    whatIf: [
      'Mastercard has a 20-minute outage at 8pm on Black Friday.',
      'A bug double-submits one day\'s clearing file to Visa.',
      'An HSM cluster in one region becomes unavailable and detokenization fails.',
      'A large merchant\'s integration retries every failed request 50 times without idempotency keys.',
      'Regulators require that card data for one country never leaves that country (data residency).',
    ],
    next: ['hld-payment-system', 'wire-transfer-api'],
  },
  // ───────────────────────────────────────────── Login & authentication
  {
    slug: 'user-authentication-system',
    kind: 'HLD',
    title: 'Design a User Login and Authentication System for a Website',
    difficulty: 'Medium',
    tags: ['security', 'authentication', 'sessions', 'caching', 'rate-limiting'],
    companies: ['Google', 'Visa', 'Gusto'],
    summary: 'Design sign-up, login, sessions/JWT with refresh rotation, MFA, social login (OIDC), password reset and credential-stuffing defences for 100M users.',
    statement: `## Design a User Login and Authentication System for a Website

Design the identity layer for a large consumer + business website: **sign-up, login, logout, sessions, "remember me", password reset, email verification, multi-factor authentication (TOTP, SMS, WebAuthn/passkeys), and "Sign in with Google/Apple"** (OAuth 2.0 / OpenID Connect). Every other service in the company must be able to verify "who is this request from" cheaply.

**Scale:** 100M registered users, 20M daily active, ~5M logins/day (most users stay logged in), peak 2k logins/s on Monday mornings, but **every API request** (~500k req/s) needs authentication. Expect constant **credential-stuffing attacks** of 50k+ login attempts/minute from botnets using leaked password lists.

**Focus on:**
- Password storage (argon2id/bcrypt, salts, peppers) and why speed is the enemy.
- Session cookies vs JWT access tokens; refresh-token rotation and revocation; logout everywhere.
- MFA enrollment and step-up, recovery codes.
- Account lockout without letting attackers lock out victims; credential-stuffing and brute-force defences.
- Secure password reset tokens and email verification.
- Social login via OIDC and account linking.

**Out of scope:** authorization/permissions model (RBAC) beyond a roles claim, enterprise SAML SSO (mention), fraud scoring of payments.`,
    functional: [
      'Sign up with email + password; verify email via a one-time link',
      'Log in with password, optionally followed by MFA (TOTP, SMS OTP, WebAuthn passkey); log out; log out of all devices',
      'Maintain authenticated sessions across requests: short-lived access token + rotating refresh token (or server session cookie)',
      'Password reset via emailed single-use, expiring token; password change invalidates other sessions',
      'Social login with Google/Apple (OIDC authorization-code + PKCE) and linking to an existing account',
      'Protect against brute force and credential stuffing: rate limits, progressive delays, CAPTCHA challenge, breached-password checks',
      'List active sessions/devices and revoke any of them; security notification emails on new-device login',
    ],
    nonFunctional: [
      'Token verification on every request in < 1ms (local JWT signature check) at 500k req/s',
      'Login p99 < 500ms including argon2id hashing (~100ms by design)',
      'Availability 99.99% — if auth is down, the whole site is down',
      'Revocation (logout everywhere, compromised account) effective within 5 minutes max (access token TTL)',
      'No plaintext passwords or reset tokens stored or logged; secrets in KMS/HSM',
      'Withstand 1k+ login attempts/s of credential stuffing without degrading real users',
    ],
    clarifyingQuestions: [
      { q: 'Web only or also mobile apps and third-party APIs?', a: 'Web and first-party mobile apps; a public API for partners later (OAuth client credentials, mention only).' },
      { q: 'Is MFA mandatory?', a: 'Optional for consumers, mandatory for business admins; step-up MFA for sensitive actions (change email, payouts).' },
      { q: 'How long should users stay logged in?', a: '30 days on trusted devices with "remember me", sliding; 12 hours otherwise.' },
      { q: 'How fast must "log out everywhere" take effect?', a: 'Refresh tokens immediately; access tokens within their TTL (5 minutes) — or immediately via a denylist for critical cases.' },
      { q: 'Are usernames or emails the identifier?', a: 'Email (case-insensitive, normalised) and optional phone; emails can change.' },
      { q: 'Compliance requirements?', a: 'GDPR (data export/delete), SOC 2; Visa-style customers need PCI-aligned controls on admin access.' },
    ],
    hints: [
      'Split the problem: credential verification (login), session management (every request), and account recovery. Which one has the highest QPS?',
      'Passwords must be hashed with a slow, memory-hard function (argon2id or bcrypt) and a per-user salt. Why not SHA-256?',
      'Every API request must be authenticated cheaply. Compare a server-side session lookup in Redis with a signed JWT verified locally. What does each cost at 500k req/s?',
      'Short-lived access JWT (5-15 min) + long-lived opaque refresh token stored hashed server-side, rotated on every use, with reuse detection to catch theft.',
      'Credential stuffing: rate-limit per IP, per account and per device fingerprint; check passwords against a breached-password list; use soft lockout (CAPTCHA/delay) rather than hard lockout so attackers cannot lock victims out.',
      'Reset tokens: random 256-bit, store only a hash, single use, 15-30 min expiry, and invalidate all sessions on password change. For social login use OIDC authorization code flow with PKCE, validate the ID token signature, issuer, audience and nonce.',
    ],
    sections: sections(
      `
**Functional:** sign-up + email verification, login (password, social OIDC, passkey), MFA (TOTP/SMS/WebAuthn, recovery codes), sessions with access + refresh tokens, logout/logout-all, password reset/change, device/session list, security notifications.

**Non-functional:** security first (no plaintext secrets, OWASP ASVS), sub-millisecond token verification on every request, 99.99% availability, revocation within 5 minutes, resilience to credential stuffing, privacy (GDPR delete/export).

**Assumptions:** 100M users, 20M DAU, 5M logins/day, 500k authenticated API req/s, 3 regions.

**Out of scope:** fine-grained authorization (we emit a roles/scopes claim only), SAML enterprise SSO (add later as another identity provider adapter), payment fraud.
`,
      `
**Users table:** 100M × ~500 B (id, email, normalised email, password hash ~100B argon2 string, MFA settings, status, timestamps) ≈ **50 GB**.

**Refresh tokens / sessions:** 20M DAU × ~2.5 devices = 50M active sessions × 300 B (hashed token, user, device, ip, ua, expiry, family_id) ≈ **15 GB**.

**MFA secrets:** ~20M users with MFA × 200 B (encrypted TOTP secret, WebAuthn public keys ~ 300B each) ≈ 10 GB.

**Login audit log:** 5M logins + ~50M failed/attack attempts/day × 500 B ≈ **27 GB/day** → Kafka → S3, 1-year retention ≈ 10 TB.

**Breached passwords:** HaveIBeenPwned-style ~1B SHA-1 hashes → k-anonymity prefix set ~30 GB, or a Bloom filter of ~1.2 GB at 1% false positives.

Everything except the audit log fits in a modest relational DB + Redis.
`,
      `
~~~
Logins:          5M/day  ≈ 60/s avg, 2k/s peak
Attack attempts: 50k/min ≈ 850/s sustained, bursts of 5k/s
Token refresh:   50M sessions, access TTL 10 min → refresh only when active: ~20M × 6/hour active-hours ≈ 30k/s peak
Token verify:    500k req/s — local signature check, no network call
Password hashing: argon2id ~100ms CPU, 64 MB memory → 1 core ≈ 10 hashes/s
  peak legit 2k/s + attack 5k/s = 7k hashes/s → ~700 cores (!)
~~~

The last line is the insight: **slow hashing is a deliberate cost, so attackers must be filtered before hashing.** Rate limiting and bot detection in front of the Login Service keep hashing capacity for real users (budget ~300 cores for 3k/s with headroom), and attack traffic is shed cheaply at the edge.
`,
      `
~~~http
POST /v1/auth/signup        { "email", "password" }            → 201 (sends verification email)
POST /v1/auth/verify-email  { "token" }                         → 204
POST /v1/auth/login         { "email", "password", "device_id" }
  → 200 { "access_token": "<JWT 10m>", "expires_in": 600 } + Set-Cookie: refresh=<opaque>; HttpOnly; Secure; SameSite=Strict; Path=/v1/auth
  → 200 { "mfa_required": true, "mfa_token": "<5-min challenge>", "methods": ["totp","webauthn"] }
  → 401 generic "invalid email or password"   |  429 + Retry-After  |  403 captcha_required
POST /v1/auth/mfa/verify    { "mfa_token", "method": "totp", "code": "123456" }  → tokens
POST /v1/auth/token/refresh (refresh cookie)  → new access token + **rotated** refresh cookie
POST /v1/auth/logout        → revoke current refresh token
POST /v1/auth/logout-all    → revoke all token families for user, bump token_version
POST /v1/auth/password/forgot { "email" }     → 202 always (no account enumeration)
POST /v1/auth/password/reset  { "token", "new_password" }  → 204, all sessions revoked
GET  /v1/auth/oidc/google/start  → 302 to Google with state, nonce, code_challenge (PKCE)
GET  /v1/auth/oidc/google/callback?code=&state=  → exchange code, validate id_token, login/link
GET  /.well-known/jwks.json   → public signing keys for resource servers
GET  /v1/me/sessions, DELETE /v1/me/sessions/{id}
~~~

Generic error messages and identical response timing for "no such user" and "wrong password" prevent **account enumeration**.
`,
      `
| Data | Store | Why |
|---|---|---|
| Users, credentials, MFA factors, linked identities | **PostgreSQL** (primary + replicas) | Relational, unique constraints on normalised email, transactions, modest size |
| Refresh tokens / sessions | **PostgreSQL** (durable) + **Redis** (fast lookup, denylist) | Refresh must be durable; hot path cached |
| Rate-limit counters, login failure counters | **Redis** | Atomic INCR with TTL, sub-ms |
| Signing keys, peppers, MFA encryption keys | **KMS / HSM** (AWS KMS, Vault) | Keys never in app config |
| Audit log | **Kafka** → S3 / SIEM (Elasticsearch/Splunk) | Security analytics, incident response |
| Breached password set | Bloom filter in memory / k-anon API | Fast "is this password leaked" |

Size is small (~100 GB), so a single Postgres cluster with read replicas suffices; shard by user_id only beyond ~1B users. Strong consistency matters (unique email, revocation), which favours a relational DB.
`,
      `
~~~sql
users (
  user_id BIGINT PK, email CITEXT, email_normalized TEXT UNIQUE, email_verified BOOL,
  password_hash TEXT NULL,       -- '$argon2id$v=19$m=65536,t=3,p=2$<salt>$<hash>'
  password_updated_at TIMESTAMP, status ENUM('active','locked','disabled'),
  token_version INT DEFAULT 0,   -- bump to invalidate all tokens
  mfa_enabled BOOL, created_at, updated_at)

mfa_factors (factor_id PK, user_id, type ENUM('totp','sms','webauthn'), secret_encrypted BYTEA NULL,
  webauthn_credential_id BYTEA NULL, public_key BYTEA NULL, sign_count INT, created_at, last_used_at)
recovery_codes (user_id, code_hash, used_at)

refresh_tokens (
  token_hash CHAR(64) PK,        -- SHA-256 of the opaque token, never the token itself
  user_id, family_id UUID, parent_hash, device_id, ip, user_agent,
  created_at, expires_at, revoked_at NULL, replaced_by_hash NULL)
INDEX (user_id), INDEX (family_id)

oauth_identities (provider, provider_subject, user_id, email_at_link, PK(provider, provider_subject))
password_reset_tokens (token_hash PK, user_id, expires_at, used_at)   -- 30-min expiry
email_verification_tokens (token_hash PK, user_id, expires_at)
login_attempts → Kafka/S3 (user_id?, email_hash, ip, asn, device_fp, result, reason, ts)
~~~

**Redis keys:** rl:ip:{ip} (sliding window), fail:acct:{user_id} (failure count, TTL 15m), denylist:jti:{jti} (TTL = token remaining life), session:{token_hash} cache.
`,
      `
**Edge:** CDN/WAF (bot management, IP reputation, TLS) → API Gateway → **Auth Service** (stateless).

**Login flow:**
1. Rate limiter checks per-IP, per-email, per-device-fingerprint counters; risk engine scores the attempt (new device, impossible travel, ASN reputation) → may demand CAPTCHA.
2. Load user by normalised email; verify argon2id hash (use a dummy hash when the user does not exist to keep timing equal).
3. If hash parameters are outdated (bcrypt → argon2id, or cost increased), rehash and update on successful login.
4. If MFA enabled or risk high → return mfa_token; verify TOTP (±1 time step, replay-protected) or WebAuthn assertion.
5. Issue **access JWT** (RS256/EdDSA, 10 min, claims: sub, sid, roles, token_version, amr) and **refresh token** (opaque 256-bit random, stored hashed). Publish login event to Kafka (new-device email, audit).

**Per request:** every service (or the gateway) verifies the JWT signature locally with cached JWKS, checks exp/aud/iss — no network call. Optional: check a small denylist in Redis for revoked sid on sensitive endpoints.

**Refresh:** client sends refresh cookie → look up hash → if valid, revoke it and issue a new one in the same family (**rotation**). If an already-used token is presented → **reuse detection**: revoke the whole family (likely theft) and alert.

**Social login:** OIDC authorization-code + PKCE with Google; validate id_token (signature via Google JWKS, iss, aud, exp, nonce); map (provider, sub) to user; link to an existing account only after the user proves ownership (logged in, or verified email + password confirmation).
`,
      `
- **JWKS cache** in every service/gateway (refresh every 10 min, plus on unknown kid) — this is what makes verification free.
- **User/credential lookups** at login are cheap enough to hit Postgres replicas; cache user status (locked/disabled, token_version) in Redis with 60s TTL for refresh-time checks.
- **Rate-limit and failure counters** live only in Redis (TTL-based).
- **Revocation denylist** in Redis keyed by session id or jti with TTL equal to the access token's remaining lifetime — small because tokens are short-lived.
- **Never cache** password hashes outside the DB, and never put tokens in URLs or logs.
- Breached-password Bloom filter loaded in memory at startup (~1.2 GB) or a k-anonymity range query (first 5 hex chars of SHA-1) to a cached endpoint.
`,
      `
- WAF/CDN in front absorbs volumetric attacks and does bot fingerprinting (JA3/TLS fingerprint, JS challenges).
- API Gateway → stateless Auth Service pool behind L7 LBs (least connections); because argon2id is CPU-heavy, **separate pools**: a "hashing" pool for login/reset/signup and a light pool for refresh, JWKS, session listing. Attack traffic can then saturate at most the hashing pool.
- Autoscale the hashing pool on CPU; cap concurrency per instance (memory: 64 MB × concurrent hashes).
- Sticky sessions are **not** needed (stateless tokens) — any instance can serve any request.
- Per-region deployments with GeoDNS; refresh tokens are valid in any region because the token DB is replicated.
`,
      `
**Kafka topic auth.events** (key = user_id): signup, login_success, login_failure, mfa_challenge, password_reset_requested, password_changed, refresh_reuse_detected, logout_all.

Consumers:
- **Notification Service:** verification emails, reset emails, "new sign-in from Chrome on Windows in Berlin" alerts, MFA SMS (via Twilio etc.).
- **Security analytics / SIEM:** detect credential-stuffing campaigns (many accounts, few attempts each, same ASN), feed IP/ASN reputation back into the rate limiter.
- **Audit store:** S3 + Elasticsearch for investigations; immutable retention.
- **Session revocation fan-out:** on logout_all or password change, publish so that services holding long-lived connections (WebSockets) drop them.

Emails and SMS are async so login latency does not depend on third-party providers; reset emails are retried but deduplicated per token.
`,
      `
- At 100M users the users table (~50 GB) does not need sharding; use one Postgres primary + read replicas per region.
- If growth requires it, **shard by user_id**, with a global lookup table email_normalized → user_id (itself sharded by hash of email) because login starts from an email.
- refresh_tokens keyed by token_hash; queries by user_id (logout-all, session list) are secondary — shard by user_id and embed the shard id inside the opaque token (e.g. token = shard_id + random) so refresh lookups go straight to the right shard.
- Redis rate-limit counters are naturally sharded by key (Redis Cluster).
- oauth_identities keyed by (provider, subject).
`,
      `
- Postgres: synchronous standby in another AZ for zero data loss on credentials and revocations; async read replicas in other regions.
- Writes (signup, password change, refresh rotation) go to the primary region; refresh rotation is the highest write volume (~30k/s peak) — consider per-region refresh token stores with the token embedding its home region.
- **Signing keys:** private key in KMS/HSM; JWKS publishes current + next key for rotation (rotate every 90 days; keep old public key until all tokens signed with it expire).
- Redis: replicas with failover; losing rate-limit counters briefly is acceptable (fail-open with stricter edge rules), losing the denylist is not → also persist revocations in Postgres and rebuild.
`,
      `
- Static login pages, JS bundles and the WebAuthn client library are served from the **CDN** (with Subresource Integrity and strict CSP to prevent injected scripts from stealing credentials).
- Auth API responses are **never cached**: Cache-Control: no-store on all /auth endpoints.
- The edge (Cloudflare/Akamai bot management) runs the first layer of credential-stuffing defence: IP reputation, rate limits per IP/ASN, JS challenges, TLS fingerprinting — cheap rejections before traffic hits origin hashing.
- /.well-known/jwks.json and /.well-known/openid-configuration can be edge cached (5-10 min) since they are public and change rarely.
`,
      `
- **Strong consistency** for account state: unique email (DB unique constraint), password change, MFA enrollment, refresh-token rotation (UPDATE ... WHERE token_hash = ? AND revoked_at IS NULL — exactly one concurrent refresh wins; the loser triggers a grace check: allow a 10-second reuse window for legitimate parallel tabs, otherwise family revocation).
- **Access tokens are eventually revoked** — a stateless JWT stays valid until exp (10 min). For "log out everywhere" the refresh family is revoked immediately and token_version is bumped; services that need immediate revocation (payments, admin) check the denylist or token_version.
- Cross-region: a password change in region A replicates to B within seconds; until then B might accept the old password. Route password and credential writes to the home region and invalidate caches via Kafka.
`,
      `
- Auth is a dependency of everything → 99.99%: multi-AZ, multi-region active-active for verification (stateless JWT means services keep working even if the Auth Service is down, until tokens expire).
- **Degradation modes:** if the DB primary is down, existing sessions keep working (JWT local verify, refresh via replica in read-only mode with rotation deferred); new logins may fail.
- If Redis (rate limiting) is down → fail to stricter edge limits and CAPTCHA for everyone rather than turning off protection.
- If the email/SMS provider is down → fall back to a secondary provider; TOTP/WebAuthn need no provider.
- Signing key compromise runbook: rotate key, revoke all refresh families issued since compromise, force re-login.
`,
      `
- **Credential stuffing:** layered defence — edge bot detection, per-IP/ASN and per-account sliding-window limits in Redis, breached-password checks at signup/login, risk-based CAPTCHA and MFA step-up, and new-device email alerts. Measure success by "failed logins per account per day" and ASN clusters.
- **Lockout without DoS:** never hard-lock accounts on failures (an attacker could lock out victims). Use **soft lockout**: exponential backoff per (account, IP) pair, CAPTCHA after 5 failures, require MFA or email link after 20; legitimate users from known devices bypass.
- **Stolen refresh token:** rotation + reuse detection revokes the family; refresh cookie is HttpOnly + Secure + SameSite to limit XSS/CSRF.
- **Reset token leak:** tokens are 256-bit random, stored hashed, 30-minute TTL, single-use, invalidated when the password changes or a newer reset is requested.
- **TOTP replay:** store the last used time step per factor; reject reuse.
- **SIM swap:** prefer TOTP/WebAuthn over SMS; treat SMS as weak, require extra checks for phone changes.
`,
      `
- Token verification scales infinitely (local crypto, cached JWKS) — that is the main reason to use JWTs for access tokens.
- Login throughput scales with CPU in the hashing pool; keep attackers out of it via edge filtering.
- Refresh rotation (writes) is the main DB write load → batch revoked-token cleanup, partition refresh_tokens by expires_at month and drop old partitions.
- 10x users (1B): shard users by user_id with an email → user_id directory; per-region token stores; JWKS unchanged.
- New identity providers (Apple, Microsoft, SAML) plug in as adapters producing the same internal "external identity" record.
`,
      `
- **Argon2id CPU/memory** is the deliberate bottleneck → tune parameters (m=64MB, t=3) for ~100ms, isolate in its own pool, shed attack traffic before hashing.
- **Refresh storms** (all tabs waking from sleep, mobile apps starting) → jitter client refresh timing, small reuse grace window, cache user status in Redis.
- **Revocation check on every request** would kill the stateless benefit → only for sensitive endpoints, or a compact in-memory denylist pushed to services via Kafka.
- **Email deliverability** for verification/reset → dedicated sending domain with SPF/DKIM/DMARC, provider failover.
- **SMS cost and toll fraud** (attackers trigger SMS to premium numbers) → rate-limit OTP sends per number/country, prefer TOTP/passkeys.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Session model | Server session id in cookie (Redis lookup) | Short JWT + rotating refresh token | **Hybrid**: JWT for cheap verification at 500k req/s, opaque refresh for revocability |
| Password hash | bcrypt (cost 12) | argon2id (memory-hard) | **argon2id**; keep bcrypt verify for legacy and rehash on login |
| Access token TTL | Long (1h): fewer refreshes | Short (5-10m): faster revocation | **10 min** |
| Lockout | Hard lock after N failures | Soft: backoff + CAPTCHA + MFA | **Soft**: prevents attackers locking victims out |
| Token storage in browser | localStorage | HttpOnly cookie | **HttpOnly cookie** for refresh; access token in memory |
| MFA | SMS OTP | TOTP / WebAuthn passkeys | **Passkeys/TOTP** preferred; SMS as fallback only |
| Pepper | None | HMAC pepper in KMS | **Pepper** adds defence if DB leaks, at key-management cost |
`,
    ),
    reference: {
      nodes: [
        { id: 'browser', label: 'Browser / Mobile App', kind: 'client' },
        { id: 'cdn', label: 'CDN + WAF (bot detection)', kind: 'cdn' },
        { id: 'gw', label: 'API Gateway (JWT verify)', kind: 'apigateway' },
        { id: 'rl', label: 'Login Rate Limiter', kind: 'ratelimiter' },
        { id: 'auth', label: 'Auth Service (login, MFA, tokens)', kind: 'auth' },
        { id: 'pg', label: 'Users & Refresh Tokens DB (Postgres)', kind: 'postgres' },
        { id: 'redis', label: 'Redis (counters, denylist, session cache)', kind: 'redis' },
        { id: 'kms', label: 'KMS / HSM (signing keys, pepper)', kind: 'microservice' },
        { id: 'idp', label: 'Google / Apple OIDC Provider', kind: 'webserver' },
        { id: 'kafka', label: 'Kafka (auth.events)', kind: 'kafka' },
        { id: 'notify', label: 'Notification Service (email/SMS)', kind: 'notification' },
        { id: 'siem', label: 'Security Analytics / SIEM', kind: 'logging' },
        { id: 'svc', label: 'Product Microservices (verify JWT via JWKS)', kind: 'microservice' },
      ],
      edges: [
        { from: 'browser', to: 'cdn', label: 'HTTPS' },
        { from: 'cdn', to: 'gw', label: 'filtered traffic' },
        { from: 'gw', to: 'rl', label: 'check limits' },
        { from: 'gw', to: 'auth', label: '/auth/*' },
        { from: 'gw', to: 'svc', label: 'verified requests' },
        { from: 'auth', to: 'pg', label: 'credentials, tokens' },
        { from: 'auth', to: 'redis', label: 'failures, denylist' },
        { from: 'rl', to: 'redis', label: 'INCR' },
        { from: 'auth', to: 'kms', label: 'sign JWT' },
        { from: 'auth', to: 'idp', label: 'OIDC code exchange' },
        { from: 'auth', to: 'kafka', label: 'auth events' },
        { from: 'kafka', to: 'notify', label: 'reset / alerts' },
        { from: 'kafka', to: 'siem', label: 'audit' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['mfa', 'password reset', 'email verification', 'social login', 'logout', 'credential stuffing'] },
      { dimension: 'API design', keywords: ['/auth/login', 'refresh', 'httponly', 'jwks', 'enumeration', '429'] },
      { dimension: 'Database design', keywords: ['password_hash', 'refresh_tokens', 'token_hash', 'family_id', 'mfa_factors', 'unique'] },
      { dimension: 'Scalability', keywords: ['stateless', 'jwt', 'local', 'hashing pool', 'redis', 'shard'] },
      { dimension: 'Fault tolerance', keywords: ['rotation', 'reuse detection', 'revoke', 'rotate', 'fail', 'replica'] },
      { dimension: 'Concurrency', keywords: ['revoked_at is null', 'grace', 'parallel', 'exactly one', 'race'] },
      { dimension: 'Trade-offs', keywords: ['argon2id', 'bcrypt', 'salt', 'pepper', 'soft lockout', 'session', 'ttl'] },
      { dimension: 'Communication', keywords: ['out of scope', 'decision', 'option a', 'pick', 'peak'] },
    ],
    followUps: [
      'Why is a slow hash good, and how do you stop attackers from exhausting your hashing capacity?',
      'A refresh token is stolen via malware. How does rotation with reuse detection limit the damage?',
      'The user clicks "log out of all devices". What happens to an access JWT issued 2 minutes ago?',
      'Walk through "Sign in with Google" when a password account with the same email already exists.',
      'How do you migrate 100M bcrypt hashes to argon2id without forcing resets?',
      'How would you add passkeys (WebAuthn) and eventually go passwordless?',
      'An attacker submits 1 attempt per account across 10M accounts from 200k residential IPs. How do you detect and stop it?',
    ],
    whatIf: [
      'Your JWT signing private key is leaked in a public repository.',
      'A breach at another site leaks 500M email/password pairs and stuffing traffic rises 50x overnight.',
      'The SMS provider is down for 2 hours and 10M users rely on SMS MFA.',
      'The Postgres primary fails during the Monday 9am login peak.',
      'Product wants "magic link" email login with no password at all.',
    ],
    next: ['distributed-rate-limiter', 'hld-notification-service'],
  },
  // ───────────────────────────────────────────── Weather application
  {
    slug: 'weather-application',
    kind: 'HLD',
    title: 'Develop a Weather Application',
    difficulty: 'Medium',
    tags: ['caching', 'cdn', 'data-ingestion', 'geospatial', 'notifications'],
    companies: ['Amazon', 'Chime', 'Facebook', 'HubSpot', 'Uber', 'Klaviyo'],
    summary: 'Design a weather service for 200M users: ingest provider/station data, serve current conditions and forecasts by location at 500k req/s, and push severe-weather alerts.',
    statement: `## Develop a Weather Application

Build the backend for a weather app (think the default phone weather app or weather.com). Users open the app and see **current conditions, an hourly forecast for 48 hours, a 10-day daily forecast, radar map tiles and air quality** for their GPS location or saved cities. Users can opt into **severe-weather alerts** (tornado, flood, heat) for their locations.

Data comes from **external sources**: national weather services (NOAA/NWS, ECMWF, Met Office), commercial providers, and ~50k weather stations reporting every 5-10 minutes. Gridded model forecasts arrive every 1-6 hours as large files (GRIB2, several GB each).

**Scale:** 200M monthly users, 50M daily, each opening the app ~5 times a day, widgets on home screens refreshing every 30 minutes, plus a public API for partners. Peak ~**500k requests/s** during storms (everyone checks at once). Alerts must reach affected users within **1 minute** of the official warning.

**Focus on:**
- Ingestion pipeline for station observations and gridded forecasts.
- Mapping a lat/long to a forecast (geohash/grid cells) so responses are highly cacheable.
- Multi-layer caching and CDN strategy for a read-heavy, location-keyed workload.
- Severe-weather alert matching (polygon vs. user locations) and push fan-out.
- Provider outages and data freshness.

**Out of scope:** running the numerical weather prediction models themselves, the mobile UI, ads.`,
    functional: [
      'Get current conditions for a lat/long or city id (temperature, feels-like, wind, humidity, precipitation, UV, AQI)',
      'Hourly forecast for 48h and daily forecast for 10 days for a location',
      'Saved locations per user (up to 20) and search/autocomplete for cities',
      'Radar and precipitation map tiles, animated over the last 2 hours and next 2 hours',
      'Severe-weather alerts pushed to users whose saved or current location is inside the warning polygon',
      'Ingest data from multiple providers and stations; pick the best source per region and fall back on failure',
      'Units (C/F, km/h/mph) and localisation of condition text',
    ],
    nonFunctional: [
      'p99 API latency < 100ms (served from cache/CDN for > 95% of requests)',
      'Sustain 500k req/s peak; 50M DAU × ~10 requests/day average',
      'Current conditions no older than 10 minutes; forecasts refreshed within 15 minutes of a new model run',
      'Severe alerts delivered within 60s of issuance to affected users; no duplicate alerts',
      'Availability 99.95% for reads; serve last-known data (marked stale) if providers are down',
    ],
    clarifyingQuestions: [
      { q: 'Do we generate forecasts ourselves?', a: 'No. We ingest forecasts from providers/models and may blend/downscale them, but we do not run NWP models.' },
      { q: 'How precise must location be?', a: 'Forecast resolution ~1-3 km grid; we can snap user coordinates to a grid cell (geohash precision 6 ≈ 1.2 km × 0.6 km).' },
      { q: 'Do we store user GPS location?', a: 'Only coarse location for alerts with consent; precise GPS is used per request and not stored (privacy).' },
      { q: 'How many alerts are issued?', a: 'Thousands per day in the US alone; a large hurricane warning may cover 10M+ users at once.' },
      { q: 'Is there a partner API?', a: 'Yes, keyed and rate-limited per API key with quotas; same data paths as the app.' },
      { q: 'Historical weather?', a: 'Nice to have: last 30 days of observations per location; long-term archive in object storage.' },
    ],
    hints: [
      'This is extremely read-heavy and the data is the same for everyone in the same neighbourhood. How do you turn a lat/long into a cache key?',
      'Snap coordinates to a geohash or grid cell; precompute the forecast JSON per cell after each model run so a request is just a lookup.',
      'Ingestion is a separate pipeline: pull GRIB2 files and station feeds, normalise, store raw in object storage, and write per-cell results to a fast KV store.',
      'Cache layers: CDN at the edge keyed by cell + units + language with a TTL aligned to data freshness, then Redis, then the KV store.',
      'Alerts are a geospatial match: index users\' alert locations by geohash/S2 cells and intersect with the warning polygon, then fan out pushes through a queue.',
      'Plan for storms: the busiest moments are when weather is worst. Pre-warm caches, use stale-while-revalidate and serve stale data if a provider is down.',
    ],
    sections: sections(
      `
**Read features:** current conditions, 48h hourly, 10-day daily, radar tiles, AQI, city search, saved locations.

**Write/ingest features:** station observations every 5-10 min, gridded forecast model runs every 1-6h, official alerts (CAP feeds from NWS etc.) in near real time.

**Alerts:** match warning polygons to users and push within 60s.

**NFRs:** very read-heavy, location-keyed, cacheable; freshness bounds (10 min for current, 15 min after model run for forecasts); 99.95% read availability with stale fallback; privacy for location data.

**Out of scope:** running NWP models, UI, ads. Assume 50M DAU, 500k req/s storm peak.
`,
      `
**Forecast grid:** land area of interest ~150M km²; at ~2.5 km resolution → **~25M grid cells**; in practice serve populated cells only ≈ **5M cells**.

Per cell precomputed payload: current (~0.5 KB) + 48 hourly (~4 KB) + 10 daily (~1.5 KB) ≈ **6 KB JSON**, ~1.5 KB gzipped.
~~~
5M cells × 6 KB     = 30 GB per full forecast snapshot (fits in Redis)
Keep last 3 runs    = 90 GB
Raw GRIB2 inputs    ≈ 50 GB/model run × ~20 runs/day (several models) = 1 TB/day → S3, 30-day hot
Station obs         = 50k stations × 288/day × 200 B ≈ 3 GB/day
Radar tiles         = zoom 0-10 tiles × 5-min frames ≈ ~1M tiles × 20 KB = 20 GB per frame set, short retention
~~~

**Users:** 200M × saved locations (avg 3) × 50 B = 30 GB; alert subscriptions indexed by cell ≈ 10 GB.
`,
      `
~~~
App opens:      50M DAU × 5 = 250M/day; each fetches current+hourly+daily (1 call) + maybe tiles
Widgets:        30M widgets × 48 refreshes/day = 1.4B/day
Partner API:    ~500M/day
Total API:      ~2.2B/day ≈ 25k req/s avg
Storm peak:     ×20 regional spikes → 500k req/s
Radar tiles:    ~10 tiles per map view × 20M views/day = 200M tiles/day, 100% CDN
~~~

**Cache hit math:** 5M cells but traffic is concentrated in cities: the top 200k cells serve ~90% of requests. With CDN TTL 5 min, origin sees ~(number of distinct keys per 5 min) ≈ 200k × units/lang variants ≈ 2-3k req/s even at peak — **the CDN absorbs > 99%**.

**Ingest writes:** each model run rewrites 5M cells → 5M writes in ~5 min ≈ 17k writes/s burst.
`,
      `
~~~http
GET /v1/weather?lat=37.7749&lon=-122.4194&units=metric&lang=en&parts=current,hourly,daily
  → 302 / internal rewrite to canonical cell URL:
GET /v1/weather/cell/9q8yyk?units=metric&lang=en
  Cache-Control: public, max-age=300, stale-while-revalidate=600, stale-if-error=86400
  ETag: "run-2027030912-obs-1205"
  → 200 { "cell": "9q8yyk", "updated_at", "source": "nws", "stale": false,
          "current": { "temp": 14.2, "feels_like": 13.1, "wind": {...}, "condition": "partly_cloudy", "aqi": 41 },
          "hourly": [ ... 48 ], "daily": [ ... 10 ], "alerts": [ { "id", "severity": "warning", "headline" } ] }

GET /v1/locations/search?q=san fr&limit=10          (autocomplete, cached by prefix)
GET /v1/tiles/radar/{timestamp}/{z}/{x}/{y}.png       (immutable once rendered → max-age 1 day)
PUT /v1/users/me/locations  [ { "city_id" }, ... ]
POST /v1/users/me/alert-subscriptions { "locations": ["city:5391959"], "push_token", "severities": ["warning"] }
Partner: same endpoints with X-API-Key, quota headers (X-RateLimit-Remaining)
~~~

The key move is **canonicalising** a precise lat/long to a cell id so identical responses share one cache entry — and the precise GPS never reaches the cache key (privacy bonus).
`,
      `
| Data | Store | Why |
|---|---|---|
| Precomputed forecast per cell | **Redis Cluster** (hot) + **DynamoDB/Cassandra** (durable) | Pure key-value by cell id, overwritten each model run |
| Raw model files, station archives | **S3** (Parquet/Zarr for gridded data) | Cheap, large, batch-processed |
| Time series of observations | **Cassandra** or TimescaleDB, partition (station_id, day) | Append-heavy, time-range reads |
| Users, saved locations, subscriptions | **PostgreSQL** | Relational, modest size |
| Alert subscription geo index | Redis sets per geohash cell / PostGIS | Polygon → users lookup |
| City search | **Elasticsearch** (edge n-gram autocomplete) | Prefix + fuzzy + population ranking |
| Ingestion events | **Kafka** | Decouple fetchers from processors |

Nothing on the read path needs joins; the forecast is a derived document rebuilt on every model run, so a KV store is the boring right choice.
`,
      `
~~~
# KV: forecast:{cell}  (Redis / DynamoDB, PK = cell)
{ cell: "9q8yyk", run_id: "gfs-2027030912", updated_at, source,
  current: {...}, hourly: [...], daily: [...], alert_ids: [...] }
# variants (units/lang) are rendered at the API edge, not stored

-- Observations (Cassandra)
observations (station_id, day, ts, temp_c, wind_ms, wind_dir, humidity, pressure_hpa, precip_mm,
  PRIMARY KEY ((station_id, day), ts)) WITH CLUSTERING ORDER BY (ts DESC)

-- Postgres
users (user_id PK, units, lang, created_at)
saved_locations (user_id, position, city_id, lat, lon, cell, PK(user_id, position))
cities (city_id PK, name, country, admin1, lat, lon, cell, population, tz)
alert_subscriptions (user_id, cell, severities, push_token_id, PK(user_id, cell))
alerts (alert_id PK, source, event, severity, urgency, polygon GEOGRAPHY, onset, expires, cap_xml_s3_key)
sent_alerts (alert_id, user_id, sent_at, PK(alert_id, user_id))   -- dedupe

# Redis geo index for alert fan-out
subs:cell:{geohash5} → SET of user_ids
~~~
`,
      `
**Ingestion pipeline:**
1. **Fetchers** (cron + pollers) download provider data: GRIB2 model runs from NOAA/ECMWF buckets, station feeds (METAR, provider APIs) every 5 min, CAP alert feeds every 30s. Raw files go to **S3**; a message per file to **Kafka**.
2. **Forecast Processor** workers (Spark / Dask over Zarr) decode GRIB2, interpolate to our cell grid, blend sources (prefer national service per region, fill gaps from commercial), apply bias correction from recent station observations, and produce per-cell documents.
3. **Writer** bulk-writes documents to DynamoDB and Redis (versioned by run_id), then **purges/soft-invalidates CDN** keys or simply relies on short TTL.
4. **Nowcast**: station observations update the "current" block of nearby cells every 5-10 min.

**Read path:** App → **CDN** (cell URL cache) → API Gateway (API keys/rate limits for partners) → **Weather API Service** → Redis → DynamoDB fallback. The API resolves lat/long → geohash cell, renders units/language, attaches active alerts.

**Alert path:** CAP feed → **Alert Ingestor** → parse polygon → compute covering geohash cells → look up subscribers per cell → exact point-in-polygon check → publish push jobs to a queue → **Notification Service** (APNs/FCM) with dedupe on (alert_id, user_id).

**Tiles:** Radar Renderer turns radar mosaics into PNG/WebP tiles per zoom level → S3 → CDN.
`,
      `
**Layers:**
1. **Device cache:** app keeps the last response per location with its ETag; widget refreshes use If-None-Match → 304 if the run/observation has not changed.
2. **CDN:** keyed by cell + units + lang, max-age 300s, stale-while-revalidate 600s, stale-if-error 24h. Tiles: immutable by timestamp, max-age 1 day.
3. **Redis:** forecast:{cell} documents (~30 GB), written by the pipeline (write-through on ingest, not read-through) so there are no cold misses after a model run.
4. **DynamoDB:** durable copy; read only on Redis miss/failure.

**Invalidation:** documents carry run_id; TTL-based expiry at the CDN is good enough (5 min staleness matches data freshness). For severe alerts, the alert banner is fetched from a separate low-TTL endpoint (/alerts?cell=, max-age 30s) so warnings are not delayed by forecast caching.

**Pre-warming:** after each model run, pre-fetch the top 200k cells through the CDN so a storm surge hits warm edges.
`,
      `
- **GeoDNS / anycast** to the CDN edge; CDN → origin shield (one mid-tier cache per region to collapse misses) → regional L7 load balancers → stateless Weather API pods (round-robin, autoscaled on CPU/RPS).
- **Request collapsing** at the CDN/origin shield: thousands of simultaneous misses for the same cell turn into one origin request.
- Ingestion workers are not behind the LB; they pull work from Kafka partitions (consumer groups balance load).
- Partner API traffic is rate-limited at the gateway per key (token bucket) and routed to the same pool but with lower priority under load (load shedding protects app users).
- Push sending runs in a separate worker pool so an alert storm cannot consume API capacity.
`,
      `
**Kafka topics:**
- raw.files (one message per downloaded GRIB2/station batch) → Forecast Processor.
- observations (key = station_id) → Nowcast updater, observation store, bias-correction model.
- alerts.cap (key = alert_id) → Alert Ingestor.
- push.jobs (key = user_id, partitioned 256 ways) → Notification workers.

Why queues: model runs arrive as huge bursts (GBs at once) and alerts arrive unpredictably; queues decouple bursty producers from processing and let workers retry. Consumers are idempotent: forecast writes are keyed by (cell, run_id) with "only write if run_id is newer"; push jobs dedupe by (alert_id, user_id) in sent_alerts.

A **hurricane warning** covering 10M users becomes ~10M push jobs; at 50k pushes/s across workers that is 200s — so prioritise by severity and proximity, and batch sends via FCM topic messaging for very large areas (topic per geohash4 cell).
`,
      `
- **Forecast KV:** partition by cell id (geohash string hashed) — uniform, no hot partitions on write. Reads are skewed (big cities) but the CDN and Redis absorb them.
- **Redis Cluster:** 30 GB across 6 primaries is small; shard count driven by read QPS on misses, not size.
- **Observations:** Cassandra partition (station_id, day) bounds partition size (~288 rows/day).
- **Processing:** the grid is split into tiles (e.g. geohash3 regions ~150 km); each processing task handles one tile of one model run → parallel across hundreds of workers.
- **Alert subscriptions:** sharded by geohash5 cell, so a polygon lookup touches only the cells it covers.
- **Users:** Postgres is small; shard by user_id only at much larger scale.
`,
      `
- Redis primaries with replicas (cluster mode, auto failover); DynamoDB is multi-AZ by default and can use Global Tables for multi-region reads.
- The forecast data is **derived and rebuildable** from S3 raw files — losing Redis means a slower minute, not data loss.
- S3 raw data replicated cross-region for disaster recovery and reprocessing.
- Postgres (users/subscriptions): primary + sync standby + read replicas.
- Deploy the read path in 3+ regions active-active; ingestion runs in one primary region with a warm standby that can take over (both can fetch from providers independently).
`,
      `
The CDN is the core of this design, not an add-on:
- **API responses** for cells are public and identical for everyone → cache at the edge with max-age 300 + stale-while-revalidate. > 99% offload at storm peaks.
- **Radar/map tiles** are immutable per timestamp → long TTL, versioned URLs; the "latest" pointer is a tiny JSON with a 60s TTL.
- **Origin shield** collapses concurrent misses so a model-run expiry does not stampede origin.
- **stale-if-error** keeps serving yesterday\'s forecast if origin is down — a weather app showing slightly stale data is far better than an error.
- Purging: avoid mass purges (5M cells); rely on TTL. Purge only alert endpoints or a specific cell on emergencies.
- Edge compute (Cloudflare Workers / Lambda@Edge) can do the lat/long → cell canonicalisation at the edge, so even the first request lands on a cached key.
`,
      `
- **Eventual consistency everywhere** on the read path: different edges may show forecasts from runs a few minutes apart — acceptable, weather data is inherently approximate and versioned (updated_at shown in the UI).
- **Monotonic updates:** writers only overwrite a cell when the incoming run_id/observation time is newer, so a delayed worker cannot roll a cell back to an old run.
- **Alerts need tighter bounds:** alert endpoint TTL 30s, push within 60s, dedupe by (alert_id, user_id) so updated alerts ("warning extended") are sent as updates, not duplicates.
- **Cancellations** of alerts must propagate as quickly as issuance; the alert document carries a status and the client removes cancelled alerts.
- User settings (saved locations) are strongly consistent in Postgres and read-your-writes for the user.
`,
      `
- Target 99.95% for reads, realistically higher because the CDN serves stale content even when origin is down (stale-if-error).
- **Provider outage:** multiple sources per region; the blender falls back to the next source and marks the source in the response. If all fail, keep serving the last run and flag stale=true after 6 hours.
- **Ingestion outage** does not affect reads; it only increases staleness.
- **Alert path** is the most critical: run alert ingestion in two regions in parallel polling the CAP feeds; dedupe by alert_id downstream so double ingestion is harmless.
- Regional failure: GeoDNS shifts traffic; CDN keeps most traffic from noticing.
`,
      `
- **Corrupt or partial model file:** validate checksums and sanity bounds (no 80°C in Alaska) before publishing a run; publish atomically by switching the run_id pointer only after all tiles succeed; otherwise keep the previous run.
- **Worker crash mid-run:** Kafka offsets not committed → task retried; writes are idempotent by (cell, run_id).
- **Redis loss:** API falls back to DynamoDB with a circuit breaker and request coalescing; pipeline re-warms Redis.
- **Push provider errors:** retry with backoff; invalid tokens removed; dedupe table prevents duplicate alerts on retry.
- **Thundering herd at TTL expiry** across all cells (aligned TTLs) → add jitter to max-age per cell and use stale-while-revalidate.
- **Bad bias-correction model** making forecasts wrong → kill switch to serve the raw provider forecast.
`,
      `
- Read scaling is mostly the CDN; origin scales horizontally with stateless pods, Redis read replicas.
- Ingestion scales by tiling the grid and adding workers; a new model (higher resolution 1 km) multiplies cells 6x → 180 GB per snapshot — move hot data to a Redis-on-flash tier or serve less popular cells straight from DynamoDB.
- Alerts scale via geohash-sharded subscriptions and push workers; FCM topic messaging for very large polygons.
- New features (pollen, marine, minute-by-minute precipitation "nowcast") are new layers in the same per-cell document or separate endpoints with their own TTLs.
`,
      `
- **Storm traffic spikes** exactly when users care most → CDN with stale-while-revalidate, origin shield, pre-warming, autoscaling ahead of forecasted severe weather (we know storms are coming!).
- **Model-run write bursts** (5M cells in minutes) → bulk writes, tile-parallel processing, atomic run switch.
- **Alert fan-out to millions** → prioritised push queue, FCM topics, dedupe.
- **Precise GPS cache misses** → snap to cell at the edge.
- **Geocoding/search** latency → Elasticsearch with prefix cache at the CDN.
- **Provider rate limits/costs** for commercial APIs → fetch per grid tile in bulk, never per user request.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Compute | On-demand per request (interpolate at read) | Precompute per cell after each run | **Precompute**: reads become KV lookups; cost is write bursts |
| Cache key | Exact lat/long | Geohash/grid cell | **Cell**: shared cache entries, privacy, ~1 km accuracy is enough |
| Freshness | Short TTL (accurate) | Longer TTL (cheap) | **5 min TTL** + 30s for alerts |
| Outage behaviour | Return error | Serve stale with flag | **Stale**: stale-if-error 24h |
| Alert delivery | Per-user pushes | Topic per region | **Hybrid**: per-user for precision, topics for huge areas |
| Provider data | Single provider | Multi-source blending | **Multi-source**: resilience and quality, more complexity |
`,
    ),
    reference: {
      nodes: [
        { id: 'app', label: 'Mobile App / Widget / Partner', kind: 'client' },
        { id: 'cdn', label: 'CDN (cell responses, radar tiles)', kind: 'cdn' },
        { id: 'gw', label: 'API Gateway (API keys, quotas)', kind: 'apigateway' },
        { id: 'api', label: 'Weather API Service', kind: 'microservice' },
        { id: 'redis', label: 'Redis (forecast by cell)', kind: 'redis' },
        { id: 'kv', label: 'DynamoDB (forecast documents)', kind: 'dynamodb' },
        { id: 'fetch', label: 'Provider Fetchers (GRIB2, stations, CAP)', kind: 'worker' },
        { id: 's3', label: 'S3 (raw model files, tiles)', kind: 's3' },
        { id: 'kafka', label: 'Kafka (ingest + alerts)', kind: 'kafka' },
        { id: 'proc', label: 'Forecast Processor (blend, per-cell)', kind: 'worker' },
        { id: 'obs', label: 'Observations Store (Cassandra)', kind: 'cassandra' },
        { id: 'alert', label: 'Alert Ingestor (polygon match)', kind: 'worker' },
        { id: 'pg', label: 'Users & Subscriptions (Postgres)', kind: 'postgres' },
        { id: 'push', label: 'Notification Service (APNs/FCM)', kind: 'notification' },
        { id: 'search', label: 'City Search (Elasticsearch)', kind: 'elasticsearch' },
      ],
      edges: [
        { from: 'app', to: 'cdn', label: 'GET cell / tiles' },
        { from: 'cdn', to: 'gw', label: 'miss' },
        { from: 'gw', to: 'api', label: 'route' },
        { from: 'api', to: 'redis', label: 'get forecast' },
        { from: 'api', to: 'kv', label: 'fallback' },
        { from: 'api', to: 'search', label: 'autocomplete' },
        { from: 'fetch', to: 's3', label: 'raw files' },
        { from: 'fetch', to: 'kafka', label: 'file ready' },
        { from: 'kafka', to: 'proc', label: 'process run' },
        { from: 'proc', to: 'kv', label: 'write cells' },
        { from: 'proc', to: 'redis', label: 'write-through' },
        { from: 'proc', to: 'obs', label: 'observations' },
        { from: 'kafka', to: 'alert', label: 'CAP alerts' },
        { from: 'alert', to: 'pg', label: 'subscribers' },
        { from: 'alert', to: 'push', label: 'push jobs' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['current conditions', 'hourly', 'daily', 'radar', 'alerts', 'saved locations'] },
      { dimension: 'API design', keywords: ['lat', 'cell', 'units', 'etag', 'cache-control', 'api key'] },
      { dimension: 'Database design', keywords: ['geohash', 'key-value', 'run_id', 'observations', 'alert_subscriptions', 'polygon'] },
      { dimension: 'Scalability', keywords: ['cdn', 'precompute', 'origin shield', 'request collapsing', 'tile', 'pre-warm'] },
      { dimension: 'Fault tolerance', keywords: ['stale-if-error', 'fallback', 'provider outage', 'idempotent', 'atomic', 'dedupe'] },
      { dimension: 'Trade-offs', keywords: ['freshness', 'ttl', 'stale', 'blending', 'topic', 'privacy'] },
      { dimension: 'Communication', keywords: ['out of scope', 'decision', 'option a', 'pick', 'peak'] },
    ],
    followUps: [
      'A hurricane warning covers 12M users. How long until the last one gets a push, and how do you prioritise?',
      'Why precompute per cell instead of interpolating the forecast on each request?',
      'How do you choose geohash precision, and what goes wrong at cell borders?',
      'The primary forecast provider returns a corrupt run. How do you detect it and what do users see?',
      'Add minute-by-minute precipitation for the next hour. What changes in ingestion and caching?',
      'How would you charge partners and enforce their quotas?',
      'How do you avoid storing users\' precise locations while still sending location-based alerts?',
    ],
    whatIf: [
      'A tornado outbreak sends traffic to 40x normal in one state within 10 minutes.',
      'NOAA\'s data feed is down for 8 hours.',
      'The CDN provider has a global outage.',
      'Product wants hyperlocal 250 m resolution forecasts in 50 cities.',
      'An erroneous alert is issued and cancelled 3 minutes later; 2M pushes were already sent.',
    ],
    next: ['hld-notification-service', 'video-streaming'],
  },
  // ───────────────────────────────────────────── Document management / collaborative editing
  {
    slug: 'collaborative-document-system',
    kind: 'HLD',
    title: 'Create a Document Management System like Wikipedia, Notion or Google Docs',
    difficulty: 'Hard',
    tags: ['real-time', 'crdt', 'consistency', 'websockets', 'search'],
    companies: ['Google', 'Flipkart', 'Notion', 'Amazon'],
    summary: 'Design a Notion/Google Docs-style system with a block model, real-time collaborative editing (OT vs CRDT), revision history, permissions and full-text search.',
    statement: `## Create a Document Management System like Wikipedia, Notion or Google Docs

Users create documents organised in **workspaces and nested pages**. A document is made of **blocks** (paragraph, heading, list item, table, image, embed). Multiple people edit the same document **simultaneously** and see each other's cursors and changes in real time (< 200ms). Every change is kept in **revision history**: users can view who changed what and restore an earlier version (like Wikipedia page history). Documents have **permissions** (private, shared with specific users/groups as viewer/commenter/editor, workspace-wide, or public on the web), support **comments**, and are **searchable** by title and content.

**Scale:** 50M monthly users, 10M daily, 2B documents/pages, 100B blocks. Most documents are edited by 1-3 people at once, but some (an all-hands agenda, a public Wikipedia page during breaking news) have 100+ concurrent editors and 100k viewers. Peak ~1M concurrent open documents, ~500k edit operations/s.

**Focus on:**
- Data model: documents as trees of blocks; how you store and load them.
- Real-time collaboration: **Operational Transformation vs CRDTs**, the collaboration server, ordering and convergence.
- Revision history and snapshots (storage cost vs. restore speed).
- Offline editing and reconnect.
- Permissions checked on every load and operation; sharing inheritance in nested pages.
- Search indexing with permission filtering.

**Out of scope:** the rich-text editor UI, spreadsheets/databases inside docs (mention), export to PDF.`,
    functional: [
      'Create, read, update, delete documents organised as nested pages inside workspaces',
      'Block-based content: paragraphs, headings, lists, tables, images, embeds; reorder and nest blocks',
      'Real-time multi-user editing with live cursors/presence; all clients converge to the same content',
      'Revision history: view versions, see author per change, diff two versions, restore a version',
      'Permissions: owner/editor/commenter/viewer per user or group, inherited by child pages, public links',
      'Comments and mentions on blocks, with notifications',
      'Full-text search across documents the user can access',
      'Offline editing on mobile/desktop with merge on reconnect',
    ],
    nonFunctional: [
      'Edit propagation to other collaborators p99 < 200ms within a region',
      'Document open p99 < 500ms for a 1,000-block page',
      'No lost edits: an acknowledged operation is durable (RPO 0 within a region)',
      'Strong eventual consistency: all replicas converge to identical content',
      'Scale: 1M concurrent open documents, 500k ops/s, 100B blocks (~50 TB)',
      'Search index freshness < 30s; permission changes enforced immediately',
    ],
    clarifyingQuestions: [
      { q: 'Real-time like Google Docs, or save-and-publish like Wikipedia?', a: 'Real-time collaboration is required; Wikipedia-style history and restore is also required.' },
      { q: 'Character-level or block-level collaboration?', a: 'Character-level inside text blocks (two people typing in one paragraph), block-level for structure (move, nest, delete).' },
      { q: 'Max concurrent editors per document?', a: 'Up to ~100 editors; viewers can be many more (100k on a public page) — viewers get updates but do not edit.' },
      { q: 'Offline support?', a: 'Yes for desktop/mobile: edits made offline for hours must merge on reconnect without losing either side.' },
      { q: 'How long is history kept?', a: 'Forever on paid plans, 30 days on free; must be able to restore any version.' },
      { q: 'Do search results need to respect permissions?', a: 'Yes, never leak a title or snippet the user cannot open.' },
    ],
    hints: [
      'Start with the data model: a document is a tree of blocks with stable ids. What is the unit you load, store and sync?',
      'Two users type in the same paragraph at the same time. Naive last-writer-wins loses text. What are the two classic families of algorithms that solve this?',
      'OT needs a central server to order operations and transform concurrent ones; CRDTs (e.g. Yjs, Automerge) merge without a central order and handle offline well. Pick one and justify.',
      'Route all editors of one document to the same collaboration server (sticky by doc id) over WebSockets; persist an append-only operation log before acknowledging.',
      'History = operation log + periodic snapshots. Loading a doc = latest snapshot + ops since. Restoring = applying an inverse or writing a new version equal to the old snapshot.',
      'Search: index block text asynchronously from the op log via Kafka into Elasticsearch, with the doc\'s ACL principals as a filter field; check permissions again on open.',
    ],
    sections: sections(
      `
**Core:** workspaces → nested pages; documents as block trees; real-time co-editing with presence; revision history with diff/restore; permissions with inheritance and public links; comments/mentions; search; offline.

**NFRs:** < 200ms propagation, < 500ms open, durability of acknowledged ops, convergence (strong eventual consistency), permission checks always enforced, search freshness < 30s.

**Assumptions:** 10M DAU, 2B pages, 100B blocks, 1M concurrent open docs, 500k ops/s peak, typical 1-3 editors per doc, hot docs with 100 editors and 100k viewers.

**Out of scope:** editor UI, embedded databases/formulas, PDF export, AI features.
`,
      `
**Blocks:** 100B × ~500 B avg (id 16B, parent, type, properties JSON, text) ≈ **50 TB** current state; ×3 replication = 150 TB.

**Operation log:** 500k ops/s peak, ~150k avg × 86,400 ≈ **13B ops/day** × ~100 B ≈ **1.3 TB/day**. Most ops are single keystrokes → clients batch keystrokes into ~100ms op groups, cutting this ~5x → **~260 GB/day**, ~95 TB/year.

**Snapshots:** snapshot every 1,000 ops or 10 min of activity; avg doc snapshot 50 KB compressed. ~20M docs edited per day × 3 snapshots × 50 KB ≈ **3 TB/day** → store in S3, compact old snapshots (keep hourly → daily → weekly).

**Search index:** text only ≈ 30% of block bytes → ~15 TB in Elasticsearch (+ replicas).

**Presence:** 1M open docs × avg 3 users × 200 B = 600 MB in memory — trivial.
`,
      `
~~~
DAU 10M, avg 40 min active editing/viewing
Concurrent open docs: ~1M at peak, ~2.5M WebSocket connections
Edit ops: 500k/s peak (batched op groups), fan-out to avg 2 other clients → ~1M outbound messages/s
Hot doc: 100 editors × 5 ops/s = 500 ops/s in one doc, fan-out to 100k viewers = 50M msgs/s?? → must throttle viewers
Doc opens: 10M × 30/day = 300M/day ≈ 3.5k/s avg, 15k/s peak
Search: 10M × 5/day ≈ 600/s avg
~~~

The hot-doc line shows why **viewers cannot get every keystroke**: we batch viewer updates (e.g. every 500ms-1s) and serve them from a separate broadcast tier, or fall back to periodic snapshot refresh for > 1,000 viewers.

**WebSocket servers:** ~50k connections per node → 2.5M / 50k = **50 nodes** + headroom → ~100 collaboration nodes per region set.
`,
      `
~~~http
POST   /v1/workspaces/{ws}/pages            { "parent_id", "title" }     → { "page_id" }
GET    /v1/pages/{id}                        → { snapshot (blocks tree), version, permissions }
GET    /v1/pages/{id}/history?cursor=        → [ { version, author, ts, summary } ]
GET    /v1/pages/{id}/versions/{v}           → snapshot at version v
POST   /v1/pages/{id}/restore { "version" }  → creates new version = old content
GET    /v1/pages/{id}/diff?from=&to=
PUT    /v1/pages/{id}/permissions { "principal": "group:eng", "role": "editor" }
POST   /v1/pages/{id}/comments { "block_id", "range", "text" }
GET    /v1/search?q=roadmap&workspace=ws1&cursor=

WebSocket  wss://collab.example.com/v1/docs/{id}?token=...
  client → { "type": "sync", "state_vector": "..." }           (CRDT) or { "base_version": 1042 } (OT)
  client → { "type": "op", "client_id", "client_seq": 17, "ops": [ { "insert": "abc", "at": <block,pos> } ] }
  server → { "type": "ack", "client_seq": 17, "version": 1043 }
  server → { "type": "op", "author", "version": 1043, "ops": [...] }
  both   → { "type": "awareness", "cursor": { "block", "offset" }, "user": {...} }
~~~

client_id + client_seq make ops **idempotent** across reconnects; the server re-acks duplicates without re-applying.
`,
      `
| Data | Store | Why |
|---|---|---|
| Page metadata, tree, permissions | **PostgreSQL** (sharded by workspace_id) | Relational: hierarchy, ACL joins, transactions on sharing |
| Blocks (current state) | **PostgreSQL** shards (Notion's actual choice: sharded Postgres) or Cassandra | Load blocks by page; update by block id |
| Operation log | **Cassandra** / DynamoDB, partition by (doc_id, bucket) | Append-heavy, ordered by version, huge volume |
| Snapshots, history archives, images | **S3** | Cheap blobs, versioned keys |
| Live doc state, presence | Collaboration server memory + **Redis** (presence, routing table) | Low latency |
| Search | **Elasticsearch** | Full-text, highlighting, ACL filter fields |
| Change events | **Kafka** | Feed search, notifications, analytics |

Notion famously runs on sharded Postgres (480 logical shards keyed by workspace) — a good reference point that relational sharding works for block data.
`,
      `
~~~sql
workspaces (workspace_id PK, name, plan)
pages (page_id UUID PK, workspace_id, parent_page_id, title, created_by, created_at,
       latest_version BIGINT, snapshot_version BIGINT, snapshot_s3_key, deleted_at)
blocks (block_id UUID PK, page_id, workspace_id, parent_block_id, type, properties JSONB,
        content_text TEXT, child_order TEXT[] /* or fractional index */, version BIGINT, updated_by, updated_at)
INDEX (page_id)

permissions (resource_id, principal_type ENUM('user','group','workspace','public'), principal_id, role ENUM('viewer','commenter','editor','owner'),
             inherited_from NULL, PK(resource_id, principal_type, principal_id))

comments (comment_id, page_id, block_id, anchor JSONB, author, body, resolved, created_at)

-- Cassandra: operation log
ops (doc_id, bucket INT, version BIGINT, author, client_id, client_seq, op_blob BLOB, ts,
     PRIMARY KEY ((doc_id, bucket), version))      -- bucket = version / 10000

-- S3
s3://docs-snapshots/{doc_id}/{version}.bin   (CRDT state / block JSON, zstd-compressed)
~~~

**Ordering children:** use **fractional indexing** (keys like "a0", "a0V", "a1") so moving a block updates only that block, not every sibling.
`,
      `
**Open document:** Client → API → **Document Service** checks permission (ACL service with cache), returns latest snapshot (S3 via CDN-signed URL or DB) + ops since snapshot version → client then opens a **WebSocket** to the **Collaboration Service**.

**Routing:** the Collab gateway uses **consistent hashing on doc_id** (routing table in Redis/ZooKeeper) so every editor of a document connects to the **same collaboration server**, which holds the authoritative in-memory doc state.

**Edit flow (CRDT, Yjs-style):**
1. Client applies the edit locally immediately (optimistic, zero latency) and sends an update.
2. Collab server validates permission (editor role cached for the session), merges the update into the in-memory doc, **appends to the op log** (Cassandra, quorum write), then acks and broadcasts to other clients in the room.
3. Every N ops / T seconds, a **Snapshot Worker** compacts state into a snapshot in S3 and updates pages.snapshot_version; it also materialises the blocks table for non-realtime readers (API, search, export).
4. Op batches are published to **Kafka** → Search Indexer, Notification Service (mentions), Activity feed, Analytics.

**OT alternative:** the server is the single sequencer; clients send ops with base_version; the server transforms each incoming op against ops committed since base_version, assigns the next version, and broadcasts. Clients transform pending local ops against incoming ones.

**Wikipedia-style pages** (no real-time) use the same storage: each save is a revision with base_revision; conflicts trigger a 3-way merge or an edit-conflict screen.
`,
      `
- **Collaboration server memory** is the primary cache: an open doc's state lives in RAM on its owner node; evicted 10 min after the last client leaves (after flushing a snapshot).
- **Snapshot cache:** recent snapshots in Redis/CDN for fast opens of popular docs (public pages, templates). Signed URLs so permissions still apply.
- **Permission cache:** effective role per (user, page) in Redis with short TTL (60s) + explicit invalidation event on permission change; inheritance computed by walking parents and cached per page.
- **Page tree / sidebar** cached per workspace (invalidated on page create/move).
- **Public pages** (Wikipedia-like, read by millions) cached at the CDN as rendered HTML with short TTL; edits trigger a purge.
- Client keeps a local IndexedDB/SQLite copy of recently opened docs (also enables offline).
`,
      `
- HTTP APIs: L7 LB → stateless Document/Search/Permission services, round-robin.
- WebSockets: L4/L7 LB that supports long-lived connections (Envoy/NLB), then a **collab gateway** that routes by doc_id to the owner node via **consistent hashing**. All clients of one doc meet on the same node → ordering and fan-out are local.
- Node join/leave: only ~1/N docs move; moved docs are reloaded from snapshot + op log; clients reconnect with their state vector and resync.
- **Hot documents** (100 editors + 100k viewers): editors stay on the owner node; viewers are moved to a **broadcast tier** (pub/sub fan-out nodes subscribing to the doc's update stream) that sends batched updates every 500ms.
- Connection draining on deploys: tell clients to reconnect gradually with jitter.
`,
      `
**Kafka topics:**
- doc.ops (key = doc_id, preserves per-doc order) — produced by collab servers after durable append. Consumers: Search Indexer, Snapshot/compaction, Analytics, Audit.
- doc.events (page created/moved/deleted, permission changed) — consumers: permission cache invalidation, search ACL updates, sidebar cache.
- notifications (mentions, comments, share invites) → Notification Service (email/push), deduped and digested.

**Why not use Kafka for the live edit path?** It adds 5-50ms and the collab server already serialises ops per doc in memory. Kafka is for **downstream** consumers that can lag seconds.

**Redis pub/sub** (or NATS) for cross-node fan-out to the viewer broadcast tier and for presence/awareness messages that are ephemeral and need not be durable.
`,
      `
- **Shard key = workspace_id** for pages, blocks, permissions, comments → a workspace's data is co-located; cross-page operations (move page, inherit permissions, workspace search scope) stay on one shard. Notion: 480 logical shards across ~100 physical Postgres hosts, so logical shards can be moved without re-hashing.
- **Very large workspaces** (an enterprise with 50M blocks) can be split by page subtree if needed, but usually logical sharding + bigger hosts suffices.
- **Op log:** partition (doc_id, bucket) so one hot document does not create an unbounded partition.
- **Collab ownership:** consistent hashing of doc_id across collab nodes.
- **Search:** Elasticsearch indices sharded by workspace_id (routing key) so a search touches one shard set; huge public corpora (Wikipedia-like) get their own index.
`,
      `
- Postgres shards: primary + synchronous standby (another AZ) + async read replicas; failover via Patroni.
- Op log in Cassandra with RF=3, writes at LOCAL_QUORUM **before** acking the client → an acked op survives a node or AZ loss.
- Snapshots in S3 (11 nines) with cross-region replication.
- Collab server in-memory state is **not** a replica of record: if the node dies, the new owner rebuilds from snapshot + op log; clients resend unacked ops (idempotent by client_id + client_seq).
- Multi-region: a doc is "homed" in one region (the workspace's region) for editing; other regions get read replicas of snapshots. Cross-region editors connect to the home region (~100ms extra RTT, acceptable since local edits apply optimistically).
`,
      `
- Static editor bundle (large JS) on the CDN with content hashes; critical for fast open.
- **Images, files, embeds** uploaded to S3 and served through the CDN with **signed, expiring URLs** so private document assets are not publicly guessable.
- **Public pages** (published to web, Wikipedia-like) rendered to HTML and cached at the edge with max-age 60s; on edit, purge the page URL. Logged-in viewers of public pages still get the realtime stream.
- Snapshots of popular templates can be edge cached.
- WebSocket traffic is not cacheable but edge TLS termination/anycast reduces connect latency.
`,
      `
- **CRDT (e.g. Yjs, Automerge):** every character/block has a unique id (client_id, counter); concurrent inserts are ordered deterministically; deletes are tombstones. All replicas that have seen the same set of updates have identical state (**strong eventual consistency**), regardless of order — this is what makes offline editing work.
- **Operational Transformation (OT, Google Docs):** a central server assigns a total order (version numbers); clients transform concurrent ops against each other (transform(insert, insert) adjusts positions). Requires the server in the loop but has smaller metadata.
- **Durability:** an op is acked only after the op log write; the client keeps it in a pending queue until acked.
- **Structural conflicts:** concurrent "move block A under B" and "move B under A" can create a cycle → the server (or CRDT rule) resolves deterministically (e.g. the later Lamport timestamp wins, the other move is dropped).
- **Permissions are strongly consistent:** revoking access closes the user's WebSocket session immediately (event to the collab node), not after a cache TTL.
`,
      `
- If a collab node dies, its documents fail over to the next node on the hash ring within seconds; clients auto-reconnect and resync using state vectors — no data loss because acked ops are in the op log.
- **Offline-first clients** keep editing during outages; when the service returns, updates merge (CRDT) — users barely notice.
- Read-only degradation: if the op log is unavailable, put docs into read-only mode with a banner rather than accepting ops that might be lost.
- Search, notifications and history views are independent services; their failure does not affect editing.
- Multi-AZ everywhere; region failure → promote replica region for affected workspaces (RPO seconds for cross-region async).
`,
      `
- **Lost ack / network flap:** client resends ops with the same (client_id, client_seq); server dedupes.
- **Split brain on doc ownership** (two collab nodes think they own a doc after a partition): ownership via a **lease with fencing token** in etcd/ZooKeeper; op log writes include the fencing token and the store rejects writes from an old owner.
- **Corrupted document state** (bad client sends malformed op) → validate ops server-side against a schema; snapshots are immutable so we can roll back to the last good version.
- **Snapshot worker failure:** ops just accumulate; open time grows until compaction catches up (monitored: ops-since-snapshot per doc).
- **Accidental mass delete by a user** → restore from history (any version), or from a workspace-level point-in-time backup.
- **Tombstone growth** in CRDTs → periodic garbage collection when all clients have acknowledged (or snapshot with GC'd state for new clients).
`,
      `
- Collab tier scales horizontally by adding nodes to the hash ring (most docs are small and idle; memory per open doc ~100 KB-1 MB).
- Postgres scales by moving logical shards to new hosts; op log scales linearly in Cassandra.
- Hot documents scale via the viewer broadcast tier and update batching; editors per doc capped (~100), with additional users joining as viewers.
- Search scales via Elasticsearch shards per workspace routing; indexing throughput via more Kafka consumers.
- History storage grows forever → tiered compaction (keep every version for 30 days, hourly for 1 year, daily after) unless the plan requires full history.
`,
      `
- **Single collab node per doc** caps a doc's throughput (~10k ops/s, far above human editing) but makes it a hotspot for 100k viewers → separate broadcast tier.
- **Keystroke-level op volume** → client-side batching (100ms), compression, binary encoding (Yjs updates are compact).
- **Doc open latency for huge docs** (10k blocks) → lazy-load blocks below the fold, snapshot + small op tail.
- **Permission inheritance** walks on deep trees → precompute effective ACLs per page and update on change asynchronously, but enforce revocations synchronously.
- **Search reindex storms** when a workspace's permissions change (100k pages) → update ACL fields via bulk update by query, not full reindex.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Collaboration algorithm | OT (central sequencer, Google Docs) | CRDT (Yjs/Automerge) | **CRDT** for offline + simpler server; OT if always-online and metadata size matters |
| Unit of storage | Whole document blob | Block rows + op log + snapshots | **Blocks + log**: partial loads, block-level permissions/comments, history |
| History | Full snapshot per save | Op log + periodic snapshots | **Log + snapshots**: cheap storage, restore = nearest snapshot + replay |
| Live ordering | Kafka per doc | In-memory owner node | **Owner node**: ms latency; Kafka for downstream |
| Store | Single big Postgres | Sharded Postgres by workspace | **Sharded**: co-located workspace data |
| Viewer updates | Every op | Batched/throttled | **Batched** for large audiences |
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'Editor Client (web/desktop/mobile, local store)', kind: 'client' },
        { id: 'cdn', label: 'CDN (editor bundle, assets, public pages)', kind: 'cdn' },
        { id: 'lb', label: 'Load Balancer (HTTP + WebSocket)', kind: 'loadbalancer' },
        { id: 'docs', label: 'Document Service (pages, history)', kind: 'microservice' },
        { id: 'perm', label: 'Permission Service (ACL)', kind: 'auth' },
        { id: 'collab', label: 'Collaboration Service (CRDT/OT, WebSocket)', kind: 'appserver' },
        { id: 'redis', label: 'Redis (presence, routing, ACL cache)', kind: 'redis' },
        { id: 'pg', label: 'Postgres (pages, blocks, permissions; sharded by workspace)', kind: 'postgres' },
        { id: 'oplog', label: 'Op Log (Cassandra)', kind: 'cassandra' },
        { id: 's3', label: 'S3 (snapshots, uploads)', kind: 's3' },
        { id: 'snap', label: 'Snapshot Worker', kind: 'worker' },
        { id: 'kafka', label: 'Kafka (doc.ops, doc.events)', kind: 'kafka' },
        { id: 'es', label: 'Search (Elasticsearch)', kind: 'elasticsearch' },
        { id: 'notify', label: 'Notification Service (mentions)', kind: 'notification' },
      ],
      edges: [
        { from: 'client', to: 'cdn', label: 'static + assets' },
        { from: 'client', to: 'lb', label: 'HTTPS / WSS' },
        { from: 'lb', to: 'docs', label: 'open, history' },
        { from: 'lb', to: 'collab', label: 'WebSocket by doc_id' },
        { from: 'docs', to: 'perm', label: 'check role' },
        { from: 'collab', to: 'perm', label: 'check role' },
        { from: 'perm', to: 'redis', label: 'ACL cache' },
        { from: 'docs', to: 'pg', label: 'metadata, blocks' },
        { from: 'docs', to: 's3', label: 'snapshot' },
        { from: 'collab', to: 'oplog', label: 'append op (quorum)' },
        { from: 'collab', to: 'redis', label: 'presence' },
        { from: 'collab', to: 'kafka', label: 'publish ops' },
        { from: 'kafka', to: 'snap', label: 'compact' },
        { from: 'snap', to: 's3', label: 'write snapshot' },
        { from: 'snap', to: 'pg', label: 'materialise blocks' },
        { from: 'kafka', to: 'es', label: 'index' },
        { from: 'kafka', to: 'notify', label: 'mentions' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['real-time', 'revision history', 'restore', 'permissions', 'comments', 'search', 'offline'] },
      { dimension: 'API design', keywords: ['websocket', 'client_seq', 'ack', 'state vector', 'restore', 'history'] },
      { dimension: 'Database design', keywords: ['block', 'op log', 'snapshot', 'fractional index', 'workspace_id', 'parent'] },
      { dimension: 'Scalability', keywords: ['consistent hashing', 'doc_id', 'broadcast tier', 'shard', 'batch', 'logical shards'] },
      { dimension: 'Fault tolerance', keywords: ['idempotent', 'fencing token', 'lease', 'quorum', 'resync', 'read-only'] },
      { dimension: 'Concurrency', keywords: ['crdt', 'operational transformation', 'ot', 'convergence', 'tombstone', 'transform'] },
      { dimension: 'Trade-offs', keywords: ['crdt', 'ot', 'snapshots', 'offline', 'central sequencer', 'yjs'] },
      { dimension: 'Communication', keywords: ['out of scope', 'decision', 'option a', 'pick', 'peak'] },
    ],
    followUps: [
      'Two users type at the same position in the same paragraph at the same time. Walk through what OT does and what a CRDT does.',
      'A user edits offline on a plane for 6 hours while colleagues edit the same doc. What happens on reconnect?',
      'How do you load a 10-year-old document with 2M operations quickly?',
      'The collaboration node owning a hot doc crashes. How long until editors can continue, and can any edit be lost?',
      'A page is shared with a group, then the user is removed from the group. How fast do they lose access, including open sessions and search results?',
      'How would you implement "restore version from last Tuesday" for a doc that others are editing right now?',
      'Wikipedia has 1 edit/s on a breaking-news page and 50k readers/s. How does your design change?',
    ],
    whatIf: [
      'A viral public page gets 500k concurrent viewers and 200 editors.',
      'The op log Cassandra cluster loses quorum in one region for 15 minutes.',
      'A malicious client sends a crafted op that crashes other clients\' editors.',
      'A customer requires their workspace data to live only in the EU.',
      'Product adds AI that rewrites whole documents as one huge operation while people are typing.',
    ],
    next: ['file-storage', 'chat-application'],
  },
  // ───────────────────────────────────────────── Photo sharing (Flickr / Google Photos)
  {
    slug: 'photo-sharing-platform',
    kind: 'HLD',
    title: 'Develop a Photo Sharing Platform like Flickr or Google Photos',
    difficulty: 'Medium',
    tags: ['object-storage', 'cdn', 'media-processing', 'search', 'sharding'],
    companies: ['Google', 'DoorDash', 'Amazon', 'Uber', 'Facebook'],
    summary: 'Design a Google Photos/Flickr-style service: resumable uploads, dedup, thumbnail pipeline, albums and sharing, timeline browsing and search, at 1B photos/day and exabyte storage.',
    statement: `## Develop a Photo Sharing Platform like Flickr or Google Photos

Users back up photos and videos from their phones automatically, browse them in a **timeline** (grouped by day, infinite scroll back years), organise them in **albums**, **share** albums or individual photos via link or with specific people, and **search** ("beach 2019", "dog", by location or by face). Public photographers (Flickr-style) can publish photos with licences, tags and comments.

**Scale:** 1B users, 300M daily active, **1.5B new photos/day** (avg 3 MB original; videos much larger), total stored ~**4 trillion items**. Timeline browsing is the dominant read: 300M DAU × ~50 thumbnails per session × several sessions.

**Focus on:**
- Upload path: direct-to-object-storage, resumable/chunked uploads on flaky mobile networks, client-side and server-side deduplication.
- Processing pipeline: thumbnails in several sizes, EXIF extraction, video transcoding, ML labels/faces — asynchronous.
- Metadata storage and the timeline query (user, taken_at DESC) at this scale; sharding.
- Serving thumbnails via CDN with private access control (signed URLs).
- Sharing model and permissions; storage tiering and cost (hot vs cold originals).

**Out of scope:** photo editing tools, printing/products, the ML models themselves (treat as a service), payments for storage plans.`,
    functional: [
      'Upload photos/videos from mobile/web with automatic background backup; resumable for large files',
      'Deduplicate identical uploads per user (same content hash) so retries and re-installs do not double-store',
      'Generate thumbnails/previews (e.g. 256px, 1024px, 2048px WebP/AVIF) and transcode videos to adaptive streams',
      'Timeline: browse a user\'s library ordered by capture time, grouped by day, with fast jump to any month/year',
      'Albums: create, add/remove items, reorder; share an album by link or with users (view / contribute)',
      'Search by date, place, objects (ML labels), people (face clusters), text in images',
      'Delete to trash (60-day retention) and restore; download originals',
      'Public photos with tags, comments, favourites and an "explore" feed (Flickr-style)',
    ],
    nonFunctional: [
      'Upload durability 11 nines once acknowledged; never lose an original',
      'Timeline page (50 thumbnails) p99 < 300ms; thumbnail load from CDN p95 < 100ms',
      'New upload visible on other devices within 10s; thumbnails ready within 30s',
      'Handle 1.5B uploads/day (~17k/s avg, 60k/s peak) and ~10M thumbnail requests/s at peak (mostly CDN)',
      'Private by default: no photo accessible without authorisation; share links unguessable and revocable',
      'Storage cost optimised: originals tiered to cold storage after 30-90 days of no access',
    ],
    clarifyingQuestions: [
      { q: 'Do we store originals or compressed versions?', a: 'Originals for paid tiers; "storage saver" re-compresses to high-quality JPEG/HEIC. Assume we keep originals.' },
      { q: 'Videos too?', a: 'Yes, up to 10 GB/file; transcoded to HLS/DASH renditions. Videos are ~10% of items but ~50% of bytes.' },
      { q: 'How is dedup scoped?', a: 'Per user (same user uploading the same bytes). Cross-user dedup is possible at the storage layer but has privacy implications; mention as an option.' },
      { q: 'Search over faces?', a: 'Yes, face grouping is per user and opt-in in some regions (privacy law).' },
      { q: 'How long for a share link?', a: 'Until revoked; optional expiry; link holders can view without an account.' },
      { q: 'Is the explore/public feed important?', a: 'Secondary; most traffic is private libraries. Discuss briefly.' },
    ],
    hints: [
      'Start with storage math: 1.5B photos/day × 3 MB. How many PB per year, and what does that imply about where the bytes live and what they cost?',
      'Do not stream bytes through your app servers. Have the client request an upload session and send bytes directly to object storage with pre-signed URLs and chunked, resumable uploads.',
      'Compute a content hash on the client to dedupe before uploading; verify server-side after upload.',
      'Thumbnails, EXIF, video transcoding and ML labels are asynchronous jobs triggered by an "upload completed" event in a queue.',
      'Metadata is the real database problem: trillions of rows, query (user_id, taken_at DESC). Shard by user_id with a wide-column or sharded relational store.',
      'Serve thumbnails through a CDN with signed, expiring URLs, and tier originals from hot to cold storage based on access patterns.',
    ],
    sections: sections(
      `
**Core flows:** auto-backup upload, dedup, processing (thumbnails, transcode, EXIF, ML), timeline browse, albums, sharing (link / users), search, trash/restore, download original.

**Secondary:** public photos with tags/comments/explore feed (Flickr).

**NFRs:** durability (never lose originals), fast timeline and thumbnails, privacy by default, high upload throughput on poor networks, cost efficiency at exabyte scale.

**Assumptions:** 1B users, 300M DAU, 1.5B uploads/day, avg photo 3 MB, video 10% of items at ~50 MB avg, 4T items stored.

**Out of scope:** editing, printing, the ML models, billing.
`,
      `
~~~
Photos: 1.35B/day × 3 MB    ≈ 4 PB/day
Videos: 0.15B/day × 50 MB   ≈ 7.5 PB/day
Originals total             ≈ 11.5 PB/day ≈ 4.2 EB/year (!)
Thumbnails: 3 sizes ≈ 20 KB + 120 KB + 400 KB ≈ 0.55 MB/photo → 0.8 PB/day
Video renditions: ~0.5× original ≈ 3.7 PB/day
Metadata: 1.5B × ~1 KB (ids, owner, hash, EXIF summary, taken_at, geo, labels) = 1.5 TB/day ≈ 550 TB/year
~~~

**Durability cost:** erasure coding (e.g. Reed-Solomon 10+4, 1.4x overhead) instead of 3x replication saves ~50% → essential at EB scale.

**Dedup savings:** per-user duplicates (re-backups, WhatsApp copies) ~5-10% of uploads.

**Tiering:** 80% of originals are never re-opened after 30 days → move to cold tier (S3 Glacier Instant/Deep Archive, ~5-20x cheaper); thumbnails stay hot.
`,
      `
~~~
Uploads:     1.5B/day / 86,400  ≈ 17k/s avg, ~60k/s peak (evenings, holidays like NYE ×5)
Upload bandwidth: 11.5 PB/day ≈ 133 GB/s ≈ 1 Tbps avg ingress
Timeline:    300M DAU × 4 sessions × 3 pages = 3.6B page loads/day ≈ 42k/s avg, 150k/s peak
Thumbnails:  each page 50 thumbs → ~2M/s avg, 10M/s peak (95%+ served by CDN / device cache)
Search:      300M × 0.5/day ≈ 1.7k/s
Processing jobs: ~5 per upload (3 thumbs + EXIF + ML) → ~85k jobs/s avg
~~~

Ingress of ~1 Tbps must go **directly** to object storage endpoints across regions — never through API servers. CDN egress for thumbnails: 2M/s × 30 KB ≈ 60 GB/s ≈ 480 Gbps.
`,
      `
~~~http
POST /v1/uploads   { "filename", "size": 3145728, "mime": "image/heic", "sha256": "...", "taken_at", "device_item_id" }
  → 200 { "status": "duplicate", "media_id": "m_123" }                (dedup hit, no bytes sent)
  → 201 { "upload_id", "chunk_size": 8388608, "parts": [ { "n": 1, "url": "<pre-signed PUT>" }, ... ] }
PUT  <pre-signed url>  (bytes, direct to object storage, resumable per chunk)
POST /v1/uploads/{upload_id}/complete  { "parts": [ { "n", "etag" } ] }  → 202 { "media_id", "status": "processing" }

GET  /v1/library?before=2019-08-01T00:00:00Z&limit=50     (timeline cursor by taken_at)
  → { "items": [ { "media_id", "taken_at", "thumb_url": "<signed CDN url>", "w", "h", "type" } ], "next_cursor" }
GET  /v1/library/summary   → counts per month (for the scrubber/jump bar)
GET  /v1/media/{id}        → metadata + signed URLs for sizes; /original for download
POST /v1/albums { "title" }; POST /v1/albums/{id}/items { "media_ids": [...] }
POST /v1/albums/{id}/share { "type": "link" | "users", "users": [...], "role": "viewer|contributor" } → { "share_url": "https://p.example/s/AbC9...k" }
GET  /v1/search?q=beach&from=2019-01-01&to=2019-12-31&cursor=
DELETE /v1/media/{id}  → moves to trash (restore within 60 days)
~~~

Client sends the **content hash first** so duplicates skip the upload entirely; device_item_id makes the request idempotent from the phone's perspective.
`,
      `
| Data | Store | Why |
|---|---|---|
| Originals, thumbnails, renditions | **Object storage** (S3 / GCS / Colossus), erasure coded, lifecycle tiers | EB scale, 11 nines, cheap; hot/cold tiers |
| Media metadata & timeline | **Bigtable / Cassandra** (wide-column) or sharded MySQL | Trillions of rows, partition by user, sorted by taken_at |
| Albums, shares, ACLs | **Spanner / sharded MySQL** | Relational with transactions (shared albums span users) |
| Dedup index (user_id, sha256) | Same wide-column store | Point lookup at upload time |
| Search (labels, places, text) | **Elasticsearch** per-user routing (or custom inverted index) | Filtered full-text + facets |
| Face embeddings | Vector index (ScaNN/FAISS) per user | Similarity grouping |
| Pipeline events | **Kafka** + job queues | Async processing |
| Hot metadata cache | **Redis** / Memcached | Recent timeline pages |

Google Photos uses Spanner/Bigtable on Colossus; Flickr historically ran sharded MySQL. Either works if the shard key is user_id.
`,
      `
~~~
-- Wide-column: media by owner, clustered for the timeline
media_by_user (
  user_id        BIGINT,           -- partition key (with bucket for heavy users)
  taken_at       TIMESTAMP,        -- clustering DESC
  media_id       UUID,
  type           TINYINT,          -- photo / video
  sha256         BINARY(32),
  storage_key    TEXT,             -- s3://media-orig/{shard}/{media_id}
  thumb_keys     MAP<TEXT,TEXT>,   -- 256, 1024, 2048
  width, height, bytes, mime,
  exif           BLOB,             -- camera, lens, orientation
  geo_cell       TEXT,             -- S2/geohash for place search
  status         TINYINT,          -- uploading, processing, ready, trashed
  trashed_at     TIMESTAMP NULL,
  PRIMARY KEY ((user_id), taken_at, media_id)
) WITH CLUSTERING ORDER BY (taken_at DESC, media_id ASC)

media_by_id (media_id PK, user_id, taken_at)         -- reverse lookup
dedup (user_id, sha256 → media_id)                   PK (user_id, sha256)
month_counts (user_id, yyyymm → count)               -- scrubber

-- Relational (Spanner / MySQL)
albums (album_id PK, owner_id, title, cover_media_id, created_at)
album_items (album_id, position, media_id, added_by, PK(album_id, position))
shares (share_id PK, resource_type, resource_id, token_hash, role, expires_at, revoked_at)
share_members (share_id, user_id, role)
labels (user_id, label, media_id)  -- or in the search index
~~~
`,
      `
**Upload path:**
1. Phone hashes the file (SHA-256), calls **Upload Service** → dedup check on (user_id, sha256).
2. If new: Upload Service creates an upload session, returns **pre-signed multipart URLs**; the phone PUTs 8 MB chunks directly to **object storage** (nearest region), retrying failed chunks only.
3. On complete: Upload Service verifies part ETags/size, writes metadata row status=processing, publishes media.uploaded to **Kafka**, returns 202.

**Processing pipeline (workers consuming Kafka / job queues):**
- **Thumbnail workers** (libvips, GPU for HEIC/AVIF) write 3 sizes to the hot bucket → status=ready → push "library changed" to the user's other devices.
- **EXIF extractor:** taken_at, GPS → geo_cell, orientation (strip GPS from shared copies).
- **Video transcoder:** HLS/DASH renditions (360p-4K) in parallel segments.
- **ML labeller / face clustering** (batch, lower priority) → labels into the search index, embeddings into the vector index.

**Read path:** App → API Gateway → **Library Service** → Redis cache / wide-column store (user_id, taken_at < cursor LIMIT 50) → returns metadata + **signed CDN URLs** → thumbnails fetched from the **CDN**, origin = hot object bucket.

**Sharing:** Sharing Service creates share tokens; viewers' requests resolve the token → ACL check → signed URLs.
`,
      `
- **Device cache:** the app caches thumbnails and metadata locally (most timeline scrolling is over photos the phone already has) — the biggest "cache" in the system.
- **CDN** caches thumbnails (immutable per media_id+size → long TTL). URLs are signed with short expiry (e.g. 1h) but the **cache key excludes the signature**, so the edge still shares cached bytes while access is controlled at the edge (token validation in edge logic).
- **Redis** caches the first timeline page per user (most recent 200 items) and month_counts; invalidated on new upload/delete.
- **Album and share metadata** cached with short TTL; revocations purge.
- Originals are **not** cached (rarely read; downloads stream from storage).
`,
      `
- GeoDNS/anycast sends uploads to the nearest region's object storage endpoint (uploads are the heaviest bandwidth); API calls to regional L7 load balancers.
- Stateless Upload, Library, Album, Search services behind LBs (least-connections).
- Processing workers pull from queues — load balancing is the consumer group; GPU pools sized separately from CPU pools (video transcode vs thumbnails).
- **Priority lanes:** thumbnails (user-visible, < 30s) in a high-priority queue; ML/face clustering in a low-priority batch queue that can lag hours during the New Year's Eve upload surge.
- Rate-limit per user/device to stop a buggy client from re-uploading the whole library in a loop.
`,
      `
**Kafka topics:** media.uploaded (key = user_id), media.processed, media.deleted, share.events.

- Thumbnail/EXIF/transcode/ML consumers each have their own consumer group so a slow ML model does not delay thumbnails.
- Large videos are split into segment jobs on a **work queue** (SQS/Pub/Sub) for parallel transcoding; a coordinator stitches manifests.
- Jobs are **idempotent**: output keys are deterministic (thumb/{media_id}/1024.webp), so a retried job just overwrites the same object.
- **Dead-letter queue** for corrupt files (unsupported codec); the item stays visible with a placeholder and original download still works.
- media.deleted triggers purge of thumbnails from CDN, removal from search, and scheduled deletion of the original after the trash window.
- Sync notifications (FCM/APNs or a long-poll channel) tell other devices to fetch changes.
`,
      `
- **Metadata:** shard by **user_id** — every timeline, dedup and search query is scoped to one user. Heavy users (professional photographers with 5M items) get partition **bucketing**: partition key (user_id, year) to bound partition size.
- **Shared albums** span users → stored in the relational store keyed by album_id; album_items reference media_ids owned by different users (lookups via media_by_id).
- **Object storage keys** prefixed with a hash (e.g. first 4 hex of media_id) so writes spread across storage partitions; no sequential key hot spots.
- **Search index:** routing by user_id so each query hits one shard.
- **Kafka** partitions keyed by user_id preserve per-user ordering for sync.
`,
      `
- **Originals:** erasure coded within a region (e.g. 10+4 across AZs, tolerates 4 lost fragments) + **async cross-region replication** of originals for disaster recovery (or geo-erasure coding across 3 regions, ~1.5-1.8x overhead).
- **Thumbnails** are derived data — single-region with EC is enough; can be regenerated from originals.
- **Metadata:** wide-column store RF=3 across AZs, quorum writes; cross-region async replicas for reads in other regions and DR.
- **Relational (albums/shares):** Spanner (synchronous multi-zone) or MySQL with semi-sync replication.
- **Upload ack only after** the object store confirms the multipart upload is complete (durable) and the metadata row is written — then the phone may free up local space ("free up space" feature relies on this guarantee).
`,
      `
- Thumbnails and previews are the bulk of read traffic → **CDN** with long TTL (immutable content), edge token auth on signed URLs; origin shield to protect the hot bucket.
- Video playback uses HLS/DASH segments via CDN, signed cookies for the playlist session.
- Public Flickr-style photos: plain cacheable URLs, CDN max-age days, popular "explore" images pre-warmed.
- Privacy on revocation: when a share is revoked or a photo deleted, signed URLs expire within their TTL (1h) and we purge the CDN keys for thumbnails of deleted items.
- Image format negotiation at the edge (AVIF/WebP/JPEG by Accept header) — store multiple encodings or transcode at the edge on first request.
`,
      `
- **Upload → visible:** read-your-writes for the uploader (metadata written before ack; the uploading device shows it immediately from local state). Other devices see it via sync within seconds (eventual).
- **Thumbnails** appear eventually (processing status shown).
- **Albums/sharing** need strong consistency for permissions: revoking a share must deny new URL issuance immediately (relational store, synchronous).
- **Deletes:** soft delete (trashed_at) then hard delete after 60 days by a sweeper; derived copies (thumbs, search, CDN) cleaned asynchronously but must not be served after the trash move (Library Service filters status).
- **Dedup race:** two devices uploading the same photo simultaneously → insert into dedup table with a conditional write (IF NOT EXISTS); the loser links to the winner's media_id and discards its upload.
`,
      `
- Uploads tolerate failures by design: the phone keeps the photo until the server acknowledges durable storage; background backup retries with exponential backoff.
- Library browsing has the device cache as a fallback; the service degrades to "showing cached library" if metadata is unavailable.
- Processing pipeline outages delay thumbnails but do not lose uploads (events persisted in Kafka, originals in storage).
- Multi-region: uploads can go to any healthy region (bytes land locally and replicate); metadata home region for the user with failover.
- Search and ML features degrade independently of upload and browse.
`,
      `
- **Interrupted upload:** multipart upload resumes from the last completed chunk; abandoned uploads cleaned by lifecycle rules after 7 days.
- **Corrupt upload:** server-side hash check vs client hash; mismatch → re-upload request.
- **Worker crash:** job not acked → redelivered; idempotent deterministic output keys.
- **Storage node/disk loss:** erasure coding reconstructs; background scrubbing detects bit rot via checksums and repairs.
- **Accidental bulk delete** (bug or user) → trash window + metadata soft delete; originals kept until hard delete; point-in-time recovery for metadata.
- **Region loss:** cross-region replicated originals and metadata; recent uploads (last minutes) may be pending replication, but the phone still has them and re-syncs.
`,
      `
- Object storage scales horizontally by design; the challenge is **cost**, so lifecycle tiering (hot → infrequent → archive), EC, and dedup are the main levers.
- Metadata scales by adding wide-column nodes (linear); partition bucketing for heavy users.
- Processing scales with workers; autoscale on queue lag; GPU pools for video and ML.
- CDN scales thumbnails globally; device caches cut repeat reads.
- 10x growth: more regions for upload ingress, regional processing close to the bytes (do not ship EBs across oceans), search index per region.
`,
      `
- **Upload ingress (1 Tbps)** → direct-to-storage, regional endpoints, chunking.
- **Processing spikes** (New Year's Eve, holidays 5x) → priority lanes; defer ML; autoscale thumbnails first.
- **Timeline for 500k-photo libraries** → clustering by taken_at DESC with cursor pagination and precomputed month_counts for the scrubber (no COUNT(*) scans).
- **Hot partitions** for heavy users → (user_id, year) bucketing.
- **Storage cost** → tiering + EC + optional storage-saver compression.
- **CDN cost/egress** → modern formats (AVIF/WebP ~30-50% smaller), right-sized thumbnails per device DPI.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Upload path | Through app servers | Pre-signed direct-to-storage | **Direct**: app servers never touch 1 Tbps of bytes |
| Durability | 3x replication | Erasure coding | **EC** for originals: ~half the cost at same durability |
| Dedup | Per user | Global cross-user | **Per user**: no privacy leakage (cross-user dedup reveals "someone has this file") |
| Thumbnails | Precompute fixed sizes | Resize on demand at edge | **Precompute** common sizes + edge resize for rare ones |
| Metadata store | Sharded MySQL | Wide-column (Bigtable/Cassandra) | Either; **wide-column** for trillions of rows with simple access patterns |
| URL access | Public unguessable URLs | Signed expiring URLs | **Signed**: revocable, private by default |
| Original storage tier | All hot | Lifecycle to cold | **Tiered**: cheap; restore latency for cold originals |
`,
    ),
    reference: {
      nodes: [
        { id: 'app', label: 'Mobile / Web App (local cache)', kind: 'client' },
        { id: 'gw', label: 'API Gateway', kind: 'apigateway' },
        { id: 'upload', label: 'Upload Service (sessions, dedup)', kind: 'microservice' },
        { id: 'store', label: 'Object Storage (originals, erasure coded)', kind: 'objectstorage' },
        { id: 'thumbs', label: 'S3 (thumbnails, renditions)', kind: 's3' },
        { id: 'meta', label: 'Metadata Store (Cassandra, by user_id)', kind: 'cassandra' },
        { id: 'rel', label: 'Albums & Shares DB (MySQL)', kind: 'mysql' },
        { id: 'kafka', label: 'Kafka (media.uploaded)', kind: 'kafka' },
        { id: 'proc', label: 'Processing Workers (thumbnails, EXIF, transcode)', kind: 'worker' },
        { id: 'ml', label: 'ML Labeling & Face Clustering', kind: 'worker' },
        { id: 'library', label: 'Library Service (timeline)', kind: 'microservice' },
        { id: 'redis', label: 'Redis (timeline cache)', kind: 'redis' },
        { id: 'search', label: 'Search Index (Elasticsearch)', kind: 'elasticsearch' },
        { id: 'cdn', label: 'CDN (signed thumbnail URLs)', kind: 'cdn' },
        { id: 'share', label: 'Sharing Service', kind: 'microservice' },
      ],
      edges: [
        { from: 'app', to: 'gw', label: 'API' },
        { from: 'gw', to: 'upload', label: 'create upload' },
        { from: 'app', to: 'store', label: 'pre-signed chunk PUT' },
        { from: 'upload', to: 'meta', label: 'dedup + metadata' },
        { from: 'upload', to: 'kafka', label: 'media.uploaded' },
        { from: 'kafka', to: 'proc', label: 'process' },
        { from: 'proc', to: 'store', label: 'read original' },
        { from: 'proc', to: 'thumbs', label: 'write thumbnails' },
        { from: 'kafka', to: 'ml', label: 'label' },
        { from: 'ml', to: 'search', label: 'index labels' },
        { from: 'gw', to: 'library', label: 'timeline' },
        { from: 'library', to: 'redis', label: 'cache' },
        { from: 'library', to: 'meta', label: 'user_id, taken_at' },
        { from: 'gw', to: 'share', label: 'albums / share' },
        { from: 'share', to: 'rel', label: 'ACL' },
        { from: 'app', to: 'cdn', label: 'thumbnails' },
        { from: 'cdn', to: 'thumbs', label: 'origin' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['upload', 'thumbnails', 'timeline', 'albums', 'share', 'search', 'trash'] },
      { dimension: 'API design', keywords: ['pre-signed', 'multipart', 'resumable', 'cursor', 'sha256', 'complete'] },
      { dimension: 'Database design', keywords: ['user_id', 'taken_at', 'wide-column', 'clustering', 'dedup', 'album_items'] },
      { dimension: 'Scalability', keywords: ['object storage', 'cdn', 'shard', 'bucketing', 'workers', 'autoscale'] },
      { dimension: 'Fault tolerance', keywords: ['erasure coding', 'idempotent', 'durable', 'retry', 'cross-region', 'dead-letter'] },
      { dimension: 'Trade-offs', keywords: ['tiering', 'cold', 'per user', 'signed', 'precompute', 'cost'] },
      { dimension: 'Communication', keywords: ['out of scope', 'decision', 'option a', 'pick', 'peak'] },
    ],
    followUps: [
      'Why should upload bytes never pass through your API servers? What does the client do on a flaky 3G connection?',
      'Estimate storage for 5 years and the yearly cost difference between 3x replication and erasure coding.',
      'How does the timeline jump to "August 2014" instantly for a user with 400k photos?',
      'A shared album link is posted publicly by mistake. How does the owner revoke access, and what about images already cached at the CDN?',
      'How would you implement "free up space on this phone" safely?',
      'Design search for "dog at the beach in 2019".',
      'Should you dedupe identical files across users? What are the privacy and legal implications?',
    ],
    whatIf: [
      'New Year\'s Eve: uploads spike to 5x for 3 hours and thumbnail lag reaches 20 minutes.',
      'A bug in the client re-uploads entire libraries for 10M users.',
      'A storage region is lost while 2 hours of uploads have not yet been replicated cross-region.',
      'A law requires deleting all face data for users in one country within 30 days.',
      'You must cut storage costs by 40% without users noticing.',
    ],
    next: ['instagram', 'file-storage'],
  },
  // ───────────────────────────────────────────── Wire transfer API
  {
    slug: 'wire-transfer-api',
    kind: 'HLD',
    title: 'Design and Implement a Wire Transfer API',
    difficulty: 'Hard',
    tags: ['payments', 'idempotency', 'state-machine', 'ledger', 'compliance'],
    companies: ['Google', 'Capital One', 'Revolut'],
    summary: 'Design a bank/fintech transfer API that moves money exactly once over internal books and external rails (ACH, SEPA, SWIFT) with idempotency, a state machine, a ledger, AML checks and reconciliation.',
    statement: `## Design and Implement a Wire Transfer API

You are building the money-movement API for a bank or fintech (Revolut, Capital One, a Google Pay balance). Customers and business clients call it to send money:
- **Internal transfers** between two accounts on our own books (instant).
- **Domestic external transfers** over rails such as **ACH** (US, batch, T+0/T+1), **Fedwire/RTP/FedNow** (real-time), **SEPA Credit Transfer / SEPA Instant** (EU), **Faster Payments** (UK).
- **International wires** over **SWIFT** (MT103 / ISO 20022 pacs.008), with FX conversion and correspondent banks, taking hours to days.

**Scale:** 30M customers, 20M transfers/day (mostly internal and domestic), peak 2k transfers/s on payday, business clients submitting bulk files of 100k payments.

**Focus on:**
- API design with **idempotency keys** so client retries never send money twice.
- A **transfer state machine** (created → screened → funds reserved → submitted → settled / failed / returned) and how each transition is persisted.
- A **double-entry ledger** that holds funds, posts the debit, and handles reversals and returns.
- **Compliance**: sanctions screening (OFAC/EU lists), AML transaction monitoring, limits, manual review queues.
- Integrating with **external rails** that are slow, batch-based, asynchronous and occasionally ambiguous — achieving **exactly-once money movement** end to end.
- **Reconciliation** with rail/bank statements.

**Out of scope:** customer onboarding/KYC, card payments, the mobile UI, FX pricing engine internals (treat as a quote service).`,
    functional: [
      'Create a transfer (internal, ACH, wire, SEPA, SWIFT) with amount, currency, source account, beneficiary and reference',
      'Idempotent create: same Idempotency-Key returns the same transfer, never a second one',
      'Validate beneficiary details (IBAN checksum, routing number, BIC) and check available balance and limits',
      'Run sanctions screening and AML risk rules; route hits to a manual review queue; block or release',
      'Reserve funds (hold), submit to the correct rail, track status until settled, rejected or returned',
      'Support cancellation before submission and handle returns/recalls after settlement',
      'Status query and webhooks/notifications for every state change; full audit trail',
      'Bulk transfers from a file/batch API with per-item results',
    ],
    nonFunctional: [
      'Exactly-once money movement: no duplicate debits or external submissions, even across retries and crashes',
      'Ledger always balances; account balance never goes negative beyond allowed overdraft (no double spend)',
      'Create transfer API p99 < 500ms (excluding async rail settlement); internal transfers settle < 1s',
      'Durability RPO 0 for ledger and transfer state; 7-10 year audit retention',
      'Availability 99.99% for create/status; graceful queueing when a rail is down or closed (cut-off windows)',
      'Regulatory: sanctions screening on 100% of external transfers before submission; complete audit log',
    ],
    clarifyingQuestions: [
      { q: 'Are we the bank holding the accounts, or a fintech on top of a partner bank?', a: 'We hold the customer ledger; external rails are reached through a sponsor bank / direct membership. We own the ledger and state.' },
      { q: 'Which rails?', a: 'Internal book transfers, ACH and Fedwire (US), SEPA and SEPA Instant (EU), SWIFT for international. Design a pluggable rail adapter.' },
      { q: 'Can transfers be reversed?', a: 'Wires are final once settled; ACH can be returned within days (R01 insufficient funds, R03 no account...). SEPA allows recalls. The design must handle returns after "settled".' },
      { q: 'What limits apply?', a: 'Per-transfer and daily limits by customer tier; large transfers (> $10k) trigger additional review and regulatory reporting (CTR/SAR in the US).' },
      { q: 'Is FX in scope?', a: 'Use a quote id from the FX service locked for 30s; the transfer references it.' },
      { q: 'How fast must status update?', a: 'Internal: instant. Real-time rails: seconds. ACH: next business day. SWIFT: hours to days; we track via gpi/status messages.' },
    ],
    hints: [
      'Begin with the state machine of a transfer. List the states and which transitions are triggered by us, by compliance and by the external rail.',
      'The client will retry on timeouts. Make POST /transfers idempotent with a key stored in the same transaction as the transfer row.',
      'Money must move in a ledger: place a hold (debit available balance) before submitting externally; post the final debit on settlement; release the hold on failure.',
      'External rails are slow and ambiguous. Use an outbox: commit "ready to submit" in the DB, then a worker submits with a deterministic external reference (end-to-end id) so a resubmission is detected as a duplicate.',
      'Sanctions/AML screening sits between created and submitted. Hits go to a manual review queue; nothing reaches the rail without a clear decision.',
      'Daily reconciliation compares the ledger, transfer states and rail/bank statements; mismatches create exceptions. Returns arrive days later as new events that reverse the ledger.',
    ],
    sections: sections(
      `
**Functional:** create transfer (internal/ACH/Fedwire/SEPA/SWIFT), validate beneficiary, check balance and limits, screen (sanctions/AML), hold funds, submit to rail, track to settlement, cancel, handle returns/recalls, status + webhooks, bulk transfers, audit.

**Non-functional:** exactly-once money movement, ledger always balanced, no double spend, RPO 0, 99.99% API availability, regulatory compliance (screening 100% of external transfers, CTR/SAR reporting), 7-10 year retention.

**Assumptions:** 30M customers, 20M transfers/day (70% internal, 25% domestic ACH/SEPA, 5% wires/SWIFT), peak 2k/s, bulk files up to 100k items.

**Out of scope:** KYC onboarding, cards, UI, FX pricing (quote service), fraud ML internals (we call a risk score API).
`,
      `
~~~
Transfers:   20M/day × 1.5 KB (parties, amounts, rail refs, compliance results) = 30 GB/day ≈ 11 TB/year
State events: ~6 transitions/transfer × 300 B = 36 GB/day
Ledger:      ~4 entries per transfer (hold, release/post, fee, FX legs) × 200 B = 16 GB/day ≈ 6 TB/year
Idempotency keys: 20M/day × 300 B, 7-day TTL ≈ 42 GB
Screening results / audit: ~2 KB per external transfer × 6M = 12 GB/day
Rail files/messages (ACH NACHA files, ISO 20022 XML): ~5 KB × 6M = 30 GB/day → object storage (WORM)
~~~

**10-year retention** ≈ 200 TB total across tables + archives — moderate. Hot window (last 90 days, ~5 TB) in OLTP; older in cold storage (S3/Glacier, Parquet) still queryable for audits.

**Accounts:** 30M customers × ~2 accounts × 500 B ≈ 30 GB.
`,
      `
~~~
Avg:   20M / 86,400 ≈ 230 transfers/s
Peak:  payday / month-end ×8 ≈ 2k/s
Status reads: ~5x writes (apps polling, webhooks retries) ≈ 1-10k/s
Ledger postings: ~4 per transfer → ~8k entries/s peak
Bulk: a 100k-item payroll file → processed at ~1k items/s ≈ 100s
Screening calls: 6M external/day ≈ 70/s avg, 600/s peak, ~50-200ms each
ACH: submitted in batches at cut-off windows (e.g. 5 per day) → ~1M items per file window
~~~

Throughput is modest by internet standards; the hard parts are **correctness, idempotency, and asynchronous external state** — not QPS. Size the ledger DB for ~10k writes/s with headroom and strong consistency.
`,
      `
~~~http
POST /v1/transfers
  Idempotency-Key: 3f1c...         (required, unique per client)
  { "source_account_id": "acc_1", "amount": { "value": "2500.00", "currency": "EUR" },
    "beneficiary": { "name": "ACME GmbH", "iban": "DE89370400440532013000", "bic": "COBADEFFXXX" },
    "rail": "auto" | "sepa_instant" | "sepa" | "ach" | "fedwire" | "swift",
    "reference": "Invoice 4411", "fx_quote_id": null, "scheduled_for": null }
→ 201 { "id": "tr_9a7", "status": "pending_screening", "estimated_arrival": "2027-03-10" }
→ 200 same body for a repeated key (replay)        → 409 key in use (still processing)
→ 422 same key, different payload                  → 400 invalid IBAN checksum
→ 402 insufficient_funds                           → 403 limit_exceeded

GET  /v1/transfers/tr_9a7       → { status, status_history[], rail_reference, failure_reason }
POST /v1/transfers/tr_9a7/cancel  → 200 if status in (created, pending_screening, in_review, scheduled) else 409
GET  /v1/accounts/acc_1/balance  → { "ledger": "...", "available": "...", "holds": "..." }
POST /v1/transfer-batches  (multipart file or JSON array, Idempotency-Key per batch; each item has client_item_id)
Webhooks: transfer.submitted, transfer.settled, transfer.failed, transfer.returned (signed, retried)
~~~

- Amounts as **decimal strings / integer minor units**, currency explicit (never floats).
- Idempotency key scoped to (client_id, key), stored with a hash of the request body.
- The response includes the current state; clients poll GET or subscribe to webhooks for async progress.
`,
      `
| Data | Store | Why |
|---|---|---|
| Transfers, state history, idempotency keys | **PostgreSQL** (or CockroachDB/Spanner for multi-region) | ACID, unique constraints, conditional state transitions |
| Ledger (accounts, entries, holds) | **PostgreSQL** ledger service (or TigerBeetle) | Double-entry with atomic multi-row posting and balance constraints |
| Outbox / events | Postgres outbox → **Kafka** | Reliable publication of state changes |
| Compliance cases | Postgres + case management UI | Analyst workflow, audit |
| Sanctions lists | In-memory index (refreshed daily, fuzzy name matching) / vendor API | Low-latency screening |
| Rail files & messages | **S3** with Object Lock (WORM) | Immutable audit evidence |
| Idempotency fast path | **Redis** (optional) | Cheap duplicate detection, DB is the guard |

Everything on the money path is **strongly consistent and relational**. Throughput (~10k writes/s) is well within a sharded Postgres or a single large primary with partitioned tables.
`,
      `
~~~sql
transfers (
  id TEXT PK, client_id BIGINT, source_account_id TEXT,
  amount_minor BIGINT, currency CHAR(3), fx_quote_id TEXT NULL,
  beneficiary JSONB, rail TEXT,
  status TEXT CHECK (status IN ('created','pending_screening','in_review','rejected','funds_held',
     'ready_to_submit','submitted','settled','failed','cancelled','returned')),
  end_to_end_id TEXT UNIQUE,      -- deterministic external reference sent to the rail
  rail_reference TEXT NULL,       -- IMAD/OMAD, UETR (SWIFT gpi), ACH trace number
  hold_id TEXT NULL, failure_code TEXT NULL,
  version INT, created_at, updated_at)

idempotency_keys (client_id, key, request_hash, transfer_id, response JSONB, created_at, PK(client_id, key))

transfer_events (transfer_id, seq, from_status, to_status, actor ('system','compliance','rail'), payload JSONB, ts, PK(transfer_id, seq))
outbox (id BIGSERIAL PK, aggregate_id, type, payload JSONB, created_at, published_at NULL)

-- Ledger
accounts (account_id PK, owner_id, currency, type, ledger_balance BIGINT, available_balance BIGINT, version INT,
          CHECK (available_balance >= -overdraft_limit))
holds (hold_id PK, account_id, transfer_id, amount, status ('active','captured','released'), expires_at)
ledger_entries (entry_id, journal_id, account_id, direction ('debit','credit'), amount, currency, created_at)
journals (journal_id PK, transfer_id, kind ('hold','post','release','return','fee'), created_at)
  -- invariant: per journal sum(debits) = sum(credits); entries insert-only

screening_results (transfer_id, list_version, score, matches JSONB, decision, decided_by, decided_at)
rail_batches (batch_id, rail, cutoff_at, file_s3_key, status, item_count, control_total)
statement_lines (rail, statement_date, reference, amount, matched_transfer_id NULL, status)
~~~
`,
      `
**Create:** Client → API Gateway (mTLS/OAuth, rate limit) → **Transfer Service**:
1. In **one DB transaction**: insert idempotency key (unique), insert transfer (status=created, end_to_end_id generated), insert outbox event. Commit → 201.
2. **Validation:** IBAN/BIC/routing checks, limits (daily/tier), balance precheck.

**Orchestration (workflow engine, e.g. Temporal / a saga driven by the outbox):**
- **Compliance Service:** sanctions screening (name/country/BIC fuzzy match against OFAC/EU/UN lists), AML rules (velocity, structuring just below $10k, high-risk countries), risk score. Clear → continue; hit → status in_review → **Manual Review Queue**; analyst approves/rejects.
- **Ledger Service:** place a **hold** on the source account (available_balance -= amount, atomic with a CHECK constraint) → funds_held. Internal transfers instead post the full journal (debit source, credit destination) and settle immediately.
- **Rail Router:** pick the rail (cheapest/fastest allowed by amount, currency, cut-off, beneficiary bank reachability) → ready_to_submit.
- **Rail Adapters:** ACH Adapter accumulates into NACHA files per cut-off; SEPA/SWIFT Adapter builds ISO 20022 pacs.008 messages; real-time rails send immediately. Submit with end_to_end_id → submitted.
- **Status Ingestion:** rail acknowledgements, pacs.002 status reports, ACH return files, SWIFT gpi tracker updates → transition to settled / failed / returned. On settled: capture the hold into a final posting (debit customer, credit the settlement/nostro account). On failure: release the hold.
- **Reconciliation Service:** daily match of ledger postings, transfer states and bank statements (camt.053 / BAI2).

All transitions publish events (outbox → Kafka) for webhooks, notifications and analytics.
`,
      `
- Caching is deliberately minimal on the money path: **balances and transfer state are always read from the primary** for any decision (hold, cancel). Stale balance = double spend risk.
- **Safe caches:** bank directories (routing numbers, BIC directory, SEPA reachability, IBAN formats per country) — refreshed daily, held in memory.
- **Sanctions lists** loaded into an in-memory fuzzy index (e.g. trigram/phonetic) per Compliance node, versioned (list_version stored with each decision for audit).
- **FX quotes** cached by quote id for their 30s validity.
- **Idempotency fast path** in Redis (24h) to answer replays without hitting the DB — but the DB unique constraint is the real guarantee.
- **Status reads** for GET /transfers may use read replicas with a version check (eventually consistent by milliseconds) — fine for display, not for decisions.
`,
      `
- Clients → API Gateway (mTLS for business clients, OAuth for apps, per-client rate limits) → regional L7 LBs → stateless Transfer/Ledger/Compliance services.
- **Workflow workers** (Temporal workers / outbox consumers) scale independently and pull tasks — no LB needed.
- Rail adapters keep connections to the sponsor bank/rail endpoints (SFTP for ACH files, SWIFT Alliance Access / MQ for SWIFT, HTTPS APIs for RTP/SEPA Instant); active-passive per rail connection to avoid two adapters submitting the same batch.
- **Bulkheads per rail:** a slow SWIFT interface must not block SEPA Instant capacity.
- Bulk file uploads go to a separate ingestion pool that splits them into items with bounded concurrency so payroll files do not starve interactive transfers.
`,
      `
**Transactional outbox → Kafka** (key = transfer_id) for every state change: transfer.created, screened, held, submitted, settled, failed, returned.

Consumers:
- **Orchestrator / saga steps** (if not using Temporal) — each step is idempotent on (transfer_id, step).
- **Webhook Service** → client endpoints with signed payloads, exponential backoff for 72h.
- **Notification Service** → push/email to customers.
- **Compliance monitoring** → post-transaction AML models, SAR candidate generation, CTR reports for cash-equivalent > $10k.
- **Data warehouse / audit**.

**Rail queues:** ACH items accumulate in a per-cut-off queue/table; at cut-off the ACH Adapter atomically "closes" the batch (status sealed), builds the NACHA file, uploads, and marks all items submitted. A file is never rebuilt with different contents for the same batch_id.

Inbound: return files and status messages are ingested into an **inbound queue**, deduplicated by rail message id before processing.
`,
      `
- Transfers, idempotency keys and holds are sharded by **source account_id** (or customer id): the hold and the transfer live on one shard → single-shard transactions for the critical "check balance + hold" step.
- **Internal transfers between accounts on different shards** need a cross-shard protocol: debit source (hold+post) on shard A, credit destination on shard B via a saga with a suspense/clearing account, or use a distributed SQL DB (Spanner/CockroachDB) to keep it one transaction.
- **House accounts** (settlement/nostro, fee revenue) are hot → split into sub-accounts per shard and aggregate for reporting.
- At 2k transfers/s, one large Postgres primary with partitioning (by created month) may be enough; shard when write volume or data residency (EU vs US customers) requires it.
- Kafka partitions by transfer_id; ledger entries partitioned by account_id.
`,
      `
- Ledger and transfer DB: synchronous replication across AZs (Postgres sync standby / Patroni, or Spanner/CockroachDB Raft) → **RPO 0**: an acknowledged transfer or hold is never lost.
- Multi-region: active-passive with the home region per customer (data residency) and tested failover; or a consensus-based distributed SQL for active-active at higher latency.
- Kafka RF=3, min.insync.replicas=2, acks=all (outbox relay retries until acked).
- Rail message archives in S3 with Object Lock and cross-region replication (regulatory evidence).
- Backups with point-in-time recovery; quarterly restore drills required by auditors.
`,
      `
- The money-movement API is private, authenticated and dynamic — **no CDN caching** of responses (Cache-Control: no-store).
- The CDN/edge layer is still useful for **DDoS protection and TLS termination** in front of the API gateway, and for serving the web banking app's static assets and the developer documentation.
- Downloadable statements and receipts (PDFs) are served via short-lived signed URLs from object storage, not cached publicly.
- Business clients connecting via mTLS often bypass the CDN and hit dedicated endpoints/IP allowlists.
`,
      `
- **Strong consistency** for balances and state: state transitions are compare-and-set (UPDATE transfers SET status='submitted', version=version+1 WHERE id=? AND status='ready_to_submit' AND version=?). Only one worker can move a transfer forward.
- **No double spend:** hold placement uses UPDATE accounts SET available_balance = available_balance - :amt WHERE account_id=? AND available_balance - :amt >= -overdraft_limit — atomic check-and-decrement, so two concurrent transfers cannot both use the same funds.
- **Idempotency end to end:** client → API (Idempotency-Key), API → workflow (transfer_id), workflow → rail (end_to_end_id / UETR, deterministic per transfer). If a submission times out, query the rail by end_to_end_id or resubmit with the same id (rails reject duplicates) — **exactly-once effect** from at-least-once delivery.
- **Ambiguous external outcome:** status stays submitted until a definitive message (ack, pacs.002, return) or reconciliation resolves it; never auto-retry as a new payment.
- Webhooks, notifications and analytics are eventually consistent.
`,
      `
- 99.99% for create/status: multi-AZ, stateless services, DB failover in seconds.
- **Rails have their own availability and schedules:** ACH has cut-offs and no weekend settlement, Fedwire has operating hours, SWIFT depends on correspondents. If a rail is closed/down, transfers queue in ready_to_submit with an updated estimated arrival — the API stays available.
- **Rail fallback:** SEPA Instant unavailable → offer standard SEPA (with customer consent / rules); RTP down → ACH same-day.
- **Compliance service down:** external transfers wait in pending_screening (fail closed — regulators require screening); internal transfers between verified own accounts may be exempt by policy.
- Customer-facing status remains available from read replicas even if the primary is failing over.
`,
      `
- **Crash after hold, before submission:** the workflow engine resumes the step; the hold already exists (idempotent by transfer_id); submission proceeds.
- **Crash after submission, before recording submitted:** on resume the adapter queries the rail by end_to_end_id or resubmits with the same id; the rail/bank dedupes. Reconciliation is the final backstop.
- **ACH return (R01/R03) two days after "settled":** ingest return → status returned → reversing journal (credit customer back, debit settlement account), notify client. State machine allows settled → returned.
- **Duplicate inbound status messages:** deduped by message id; transitions are conditional so a replay is a no-op.
- **Outbox relay down:** events accumulate in DB, published later in order.
- **Reconciliation breaks** (statement line with no transfer, amount mismatch, transfer with no statement line after N days) → exceptions queue with SLA; unresolved breaks block the day's close and alert treasury.
- **Stuck holds:** holds have expires_at; a sweeper investigates holds older than the rail's maximum settlement time.
`,
      `
- Stateless API and workers scale horizontally; workflow engine (Temporal) scales task queues by rail.
- Ledger scales by sharding accounts; hot house accounts split into sub-accounts.
- Bulk payroll: split into items, bounded parallelism per client, one batch-level idempotency key plus per-item client_item_id.
- New rails (Pix in Brazil, UPI in India) plug in as new adapters implementing submit / status / return parsing — the core state machine stays the same.
- Compliance screening scales with more nodes holding the in-memory list index; heavy AML analytics run asynchronously on the event stream.
`,
      `
- **Hot accounts** (a business account paying 100k salaries at once) → serialise holds per account; use a single batch hold for the whole payroll total, then allocate per item.
- **Cut-off spikes** for ACH (millions of items sealed at once) → accumulate continuously, seal in seconds, stream file generation.
- **Screening false positives** ("John Smith") create manual review backlog → better fuzzy matching, allowlists of previously cleared beneficiaries, risk-based prioritisation.
- **External rail latency/ambiguity** → async state machine, status polling, reconciliation.
- **Cross-shard internal transfers** → co-locate customers' own accounts, saga with clearing account otherwise.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Processing | Synchronous end-to-end call | Async state machine + webhooks | **Async**: rails take seconds to days |
| Orchestration | Choreography (events only) | Orchestrator (Temporal/saga) | **Orchestrator**: explicit state, retries, timeouts, audit |
| Balance | Mutable balance only | Double-entry ledger + holds | **Ledger + holds**: auditable, no double spend |
| Event publish | Dual write | Transactional outbox | **Outbox**: no lost/phantom events |
| Ambiguous submit | Retry as new | Query/resubmit with same end_to_end_id | **Same id**: exactly-once effect |
| Compliance outage | Fail open | Fail closed | **Fail closed** for external transfers (regulatory) |
| DB | Sharded Postgres | Spanner/CockroachDB | Postgres until cross-shard/multi-region needs justify NewSQL |
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'Banking App / Business API Client', kind: 'client' },
        { id: 'gw', label: 'API Gateway (OAuth/mTLS, rate limit)', kind: 'apigateway' },
        { id: 'transfer', label: 'Transfer Service (idempotency, state machine)', kind: 'microservice' },
        { id: 'db', label: 'Transfers DB (Postgres, outbox)', kind: 'postgres' },
        { id: 'orch', label: 'Workflow Orchestrator (Temporal)', kind: 'worker' },
        { id: 'compliance', label: 'Compliance Service (sanctions, AML)', kind: 'microservice' },
        { id: 'review', label: 'Manual Review Queue', kind: 'queue' },
        { id: 'ledger', label: 'Ledger Service (double-entry, holds)', kind: 'payment' },
        { id: 'ledgerdb', label: 'Ledger DB (Postgres)', kind: 'postgres' },
        { id: 'rail', label: 'Rail Adapters (ACH, SEPA, SWIFT, Fedwire)', kind: 'worker' },
        { id: 'kafka', label: 'Kafka (transfer events)', kind: 'kafka' },
        { id: 'webhook', label: 'Webhook / Notification Service', kind: 'notification' },
        { id: 'recon', label: 'Reconciliation Service', kind: 'worker' },
        { id: 's3', label: 'S3 (rail files, statements, WORM)', kind: 's3' },
      ],
      edges: [
        { from: 'client', to: 'gw', label: 'POST /transfers' },
        { from: 'gw', to: 'transfer', label: 'create' },
        { from: 'transfer', to: 'db', label: 'txn: key + transfer + outbox' },
        { from: 'db', to: 'kafka', label: 'outbox relay' },
        { from: 'kafka', to: 'orch', label: 'start workflow' },
        { from: 'orch', to: 'compliance', label: 'screen' },
        { from: 'compliance', to: 'review', label: 'hits' },
        { from: 'orch', to: 'ledger', label: 'hold / post / release' },
        { from: 'ledger', to: 'ledgerdb', label: 'journals' },
        { from: 'orch', to: 'rail', label: 'submit' },
        { from: 'rail', to: 's3', label: 'files / messages' },
        { from: 'rail', to: 'orch', label: 'status, returns' },
        { from: 'kafka', to: 'webhook', label: 'state changes' },
        { from: 'recon', to: 's3', label: 'statements' },
        { from: 'recon', to: 'ledgerdb', label: 'match' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['internal', 'ach', 'sepa', 'swift', 'cancel', 'return', 'bulk'] },
      { dimension: 'API design', keywords: ['idempotency-key', 'post /v1/transfers', 'webhook', '409', '422', 'minor units'] },
      { dimension: 'Database design', keywords: ['state machine', 'ledger', 'double-entry', 'holds', 'journal', 'end_to_end_id'] },
      { dimension: 'Scalability', keywords: ['shard', 'account_id', 'hot account', 'cut-off', 'stateless', 'adapter'] },
      { dimension: 'Fault tolerance', keywords: ['outbox', 'reconciliation', 'resume', 'rpo 0', 'exceptions', 'dedupe'] },
      { dimension: 'Concurrency', keywords: ['compare-and-set', 'double spend', 'available_balance', 'exactly-once', 'version'] },
      { dimension: 'Trade-offs', keywords: ['sanctions', 'aml', 'fail closed', 'orchestrator', 'async', 'temporal'] },
      { dimension: 'Communication', keywords: ['out of scope', 'decision', 'option a', 'pick', 'peak'] },
    ],
    followUps: [
      'The client\'s POST times out after 30s. They retry with the same Idempotency-Key 1s later while your first request is still running. What exactly happens?',
      'The SWIFT submission is sent but you never get an acknowledgement. How do you avoid paying twice?',
      'Draw the ledger journals for a $1,000 ACH transfer that settles, then is returned R01 two days later.',
      'Two transfers from the same account race for the last $500. Show the SQL that prevents overdraft.',
      'How does an internal transfer between accounts on different shards stay atomic?',
      'A payroll client uploads a 100k-line file twice. How do you dedupe?',
      'How do you design sanctions screening so false positives do not block 10% of transfers?',
    ],
    whatIf: [
      'The ACH file for the 2pm cut-off is uploaded twice to the sponsor bank.',
      'OFAC publishes an urgent list update at 11am; 3,000 transfers are already in ready_to_submit.',
      'The primary region fails while 40k transfers are in submitted state.',
      'A correspondent bank holds a SWIFT payment for 5 days for its own compliance review.',
      'Regulators require real-time reporting of every transfer above €10k in one country.',
    ],
    next: ['credit-card-processing', 'hld-payment-system'],
  },
];
