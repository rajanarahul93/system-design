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

export const hldD2: Problem[] = [
  // ───────────────────────────────────────────── Surge Pricing
  {
    slug: 'uber-surge-pricing',
    kind: 'HLD',
    title: 'Surge Pricing System: Uber - Stream Processing, etc.',
    difficulty: 'Hard',
    tags: ['stream-processing', 'geo-indexing', 'kafka', 'real-time', 'pricing'],
    companies: ['Uber', 'Lyft'],
    summary: 'Compute a per-hexagon surge multiplier every ~30s from live rider demand and driver supply, and lock it into fare quotes.',
    statement: `## Design Uber's Surge Pricing System

When demand for rides in an area outstrips available drivers, Uber raises prices with a **surge multiplier** (e.g. 1.8x). Higher prices damp demand and pull drivers toward the area, restoring balance.

Design the system that:
- Divides every city into small geo cells (e.g. **H3 resolution 8 hexagons, ~0.7 km²**).
- Ingests **demand signals** (riders opening the app, requesting quotes, requesting rides) and **supply signals** (driver GPS pings every 4s, driver status open/on-trip).
- Computes a multiplier per cell **every 30-60 seconds** using a pricing model, with smoothing so prices do not flicker.
- Serves the multiplier on the **fare quote** path with low latency, and **locks** the quoted price for the rider for ~2 minutes so they pay what they were shown.
- Shows drivers a **surge heatmap** so they can reposition.

**Scale:** 10,000 cities/regions, ~5M concurrently online drivers at global peak, ~20M app opens per hour at peak, ~1M location pings per second.

**Focus on:** the streaming pipeline (windowing, late events, exactly-once vs at-least-once), geo bucketing, how the quote service reads the multiplier fast, price-lock consistency, and safety guardrails (caps, emergency kill switch).

**Out of scope:** the ML model internals (treat as a function f(demand, supply, history) → multiplier), payment processing, driver matching.`,
    functional: [
      'Map every rider and driver event to a geo cell (H3 hexagon) in real time',
      'Aggregate demand (quote requests, app opens, ride requests) and supply (open drivers) per cell in sliding windows',
      'Compute a surge multiplier per cell every 30-60s with smoothing and neighbour blending',
      'Serve the current multiplier to the fare quote service with p99 < 10ms',
      'Lock the quoted fare (with multiplier) for 2 minutes via a signed quote id; honour it at booking',
      'Publish a surge heatmap to driver apps, refreshed every ~30s',
      'Enforce guardrails: per-city caps, regulatory caps during emergencies, manual override and kill switch',
      'Store multiplier history for auditing, analytics and model training',
    ],
    nonFunctional: [
      'Freshness: multiplier reflects events from the last 60s; end-to-end pipeline lag < 30s p99',
      'Quote read path p99 < 10ms, 100k quote reads/s peak globally',
      'Ingest 1M+ location pings/s and 50k demand events/s',
      'Availability 99.99% for multiplier reads; if pipeline stalls, fall back to last-known or 1.0x (never fail a quote)',
      'Price lock is strongly honoured: a rider is never charged more than the quoted price',
      'Auditability: every multiplier version retained for 2+ years (regulatory)',
    ],
    clarifyingQuestions: [
      { q: 'How granular should geo cells be?', a: 'H3 resolution 8 (~0.74 km² hexagons) in dense cities; coarser res 7 in suburbs. Cells are blended with neighbours to avoid sharp price edges.' },
      { q: 'How often should the multiplier update?', a: 'Every 30-60 seconds. Faster causes flicker and gaming; slower misses demand spikes like a concert ending.' },
      { q: 'What counts as demand?', a: 'Quote requests (rider sets destination) are the strongest signal; app opens weakly; actual ride requests and unfulfilled requests are strong signals.' },
      { q: 'What counts as supply?', a: 'Drivers online and not on a trip in the cell, plus drivers finishing trips nearby within ~5 min (predicted supply).' },
      { q: 'Is the multiplier the same for everyone in a cell?', a: 'Yes for this design (per cell per product type: UberX, XL, Black). Personalised pricing is out of scope.' },
      { q: 'What if the pipeline is down?', a: 'Quotes must still work: serve last-known multiplier for up to 5 min, then decay to 1.0x.' },
      { q: 'Are there legal caps?', a: 'Yes: some cities cap surge (e.g. 2x), and during declared emergencies surge is disabled. Config must be hot-reloadable.' },
    ],
    hints: [
      'Think about what the multiplier is a function of: demand and supply in a small area over a recent time window. How do you define "area"?',
      'Fixed grids have distortion and uneven neighbours. Look at hexagonal indexes like H3: every cell has 6 equidistant neighbours, which makes blending easy.',
      'Driver pings arrive at ~1M/s. You do not want a database write per ping. Which streaming tool aggregates counts per key per window?',
      'Split it into: ingest (Kafka, keyed by cell) → stream aggregation (Flink tumbling/sliding windows) → pricing job (model + smoothing + caps) → multiplier store (Redis) → quote service reads.',
      'The quote path must be fast and must never fail. Cache multipliers in-process, keyed by (cell, product), refreshed by a push from the pricing job; fall back to 1.0x if stale.',
      'Price lock: return a signed quote token (HMAC over fare, multiplier, expiry, rider id) stored in Redis with 2-min TTL. At booking, verify signature and TTL instead of recomputing.',
    ],
    sections: sections(
      `
- **Core loop:** events → geo cell → windowed demand/supply → multiplier → quote.
- **Read path:** fare quote service reads multiplier for (cell, product) and returns a locked, signed quote.
- **Driver path:** heatmap tiles of multipliers so drivers reposition.
- **Controls:** caps per city, emergency disable, ops override per cell, audit history.
- **Out of scope:** ML model internals, matching, payments, personalised pricing.
- **Key NFRs:** freshness < 60s, quote p99 < 10ms, never block a quote, honour locked price, auditable.
`,
      `
**Cells:** Earth at H3 res 8 has ~690M cells but only cells in served cities matter: ~10,000 regions × ~5,000 cells ≈ **50M cells**, of which ~2M are "active" (had an event in the last hour).

**Multiplier state:** (cell_id 8B, product 1B, multiplier 2B, version 8B, computed_at 8B) ≈ 32 B × 2M active cells × 5 products ≈ **320 MB**. Fits in one Redis instance; replicate for reads.

**Aggregation state in Flink:** per (cell, product, window) counters ≈ 50 B × 2M × 5 × 2 windows ≈ **1 GB** in RocksDB state — trivial.

**History:** 2M cells × 5 products × 2 updates/min × 1,440 min/day × 32 B ≈ **920 GB/day** raw → store only changed values (≈ 20%) → ~180 GB/day, ~65 TB per year in S3 Parquet.

**Raw events:** 1M pings/s × 100 B = 100 MB/s ≈ **8.6 TB/day** into Kafka (24h retention for surge topics; location history has its own pipeline).
`,
      `
~~~
Driver location pings : 5M drivers / 4s       ≈ 1.25M events/s peak
Demand events         : quotes ~30k/s + opens ~10k/s + requests ~5k/s ≈ 50k/s
Multiplier writes     : 2M cells × 5 products / 30s ≈ 330k writes/s (batched by city)
Quote reads           : ~100k/s peak globally
Heatmap reads         : 5M drivers / 30s refresh ≈ 170k req/s (CDN/tiles absorb most)
~~~

**Kafka sizing:** 100 MB/s ingress with RF=3 → 300 MB/s disk writes; at ~10 MB/s per partition, **~200 partitions** for the location topic, spread over ~30 brokers per large region.

**Quote path:** 100k/s × in-process cache hit 99% → Redis sees ~1k/s. Without the local cache it is still only 100k/s, well within a 6-node Redis cluster.
`,
      `
~~~http
# Rider app → Fare Quote Service
POST /v1/quotes
{ "rider_id": "r_123", "pickup": {"lat": 37.77, "lng": -122.41},
  "dropoff": {"lat": 37.79, "lng": -122.39}, "product": "uberx" }
→ 200 { "quote_id": "q_9f2...", "fare": 18.40, "currency": "USD",
        "surge_multiplier": 1.6, "expires_at": "...+120s", "signature": "hmac..." }

# Booking honours the lock
POST /v1/trips  { "quote_id": "q_9f2...", "signature": "hmac..." }
→ 201 trip created at locked fare | 410 quote expired → re-quote

# Internal: Surge read API (gRPC)
GetMultiplier(cell_id, product) → { multiplier, version, computed_at }
BatchGetMultipliers([cell_ids], product)

# Driver heatmap
GET /v1/surge/heatmap?city=sf&product=uberx&res=7   (ETag, Cache-Control: max-age=30)

# Ops controls
PUT /v1/surge/overrides { "city": "nyc", "cap": 1.0, "reason": "emergency", "until": "..." }
~~~

- Event ingestion is not an HTTP API to the surge system: apps already send location/quote events to their services, which publish to Kafka topics \`driver.location\`, \`rider.demand\`.
`,
      `
| Need | Choice | Why |
|---|---|---|
| Event ingest | **Kafka** | 1M+ msg/s, partition by cell for locality, replayable |
| Windowed aggregation | **Apache Flink** | Event-time windows, watermarks, exactly-once state with checkpoints |
| Current multiplier | **Redis** (cluster, replicas) | Sub-ms reads, small hot dataset, pub/sub for change push |
| Quote locks | **Redis** with TTL | 2-min ephemeral key, auto-expire |
| Config / caps / overrides | **Postgres** | Small, relational, audited, transactional edits |
| History + training data | **S3 Parquet** + Hive/Presto | Cheap columnar storage, offline analytics |
| Locked quotes for disputes | **Cassandra** | High write volume, time-series by rider, long retention |

A relational DB on the hot path would be wrong: 330k multiplier writes/s of ephemeral data with no joins.
`,
      `
~~~
# Redis: current multiplier (hash per city for batch reads)
HSET surge:{sf}:uberx  8828308281fffff  "1.6|v=88121|t=1735000000"
# Redis: price lock
SET quote:q_9f2  '{"rider":"r_123","fare":18.40,"mult":1.6,"cell":"8828..."}' EX 120

-- Postgres: surge_config
city_id PK, product, max_multiplier NUMERIC(3,2), min_multiplier, smoothing_alpha,
emergency_disabled BOOLEAN, updated_by, updated_at

-- Postgres: surge_override
id PK, city_id, cell_id NULL, cap NUMERIC, reason TEXT, starts_at, ends_at, created_by

-- Cassandra: quotes_by_rider  (PRIMARY KEY ((rider_id), created_at))
rider_id, created_at, quote_id, cell_id, product, fare, multiplier, multiplier_version

-- S3 Parquet: surge_history  partitioned by dt / city
cell_id, product, ts, demand, supply, raw_multiplier, final_multiplier, model_version
~~~

The \`{sf}\` hash tag keeps a city's cells in one Redis slot so the pricing job writes a city atomically with one pipeline.
`,
      `
1. **Producers:** Driver Location Service publishes \`driver.location\` (driver_id, lat, lng, status, ts). Quote/Request services publish \`rider.demand\`.
2. **Geo enrichment:** a lightweight Flink operator computes \`h3(lat,lng,8)\` and re-keys by (city, cell). Drivers are deduped per window (count distinct driver_id, last status wins).
3. **Aggregation (Flink):** sliding windows of 2 min sliding every 30s, event-time with 10s watermark. Outputs (cell, product, demand, supply, eta_p50).
4. **Pricing job:** per city every 30s — joins aggregates with neighbour cells (k-ring 1, weighted), calls the **pricing model** (served by a model server), applies **EWMA smoothing** (new = α·raw + (1-α)·old, α=0.3), rounds to 0.1, applies caps/overrides from config.
5. **Publish:** writes city hash to Redis, emits \`surge.updated\` to Kafka (versioned), and archives to S3.
6. **Fare Quote Service:** holds an in-process map refreshed by subscribing to \`surge.updated\`; on quote computes cell, reads multiplier, computes fare, stores lock in Redis, signs and returns.
7. **Heatmap Service:** renders per-city GeoJSON/tiles every 30s → CDN.
8. **Monitoring:** pipeline lag, % of cells at cap, multiplier distribution per city, anomaly alerts.
`,
      `
- **In-process cache in Fare Quote Service:** full multiplier map for the cities the instance serves (~a few MB per region), updated by push on \`surge.updated\`. Reads are a hash lookup, ~1µs.
- **Staleness guard:** each entry carries computed_at; if older than 5 min, decay toward 1.0x (\`m = 1 + (m-1)·e^(-age/τ)\`) so a stalled pipeline cannot keep a high surge forever.
- **Redis** is the source for cold starts and cache misses (new instance loads all its cities with one HGETALL per city).
- **Heatmap** is cached at CDN with 30s TTL and ETag; 5M drivers polling become a few thousand origin requests.
- **Quote lock** is not a cache: it is the authoritative short-lived record of a price promise.
`,
      `
- Riders and drivers hit the nearest region via **GeoDNS**; each city is homed to one region.
- L7 LB (Envoy) with least-request to stateless Fare Quote instances.
- **Kafka partitions keyed by cell** distribute ingest; Flink parallelism matches partitions so each task owns a set of cells (no shuffle needed after re-keying).
- **Pricing jobs are sharded by city**: big cities (NYC, São Paulo) get dedicated workers, small cities are bin-packed. Assignment via Flink keyBy(city) or a coordinator.
- Heatmap via CDN edges.
`,
      `
- **Topics:** \`driver.location\` (200 partitions, key = cell, 24h retention), \`rider.demand\` (50 partitions, key = cell), \`surge.updated\` (key = city, compacted so a new consumer gets latest per city), \`surge.audit\`.
- **Delivery semantics:** at-least-once from producers; Flink uses **checkpointed exactly-once state**, and counts distinct driver_id per window so duplicate pings do not inflate supply. Demand events carry event_id for dedupe within the window.
- **Late events:** watermark of 10s; later events are dropped from the live window (they would only affect a price that is already published) but still go to history.
- **Backpressure:** if Flink lags, consumer lag alert fires; pricing job uses the latest complete window and flags \`stale=true\`.
`,
      `
- **Geo sharding by H3 cell** for Kafka partitions and Flink state — hot cells (stadium after a game) can skew one partition, so key by \`(cell, hash(driver_id) % 4)\` for supply then merge (two-phase aggregation).
- **City as the unit of pricing work:** a city fits on one worker; cities are independent, so scale is linear.
- **Redis:** hash tag per city → cities spread across 16,384 slots.
- **Cassandra quotes:** partition by rider_id; Parquet history partitioned by date and city.
- Cities near region borders are still homed to one region to avoid split-brain pricing.
`,
      `
- **Kafka:** RF=3, min.insync.replicas=2 within a region; MirrorMaker 2 to a DR region for \`surge.updated\` and audit topics.
- **Flink:** checkpoints every 30s to S3; standby JobManager via ZooKeeper/K8s HA.
- **Redis:** primary + 2 replicas per shard; Quote Service reads from replicas (stale by milliseconds is fine).
- **Postgres config:** primary + sync replica; config is also cached in every service, so a DB outage only blocks edits.
- **Cassandra:** RF=3, LOCAL_QUORUM writes for quotes (needed for dispute lookups).
`,
      `
- **Surge heatmap** for driver apps: per-city GeoJSON or vector tiles generated every 30s, served from CDN with \`max-age=30\`, versioned URLs (\`/heatmap/sf/uberx/v88121.pbf\`).
- Static assets (map styles, icons) served from CDN.
- The quote path is **not** CDN-cacheable: it is per-rider, signed and locked.
- Rider-facing "prices are higher than usual" banners can be served from CDN per city.
`,
      `
- **Multiplier itself: eventually consistent.** Two riders in the same cell 5s apart may see 1.6x and 1.7x — acceptable, since every price is shown before booking.
- **Price lock: strongly consistent per quote.** The quote token is HMAC-signed and stored in Redis with TTL; booking verifies signature + TTL. Even if Redis loses the key, a valid unexpired signature is honoured (the token carries fare and expiry), so riders are never overcharged.
- **Versioned updates:** each city publish has a monotonically increasing version; consumers ignore older versions arriving out of order.
- **Config changes (caps, emergency disable)** must apply within seconds everywhere: pushed via \`surge.config\` topic, applied at the quote service as a final clamp so they take effect even if the pricing job is stale.
`,
      `
- **Fail open toward cheaper:** if the multiplier is missing or stale, quote at last-known decayed toward 1.0x. Quotes never fail because surge is down.
- Read path depends only on in-process memory; Redis and Kafka can be down briefly with no rider impact.
- Multi-AZ for every stateful component; each city's pipeline can be restarted from Kafka offsets + Flink checkpoint in < 2 min.
- Separate deployments per region, so a bad model rollout in one region does not affect others.
`,
      `
- **Flink task crash:** restart from checkpoint, replay Kafka from committed offsets; exactly-once state means no double counting.
- **Bad model output (e.g. 9x everywhere):** sanity checks in pricing job — clamp to city cap, reject a publish if > X% of cells change by > 1.0x in one tick, alert, keep previous version. Ops kill switch sets cap = 1.0.
- **Hot cell skew:** two-phase aggregation with salted keys.
- **Clock skew on phones:** use server receive time as event time for pings (phone clocks drift), or bound client ts within ±30s of server time.
- **Region failure:** cities fail over to DR region which has the latest \`surge.updated\` (compacted topic) and config; multiplier recomputation resumes in minutes; meanwhile decay toward 1.0x.
`,
      `
- **Horizontal:** Kafka partitions + Flink parallelism grow with pings; pricing workers grow with cities.
- **Adding products** (Eats delivery fees, XL) adds a dimension per cell but the same pipeline.
- **10x pings:** reduce resolution of supply counts (sample every 2nd ping per driver: a driver's cell rarely changes in 4s), or pre-aggregate on the Location Service before Kafka.
- **Model latency:** batch-score all cells of a city in one call (vectorised), ~5k cells per call in < 100ms.
`,
      `
- **Location ping volume** → dedupe per driver per window; only emit when driver changes cell or status (cuts 80%+).
- **Hot cells / events** (stadium) → salted two-phase aggregation.
- **Pricing model server** → batch per city, cache features, timeouts with fallback to a rule-based formula \`m = clamp(1 + k·(demand/supply - 1), 1, cap)\`.
- **Redis write fan-in** (330k/s) → one pipelined HSET per city per tick, not per cell.
- **Quote service cold start** → bulk load per city from Redis, readiness probe waits until loaded.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Geo cells | Square grid / geohash | **H3 hexagons** | H3: uniform neighbours, easy smoothing |
| Update cadence | Real-time per event | **Micro-batch every 30s** | 30s: stable prices, cheaper, hard to game |
| Semantics | At-least-once counts | **Exactly-once Flink state + distinct drivers** | Correct supply counts |
| Staleness | Fail quote | **Decay to 1.0x** | Riders never blocked, never overcharged |
| Lock | Recompute at booking | **Signed quote token + TTL** | Honour shown price, no DB read at booking |
| Neighbour blending | Sharp cell prices | **k-ring smoothing** | Avoid drivers gaming boundaries |
`,
    ),
    reference: {
      nodes: [
        { id: 'rider', label: 'Rider App', kind: 'client' },
        { id: 'driver', label: 'Driver App', kind: 'client' },
        { id: 'gw', label: 'API Gateway', kind: 'apigateway' },
        { id: 'loc', label: 'Driver Location Service', kind: 'microservice' },
        { id: 'quote', label: 'Fare Quote Service', kind: 'microservice' },
        { id: 'kafka', label: 'Kafka (driver.location, rider.demand)', kind: 'kafka' },
        { id: 'flink', label: 'Flink Aggregator (H3 windows)', kind: 'worker' },
        { id: 'pricing', label: 'Pricing Job (model + smoothing + caps)', kind: 'worker' },
        { id: 'redis', label: 'Redis (multipliers, quote locks)', kind: 'redis' },
        { id: 'config', label: 'Postgres (surge config, overrides)', kind: 'postgres' },
        { id: 'bus', label: 'surge.updated topic', kind: 'eventbus' },
        { id: 's3', label: 'S3 (surge history)', kind: 's3' },
        { id: 'cdn', label: 'CDN (surge heatmap)', kind: 'cdn' },
        { id: 'mon', label: 'Monitoring (lag, anomalies)', kind: 'monitoring' },
      ],
      edges: [
        { from: 'driver', to: 'gw', label: 'GPS pings' },
        { from: 'rider', to: 'gw', label: 'POST /quotes' },
        { from: 'gw', to: 'loc', label: 'location' },
        { from: 'gw', to: 'quote', label: 'quote' },
        { from: 'loc', to: 'kafka', label: 'publish' },
        { from: 'quote', to: 'kafka', label: 'demand event' },
        { from: 'kafka', to: 'flink', label: 'consume' },
        { from: 'flink', to: 'pricing', label: 'demand/supply per cell' },
        { from: 'config', to: 'pricing', label: 'caps' },
        { from: 'pricing', to: 'redis', label: 'HSET per city' },
        { from: 'pricing', to: 'bus', label: 'publish version' },
        { from: 'bus', to: 'quote', label: 'push update' },
        { from: 'quote', to: 'redis', label: 'quote lock' },
        { from: 'pricing', to: 's3', label: 'archive' },
        { from: 'pricing', to: 'cdn', label: 'heatmap tiles' },
        { from: 'driver', to: 'cdn', label: 'GET heatmap' },
        { from: 'flink', to: 'mon', label: 'lag metrics' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['multiplier', 'demand', 'supply', 'heatmap', 'price lock', 'cap', 'kill switch'] },
      { dimension: 'API design', keywords: ['post /v1/quotes', 'quote_id', 'signature', 'expires_at', 'getmultiplier', 'overrides'] },
      { dimension: 'Database design', keywords: ['redis', 'hset', 'ttl', 'postgres', 'cassandra', 'parquet', 'hash tag'] },
      { dimension: 'Scalability', keywords: ['h3', 'hexagon', 'cell', 'kafka', 'partition', 'flink', 'window'] },
      { dimension: 'Scalability', keywords: ['in-process', 'shard', 'city', 'two-phase aggregation', 'salted', 'batch'] },
      { dimension: 'Fault tolerance', keywords: ['checkpoint', 'decay', 'fallback', 'stale', 'replica', 'last-known'] },
      { dimension: 'Concurrency', keywords: ['exactly-once', 'at-least-once', 'dedupe', 'distinct', 'watermark', 'late events', 'version'] },
      { dimension: 'Trade-offs', keywords: ['eventual', 'smoothing', 'ewma', 'flicker', 'micro-batch', 'neighbour'] },
      { dimension: 'Communication', keywords: ['freshness', 'p99', 'out of scope', 'guardrails', 'audit'] },
    ],
    followUps: [
      'A concert of 60,000 people ends. Walk me through how surge rises in the stadium cell and its neighbours over the next 2 minutes.',
      'Drivers discover they can toggle offline to create artificial scarcity. How do you detect and mitigate that?',
      'How do you prevent price flicker when a rider refreshes the app twice in 10 seconds?',
      'Your Flink job has been down for 8 minutes. What do riders see, and what happens when it comes back?',
      'How would you A/B test a new pricing model safely in one city?',
      'A regulator asks: what was the multiplier at this street corner at 7:42pm last March, and why? How do you answer?',
      'How does the rider get charged exactly the quoted price if the trip takes a longer route?',
    ],
    whatIf: [
      'A city declares a state of emergency and surge must be disabled everywhere in that city within 30 seconds.',
      'The pricing model starts outputting 5x for every cell due to a bad feature deployment.',
      'Driver ping volume doubles overnight because a new app version pings every 2s instead of 4s.',
      'A Kafka partition holding the downtown cells falls 5 minutes behind while others are current.',
      'You must add a per-cell surge for Uber Eats delivery fees using restaurant prep times as supply.',
    ],
    next: ['uber-eta-location-sharing', 'ride-sharing'],
  },
  // ───────────────────────────────────────────── ETA + Location Sharing
  {
    slug: 'uber-eta-location-sharing',
    kind: 'HLD',
    title: 'Design an ETA Service and Location Sharing Between Driver and Rider',
    difficulty: 'Hard',
    tags: ['geo-indexing', 'real-time', 'websockets', 'graph-routing', 'pub-sub'],
    companies: ['Uber', 'Some FAANG'],
    summary: 'Stream a driver\'s live location to the rider every few seconds and compute accurate pickup/drop-off ETAs on a road graph with live traffic.',
    statement: `## Design an ETA Service and Live Location Sharing (Uber)

Once a rider is matched with a driver, the rider watches the car move on the map in real time and sees a countdown: **"Driver arrives in 4 min"**. During the trip, the ETA to drop-off updates continuously, and the rider can **share their trip** with friends via a link.

Design two cooperating systems:
1. **Location sharing:** the driver app sends GPS every **4 seconds**; the rider (and anyone with the share link) sees the car move smoothly with < 2s added delay.
2. **ETA service:** given (origin, destination, time), return a travel time in seconds using the **road graph** and **live traffic** derived from millions of drivers' GPS traces. The ETA service is also called by matching (to rank drivers), pricing and Eats, so it serves **~500k ETA requests/s** at peak.

**Scale:** 5M online drivers, 1.5M concurrent trips at peak, ~1.25M GPS pings/s, 3M map-watching sessions (rider + share viewers).

**Focus on:** the persistent connection/push layer, fan-out of a driver's location to its watchers, map-matching noisy GPS to roads, routing algorithms that answer in milliseconds (contraction hierarchies, precomputed partitions), live traffic updates, and ETA accuracy feedback.

**Out of scope:** matching logic, payments, turn-by-turn voice navigation UI.`,
    functional: [
      'Driver app uploads GPS (lat, lng, heading, speed, accuracy, ts) every 4s while online',
      'Rider sees assigned driver location update in near real time from match until drop-off',
      'Trip-share link lets up to 10 viewers per trip watch live location without logging in',
      'Compute ETA (seconds) and route polyline from origin to destination with live traffic',
      'Batch ETA API: one origin to many destinations (matching ranks 20 candidate drivers)',
      'ETA re-computed periodically during pickup and trip; push updates to rider',
      'Map-match raw GPS to road segments and derive per-segment live speeds',
      'Store trip GPS trace for fare calculation, disputes and model training',
    ],
    nonFunctional: [
      'Location push end-to-end latency < 2s p95 (ping received → rider screen)',
      'ETA API p99 < 50ms single, < 100ms for 1×20 batch; 500k req/s peak',
      'ETA accuracy: median absolute error < 10% of trip duration, tracked per city',
      'Live traffic freshness: segment speeds reflect last 2-5 minutes',
      'Location service availability 99.99%; tolerate dropped pings (mobile networks are lossy)',
      'Trip trace durability: no data loss once acknowledged (used for fares)',
    ],
    clarifyingQuestions: [
      { q: 'How often does the driver send location?', a: 'Every 4s while online; every 2s during an active trip is acceptable if battery allows. Pings are batched when the network is poor.' },
      { q: 'Who can see a driver\'s location?', a: 'Only the matched rider during pickup/trip, plus holders of a share link for that trip. Never before matching (privacy) beyond fuzzed "nearby cars" icons.' },
      { q: 'Is the ETA used only for display?', a: 'No. Matching, surge and Eats dispatch call it heavily, so it is a platform service with strict latency SLOs.' },
      { q: 'Do we build our own map?', a: 'Assume a road graph exists (from OSM + internal edits): ~100M directed edges globally. We own routing and traffic.' },
      { q: 'How accurate must ETA be?', a: 'Median error under ~10%; consistently underestimating is worse than overestimating for trust. Measured against actual arrival.' },
      { q: 'What about phones going through tunnels?', a: 'Client extrapolates (dead reckoning) and the server tolerates gaps up to ~30s before flagging stale.' },
    ],
    hints: [
      'Separate the two problems: pushing a moving dot to a few watchers, and computing travel time on a graph.',
      'For the push: riders should not poll. What long-lived connection lets the server push a message every 4s to millions of phones?',
      'A driver\'s ping lands on some server; the rider\'s WebSocket is on another. How does the ping find the watcher? Think pub/sub keyed by trip_id or driver_id.',
      'Raw GPS is noisy. Snap it to the road graph (map matching, e.g. HMM/Viterbi) before using it for traffic or display.',
      'Dijkstra over 100M edges is too slow per request. Look at Contraction Hierarchies or partition-based routing (CRP) with precomputed shortcuts, and per-segment weights you can update live.',
      'Graph ETA is biased. Add an ML correction layer trained on actual arrival times (features: route ETA, time of day, city, weather) and monitor error per city.',
    ],
    sections: sections(
      `
- **Location sharing:** ingest pings, store latest per driver, fan out to the rider and share-link viewers, persist trace.
- **ETA:** route + travel time with live traffic; single and batch APIs; ML correction.
- **Traffic pipeline:** map-match pings → segment speeds → update routing weights every ~1-2 min.
- **Privacy:** location visible only to authorised watchers; share links expire at trip end.
- **Out of scope:** matching, payments, navigation UI.
- **NFRs:** < 2s push latency, ETA p99 < 50ms at 500k/s, 99.99% availability, accurate within ~10%.
`,
      `
**Ping size:** driver_id 8B + lat/lng 16B + heading/speed/accuracy 6B + ts 8B + trip_id 8B ≈ **50 B** (protobuf), ~150 B with envelope.

~~~
Pings/day: 1.25M/s peak, ~500k/s avg × 86,400 ≈ 43B pings/day
Raw trace storage: 43B × 50 B ≈ 2.2 TB/day → ~800 TB/year (compress 4x → 200 TB in S3)
Latest-location store: 5M drivers × 100 B = 500 MB (Redis)
~~~

**Road graph:** 100M edges × ~40 B (from, to, length, base speed, flags) ≈ 4 GB; Contraction Hierarchies add ~1x shortcuts → **~8 GB per full graph**. Partitioned per region (e.g. North America ~2 GB) so a routing server holds its region in RAM.

**Live traffic:** 100M segments × 4 B speed = 400 MB per snapshot; only ~10-20M segments have live data.

**Connections:** 3M concurrent watcher WebSockets; at ~100k connections per gateway node → **~30 nodes** plus headroom → 50.
`,
      `
~~~
GPS ingest       : 1.25M pings/s peak (×150 B ≈ 190 MB/s)
Fan-out pushes   : 1.5M trips × (1 rider + ~0.3 share viewers) / 4s ≈ 500k pushes/s
ETA requests     : matching 20 candidates × 30k requests/s = 600k pairs/s (batched → ~30k calls/s)
                   + display refresh 1.5M trips / 30s = 50k/s
                   + Eats, pricing ≈ 100k/s       → ~500k ETA computations/s
Traffic updates  : map-matched segment speeds every 60s per city
~~~

**Per-routing-node throughput:** CH query ≈ 1 ms on one core → ~1,000 queries/s/core; 32-core node ≈ 30k/s → **~20 nodes** per busy region, ~60 globally with headroom. Batch 1×N via one-to-many CH (bucket method) costs ≈ 2-3 single queries for N=20.
`,
      `
~~~http
# Driver → Location Ingest (HTTP/2 or persistent socket; batched)
POST /v1/locations
{ "driver_id": "d_1", "trip_id": "t_9", "points": [
   {"lat": 37.77, "lng": -122.41, "heading": 90, "speed": 8.2, "acc": 5, "ts": 1735000000}] }
→ 202

# Rider subscribes (WebSocket)
WS /v1/trips/{trip_id}/live        (auth: rider token or share token)
← {"type":"loc","lat":..,"lng":..,"heading":..,"ts":..,"seq":812}
← {"type":"eta","pickup_eta_s": 240, "route": "<encoded polyline>"}

# Share link
POST /v1/trips/{trip_id}/share → { "url": "https://m.uber.com/s/abc123", "expires": "trip_end" }

# ETA (internal, gRPC)
GetEta(origin, destination, depart_at, vehicle_type) → { seconds, meters, polyline?, confidence }
GetEtaMatrix(origins[1..M], destinations[1..N]) → seconds[M][N]
~~~

- \`seq\` lets the client drop out-of-order messages; client interpolates between points for smooth animation.
- Share tokens are random 128-bit, scoped to trip_id, read-only, revoked at trip end.
`,
      `
| Need | Choice | Why |
|---|---|---|
| Latest driver location | **Redis** (GEOADD + hash) | In-memory, 1M+ writes/s across cluster, TTL for offline drivers |
| Fan-out to watchers | **Redis Pub/Sub** or Kafka → gateway | Low-latency topic per trip/gateway |
| Ping firehose | **Kafka** | Durable, replayable, feeds traffic + trace + surge |
| Trip GPS trace | **Cassandra** | Time-series, write-heavy, partition by trip |
| Long-term traces | **S3 Parquet** | Model training, cheap |
| Road graph + CH | **In-memory** in routing servers, built offline, stored in S3 | Microsecond edge access |
| Segment speeds | Redis / in-memory snapshot pushed to routers | Small, replaced every minute |
| Trip/share metadata | **MySQL/Postgres** | Relational, low volume |
`,
      `
~~~
# Redis latest location
HSET drv:d_1 lat 37.77 lng -122.41 heading 90 ts 1735000000 trip t_9   (EXPIRE 60)
GEOADD drivers:sf -122.41 37.77 d_1      # nearby-car queries

# Redis routing for fan-out: which gateway holds watchers of a trip
SADD watchers:t_9 gw-17 gw-42           (EXPIRE at trip end)

-- Cassandra trip_trace
PRIMARY KEY ((trip_id), ts)
trip_id, ts, lat, lng, speed, heading, accuracy, matched_segment_id

-- Postgres share_links
token CHAR(22) PK, trip_id, created_by, expires_at, revoked BOOLEAN

-- Traffic snapshot (binary, per region, versioned in S3)
segment_id UINT64 → speed_kmh UINT8, sample_count UINT16, updated_at
~~~
`,
      `
**Location sharing path**
1. Driver app → LB → **Location Ingest Service** (stateless). Validates, writes latest to Redis, publishes to Kafka \`driver.location\`.
2. If the driver is on a trip, ingest also publishes to the **trip channel** (Redis Pub/Sub \`trip:t_9\`).
3. **WebSocket Gateway** nodes hold rider/share-viewer connections; on connect they SUBSCRIBE to \`trip:t_9\` (only gateways with watchers subscribe). Message pushed to clients < 100ms after ingest.

**ETA path**
4. **ETA Service** (front) receives requests, resolves origin/destination to graph nodes (snap to nearest edge via an R-tree / S2 index), routes to the **Routing Engine** shard owning that region.
5. Routing Engine runs **Contraction Hierarchies** (or CRP) with customisable weights = segment travel time from the latest traffic snapshot.
6. **ML correction**: ETA = graph_eta × f(features) from a gradient-boosted model served in-process.

**Traffic pipeline**
7. Flink consumes \`driver.location\`, **map-matches** (HMM) each driver's trajectory, computes speeds per segment over a 5-min window, emits snapshot every 60s → routing engines hot-swap weights (CRP customisation takes ~1s per region).

**Trace**: a consumer writes trip pings to Cassandra for fare/distance and disputes.
`,
      `
- **Latest location** lives in Redis and is effectively a cache of the stream (TTL 60s marks offline).
- **ETA result cache:** key = (origin_cell_h3_res10, dest_cell_res10, 5-min time bucket, vehicle) with TTL 60s. Matching asks similar pairs repeatedly, hit rate ~30-40%.
- **Route polyline cache** per trip: recompute only if the driver deviates > 50m from route or every 30s.
- **Snapping index** (point → nearest edge) cached in-process in routing servers.
- Client-side: rider app interpolates between pings (dead reckoning along the route), so it looks smooth at 4s updates.
`,
      `
- **Ingest:** L4/L7 LB round robin — any node accepts any ping.
- **WebSocket gateways:** LB with long-lived connection support; distribute by least-connections; on deploy, drain gradually so clients reconnect with jitter.
- **Routing engines:** **partitioned by region**; ETA front-end routes by origin region (consistent mapping region → shard group); replicas within a group get least-request balancing.
- Cross-region trips (rare, long) go to a coarse continental graph instance.
`,
      `
- **Kafka \`driver.location\`**: key = driver_id (keeps a driver's pings ordered for map matching), 200 partitions, 24h retention. Consumers: traffic (Flink), trace writer, surge, fraud.
- **Redis Pub/Sub per trip** for the live push: fire-and-forget is fine because the next ping arrives in 4s; dropped messages self-heal.
- **Alternative**: route via Kafka to gateways (topic per gateway) if you need replay; adds ~50-100ms.
- **ETA update events**: \`trip.eta.updated\` published when pickup ETA changes by > 30s, consumed by notification service ("Your driver is arriving").
`,
      `
- **Redis latest-location:** shard by driver_id (hash slots). Geo index sharded by city (\`drivers:{sf}\`).
- **Pub/Sub:** Redis Cluster sharded pub/sub (SPUBLISH) by trip_id hash.
- **Routing graph:** partitioned by geographic region (metro areas with overlap boundaries), each partition replicated N times.
- **Cassandra trace:** partition key trip_id → even spread; time-bucketed tables for TTL.
- **Kafka:** partitions by driver_id; Flink map-matching keyed by driver_id, traffic aggregation re-keyed by segment_id.
`,
      `
- **Redis:** primary + replica per shard; losing latest location is harmless (next ping in 4s refills it).
- **Kafka:** RF=3, acks=all for the trace path (fare depends on it); traffic consumers tolerate loss.
- **Cassandra:** RF=3 with LOCAL_QUORUM; multi-region async replication for DR.
- **Routing engines:** stateless replicas loading graph + CH from S3 at boot (~1 min); traffic snapshots pushed to all replicas.
- **Driver app buffer:** the client stores unacknowledged pings locally and uploads in a batch after reconnect, so the trace stays complete.
`,
      `
- **Map tiles** (vector tiles, styles, sprites) served from CDN — the largest bandwidth by far, cached on device too.
- **Share link landing page** (web) is static, served from CDN; the live data comes over the WebSocket.
- Live location and ETAs are **not** CDN-cacheable (per-trip, private, changes every 4s).
- Precomputed graph files distributed to routing nodes via S3 + internal CDN/peer copy.
`,
      `
- **Location stream:** eventually consistent and lossy by design; each message has \`seq\`/ts so clients ignore stale ones. Latest-write-wins in Redis using ts comparison (Lua script: only set if ts newer).
- **ETA:** best-effort; consumers tolerate small differences between replicas using different traffic snapshot versions (version included in response for debugging).
- **Trip trace:** must be complete for fare calc → at-least-once ingest with dedupe on (trip_id, ts) primary key — Cassandra upserts are idempotent.
- **Authorisation:** watcher set is checked at subscribe time against trip state; on trip end, server sends \`ended\` and closes sockets, share token revoked.
`,
      `
- Push path has three hops (ingest → Redis Pub/Sub → gateway); each is horizontally redundant.
- If WebSocket fails (corporate networks), fall back to **long-poll / 4s polling** of \`GET /trips/{id}/location\`.
- If ETA service is degraded, return **cached** or a **haversine × city speed factor** estimate flagged low-confidence — matching still works.
- Routing engines in multiple AZs; region failover via GeoDNS.
`,
      `
- **Gateway node dies:** its ~100k clients reconnect with exponential backoff + jitter to other nodes, resubscribe; on reconnect the server sends the latest location from Redis immediately.
- **Pings lost:** client interpolates; after 30s of silence show "updating location" state.
- **GPS jumps (multipath in downtown canyons):** map matching rejects impossible transitions (speed > 200 km/h); display uses matched position.
- **Traffic pipeline stalls:** routers keep the last snapshot, then fall back to historical speed profiles (by segment × hour-of-week).
- **Bad graph build:** canary new graph in one replica, compare ETA error vs production before full rollout; keep previous version for instant rollback.
`,
      `
- **Ingest** scales horizontally; Kafka partitions grow with drivers.
- **Fan-out** is small per trip (1-10 watchers), so the cost is connections, not fan-out — scale gateways linearly.
- **ETA** scales by adding routing replicas per region; batch APIs and caching keep matching costs bounded.
- **Graph size growth** handled by finer regional partitions; CH preprocessing (~minutes per region) runs offline nightly; live traffic uses customisable CH / CRP so we do not re-preprocess on weight changes.
`,
      `
- **Dijkstra latency** on 100M edges (seconds) → CH/CRP gives ~1ms.
- **Matching batch calls** (20 candidates) → one-to-many CH.
- **Redis write rate** of 1.25M/s → cluster of ~20 shards; or only write latest when moved > 10m.
- **Map matching CPU** in Flink → process only on-trip and recently-active drivers at full rate; sample others.
- **Thundering herd reconnects** after gateway restart → jittered backoff, connection rate limits per node.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Push transport | Client polling every 4s | **WebSocket + pub/sub** | WebSocket: lower latency, fewer requests; polling as fallback |
| Fan-out bus | Kafka (durable) | **Redis Pub/Sub** (ephemeral) | Redis: lowest latency; next ping heals loss |
| Routing | A*/Dijkstra | **Contraction Hierarchies / CRP** | CH: ms queries; CRP for fast weight updates |
| ETA | Pure graph | **Graph + ML correction** | Better accuracy, measurable |
| Update cadence | 1s pings | **4s + client interpolation** | Battery and cost vs smoothness |
| Trace semantics | Lossy | **At-least-once + idempotent upsert** | Fares need completeness |
`,
    ),
    reference: {
      nodes: [
        { id: 'driver', label: 'Driver App', kind: 'client' },
        { id: 'rider', label: 'Rider App / Share Viewer', kind: 'client' },
        { id: 'lb', label: 'Load Balancer', kind: 'loadbalancer' },
        { id: 'ingest', label: 'Location Ingest Service', kind: 'microservice' },
        { id: 'redis', label: 'Redis (latest location, trip pub/sub)', kind: 'redis' },
        { id: 'ws', label: 'WebSocket Gateway', kind: 'webserver' },
        { id: 'kafka', label: 'Kafka (driver.location)', kind: 'kafka' },
        { id: 'traffic', label: 'Traffic Pipeline (Flink map matching)', kind: 'worker' },
        { id: 'eta', label: 'ETA Service', kind: 'microservice' },
        { id: 'router', label: 'Routing Engine (Contraction Hierarchies)', kind: 'appserver' },
        { id: 'trace', label: 'Cassandra (trip trace)', kind: 'cassandra' },
        { id: 's3', label: 'S3 (road graph, traces)', kind: 's3' },
        { id: 'cdn', label: 'CDN (map tiles)', kind: 'cdn' },
        { id: 'notif', label: 'Notification Service', kind: 'notification' },
      ],
      edges: [
        { from: 'driver', to: 'lb', label: 'GPS every 4s' },
        { from: 'lb', to: 'ingest', label: 'POST /locations' },
        { from: 'ingest', to: 'redis', label: 'latest + publish trip' },
        { from: 'ingest', to: 'kafka', label: 'publish' },
        { from: 'redis', to: 'ws', label: 'subscribe trip' },
        { from: 'ws', to: 'rider', label: 'push location/eta' },
        { from: 'kafka', to: 'traffic', label: 'consume' },
        { from: 'traffic', to: 'router', label: 'segment speeds' },
        { from: 'kafka', to: 'trace', label: 'trace writer' },
        { from: 'eta', to: 'router', label: 'route query' },
        { from: 'ws', to: 'eta', label: 'refresh eta' },
        { from: 's3', to: 'router', label: 'load graph' },
        { from: 'rider', to: 'cdn', label: 'map tiles' },
        { from: 'eta', to: 'notif', label: 'arriving soon' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['gps', 'every 4s', 'share link', 'eta', 'polyline', 'trace'] },
      { dimension: 'API design', keywords: ['post /v1/locations', 'websocket', 'geteta', 'getetamatrix', 'seq', 'share token'] },
      { dimension: 'Database design', keywords: ['redis', 'geoadd', 'cassandra', 'trip_id', 'traffic snapshot', 'road graph'] },
      { dimension: 'Scalability', keywords: ['pub/sub', 'gateway', 'fan-out', 'kafka', 'partition', 'driver_id'] },
      { dimension: 'Scalability', keywords: ['contraction hierarchies', 'crp', 'dijkstra', 'region', 'one-to-many', 'cache'] },
      { dimension: 'Fault tolerance', keywords: ['reconnect', 'backoff', 'jitter', 'fallback', 'historical speed', 'interpolat'] },
      { dimension: 'Concurrency', keywords: ['out-of-order', 'ts', 'idempotent', 'at-least-once', 'latest-write-wins', 'version'] },
      { dimension: 'Trade-offs', keywords: ['polling', 'map matching', 'ml correction', 'battery', 'lossy', 'accuracy'] },
      { dimension: 'Communication', keywords: ['p99', 'latency', 'privacy', 'out of scope', 'median'] },
    ],
    followUps: [
      'How does a ping received on ingest node A reach a rider whose WebSocket is on gateway node B?',
      'Why not run Dijkstra per request? Quantify it and explain how Contraction Hierarchies help.',
      'Traffic changes every minute. How do you update routing weights without re-running CH preprocessing?',
      'Your ETAs in Mumbai are 25% too optimistic every evening. How do you detect and fix that?',
      'How do you keep the driver\'s phone battery from dying with 4s GPS + always-on socket?',
      'A share-link URL leaks on social media. What protects the rider?',
      'How would you support 100 viewers watching one delivery (e.g. a group order)?',
    ],
    whatIf: [
      'A WebSocket gateway cluster in one AZ crashes, disconnecting 1M riders at once.',
      'The traffic pipeline is down for an hour during rush hour.',
      'A major bridge closes; the road graph must reflect it within 5 minutes.',
      'Matching triples its ETA request volume after a product change to evaluate 60 candidates per request.',
      'Drivers in a tunnel-heavy city produce 40% of pings with accuracy worse than 100m.',
    ],
    next: ['uber-find-rider-dispatch', 'uber-surge-pricing'],
  },
  // ───────────────────────────────────────────── Find a Rider / Dispatch
  {
    slug: 'uber-find-rider-dispatch',
    kind: 'HLD',
    title: 'Find a Rider for Uber or Uber Eats',
    difficulty: 'Hard',
    tags: ['geo-indexing', 'matching', 'concurrency', 'real-time', 'distributed-locking'],
    companies: ['Facebook', 'Uber', 'Google', 'Microsoft'],
    summary: 'Match a ride or delivery request to the best nearby available driver within seconds, with offer/accept timeouts and no double assignment.',
    statement: `## Design Dispatch: Find a Driver for an Uber Ride (or a Courier for Uber Eats)

A rider taps **Request**. Within a few seconds the system must find the best available driver nearby, **offer** the trip to that driver, wait up to **15 seconds** for acceptance, and on decline/timeout move on to the next candidate. For Uber Eats, the same engine dispatches couriers to restaurants, timed so the courier arrives as the food is ready.

**Scale:** 5M online drivers globally, peak **30,000 ride requests/s** (plus 15,000 Eats orders/s at dinner peak), drivers send location every 4s. A busy downtown cell can have 2,000 drivers and 500 requests per minute.

Design:
- A **geo index** of available drivers (geohash / Google S2 / Uber H3) that supports "k nearest available drivers within 3 km" in a few ms.
- **Candidate selection & ranking:** filter by product (UberX/XL/Pool/courier vehicle), state, rating, then rank by **ETA** (not straight-line distance), acceptance likelihood and fairness.
- **Offer/accept protocol** with timeouts, retries and push notifications.
- **Correctness:** a driver must **never be assigned two trips at once**, and a request must never be assigned to two drivers, even with concurrent matchers.
- **Batch matching** (optimise globally over a window of 2s rather than greedy first-come) — discuss the trade-off.

**Out of scope:** pricing, payments, navigation, the ETA engine internals (treat as an API).`,
    functional: [
      'Track availability state per driver (offline, open, offered, en_route, on_trip) with latest location',
      'Rider creates a ride request (pickup, dropoff, product); returns request_id immediately',
      'Find k nearest available drivers of the right product within an expanding radius',
      'Rank candidates by ETA to pickup, acceptance rate, and fairness/idle time',
      'Offer the trip to one driver at a time (or a small parallel set) with 15s accept timeout',
      'On accept: atomically assign driver to request; notify rider with driver details and ETA',
      'On decline/timeout: offer next candidate; after N failures or 2 min, tell rider no drivers available',
      'Eats: dispatch courier timed to food-ready time; support stacking two orders on one courier',
      'Rider can cancel; driver can cancel after accept → request re-enters matching',
    ],
    nonFunctional: [
      'Time-to-first-offer p95 < 2s after request',
      'Geo query (k-nearest available) p99 < 20ms',
      'Zero double assignment: a driver holds at most one active offer/assignment; enforced atomically',
      'Matching availability 99.99% per city; degrade to simpler matching rather than fail',
      'Handle 45k requests/s and 1.25M location updates/s at global peak',
      'Driver state changes visible to the matcher within ~1s',
    ],
    clarifyingQuestions: [
      { q: 'Do we offer to one driver at a time or many?', a: 'One at a time for rides (driver experience, no wasted declines). For hard-to-fill requests, offer to up to 3 in parallel; first accept wins, others get "offer withdrawn".' },
      { q: 'What does "best" driver mean?', a: 'Lowest ETA to pickup via road network, with tie-breaks on acceptance rate and idle time (fairness). Not straight-line distance — a driver across a river is far.' },
      { q: 'Can a driver on a trip be considered?', a: 'Yes, for "forward dispatch": a driver finishing a trip within 2 min near the pickup can be offered the next request.' },
      { q: 'How long does a driver have to accept?', a: '15 seconds; no response counts as a decline and lowers acceptance rate.' },
      { q: 'How is Eats different?', a: 'Dispatch is timed: offer the courier so they arrive when food is ready (prep time estimate), and a courier may batch 2 orders from the same restaurant.' },
      { q: 'What if no drivers within range?', a: 'Expand radius in steps (1 km → 3 km → 6 km) for up to 2 minutes, then return "no drivers available".' },
    ],
    hints: [
      'Two hard parts: finding nearby available drivers quickly, and making sure the same driver is never given two trips.',
      'Index drivers by location. Compare geohash prefixes, S2 cells and H3 hexagons — how do you query "within 3 km" with neighbours, and how do you keep the index fresh with 1M updates/s?',
      'Straight-line nearest is a weak proxy. Take the top ~20 by distance, then call the ETA service in a batch to rank by road ETA.',
      'Shard the problem by city/region so one matcher process owns a region\'s state; this avoids cross-node coordination for most decisions.',
      'Make the offer atomic: compare-and-set the driver\'s state from open → offered(request_id) with a TTL (Redis SET NX PX or a Lua script). If it fails, someone else got the driver; pick the next one.',
      'Model the request as a state machine (searching → offered → accepted → en_route) with timeouts driven by a delay queue, and make every transition idempotent with a version check.',
    ],
    sections: sections(
      `
- **Supply tracking:** driver state machine + latest location, fed by location pings and app actions.
- **Demand:** ride request / Eats order with pickup, product, constraints.
- **Matching:** candidate search (geo index) → filter → rank by ETA → offer → accept/timeout loop.
- **Guarantees:** one driver ↔ one active request; one request ↔ one driver.
- **Eats specifics:** timed dispatch to food-ready time, order batching.
- **Out of scope:** pricing, payments, ETA engine internals.
- **NFRs:** first offer < 2s, geo query < 20ms, 99.99% availability, no double assignment.
`,
      `
**Driver state:** driver_id 8B, lat/lng 16B, cell 8B, state 1B, product mask 2B, offer_id 8B, version 8B, ts 8B ≈ **64 B** → 5M drivers ≈ **320 MB** in memory. Easily held per region.

**Geo index:** H3 res 9 (~0.1 km²) cell → set of driver_ids. Overhead ~2x → ~1 GB globally, sharded by city.

**Requests:** 45k/s peak × 1 KB record ≈ 45 MB/s into storage; ~1.5B requests/month → ~1.5 TB/month in the trips DB (with indexes ~3 TB).

**Offers:** avg 1.5 offers per request → ~70k offers/s peak, each a push notification + a timer.

**Match log for ML (features of every candidate considered):** 45k/s × 20 candidates × 200 B ≈ 180 MB/s → Kafka → S3 (~15 TB/day, compressed ~3 TB).
`,
      `
~~~
Location updates : 5M / 4s                 = 1.25M/s (index updates only when cell changes: ~15% → ~190k/s)
Requests         : rides 30k/s + Eats 15k/s = 45k/s peak
Geo queries      : 45k × ~1.3 (radius expansion) ≈ 60k/s
ETA calls        : 60k/s batched (1 × 20) → 1.2M origin-destination pairs/s
Offers           : ~70k/s; accept/decline responses ~70k/s
State transitions: ~300k/s (offer, accept, arrive, start, end, timeouts)
~~~

**Per-city skew:** the biggest cities hold ~5% of global traffic → ~2k requests/s in one city, which one well-sized matcher (plus a hot standby) can handle in memory. Smaller cities are bin-packed many per node.
`,
      `
~~~http
# Rider
POST /v1/ride-requests
Idempotency-Key: <uuid>
{ "rider_id": "r_1", "pickup": {...}, "dropoff": {...}, "product": "uberx", "quote_id": "q_9" }
→ 202 { "request_id": "rq_77", "status": "searching" }
GET  /v1/ride-requests/rq_77          → { status, driver?, eta_s? }  (also pushed via WebSocket)
POST /v1/ride-requests/rq_77/cancel

# Driver
PUT  /v1/drivers/me/status   { "status": "open" | "offline" }
POST /v1/offers/{offer_id}/accept     → 200 assigned | 409 offer expired/withdrawn
POST /v1/offers/{offer_id}/decline

# Push to driver (persistent socket / APNs/FCM fallback)
{ "type": "offer", "offer_id": "of_5", "request_id": "rq_77", "pickup": {...},
  "pickup_eta_s": 180, "expires_at": "+15s" }

# Internal
FindCandidates(city, lat, lng, product, radius_m, k) → [driver_id, distance_m]
GetEtaMatrix([driver locations], [pickup]) → seconds[]
~~~
`,
      `
| Need | Choice | Why |
|---|---|---|
| Driver state + geo index | **In-memory per city in matcher**, backed by **Redis** | Sub-ms reads, CAS via Lua, TTLs for offers |
| Atomic offer lock | **Redis** \`SET driver_lock:d NX PX 15000\` / Lua | Single-key atomicity, auto-expire on timeout |
| Ride requests / trips | **MySQL (sharded, e.g. Vitess) or Postgres** | Transactions, state machine with version column, durable |
| Events | **Kafka** | State changes fan out to notifications, analytics, ML |
| Offer timeouts | **Delay queue** (Redis sorted set / timer wheel) | Fire at expires_at |
| Match logs | **S3** via Kafka | Training ranking models |

Why not query PostGIS per request? It works at small scale, but 190k location updates/s + 60k geo queries/s on one table is too much write churn; an in-memory index rebuilt from the stream is cheaper and faster.
`,
      `
~~~
# Redis / in-memory driver state
HSET drv:d_1 state open lat 37.77 lng -122.41 cell 8928308280fffff products 3 ver 1042 ts ...
SADD cell:{sf}:8928308280fffff:open d_1 d_7 d_9        # available drivers per cell

# Atomic offer (Lua): only if driver open and version matches
if redis.call('HGET', KEYS[1], 'state') == 'open' and HGET ver == ARGV[1] then
   HSET state offered offer rq_77 ver+1;  SREM cell set;  SET offer:of_5 ... PX 15000
   return 1 else return 0 end

-- MySQL ride_request (shard key: city_id)
request_id PK, city_id, rider_id, status ENUM('searching','offered','accepted',
  'en_route','on_trip','completed','cancelled','unfulfilled'),
driver_id NULL, product, pickup_lat, pickup_lng, created_at, version INT

-- offer
offer_id PK, request_id, driver_id, sent_at, expires_at,
outcome ENUM('pending','accepted','declined','timeout','withdrawn')
UNIQUE (request_id, driver_id)

-- Invariant index: one active request per driver
active_assignment(driver_id PK, request_id)   -- insert fails if driver already active
~~~
`,
      `
1. **Location pings** → Location Service → Kafka \`driver.location\` → **Supply Indexer** per city updates driver lat/lng and moves the driver between H3 cell sets when the cell changes.
2. **Request** → API Gateway → **Request Service** writes ride_request (status=searching) and enqueues to the city's **Matcher** (Kafka \`ride.requests\`, key = city).
3. **Matcher (per city, single-writer leader)**:
   - **Candidate search:** H3 k-ring around pickup (k=1 → 2 → 3), collect open drivers with product match, cap at ~50 by haversine distance.
   - **Rank:** batch ETA call for top 20; score = ETA + penalties (low acceptance, long recent idle as fairness bonus), optionally an ML acceptance-probability model.
   - **Batching (optional):** collect requests over a 2s window and solve an assignment problem (Hungarian / min-cost flow) to minimise total ETA across requests in the area.
4. **Offer:** atomic CAS on driver state open → offered(request_id) with 15s TTL; push offer via **Driver Gateway** (persistent socket) with FCM/APNs fallback; schedule a timeout in the delay queue.
5. **Accept:** Offer Service validates offer still pending (CAS offered(rq_77) → en_route), sets ride_request.status=accepted with version check, inserts active_assignment, publishes \`ride.accepted\` → rider notified.
6. **Decline/timeout:** CAS offered → open, return driver to cell set, matcher picks the next candidate.
`,
      `
- **Driver state is held in matcher memory** per city (the authoritative hot copy), with Redis as a replicated backup for failover — no cache-aside here; the matcher is the writer.
- **Candidate ETA cache:** (driver_cell_res10, pickup_cell_res10, 1-min bucket) → seconds, TTL 60s. Busy areas see hit rates > 50%.
- **Rider/driver profile cache** (rating, vehicle, product eligibility) in local LRU with 5-min TTL, invalidated on change events.
- **Do not cache availability across processes** — stale "open" is exactly how double assignment happens; CAS on the authoritative record always.
`,
      `
- **Requests are routed by city** to the matcher owning that city: a consistent mapping city → matcher shard, held in a coordination service (ZooKeeper/etcd); the gateway looks it up and forwards.
- **Driver gateways** (persistent connections) balanced by least-connections; driver_id → gateway mapping stored in Redis so offer pushes find the right socket.
- **Stateless request/offer services** behind round-robin L7 LBs.
- Large metros can be split into sub-regions with overlapping boundaries; requests near borders query both.
`,
      `
- **\`ride.requests\`** keyed by city → ordered per city, consumed by the city's matcher.
- **\`driver.location\`** keyed by driver_id → indexer re-keys by city.
- **\`ride.events\`** (offered, accepted, cancelled, completed) → notifications, ETA updates, analytics, fraud.
- **Delay queue** for offer timeouts and radius expansion: Redis ZSET (score = expires_at) polled every 100ms by the matcher, or an in-memory hashed timer wheel with Redis backup.
- **Outbox pattern** for DB + Kafka consistency: ride_request state change and its event are written in one DB transaction (outbox table) and relayed to Kafka by a CDC process (Debezium).
`,
      `
- **By city / geo region**: drivers, requests and matching for a city live on one shard → no distributed transaction for an offer.
- **Within a mega-city**: split into zones by H3 res 5/6 parents; a request queries its zone plus neighbouring zones (read-only), but offers are always CAS on the driver's home shard.
- **MySQL** sharded by city_id (Vitess); rider history via a secondary index table keyed by rider_id.
- **Redis** keys use \`{city}\` hash tags so all of a city's driver keys and cell sets are in one slot set → Lua scripts touching driver + cell set are atomic.
`,
      `
- **Matcher:** leader + hot standby per city shard; standby tails the same Kafka topics and the Redis state, takes over via leader election (etcd lease, 5s).
- **Redis:** primary + replica with AOF every second; on failover a few seconds of driver state may roll back → re-derived from the next pings (4s) and from DB for assigned drivers.
- **MySQL:** semi-sync replication, one sync replica per shard; assignments are the durable source of truth.
- **Kafka:** RF=3, acks=all for requests and ride events.
`,
      `
- Not on the matching path — everything is dynamic and per-user.
- CDN serves driver/rider app static assets, map tiles, vehicle images and driver profile photos (shown in the "your driver is coming" card).
- Map tiles for the driver offer screen are prefetched for the driver's area to make the offer card render instantly.
- Static config (product definitions, city boundaries as GeoJSON) is distributed via CDN-backed config bundles.
`,
      `
- **Strong consistency where it matters:** driver assignment uses an atomic CAS (single-key Lua in Redis, single-writer matcher per city) plus a **unique constraint** on active_assignment(driver_id) in MySQL as the final guard.
- **Request state machine** uses optimistic concurrency: \`UPDATE ride_request SET status='accepted', driver_id=?, version=version+1 WHERE request_id=? AND status='offered' AND version=?\`. Zero rows → conflict (rider cancelled or offer expired) → return 409 to driver.
- **Race: accept arrives at 15.2s** after timeout fired: timeout CAS already moved offer → timeout; accept CAS fails → driver sees "offer expired". One of them wins, never both.
- **Location** is eventually consistent; a few seconds stale is fine because ETA re-check happens at offer time.
- **Idempotency:** request creation keyed by Idempotency-Key; accept/decline keyed by offer_id.
`,
      `
- Per-city isolation: a failing city shard does not affect others.
- If ETA service is slow (> 50ms), fall back to haversine × city speed factor for ranking — slightly worse matches but no outage.
- If push fails, deliver offer over the persistent socket; if the driver is unreachable, treat as timeout quickly (5s) rather than waiting 15s.
- Multi-AZ for matchers, Redis, MySQL; region failover moves city ownership to DR region using replicated state.
`,
      `
- **Matcher crash mid-offer:** the offer lock has a 15s TTL so the driver frees automatically; the standby replays pending requests from Kafka/DB (status=searching/offered) and resumes.
- **Duplicate request events:** request_id dedupe in matcher; offers keyed UNIQUE(request_id, driver_id).
- **Driver app offline after accept:** driver location goes stale > 60s → alert rider, auto-reassign after 2 min with driver penalty.
- **Split brain (two matchers think they own a city):** fencing token (etcd lease revision) attached to every Redis CAS/DB write; writes with an old token are rejected.
- **Hot cell (concert exit):** many requests, few drivers → radius expansion + batch matching avoids greedy waste; queue requests rather than failing.
`,
      `
- Scale **horizontally by cities**: add matcher nodes, rebalance city ownership.
- Within a mega-city, **sub-zone sharding** with border overlap.
- **Batch matching** windows (2s) cut ETA calls per request and improve global efficiency as density grows.
- Location index updates only on **cell change** (15% of pings).
- Eats adds a separate courier pool and a "dispatch scheduler" that delays offers until \`food_ready - courier_eta\`, reusing the same geo index and CAS.
`,
      `
- **ETA calls** (1.2M pairs/s) → prefilter by haversine, batch matrix calls, cache by cell pairs.
- **Single-writer matcher per city** is a throughput ceiling (~5-10k decisions/s per process) → split mega-cities into zones.
- **Push latency to drivers** → persistent socket first, mobile push as fallback.
- **Redis Lua on a hot city slot** → shard city keys into zones with zone hash tags.
- **Declines cascade** (each costs 15s) → parallel offers for hard requests, better acceptance prediction, shorter timeout for drivers with a history of ignoring.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Geo index | Geohash (prefix, square cells) | **H3 / S2** | H3: uniform neighbours; S2 good for covering arbitrary regions |
| Ranking | Straight-line distance | **Road ETA** | ETA, using batch calls + cache |
| Matching | Greedy per request | **Batch window (2s) + assignment** | Batch in dense areas; greedy when sparse for latency |
| Offers | Broadcast to many | **One at a time (parallel for hard)** | Better driver UX; less wasted work |
| Locking | Distributed lock service | **Single-writer per city + CAS + DB unique constraint** | Simpler, faster, fenced |
| State store | DB per update | **In-memory + Redis, DB for assignments** | Hot path in memory, durable where needed |
`,
    ),
    reference: {
      nodes: [
        { id: 'rider', label: 'Rider App', kind: 'client' },
        { id: 'driver', label: 'Driver App', kind: 'client' },
        { id: 'gw', label: 'API Gateway', kind: 'apigateway' },
        { id: 'req', label: 'Request Service', kind: 'microservice' },
        { id: 'loc', label: 'Location Service', kind: 'microservice' },
        { id: 'kafka', label: 'Kafka (ride.requests, driver.location)', kind: 'kafka' },
        { id: 'matcher', label: 'Matcher (per city, H3 geo index)', kind: 'worker' },
        { id: 'redis', label: 'Redis (driver state, offer locks)', kind: 'redis' },
        { id: 'eta', label: 'ETA Service', kind: 'microservice' },
        { id: 'offer', label: 'Offer Service', kind: 'microservice' },
        { id: 'dgw', label: 'Driver Gateway (persistent socket)', kind: 'webserver' },
        { id: 'db', label: 'MySQL (ride_request, offers, assignments)', kind: 'mysql' },
        { id: 'notif', label: 'Notification Service (APNs/FCM)', kind: 'notification' },
        { id: 'delay', label: 'Delay Queue (offer timeouts)', kind: 'queue' },
      ],
      edges: [
        { from: 'rider', to: 'gw', label: 'POST /ride-requests' },
        { from: 'driver', to: 'gw', label: 'location, status' },
        { from: 'gw', to: 'req', label: 'create request' },
        { from: 'gw', to: 'loc', label: 'pings' },
        { from: 'req', to: 'db', label: 'insert searching' },
        { from: 'req', to: 'kafka', label: 'enqueue by city' },
        { from: 'loc', to: 'kafka', label: 'publish' },
        { from: 'kafka', to: 'matcher', label: 'consume' },
        { from: 'matcher', to: 'eta', label: 'batch ETA' },
        { from: 'matcher', to: 'redis', label: 'CAS open→offered' },
        { from: 'matcher', to: 'offer', label: 'send offer' },
        { from: 'offer', to: 'dgw', label: 'push offer' },
        { from: 'dgw', to: 'driver', label: 'offer card' },
        { from: 'offer', to: 'delay', label: 'schedule timeout' },
        { from: 'offer', to: 'db', label: 'accept (version check)' },
        { from: 'offer', to: 'notif', label: 'rider: driver assigned' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['offer', 'accept', 'timeout', 'decline', 'radius', 'eats', 'cancel'] },
      { dimension: 'API design', keywords: ['post /v1/ride-requests', 'idempotency', '/accept', '409', 'findcandidates', 'request_id'] },
      { dimension: 'Database design', keywords: ['state', 'version', 'unique', 'active_assignment', 'mysql', 'redis'] },
      { dimension: 'Scalability', keywords: ['h3', 's2', 'geohash', 'k-ring', 'cell', 'geo index'] },
      { dimension: 'Scalability', keywords: ['city', 'shard', 'zone', 'batch', 'eta', 'matcher'] },
      { dimension: 'Fault tolerance', keywords: ['standby', 'leader election', 'ttl', 'fencing token', 'fallback', 'replay'] },
      { dimension: 'Concurrency', keywords: ['double assignment', 'cas', 'compare-and-set', 'lua', 'optimistic', 'single-writer', 'race'] },
      { dimension: 'Trade-offs', keywords: ['greedy', 'batch matching', 'hungarian', 'one at a time', 'parallel offers', 'straight-line'] },
      { dimension: 'Communication', keywords: ['state machine', 'p95', 'out of scope', 'invariant', 'fairness'] },
    ],
    followUps: [
      'Two matchers concurrently pick the same driver for different requests. Walk me through exactly what prevents a double assignment.',
      'The driver taps Accept at 14.9s and the timeout fires at 15.0s. What happens?',
      'Compare geohash, S2 and H3 for this problem. Which would you pick and why?',
      'When does batch matching beat greedy matching? What is the latency cost?',
      'How do you dispatch Eats couriers so they do not wait 15 minutes at the restaurant?',
      'How would you split New York across multiple matcher shards without losing match quality at borders?',
      'How do you ensure fairness so the same drivers do not get all the trips?',
    ],
    whatIf: [
      'The ETA service has a 2-second outage at dinner peak.',
      'The matcher leader for London crashes while 300 offers are pending.',
      'A stadium releases 50,000 people; 3,000 requests arrive in 5 minutes in two cells with 200 drivers.',
      'Redis failover loses the last 2 seconds of driver state writes.',
      'Product asks to offer every request to 5 drivers simultaneously to cut wait time.',
    ],
    next: ['uber-eta-location-sharing', 'ride-sharing'],
  },
  // ───────────────────────────────────────────── Hotel Booking
  {
    slug: 'hld-hotel-booking',
    kind: 'HLD',
    title: 'Design a Hotel Booking System: Room Availability, Reservation, Booking',
    difficulty: 'Medium',
    tags: ['inventory', 'concurrency', 'transactions', 'idempotency', 'search'],
    companies: ['Amazon', 'Square', 'Booking.com'],
    summary: 'Search hotel availability across dates and book a room type without overselling, with holds, payments, idempotency and an overbooking policy.',
    statement: `## Design a Hotel Booking System (Booking.com / Expedia)

Guests search for hotels in a city for a date range, see prices and availability per **room type**, pick a room, enter guest details, pay, and receive a confirmation. Hotels manage their inventory and rates in an extranet; some hotels also sell through other channels (channel managers), so availability changes from outside your system too.

**Scale:** 1.5M properties, 30M room-type × night inventory rows per year ahead, **100k searches/s** at peak, but only **~1,000 bookings/s** (search:book ≈ 100:1). Peak booking spikes (flash deals, holidays) reach 5x.

Design:
- **Inventory model:** availability per (hotel, room_type, night), not per physical room.
- **Search path** (fast, can be slightly stale) vs **booking path** (must be correct).
- **Reservation flow:** hold inventory for ~10 minutes while the guest pays (hold with TTL), then confirm or release.
- **No overselling** under concurrent bookings for the last room, with a configurable **overbooking** allowance (e.g. hotel allows 5% oversell).
- **Payments** (authorise at booking, capture at check-in or immediately for non-refundable rates), **idempotency** across retries, cancellations and refunds.

**Out of scope:** the hotel extranet UI, reviews, loyalty programmes, dynamic pricing algorithms.`,
    functional: [
      'Search hotels by city/geo, dates, guests with filters (price, stars, amenities) and sort',
      'Show availability and price per room type for every night in the stay',
      'Create a reservation hold for a room type for N nights; hold expires after 10 minutes',
      'Confirm booking with payment (authorise/capture) and send confirmation email',
      'Cancel booking according to rate policy (free cancellation until date, non-refundable)',
      'Hotels update inventory, rates and restrictions (min stay, closed to arrival); channel managers sync changes',
      'Overbooking allowance per hotel/room type, configurable by the hotel',
      'Guest can view and modify (change dates) their bookings',
    ],
    nonFunctional: [
      'Search p95 < 300ms at 100k QPS; availability in search may lag by up to ~1 minute',
      'Booking path strongly consistent: never sell beyond total + overbooking allowance',
      'Booking availability 99.99%; a payment failure must not leave inventory permanently held',
      'Idempotent booking: client retries never create duplicate bookings or double charges',
      'Durability: confirmed bookings never lost (RPO 0 for bookings)',
      'Inventory updates from hotels reflected in booking path immediately and in search within 1 minute',
    ],
    clarifyingQuestions: [
      { q: 'Do guests book a specific room number?', a: 'No. They book a room type (e.g. Deluxe King). The hotel assigns a physical room at check-in. So inventory is a count per room type per night.' },
      { q: 'How long is a hold?', a: '10 minutes from entering the checkout page; extended once if payment is in progress (e.g. 3DS).' },
      { q: 'Do we allow overbooking?', a: 'Yes, per hotel setting (e.g. +2 rooms or 5%), because ~5-10% of bookings cancel or no-show. Default is 0.' },
      { q: 'When is the guest charged?', a: 'Depends on rate: non-refundable is captured at booking; flexible rates are authorised (or card stored) and charged at check-in or by the hotel.' },
      { q: 'How far ahead can people book?', a: 'Up to 365 days (some 500). Inventory rows exist per night in that window.' },
      { q: 'What about multi-room bookings?', a: 'Support booking up to 5 rooms of possibly different types in one reservation, all-or-nothing.' },
    ],
    hints: [
      'What is the unit of inventory? Think about (hotel, room_type, date) rows rather than individual rooms.',
      'The search and booking paths have very different requirements. Which can be eventually consistent and which cannot?',
      'For search, precompute availability and min price per hotel per night into a search index; it can lag a little.',
      'For booking, decrement inventory for every night of the stay in a single transaction with a guard: available = total + overbook - booked - held ≥ requested.',
      'Holds should expire on their own. Store hold rows with expires_at and a sweeper (or Redis TTL), and make confirmation check the hold is still valid.',
      'Make booking idempotent with a client-generated key, and use a saga for hold → payment authorise → confirm, with compensation (release hold, void auth) on failure.',
    ],
    sections: sections(
      `
- **Search:** city/geo + dates + guests → hotels with available room types and total price.
- **Reserve:** hold inventory for the stay for 10 minutes.
- **Book:** pay (authorise/capture) and confirm; email + voucher.
- **Manage:** cancel/modify per policy; refunds.
- **Hotel side:** update inventory, rates, restrictions; channel manager sync; overbooking allowance.
- **Out of scope:** extranet UI, reviews, loyalty, dynamic pricing.
- **NFRs:** search fast and slightly stale is ok; booking strongly consistent; idempotent; durable.
`,
      `
**Inventory rows:** 1.5M hotels × avg 5 room types × 365 nights ≈ **2.7B rows/year**. Each row ~60 B (hotel_id, room_type_id, date, total, booked, held, overbook, version) → **~165 GB** + indexes ≈ 400 GB. Fits a sharded relational cluster comfortably.

**Rates:** similar cardinality × ~3 rate plans → ~8B rows ≈ 500 GB.

**Bookings:** 1,000/s is a short-lived peak; the daily average is ~17/s → **~1.5M bookings/day** (1.5M / 86,400 ≈ 17/s) × 2 KB ≈ 3 GB/day ≈ 1 TB/year.

**Search index:** per hotel document with per-night availability flags and min price for 365 days: 1.5M × ~10 KB ≈ **15 GB** → Elasticsearch with replicas ≈ 50 GB. Cheap.

**Hotel content** (photos, descriptions): ~50 photos × 300 KB × 1.5M ≈ 22 TB in S3, served by CDN.
`,
      `
~~~
Searches         : 100k/s peak (each covers many hotels; served by search index + cache)
Hotel page views : ~20k/s  (availability for one hotel for chosen dates)
Holds            : ~3k/s peak (people reaching checkout; ~1/3 convert)
Bookings         : 1k/s peak, 5k/s on flash events
Inventory updates from hotels/channel managers: ~20k/s (rate and availability pushes)
~~~

**Booking path DB load:** each booking touches N nights (avg 3) → 1k/s × 3 = 3k row updates/s + holds 3k × 3 = 9k/s → ~12k row writes/s total — fine for a sharded Postgres/MySQL cluster (e.g. 16 shards at < 1k writes/s each).

**Hot rows:** a popular hotel's Saturday night may receive dozens of concurrent attempts — handled by row-level locking on a single shard (short transactions, ~5ms).
`,
      `
~~~http
GET /v1/search?city=paris&checkin=2027-05-01&checkout=2027-05-04&guests=2&sort=price&cursor=
→ 200 { "hotels": [{ "hotel_id": "h_1", "min_total": 540.00, "currency": "EUR", ...}], "next_cursor": "..." }

GET /v1/hotels/h_1/availability?checkin=..&checkout=..&guests=2
→ 200 { "room_types": [{ "room_type_id": "rt_dk", "rate_plans": [
         { "rate_plan_id": "rp_flex", "total": 600.00, "cancellable_until": "2027-04-29", "left": 2 }]}] }

POST /v1/holds
Idempotency-Key: 8f1c...
{ "hotel_id": "h_1", "items": [{ "room_type_id": "rt_dk", "rate_plan_id": "rp_flex", "qty": 1 }],
  "checkin": "2027-05-01", "checkout": "2027-05-04" }
→ 201 { "hold_id": "hd_9", "expires_at": "+10m", "price_total": 600.00 }   | 409 sold out

POST /v1/bookings
Idempotency-Key: 41aa...
{ "hold_id": "hd_9", "guest": {...}, "payment_method_token": "pm_tok_..." }
→ 201 { "booking_id": "bk_123", "status": "confirmed" } | 402 payment declined | 410 hold expired

POST /v1/bookings/bk_123/cancel   → 200 { "refund": 600.00 }

# Hotel / channel manager
PUT /v1/hotels/h_1/inventory  [{ "room_type_id": "rt_dk", "date": "2027-05-01", "total": 20 }]
~~~

- Price shown at hold is locked into the hold; booking uses it even if rates change during checkout.
`,
      `
| Need | Choice | Why |
|---|---|---|
| Inventory, holds, bookings | **PostgreSQL / MySQL** sharded by hotel_id | ACID multi-row transactions across nights, row locks, constraints |
| Search | **Elasticsearch** | Geo + filters + sort over 1.5M docs, faceting |
| Availability cache for hotel pages | **Redis** | Hot hotels, 30-60s TTL |
| Events (booked, cancelled, inventory changed) | **Kafka** | Update search index, emails, analytics, channel manager |
| Payments | **Payment service** + PSP (Stripe/Adyen) | Tokenised cards, PCI scope isolation |
| Content / photos | **S3 + CDN** | Large static blobs |

Why relational for inventory: the core operation is "decrement 3 rows atomically only if all have capacity" — a textbook transaction. NoSQL would need conditional writes per row plus compensation, which is harder to get right.
`,
      `
~~~sql
-- shard key: hotel_id
CREATE TABLE room_inventory (
  hotel_id BIGINT, room_type_id BIGINT, night DATE,
  total_rooms INT NOT NULL, overbook_allowance INT NOT NULL DEFAULT 0,
  booked INT NOT NULL DEFAULT 0, held INT NOT NULL DEFAULT 0,
  version BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (hotel_id, room_type_id, night),
  CHECK (booked + held <= total_rooms + overbook_allowance)
);

CREATE TABLE hold (
  hold_id UUID PRIMARY KEY, hotel_id BIGINT, user_id BIGINT,
  items JSONB, checkin DATE, checkout DATE, price_total NUMERIC(12,2),
  status TEXT CHECK (status IN ('active','converted','expired','released')),
  expires_at TIMESTAMPTZ, idempotency_key TEXT UNIQUE
);
CREATE INDEX ON hold (status, expires_at);

CREATE TABLE booking (
  booking_id UUID PRIMARY KEY, hold_id UUID UNIQUE, hotel_id BIGINT, user_id BIGINT,
  status TEXT,  -- pending_payment, confirmed, cancelled, failed
  price_total NUMERIC(12,2), currency CHAR(3), payment_intent_id TEXT,
  idempotency_key TEXT UNIQUE, created_at TIMESTAMPTZ
);

CREATE TABLE rate (hotel_id, room_type_id, rate_plan_id, night, price NUMERIC, min_stay INT,
                   closed_to_arrival BOOL, PRIMARY KEY (hotel_id, room_type_id, rate_plan_id, night));
~~~
`,
      `
**Search path (read-optimised, eventually consistent)**
Client → CDN/LB → **Search Service** → Elasticsearch (geo, filters, availability bitmap per night, min price) → top 50 hotels → optional **live price check** on the top results against Availability Service (Redis-cached).

**Booking path (write-optimised, strongly consistent)**
1. **Hold:** Reservation Service → Inventory DB transaction:
~~~sql
BEGIN;
UPDATE room_inventory SET held = held + :qty, version = version + 1
 WHERE hotel_id=:h AND room_type_id=:rt AND night >= :in AND night < :out
   AND booked + held + :qty <= total_rooms + overbook_allowance;
-- affected rows must equal number of nights, else ROLLBACK → 409 sold out
INSERT INTO hold (...) VALUES (..., now() + interval '10 min');
COMMIT;
~~~
2. **Book (saga):** create booking(pending_payment) → Payment Service authorises → on success, transaction: hold.status=converted, inventory held -= qty, booked += qty, booking.status=confirmed → publish \`booking.confirmed\` (outbox).
3. **Failure/compensation:** payment declined → release hold (held -= qty), booking failed. Payment unknown (timeout) → query PSP by idempotency key before deciding.
4. **Hold expiry:** **Hold Sweeper** worker every 30s selects \`status='active' AND expires_at < now()\` and releases.
5. **Events:** Kafka → Search Indexer updates availability in Elasticsearch, Notification sends confirmation, Channel Manager Sync pushes new counts to other channels.
`,
      `
- **Search results cache** in Redis keyed by normalised query (city, dates, guests, filters, sort, page) with **60s TTL** — popular queries (Paris this weekend) hit > 50%.
- **Hotel availability cache** per (hotel, checkin, checkout) TTL 30s; invalidated by \`inventory.changed\` events.
- **Never cache on the booking path:** holds always read/write the DB with the guard condition. The cache can say "2 left" while the DB says 0 — the hold returns 409 and the UI refreshes.
- **Content cache:** hotel descriptions and photos on CDN; static hotel metadata in local LRU.
- **Rate cache:** per-hotel rate calendars cached in Redis, rebuilt on rate updates.
`,
      `
- GeoDNS to nearest region for search; L7 LB round robin to stateless Search and Reservation services.
- **Separate clusters for search vs booking** so a search surge (e.g. a bot scraping prices) cannot starve booking; rate limit search per IP/partner.
- Reservation service routes DB calls to the **shard owning hotel_id** (via a lookup or consistent hash).
- Elasticsearch: query coordinators distributed by LB; shards replicated for read throughput.
`,
      `
- **Kafka topics:** \`inventory.changed\` (key = hotel_id), \`booking.events\` (confirmed, cancelled, modified), \`hold.events\`.
- **Transactional outbox:** booking and its event written in one DB transaction; Debezium relays to Kafka → no lost or phantom events.
- **Consumers:** Search Indexer (updates availability bitmaps, batched per hotel every few seconds), Notification (emails/SMS), Channel Manager sync (pushes availability to other OTAs), Analytics, Fraud.
- **Payment webhooks** from the PSP go through a queue, processed idempotently by payment_intent_id.
- **Flash-sale queue:** for extreme spikes on one hotel, place hold requests in a per-hotel queue to serialise instead of hammering hot rows.
`,
      `
- **Inventory, holds, bookings sharded by hotel_id** → a booking (one hotel) is always a single-shard transaction; no 2PC.
- 2.7B inventory rows across ~16-32 shards; Vitess or Citus manage routing and resharding.
- **User's bookings view** needs lookup by user_id → secondary table \`bookings_by_user(user_id, booking_id, hotel_id)\` maintained via events (or a global index).
- **Elasticsearch** sharded by geography (country/region) with routing → city searches touch a single shard group.
- **Hot hotel** (flash deal) stays on one shard; mitigated by short transactions and per-hotel queuing rather than splitting.
`,
      `
- **DB:** primary + synchronous replica in another AZ for each shard (RPO 0), async replica in DR region. Booking path reads from primary only.
- **Search** reads from Elasticsearch replicas (2 replicas per shard).
- **Redis** cache replicas; loss only costs cache misses.
- **Kafka** RF=3, min.insync.replicas=2, acks=all for booking events.
- Cross-region: hotels are homed to a region; DR failover is manual/automated with replica promotion.
`,
      `
- Hotel photos (the bulk of bytes), static JS/CSS, map tiles served via **CDN** with long TTL and versioned URLs.
- Image resizing at the edge (thumbnails vs gallery) to cut bandwidth.
- Search result pages for SEO landing pages ("hotels in Paris") can be cached at the CDN for a few minutes without dates.
- Availability and prices are **not** CDN-cached because they depend on dates and change often.
`,
      `
- **Booking path: strong consistency** via a single-shard ACID transaction with a conditional UPDATE guard (\`booked + held + qty <= total + overbook\`). Row-level locks serialise concurrent attempts for the last room; the loser gets 0 affected rows → 409.
- Alternative: **optimistic concurrency** with version columns and retry — fine when contention is low; the conditional UPDATE is simpler and handles both.
- **Search: eventually consistent** (lag ≤ 1 min). The UI may show a room that just sold; the hold step is the source of truth.
- **Idempotency:** \`Idempotency-Key UNIQUE\` on hold and booking; a retry returns the original result. Payment calls pass the same key to the PSP so a retried authorisation is not double-charged.
- **Overbooking** is an explicit, bounded allowance — not an accident of race conditions. Walk-out handling (relocate guest) is a business process.
- **Channel manager updates:** external sells arrive as inventory deltas, applied with the same guarded UPDATE; if they push the count below booked, the hotel is alerted of an overbooking.
`,
      `
- Booking service multi-AZ with DB synchronous replica → survives AZ loss with no booking loss.
- Search degraded mode: if Elasticsearch is slow, serve cached results; if the live price check fails, show "from" prices and verify at hold time.
- If the payment provider is down, fail fast with a clear error and release the hold, or route to a secondary PSP.
- Email/notification failures never fail a booking — they are retried asynchronously.
`,
      `
- **Payment timeout (unknown outcome):** booking stays pending_payment; a reconciler queries the PSP by idempotency key; resolves to confirmed or released. Hold is extended while pending so inventory is not resold.
- **Crash between payment success and confirmation:** PSP webhook + reconciler finish the transition idempotently.
- **Sweeper down:** expired holds stay counted as held → availability under-reported (safe direction, not oversell). Booking also checks \`expires_at > now()\` so an expired hold cannot be converted.
- **Shard primary failure:** promote sync replica (~30s); in-flight transactions roll back; clients retry with the same idempotency key.
- **Duplicate events** to search indexer are harmless: it sets absolute counts, not deltas.
`,
      `
- Search scales with Elasticsearch replicas and caching; it is the biggest load (100:1).
- Booking scales with shards by hotel_id; 1k/s is modest per shard.
- 5x flash spikes on a single hotel → per-hotel queue/virtual waiting room in front of hold creation.
- Inventory window growth (500 days) only grows rows linearly; archive past nights to cold storage nightly.
- Partner APIs (affiliates reselling inventory) get separate quotas and a read-only cached availability feed.
`,
      `
- **Hot rows** for popular hotel-nights → short transactions, per-hotel serialisation queue under flash load.
- **Search index freshness** → batch updates per hotel; full rebuild nightly.
- **Price scraping bots** inflate search traffic → rate limiting, bot detection, caching.
- **Payment provider latency** (1-3s with 3DS) dominates booking latency → hold makes this safe; booking is async with polling/push for final status.
- **Channel manager sync storms** (thousands of updates per hotel) → coalesce per (hotel, room_type, night) within 1s.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Inventory unit | Physical room | **Count per room type per night** | Count: matches how hotels sell, cheap guard |
| Concurrency | Pessimistic SELECT FOR UPDATE | **Conditional UPDATE guard** (or optimistic version) | Conditional update: one round trip |
| Holds | No hold, book at payment | **Hold with 10-min TTL** | Guests do not lose room mid-payment; sweeper releases |
| Search consistency | Live DB queries | **Precomputed index, 1-min lag** | Index: 100k QPS; hold re-checks |
| Payment | Capture at booking | **Authorise, capture per rate policy** | Flexible rates, fewer refunds |
| Overbooking | Never | **Configurable bounded allowance** | Revenue vs walk risk, hotel decides |
| Distributed txn | 2PC across services | **Saga + outbox** | Simpler, resilient |
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'Guest Web / App', kind: 'client' },
        { id: 'cdn', label: 'CDN (photos, static)', kind: 'cdn' },
        { id: 'lb', label: 'Load Balancer', kind: 'loadbalancer' },
        { id: 'gw', label: 'API Gateway', kind: 'apigateway' },
        { id: 'search', label: 'Search Service', kind: 'search' },
        { id: 'es', label: 'Elasticsearch (hotel availability index)', kind: 'elasticsearch' },
        { id: 'redis', label: 'Redis (search + availability cache)', kind: 'redis' },
        { id: 'resv', label: 'Reservation Service (holds, bookings)', kind: 'microservice' },
        { id: 'db', label: 'Postgres (room_inventory, hold, booking)', kind: 'postgres' },
        { id: 'pay', label: 'Payment Service (PSP)', kind: 'payment' },
        { id: 'kafka', label: 'Kafka (booking.events, inventory.changed)', kind: 'kafka' },
        { id: 'indexer', label: 'Search Indexer', kind: 'worker' },
        { id: 'sweeper', label: 'Hold Sweeper', kind: 'worker' },
        { id: 'notif', label: 'Notification Service', kind: 'notification' },
        { id: 'channel', label: 'Channel Manager Sync', kind: 'microservice' },
      ],
      edges: [
        { from: 'client', to: 'cdn', label: 'photos' },
        { from: 'client', to: 'lb', label: 'HTTPS' },
        { from: 'lb', to: 'gw', label: 'route' },
        { from: 'gw', to: 'search', label: 'GET /search' },
        { from: 'search', to: 'redis', label: 'cached results' },
        { from: 'search', to: 'es', label: 'geo + filters' },
        { from: 'gw', to: 'resv', label: 'POST /holds, /bookings' },
        { from: 'resv', to: 'db', label: 'guarded UPDATE' },
        { from: 'resv', to: 'pay', label: 'authorise' },
        { from: 'db', to: 'kafka', label: 'outbox / CDC' },
        { from: 'kafka', to: 'indexer', label: 'inventory.changed' },
        { from: 'indexer', to: 'es', label: 'update availability' },
        { from: 'kafka', to: 'notif', label: 'booking.confirmed' },
        { from: 'kafka', to: 'channel', label: 'sync counts' },
        { from: 'sweeper', to: 'db', label: 'release expired holds' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['search', 'hold', 'booking', 'cancel', 'overbooking', 'room type', 'channel manager'] },
      { dimension: 'API design', keywords: ['post /v1/holds', 'post /v1/bookings', 'idempotency-key', '409', '410', 'hold_id'] },
      { dimension: 'Database design', keywords: ['room_inventory', 'night', 'booked', 'held', 'primary key', 'check'] },
      { dimension: 'Scalability', keywords: ['elasticsearch', 'cache', 'shard', 'hotel_id', '100:1', 'replica'] },
      { dimension: 'Fault tolerance', keywords: ['sweeper', 'reconciler', 'saga', 'compensation', 'outbox', 'synchronous replica'] },
      { dimension: 'Concurrency', keywords: ['conditional update', 'row-level lock', 'optimistic', 'version', 'last room', 'oversell'] },
      { dimension: 'Trade-offs', keywords: ['eventually consistent', 'strong consistency', 'ttl', 'authorise', 'capture', '2pc'] },
      { dimension: 'Communication', keywords: ['out of scope', 'p95', 'search path', 'booking path', 'policy'] },
    ],
    followUps: [
      'Two guests try to book the last Deluxe King for the same Saturday at the same millisecond. Walk me through the SQL and who wins.',
      'Why model inventory as counts per room type per night instead of individual rooms?',
      'The payment provider times out after 30s. Is the guest charged? What state is the booking in?',
      'How would you support a guest changing their stay from 3 nights to 4?',
      'A channel manager reports that another OTA sold 3 rooms we thought were available. What happens to our bookings?',
      'How do you keep search results reasonably fresh without hammering the inventory DB?',
      'How would you design overbooking so the hotel controls the risk?',
    ],
    whatIf: [
      'A celebrity posts a deal: 50,000 people try to book one hotel\'s 200 rooms in 2 minutes.',
      'The hold sweeper has been down for 3 hours on a busy day.',
      'A shard primary fails during peak booking.',
      'The payment provider has a regional outage for 20 minutes.',
      'Hotels ask for per-room booking (specific room numbers with views) for premium suites.',
    ],
    next: ['hld-payment-system', 'hotel-booking'],
  },
  // ───────────────────────────────────────────── 6M Free Burgers (flash sale)
  {
    slug: 'free-burgers-flash-giveaway',
    kind: 'HLD',
    title: 'Design Backend for an App to Distribute 6 Million Free Burgers in One Hour',
    difficulty: 'Hard',
    tags: ['flash-sale', 'rate-limiting', 'inventory', 'idempotency', 'abuse-prevention'],
    companies: ['Google', 'Deliveroo'],
    summary: 'Hand out exactly 6M free-burger vouchers in a one-hour campaign with massive spikes, one claim per user, no over-allocation and strong abuse prevention.',
    statement: `## Design the Backend for a 6-Million Free Burger Giveaway in One Hour

A fast-food chain partners with a delivery app for a TV-advertised promotion: **"Free burger for the first 6 million customers, today 12:00-13:00."** At 12:00 the ad airs and tens of millions of users open the app at once. Each eligible user can claim **exactly one** voucher, which they redeem later at any of **10,000 restaurants** (in-store QR code or with a delivery order).

**Numbers:** 6M vouchers / 3,600s = **~1,667 claims/s on average**, but traffic is extremely spiky: in the first minute, **20-30M users** may tap "Claim", i.e. **300k-500k requests/s** for a few minutes. Most will be turned away once stock runs out (which may happen in minutes, not an hour).

Design:
- The **claim path**: never give out more than 6M vouchers, never give one user two, and answer every user fast (claimed / sold out / try again).
- **Inventory**: how you avoid a single hot counter — e.g. **pre-allocated token buckets per shard**.
- **Waiting room / queue** to shape traffic so the backend sees a sustainable rate.
- **Exactly-once claim per user** under retries, double taps and multiple devices.
- **Abuse prevention:** bots, fake accounts, scripted claims, SIM farms.
- **Redemption** at restaurants, including offline-capable POS.

**Out of scope:** the restaurant menu/order system, marketing push targeting, payments (vouchers are free).`,
    functional: [
      'Users authenticate and tap "Claim" between 12:00 and 13:00; each eligible user gets at most one voucher',
      'Total vouchers issued never exceeds 6,000,000',
      'Return a clear result quickly: claimed (with voucher code), sold out, not eligible, or queued/try later',
      'Virtual waiting room that admits users at a controlled rate and shows position/ETA',
      'Show remaining stock approximately ("62% claimed") in real time',
      'Redeem voucher once at any restaurant (QR scan at POS or applied to a delivery order)',
      'Anti-abuse: one voucher per verified account/device/phone, bot detection, rate limits',
      'Optional per-region allocation (e.g. stock split by country/city)',
    ],
    nonFunctional: [
      'Absorb 500k requests/s at the edge for ~5 minutes; backend claim throughput ≥ 20k/s',
      'Zero over-allocation (strict cap of 6M) and zero duplicate vouchers per user',
      'Claim response p99 < 1s once admitted from the waiting room',
      'Availability 99.95% during the campaign hour; graceful "try again" rather than errors',
      'Voucher records durable (RPO 0 for issued vouchers)',
      'Redemption works even if the restaurant POS is briefly offline',
    ],
    clarifyingQuestions: [
      { q: 'Who is eligible?', a: 'Logged-in users with a verified phone number created before the campaign was announced (to block mass sign-ups), in supported countries.' },
      { q: 'Is it first-come-first-served strictly?', a: 'Approximately. Fairness should be good (waiting room orders by arrival) but strict global ordering to the millisecond is not required.' },
      { q: 'What if stock runs out in 10 minutes?', a: 'That is expected. Everyone after that sees "sold out" instantly from the edge — no backend call needed.' },
      { q: 'Can a claim be cancelled and stock returned?', a: 'No user cancellation. Vouchers expire after 30 days if not redeemed; expired stock is not re-released in this campaign.' },
      { q: 'Is the stock split by region?', a: 'Assume a global 6M pool with optional per-country caps (e.g. UK 2M).' },
      { q: 'How is a voucher redeemed?', a: 'A signed QR code scanned at POS, or a voucher id applied to a delivery order. Each voucher is single-use.' },
    ],
    hints: [
      'Start with the spike, not the average. What does 25M users in 60 seconds mean in requests per second, and how much of that should reach your database?',
      'A single counter "remaining = 6M" with 500k decrements/s is a hot key. How could you split stock so many nodes can decrement independently?',
      'Pre-allocate the 6M tokens into N shards (e.g. 1,000 buckets of 6,000). A claim picks a bucket by hash or at random and atomically decrements it; empty buckets are skipped.',
      'Exactly-once per user: an idempotent insert keyed by user_id (unique constraint or SET NX) decides; retries return the same voucher.',
      'Put a virtual waiting room at the edge/CDN that admits users at the rate your backend can sustain, and serve "sold out" from the edge once stock is gone.',
      'Abuse: require login + verified phone, device attestation (Play Integrity / App Attest), per-device and per-IP rate limits, CAPTCHA for suspicious traffic, and reject accounts created after the announcement.',
    ],
    sections: sections(
      `
- **Claim:** authenticated user → eligibility → atomic stock decrement → voucher issued (exactly once per user).
- **Shaping:** waiting room + edge rate limiting; sold-out served from CDN.
- **Stock visibility:** approximate remaining count broadcast every few seconds.
- **Redemption:** single-use signed voucher at POS / delivery order, offline-tolerant.
- **Abuse prevention:** verified accounts, device attestation, rate limits, bot scoring.
- **Out of scope:** menus/orders, payments, marketing targeting.
- **Key NFRs:** strict 6M cap, no duplicates, survive 500k req/s spike, fast answers.
`,
      `
**Voucher record:** voucher_id 16B, user_id 8B, bucket_id 4B, issued_at 8B, code/QR signature 64B, status 1B, region 2B ≈ **~120 B**, ~300 B with indexes → 6M × 300 B ≈ **1.8 GB**. Tiny — the challenge is throughput and contention, not storage.

**Claim log** (attempts, for abuse analysis): 50M attempts × 500 B ≈ 25 GB.

**Token buckets:** 1,000 buckets × few bytes in Redis — negligible. 6M / 1,000 = **6,000 tokens per bucket**.

**Users:** ~100M registered accounts; eligibility flags per user (verified, created_before, country) ≈ 100M × 20 B = 2 GB → preloaded into Redis / a bloom-filtered lookup.

**Waiting room state:** 30M queue tickets × 100 B ≈ 3 GB (signed tokens are stateless, so mostly no server state).
`,
      `
~~~
Average claims needed : 6,000,000 / 3,600 s ≈ 1,667 claims/s
Spike at 12:00        : 25M users tap in ~60 s → ~400k req/s (plus retries ×1.5 → ~600k req/s)
App opens / polling   : 30M users polling status every 5 s → 6M req/s if naive (!)
~~~

**Design target:**
- **Edge/CDN** absorbs page loads, status polling (cached JSON with 2s TTL) and "sold out" responses → origin sees < 5%.
- **Waiting room** admits at a fixed rate: e.g. **20k users/s** → 6M vouchers in **5 minutes** if everyone admitted is eligible. Realistically ~70% succeed → ~7 minutes.
- **Claim service**: 20k claims/s × (1 Redis Lua call + 1 DB insert) → Redis cluster of 10 shards (~2k ops/s each — trivial), DB 20k inserts/s → ~8 Postgres shards or DynamoDB on-demand.

Without a waiting room, 600k req/s would hit auth, eligibility and the DB at once — cascading failure.
`,
      `
~~~http
# Waiting room (served at edge)
GET /campaign/burger/status
→ 200 { "state": "open" | "sold_out" | "not_started", "claimed_pct": 62 }   (Cache-Control: max-age=2)

POST /v1/campaigns/burger/queue            (auth: user token, device attestation token)
→ 200 { "queue_ticket": "<signed JWT: user_id, position, admit_after>", "position": 182233, "eta_s": 9 }

# Claim (only with a valid admitted ticket)
POST /v1/campaigns/burger/claims
Authorization: Bearer <user token>
X-Queue-Ticket: <signed ticket>
Idempotency-Key: <device-generated uuid>
→ 201 { "voucher_id": "v_8f..", "qr": "<signed payload>", "expires_at": "+30d" }
→ 200 { same voucher }          # user already claimed (idempotent)
→ 410 { "error": "sold_out" }
→ 403 { "error": "not_eligible" }
→ 429 { "retry_after_s": 3 }

# Redemption (POS / ordering)
POST /v1/vouchers/{voucher_id}/redeem  { "restaurant_id": "r_1", "pos_txn_id": "..." }
→ 200 redeemed | 409 already redeemed | 410 expired
~~~
`,
      `
| Need | Choice | Why |
|---|---|---|
| Stock (token buckets) | **Redis Cluster** with Lua | Atomic DECR across 1,000 keys, 100k+ ops/s per shard |
| One-claim-per-user guard + vouchers | **DynamoDB** (conditional put on user_id) or **sharded Postgres** with UNIQUE(user_id) | Durable, idempotent, horizontally scalable writes |
| Eligibility lookup | **Redis** (preloaded) | Read-heavy, precomputed before 12:00 |
| Waiting room | **CDN edge workers** + signed tokens | Stateless, absorbs millions of req/s |
| Events | **Kafka** | Claims → notifications, analytics, abuse models, reconciliation |
| Redemption | Same voucher table + POS offline cache | Single source of truth |

Redis alone is not the record of truth for issued vouchers — if Redis loses a write we might issue a token twice. The DB unique constraint plus reconciliation is the safety net.
`,
      `
~~~
# Redis token buckets (pre-loaded at 11:55)
SET stock:burger:b:0000 6000 ... SET stock:burger:b:0999 6000
SET stock:burger:remaining_approx 6000000

# Redis per-user guard (fast path)
SET claimed:burger:{user_id} <voucher_id> NX EX 2592000

-- DynamoDB table: vouchers   (PK = campaign#user_id)  ← enforces one per user
pk          "burger2026#u_123"
voucher_id  "v_8f..."
bucket_id   417
issued_at   1735041601
status      "issued" | "redeemed" | "expired"
region      "UK"
qr_sig      "ed25519:..."
-- GSI: voucher_id → for redemption lookups

-- Postgres alternative
CREATE TABLE voucher (
  campaign_id INT, user_id BIGINT, voucher_id UUID UNIQUE,
  bucket_id INT, status TEXT, issued_at TIMESTAMPTZ, redeemed_at TIMESTAMPTZ, restaurant_id BIGINT,
  PRIMARY KEY (campaign_id, user_id));
~~~
`,
      `
1. **Edge (CDN + edge workers):** serves app shell, status JSON (2s TTL), and the **virtual waiting room**. Bot management and per-IP rate limiting happen here. After sold-out, edge returns 410 without touching origin.
2. **Queue Service:** validates login + device attestation, issues a **signed queue ticket** with \`admit_after\` computed from a global admission rate (20k/s). The client waits locally and retries at \`admit_after\` — no server-side connection held.
3. **API Gateway:** verifies ticket signature/expiry, rate-limits per user/device.
4. **Claim Service** (stateless):
   - Eligibility check (Redis preload).
   - Fast duplicate check: \`GET claimed:{user}\` → return existing voucher.
   - **Take a token:** Lua script picks a bucket \`b = hash(user_id) % 1000\`; if empty, probe the next few buckets (or a list of non-empty buckets); \`DECR\` if > 0.
   - **Durable issue:** conditional put voucher (PK campaign#user) → succeeds → return voucher. If the put fails because the user already has one, **return the token** (INCR the bucket) and return the existing voucher.
   - Publish \`voucher.issued\` to Kafka.
5. **Stock Broadcaster:** sums buckets every 1s, writes \`claimed_pct\` to the edge status object; flips state to sold_out when all buckets are 0.
6. **Redemption Service:** validates the QR signature (offline-verifiable at POS with a public key) and marks redeemed with a conditional update.
`,
      `
- **Edge cache:** status endpoint (\`claimed_pct\`, state) cached 2s at CDN → millions of polls become ~1 origin req/s per POP.
- **Sold-out flag** pushed to edge config (KV) so the waiting room immediately answers 410.
- **Eligibility** preloaded into Redis at 11:30 from the user DB (verified phone, account age, country) → no user DB hits during the spike.
- **Per-user claimed cache** \`claimed:{user}\` in Redis lets retries return quickly without the DB.
- **Bloom filter** of eligible user_ids in claim service memory to reject garbage ids cheaply.
`,
      `
- **Anycast CDN** with hundreds of POPs absorbs the raw spike; edge workers do token validation in microseconds.
- Origin behind regional L7 LBs; **pre-scaled** (warm) capacity before 12:00 — autoscaling is too slow for a step function from 0 to 500k/s.
- Claim service instances are stateless; LB least-request.
- **Admission control** at the gateway: concurrency limit per instance (e.g. 500 in-flight); excess gets 429 with Retry-After rather than queueing indefinitely.
`,
      `
- **The waiting room is the queue** — implemented as signed tickets with admit times rather than a server-side FIFO, so no broker has to hold 30M entries.
- Alternative: Kafka/SQS **claim requests queue** with workers processing at a fixed rate; clients poll for result. Adds latency but gives strict ordering — useful if fairness must be provable.
- **Kafka \`voucher.issued\`** → push notification "You got a burger!", analytics, abuse model, reconciliation with Redis buckets.
- **Reconciliation job**: compare count(vouchers in DB) with 6M - sum(buckets); alert on drift.
`,
      `
- **Stock sharded into 1,000 token buckets** across Redis Cluster slots → no hot key; each bucket sees ~20 ops/s at 20k claims/s.
- **Bucket selection:** hash(user_id) for determinism (retries hit the same bucket), with probing when empty; as stock dwindles, keep a Redis set of non-empty buckets to avoid probing all.
- **Per-region caps:** bucket ranges assigned to regions (UK: buckets 0-332).
- **Voucher table** partitioned by campaign#user_id → DynamoDB spreads writes; pre-warm partitions (provisioned capacity) before 12:00 to avoid throttling.
- **Rebalancing:** if a region's buckets drain faster, a coordinator can move tokens between buckets (INCRBY/DECRBY) — not needed for a global pool.
`,
      `
- **Redis:** primary + replica per shard with AOF \`everysec\`. Risk: failover can lose ~1s of DECRs → tokens "come back" → possible over-allocation by up to ~1s × 20 claims/s per shard. Mitigation: the DB is the true cap — a **global issued counter in the DB** checked by reconciliation, plus holding back a small reserve (e.g. 0.5%) or using \`WAIT 1\` for synchronous replica acknowledgement on decrement.
- **DynamoDB:** multi-AZ synchronous; Postgres alternative uses a sync replica.
- **Kafka:** RF=3, acks=all for issued vouchers.
- **Edge config** replicated globally by the CDN provider.
`,
      `
- **Critical component.** The CDN serves the app's static assets, campaign page, images, and the **status JSON** (2s TTL).
- **Edge workers** (Cloudflare Workers / Lambda@Edge) run the waiting room: verify JWT, compute queue position, return admit_after, return sold-out — all without origin.
- **Bot management** at the edge (JS challenge, rate limiting per IP / ASN, known bad IP lists).
- Pre-warm CDN caches and notify the CDN provider of expected traffic.
`,
      `
- **Strict cap:** the authoritative count is "tokens taken from buckets" (atomic DECR never below 0) backed by the DB uniqueness. Sum of buckets started at exactly 6M, so total issued ≤ 6M as long as Redis does not lose writes; reconciliation catches failover anomalies.
- **Exactly-once per user:** conditional put on PK (campaign, user_id) is the decisive check. Redis \`SET NX\` is a fast pre-check only.
- **Ordering of steps:** take token → durable put. If the put fails due to duplicate, **return the token**. If the service crashes between DECR and put, a token is leaked → reconciliation re-adds leaked tokens (count of DECRs logged vs vouchers issued) or we accept a tiny under-allocation (safe direction).
- **Idempotency-Key** from the device dedupes double taps; the same user on two devices still maps to one PK.
- **Displayed stock** is approximate (eventually consistent, ~1-2s).
`,
      `
- Graceful degradation ladder: (1) waiting room slows admission rate, (2) claim service returns 429 + Retry-After, (3) status page explains "high demand, you are in line".
- Claim path depends on Redis + voucher DB only; notifications, analytics, abuse model are async.
- Multi-AZ; a second region can run the claim path with a disjoint set of buckets (e.g. EU region owns buckets 0-499, US 500-999) so a region failure only freezes its share.
- **Load test** at 2x expected peak beforehand; game-day with Redis and DB failovers.
`,
      `
- **Redis shard failover mid-campaign:** see replication; buckets on that shard briefly unavailable → claim service probes other buckets.
- **DB throttling:** claim service backs off; tokens taken but not persisted are returned (INCR) on failure.
- **Client retries storm:** exponential backoff with jitter built into the app; server Retry-After honoured; queue tickets prevent re-queuing.
- **Voucher issued but response lost:** next attempt returns the existing voucher (idempotent by user).
- **POS offline at redemption:** QR is signed (Ed25519); POS verifies offline and stores redemption locally, syncing later; a voucher redeemed twice offline is detected at sync and flagged (accepted risk: a few burgers).
`,
      `
- **Edge absorbs reads**; origin sized for admitted rate (20k/s) not for raw demand.
- Increase admission rate gradually (feedback loop on claim p99 and error rate) — the waiting room controller adjusts \`admit rate\` every 5s.
- Token buckets scale by adding buckets/Redis shards; voucher DB by partitions.
- For a bigger campaign (60M vouchers), the same design holds; increase buckets to 10,000 and DB capacity.
`,
      `
- **Single hot counter** → token buckets.
- **Auth/session service** at 500k/s → validate JWTs statelessly at the edge/gateway; no session DB lookups.
- **Eligibility queries** on the user DB → preloaded Redis set.
- **DynamoDB partition warm-up** → pre-provision; or Postgres shards sized for 20k inserts/s.
- **Bots** consume tokens before humans → device attestation, CAPTCHA on risk, accounts must predate announcement, per-phone-number uniqueness, velocity checks per device/IP/payment fingerprint.
- **Push notifications** at 6M → async via Kafka and a notification service with its own rate.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Stock counter | Single Redis key / DB row | **1,000 pre-allocated buckets** | Buckets: no hot key |
| Traffic shaping | Autoscale and hope | **Virtual waiting room** | Waiting room: predictable load, fairness |
| Queue | Server-side FIFO (Kafka/SQS) | **Signed tickets with admit time** | Tickets: stateless, cheap; FIFO if strict fairness needed |
| Per-user uniqueness | Redis SET NX only | **DB conditional put + Redis precheck** | Durable truth in DB |
| Failure bias | Risk over-issue | **Bias to under-issue + reconcile** | Never break the 6M promise |
| Abuse | CAPTCHA for all | **Risk-based: attestation + selective CAPTCHA** | Lower friction for real users |
`,
    ),
    reference: {
      nodes: [
        { id: 'app', label: 'Mobile App', kind: 'client' },
        { id: 'cdn', label: 'CDN + Edge Waiting Room', kind: 'cdn' },
        { id: 'rl', label: 'Edge Rate Limiter / Bot Filter', kind: 'ratelimiter' },
        { id: 'queue', label: 'Queue Service (signed tickets)', kind: 'microservice' },
        { id: 'gw', label: 'API Gateway', kind: 'apigateway' },
        { id: 'auth', label: 'Auth + Device Attestation', kind: 'auth' },
        { id: 'claim', label: 'Claim Service', kind: 'microservice' },
        { id: 'redis', label: 'Redis (token buckets, eligibility)', kind: 'redis' },
        { id: 'db', label: 'DynamoDB (vouchers by user)', kind: 'dynamodb' },
        { id: 'kafka', label: 'Kafka (voucher.issued)', kind: 'kafka' },
        { id: 'stock', label: 'Stock Broadcaster', kind: 'worker' },
        { id: 'recon', label: 'Reconciliation Job', kind: 'worker' },
        { id: 'notif', label: 'Notification Service', kind: 'notification' },
        { id: 'redeem', label: 'Redemption Service (POS)', kind: 'microservice' },
      ],
      edges: [
        { from: 'app', to: 'cdn', label: 'status / waiting room' },
        { from: 'cdn', to: 'rl', label: 'filter' },
        { from: 'rl', to: 'queue', label: 'get ticket' },
        { from: 'queue', to: 'auth', label: 'verify user + device' },
        { from: 'app', to: 'gw', label: 'POST /claims + ticket' },
        { from: 'gw', to: 'claim', label: 'admitted claim' },
        { from: 'claim', to: 'redis', label: 'Lua DECR bucket' },
        { from: 'claim', to: 'db', label: 'conditional put' },
        { from: 'claim', to: 'kafka', label: 'publish' },
        { from: 'kafka', to: 'notif', label: 'you got it' },
        { from: 'kafka', to: 'recon', label: 'issued log' },
        { from: 'stock', to: 'redis', label: 'sum buckets' },
        { from: 'stock', to: 'cdn', label: 'claimed_pct / sold_out' },
        { from: 'redeem', to: 'db', label: 'mark redeemed' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['6m', 'one voucher', 'sold out', 'redeem', 'eligible', 'waiting room'] },
      { dimension: 'API design', keywords: ['post /v1/campaigns/burger/claims', 'idempotency-key', 'queue ticket', '410', '429', 'retry-after'] },
      { dimension: 'Database design', keywords: ['dynamodb', 'conditional put', 'user_id', 'unique', 'voucher', 'redis'] },
      { dimension: 'Scalability', keywords: ['token bucket', '1,000 buckets', 'hot key', 'shard', 'cdn', 'edge'] },
      { dimension: 'Scalability', keywords: ['1,667', 'spike', 'admission', 'pre-warm', 'stateless', '20k'] },
      { dimension: 'Fault tolerance', keywords: ['reconciliation', 'failover', 'backoff', 'jitter', 'offline', 'degrad'] },
      { dimension: 'Concurrency', keywords: ['exactly-once', 'atomic', 'lua', 'decr', 'set nx', 'double tap', 'over-allocation'] },
      { dimension: 'Trade-offs', keywords: ['under-issue', 'fairness', 'fifo', 'captcha', 'attestation', 'bots'] },
      { dimension: 'Communication', keywords: ['out of scope', 'p99', 'average', 'assumption', 'abuse'] },
    ],
    followUps: [
      'Why not just a single Redis counter with DECR? At what rate does it break?',
      'The claim service decrements a bucket and then crashes before writing the voucher. What happens to that burger?',
      'A Redis primary fails over and loses the last second of writes. Can you now issue more than 6M? How do you prevent or detect it?',
      'How do you stop a bot farm with 200,000 fake accounts from taking a third of the stock?',
      'Product wants strict first-come-first-served fairness. What changes?',
      'How would you split stock across 5 countries with different caps, and rebalance if one country is slow?',
      'How do restaurants verify a voucher if their internet is down?',
    ],
    whatIf: [
      'The TV ad airs 10 minutes early in one country.',
      'Stock runs out after 4 minutes, but 15M users keep polling for 30 minutes.',
      'DynamoDB starts throttling at 12:01 because partitions were not pre-warmed.',
      'A leaked API endpoint lets a script bypass the waiting room.',
      'Marketing doubles the giveaway to 12M burgers 10 minutes into the campaign.',
    ],
    next: ['distributed-rate-limiter', 'hld-hotel-booking'],
  },
  // ───────────────────────────────────────────── Parts Compatibility
  {
    slug: 'ecommerce-parts-compatibility',
    kind: 'HLD',
    title: 'Design a Parts Compatibility Feature for an eCommerce Site',
    difficulty: 'Medium',
    tags: ['search', 'data-modeling', 'caching', 'data-ingestion', 'graph'],
    companies: ['Some FAANG'],
    summary: 'Let shoppers pick their vehicle (or device) once and see "fits your 2018 Honda Civic" on hundreds of millions of parts, with fast filtered search and reliable data ingestion.',
    statement: `## Design a Parts Compatibility ("Does this fit?") Feature

An eCommerce marketplace (think Amazon "Amazon Confirmed Fit" or eBay Motors) sells **auto parts**, and later other compatibility-sensitive products (printer ink, phone cases, laptop batteries). A shopper adds their vehicle to a **"My Garage"** (Year / Make / Model / Trim / Engine), and then:
- Every search result and product page shows **"Fits your 2018 Honda Civic EX 1.5L"**, **"Does not fit"**, or **"Check fitment details"**.
- Search can be **filtered to parts that fit** the selected vehicle.
- A product page lists all compatible vehicles (sometimes 5,000+ rows).

**Data:** fitment data comes from manufacturers and sellers using industry standards (**ACES** for vehicles/applications, **PIES** for product attributes) plus seller-entered data of varying quality. A vehicle catalog of **~150k vehicle configurations** (base vehicles × submodel × engine). **500M product listings**, of which **100M** have fitment data; total fitment facts (part ↔ vehicle config) ≈ **10B**.

**Scale:** 50k searches/s with a vehicle filter at peak, 200k product-page fitment checks/s, fitment data updates of **~50M facts/day** from feeds.

**Focus on:** the data model (vehicle taxonomy, fitment as a many-to-many with qualifiers like "with rear disc brakes"), how to answer "fits?" in < 5ms, how to filter search by vehicle efficiently, ingestion/normalisation of messy supplier data, and handling conflicts and returns feedback.

**Out of scope:** checkout, payments, general product search ranking.`,
    functional: [
      'Vehicle selector (Year → Make → Model → Trim → Engine) and "My Garage" saved per user (multiple vehicles)',
      'Fitment check: given product and vehicle, return fits / does not fit / unknown, with qualifier notes',
      'Search filter: only show parts that fit the selected vehicle, with facet counts',
      'Product page: list all compatible vehicles, grouped and paginated',
      'Ingest fitment from ACES/PIES feeds and seller uploads; normalise to the vehicle catalog',
      'Resolve conflicts between sources; let customers/returns report "did not fit"',
      'Extend to other categories (printer → ink, phone model → case) with the same model',
      'Bulk APIs for sellers to validate fitment data before publishing',
    ],
    nonFunctional: [
      'Fitment check p99 < 5ms server-side; product page block < 50ms',
      'Vehicle-filtered search p95 < 200ms at 50k QPS',
      'Ingested updates visible within 15 minutes (search) and immediately for direct checks after publish',
      'Accuracy: "fits" badge precision > 99% (wrong fit → return + bad review)',
      'Availability 99.95%; if fitment is down, product pages render without the badge',
      'Store 10B fitment facts compactly (target < 200 GB in the serving tier)',
    ],
    clarifyingQuestions: [
      { q: 'What identifies a vehicle?', a: 'A normalised vehicle config id from the catalog (ACES VCdb-style): base vehicle (year/make/model) + submodel + engine + optional attributes (drive type, body style, brake type).' },
      { q: 'Can fitment be partial?', a: 'Yes. Fitment facts can have qualifiers like "front only", "with sport package", "for models built after 03/2018". If the user\'s vehicle lacks that attribute, answer "check details" rather than "fits".' },
      { q: 'Where does data come from?', a: 'Manufacturer ACES XML feeds (high quality), large distributor feeds, and seller-entered data (lower quality). Each source has a trust score.' },
      { q: 'How fresh must it be?', a: 'Updates within ~15 minutes are fine for search; corrections that remove a bad fit should apply faster (minutes).' },
      { q: 'Is the user logged in?', a: 'Not necessarily. The selected vehicle is stored in a cookie/local storage for guests and in the profile for logged-in users.' },
      { q: 'Do we need to explain why it fits?', a: 'Yes: show the matched vehicle row and qualifier notes, and the source ("Confirmed by manufacturer").' },
    ],
    hints: [
      'Separate the vehicle catalog (a small taxonomy) from the fitment facts (a huge many-to-many).',
      'Fitment is listed at different granularities: some parts fit all 2016-2020 Civics, others only the 1.5L turbo. How do you store ranges without exploding to 10B rows?',
      'For "does product P fit vehicle V?", what key-value lookup can answer in one read? Think key = product, value = compact set of vehicle ids (bitmap).',
      'For "search only parts that fit V", you need the reverse index: vehicle → products. Put the vehicle ids into the search document as a filterable field, or precompute per-vehicle product bitmaps.',
      'Roaring bitmaps compress sets of integer ids well. 150k vehicle configs fit in a few KB per product.',
      'Ingestion is a pipeline: parse feed → map to catalog ids → validate → resolve conflicts by source trust → publish to serving stores (KV + search) via events.',
    ],
    sections: sections(
      `
- **Vehicle catalog:** Year/Make/Model/Submodel/Engine hierarchy, ~150k configs, plus attributes.
- **My Garage:** saved vehicles per user/guest.
- **Fitment check:** product × vehicle → fits / no / unknown + qualifiers + source.
- **Filtered search:** only parts that fit, with facet counts.
- **Compatible vehicles list** per product.
- **Ingestion:** ACES/PIES feeds, seller uploads, validation, conflict resolution, feedback from returns.
- **Extensibility:** generic "compatibility" between a product and a "host" entity (vehicle, printer, phone).
- **Out of scope:** checkout, general ranking.
`,
      `
**Vehicle catalog:** 150k vehicle configs × 1 KB = **150 MB** → fits in memory everywhere.

**Fitment facts:** 10B (product, vehicle_config) pairs. Naively 10B × 16 B = 160 GB + overhead → ~500 GB in a row store.

**Compact form:** per product, a **Roaring bitmap of vehicle_config ids** (ids 0..150k). Avg product fits ~100 configs → a few hundred bytes; universal parts (wiper blades) fit 50k configs → ~10 KB.
~~~
100M products × ~500 B avg ≈ 50 GB   (forward index: product → vehicles)
150k vehicles × bitmap of product ids (100M space, avg 70k products/vehicle) ≈ 150k × ~100 KB ≈ 15 GB
                                     (reverse index: vehicle → products)
~~~
Qualifiers (notes) are rarer: ~5% of facts → 500M × 50 B = 25 GB in a separate store.

**Raw feeds:** 50M fact updates/day × 200 B = 10 GB/day landing in S3.
`,
      `
~~~
Product page fitment checks : 200k/s (each = 1 KV read of product bitmap + bitmap contains)
Search with vehicle filter  : 50k/s (bitmap filter in search engine)
Vehicle selector lookups    : ~20k/s (served from in-memory catalog / CDN JSON)
Compatible-vehicle lists    : ~10k/s (paginate, group by make/model)
Ingestion                   : 50M facts/day ≈ 580/s avg, bursts of 50k/s on big feed drops
~~~

**KV sizing:** 200k reads/s of ~500 B → 100 MB/s; a Redis/Aerospike/DynamoDB-DAX cluster of ~10 nodes handles it with headroom. Most product pages are hot; a local LRU in the product page service absorbs 50%+.
`,
      `
~~~http
# Vehicle catalog (cacheable)
GET /v1/vehicles/years                          → [2026, 2025, ...]
GET /v1/vehicles/makes?year=2018                → [{ "id": 49, "name": "Honda" }, ...]
GET /v1/vehicles/models?year=2018&make=49
GET /v1/vehicles/configs?year=2018&make=49&model=1201  → submodels/engines → vehicle_config_id

# Garage
PUT /v1/users/me/garage  { "vehicles": [{ "vehicle_config_id": 881234, "nickname": "My Civic" }], "active": 881234 }

# Fitment check (single and batch)
GET  /v1/fitment?product_id=p_1&vehicle=881234
→ { "status": "fits" | "no_fit" | "check_details" | "unknown",
    "qualifiers": ["Front axle", "With rear disc brakes"], "source": "manufacturer" }
POST /v1/fitment/batch { "vehicle": 881234, "product_ids": ["p_1", ... up to 100] }   # search results page

# Search integration
GET /v1/search?q=brake+pads&vehicle=881234&fits_only=true

# Product page
GET /v1/products/p_1/compatible-vehicles?make=49&cursor=

# Ingestion
POST /v1/fitment/feeds        (multipart ACES XML / CSV)  → 202 { "feed_id": "f_7" }
GET  /v1/fitment/feeds/f_7    → { status, accepted, rejected: [{ row, reason }] }
~~~
`,
      `
| Need | Choice | Why |
|---|---|---|
| Vehicle catalog | **Postgres** + in-memory copy in services | Small, hierarchical, relational, rarely changes |
| Fitment source of truth | **Postgres / Aurora** (partitioned by product) or **Cassandra** | Many-to-many with qualifiers and provenance, auditable |
| Serving: product → vehicles | **Redis / DynamoDB** storing Roaring bitmaps | One read per check, < 1ms |
| Serving: vehicle → products (search filter) | **Elasticsearch** field \`fits_vehicles\` (or precomputed bitmaps per vehicle joined at query time) | Filtering + facets in the same query as text search |
| Raw feeds | **S3** | Replay, audit |
| Pipeline | **Kafka** + **Spark/Flink** workers | Validate, map, resolve, publish |
| Garage | **DynamoDB** keyed by user_id (cookie for guests) | Simple KV |

Bitmaps beat rows for serving: "does p_1 fit 881234" is a bitmap \`contains\`, and "count parts that fit" is a bitmap intersection.
`,
      `
~~~sql
-- vehicle catalog
CREATE TABLE vehicle_config (
  vehicle_config_id INT PRIMARY KEY,      -- dense ids 0..150k for bitmaps
  year SMALLINT, make_id INT, model_id INT, submodel_id INT, engine_id INT,
  drive_type TEXT, body_style TEXT, brake_type TEXT, region TEXT);

-- fitment source of truth (partitioned by product_id)
CREATE TABLE fitment (
  product_id BIGINT, vehicle_config_id INT,
  qualifier_id INT NULL,                   -- "front only", "with sport pkg"
  source_id INT, source_trust SMALLINT,    -- manufacturer=100, distributor=70, seller=40
  status TEXT CHECK (status IN ('active','suppressed','disputed')),
  updated_at TIMESTAMPTZ,
  PRIMARY KEY (product_id, vehicle_config_id, source_id));

-- range form as received (expanded by the pipeline)
CREATE TABLE fitment_rule (rule_id, product_id, year_from, year_to, make_id, model_id,
                           submodel_id NULL, engine_id NULL, attrs JSONB, source_id);

CREATE TABLE fitment_feedback (product_id, vehicle_config_id, order_id, kind TEXT /* did_not_fit */, ts);
~~~

~~~
# Serving KV
fit:p_1      → RoaringBitmap(vehicle_config_ids)  + version
fitq:p_1     → { vehicle_config_id: [qualifier_ids] }     (only if qualifiers exist)
# Elasticsearch product doc
{ "product_id": "p_1", "title": "...", "fits_vehicles": [881234, 881235, ...], "universal": false }
~~~
`,
      `
**Read path**
1. Web/app loads vehicle selector from **Vehicle Catalog Service** (JSON cached on CDN).
2. Selected vehicle stored in Garage (DynamoDB / cookie).
3. **Search Service** adds \`filter: terms(fits_vehicles = 881234) OR universal = true\` to the Elasticsearch query → only fitting parts, with facet counts.
4. **Fitment Service** answers checks: product page and search results call \`/fitment/batch\` → reads product bitmaps from Redis (local LRU first) → contains(vehicle) → if qualifiers present, compare with the vehicle's attributes → fits / check_details.

**Write path (ingestion)**
5. Feeds land in **S3** → **Ingestion Pipeline** (Spark batch for big ACES files; Flink for seller edits): parse → map make/model strings to catalog ids (exact codes for ACES, fuzzy matching + human review for seller text) → expand rules (year ranges) to vehicle_config ids → validate (impossible combos, e.g. engine not offered on that model) → **conflict resolution** by source trust → write source of truth.
6. Changes emit \`fitment.changed(product_id, version)\` to Kafka → **Publisher** rebuilds the product's bitmap in Redis and updates the Elasticsearch doc.
7. **Feedback loop:** returns with reason "did not fit" → Kafka → flags (product, vehicle) after N reports → suppress and alert the source.
`,
      `
- **Vehicle catalog**: in-process in every service + CDN JSON for selector dropdowns (changes a few times a year; versioned URL).
- **Product bitmaps**: Redis is the serving store; services keep a **local LRU** (100k hottest products, TTL 5 min, versioned) → most checks never leave the process.
- **Search results**: normal search caching keyed with vehicle id in the key (\`q|filters|vehicle\`), 60s TTL.
- **Compatible vehicles list**: precomputed grouped JSON per product (make → model → years) cached in Redis, rebuilt on change.
- Invalidation via \`fitment.changed\` events (version bump), so a suppressed bad fit disappears within seconds.
`,
      `
- Stateless Fitment Service behind L7 LB with least-request; batch endpoint reduces fan-out from search results pages (1 call for 48 products).
- Elasticsearch: coordinating nodes behind LB; replicas spread read load.
- Ingestion workers scale on Kafka consumer lag / Spark job size, isolated from serving clusters so a giant feed drop does not affect product pages.
- Per-seller rate limiting on feed upload APIs.
`,
      `
- **\`fitment.raw\`**: rows parsed from feeds, key = product_id (all facts for a product land on one partition for consistent rebuild).
- **\`fitment.changed\`**: product-level change events with version; consumers: bitmap publisher, search indexer, cache invalidation, analytics.
- **\`returns.events\`**: "did not fit" reasons feeding the dispute pipeline.
- Debounce per product: many facts for one product in one feed → one rebuild (coalesce in a 30s window).
- Dead-letter queue for rows that fail mapping → seller dashboard shows rejected rows with reasons.
`,
      `
- **Source-of-truth fitment table** partitioned by product_id (hash) → a product's facts live together for bitmap rebuilds; 10B rows across ~32 shards (~300M rows each).
- **Redis bitmaps** sharded by product_id (cluster slots).
- **Elasticsearch** sharded by product_id; \`fits_vehicles\` is an integer terms field — universal parts flagged \`universal=true\` instead of listing 150k ids.
- **Reverse bitmaps per vehicle** (optional, for counts and recommendations) partitioned by vehicle_config_id.
- Vehicle catalog not sharded (small, replicated everywhere).
`,
      `
- Postgres/Aurora: primary + 2 replicas, cross-AZ; ingestion writes to primary, serving never reads it.
- Redis: primary + replica per shard; can be fully rebuilt from source of truth (takes ~1 hour for 100M products) — so it is a derived store.
- Elasticsearch: 1-2 replicas per shard.
- S3 raw feeds: versioned, cross-region replicated — lets us replay any feed.
`,
      `
- **Vehicle selector data** (years/makes/models JSON, ~5 MB total, split per year/make) served from CDN with long TTL + versioned URL.
- Vehicle images (car silhouettes for the garage) and product images via CDN.
- Product pages for SEO ("brake pads for 2018 Honda Civic") can be pre-rendered and CDN-cached since fitment changes slowly.
- Personalized badges are rendered client-side or by the page service, not cached per user at CDN.
`,
      `
- **Source of truth → serving stores is eventually consistent** (target < 15 min; usually seconds). Each product bitmap carries a version; consumers ignore older versions.
- **Read-your-writes for sellers:** after publishing a feed, the seller's validation view reads the source of truth directly.
- **Conflict resolution** is deterministic: highest source_trust wins; equal trust → most recent; explicit "does not fit" from a manufacturer overrides seller "fits". Disputed facts show "check details" rather than "fits".
- **Safety bias:** when unsure (qualifier unknown, conflicting sources), show "check details" not "fits" — false positives cost returns.
`,
      `
- Fitment is an **enhancement**: if the Fitment Service times out (> 20ms), product pages render without the badge and search falls back to unfiltered results with a banner.
- Serving stores are derived and rebuildable; the source of truth DB can be down without affecting reads.
- Multi-AZ for Redis/ES; multi-region read replicas for global traffic.
`,
      `
- **Bad feed** (seller maps every part to every vehicle): validation rules — sudden 10x growth in a product's fitment count, or a source's acceptance rate dropping, → quarantine the feed for review before publishing.
- **Mapping errors** ("Civic" vs "Civic Hybrid"): fuzzy matches below a confidence threshold go to a human review queue; never auto-publish.
- **Publisher crash mid-rebuild**: idempotent rebuild from source of truth per product; Kafka offset committed after write.
- **Redis data loss**: rebuild from source; meanwhile local LRU and "unknown" status.
- **Catalog id change** (a vehicle config split in two): migration job remaps facts and republishes affected products.
`,
      `
- Bitmaps keep memory proportional to actual fitment, not to vehicles × products.
- New categories (printer → ink): the same model with a generic \`host_entity\` catalog (printers, phones) and \`compatibility\` facts; host ids dense per category for bitmaps.
- Ingestion scales with Spark cluster size; serving scales with Redis/ES nodes.
- 10x products → shard more; bitmap sizes stay small.
`,
      `
- **Universal parts** with 50k+ vehicles would bloat search docs → \`universal\` flag + exclusion lists.
- **Search filter on huge terms fields** → integer ids, doc values; or a pre-filter bitmap per vehicle intersected with search hits.
- **Data quality**, not throughput, is the real bottleneck → trust scores, validation, feedback from returns, manufacturer-confirmed badges.
- **Big feed drops** (a distributor republishes 1B rows) → batch path with diffing against current state, only publish changed products.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Storage of fitment | Row per (product, vehicle) for serving | **Roaring bitmaps per product** | Bitmaps: compact, fast contains/intersection |
| Search filter | Post-filter results by calling fitment | **Index fits_vehicles in Elasticsearch** | Index: correct facet counts and pagination |
| Ranges | Store ranges and evaluate | **Expand to config ids at ingest** | Expand: simple reads; keep rules for audit |
| Conflicts | Last write wins | **Source trust + recency + disputes** | Accuracy matters more than freshness |
| Unknowns | Show "fits" if likely | **"Check details" when unsure** | Fewer wrong-fit returns |
| Freshness | Synchronous publish | **Async via events (< 15 min)** | Decouples ingestion spikes from serving |
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'Shopper Web / App', kind: 'client' },
        { id: 'cdn', label: 'CDN (vehicle selector JSON, images)', kind: 'cdn' },
        { id: 'gw', label: 'API Gateway', kind: 'apigateway' },
        { id: 'catalog', label: 'Vehicle Catalog Service', kind: 'microservice' },
        { id: 'garage', label: 'Garage Service (DynamoDB)', kind: 'dynamodb' },
        { id: 'search', label: 'Search Service', kind: 'search' },
        { id: 'es', label: 'Elasticsearch (fits_vehicles filter)', kind: 'elasticsearch' },
        { id: 'fit', label: 'Fitment Service', kind: 'microservice' },
        { id: 'redis', label: 'Redis (product → vehicle bitmaps)', kind: 'redis' },
        { id: 'db', label: 'Postgres (fitment source of truth)', kind: 'postgres' },
        { id: 's3', label: 'S3 (raw ACES/PIES feeds)', kind: 's3' },
        { id: 'ingest', label: 'Ingestion Pipeline (Spark/Flink)', kind: 'worker' },
        { id: 'kafka', label: 'Kafka (fitment.changed)', kind: 'kafka' },
        { id: 'pub', label: 'Bitmap Publisher / Indexer', kind: 'worker' },
      ],
      edges: [
        { from: 'client', to: 'cdn', label: 'selector data' },
        { from: 'client', to: 'gw', label: 'search, product page' },
        { from: 'gw', to: 'catalog', label: 'vehicle configs' },
        { from: 'gw', to: 'garage', label: 'my vehicles' },
        { from: 'gw', to: 'search', label: 'fits_only=true' },
        { from: 'search', to: 'es', label: 'filtered query' },
        { from: 'gw', to: 'fit', label: 'fitment batch' },
        { from: 'fit', to: 'redis', label: 'bitmap contains' },
        { from: 's3', to: 'ingest', label: 'feeds' },
        { from: 'ingest', to: 'db', label: 'validated facts' },
        { from: 'db', to: 'kafka', label: 'change events' },
        { from: 'kafka', to: 'pub', label: 'consume' },
        { from: 'pub', to: 'redis', label: 'rebuild bitmap' },
        { from: 'pub', to: 'es', label: 'update doc' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['garage', 'fits', 'check details', 'compatible vehicles', 'aces', 'feedback'] },
      { dimension: 'API design', keywords: ['get /v1/fitment', '/fitment/batch', 'vehicle_config_id', 'fits_only', 'feeds', 'cursor'] },
      { dimension: 'Database design', keywords: ['vehicle_config', 'fitment', 'qualifier', 'source_trust', 'many-to-many', 'primary key'] },
      { dimension: 'Scalability', keywords: ['roaring bitmap', 'bitmap', 'elasticsearch', 'fits_vehicles', 'universal', 'shard'] },
      { dimension: 'Scalability', keywords: ['local lru', 'cache', 'cdn', 'batch', 'redis', 'version'] },
      { dimension: 'Fault tolerance', keywords: ['rebuild', 'derived', 'quarantine', 'validation', 'timeout', 'replay'] },
      { dimension: 'Trade-offs', keywords: ['conflict resolution', 'eventually consistent', 'expand', 'false positive', 'returns', 'trust'] },
      { dimension: 'Communication', keywords: ['out of scope', 'p99', 'accuracy', 'assumption', 'data quality'] },
    ],
    followUps: [
      'How do you represent a part that fits "2016-2020 Honda Civic, except Type R, front axle only"?',
      'Why bitmaps? Estimate memory for 100M products with a row-per-fact design versus bitmaps.',
      'How do you show correct facet counts ("Brake pads (124)") when filtering by vehicle?',
      'A seller uploads a feed that says their phone case fits every iPhone ever made. How do you catch it?',
      'A manufacturer says a part fits; 40 customers returned it saying it does not. What does the system do?',
      'How would you extend this to "ink cartridges for my printer" without new infrastructure?',
      'A vehicle config in the catalog is split into two (new trim discovered). What migrations happen?',
    ],
    whatIf: [
      'A distributor republishes its entire 1B-row catalog overnight with only 0.5% actual changes.',
      'The Fitment Service has a 10-minute outage on Black Friday.',
      'Legal requires showing the data source for every "fits" badge in the EU.',
      'Product wants to recommend "other parts owners of your car bought" using fitment data.',
      'Redis serving cluster is lost completely and must be rebuilt.',
    ],
    next: ['amazon', 'hld-ads-social-feed'],
  },
  // ───────────────────────────────────────────── Facebook Marketplace
  {
    slug: 'facebook-marketplace',
    kind: 'HLD',
    title: 'Build a Marketplace Feature for Facebook',
    difficulty: 'Medium',
    tags: ['search', 'geo-indexing', 'messaging', 'trust-and-safety', 'media-storage'],
    companies: ['Facebook', 'Roblox'],
    summary: 'Let users list items with photos, browse and search nearby listings with filters, message sellers, and keep scams and prohibited items out.',
    statement: `## Design Facebook Marketplace

Add a peer-to-peer marketplace to Facebook: any user can **post a listing** (title, description, price, category, condition, 1-10 photos, location) and other users **browse a personalised feed of nearby listings**, **search** with filters (keyword, category, price range, distance, condition), **save** items, and **message the seller** ("Is this still available?"). Sellers mark items as **pending / sold**. Most transactions happen offline (cash on pickup); optional **shipping + checkout** exists for some categories.

**Scale:** 1B monthly users, **300M daily active Marketplace users**, **5M new listings/day** (~20M photos/day), **~200k browse/search requests/s** at peak, 10M buyer-seller conversations/day.

**Focus on:**
- Listing creation pipeline (photo upload, moderation before going live, prohibited items, scams).
- **Geo search**: "bikes under $200 within 10 km" — indexing, ranking, freshness when an item sells.
- **Browse feed** ranking (personalised, nearby, fresh).
- Messaging between buyer and seller (reuse Messenger), with listing context.
- Trust & safety: fraud detection, seller ratings, reporting.

**Out of scope:** building Messenger itself, payments internals (assume a payments service), ads in Marketplace.`,
    functional: [
      'Create, edit, delete a listing with up to 10 photos, price, category, condition and location',
      'Listings pass automated moderation (prohibited items, spam, scam signals) before becoming visible',
      'Browse feed of nearby listings personalised by interests and recent activity',
      'Search by keyword with filters: category, price range, distance radius, condition, sort by newest/price/distance',
      'Message seller from a listing (Messenger thread tagged with listing_id); seller sees all inquiries per listing',
      'Mark as pending/sold; sold items disappear from search and feed within a minute',
      'Save listings and get notified on price drops',
      'Report listing/user; seller and buyer ratings',
    ],
    nonFunctional: [
      'Search/browse p95 < 300ms at 200k QPS',
      'New listing searchable within 1-2 minutes after passing moderation',
      'Sold/removed listing hidden from search within 60s',
      'Photo upload: resumable, 99.9% success on mobile networks; images served via CDN < 100ms',
      'Availability 99.95% for browse/search; listing creation 99.9%',
      'Location privacy: never expose a seller\'s exact address (fuzz to ~1 km)',
    ],
    clarifyingQuestions: [
      { q: 'Is it local-only?', a: 'Mostly local pickup within a radius (default 40 km), plus shipped listings visible nationally in some countries.' },
      { q: 'Does Facebook process payments?', a: 'Only for shipped items via an existing payments service; local deals are cash/offline. Keep payment internals out of scope.' },
      { q: 'How strict is moderation before go-live?', a: 'Every listing goes through automated classifiers (text + image) within seconds; borderline items go to human review; obvious violations are blocked.' },
      { q: 'How long do listings live?', a: 'Active until sold/deleted, auto-expire after 30 days unless renewed.' },
      { q: 'Should messages go through Messenger?', a: 'Yes, reuse Messenger; Marketplace creates threads with listing metadata so both sides see the item card.' },
      { q: 'What ranking signals matter?', a: 'Distance, freshness, relevance to query, user interests (categories browsed), seller quality, price competitiveness.' },
    ],
    hints: [
      'Split into: listing write path (with media + moderation), search/browse read path, and messaging.',
      'Photos dominate bytes. Use direct-to-object-storage uploads with pre-signed URLs, then async resize/transcode and CDN delivery.',
      'Nobody should see a listing that has not passed moderation. Model a listing state machine: draft → pending_review → active → pending/sold → expired/removed.',
      'Search needs geo + text + filters + sort. A search engine with geo_point fields (Elasticsearch / Unicorn-like) sharded by region works.',
      'Browse feed is a recommendation problem: retrieve candidates near the user (geo cells + categories), then rank with an ML model; cache per-user pages briefly.',
      'For freshness, publish listing changes as events (CDC → Kafka) to the indexer; for safety, run fraud models on listing, account and messaging signals.',
    ],
    sections: sections(
      `
- **Sell:** create listing with photos, price, category, location → moderation → active.
- **Buy:** browse nearby feed, search with filters, save, message seller, rate.
- **Lifecycle:** pending/sold/renew/expire; price drop notifications.
- **Trust & safety:** prohibited items, scams, fake accounts, reports, ratings.
- **Out of scope:** Messenger internals, payments internals, ads.
- **NFRs:** search p95 < 300ms at 200k QPS, freshness < 2 min, sold hidden < 60s, privacy for location.
`,
      `
~~~
Listings/day       : 5M × 2 KB metadata              = 10 GB/day → ~3.6 TB/year
Active listings    : ~5M/day × 30 days avg lifetime ≈ 150M active (searchable)
Photos/day         : 20M × 3 MB original             = 60 TB/day raw
  stored renditions: original + 4 sizes ≈ 1.5 MB/photo after compression → 30 TB/day → ~11 PB/year
Search index       : 150M active × ~3 KB doc          ≈ 450 GB (× 2 replicas ≈ 1.4 TB)
Messages           : 10M conversations/day × 5 msgs × 200 B ≈ 10 GB/day (in Messenger)
~~~

Photo storage dominates; use lifecycle policies (delete originals of sold items after 90 days, keep renditions per retention policy).
`,
      `
~~~
Browse + search : 300M DAU × ~40 requests/day ≈ 12B/day ≈ 140k/s avg, ~200k/s peak
Listing writes  : 5M/day ≈ 60/s avg, ~300/s peak (+ edits, status changes ×3)
Photo uploads   : 20M/day ≈ 230/s avg × 3 MB ≈ 700 MB/s ingress
Image views     : each browse page shows ~20 thumbnails → 4M image req/s peak (CDN, ~98% hit)
Moderation      : 5M listings + 20M images/day through classifiers ≈ 300 images/s
Messages        : 50M/day ≈ 600/s avg
~~~

The system is **extremely read-heavy** (~2,000:1 read:write) — invest in the search index and CDN.
`,
      `
~~~http
# Photos: get pre-signed upload URLs
POST /v1/marketplace/uploads  { "count": 4, "content_type": "image/jpeg" }
→ { "uploads": [{ "photo_id": "ph_1", "url": "https://upload.../signed", "expires": "+15m" }] }

# Create listing
POST /v1/marketplace/listings
Idempotency-Key: ...
{ "title": "Trek road bike 54cm", "description": "...", "price": {"amount": 350, "currency": "USD"},
  "category_id": 12, "condition": "used_good", "photo_ids": ["ph_1","ph_2"],
  "location": {"lat": 37.77, "lng": -122.41}, "delivery": ["pickup"] }
→ 202 { "listing_id": "l_9", "status": "pending_review" }

PATCH  /v1/marketplace/listings/l_9   { "price": {...} } | { "status": "sold" }
DELETE /v1/marketplace/listings/l_9

# Browse & search
GET /v1/marketplace/feed?lat=..&lng=..&cursor=
GET /v1/marketplace/search?q=bike&category=12&min_price=100&max_price=400
    &radius_km=10&condition=used_good&sort=newest&cursor=
→ { "results": [{ "listing_id", "title", "price", "thumb_url", "distance_km": 3.2 }], "next_cursor": "..." }

# Contact seller (creates/opens a Messenger thread with listing context)
POST /v1/marketplace/listings/l_9/inquiries  { "message": "Is this still available?" }
→ { "thread_id": "t_55" }

POST /v1/marketplace/listings/l_9/save
POST /v1/marketplace/listings/l_9/report { "reason": "scam" }
~~~
`,
      `
| Need | Choice | Why |
|---|---|---|
| Listings (source of truth) | **MySQL (sharded, e.g. TAO/MyRocks-style)** | Strongly consistent per listing, transactional status changes, relational to users |
| Search + geo + filters | **Elasticsearch** (or FB's Unicorn) | Inverted index, geo_distance filters, facets, sort |
| Feed candidates & features | **Redis / feature store** | Fast per-user features and candidate lists |
| Photos | **S3 / blob store (Haystack-like)** + **CDN** | Cheap, durable, massive scale |
| Change events | **Kafka** (CDC from MySQL) | Index updates, notifications, moderation, analytics |
| Saved items / price-drop watchers | **Cassandra** or MySQL keyed by user_id and listing_id | Simple KV-ish access |
| Messaging | **Messenger** (existing) | Reuse |
`,
      `
~~~sql
CREATE TABLE listing (
  listing_id BIGINT PRIMARY KEY, seller_id BIGINT NOT NULL,
  title VARCHAR(200), description TEXT, category_id INT, condition_code TINYINT,
  price_amount DECIMAL(12,2), currency CHAR(3),
  lat DOUBLE, lng DOUBLE, geo_cell BIGINT,           -- S2/H3 cell for coarse lookups
  fuzzed_lat DOUBLE, fuzzed_lng DOUBLE,              -- shown to buyers
  status ENUM('draft','pending_review','active','pending','sold','expired','removed'),
  moderation_score FLOAT, created_at, updated_at, expires_at, version INT,
  INDEX (seller_id, status));

CREATE TABLE listing_photo (listing_id, position TINYINT, photo_id, blob_key, width, height,
                            PRIMARY KEY (listing_id, position));

CREATE TABLE saved_listing (user_id, listing_id, saved_at, price_at_save, PRIMARY KEY (user_id, listing_id));
CREATE TABLE listing_watchers (listing_id, user_id, PRIMARY KEY (listing_id, user_id));  -- price-drop fan-out
CREATE TABLE seller_rating (seller_id, rater_id, listing_id, stars TINYINT, ts, PRIMARY KEY (seller_id, rater_id, listing_id));
~~~

~~~json
// Elasticsearch doc (index: listings_{region})
{ "listing_id": 9, "title": "Trek road bike 54cm", "category_id": 12, "price": 350,
  "condition": "used_good", "location": {"lat": 37.77, "lon": -122.41}, "created_at": "...",
  "seller_quality": 0.92, "status": "active", "shipping": false }
~~~
`,
      `
**Write path**
1. App requests pre-signed URLs → uploads photos directly to **blob storage** (resumable, chunked).
2. \`POST /listings\` → **Listing Service** writes listing (status = pending_review) to MySQL.
3. CDC → Kafka \`listing.events\` → **Media Pipeline** (resize to 4 renditions, strip EXIF GPS, perceptual hash for duplicate/stolen-photo detection) and **Moderation Service** (text + image classifiers for prohibited items, scam patterns, account risk).
4. Decision: approve → status = active; reject → removed + notify; borderline → human review queue.
5. Activation event → **Indexer** upserts into Elasticsearch (regional index); listing visible in ~1 min.

**Read path**
6. **Search Service** builds query: text match + \`geo_distance\` filter + filters + sort; ranks top 500 with an ML re-ranker (relevance, distance, freshness, seller quality).
7. **Feed Service**: candidate generation from user's geo cells + affinity categories + followed searches → ranking model → cached page per user (5 min).
8. **Messaging**: inquiry → Messenger API creates thread with listing attachment; seller's inbox groups by listing.
9. **Notifications**: price drop / sold → watchers via Notification Service.
`,
      `
- **CDN** for all image renditions (thumb 200px, card 400px, full 1080px); versioned keys so edits do not need purges.
- **Search result cache** (Redis) keyed by normalised (query, filters, geo cell res 6, sort, page) with 30-60s TTL — common queries ("free stuff", "couch") in a city share results.
- **Feed page cache** per user for 5 min; invalidated on strong signals (user just searched "bike").
- **Listing detail cache** (Redis, read-through) with invalidation on update events; status changes delete the key so sold items do not linger.
- **Seller profile/rating** cached in local LRU.
`,
      `
- GeoDNS → nearest region; L7 LB → stateless Search/Feed/Listing services.
- Elasticsearch coordinating nodes behind LB; queries routed to the region index for the user's location.
- **Upload endpoints** separate from API endpoints (different scaling profile: long-lived uploads).
- Moderation and media workers scale on queue depth independently of user traffic.
`,
      `
- **\`listing.events\`** (created, updated, status_changed, removed), key = listing_id → ordered per listing so the indexer applies updates in order (with version check).
- Consumers: Media Pipeline, Moderation, Indexer, Notification (price drop, saved item sold), Analytics, Fraud.
- **Human review queue** (priority queue by risk × reach).
- **Expiry scheduler**: daily job marks listings past expires_at as expired and emits events (or a delay queue per listing).
- Retries with DLQ for failed image processing; listing stays pending_review until media succeeds.
`,
      `
- **MySQL listings** sharded by listing_id (hash) → even writes; seller's listings via secondary index table keyed by seller_id.
- **Elasticsearch** indexes per region (country/metro) — queries are local, so a user's search touches one regional index; each index sharded by listing_id with routing.
- Very large metros (LA, São Paulo) get more shards; national shipped listings in a separate index queried in parallel.
- **Blob storage** keyed by photo_id hash.
- **Watchers** sharded by listing_id for price-drop fan-out.
`,
      `
- MySQL: primary + semi-sync replica + async cross-region replicas; reads for listing detail from replicas (with version to avoid showing stale "sold" state on the seller's own view: read-your-writes from primary).
- Elasticsearch: 1-2 replicas per shard; snapshots to blob storage.
- Blob storage: erasure-coded / 3x replicated across AZs; cross-region for durability.
- Kafka: RF=3.
`,
      `
- **Images are 95%+ of bytes**: CDN with high hit ratio, WebP/AVIF renditions, responsive sizes, lazy loading.
- Thumbnails pre-generated at upload; no on-the-fly resizing at origin.
- Static web assets via CDN.
- Search/feed JSON not CDN-cached (personalised, location-specific), but category landing pages for logged-out SEO can be cached briefly.
`,
      `
- **Listing record:** strongly consistent in MySQL per listing (status transitions with version check: \`UPDATE ... SET status='sold' WHERE listing_id=? AND version=?\`).
- **Search index:** eventually consistent (< 60s); indexer applies updates in version order and ignores stale ones.
- **Sold items in search:** result service does a lightweight status check (batch cache lookup) for the top results before returning, so a just-sold item is filtered even if the index lags.
- **Moderation gate:** a listing is never indexed until status = active; removal events take priority (separate high-priority topic) so takedowns propagate in seconds.
`,
      `
- Browse/search degrade gracefully: if ranking model is slow, fall back to distance + recency sort; if Elasticsearch region is degraded, serve cached results.
- Listing creation can queue during moderation backlog (status pending_review) — users see "under review".
- Multi-AZ everywhere; region failover with cross-region replicas of MySQL and ES snapshots.
- Messaging depends on Messenger's own availability.
`,
      `
- **Media pipeline failure:** retries with backoff; after N failures notify seller to re-upload.
- **Moderation model outage:** fall back to rules + hold listings in pending_review (fail closed for safety) or allow low-risk sellers through (fail open with post-hoc review) — a policy decision.
- **Indexer lag:** monitor consumer lag; status check on top results hides sold/removed items anyway.
- **Scam waves** (same photos, new accounts): perceptual hash matches, account age, velocity rules; rapid takedown pipeline.
- **Duplicate listing submissions:** Idempotency-Key on create.
`,
      `
- Read path scales horizontally (ES replicas, caches, CDN); write path is small.
- Regional partitioning of the index keeps query fan-out bounded.
- Feed ranking: two-stage (cheap candidate retrieval → expensive ranking on ~500 items).
- Media pipeline scales on queue depth; GPUs for image classifiers.
- 10x listings: more ES shards per region; tiered storage for old photos.
`,
      `
- **Geo + text queries in dense metros** → pre-filter by geo cells, limit radius, regional shards.
- **Image processing and classification** throughput → async, batched, GPU workers.
- **Hot listings** (viral free couch) → inquiry rate limits, auto-reply "still available?" templates.
- **Index freshness for status changes** → priority topic for removals/sold, status check on serving.
- **Human review capacity** → prioritise by risk × expected views.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Moderation timing | Post-publish review | **Pre-publish automated + async human** | Safety first; seconds of delay acceptable |
| Search engine | DB geo queries (PostGIS) | **Elasticsearch regional indexes** | Text + geo + facets at 200k QPS |
| Freshness | Synchronous index on write | **CDC → Kafka → indexer** + status check | Decoupled, resilient |
| Photo upload | Through API servers | **Pre-signed direct upload** | Offloads bandwidth |
| Location | Exact coordinates | **Fuzzed ~1 km** for display | Privacy vs precision |
| Messaging | Build new chat | **Reuse Messenger** with listing context | Less to build, users already there |
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'Facebook App / Web', kind: 'client' },
        { id: 'cdn', label: 'CDN (listing photos)', kind: 'cdn' },
        { id: 'gw', label: 'API Gateway', kind: 'apigateway' },
        { id: 'listing', label: 'Listing Service', kind: 'microservice' },
        { id: 'db', label: 'MySQL (listings, saves, ratings)', kind: 'mysql' },
        { id: 'blob', label: 'Blob Storage (photos)', kind: 'objectstorage' },
        { id: 'kafka', label: 'Kafka (listing.events via CDC)', kind: 'kafka' },
        { id: 'media', label: 'Media Pipeline (resize, EXIF strip)', kind: 'worker' },
        { id: 'mod', label: 'Moderation Service (classifiers + review)', kind: 'microservice' },
        { id: 'indexer', label: 'Search Indexer', kind: 'worker' },
        { id: 'es', label: 'Elasticsearch (regional listing index)', kind: 'elasticsearch' },
        { id: 'search', label: 'Search + Feed Service (ranking)', kind: 'search' },
        { id: 'redis', label: 'Redis (result + listing cache)', kind: 'redis' },
        { id: 'msg', label: 'Messenger (inquiries)', kind: 'microservice' },
        { id: 'notif', label: 'Notification Service', kind: 'notification' },
      ],
      edges: [
        { from: 'client', to: 'blob', label: 'pre-signed upload' },
        { from: 'client', to: 'cdn', label: 'view photos' },
        { from: 'cdn', to: 'blob', label: 'origin' },
        { from: 'client', to: 'gw', label: 'API' },
        { from: 'gw', to: 'listing', label: 'create/update' },
        { from: 'listing', to: 'db', label: 'write' },
        { from: 'db', to: 'kafka', label: 'CDC' },
        { from: 'kafka', to: 'media', label: 'process photos' },
        { from: 'kafka', to: 'mod', label: 'moderate' },
        { from: 'mod', to: 'listing', label: 'approve/reject' },
        { from: 'kafka', to: 'indexer', label: 'active listings' },
        { from: 'indexer', to: 'es', label: 'upsert' },
        { from: 'gw', to: 'search', label: 'search/feed' },
        { from: 'search', to: 'es', label: 'geo + text query' },
        { from: 'search', to: 'redis', label: 'cache' },
        { from: 'gw', to: 'msg', label: 'inquiry thread' },
        { from: 'kafka', to: 'notif', label: 'price drop / sold' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['listing', 'photos', 'search', 'filters', 'message seller', 'sold', 'report'] },
      { dimension: 'API design', keywords: ['post /v1/marketplace/listings', 'pre-signed', 'cursor', 'radius_km', 'inquiries', 'idempotency-key'] },
      { dimension: 'Database design', keywords: ['mysql', 'listing_id', 'status', 'seller_id', 'elasticsearch', 'geo_point'] },
      { dimension: 'Scalability', keywords: ['geo_distance', 'regional', 'shard', 'cdn', 'cache', 'read-heavy'] },
      { dimension: 'Fault tolerance', keywords: ['retries', 'dlq', 'fallback', 'replica', 'pending_review', 'snapshots'] },
      { dimension: 'Trade-offs', keywords: ['moderation', 'pre-publish', 'eventually consistent', 'fuzzed', 'reuse messenger', 'cdc'] },
      { dimension: 'Communication', keywords: ['out of scope', 'p95', 'privacy', 'trust & safety', 'state machine'] },
    ],
    followUps: [
      'Walk me through what happens between a seller tapping Publish and a buyer 5 km away seeing the listing in search.',
      'An item is marked sold. How do you make sure it disappears from search results within a minute?',
      'How would you rank the browse feed for a user who has never used Marketplace?',
      'How do you detect a scammer who reposts the same stolen iPhone photos from 50 new accounts?',
      'How do you protect seller location privacy while still sorting by distance?',
      'Why pre-signed uploads instead of sending photos through your API servers?',
      'How do you implement price-drop notifications for an item saved by 20,000 users?',
    ],
    whatIf: [
      'The image moderation classifier goes down for 2 hours.',
      'A regional Elasticsearch cluster loses half its nodes during peak browsing.',
      'Regulators require removing all listings in a newly prohibited category within 1 hour across all regions.',
      'A holiday weekend triples listing creation rate and the media pipeline falls behind.',
      'Product launches nationwide shipping, so search must cover the whole country, not 40 km.',
    ],
    next: ['ecommerce-parts-compatibility', 'instagram'],
  },
  // ───────────────────────────────────────────── Ads in Social Feed
  {
    slug: 'hld-ads-social-feed',
    kind: 'HLD',
    title: 'Develop an Ads Management and Display System for a Social Feed',
    difficulty: 'Hard',
    tags: ['ad-serving', 'real-time-bidding', 'stream-processing', 'budget-pacing', 'low-latency'],
    companies: ['Facebook', 'Google', 'Amazon', 'Pinterest'],
    summary: 'Let advertisers create targeted campaigns with budgets, and insert relevant ads into the feed via a low-latency auction with pacing, frequency caps and accurate billing.',
    statement: `## Design an Ads Management and Display System for a Social Feed

Advertisers use an **Ads Manager** to create campaigns → ad sets → ads: choose an objective (clicks, conversions), **targeting** (age, location, interests, custom audiences), **budget** (daily or lifetime, e.g. $500/day), **bid strategy** (max CPC, target CPA, auto bid), schedule, and creatives (image/video + text). Ads go through **review** before delivery.

When a user scrolls the feed, the feed service asks the **ad server** for ads for slots (e.g. every 5th post). The ad server must, within **~100ms**, find eligible ads (targeting, budget left, frequency cap), predict **CTR/CVR**, run an **auction** (rank by bid × predicted rate × quality), and return winners. Impressions and clicks are logged, **billed**, deducted from budgets in near real time, and reported back to advertisers.

**Scale:** 3B users, 10M active advertisers, **20M active ads**, **2M ad requests/s** at peak (each filling 1-3 slots), **10B impressions/day**, ~200M clicks/day.

**Focus on:** ad retrieval (targeting index), auction and ranking, **budget pacing** (don't spend the daily budget by 9am; don't overspend), frequency capping, event pipeline with **dedupe and fraud filtering**, billing accuracy, and reporting.

**Out of scope:** ML model training details (treat CTR/CVR models as a service), creative design tools, external ad exchanges.`,
    functional: [
      'Advertisers create campaigns/ad sets/ads with objective, targeting, budget, bid strategy, schedule and creatives',
      'Ad review (automated + human) before an ad becomes eligible',
      'Ad request: given user + context, return up to N ranked ads for feed slots in < 100ms',
      'Targeting: demographics, geo, interests, custom/lookalike audiences, exclusions',
      'Auction: rank by bid × predicted action rate + quality; charge via second-price/VCG-style pricing',
      'Budget pacing and hard budget caps (daily and lifetime), plus frequency caps per user per ad',
      'Log impressions, viewable impressions, clicks, conversions; dedupe and filter invalid traffic',
      'Near-real-time reporting dashboards (spend, impressions, CTR, CPA) and monthly invoicing',
    ],
    nonFunctional: [
      'Ad serving p99 < 100ms end-to-end (retrieval + ranking + auction) at 2M req/s',
      'Overspend < 1% of daily budget; underdelivery minimised via pacing',
      'Billing events exactly-once after dedupe; no lost clicks (money)',
      'Reporting freshness < 5 minutes for spend/impressions; final billing reconciled daily',
      'Ad serving availability 99.99%; if ads fail, feed shows organic content (fail open to no ads)',
      'Campaign changes (pause, budget edit) effective within ~1 minute',
    ],
    clarifyingQuestions: [
      { q: 'What pricing model?', a: 'Advertisers bid per objective (CPC, CPM, or optimised CPA); internally everything converts to an expected value per impression (eCPM) for the auction. Charging uses a second-price-style rule.' },
      { q: 'How many ads per feed load?', a: 'Feed asks for ads for 1-3 slots per page; ad load is controlled by the feed (e.g. 1 in 5 posts, never two in a row).' },
      { q: 'How strict is the budget?', a: 'Daily budgets may be exceeded slightly (up to ~1-2% from in-flight auctions) but advertisers are never billed above budget; lifetime budgets are hard caps.' },
      { q: 'Do we need real-time targeting on fresh signals?', a: 'User features update within minutes (recent interests); audience membership (custom lists) within hours is acceptable.' },
      { q: 'How fast must pause take effect?', a: 'Within ~1 minute globally (advertisers pause bad creatives urgently).' },
      { q: 'What about invalid clicks?', a: 'Filter bots, duplicate clicks and click farms before billing; refund detected fraud later.' },
    ],
    hints: [
      'Separate the control plane (Ads Manager, campaign DB, review) from the data plane (ad serving at 2M req/s) and the event/billing pipeline.',
      'You cannot score 20M ads per request. Build an inverted targeting index (e.g. geo:US, age:25-34, interest:running → ad_set ids) to retrieve a few thousand candidates.',
      'Rank candidates in stages: cheap filters (budget, frequency cap, pacing) → light model → heavy CTR/CVR model on top ~200 → auction on eCPM = bid × pCTR (× pCVR) + quality.',
      'Budget pacing: spread spend through the day with a pacing multiplier/throttle per ad set, updated every few seconds from real spend; reserve or check budget so many ad servers don\'t overspend.',
      'Impression and click events go to Kafka; a stream processor dedupes (event_id), filters invalid traffic, aggregates spend per ad set, and feeds the budget service and reporting.',
      'Billing must be exact: idempotent event ids, exactly-once aggregation (Flink checkpoints / transactional sinks), and a daily batch reconciliation against raw logs.',
    ],
    sections: sections(
      `
- **Control plane:** Ads Manager (campaign → ad set → ad), targeting, budgets, bids, schedule, creatives, review.
- **Data plane:** ad request → retrieval → filtering → prediction → auction → response, < 100ms.
- **Delivery controls:** pacing, budget caps, frequency caps, ad load rules from feed.
- **Measurement:** impressions, viewability, clicks, conversions; invalid traffic filtering.
- **Money:** spend aggregation, billing, invoicing, refunds.
- **Reporting:** near-real-time dashboards; final numbers after reconciliation.
- **Out of scope:** model training, creative tools, external exchanges.
`,
      `
~~~
Ads metadata     : 20M active ads × 5 KB (targeting, bids, creative refs) = 100 GB (control-plane DB)
Serving index    : 5M active ad sets × ~1 KB of postings/features ≈ 5-10 GB per ad server shard set (in memory)
Creatives        : 20M × ~2 MB avg (images/video renditions) = 40 TB → object storage + CDN
Impression log   : 10B/day × 300 B = 3 TB/day raw (Kafka → S3, ~1 PB/year compressed to ~300 TB)
Click log        : 200M/day × 500 B = 100 GB/day
Ad request log   : 2M/s × 1 KB (for training) sampled 10% → ~17 TB/day
User features    : 3B users × 2 KB (interests, demographics, recent activity) = 6 TB → sharded feature store
Frequency caps   : 3B users × ~20 recent ad counters × 12 B ≈ 720 GB (Redis/Aerospike with TTL)
~~~
`,
      `
~~~
Ad requests      : 2M/s peak (avg ~800k/s)
Candidates/req   : ~2,000 retrieved → ~200 heavy-scored → 1-3 winners
Model inferences : 2M × 200 = 400M predictions/s → GPU/CPU inference fleet with batching
Impressions      : 10B/day ≈ 115k/s avg, ~300k/s peak
Clicks           : 200M/day ≈ 2.3k/s avg, ~6k/s peak
Spend updates    : aggregated per ad set every 1-5s → ~5M ad sets / 5s ≈ 1M counter updates/s
Ads Manager      : ~10k writes/s (edits, pauses), ~100k reads/s (dashboards)
~~~

**Latency budget (100ms):** feature fetch 10ms ‖ retrieval 10ms → filtering 5ms → light ranker 10ms → heavy ranker 40ms → auction + pacing 5ms → response; 30ms headroom.
`,
      `
~~~http
# Ads Manager (advertiser-facing, REST)
POST /v1/campaigns     { "name": "Spring Sale", "objective": "conversions", "lifetime_budget": null }
POST /v1/adsets        { "campaign_id": "c_1", "daily_budget": 500.00, "bid_strategy": "target_cpa",
                         "target_cpa": 12.00, "targeting": { "geo": ["US"], "age": [25, 44],
                         "interests": [6003139266461], "custom_audiences": ["ca_9"] },
                         "schedule": { "start": "...", "end": "..." }, "frequency_cap": { "impressions": 3, "per_days": 1 } }
POST /v1/ads           { "adset_id": "as_7", "creative": { "image_id": "img_3", "headline": "...", "cta": "SHOP_NOW" } }
PATCH /v1/adsets/as_7  { "status": "paused" }
GET  /v1/insights?level=adset&id=as_7&from=..&to=..&metrics=spend,impressions,clicks,ctr,cpa

# Feed → Ad Server (internal gRPC)
GetAds(user_id, request_id, slots=2, context={surface:"feed", device, geo, position})
  → [{ ad_id, creative_ref, tracking_token, price_hint }]

# Event beacons (client → Event Collector)
POST /v1/events  { "type": "impression" | "viewable" | "click", "tracking_token": "<signed: request_id, ad_id, user, price, ts>",
                   "event_id": "uuid", "ts": ... }
~~~

- The **tracking_token** is signed by the ad server and carries the auction price, so collectors can bill without a lookup and forged events are rejected.
`,
      `
| Need | Choice | Why |
|---|---|---|
| Campaigns/ad sets/ads (control plane) | **MySQL/Postgres** (sharded by advertiser_id) | Relational hierarchy, transactions, audit |
| Serving index | **In-memory inverted index** in ad servers, built from CDC snapshots | Microsecond retrieval, no network hops |
| User features | **Feature store** (Redis/Aerospike/Cassandra) | Low-latency KV by user_id |
| Frequency caps | **Redis/Aerospike** counters with TTL | High write rate, per-user keys |
| Budget/spend state | **Budget Service** with Redis + durable ledger | Fast reads by ad servers; durable money |
| Events | **Kafka** | 300k+/s, replay, multiple consumers |
| Stream aggregation | **Flink** | Exactly-once windows for spend and reporting |
| Reporting | **Druid / ClickHouse / Pinot** | Sliced aggregates over billions of rows |
| Raw logs & billing truth | **S3 + Spark** | Daily reconciliation, invoicing |
| Creatives | **Object storage + CDN** | Media delivery |
`,
      `
~~~sql
-- control plane (shard: advertiser_id)
campaign(campaign_id PK, advertiser_id, objective, status, lifetime_budget, created_at)
ad_set(adset_id PK, campaign_id, advertiser_id, status, daily_budget NUMERIC, lifetime_budget,
       bid_strategy, bid_amount, target_cpa, targeting JSON, schedule JSON, freq_cap JSON,
       version BIGINT, updated_at)
ad(ad_id PK, adset_id, creative_id, review_status ENUM('pending','approved','rejected'), status)
creative(creative_id PK, advertiser_id, media_key, headline, body, cta, landing_url)

-- money (append-only ledger, shard: adset_id)
spend_ledger(adset_id, window_start, impressions, clicks, spend_micros, source_batch_id,
             PRIMARY KEY (adset_id, window_start, source_batch_id))
invoice(invoice_id PK, advertiser_id, period, amount_micros, status)
~~~

~~~
# Serving index (in memory)
posting lists:  geo:US → [as_7, as_9, ...]   age:25-34 → [...]   interest:running → [...]
ad set record:  as_7 → { bid, strategy, pacing_multiplier, budget_remaining_flag, creatives[] }

# Redis
freq:{user_id}:{adset_id}  → count  (EXPIRE 86400)
budget:{adset_id}          → { spent_today_micros, daily_budget_micros, pacing_multiplier }
~~~
Money stored as integer **micros** to avoid floating-point errors.
`,
      `
**Control plane:** Ads Manager UI → Campaign API → MySQL. Creatives uploaded to object storage → **Ad Review** (classifiers + human queue). Approved/updated entities flow via **CDC → Kafka \`ads.changes\`** to the **Index Builder**, which publishes index snapshots (every few minutes) plus deltas (seconds) to ad servers.

**Data plane (per ad request):**
1. Feed Service → **Ad Server** \`GetAds(user, slots)\`.
2. Fetch user features (feature store) and frequency-cap counters (Redis) in parallel.
3. **Retrieval:** evaluate targeting against the in-memory inverted index (boolean expression index) → ~2,000 eligible ad sets; drop paused/over-budget/outside schedule.
4. **Pacing filter:** probabilistic throttle using each ad set's pacing_multiplier.
5. **Light ranker** → top 200 → **Prediction Service** (pCTR, pCVR) in batched inference.
6. **Auction:** score = bid × pCTR × pCVR (for CPA) + quality/user-experience terms; pick winners respecting ad load rules; price = minimum needed to keep the slot (second price), capped by bid.
7. Return ads with **signed tracking tokens**; log request/candidates to Kafka (sampled) for training.

**Event pipeline:** Client beacons → **Event Collector** → Kafka \`ad.events\` → **Flink**: verify token, dedupe by event_id, invalid-traffic filter, aggregate spend per ad set per 10s window → **Budget Service** (updates spent, recomputes pacing) and **Reporting store** (Druid). Raw events → S3 → daily **billing reconciliation** (Spark) → invoices.
`,
      `
- **Serving index in ad server memory** — the most important "cache": no remote calls for retrieval.
- **User features**: near-cache in ad servers for very active users (TTL 1 min), feature store otherwise.
- **Budget/pacing state** pushed to ad servers every 1-5s (not fetched per request): each ad server holds pacing_multiplier and an "exhausted" bitmap for all ad sets.
- **Prediction cache** for (user, ad) pairs scored recently (scrolling back) — TTL 1-2 min.
- **Creatives** served via CDN.
- **Reporting**: dashboard queries cached for 1 min per (advertiser, level, range).
`,
      `
- Feed → Ad Server via service mesh with least-request load balancing; ad servers are **replicated shards**: each holds the full index for its region or a partition of ad sets (scatter-gather to K shards, merge top candidates).
- Prediction Service: GPU pools behind LB with request batching (dynamic batching 2-5ms).
- Event Collectors: anycast/GeoDNS edge endpoints → regional Kafka.
- Ads Manager: standard web tier, separate from the serving fleet.
`,
      `
- **\`ads.changes\`** (CDC from control plane) → index builder, review, audit; compacted per entity.
- **\`ad.events\`** (impressions, clicks, conversions) partitioned by adset_id for spend aggregation (or by user for fraud features, via a second topic).
- **\`ad.requests\`** (sampled logs) → training data.
- **\`budget.updates\`** → ad servers (pacing multipliers, exhausted flags) every 1-5s.
- Delivery: at-least-once everywhere, **exactly-once processing** in Flink via event_id dedupe state + checkpointed transactional sinks for spend.
- Conversions from advertisers' pixels/CAPI arrive hours later → attribution join (click_id) in streaming + batch.
`,
      `
- **Control-plane DB** sharded by advertiser_id.
- **Serving index**: partition ad sets across N shards (by adset_id hash), each shard replicated ~20-50x for QPS; ad request fans out to all shards of a region in parallel (each returns its top candidates).
- **Feature store and frequency caps** sharded by user_id.
- **Budget Service** sharded by adset_id.
- **Kafka/Flink** keyed by adset_id for spend; reporting store partitioned by time and advertiser.
`,
      `
- Control-plane MySQL: primary + sync replica; cross-region async replicas.
- Ad servers are stateless replicas of index snapshots; new replicas boot from the latest snapshot in object storage + replay deltas from Kafka.
- Redis/Aerospike (freq caps, budget): replicated; frequency cap loss means a user may see an ad an extra time (acceptable).
- Kafka RF=3, acks=all for ad.events (money). Raw events also copied to S3 for reconciliation.
`,
      `
- **Creative assets** (images, video renditions, multiple sizes/bitrates) served from CDN; ad responses contain CDN URLs.
- Pre-warm CDN for newly approved creatives of large campaigns (Super Bowl).
- Video ads use adaptive bitrate segments via CDN like organic video.
- Ad decisions themselves are never CDN-cached (per-user auction).
`,
      `
- **Budget is eventually consistent across ad servers** (state pushed every few seconds), so in-flight auctions can overspend briefly. Mitigations: pacing slows delivery as spend approaches budget, ad servers stop at e.g. 98% of budget, and **billing caps charges at the budget** (overspend is absorbed by the platform, not billed).
- **Lifetime budgets**: stricter — Budget Service grants each ad server shard a **spend allowance** (lease) to consume locally; when exhausted, request more. Sum of leases ≤ remaining budget.
- **Billing**: exactly-once — events dedupe on event_id; spend aggregates written with idempotent keys (adset_id, window, batch_id); daily reconciliation from raw logs is the final truth.
- **Campaign edits**: CDC → index deltas within seconds; pause is propagated with priority.
- **Frequency caps** best-effort (counters updated asynchronously on impression).
`,
      `
- **Fail open to no ads**: if the ad server misses its deadline (e.g. 100ms), the feed renders organic posts in that slot — users unaffected, revenue slightly lower.
- Ad serving per region independent; index snapshots replicated globally.
- Event collectors buffer locally (disk) if Kafka is unreachable — events are money.
- Ads Manager outage does not stop delivery (data plane uses its own index).
`,
      `
- **Prediction Service slow:** fall back to light-ranker scores or cached pCTR priors per ad.
- **Budget Service stale/unavailable:** ad servers keep last pacing state; if older than X minutes, throttle conservatively (reduce delivery) to avoid overspend.
- **Flink job failure:** restore from checkpoint; dedupe state prevents double billing; reporting lags.
- **Bad index snapshot** (e.g. paused ads appear active): canary snapshots on a few replicas, validation checks (count deltas), rollback to previous snapshot.
- **Click fraud spikes:** IVT filters in stream; post-hoc batch detection issues refunds as credits.
`,
      `
- Data plane scales by replicating index shards and inference capacity; control plane is small.
- Retrieval cost bounded by inverted index; heavy models only on top ~200.
- Event pipeline scales via Kafka partitions + Flink parallelism.
- New ad formats (stories, reels) reuse the same auction with surface-specific models and ad load rules.
`,
      `
- **Model inference** (400M predictions/s) → staged ranking, GPU batching, model distillation, caching.
- **Fan-out to index shards** → keep shards few and replicated; hedge requests to tail-latency replicas.
- **Budget hot spots** (huge advertisers) → spend leases to shards; pacing per ad set.
- **Tail latency** → strict per-stage deadlines, return best-so-far.
- **Reporting queries** over billions of events → pre-aggregated rollups (hour/day by ad set) in Druid/ClickHouse.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Retrieval | Score all ads | **Inverted targeting index → staged ranking** | Bounded latency |
| Auction pricing | First price | **Second-price / VCG-style** | Truthful bidding, stable |
| Budget enforcement | Synchronous check per impression | **Pacing + pushed state + leases** | Scales; small bounded overspend not billed |
| Billing | Stream only | **Stream (real-time) + batch reconciliation (truth)** | Fast dashboards, exact invoices |
| Failure mode | Block feed until ads ready | **Fail open to organic content** | User experience first |
| Event dedupe | Trust clients | **Signed tracking tokens + event_id dedupe + IVT filters** | Money and fraud |
`,
    ),
    reference: {
      nodes: [
        { id: 'adv', label: 'Advertiser (Ads Manager UI)', kind: 'client' },
        { id: 'user', label: 'User Feed App', kind: 'client' },
        { id: 'campaign', label: 'Campaign API', kind: 'microservice' },
        { id: 'db', label: 'MySQL (campaigns, ad sets, ads)', kind: 'mysql' },
        { id: 'review', label: 'Ad Review Service', kind: 'worker' },
        { id: 'cdc', label: 'Kafka (ads.changes, ad.events)', kind: 'kafka' },
        { id: 'index', label: 'Index Builder', kind: 'worker' },
        { id: 'feed', label: 'Feed Service', kind: 'microservice' },
        { id: 'adserver', label: 'Ad Server (retrieval + auction)', kind: 'appserver' },
        { id: 'predict', label: 'Prediction Service (pCTR/pCVR)', kind: 'microservice' },
        { id: 'features', label: 'Feature Store + Frequency Caps (Redis)', kind: 'redis' },
        { id: 'budget', label: 'Budget & Pacing Service', kind: 'microservice' },
        { id: 'collector', label: 'Event Collector', kind: 'webserver' },
        { id: 'flink', label: 'Flink (dedupe, IVT, spend aggregation)', kind: 'worker' },
        { id: 'olap', label: 'Reporting Store (Druid / Elasticsearch)', kind: 'olap' },
        { id: 's3', label: 'S3 (raw logs, billing reconciliation)', kind: 's3' },
        { id: 'cdn', label: 'CDN (creatives)', kind: 'cdn' },
      ],
      edges: [
        { from: 'adv', to: 'campaign', label: 'create/edit' },
        { from: 'campaign', to: 'db', label: 'write' },
        { from: 'db', to: 'cdc', label: 'CDC' },
        { from: 'cdc', to: 'review', label: 'new ads' },
        { from: 'cdc', to: 'index', label: 'changes' },
        { from: 'index', to: 'adserver', label: 'snapshots + deltas' },
        { from: 'user', to: 'feed', label: 'scroll' },
        { from: 'feed', to: 'adserver', label: 'GetAds' },
        { from: 'adserver', to: 'features', label: 'user features, freq caps' },
        { from: 'adserver', to: 'predict', label: 'score top 200' },
        { from: 'budget', to: 'adserver', label: 'pacing state' },
        { from: 'user', to: 'cdn', label: 'creative media' },
        { from: 'user', to: 'collector', label: 'impression/click beacons' },
        { from: 'collector', to: 'cdc', label: 'ad.events' },
        { from: 'cdc', to: 'flink', label: 'consume' },
        { from: 'flink', to: 'budget', label: 'spend' },
        { from: 'flink', to: 'olap', label: 'reporting' },
        { from: 'flink', to: 's3', label: 'raw logs' },
        { from: 'adv', to: 'olap', label: 'insights' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['campaign', 'ad set', 'targeting', 'budget', 'frequency cap', 'reporting', 'review'] },
      { dimension: 'API design', keywords: ['post /v1/adsets', 'getads', 'tracking_token', 'event_id', '/v1/insights', 'paused'] },
      { dimension: 'Database design', keywords: ['mysql', 'ledger', 'micros', 'feature store', 'druid', 'advertiser_id'] },
      { dimension: 'Scalability', keywords: ['inverted index', 'retrieval', 'staged ranking', 'top 200', 'replicated', 'shard'] },
      { dimension: 'Scalability', keywords: ['kafka', 'flink', 'batching', 'gpu', 'in-memory', 'snapshot'] },
      { dimension: 'Fault tolerance', keywords: ['fail open', 'organic', 'checkpoint', 'fallback', 'canary', 'buffer'] },
      { dimension: 'Concurrency', keywords: ['overspend', 'pacing', 'lease', 'exactly-once', 'dedupe', 'idempotent'] },
      { dimension: 'Trade-offs', keywords: ['second-price', 'first price', 'ecpm', 'reconciliation', 'eventually consistent', 'invalid traffic'] },
      { dimension: 'Communication', keywords: ['latency budget', 'p99', 'out of scope', 'control plane', 'data plane'] },
    ],
    followUps: [
      'Walk me through the 100ms latency budget of a single GetAds call. Where would you cut if you were at 140ms?',
      'An advertiser sets a $100 daily budget. How do you avoid spending it all by 8am and avoid spending $130?',
      'How do you guarantee a click is billed exactly once even if the client sends the beacon three times?',
      'How do you evaluate targeting expressions like (US AND age 25-34 AND (running OR cycling)) NOT custom_audience X for 20M ads quickly?',
      'Why second-price auctions? What changes with first-price?',
      'An advertiser pauses an ad with an offensive typo. How fast does it stop showing everywhere, and why?',
      'How do you attribute a purchase that happens 3 days after a click on another device?',
    ],
    whatIf: [
      'The Prediction Service loses half its GPU capacity during peak.',
      'A bug in the index builder marks all paused ad sets as active.',
      'A click farm generates 5M fraudulent clicks on one advertiser\'s ads in an hour.',
      'The Budget Service is unreachable for 10 minutes on Black Friday.',
      'Privacy regulation removes third-party cookies and limits conversion tracking to aggregated reports.',
    ],
    next: ['news-feed', 'facebook-marketplace'],
  },
];
