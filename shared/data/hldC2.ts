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

export const hldC2: Problem[] = [
  // ───────────────────────────────────────────── Top K shared articles in time windows
  {
    slug: 'top-k-shared-articles',
    kind: 'HLD',
    title: 'Identify the K Most Shared Articles in Various Time Windows (24 hours, 1 hour, 5 minutes)',
    difficulty: 'Hard',
    tags: ['stream-processing', 'top-k', 'sliding-window', 'probabilistic-data-structures', 'caching'],
    companies: ['LinkedIn', 'Facebook', 'Twitter'],
    summary: 'Compute the top K most-shared articles over sliding 5-minute, 1-hour and 24-hour windows from a stream of ~1M share events/s.',
    statement: `## Identify the K Most Shared Articles in Various Time Windows

Every time a member shares a link to a news article on a social network (LinkedIn, Facebook, Twitter), a **share event** is emitted: article URL, sharer id, timestamp, country, language. Product wants a "Trending now" module that shows the **top K (K ≤ 100) most-shared articles** over three windows: **last 5 minutes, last 1 hour and last 24 hours**, globally and per country.

**Scale to design for**
- 500M daily active users, ~2B share events/day on average, peaks of **1M shares/s** during breaking news.
- ~50M distinct articles shared per day; the long tail is huge (most articles get 1-2 shares).
- The trending module is read by the feed service: ~200k reads/s.

**Requirements to focus on**
- Freshness: the 5-minute list must reflect shares within ~10 seconds; the 24-hour list may lag ~1 minute.
- Accuracy: approximate counts are acceptable for ranking, but the top 10 must be essentially correct.
- Robustness against spam: one bot sharing the same URL 10k times must not create a trend.

**Out of scope:** the article recommendation/personalization model, rendering the UI, and the share action itself (assume the share service already publishes events to a log).

Walk through windowing (tumbling vs sliding), how you aggregate across many machines (heavy hitters, count-min sketch, partial top-K merge), storage of results, and the trade-off between exact and approximate answers.`,
    functional: [
      'Ingest share events (article_id, user_id, ts, country, lang) from the share service',
      'Return the top K (K ≤ 100) most-shared articles for 5-minute, 1-hour and 24-hour sliding windows',
      'Support the same lists per country and per language in addition to global',
      'Return an approximate share count per article alongside its rank',
      'De-duplicate repeated shares of the same article by the same user within a window',
      'Allow ops to block-list articles/domains so they never appear in trending',
      'Keep hourly historical snapshots for "what was trending yesterday at 9am" queries',
    ],
    nonFunctional: [
      'Ingest 1M events/s at peak (≈ 23k/s average) with no back-pressure on the share service',
      'Read latency p99 < 20 ms for a top-K list at 200k reads/s',
      'Freshness: 5-min list ≤ 10 s behind real time; 24-h list ≤ 60 s behind',
      'Top-10 precision ≥ 99% vs exact counts; ranks 11-100 may be approximate (error ≤ 0.1% of window volume)',
      'Availability 99.95% for reads; serving a stale list is better than an error',
      'Memory per aggregator bounded (no per-article state for the full long tail)',
    ],
    clarifyingQuestions: [
      { q: 'Are the windows sliding or tumbling?', a: 'Sliding from the user’s point of view ("last 5 minutes" at any moment). We may implement them as a ring of small tumbling buckets, which is acceptable if the step is small (e.g. 10 s for the 5-minute window).' },
      { q: 'Do counts have to be exact?', a: 'No. Ranking should be right for the top of the list; counts shown to users can be rounded ("12k shares"). Approximate structures are fine.' },
      { q: 'What does "share" mean for deduplication?', a: 'Count distinct users per article per window: re-sharing the same URL by the same user counts once.' },
      { q: 'How many segments do we need lists for?', a: 'Global plus ~200 countries and ~50 languages. Not arbitrary combinations.' },
      { q: 'How is an article identified?', a: 'By canonical URL; the share service resolves redirects/UTM params and emits a stable 64-bit article_id.' },
      { q: 'Can events arrive late or out of order?', a: 'Yes, mobile clients can be delayed by minutes. Use event time with a watermark; drop events older than the window.' },
    ],
    hints: [
      'Start with the numbers: 2B events/day, 1M/s peak, 50M distinct articles. Can a single machine hold an exact counter for every article for 24 hours?',
      'Separate the problem into two parts: counting per article per time bucket, and selecting the top K from those counts.',
      'A sliding window can be built from small tumbling buckets: 30 × 10 s buckets for 5 minutes, 60 × 1 min for 1 hour, 96 × 15 min for 24 hours. Add the newest bucket, subtract the oldest.',
      'Partition the Kafka topic by article_id so each aggregator owns a disjoint set of articles; each computes a local top K, then a merger combines local lists. Why is merging local top-Ks exact when partitioned by key?',
      'For memory-bounded counting of the long tail use a count-min sketch plus a min-heap of heavy hitters (or Space-Saving / Misra-Gries). For distinct users per article use a HyperLogLog or a short-lived set.',
      'Write the finished lists to Redis sorted sets keyed by window and segment, and serve them through an in-process cache. Think about the Lambda pattern: a batch job over S3 recomputes exact 24-hour results to correct the streaming approximation.',
    ],
    sections: sections(
      `
**Functional (agreed with the interviewer)**
- Ingest share events from Kafka topic **shares** (article_id, user_id, ts, country, lang).
- Query: top K (K ≤ 100) by window ∈ {5m, 1h, 24h} and segment ∈ {global, country, lang}.
- Distinct-user counting per article per window; block-list support.
- Hourly snapshots retained for 30 days.

**Non-functional**
- 1M events/s peak ingest, 200k reads/s, p99 < 20 ms reads.
- Freshness: 10 s for 5m, 60 s for 24h.
- Approximate counts acceptable; top-10 must be right.

**Out of scope:** personalization, the share UI, article metadata service (we call it to hydrate titles/thumbnails).

The key insight to say out loud: **reads are cheap and few (a handful of precomputed lists), writes are a massive stream**, so precompute everything and never compute top-K at read time.
`,
      `
**Events:** 2B/day × ~100 B (ids, ts, country, lang, serialization) = **200 GB/day** raw in Kafka; 7-day retention × RF 3 ≈ **4.2 TB**.

**Distinct articles:** 50M/day. An exact 24h counter map: 50M × (8 B id + 8 B count + ~40 B hash overhead) ≈ **2.8 GB**. Feasible spread over many aggregators, but multiplied by buckets and segments it explodes:

~~~
24h window as 96 × 15-min buckets
per bucket distinct articles ≈ 3M  → 96 × 3M × 56 B ≈ 16 GB per segment
× 250 segments (country/lang)       → ~4 TB: far too much exact state
~~~

So: exact counts only for the **global** segment (sharded by article), and **count-min sketch + heavy-hitter heap** for per-segment buckets.

**Count-min sketch sizing:** ε = 0.001 (error ≤ 0.1% of window total), δ = 0.001 → width = e/ε ≈ 2,720, depth = ln(1/δ) ≈ 7 → 19k counters × 4 B ≈ **76 KB per bucket per segment**. 250 segments × 96 buckets × 76 KB ≈ **1.8 GB** total. Very cheap.

**Output:** 3 windows × 251 segments × 100 entries × ~50 B ≈ **3.8 MB** of results. Fits in any cache.
`,
      `
~~~
Average ingest : 2B / 86,400 s ≈ 23k events/s
Peak ingest    : 1M events/s (breaking news, ~40x average)
Reads          : 200k/s (feed module), all on ~750 precomputed lists
~~~

**Kafka throughput at peak:** 1M × 100 B = **100 MB/s** in; with 3 consumer groups (stream aggregators, raw archiver, spam filter) ≈ 300 MB/s out. 64 partitions → ~1.6 MB/s per partition, comfortable.

**Aggregator CPU:** each event updates 1 exact counter (global), 2 sketches (country, lang) × 7 hashes, and a HyperLogLog for distinct users: ~1-2 µs per event → 1M/s needs only a few cores of pure work; budget **32 aggregator pods** for headroom and partition parallelism.

**Read path:** 200k reads/s of 750 hot keys → served from the in-process cache of the Trending API (refresh every 5 s); Redis sees only a few hundred refreshes/s. Essentially zero load.
`,
      `
~~~http
GET /v1/trending?window=5m|1h|24h&segment=global|country:IN|lang:en&k=20
→ 200 {
  "window": "1h", "segment": "country:IN", "as_of": "2026-12-24T10:15:30Z",
  "items": [ { "rank": 1, "article_id": "8812...", "shares": 48210, "approx": true }, ... ]
}

GET /v1/trending/history?window=1h&segment=global&at=2026-12-23T09:00:00Z
→ snapshot from Postgres

POST /v1/trending/blocklist   (ops only)
{ "article_id": "8812...", "reason": "spam" }   → 204
~~~

**Internal (event producer → Kafka, not HTTP):**
~~~
topic: shares   key: article_id
value: { article_id, user_id, event_ts, country, lang, client }
~~~

- The read API is a pure lookup and **never** computes top-K on request.
- as_of tells clients how fresh the list is; clients may hide the module if as_of is older than 2 minutes.
- Responses are cacheable: Cache-Control: max-age=5.
`,
      `
| Data | Store | Why |
|---|---|---|
| Raw share events | **Kafka** (7 days) → **S3 Parquet** | Replayable log; cheap long-term for batch recompute |
| In-flight window state | Aggregator memory + **RocksDB** state (Flink) checkpointed to S3 | Microsecond updates, recoverable |
| Published top-K lists | **Redis** sorted sets (ZSET) | Sub-ms reads, atomic swap of a whole list |
| Hourly snapshots | **Postgres** | Tiny volume, simple history queries |
| Article metadata (title, image) | Existing article service + cache | Not ours to own |

Why not a database counter table (UPDATE counts SET n = n + 1)? At 1M/s with skew (a viral article gets 50k shares/s) row-level contention would melt any OLTP DB. Counting belongs in a **stream processor** with local state.
`,
      `
**Redis keys (results)**
~~~
trend:{window}:{segment}          → ZSET  member=article_id  score=count   (top 100 only)
trend:{window}:{segment}:meta     → HASH  as_of, version, total_shares
blocklist:articles                → SET   article_id
~~~
Lists are written to a new key trend:1h:global:v{n} and then RENAME'd over the live key, so readers never see a half-built list (atomic swap).

**Aggregator state (per partition, RocksDB)**
~~~
bucket_counts[(granularity, bucket_start, article_id)] → int
hll[(bucket_start, article_id)]                        → HyperLogLog (distinct users, ~1.5 KB)
cms[(bucket_start, segment)]                           → count-min sketch 7 × 2720
heavy_hitters[(bucket_start, segment)]                 → min-heap of top 200 candidates
~~~

**Snapshots (Postgres)**
~~~sql
CREATE TABLE trending_snapshot (
  window_name TEXT, segment TEXT, snapshot_at TIMESTAMPTZ,
  rank SMALLINT, article_id BIGINT, shares BIGINT,
  PRIMARY KEY (window_name, segment, snapshot_at, rank)
);
~~~
`,
      `
~~~
Share Service → Kafka "shares" (keyed by article_id, 64 partitions)
   ├─► Spam/Dedup Filter (drops bots, repeat shares, pre-aggregates)  → Kafka "shares.clean"
   │       └─► Window Aggregators (Flink, 64 tasks): per-article bucket counts,
   │               sliding windows 5m/1h/24h, local top K per window+segment
   │                   └─► Kafka "local-topk" → Top-K Merger
   │                           └─► Redis (trend:* keys)  → Trending API → Feed
   └─► Archiver → S3 Parquet → Batch Recompute (Spark, hourly) → exact 24h top-K → Redis/Postgres
~~~

**Sliding windows via ring buffers of tumbling buckets:** 5m = 30 buckets × 10 s, 1h = 60 × 1 min, 24h = 96 × 15 min. Each aggregator keeps a running total per article per window: on every bucket roll, **add the closing bucket, subtract the expiring bucket**. Cost is O(articles in the two buckets), not O(window). Error is at most one bucket step.

**Two-stage top-K:** because Kafka is partitioned by article_id, each article lives on exactly one aggregator, so each emits its **local top K** every step; the merger takes the union (64 × 100 entries) and selects the global top K. This is **exact** for the global segment (no article's count is split across partitions).

**Per-segment lists:** same pattern, but each aggregator keeps a count-min sketch + heavy-hitters heap per (segment, bucket) to bound memory for 250 segments. The sketch estimates counts; the heap remembers which keys are candidates (a sketch alone cannot enumerate keys).

**Lambda correction:** the Spark job recomputes exact 1h/24h counts from S3 hourly and overwrites the slower lists, fixing any streaming drift (late events, restarts). The streaming path is the speed layer.
`,
      `
- **Result cache:** the finished lists are tiny (~3.8 MB total). The Trending API keeps every list **in-process cache**, refreshed every 5 s from Redis (pub/sub notification on version change). 200k reads/s never touch the network.
- **Redis** is the source of truth for published lists; RENAME gives atomic swaps.
- **Hydration cache:** article titles/thumbnails cached in a local LRU (top 10k articles) with 10-minute TTL. Trending articles are by definition hot, so hit rate is ~99%.
- **CDN/edge** cache of the public endpoint with max-age=5 for logged-out pages.
- No invalidation problem: lists are versioned and replaced, never mutated in place.
`,
      `
- **Producers → Kafka:** the client library spreads load across brokers by partition leader; no LB needed.
- **Kafka → aggregators:** the consumer group assigns partitions; each Flink task owns a fixed partition set. Hot articles cannot be "load balanced" by key routing, which is handled by **pre-aggregation** (see Sharding).
- **Trending API:** stateless pods behind an **L7 load balancer** (round-robin), autoscaled on RPS. Since every pod has the full result set in memory, any pod serves any request.
- **Regional:** GeoDNS routes readers to the nearest region; each region has a Redis read replica fed by the central merger.
`,
      `
**Kafka is the backbone.**
- **shares** (raw): key = article_id, 64 partitions, RF 3, 7-day retention. Keying by article keeps all events for an article on one partition → exact per-article counting without cross-node coordination.
- **shares.clean** (after spam/dedup filter): same key.
- **local-topk**: each aggregator publishes its local top K per (window, segment) every step (10 s for 5m, 60 s for 1h/24h). One batched message per aggregator per step.
- **trend-updates**: merger publishes "list version changed" so API pods refresh.

**Delivery semantics:** Flink with Kafka source + checkpoints gives **exactly-once** state updates; the sink to Redis is idempotent (versioned key + RENAME), so restarts do not double count.

**Event time + watermarks:** watermark = max event_ts − 30 s; late events go into the correct bucket if that bucket is still inside the window, otherwise they are dropped and counted in a late_events metric.
`,
      `
- **Ingest partitions by article_id** (hash mod 64). Uniform for the long tail, but one viral article puts all its events on one partition (hot key).
- **Hot-key mitigation:** the stateless filter stage does **local combining (pre-aggregation)**: it sums counts per article per 1-second micro-batch before forwarding, so a 50k/s article becomes 1 message/s per filter instance. Alternatively **salt** hot keys (article_id#0..#7) and sum the salted partials in the merger.
- **Segments** are not sharding keys; each aggregator keeps sketches for all segments for its own articles, and the merger merges by segment. Count-min sketches are **mergeable** (cell-wise sum), which is why we chose them.
- **Redis results** are tiny: one primary + replicas; no sharding needed. If segments grow to thousands, shard by hash(segment).
`,
      `
- **Kafka:** RF = 3, min.insync.replicas = 2, acks = all on the clean topic. A broker loss loses nothing.
- **Flink state:** incremental RocksDB checkpoint every 30 s to S3; a failed task restores from the last checkpoint and **replays Kafka from the checkpointed offsets**, so no lost or double-counted events.
- **Redis:** primary + 2 replicas with Sentinel failover; cross-region read replica per region.
- **Postgres snapshots:** standard streaming replica; data is reconstructable from S3 anyway.
- **S3** raw archive is the ultimate source of truth for recomputation.
`,
      `
- Trending is shown inside the feed; the **API response** (a small JSON) is cacheable at the CDN edge for logged-out/global views with max-age=5 and stale-while-revalidate=30.
- Segment-specific lists for logged-in users are served from regional API pods (in-memory), not CDN.
- Article thumbnails in the module are served from the existing image CDN.
- The CDN shields origin during traffic spikes caused by the very breaking news we are measuring.
`,
      `
- **Eventual consistency is fine:** different users may see the list from 5 s ago vs now. The as_of field makes this explicit.
- **Atomic list swap:** a reader must never see half of an old list and half of a new one → write to a versioned key and RENAME.
- **Cross-window consistency:** the 5m list may contain an article not yet in the 1h list (different update cadences). Acceptable; document it.
- **Exactly-once counting** inside the stream processor via checkpoint + replay; the output side is idempotent.
- **Speed vs batch:** the batch layer is authoritative for the 24h list; when it publishes, it wins (higher version).
`,
      `
- Read path depends only on in-process memory + Redis; if aggregation stops, readers keep serving the **last published list** with an older as_of (stale, degraded, not down).
- If the 5m list is older than 10 minutes, the API returns the 1h list instead (graceful fallback).
- Multi-AZ Kafka, Flink JobManager HA (Kubernetes leader election), Redis Sentinel.
- Multi-region: aggregation runs in one primary region (global counting needs all events); a warm standby region consumes a MirrorMaker copy of the topic and can take over in minutes.
`,
      `
- **Aggregator crash:** Flink restores from checkpoint (≤ 30 s of replay). During recovery the lists freeze (stale but available).
- **Late events after an outage:** a mobile network outage delivers 10 minutes of events late → they land in the correct 1h/24h buckets; for the 5m window they are dropped (would distort "now").
- **Spam burst:** the filter enforces per-user dedup (Redis SET NX user:article with TTL 24 h, or a Bloom filter per bucket) and a per-domain rate cap; an article needs ≥ N distinct users before it is eligible.
- **Merger failure:** stateless; any replica recomputes from the latest local-topk messages.
- **Bad deploy that miscounts:** the batch layer recomputes from S3 and overwrites; Kafka replay lets us rebuild streaming state after a fix.
`,
      `
- **10x events (10M/s):** add Kafka partitions and Flink parallelism; pre-aggregation makes per-task load proportional to distinct articles, not raw events.
- **More windows** (7 days, 30 days): do not keep fine buckets; compute from hourly rollups in the batch layer (top-K of sums of 1h exact counts).
- **More segments:** count-min sketches are fixed size per segment, so memory grows linearly and predictably.
- **More readers:** stateless API with in-memory results scales linearly; CDN for anonymous traffic.
`,
      `
- **Hot article skew** on a single partition → combining/salting as above.
- **24h window state:** 96 buckets × millions of articles → exact counting only for global, sketches for segments, and evicting articles whose window total drops below 10% of the current top-K threshold.
- **Merger fan-in:** 64 local lists × 750 (window, segment) pairs per step is small, but batch them into one message per aggregator per step.
- **Distinct-user counting:** exact sets per article are expensive → HyperLogLog (≈ 1.6% error at 1.5 KB) per article per bucket, kept only for heavy-hitter candidates.
- **Thundering herd** on Redis when every API pod refreshes at the same second → jitter the refresh interval.
`,
      `
| Decision | Option A | Option B | Choice |
|---|---|---|---|
| Counting | Exact hash map per article | Count-min sketch + heavy-hitter heap | **Exact for global (sharded by key), sketch for 250 segments** |
| Window | True sliding (per-event expiry) | Ring of tumbling buckets | **Buckets**: bounded memory, error ≤ one bucket step |
| Top-K merge | Send all counts to one node | Local top K then merge | **Local top K**: exact when partitioned by article_id |
| Freshness vs accuracy | Streaming only | Lambda (stream + batch) | **Lambda**: speed layer for 5m, batch corrects 24h |
| Distinct users | Exact sets | HyperLogLog | **HLL**: 1.6% error is invisible in a ranking |
| Serving | Compute on read | Precompute + cache | **Precompute**: 750 lists total |

Main point: approximate structures (count-min sketch, HyperLogLog, heavy hitters / Space-Saving) trade a bounded, small error for orders-of-magnitude less memory, which is exactly right for a ranking.
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'Share clients (web/mobile)', kind: 'client' },
        { id: 'share', label: 'Share Service', kind: 'microservice' },
        { id: 'kafka', label: 'Kafka (shares topic, keyed by article_id)', kind: 'kafka' },
        { id: 'filter', label: 'Spam & Dedup Filter (pre-aggregation)', kind: 'worker' },
        { id: 'agg', label: 'Window Aggregators (Flink, sliding buckets)', kind: 'worker' },
        { id: 'merger', label: 'Top-K Merger', kind: 'worker' },
        { id: 'redis', label: 'Redis (trend:{window}:{segment} ZSETs)', kind: 'redis' },
        { id: 'api', label: 'Trending API', kind: 'microservice' },
        { id: 'feed', label: 'Feed Service', kind: 'appserver' },
        { id: 's3', label: 'S3 (raw share archive)', kind: 's3' },
        { id: 'batch', label: 'Batch Recompute (Spark hourly)', kind: 'worker' },
        { id: 'pg', label: 'Postgres (trending snapshots)', kind: 'postgres' },
      ],
      edges: [
        { from: 'client', to: 'share', label: 'share article' },
        { from: 'share', to: 'kafka', label: 'publish event' },
        { from: 'kafka', to: 'filter', label: 'consume' },
        { from: 'filter', to: 'agg', label: 'clean events' },
        { from: 'agg', to: 'merger', label: 'local top-K' },
        { from: 'merger', to: 'redis', label: 'atomic swap' },
        { from: 'api', to: 'redis', label: 'refresh lists' },
        { from: 'feed', to: 'api', label: 'GET /trending' },
        { from: 'kafka', to: 's3', label: 'archive' },
        { from: 's3', to: 'batch', label: 'read hourly' },
        { from: 'batch', to: 'redis', label: 'exact 24h list' },
        { from: 'batch', to: 'pg', label: 'snapshots' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['5m', '1h', '24h', 'top k', 'segment', 'country', 'freshness'] },
      { dimension: 'API design', keywords: ['get /v1/trending', 'window', 'segment', 'as_of', 'blocklist'] },
      { dimension: 'Database design', keywords: ['redis', 'zset', 'sorted set', 'rocksdb', 'snapshot', 'parquet'] },
      { dimension: 'Scalability', keywords: ['count-min sketch', 'heavy hitter', 'hyperloglog', 'local top k', 'merger', 'partition'] },
      { dimension: 'Scalability', keywords: ['sliding', 'tumbling', 'bucket', 'ring', 'watermark', 'event time'] },
      { dimension: 'Concurrency', keywords: ['hot key', 'salt', 'pre-aggregation', 'combining', 'rename', 'atomic'] },
      { dimension: 'Fault tolerance', keywords: ['checkpoint', 'replay', 'exactly-once', 'stale', 'fallback', 'replica'] },
      { dimension: 'Trade-offs', keywords: ['approximate', 'exact', 'lambda', 'batch', 'speed layer', 'error'] },
      { dimension: 'Communication', keywords: ['out of scope', 'precompute', 'insight', 'main point', 'trade'] },
    ],
    followUps: [
      'Why is merging local top-K lists exact when Kafka is partitioned by article_id, and when would it stop being exact?',
      'Size the count-min sketch for 0.1% error. How do you read the top K out of a sketch, given it cannot enumerate keys?',
      'One article gets 200k shares/s. Walk through what happens on its partition and how you fix it.',
      'How would you support an arbitrary window, e.g. "top K over the last 17 minutes"?',
      'A spam ring of 5,000 accounts shares the same URL. How do you stop it from trending without blocking real news?',
      'How do you handle events that arrive 20 minutes late after a regional outage?',
      'How would you add a 7-day and 30-day window without 10x the memory?',
      'How would you make the ranking "trending" (velocity) rather than "most shared" (volume)?',
    ],
    whatIf: [
      'Breaking news drives shares to 5M/s for 10 minutes, 5x the design peak.',
      'The Flink cluster loses its checkpoint storage and must restart from scratch.',
      'Product asks for per-city lists (50k segments) instead of per-country.',
      'Legal requires an article to disappear from every trending list within 30 seconds of a takedown.',
      'A bug double-published share events for 2 hours yesterday; the 24h list must be corrected.',
    ],
    next: ['top-k-rankings', 'news-feed', 'twitter'],
  },
  // ───────────────────────────────────────────── Top K rankings (App Store, Bestsellers)
  {
    slug: 'top-k-rankings',
    kind: 'HLD',
    title: 'Top K Elements: App Store Rankings, Amazon Bestsellers, etc.',
    difficulty: 'Hard',
    tags: ['top-k', 'lambda-architecture', 'stream-processing', 'ranking', 'caching'],
    companies: ['Amazon', 'Bloomberg', 'Facebook', 'Pinterest'],
    summary: 'Build per-category leaderboards (App Store top charts, Amazon Best Sellers) that rank millions of items by a weighted, decayed score from sales, installs and ratings.',
    statement: `## Top K Elements: App Store Rankings / Amazon Bestsellers

Design the system behind **"Top Free / Top Paid / Top Grossing"** charts in an app store, or the **Amazon Best Sellers** lists. Unlike a pure "most clicked in 5 minutes" counter, the rank is a **score combining several signals** over a longer horizon:

~~~
score(item) = Σ over hours h in the last 7 days of decay(h) × (w1·purchases + w2·installs + w3·revenue − w4·refunds)
              × quality_factor(rating, uninstall rate)
~~~

**Scale**
- 300M items (products/apps) across **~30,000 categories** in a hierarchy (Electronics → Headphones → Over-ear); each item in 1-5 leaf categories.
- ~50M purchase/install events per hour at peak (~15k/s, bursts to 100k/s on Prime Day).
- Charts: top 100 per category per country (~50 countries) → **1.5M leaderboards**.
- 100k chart page views/s; item pages show "#3 in Headphones" badges (another 300k lookups/s).

**What to focus on**
- How you compute a **multi-signal, time-decayed** score for 300M items efficiently.
- **Batch + speed layers:** an hourly authoritative recompute plus near-real-time movement for items that are surging.
- Per-category leaderboards and **"rank of item X"** lookups, not just the top K.
- Anti-manipulation: fake installs/purchases used to game the charts.

**Out of scope:** search ranking, recommendations, the checkout flow itself.`,
    functional: [
      'Ingest purchase, install, revenue, refund, rating and uninstall events',
      'Compute a weighted, time-decayed score per item per country',
      'Publish top 100 per category (hierarchical) per country, refreshed at least hourly',
      'Near-real-time boost: items surging in the last 15 minutes can move up within ~5 minutes',
      'Rank lookup: "this item is #N in category C" for any item in a top 100',
      'Exclude fraudulent events (bot installs, self-purchases) from the score',
      'Keep historical charts (daily snapshots) for sellers and analytics',
    ],
    nonFunctional: [
      'Chart reads: 100k/s, p99 < 30 ms; rank-badge lookups 300k/s, p99 < 10 ms',
      'Authoritative charts recomputed hourly; speed layer movement visible within 5 minutes',
      'Ingest 100k events/s peak without loss (revenue signals must not be dropped)',
      'Availability 99.95% for reads; stale-by-one-hour is acceptable during incidents',
      'Recompute of all 1.5M leaderboards completes in < 20 minutes',
      'Deterministic, auditable ranking (sellers dispute ranks; we must explain a score)',
    ],
    clarifyingQuestions: [
      { q: 'Is the rank just raw sales counts?', a: 'No. A weighted, time-decayed blend of purchases, installs, revenue and refunds, adjusted by rating quality. Weights are owned by a ranking team and change occasionally.' },
      { q: 'How fresh must charts be?', a: 'Hourly is acceptable for the official chart; a surging item should show movement within ~5 minutes (e.g. a viral app).' },
      { q: 'Do we need the rank of every item or just the top 100?', a: 'Only the top 100 per category are displayed; badges are shown only for items that are in some top 100.' },
      { q: 'How are categories structured?', a: 'A tree up to 5 levels deep. An item listed in "Over-ear headphones" also competes in "Headphones" and "Electronics".' },
      { q: 'Per country?', a: 'Yes, ~50 storefronts. Events carry a country; an item’s score is computed per country.' },
      { q: 'What about manipulation?', a: 'Real concern: install farms and fake purchases. A fraud service scores events; flagged events are excluded and can be retroactively removed.' },
    ],
    hints: [
      'This is different from "top K in 5 minutes": the score combines multiple signals over 7 days with decay. Can you compute it incrementally rather than rescanning 7 days every hour?',
      'Exponential decay has a nice property: score_new = score_old × e^(−λΔt) + new_contribution. What does this mean for the state you keep per item?',
      'Split into a batch layer (hourly, authoritative, from the data lake) and a speed layer (streaming, last 15 minutes). How do you combine them at serving time?',
      'Per-category leaderboards: an item contributes to each ancestor category. How many leaderboard updates is that per item, and how do you select top 100 out of millions in a category cheaply?',
      'Store finished leaderboards in Redis sorted sets keyed by (country, category). ZREVRANGE for charts, ZREVRANK for badges. How big is that?',
      'Think about fraud: events can be retroactively invalidated. That is a strong argument for the batch layer recomputing from raw events rather than only incremental streaming state.',
    ],
    sections: sections(
      `
**Functional**
- Signals: purchase, install, revenue (amount), refund, rating, uninstall.
- score per (item, country), exponentially decayed with a 3-day half-life over a 7-day horizon.
- Leaderboards: top 100 per (country, category) for every node of the category tree.
- Speed layer: 15-minute surge component so viral items move within 5 minutes.
- Rank lookups for badges; daily historical snapshots; fraud exclusion.

**Non-functional**
- 100k chart reads/s, 300k badge lookups/s, p99 < 30 ms / 10 ms.
- Hourly authoritative recompute in < 20 min; no loss of revenue signals.
- Explainable: store the score components per item so support can answer "why is my app #12?".

**Out of scope:** search ranking, personalization, checkout.
`,
      `
**Events:** 50M/hour peak ≈ 1.2B/day × 150 B = **180 GB/day** raw. 2 years in S3 Parquet (≈ 5x compression) ≈ **26 TB**.

**Item score state:** 300M items × 50 countries is the naive matrix, but most items sell in a few countries: say 1B active (item, country) pairs × (8 B id + 2 B country + 4 × 8 B components + 8 B score) ≈ **50 GB**. Fits in a sharded batch job and a mid-sized Cassandra table.

**Leaderboards:**
~~~
categories 30,000 × countries 50   = 1.5M leaderboards
top 150 × ~30 B per ZSET entry      = 4.5 KB per leaderboard
1.5M × 4.5 KB                       ≈ 6.8 GB in Redis (+ overhead ≈ 12 GB)
~~~

**Category fan-out:** an average item in 2 leaf categories × depth 4 ancestors ≈ **8 leaderboards per item**. 1B (item, country) pairs × 8 = 8B candidate entries per recompute: too many to sort naively, so we need per-category threshold pruning (see Architecture).
`,
      `
~~~
Ingest avg  : 1.2B / 86,400 ≈ 14k events/s
Ingest peak : 100k events/s (Prime Day, big launches)
Chart reads : 100k/s  (1.5M distinct keys, heavily skewed to top-level categories)
Badge reads : 300k/s  (item pages; most items have no badge → negative lookup)
~~~

**Speed layer** updates: 100k events/s × 8 leaderboards = 800k ZADDs/s if naive. Instead the stream job aggregates per item per minute and only updates a leaderboard when the item could enter it (score > that category's current 100th score). That cuts writes to ~10k/s.

**Batch layer:** the hourly job reads the last hour of events (~50M rows) and the previous hour's 50 GB state → updates state, emits top 150 per leaderboard. On Spark with 200 executors this is ~10 minutes.

**Badge cache:** the 300k/s item page reads are served from a precomputed item → [(category, rank)] map in Redis plus an in-process cache (≤ 1.5M × 100 = 150M entries, ~4 GB).
`,
      `
~~~http
GET /v1/charts?country=US&category=electronics.headphones&type=top_paid&limit=100&cursor=
→ 200 { "as_of": "2026-12-24T10:00:00Z", "speed_adjusted": true,
        "items": [ { "rank": 1, "item_id": "B0C..", "movement": 3 }, ... ] }

GET /v1/items/{item_id}/ranks?country=US
→ 200 { "ranks": [ { "category": "electronics.headphones.over_ear", "rank": 3 },
                   { "category": "electronics.headphones", "rank": 11 } ] }

GET /v1/items/{item_id}/score-explain?country=US        (seller support, authz required)
→ 200 { "score": 8123.4, "weights_version": 17,
        "components": { "purchases": 812.0, "revenue": 5120.5, "refunds": 22.0, "quality": 0.93 } }

GET /v1/charts/history?country=US&category=..&date=2026-12-01
~~~

- Event ingestion is not HTTP: order, install and refund services publish to Kafka topic **commerce-events** (key = item_id).
- **movement** = rank delta vs the previous hourly chart, computed at publish time.
- Cursor pagination for charts beyond the first page; limit ≤ 100.
`,
      `
| Data | Store | Why |
|---|---|---|
| Raw events | **Kafka** (3 days) → **S3** Parquet data lake | Replay and authoritative recompute; fraud reprocessing |
| Item score state (components, decayed score) | **Cassandra** keyed by (country, item_id) | 1B rows, point reads/writes, linear scale |
| Leaderboards (top 150) | **Redis** sorted sets (ZSET) | ZREVRANGE / ZREVRANK in O(log N); ~12 GB total |
| Item → badges map | **Redis** hash (+ in-process cache) | 300k/s point lookups |
| Category tree, weights config | **Postgres** | Small, relational, versioned weights |
| Historical charts | **S3** + Athena / ClickHouse | Cheap, queryable by analysts |

Why not one big SQL ORDER BY score LIMIT 100 per category? 1.5M such queries over billions of rows every hour is enormously wasteful; precomputing with pruning is the standard approach.
`,
      `
~~~sql
-- Cassandra: score state
CREATE TABLE item_score (
  country text, item_id bigint,
  purchases_d double, installs_d double, revenue_d double, refunds_d double,  -- decayed sums
  quality double, score double, last_update timestamp,
  PRIMARY KEY ((country, item_id))
);

-- Postgres: config
CREATE TABLE category (id TEXT PRIMARY KEY, parent_id TEXT REFERENCES category(id), depth SMALLINT);
CREATE TABLE ranking_weights (version INT PRIMARY KEY, w_purchase REAL, w_install REAL,
  w_revenue REAL, w_refund REAL, half_life_hours REAL, active_from TIMESTAMPTZ);
~~~

**Redis**
~~~
lb:{country}:{category}:{type}:v{hour}   ZSET member=item_id score=final_score  (top 100 + 50 buffer)
lb:{country}:{category}:{type}           → alias string pointing at current version
badges:{country}:{item_id}               HASH category → rank
surge:{country}:{item_id}                fast-decaying 15-min score from speed layer (TTL 2h)
~~~

Keeping **150 entries** (100 + buffer) per leaderboard lets the speed layer reorder near the cut-off without a full recompute. Leaderboards are versioned so publishing is an atomic alias flip.
`,
      `
**Lambda architecture: batch layer + speed layer, merged at serving.**

**1. Ingest:** order/install/refund services → Kafka **commerce-events** (key item_id). A **Fraud Filter** consumer joins with fraud scores and emits **clean-events**; flagged events go to a quarantine topic.

**2. Batch layer (hourly, authoritative):** Spark reads the last hour of clean events from S3 + the previous item_score state:
~~~
score_new = score_old × 2^(−1h / half_life) + Σ weights × event_values
~~~
Exponential decay means we **never rescan 7 days**: O(1) state per item. The job then explodes each item into its ancestor categories (fan-out) and selects **top 150 per (country, category)** with a partitioned top-k: each partition keeps a min-heap of 150; heaps are merged per category (two-level merge for huge categories). Pruning: an item is emitted for a category only if its score ≥ 0.8 × last hour's 150th score there.

**3. Speed layer (streaming, Flink):** maintains a fast-decaying 15-minute surge score per item; when batch_score + surge_score exceeds the 100th entry of a leaderboard, it issues ZADD to the current version. Surge state resets at each batch publish.

**4. Publish:** the batch writes new versioned ZSETs, computes movement vs previous version, writes badges, then flips the alias atomically.

**5. Serve:** Chart Service reads Redis (with in-process cache) and hydrates titles/prices from the catalog cache.
`,
      `
- **Leaderboards in Redis** are both the cache and the serving store; they are fully rebuildable from Cassandra/S3.
- **In-process cache** in Chart Service for the ~5,000 hottest leaderboards (top-level categories in big countries), TTL 60 s. Those are >80% of chart reads.
- **Badge lookups:** item pages at 300k/s → local LRU with 5-minute TTL; negative results ("no badge") cached too, since ~99% of items have none.
- **Catalog hydration** (title, image, price) from the existing product cache; we only own IDs and ranks.
- **CDN**: chart pages for anonymous users cached for 60 s.
- Invalidation is version-based: when the alias flips, a pub/sub message tells Chart Service pods to drop their local copies.
`,
      `
- Chart and Badge services are stateless behind an **L7 load balancer** (least-connections), autoscaled by RPS.
- **Kafka consumers** balance by partition assignment; Flink parallelism = partition count.
- **Redis Cluster** spreads leaderboards over hash slots; hot leaderboards (lb:US:all:top_paid) get **read replicas**, and the in-process cache absorbs most of their load.
- Spark batch jobs run on a dedicated autoscaling cluster, scheduled by Airflow at minute 5 of every hour.
`,
      `
- **commerce-events** (Kafka): key item_id, 48 partitions, RF 3, acks=all; revenue signals must not be lost.
- **clean-events** / **quarantine-events** produced by the Fraud Filter.
- **fraud-reversals:** when fraud is detected retroactively (e.g. a chargeback days later), a reversal event subtracts the decayed contribution in the next batch; the batch layer can also recompute any day from S3.
- **chart-published:** emitted after each alias flip → cache invalidation, seller notifications ("Your app entered the Top 10"), analytics.
- Consumers are idempotent: events carry event_id; the batch job dedups by event_id per hour partition.
`,
      `
- **Item state** sharded by (country, item_id) in Cassandra (consistent hashing, vnodes).
- **Batch top-k** partitioned by (country, category) in the shuffle; huge categories (country=US, category=all) are hot partitions → **two-level** aggregation: per-shard top 150, then a final merge.
- **Redis Cluster** shards leaderboards by key hash; each leaderboard lives wholly on one shard so ZREVRANGE is a single-shard call.
- **Kafka** partitioned by item_id so one item's events stay ordered (refund after purchase in the same hour).
`,
      `
- Kafka RF 3, min.insync.replicas 2.
- Cassandra RF 3 with LOCAL_QUORUM writes from the batch job.
- Redis: a replica per shard; a cross-region replica set fed by the publisher for global reads.
- S3: 11 nines durability; the data lake is the source of truth for recompute.
- Postgres config: primary + synchronous standby (weight changes are rare but must be durable and versioned).
`,
      `
- Chart pages (HTML/JSON) for anonymous browsers are cached at the CDN edge with max-age=60, keyed by country + category + type. A new chart publishes hourly, so a 60 s TTL is negligible staleness.
- Item images and app icons in charts come from the existing image CDN.
- Badges are embedded in item pages that are themselves edge-cached by the product page system; badge data is fetched client-side or via ESI with a short TTL.
`,
      `
- **Eventual consistency:** charts lag reality by up to an hour (batch) or ~5 minutes (speed layer). Acceptable and expected.
- **Atomic publish:** a reader sees either the old leaderboard version or the new one, never a mix: versioned keys + alias flip.
- **Cross-leaderboard consistency:** "#3 in Headphones" and the Headphones chart must agree → badges are computed from the same version and written before the alias flip.
- **Speed vs batch disagreement:** the speed layer only adjusts within the current hour and is reset when the batch publishes; batch is authoritative.
- **Deterministic:** ties broken by item_id so reruns produce identical charts (needed for seller disputes).
`,
      `
- If the batch job fails, the previous hour's charts remain live (stale but correct); alert if age > 2 hours.
- If the speed layer is down, charts are purely batch: still correct, just less responsive.
- Redis failure → replica promotion; full rebuild from Cassandra state takes ~10 minutes as a last resort.
- Chart Service degrades by serving its in-process copy if Redis is unreachable.
- Multi-region: compute in one region, replicate leaderboards to all; standby compute region with S3 cross-region replication.
`,
      `
- **Fraud discovered late:** reversal events + the ability to recompute any window from raw S3 → charts self-heal on the next batch.
- **Duplicate events** (producer retries): dedup by event_id in the batch layer; the speed layer tolerates small double counts because batch overrides it hourly.
- **Weights misconfiguration:** weights are versioned in Postgres; a new version is shadow-computed and diffed (e.g. Kendall tau vs the previous chart) before activation, with instant rollback to the previous version.
- **Prime Day spike:** Kafka buffers; the batch job autoscales; the speed layer may lag but charts stay consistent.
- **Partial publish:** the alias flip happens only after every leaderboard and badge for that version is written.
`,
      `
- Event volume ×10: Kafka partitions + Flink parallelism; batch cost grows with events per hour, not with history (decay keeps O(1) state per item).
- Items ×10 (3B): Cassandra adds nodes; threshold pruning keeps top-k selection proportional to plausible candidates.
- More categories or countries: leaderboards are independent; Redis memory grows ~8 KB per leaderboard.
- Read traffic: stateless services + CDN + in-process caches scale linearly.
`,
      `
- **Category fan-out** (each event touches ~8 leaderboards) → aggregate per item first, fan out once per item per batch, prune by threshold.
- **Hot leaderboards** (US / all) → in-process cache + Redis replicas.
- **Global top-k for huge categories** → two-level partitioned merge instead of a single reducer.
- **Speed layer write amplification** → only write when the item crosses the current cut-off score.
- **Seller explain API** hitting Cassandra → rate limited; it is low volume.
`,
      `
| Decision | Option A | Option B | Choice |
|---|---|---|---|
| Score window | Sliding 7-day sum (rescan) | Exponential decay (O(1) state) | **Decay**: no rescans, smooth ranks |
| Freshness | Streaming only | Batch + speed (Lambda) | **Lambda**: batch is auditable and handles fraud reversals |
| Leaderboard store | SQL ORDER BY per request | Precomputed Redis ZSETs | **Redis ZSETs**: O(log N) reads |
| Candidate selection | Score every item for every category | Threshold pruning | **Pruning** with a safety margin |
| Ties | Arbitrary | item_id tie-break | **Deterministic** for disputes |

Main point: a ranking with business weights needs to be **explainable and recomputable**, so the batch layer is authoritative and the stream layer is just a freshness boost.
`,
    ),
    reference: {
      nodes: [
        { id: 'svc', label: 'Order / Install / Refund Services', kind: 'microservice' },
        { id: 'kafka', label: 'Kafka (commerce-events)', kind: 'kafka' },
        { id: 'fraud', label: 'Fraud Filter', kind: 'worker' },
        { id: 's3', label: 'S3 Data Lake (raw events)', kind: 's3' },
        { id: 'batch', label: 'Batch Ranker (Spark hourly, decay + top-k)', kind: 'worker' },
        { id: 'state', label: 'Cassandra (item_score state)', kind: 'cassandra' },
        { id: 'speed', label: 'Speed Layer (Flink surge score)', kind: 'worker' },
        { id: 'redis', label: 'Redis (leaderboard ZSETs + badges)', kind: 'redis' },
        { id: 'pg', label: 'Postgres (category tree, weights)', kind: 'postgres' },
        { id: 'chart', label: 'Chart Service', kind: 'microservice' },
        { id: 'lb', label: 'Load Balancer', kind: 'loadbalancer' },
        { id: 'cdn', label: 'CDN (chart pages)', kind: 'cdn' },
        { id: 'client', label: 'Store clients', kind: 'client' },
      ],
      edges: [
        { from: 'svc', to: 'kafka', label: 'publish events' },
        { from: 'kafka', to: 'fraud', label: 'consume' },
        { from: 'fraud', to: 's3', label: 'clean events' },
        { from: 'fraud', to: 'speed', label: 'clean stream' },
        { from: 's3', to: 'batch', label: 'last hour' },
        { from: 'batch', to: 'state', label: 'decayed scores' },
        { from: 'pg', to: 'batch', label: 'weights, tree' },
        { from: 'batch', to: 'redis', label: 'publish top 150' },
        { from: 'speed', to: 'redis', label: 'surge ZADD' },
        { from: 'client', to: 'cdn', label: 'GET charts' },
        { from: 'cdn', to: 'lb', label: 'miss' },
        { from: 'lb', to: 'chart', label: 'route' },
        { from: 'chart', to: 'redis', label: 'ZREVRANGE / ZREVRANK' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['category', 'country', 'top 100', 'badge', 'decay', 'fraud'] },
      { dimension: 'API design', keywords: ['get /v1/charts', 'ranks', 'score-explain', 'cursor', 'movement'] },
      { dimension: 'Database design', keywords: ['cassandra', 'item_score', 'zset', 'redis', 'postgres', 'versioned'] },
      { dimension: 'Scalability', keywords: ['batch layer', 'speed layer', 'lambda', 'spark', 'flink', 'pruning'] },
      { dimension: 'Scalability', keywords: ['exponential decay', 'half-life', 'top-k', 'min-heap', 'two-level', 'fan-out'] },
      { dimension: 'Fault tolerance', keywords: ['recompute', 'reversal', 'stale', 'alias', 'rollback', 'replica'] },
      { dimension: 'Trade-offs', keywords: ['auditable', 'deterministic', 'tie', 'freshness', 'explainable'] },
      { dimension: 'Communication', keywords: ['out of scope', 'signals', 'weights', 'main point', 'acceptable'] },
    ],
    followUps: [
      'Derive why exponential decay lets you avoid rescanning 7 days of events. What state do you keep per item?',
      'An item is in Over-ear → Headphones → Electronics. How many leaderboards does one purchase touch, and how do you avoid 8x write amplification?',
      'A seller claims their rank is wrong. What do you store so support can explain the score?',
      'Fraud is detected three days after a fake-install campaign. How do the charts correct themselves?',
      'How would you serve "rank of item X in category C" for items outside the top 100?',
      'How do you safely roll out new ranking weights?',
      'How would this design differ for a "top K in the last 5 minutes" requirement?',
    ],
    whatIf: [
      'Prime Day: event volume rises 20x for 48 hours.',
      'The ranking team changes weights and the top-level chart reshuffles completely; sellers complain.',
      'An install farm pushes 500k fake installs for one app in 30 minutes.',
      'The hourly batch job fails three times in a row.',
      'Product wants personalized charts per user segment (age band × country).',
    ],
    next: ['top-k-shared-articles', 'amazon'],
  },
  // ───────────────────────────────────────────── Count Facebook likes (hot keys)
  {
    slug: 'facebook-like-counter',
    kind: 'HLD',
    title: 'Count Facebook Likes, Especially for High-Profile Users',
    difficulty: 'Hard',
    tags: ['counters', 'hot-keys', 'sharding', 'write-coalescing', 'consistency'],
    companies: ['Facebook', 'Amazon', 'Twitter'],
    summary: 'Store and count likes for billions of posts at 1M+ likes/s, where a single celebrity post can receive 100k likes/s.',
    statement: `## Count Facebook Likes, Especially for High-Profile Users

Design the backend that records **likes** on posts and serves **like counts** and "did I like this?" state. The hard part is **skew**: most posts get a handful of likes, but a post by a celebrity (Cristiano Ronaldo, 600M followers) or a World Cup goal post can receive **100k+ likes per second** for minutes.

**Scale**
- 3B users, 1B new posts/day, **10B likes/day** (~115k/s average, **1.5M/s peak**).
- Feed rendering reads like counts for ~50 posts per page: **20M count reads/s**.
- Hot posts: up to **200k likes/s** on a single post id.

**Requirements**
- Like / unlike are idempotent per (user, post); a user can like a post at most once.
- The count shown can be slightly stale (seconds) and approximate for huge numbers ("1.2M"), but must **converge to the exact value**.
- The user's own like must be reflected immediately for them (read-your-writes).
- Ability to list who liked a post (paginated) and all posts a user liked.

**Focus on:** hot-key handling (sharded counters, write coalescing/batching), the split between the like **edge** store and the **counter**, and how counts stay correct across failures.

**Out of scope:** reactions other than like (mention how to generalize), notifications to the author, real-time pushing of counts to viewers (a separate problem).`,
    functional: [
      'Like and unlike a post; idempotent per (user_id, post_id)',
      'Return like count for a batch of post ids (feed rendering)',
      'Return whether the viewer has liked each post in a batch',
      'List users who liked a post (paginated, friends first optional)',
      'List posts a user has liked (activity log)',
      'Handle celebrity posts receiving 100k+ likes/s without errors or lost likes',
      'Counts eventually exact; displayed with rounding for large values',
    ],
    nonFunctional: [
      'Write throughput 1.5M likes/s peak; 200k/s on a single post',
      'Count read p99 < 10 ms at 20M reads/s (batched multi-get)',
      'Viewer sees own like immediately; others see the new count within ~5 s',
      'No lost or double-counted likes after convergence (exactly correct within minutes)',
      'Like write availability 99.99%; reads degrade to cached counts rather than fail',
      'Storage for 10B likes/day retained indefinitely',
    ],
    clarifyingQuestions: [
      { q: 'Must the count be exact in real time?', a: 'No. A few seconds of staleness is fine and large values are rounded in the UI. It must converge to exact.' },
      { q: 'Can a user like twice?', a: 'No. Like is idempotent; repeating it is a no-op. Unlike removes it.' },
      { q: 'Do we need the list of likers or just the count?', a: 'Both. The count is the hot path; the list is paginated and much less frequently read.' },
      { q: 'What is the worst skew?', a: 'A single post at ~200k likes/s for 10-15 minutes; tens of such posts concurrently during global events.' },
      { q: 'Does the author see a precise number?', a: 'Authors in Insights see exact counts with up to a minute delay.' },
      { q: 'Are other reactions in scope?', a: 'Design for like, but keep the schema generic (reaction_type) so love/haha can be added.' },
    ],
    hints: [
      'Separate two things: the set of (user, post) like edges (needed for idempotency and "did I like") and the count (needed at 20M reads/s). Should they be stored the same way?',
      'A single counter row updated 200k times/s is a hot key on one shard. What are your options: shard the counter, batch the increments, or both?',
      'Sharded counter: post_id → N sub-counters (post_id#0..N-1); writes pick a random sub-counter, reads sum them. How do you choose N, and only for which posts?',
      'Write coalescing: buffer increments in memory or in a stream (Kafka keyed by post_id) and flush one +delta per post per second. How many writes per second hit the DB then?',
      'The edge write (user liked post) must be durable and unique: a primary key (post_id, user_id). The counter can be derived asynchronously from edge changes via a change stream.',
      'Cache counts in Memcached/Redis with the counter service writing through. For read-your-writes, the client adds the viewer\'s own pending like locally. How do you reconcile drift between edges and counter?',
    ],
    sections: sections(
      `
**Functional**
- like(user, post), unlike(user, post) — idempotent.
- counts(post_ids[]) and has_liked(viewer, post_ids[]) — batched for feed rendering.
- likers(post, cursor) and liked_posts(user, cursor).

**Non-functional**
- 1.5M writes/s peak, 200k/s on one post; 20M count reads/s.
- Eventually exact counts, ≤ 5 s staleness for others, read-your-writes for the actor.
- No lost likes; 99.99% write availability.

**Out of scope:** pushing live count updates to open viewers, notifications, ranking signals.

**Core insight:** the **like edge** (who liked what) is the source of truth and is uniformly distributed (keyed by post+user); the **count** is a derived aggregate with extreme skew. Store and scale them differently.
`,
      `
**Like edges:** 10B/day × ~40 B (post_id 8, user_id 8, ts 8, reaction 1, overhead) ≈ **400 GB/day**, ~146 TB/year; × RF 3 ≈ **440 TB/year**. Needs a horizontally scalable store.

Two index orders are needed (by post for likers, by user for activity) → roughly **2x** that.

**Counters:** 1B new posts/day; counts for ~1 year of posts that still get reads = 365B posts? Most are never read again; hot working set ≈ posts from last 7 days = 7B × 16 B ≈ **112 GB** in cache.

**Sharded counters** only for hot posts: if N = 64 sub-counters for the top 10k posts at any time, that's 640k extra keys — negligible.

**Kafka:** 1.5M events/s × 50 B = 75 MB/s; 3-day retention ≈ 19 TB with RF 3.
`,
      `
~~~
Likes   avg : 10B / 86,400       ≈ 115k/s
Likes   peak: ×13 (global events) ≈ 1.5M/s
Hot post    : 200k/s on one key
Count reads : 1B feed loads/hour peak × 50 posts / 3,600 ≈ 14M/s → plan for 20M/s
~~~

**Hot key math:** a single Redis shard does ~100k simple ops/s; a single MySQL/Cassandra row with contention handles maybe 1-5k updates/s. A 200k/s post therefore needs either:
- **sharding the counter** into ≥ 64 sub-counters (each gets ~3k/s), or
- **coalescing**: aggregate in memory for 1 s and write +200,000 once. That is **1 write/s** instead of 200k.

We do coalescing everywhere (cheap, uniform) and add sharded counters in the cache tier for the hottest posts.

**Reads at 20M/s:** batched multi-get of 50 keys per feed = 400k cache requests/s → a few hundred Memcached nodes with in-process lease caching for the hottest posts.
`,
      `
~~~http
PUT    /v1/posts/{post_id}/likes/me          → 200 { "liked": true,  "count_hint": 1203345 }
DELETE /v1/posts/{post_id}/likes/me          → 200 { "liked": false, "count_hint": 1203344 }
   (idempotent: repeating PUT returns 200 with liked=true; no double count)

POST /v1/likes/batch-get
{ "viewer_id": 42, "post_ids": [1,2,3, ...] }   (≤ 100 ids)
→ 200 { "posts": { "1": { "count": 1203345, "viewer_liked": true }, ... } }

GET  /v1/posts/{post_id}/likers?cursor=&limit=50
GET  /v1/users/{user_id}/liked-posts?cursor=&limit=50
~~~

- PUT/DELETE on a resource (likes/me) makes idempotency natural — no separate idempotency key needed.
- count_hint lets the client show the updated number instantly (read-your-writes) without waiting for the counter pipeline.
- Batch-get is the only API on the hot read path; it hits cache only.
`,
      `
| Data | Store | Why |
|---|---|---|
| Like edges by post | **Cassandra** (or TAO/MySQL sharded) PK (post_id, user_id) | Write-heavy, uniqueness via primary key, wide partitions per post with clustering |
| Like edges by user | Cassandra table PK (user_id, ts) | Activity log, separate denormalized table |
| Counters (durable) | **Cassandra counter table** or MySQL row per post updated by coalesced +delta | Low write rate after coalescing |
| Counters (hot read) | **Redis / Memcached** | 20M reads/s sub-ms |
| Change stream | **Kafka** like-events keyed by post_id | Decouples edge write from counting; enables coalescing |

Facebook's real system uses **TAO** (a graph cache over sharded MySQL) where the like is an association and the count is an "assoc_count" maintained alongside. Same ideas: edge as truth, count as a cached derived value.

**Wide partition concern:** a celebrity post with 50M likers is one Cassandra partition of ~2 GB — too big. Bucket it: partition key (post_id, bucket) where bucket = hash(user_id) % 64 for posts above a threshold.
`,
      `
~~~sql
-- Cassandra
CREATE TABLE likes_by_post (
  post_id bigint, bucket smallint, user_id bigint, reaction tinyint, liked_at timestamp,
  PRIMARY KEY ((post_id, bucket), user_id)
);  -- bucket = 0 for normal posts, hash(user_id) % 64 for hot posts

CREATE TABLE likes_by_user (
  user_id bigint, liked_at timestamp, post_id bigint,
  PRIMARY KEY ((user_id), liked_at, post_id)
) WITH CLUSTERING ORDER BY (liked_at DESC);

CREATE TABLE like_counts (
  post_id bigint PRIMARY KEY, total bigint, updated_at timestamp, version bigint
);
~~~

**Redis / Memcached keys**
~~~
lc:{post_id}            → total count (string), TTL 1 day
lc:{post_id}:{shard}    → sub-counter for hot posts (shard 0..63)
hot:{post_id}           → flag: post is in hot mode, value = number of shards
~~~

Idempotency comes from the PK: inserting (post_id, bucket, user_id) twice is a no-op; we only emit +1 to the counter when the insert actually **created** the row (lightweight transaction IF NOT EXISTS, or a read-before-write cache).
`,
      `
**Write path**
1. Client → API → **Like Service**.
2. Like Service writes the edge to Cassandra: INSERT ... IF NOT EXISTS (or MySQL INSERT IGNORE). If the row already existed → return success, **no event**.
3. On a real state change, publish {post_id, user_id, delta: +1/−1, event_id} to Kafka **like-events** keyed by post_id.
4. Return liked=true plus count_hint (cached count + 1) for read-your-writes.

**Counting path (write coalescing)**
5. **Counter Aggregators** consume like-events. Because the topic is keyed by post_id, all deltas for a post arrive at one consumer. They accumulate in memory: deltas[post_id] += d.
6. Every **1 s** (or 10k events), flush: UPDATE like_counts SET total = total + delta for each post, and INCRBY in Redis. Then commit Kafka offsets.

A post at 200k likes/s → **1 DB write/s**. 1.5M likes/s across ~500k distinct posts/s → ~500k writes/s worst case, usually far less because the long tail is batched too.

**Read path**
7. Feed → batch-get → Redis multi-get lc:{post_id}. Miss → read like_counts → populate.
8. For posts in hot mode, read lc:{post_id} (updated by aggregator once a second) from **in-process cache with 1 s TTL** at the API tier, so 1M reads/s of one post never hit one Redis shard.

**Reconciliation:** a nightly/periodic job counts edges per post (Spark over a Cassandra snapshot) and repairs like_counts if drift is detected.
`,
      `
- **Counts:** Redis (or Memcached with **leases** to prevent thundering herds) holds lc:{post_id}. The aggregator writes through on every flush, so cache is never more than ~1 s behind the durable counter.
- **Hot posts:** reads are served from an **in-process cache** on each API server (TTL 1 s). With 5,000 API servers, a post read 1M times/s becomes 5k reads/s on Redis.
- **Has-liked:** viewer_liked for 50 posts per feed → a Bloom filter or a per-user recent-likes set in cache (user's last 1,000 likes), falling back to Cassandra point reads by PK.
- **Read-your-writes:** the client optimistically increments; the server also keeps a short-lived per-user "pending likes" entry (TTL 10 s) merged into batch-get responses for that viewer.
- **Negative effect of TTL caches:** counts look frozen for a second; acceptable per requirements.
`,
      `
- Like Service and batch-get API are stateless behind an **L7 load balancer**; consistent routing is not needed because ordering is handled by Kafka partitioning.
- **Kafka partitioning by post_id** is effectively the load balancer for counting: it guarantees one aggregator per post (needed for coalescing). A single hot post therefore lands on **one partition**: at 200k msgs/s × 50 B = 10 MB/s — fine for a partition and one consumer since the consumer does only in-memory addition.
- If a single post ever exceeds a partition's capacity, the producer **salts** the key (post_id#k for k in 0..7) and the aggregator flushes 8 partial deltas — the durable counter is a sum, so order does not matter.
- Memcached/Redis: client-side consistent hashing (mcrouter-style) across the cache fleet.
`,
      `
- **like-events** (Kafka): key post_id, 256 partitions, RF 3, acks=all.
- Producer writes after the edge commit. To avoid losing the event if the service crashes between DB write and publish, use the **outbox pattern** or Cassandra CDC: the counter is derived from the change log of the edge table, which guarantees every edge change is eventually counted exactly once.
- Aggregators commit offsets **after** flushing; a crash re-delivers the batch → potential double apply. Fix with an idempotent flush: store last_applied_offset per partition in the same transaction as the counter update (or use the version column), skipping already-applied batches.
- **like-events** also feed: notifications (aggregated "X and 1,203 others liked"), ranking signals, and the live-update fan-out system.
`,
      `
- **Edges:** partitioned by (post_id, bucket) — uniform for normal posts; hot posts spread across 64 buckets so a celebrity post does not become a giant partition.
- **User index:** partitioned by user_id — naturally uniform.
- **Counters:** durable like_counts keyed by post_id; hot posts are protected by coalescing (1 write/s), so no sharded counter needed in the DB.
- **Cache sharded counters:** for the top ~10k hottest posts, lc:{post_id}:{0..63} in Redis lets multiple aggregators or regions increment in parallel; readers sum 64 keys (one MGET) or read the pre-summed total refreshed each second.
- **Detecting hot posts:** aggregators see per-post rates; above 5k/s they set hot:{post_id}, which switches readers to in-process caching and the edge writer to bucketed partitions.
`,
      `
- Cassandra RF 3 per region, LOCAL_QUORUM writes for edges (durable before ack). Multi-region replication async.
- **Multi-region counting:** each region aggregates its own likes and writes **regional deltas**; the global count = Σ regional counters (a G-Counter / PN-Counter CRDT). No cross-region locking, and regions converge.
- Redis replicas per shard; counts are rebuildable from like_counts.
- Kafka RF 3, min.insync.replicas 2; MirrorMaker only for analytics, not needed for correctness thanks to regional counters.
`,
      `
- Like counts are dynamic and per-viewer state (viewer_liked) is personalized, so the API responses are **not** CDN-cacheable for logged-in users.
- For **public embeds** (a celebrity post embedded on a news site, viewed by millions anonymously), the count widget is cached at the CDN edge with max-age=10 — a huge offload for exactly the hot posts that matter most.
- Static assets (like button icons, JS) via CDN as usual.
`,
      `
- **Edges: strong per key.** Insert-if-not-exists on (post_id, user_id) guarantees at most one like per user — the source of truth.
- **Counts: eventual.** Converge within ~1-5 s; display staleness is fine.
- **Read-your-writes** for the actor via optimistic UI + pending-like overlay; other viewers see eventual counts.
- **Like then unlike quickly:** both events are on the same Kafka partition (same post_id), so they're applied in order; even out of order, +1 and −1 commute — counters are order-independent.
- **Drift repair:** periodic recount from edges is the final word; the counter is a cache of COUNT(*), not truth.
`,
      `
- Writes require only the edge store + Kafka (or CDC); if the counter pipeline is down, likes are still accepted and counts catch up later.
- Reads: if Redis is down, fall back to like_counts in Cassandra with request coalescing; if that is slow, serve the last in-process value or hide the count ("Liked by you and others").
- Region failure: users are routed to another region; regional CRDT counters keep counting correctly.
- Rate limit abusive clients (like/unlike toggling bots) at the API gateway.
`,
      `
- **Crash between edge write and event publish:** solved by CDC/outbox — the change log is the event.
- **Aggregator crash before flush:** in-memory deltas lost, but offsets were not committed → replay; idempotent flush via last_applied_offset prevents double counting.
- **Duplicate client requests:** idempotent edge insert; the second request emits nothing.
- **Redis node loss:** counts reload from like_counts; leases avoid a stampede.
- **Corrupted counter:** detected by reconciliation job (compare to COUNT of edges), auto-repaired with an audit log.
`,
      `
- 10x likes: add Kafka partitions and aggregators; coalescing means DB writes scale with **distinct active posts**, not likes.
- 10x reads: more cache nodes, more in-process caching; the hot set is small.
- 10x storage: Cassandra scales linearly; move likes older than 1 year to cold storage while keeping counts.
- New reactions: one counter per (post, reaction_type) — same pipeline, 7x counters but still coalesced.
`,
      `
- **Single hot counter row** → write coalescing (1 write/s per post) and sharded counters in cache.
- **Single hot cache key** for reads → in-process cache with 1 s TTL on API servers; CDN for anonymous embeds.
- **Wide partition** for liker lists of celebrity posts → bucketed partition key.
- **Has-liked lookups** for 50 posts per feed → recent-likes set cache + PK point reads.
- **IF NOT EXISTS** (Paxos LWT) in Cassandra is expensive at 1.5M/s → alternatives: a cache-based dedup check before insert, or use a store with cheap conditional writes (MySQL/TAO INSERT IGNORE on sharded tables).
`,
      `
| Decision | Option A | Option B | Choice |
|---|---|---|---|
| Counting | Sync increment per like | Async coalesced deltas via Kafka | **Async coalescing**: 200k/s → 1 write/s |
| Hot key | Sharded counter (N sub-keys) | Batching | **Both**: batch in pipeline, shard in cache tier |
| Count accuracy | Exact real time | Eventually exact | **Eventual** with reconciliation |
| Edge store | One table | Two denormalized tables (by post, by user) | **Two tables**: each query is a single-partition read |
| Multi-region | Single global counter | Per-region CRDT counters | **CRDT G-Counter/PN-Counter**: no cross-region locks |
| Approximate counts (HLL) | Low memory | Cannot unlike, not exact | **Rejected**: we need exact convergence |

Main point: keep the **edge** as truth with strong per-key uniqueness, and treat the **count** as an asynchronously maintained, cached aggregate with hot-key protections.
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'Facebook clients', kind: 'client' },
        { id: 'lb', label: 'Load Balancer', kind: 'loadbalancer' },
        { id: 'like', label: 'Like Service', kind: 'microservice' },
        { id: 'edges', label: 'Cassandra (likes_by_post, likes_by_user)', kind: 'cassandra' },
        { id: 'kafka', label: 'Kafka (like-events, keyed by post_id)', kind: 'kafka' },
        { id: 'agg', label: 'Counter Aggregators (write coalescing)', kind: 'worker' },
        { id: 'counts', label: 'Counter Store (like_counts)', kind: 'cassandra' },
        { id: 'redis', label: 'Redis / Memcached (lc:{post_id})', kind: 'redis' },
        { id: 'read', label: 'Count Read API (batch-get, in-process cache)', kind: 'microservice' },
        { id: 'feed', label: 'Feed Service', kind: 'appserver' },
        { id: 'recon', label: 'Reconciliation Job', kind: 'worker' },
      ],
      edges: [
        { from: 'client', to: 'lb', label: 'PUT like' },
        { from: 'lb', to: 'like', label: 'route' },
        { from: 'like', to: 'edges', label: 'insert if not exists' },
        { from: 'edges', to: 'kafka', label: 'CDC / outbox' },
        { from: 'kafka', to: 'agg', label: 'consume deltas' },
        { from: 'agg', to: 'counts', label: 'flush +delta / 1s' },
        { from: 'agg', to: 'redis', label: 'INCRBY' },
        { from: 'feed', to: 'read', label: 'batch-get counts' },
        { from: 'read', to: 'redis', label: 'multi-get' },
        { from: 'read', to: 'counts', label: 'on miss' },
        { from: 'recon', to: 'edges', label: 'recount' },
        { from: 'recon', to: 'counts', label: 'repair drift' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['idempotent', 'unlike', 'has-liked', 'likers', 'read-your-writes', 'hot post'] },
      { dimension: 'API design', keywords: ['put /v1/posts', 'delete', 'batch-get', 'count_hint', 'cursor'] },
      { dimension: 'Database design', keywords: ['cassandra', 'likes_by_post', 'likes_by_user', 'like_counts', 'primary key', 'bucket'] },
      { dimension: 'Scalability', keywords: ['hot key', 'sharded counter', 'coalescing', 'batch', 'in-process cache', 'salt'] },
      { dimension: 'Concurrency', keywords: ['if not exists', 'commute', 'order', 'idempotent flush', 'offset'] },
      { dimension: 'Fault tolerance', keywords: ['outbox', 'cdc', 'replay', 'reconciliation', 'drift', 'replica'] },
      { dimension: 'Trade-offs', keywords: ['eventual', 'exact', 'crdt', 'g-counter', 'staleness'] },
      { dimension: 'Communication', keywords: ['out of scope', 'source of truth', 'derived', 'skew', 'main point'] },
    ],
    followUps: [
      'Why do you emit a counter event only when the edge insert created a new row? What happens if you emit on every request?',
      'Compare sharded counters with write coalescing for a post at 200k likes/s. When would you need both?',
      'The aggregator crashes after updating Redis but before committing Kafka offsets. Walk through what happens.',
      'How do you show the exact count to the post author while everyone else sees an approximate one?',
      'How would you count likes across 5 regions without a global lock?',
      'A bot toggles like/unlike 1,000 times a second on a post. What breaks and how do you stop it?',
      'How would you add 6 reaction types without 6x the infrastructure?',
    ],
    whatIf: [
      'The World Cup final: 50 posts each receive 300k likes/s simultaneously.',
      'Kafka is unavailable for 15 minutes while likes keep arriving.',
      'A bug double-counted likes for 3 hours across all posts.',
      'The product team wants counts to be exact and live for the post author.',
      'A celebrity post accumulates 100M likers and the likers list query starts timing out.',
    ],
    next: ['live-likes-updates', 'news-feed', 'instagram'],
  },
  // ───────────────────────────────────────────── Live likes updates
  {
    slug: 'live-likes-updates',
    kind: 'HLD',
    title: 'Design Facebook Likes Feature with Live Updates',
    difficulty: 'Hard',
    tags: ['real-time', 'pub-sub', 'websockets', 'fan-out', 'throttling'],
    companies: ['Facebook', 'Coinbase'],
    summary: 'Push like-count changes to every viewer currently looking at a post, in near real time, without melting under celebrity posts watched by millions.',
    statement: `## Design Facebook Likes with Live Updates

Likes are already stored and counted by an existing **Like Counter** service (assume it emits a Kafka event for every like/unlike and holds the current count). Your task is the **live** part: when a user is **looking at a post** (in feed, a permalink, or a live video), the like count on screen should **tick up in near real time** without refreshing.

**Scale**
- 1B daily users; at any moment **200M concurrent connected clients**, each with ~5-10 posts visible on screen.
- That is ~1.5B active (viewer, post) subscriptions, changing constantly as users scroll (**~20M subscribe/unsubscribe ops/s**).
- Like events: **1.5M/s** peak; a hot post gets 200k likes/s and may be watched by **10M viewers simultaneously**.

**Focus on**
- The persistent connection layer (**WebSocket / MQTT / SSE**) and how you route an update to the right connections.
- **Subscription management**: who is watching which post, at this scale, with fast churn.
- **Fan-out amplification**: 200k likes/s × 10M viewers would be 2 trillion messages/s — what do you actually send? (Throttling, coalescing, sampling.)
- Degradation when the push path is overloaded.

**Out of scope:** storing likes and computing exact counts (given), notifications to the author, ranking. Coinbase asks a variant of this: pushing live price ticks to watchers of an asset — the same fan-out pattern.`,
    functional: [
      'Clients subscribe to live counts for the posts currently visible on screen',
      'Unsubscribe automatically when a post scrolls off screen or the client disconnects',
      'Push updated like counts (and optionally "Friend X liked this") to subscribed viewers',
      'Updates for the same post are coalesced: at most one push per post per viewer per interval',
      'Clients that reconnect get the latest count immediately (no replay of every change)',
      'Works for feed posts, permalinks and live videos with very high concurrent viewers',
    ],
    nonFunctional: [
      '200M concurrent connections; ~20M subscription changes/s',
      'End-to-end latency (like → viewer screen) p95 < 2 s for normal posts',
      'Hot post with 10M viewers: each viewer receives ≤ 1 update per 2 s (bounded fan-out)',
      'Connection tier availability 99.95%; loss of live updates must not affect core feed',
      'Push path is best-effort: dropped updates are acceptable, stale counts self-heal on next update',
    ],
    clarifyingQuestions: [
      { q: 'Does every single like need to be delivered to every viewer?', a: 'No. Viewers need the count to look live. Coalescing to one update every 1-2 s per post is fine; for hot posts even every 5 s.' },
      { q: 'Do we already have a persistent connection to clients?', a: 'Assume yes for the mobile app (an MQTT/WebSocket channel used by Messenger). Design the gateway tier anyway.' },
      { q: 'How exact must the pushed count be?', a: 'Approximate is fine; it should never go backwards visibly and should converge to the stored count.' },
      { q: 'Do we also show who liked?', a: 'Optional: "Your friend Sam liked this" for friend likes only. That is per-viewer personalization, much lower volume.' },
      { q: 'What about web?', a: 'Web uses WebSocket or SSE through the same gateway tier; fallback long-polling for restrictive networks.' },
    ],
    hints: [
      'Do the multiplication: 200k likes/s on a post × 10M viewers. You clearly cannot push every like. What is the minimum useful update rate per viewer?',
      'Split responsibilities: a connection tier (holds sockets, knows which local connections watch which post) and a routing tier (knows which gateway servers care about which post).',
      'Two-level subscription: viewer → gateway (local map post_id → set of connections), and gateway → post (pub/sub channel per post). A gateway subscribes to a post channel once, no matter how many local viewers watch it.',
      'Put a throttler/coalescer between like events and pub/sub: per post, emit at most one count update per interval (1 s normal, 5 s for hot posts) carrying the latest count.',
      'For a post watched by 10M viewers across 5,000 gateways, the pub/sub layer sends 5,000 messages per update, and each gateway fans out locally to its 2,000 connections. That is the core amplification math.',
      'Think about churn: users scroll constantly. Subscriptions should be soft state with TTLs/heartbeats, not durable records. What happens when a gateway dies?',
    ],
    sections: sections(
      `
**Functional**
- subscribe(post_ids[]) / unsubscribe(post_ids[]) over a persistent connection as the viewport changes.
- Server pushes { post_id, like_count, version } updates; optional friend-like attribution.
- On (re)subscribe, the client receives the current count immediately.

**Non-functional**
- 200M concurrent connections, 1.5B active subscriptions, 20M sub/unsub per second.
- p95 < 2 s from like to screen; bounded per-viewer update rate.
- Best-effort delivery; the feed and like action must work even if live updates are down.

**Out of scope:** like storage and counting (given), notifications, ranking.

**Key framing:** this is a **fan-out** problem, not a counting problem. The design is about bounding amplification with coalescing and two-level subscriptions.
`,
      `
**Connections:** 200M concurrent. A tuned gateway (Go/Erlang/C++ epoll) handles ~**100k** idle-ish WebSocket/MQTT connections with ~10 KB memory each (≈ 1 GB per 100k). → **2,000 gateways** (plus headroom → 2,500).

**Subscriptions:** 200M × ~7.5 visible posts = **1.5B** (viewer, post) pairs. Local in-memory map per gateway: 600k subs × ~50 B = 30 MB. Cheap.

**Gateway → post interest** (routing table): distinct posts watched at any moment ≈ 300M; each watched by some set of gateways. Avg ~2 gateways per post (long tail), up to 2,500 for hot posts. Entries ≈ 600M × 16 B ≈ **10 GB** across the pub/sub cluster.

**Message size:** {post_id 8 B, count 8 B, version 8 B} + framing ≈ **40 B**.
`,
      `
**Naive fan-out:** 1.5M likes/s, each to all viewers of that post. Hot post: 200k/s × 10M viewers = **2 × 10^12 msgs/s**. Impossible.

**With coalescing (1 update/post/s, 5 s for hot posts):**
~~~
Posts with ≥1 like in a given second ≈ 500k
Updates published to pub/sub        ≈ 500k/s
Pub/sub → gateways: Σ gateways per post ≈ 500k × ~3 avg = 1.5M msgs/s
  (hot post: 1 update / 5 s × 2,500 gateways = 500 msgs/s)
Gateways → devices: only for posts actually on screen
  avg viewer sees ~7 posts, each updating ~once per 3 s → ~2 pushes/s/viewer worst case
  but most visible posts are not being liked right now → realistic ~0.1/s/viewer
  200M × 0.1 = 20M pushes/s across 2,500 gateways = 8k pushes/s per gateway
~~~
Hot post at 10M viewers: 1 update/5 s → 2M pushes/s for that post — spread over 2,500 gateways = 800/s each. Fine.

**Subscription churn:** 20M ops/s land on gateways (local map updates, cheap); only the **first local viewer** of a post triggers a gateway-level subscribe → maybe 2M routing updates/s to the pub/sub tier.
`,
      `
**Client ↔ Gateway (WebSocket / MQTT topic)**
~~~json
// client → server
{ "op": "sub",   "posts": [101, 102, 103] }
{ "op": "unsub", "posts": [101] }
{ "op": "ping" }

// server → client
{ "op": "count", "post_id": 102, "likes": 1203345, "v": 88123 }
{ "op": "friend_like", "post_id": 102, "user": { "id": 7, "name": "Sam" } }
~~~

**Internal pub/sub**
~~~
channel: post:{post_id}:likes
message: { post_id, likes, v }        (v = monotonic version from the counter)
~~~

**HTTP fallback**
~~~http
GET /v1/live/likes?posts=101,102,103&since_v=...     (long-poll, 25 s timeout)
GET /v1/live/stream?posts=...                        (SSE, text/event-stream)
~~~

- Versions let clients **ignore out-of-order updates** (only apply if v > last seen), so the count never goes backwards on screen.
- Subscribe responses include the current count (snapshot), avoiding a separate fetch.
`,
      `
| Data | Store | Why |
|---|---|---|
| Live connection → posts (local) | **Gateway memory** | Soft state, rebuilt on reconnect |
| Post → interested gateways | **Redis Cluster pub/sub** or a custom pub/sub tier (Facebook uses its own; alternatives: NATS, Redis Streams, Ably-style) | Topic per post, millions of channels, fast subscribe/unsubscribe |
| Like events | **Kafka** (from Like Counter) | Durable source of changes |
| Current counts (snapshot) | **Redis** counter cache from the counter service | Answer on subscribe |
| Connection registry (user → gateway) | Redis hash with TTL | Only needed for per-user pushes (friend likes) |

No durable database is needed for subscriptions: they live for seconds to minutes and are fully reconstructible from clients. Persisting 20M changes/s to disk would be a waste.

**Why not Kafka topic per post?** Kafka handles thousands of topics, not hundreds of millions, and its consumer model is pull-based with heavy rebalancing. Kafka feeds the system; a lightweight in-memory pub/sub does the per-post routing.
`,
      `
**Gateway local state**
~~~
conn_id → { user_id, posts: Set<post_id>, last_seen }
post_id → Set<conn_id>              (reverse index for fan-out)
post_id → last_sent_v               (dedup)
~~~

**Pub/sub tier (Redis Cluster, sharded by post_id)**
~~~
SUBSCRIBE post:{post_id}:likes      (by gateway, once per post with ≥1 local viewer)
interest:{post_id} → SET gateway_id with TTL 60 s (refreshed by heartbeat; used for metrics/hot detection)
~~~

**Throttler state (per post, in memory on the coalescer that owns the Kafka partition)**
~~~
pending[post_id] = { latest_count, latest_v, dirty: bool, last_emit_ts, interval_ms }
~~~

**Connection registry (only for friend-like pushes)**
~~~
conn:{user_id} → HASH gateway_id → conn_id   TTL 120 s
~~~
`,
      `
~~~
Like Counter → Kafka "like-events" (key post_id)
   └─► Coalescer / Throttler (consumer group, owns posts by partition)
          per post: keep latest count; emit at most once per interval (1 s; 5 s when hot)
          └─► Pub/Sub tier: PUBLISH post:{id}:likes {likes, v}
                 └─► Gateways subscribed to that post (only those with local viewers)
                        └─► local fan-out to each connection watching the post (WebSocket/MQTT)
~~~

**Subscribe flow:** client sends sub [101,102] → gateway adds conn to local post→conns map. If this is the **first** local viewer of 101, the gateway SUBSCRIBEs to post:101:likes and fetches the snapshot count from Redis; it replies to the client with the snapshot either way.

**Unsubscribe / disconnect:** remove from local map; when the last local viewer leaves, the gateway **delays** UNSUBSCRIBE by 30 s (users scroll back up a lot) — hysteresis avoids churn.

**Friend likes:** a separate low-volume path: the Like Counter event includes liker_id; a Personalization worker checks which online friends of the liker are currently viewing the post (via the gateway's subscriptions + friend graph) and sends a targeted message via the connection registry. Rate-limited heavily.

**Hot post detection:** coalescer sees per-post like rate; above 1k/s it widens the interval to 5 s and marks the post hot. Gateways can additionally **sample** for live videos: just send the count every N seconds.
`,
      `
- **Snapshot cache:** current counts live in Redis (owned by the counter service); gateways also keep the last value received for each subscribed post, so new local subscribers get it from **gateway memory** without any network call.
- **Hot-post channel fan-in:** a post watched on 2,500 gateways means 2,500 subscribers on one Redis shard channel. Add a **relay tier** (regional fan-out nodes) so the shard publishes to ~50 relays, each forwarding to ~50 gateways — a two-level tree.
- No caching of push messages themselves: they are ephemeral and replaced by the next update.
- Client caches the last version per post to drop stale/out-of-order updates.
`,
      `
- **Connection balancing:** clients connect via DNS → **L4 load balancer** (TCP passthrough or TLS termination at the LB) → gateway with least connections. WebSockets are long-lived, so balance at **connect time**; rebalance by asking clients on overloaded gateways to reconnect gradually (connection draining with jitter).
- **Sticky sessions are not required**: any gateway can serve any user; state is rebuilt by the client re-sending its sub list on reconnect.
- **Coalescers** are balanced by Kafka partition assignment (post_id key).
- **Pub/sub tier** balanced by sharding channels on post_id; relays for hot channels.
- **Deploys:** drain gateways slowly (e.g. 1% of connections per minute) to avoid a reconnect storm.
`,
      `
- **Kafka like-events** (input): durable, keyed by post_id, consumed by the Coalescer group. Kafka gives replay and ordering per post.
- **Pub/sub (Redis/NATS)**: fire-and-forget, at-most-once. Losing a message is fine because the next update carries the absolute count (state, not delta) — **send state, never deltas** over the lossy path.
- **Back-pressure:** each gateway has a bounded outbound queue per connection; if a slow client's queue is full, drop older updates for the same post (keep only the latest per post — "last value queue"). A client whose socket is stuck for > 30 s is disconnected.
- The Coalescer commits Kafka offsets frequently; on restart it may re-emit a count — harmless because of versions.
`,
      `
- **Pub/sub channels** sharded by hash(post_id) across Redis Cluster nodes (or NATS cluster). ~300M active channels spread over ~200 nodes.
- **Coalescers** sharded by Kafka partition (post_id) — each post has exactly one throttler, which is what makes per-post rate limiting correct.
- **Gateways** are not sharded by key; they're sharded by connection. A viewer's 7 posts may live on 7 different pub/sub shards; the gateway subscribes to each.
- **Hot channel** (10M viewers) is a hot shard for subscriptions, not for publish volume (1 msg / 5 s) — handled by relays.
`,
      `
- Pub/sub tier: in-memory, replicated per shard for availability, not durability — on failover, gateways **re-subscribe** all their channels (they keep the list locally).
- Kafka RF 3 for the input.
- Counter snapshot in Redis is replicated by the counter service.
- Gateways have no replicated state: a dead gateway's clients reconnect elsewhere and re-send subs.
- Multi-region: each region has its own gateways and pub/sub; coalescers publish to all regional pub/sub tiers (or each region runs its own coalescer on a mirrored Kafka topic).
`,
      `
- The live update channel itself cannot go through a CDN cache (it is a push stream), but CDN edge networks that support WebSockets (Cloudflare, Fastly, Akamai) can **terminate TLS close to the user** and proxy to regional gateways, cutting connect latency.
- For **public live videos** watched by millions anonymously, a CDN-friendly alternative is polling a tiny JSON (counts) with max-age=2 at the edge: 10M viewers polling every 2 s = 5M req/s absorbed by the CDN with 1 origin request per 2 s per edge POP.
- Static client code and icons via CDN.
`,
      `
- **Eventual consistency:** viewers see counts that are up to the throttle interval (1-5 s) behind. Different viewers may see slightly different numbers at the same instant.
- **Monotonic per client:** version numbers ensure a client never displays an older count after a newer one.
- **Absolute values, not deltas:** pushing the full count means a lost message never causes permanent drift; the next message corrects it.
- **Actor's own like** is shown optimistically by their client; the push may arrive with a count that already includes it (no double increment because the client switches to server values once v ≥ its like's version).
`,
      `
- The live path is **non-critical**: feed rendering fetches counts normally; if gateways or pub/sub are down, counts simply stop ticking.
- Gateways are N+20% provisioned across AZs; LB health checks remove dead ones.
- Pub/sub shard failure: replica promotion; gateways re-subscribe; brief gap of updates.
- Kill switch: a config flag lowers update frequency globally (e.g. 10 s) or disables live likes on low-priority surfaces under load.
`,
      `
- **Gateway crash:** 100k clients reconnect with **exponential backoff + jitter** to avoid a thundering herd; they re-send their sub list; each gets a fresh snapshot.
- **Reconnect storm** after a region-wide network blip: the LB admission-controls new connections; gateways accept at a fixed rate; clients fall back to static counts meanwhile.
- **Coalescer crash:** Kafka partition reassigned; new owner starts from committed offsets and the latest counts from Redis; a few duplicate emissions are deduped by version.
- **Slow consumers:** last-value queue per post per connection; disconnect stuck clients.
- **Message loss:** self-heals with the next absolute-count update; a client also refreshes counts on app foreground.
`,
      `
- **Connections ×2:** add gateways (stateless); the pub/sub interest map grows with distinct watched posts.
- **Hotter posts:** widen throttle interval adaptively and add relay fan-out layers; per-viewer cost stays bounded.
- **More event types** (comments count, shares): multiplex onto the same channel post:{id} with a type field, same throttling.
- **Global events:** pre-scale gateways and relays before known events (World Cup final).
`,
      `
- **Fan-out amplification** → coalescing per post + two-level subscription (gateway-level dedup).
- **Hot channel subscriber count** → relay tree.
- **Subscription churn** from scrolling → local maps + delayed unsubscribe (hysteresis).
- **Mobile battery/data:** frequent pushes drain battery → batch multiple post updates in one frame every 2 s; suspend live updates when the app is backgrounded.
- **Reconnect storms** after deploys or failures → jittered backoff, slow draining.
`,
      `
| Decision | Option A | Option B | Choice |
|---|---|---|---|
| Transport | WebSocket/MQTT push | Short polling | **Push** for app; edge-cached polling for anonymous public views |
| Payload | Delta (+1) | Absolute count + version | **Absolute**: lossy path self-heals |
| Rate | Every like | Coalesced per interval | **Coalesced** (1-5 s adaptive) |
| Subscription | Per viewer at pub/sub | Per gateway at pub/sub, per viewer locally | **Two-level**: dedups 10M viewers into ~2,500 subscriptions |
| Pub/sub tech | Kafka topic per post | In-memory pub/sub (Redis/NATS) | **In-memory**: millions of ephemeral channels |
| Delivery | At-least-once | At-most-once best effort | **Best effort**: next update corrects |

Main point: users perceive "live" at ~1 update per second; everything beyond that is wasted fan-out. Bound the rate at the source and dedup subscribers at the gateway.
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'Viewers (app / web)', kind: 'client' },
        { id: 'lb', label: 'L4 Load Balancer', kind: 'loadbalancer' },
        { id: 'gw', label: 'WebSocket/MQTT Gateways', kind: 'webserver' },
        { id: 'counter', label: 'Like Counter Service (existing)', kind: 'microservice' },
        { id: 'kafka', label: 'Kafka (like-events)', kind: 'kafka' },
        { id: 'coal', label: 'Coalescer / Throttler', kind: 'worker' },
        { id: 'pubsub', label: 'Pub/Sub tier (post:{id}:likes channels)', kind: 'eventbus' },
        { id: 'relay', label: 'Fan-out Relays (hot posts)', kind: 'worker' },
        { id: 'redis', label: 'Redis (current counts snapshot)', kind: 'redis' },
        { id: 'friend', label: 'Friend-like Personalization Worker', kind: 'worker' },
        { id: 'mon', label: 'Monitoring (fan-out rate, lag)', kind: 'monitoring' },
      ],
      edges: [
        { from: 'client', to: 'lb', label: 'WebSocket connect' },
        { from: 'lb', to: 'gw', label: 'least connections' },
        { from: 'counter', to: 'kafka', label: 'like events' },
        { from: 'counter', to: 'redis', label: 'counts' },
        { from: 'kafka', to: 'coal', label: 'consume by post' },
        { from: 'coal', to: 'pubsub', label: 'publish ≤1/s per post' },
        { from: 'pubsub', to: 'relay', label: 'hot channels' },
        { from: 'relay', to: 'gw', label: 'forward' },
        { from: 'pubsub', to: 'gw', label: 'subscribed posts' },
        { from: 'gw', to: 'redis', label: 'snapshot on subscribe' },
        { from: 'kafka', to: 'friend', label: 'liker ids' },
        { from: 'friend', to: 'gw', label: 'targeted push' },
        { from: 'gw', to: 'mon', label: 'metrics' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['subscribe', 'unsubscribe', 'viewport', 'reconnect', 'snapshot', 'concurrent'] },
      { dimension: 'API design', keywords: ['websocket', 'mqtt', 'sse', 'long-poll', 'version', '"op"'] },
      { dimension: 'Database design', keywords: ['soft state', 'gateway memory', 'redis', 'channel', 'ttl'] },
      { dimension: 'Scalability', keywords: ['fan-out', 'two-level', 'coalescing', 'throttle', 'relay', 'amplification'] },
      { dimension: 'Concurrency', keywords: ['monotonic', 'out-of-order', 'last value', 'back-pressure', 'absolute'] },
      { dimension: 'Fault tolerance', keywords: ['jitter', 'backoff', 're-subscribe', 'reconnect storm', 'kill switch', 'best effort'] },
      { dimension: 'Trade-offs', keywords: ['push', 'polling', 'delta', 'at-most-once', 'kafka topic per post'] },
      { dimension: 'Communication', keywords: ['out of scope', 'framing', 'math', 'main point', 'perceive'] },
    ],
    followUps: [
      'Do the fan-out math for a post with 10M viewers and 200k likes/s, with and without your design.',
      'Why push absolute counts with a version instead of +1 deltas?',
      'A gateway with 100k connections dies. Walk through the next 60 seconds.',
      'How would you change the design if updates must be delivered exactly (e.g. live price ticks for a trading app like Coinbase)?',
      'How do you add "Your friend Sam liked this" without per-viewer fan-out for every like?',
      'Users scroll fast; subscriptions churn at 20M/s. Where does that load land and how do you reduce it?',
      'How do you protect mobile battery and data usage?',
    ],
    whatIf: [
      'A live video is watched by 50M concurrent viewers during a global event.',
      'The pub/sub cluster loses a shard holding several of the hottest channels.',
      'A bad deploy disconnects all 200M clients at once.',
      'Product wants a live list of the last 20 likers shown on each post, not just the count.',
      'Coinbase variant: every price tick for BTC must reach 5M watchers within 200 ms.',
    ],
    next: ['facebook-live-comments', 'facebook-like-counter', 'chat-application'],
  },
  // ───────────────────────────────────────────── Facebook Live Comments
  {
    slug: 'facebook-live-comments',
    kind: 'HLD',
    title: 'Design a Live Comments Feature for Facebook',
    difficulty: 'Hard',
    tags: ['real-time', 'pub-sub', 'fan-out', 'websockets', 'ranking'],
    companies: ['Facebook'],
    summary: 'Stream comments on live videos and hot posts to millions of concurrent viewers within seconds, with ranking/sampling when comment rates explode.',
    statement: `## Design a Live Comments Feature for Facebook

When viewers watch a **Facebook Live video** (or a very active post), new comments appear on screen **in real time**, scrolling up as they arrive, without refreshing. Viewers can also post comments, which must appear for everyone within a couple of seconds.

**Scale**
- 2B users; at peak **50M concurrent viewers** across ~1M concurrent live videos.
- Long tail: most live videos have < 100 viewers; the biggest (a celebrity stream, a World Cup match) have **5-10M concurrent viewers**.
- Comment writes: **~500k comments/s** globally; a top stream can receive **50k comments/s**.

**Requirements**
- Post a comment; it is durably stored and appears to the author immediately and to others within ~2 s.
- Viewers see a live stream of new comments for the video they watch; on join they see the most recent ~50.
- When a video gets thousands of comments per second, a human cannot read them: show a **ranked/sampled subset** (friends first, high-quality, verified), at most ~5-10 comments/s per viewer.
- Moderation: profanity filters, blocked users, and the creator can delete comments; deleted comments must vanish from screens.

**Focus on:** the write path, real-time distribution (pub/sub, WebSocket/MQTT/SSE, gateways), the fan-out math for 10M viewers, sampling/throttling, and storage of comments.

**Out of scope:** video streaming itself, reactions/likes counters (separate problem), full-text comment search.`,
    functional: [
      'Post a comment on a live video; persisted and acknowledged within ~200 ms',
      'Viewers receive new comments in real time while watching',
      'On join, load the latest ~50 comments; scroll back to paginate older comments',
      'Rank or sample comments when the rate exceeds what a viewer can read (friends, verified, quality first)',
      'Creator/moderators can delete comments and block users; deletions propagate to live viewers',
      'Profanity and spam filtering before comments are broadcast',
      'Comments remain available for replay of the video (timestamped to video position)',
    ],
    nonFunctional: [
      '50M concurrent viewers; 10M on a single video',
      'Comment write throughput 500k/s global, 50k/s on one video',
      'Write → visible to other viewers p95 < 2 s',
      'Per-viewer delivery bounded to ≤ 10 comments/s (readability, battery, bandwidth)',
      'Write durability: an acknowledged comment is never lost; delivery to viewers is best-effort',
      'Availability 99.95% for posting; viewing degrades to polling rather than failing',
    ],
    clarifyingQuestions: [
      { q: 'Must every viewer see every comment?', a: 'No. For busy streams we show a sample; every comment is stored and visible on scroll-back or replay. Friends’ comments should always be shown to their friends.' },
      { q: 'What latency is acceptable?', a: 'A couple of seconds end-to-end. The author must see their own comment instantly.' },
      { q: 'Do we need ordering?', a: 'Roughly chronological is fine; strict global order is not required. Within one author, comments must not reorder.' },
      { q: 'Is there a persistent connection already?', a: 'Assume the app keeps an MQTT/WebSocket channel; web can use WebSocket or SSE.' },
      { q: 'How fast must deletions propagate?', a: 'Within a few seconds for live viewers; deleted comments must never be served from storage afterward.' },
      { q: 'Replay?', a: 'Yes: after the live ends, comments replay in sync with the video timeline.' },
    ],
    hints: [
      'Do the fan-out math first: 50k comments/s on one video × 10M viewers. What is the maximum a human can read, and what does that imply?',
      'Separate the durable write path (store the comment, moderation) from the best-effort broadcast path (pub/sub to viewers).',
      'Use a persistent connection tier (gateways) and a pub/sub topic per video. A gateway subscribes once per video with local viewers, regardless of how many local viewers there are.',
      'Insert a "broadcaster/sampler" per video between storage and pub/sub: if comments arrive faster than N/s, select the best N per second (friends are handled per viewer at the gateway).',
      'Storage: comments are append-only, read by (video_id, time). A wide-column store partitioned by video_id with time-bucketed clustering works; hot videos need bucketing to avoid giant partitions.',
      'Deletes and moderation: broadcast a tombstone event on the same channel; storage marks deleted. On join, read recent comments from a cache (Redis list per video) rather than the DB.',
    ],
    sections: sections(
      `
**Functional**
- POST comment (text ≤ 8,000 chars, optional reply_to), delete comment, block user.
- Subscribe to a video's live comment stream; get the last 50 on join; paginate older.
- Ranking/sampling under high rate; friend comments prioritized for friends.
- Moderation pipeline (profanity, spam ML) before broadcast; tombstones for deletes.
- Replay: comments tied to video offset.

**Non-functional**
- 50M concurrent viewers, 10M on one video; 500k comments/s global, 50k/s on one video.
- p95 < 2 s write-to-screen; per-viewer cap of ~10 comments/s.
- Writes durable; broadcast best-effort.

**Out of scope:** video delivery, reactions counts, search.

**Framing:** two separate systems: a **durable write path** (normal service + DB) and a **lossy real-time broadcast path** that is rate-bounded per viewer.
`,
      `
**Comments:** 500k/s peak, but average much lower: say 5B comments/day × 300 B (text ~150 B + ids, ts, metadata) = **1.5 TB/day**, ~550 TB/year, × RF 3 ≈ **1.6 PB/year**. Wide-column store with TTL/tiering to cheaper storage after 90 days.

**Connections:** 50M concurrent viewers; ~100k connections per gateway → **500 gateways** (+ headroom → 700) for live comments, or shared with the existing MQTT tier.

**Recent comments cache:** 1M live videos × last 200 comments × 300 B = **60 GB** in Redis.

**Broadcast bandwidth:** each viewer receives ≤ 10 comments/s × 300 B ≈ 3 KB/s. 50M viewers × 3 KB/s = **150 GB/s** egress at absolute worst; realistic average (most streams are quiet) ~1 comment/s per viewer → **15 GB/s**. Spread over 700 gateways = ~21 MB/s each.
`,
      `
~~~
Comment writes : 500k/s peak global
Hot video      : 50k comments/s
Viewers        : 50M concurrent, 10M on the top video
~~~

**Naive fan-out** for the hot video: 50k/s × 10M = **5 × 10^11 messages/s**. Impossible and useless (no human reads 50k comments/s).

**With per-video sampling to 10 comments/s:**
~~~
hot video: 10 comments/s × (pub/sub → ~1,000 gateways) = 10k msgs/s pub/sub egress
gateways → viewers: 10/s × 10M viewers = 100M pushes/s (spread over 1,000 gateways = 100k/s each)
~~~
Still big, so gateways **batch**: send one frame every 500 ms with up to 5 comments → 20M frames/s total, 20k frames/s per gateway. Fine.

**Writes:** 500k/s to storage — sharded across ~200 Cassandra nodes (2.5k writes/s/node) easily. Moderation ML: 500k inferences/s → GPU/CPU fleet with batching, or lightweight classifiers first and heavy models async.
`,
      `
~~~http
POST /v1/videos/{video_id}/comments
Idempotency-Key: <client uuid>
{ "text": "GOAL!!!", "reply_to": null, "video_offset_ms": 3912000 }
→ 201 { "comment_id": "c_9f..", "created_at": "...", "status": "visible|pending_review" }

GET    /v1/videos/{video_id}/comments?before=<cursor>&limit=50     (scroll back)
GET    /v1/videos/{video_id}/comments/replay?from_offset_ms=..&to_offset_ms=..
DELETE /v1/videos/{video_id}/comments/{comment_id}                 (author, creator or moderator)
POST   /v1/videos/{video_id}/blocks   { "user_id": 77 }
~~~

**Live channel (WebSocket / MQTT)**
~~~json
// client → gateway
{ "op": "join",  "video_id": 123 }
{ "op": "leave", "video_id": 123 }
// gateway → client (batched every 500 ms)
{ "op": "comments", "video_id": 123, "items": [ { "id": "c_9f", "user": {...}, "text": "GOAL!!!", "ts": ... } ] }
{ "op": "delete",   "video_id": 123, "ids": ["c_7a"] }
~~~

- The Idempotency-Key makes client retries safe (no duplicate comment).
- join returns the last 50 comments from cache, then streams.
`,
      `
| Data | Store | Why |
|---|---|---|
| Comments (durable) | **Cassandra** partitioned by (video_id, time bucket) | Append-heavy, time-ordered reads per video, linear scale |
| Recent comments per live video | **Redis** list / stream (last 200) | Instant join, scroll-back first page |
| Live broadcast | **Pub/sub tier** (Redis pub/sub, NATS or custom) with channel per video | Millions of ephemeral channels |
| Event log | **Kafka** comment-events | Durable buffer between write path, moderation, broadcaster, analytics |
| Blocks / moderation rules | **MySQL/Postgres** + cache | Small relational data |

Why not deliver directly from Kafka to gateways? Kafka is great for a few thousand topics with durable consumers; it is not designed for one topic per live video with thousands of short-lived subscribers each. Kafka feeds the broadcaster; a lightweight in-memory pub/sub does the per-video fan-out.
`,
      `
~~~sql
-- Cassandra
CREATE TABLE comments_by_video (
  video_id bigint, bucket int,            -- bucket = minute since stream start (hot videos), 0 otherwise
  comment_id timeuuid, author_id bigint, text text, reply_to timeuuid,
  video_offset_ms bigint, status tinyint, -- 0 visible, 1 deleted, 2 held for review
  PRIMARY KEY ((video_id, bucket), comment_id)
) WITH CLUSTERING ORDER BY (comment_id DESC);

CREATE TABLE comments_by_author (author_id bigint, comment_id timeuuid, video_id bigint,
  PRIMARY KEY ((author_id), comment_id));
~~~

**Redis**
~~~
recent:{video_id}      → LIST of last 200 serialized comments (LPUSH + LTRIM 0 199)
viewers:{video_id}     → approximate viewer count (HyperLogLog / counter)
blocked:{video_id}     → SET of blocked user_ids
~~~

timeuuid gives roughly chronological, unique ids without coordination. The time bucket bounds partition size: 50k comments/s × 60 s × 300 B ≈ 900 MB per minute bucket — still large, so very hot videos use 10 s buckets.
`,
      `
**Write path**
1. Client → LB → **Comment Service**: auth, rate-limit per user (e.g. 1 comment/s), block check, fast profanity filter.
2. Write to Cassandra (LOCAL_QUORUM) → ack 201 to the author; the client shows it immediately (optimistic).
3. Publish to Kafka **comment-events** keyed by video_id.

**Broadcast path**
4. **Moderation workers** (ML spam/toxicity) consume and emit approved/held decisions (low-latency classifiers inline; heavy models async with retroactive delete).
5. **Broadcaster** (one owner per video via Kafka partition): appends approved comments to Redis recent:{video_id}; if the video's rate ≤ 10/s it forwards all; else it **samples/ranks** the best 10 per second (verified authors, high-quality score, diverse authors, replies to the creator).
6. PUBLISH to pub/sub channel video:{id}:comments.
7. **Gateways** subscribed to that channel (only those with local viewers) batch and push to each connected viewer.

**Friend comments:** the broadcaster also publishes every comment's author_id into a lightweight "author" channel; each gateway checks whether any of its local viewers on that video are friends of the author (friend list cached per connection at join) and injects that comment for those viewers even if not sampled.

**Join flow:** client joins → gateway subscribes (if first local viewer) → returns recent:{video_id} from Redis → streams.
`,
      `
- **recent:{video_id}** Redis list: join and first-page scroll-back never hit Cassandra. 1M videos × 200 comments ≈ 60 GB.
- **Gateway-level cache:** each gateway keeps the last 50 comments per subscribed video in memory, so the 100,000th local joiner of a hot video costs zero network calls.
- **Author profile cache** (name, avatar) at the broadcaster so pushed messages are fully hydrated once, not by each gateway.
- **Friend lists** cached per connection at join (from the social graph service), TTL = session.
- **Blocked users** set cached at Comment Service (TTL 30 s + invalidation event).
`,
      `
- **Viewers:** DNS → L4 load balancer → gateway with least connections; connections are long-lived so balance at connect time and drain gracefully on deploy (1% per minute).
- **Comment Service:** stateless behind an L7 load balancer.
- **Broadcasters:** balanced by Kafka partition assignment (video_id), so each video has exactly one sampler (required for correct per-video rate limiting).
- **Hot videos:** a single broadcaster task per hot video is fine (it only processes 50k/s and emits 10/s), but the pub/sub channel has 1,000+ subscribing gateways → add **relay nodes** (fan-out tree) for videos above 1M viewers.
`,
      `
- **Kafka comment-events:** key video_id, 512 partitions, RF 3, acks=all. Decouples writes from moderation and broadcast; enables replay if broadcasters crash; also feeds analytics and notifications.
- **comment-moderation-decisions:** approve/hold/delete events, same key, so ordering per video is preserved.
- **Pub/sub channels** (video:{id}:comments): at-most-once, in-memory. Losing a broadcast is acceptable because the comment is durably stored and visible on scroll-back.
- **Back-pressure at gateways:** bounded per-connection queues; if a viewer falls behind, drop older live comments (keep newest) rather than buffering — live comments are only valuable while fresh.
`,
      `
- **Cassandra:** partition key (video_id, bucket) spreads hot videos across nodes per time bucket; normal videos use bucket 0.
- **Kafka/broadcasters:** partitioned by video_id; a hot video lands on one partition (50k msgs/s × 300 B = 15 MB/s), within a partition's capacity. If needed, the Comment Service pre-filters (drops low-quality comments from broadcast eligibility) before Kafka.
- **Pub/sub:** channels sharded by hash(video_id) across the cluster.
- **Gateways:** sharded by connection, not by video; one gateway can serve viewers of thousands of videos.
- **Redis recent lists:** sharded by video_id in Redis Cluster; the hottest list is read mostly via gateway caches.
`,
      `
- Cassandra RF 3 per region, LOCAL_QUORUM; async cross-region replication so viewers in other regions can scroll back.
- Kafka RF 3, min.insync.replicas 2.
- Redis recent lists: replica per shard; rebuildable from Cassandra (last 200 per video).
- Pub/sub: replicated for availability only; gateways re-subscribe after failover.
- **Multi-region broadcast:** each region runs gateways and pub/sub; the broadcaster for a video publishes to every region's pub/sub (or regions mirror the Kafka topic and run local broadcasters for their viewers).
`,
      `
- The live comment stream is a push channel and is not cacheable at a CDN, but WebSocket-capable edge networks can terminate TLS near users and proxy to regional gateways.
- **Fallback for anonymous / embedded viewers:** poll GET /comments/recent?video_id=..&since=.. which the CDN caches with max-age=2; millions of embedded viewers then cost one origin request per edge POP every 2 s.
- **Replay** comments for finished videos are static: precompute per-minute JSON chunks and serve them from the CDN.
- Avatars and emoji images via the image CDN.
`,
      `
- **Durable writes:** strong per write (LOCAL_QUORUM) and idempotent via Idempotency-Key.
- **Broadcast: eventual, best-effort, roughly ordered.** timeuuid gives near-chronological order; clients sort the small batch by id.
- **Per-author order:** comments from one author on one video share a Kafka partition, so they stay in order.
- **Read-your-writes:** the author's client inserts its own comment immediately; when it comes back via broadcast, dedup by comment_id.
- **Deletes:** a tombstone event on the same channel removes it from screens; storage status=deleted is authoritative, and caches (recent list) are updated by the broadcaster on delete.
`,
      `
- Posting depends on Comment Service + Cassandra + Kafka; viewing on gateways + pub/sub + Redis. They fail independently.
- If the broadcast path fails, clients fall back to polling the recent endpoint every 3-5 s.
- If Kafka is down, Comment Service still writes to Cassandra and spools events locally (or a CDC job back-fills); broadcast resumes later (stale comments may be skipped as too old for live).
- If moderation ML is slow, apply only the fast filters inline and run heavy models async with retroactive delete.
- Kill switch: lower per-viewer rate or disable live comments on low-priority videos under load.
`,
      `
- **Gateway crash:** clients reconnect with exponential backoff + jitter, re-join, receive recent comments from cache. Missed live comments are fine (visible on scroll-back).
- **Broadcaster crash:** Kafka partition reassigned; the new owner resumes from committed offsets; may re-send a few comments → clients dedup by comment_id.
- **Hot video spike:** sampling caps output; Comment Service rate limits per user and can enable slow mode (1 comment per 30 s per user) for the video.
- **Spam wave / raid:** per-video rate limits, new-account restrictions, creator-controlled "followers only" mode.
- **Redis loss:** rebuild recent lists from Cassandra on demand (read the latest bucket).
`,
      `
- **More viewers:** add gateways and relays; per-viewer cost is bounded by the sampling cap.
- **More comments:** Cassandra and Kafka scale horizontally; per-video sampling makes broadcast cost independent of comment rate.
- **More live videos:** pub/sub channel count grows; channels are cheap when idle.
- **Pre-scaling** for scheduled mega-events (World Cup): warm gateways, relays and broadcasters ahead of time.
`,
      `
- **Fan-out amplification** → sampling at the broadcaster + gateway-level subscriptions + 500 ms batching.
- **Hot channel subscribers** (1,000+ gateways) → relay tree.
- **Hot Cassandra partition** → time-bucketed partition key.
- **Moderation latency** → tiered: cheap inline filters, heavy async models.
- **Join storms** (a stream starts, 2M people join in 30 s) → gateway-local caches of recent comments and request coalescing on Redis.
`,
      `
| Decision | Option A | Option B | Choice |
|---|---|---|---|
| Delivery | Every comment to every viewer | Ranked/sampled ≤ 10/s | **Sampled**: humans cannot read more; friends always included |
| Transport | Polling | WebSocket/MQTT push | **Push**; edge-cached polling as fallback |
| Pub/sub | Kafka topic per video | In-memory channel per video | **In-memory**, Kafka only as durable input |
| Storage | Relational table | Cassandra by (video, bucket) | **Cassandra**: append-heavy, time-ordered |
| Ordering | Strict global | Approximate (timeuuid) | **Approximate**: cheaper, unnoticeable |
| Moderation | Fully sync | Tiered sync + async | **Tiered**: keeps p95 < 2 s |

Main point: the durable write path and the real-time broadcast path have very different guarantees. Bound the broadcast rate per video and you bound the whole system's cost.
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'Viewers / commenters', kind: 'client' },
        { id: 'lb', label: 'Load Balancer', kind: 'loadbalancer' },
        { id: 'cs', label: 'Comment Service', kind: 'microservice' },
        { id: 'rl', label: 'Rate Limiter (per user / slow mode)', kind: 'ratelimiter' },
        { id: 'db', label: 'Cassandra (comments_by_video)', kind: 'cassandra' },
        { id: 'kafka', label: 'Kafka (comment-events)', kind: 'kafka' },
        { id: 'mod', label: 'Moderation Workers (ML)', kind: 'worker' },
        { id: 'bc', label: 'Broadcaster / Sampler', kind: 'worker' },
        { id: 'redis', label: 'Redis (recent:{video_id} lists)', kind: 'redis' },
        { id: 'pubsub', label: 'Pub/Sub (video:{id}:comments)', kind: 'eventbus' },
        { id: 'gw', label: 'WebSocket/MQTT Gateways', kind: 'webserver' },
        { id: 'cdn', label: 'CDN (replay chunks, polling fallback)', kind: 'cdn' },
      ],
      edges: [
        { from: 'client', to: 'lb', label: 'POST comment' },
        { from: 'lb', to: 'cs', label: 'route' },
        { from: 'cs', to: 'rl', label: 'check' },
        { from: 'cs', to: 'db', label: 'persist' },
        { from: 'cs', to: 'kafka', label: 'publish' },
        { from: 'kafka', to: 'mod', label: 'moderate' },
        { from: 'mod', to: 'kafka', label: 'decisions' },
        { from: 'kafka', to: 'bc', label: 'consume by video' },
        { from: 'bc', to: 'redis', label: 'append recent' },
        { from: 'bc', to: 'pubsub', label: 'publish ≤10/s' },
        { from: 'pubsub', to: 'gw', label: 'subscribed videos' },
        { from: 'gw', to: 'client', label: 'push batches' },
        { from: 'gw', to: 'redis', label: 'recent on join' },
        { from: 'client', to: 'cdn', label: 'replay / poll' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['live video', 'join', 'scroll back', 'delete', 'moderation', 'replay'] },
      { dimension: 'API design', keywords: ['post /v1/videos', 'idempotency-key', 'websocket', 'mqtt', 'cursor', 'tombstone'] },
      { dimension: 'Database design', keywords: ['cassandra', 'comments_by_video', 'bucket', 'timeuuid', 'recent:{video_id}'] },
      { dimension: 'Scalability', keywords: ['fan-out', 'sampling', 'gateway', 'pub/sub', 'relay', 'batch'] },
      { dimension: 'Concurrency', keywords: ['ordering', 'dedup', 'read-your-writes', 'per-author', 'back-pressure'] },
      { dimension: 'Fault tolerance', keywords: ['jitter', 'backoff', 'fallback', 'polling', 'slow mode', 'kill switch'] },
      { dimension: 'Trade-offs', keywords: ['best-effort', 'durable', 'kafka topic per video', 'approximate', 'tiered'] },
      { dimension: 'Communication', keywords: ['out of scope', 'framing', 'main point', 'math', 'humans'] },
    ],
    followUps: [
      'Do the fan-out math for 50k comments/s and 10M viewers. What do you actually send?',
      'How do you guarantee a viewer sees their friends’ comments even when you sample?',
      'A creator deletes a comment that has already been pushed to 3M screens. Walk through what happens.',
      'Why not use one Kafka topic per live video?',
      'How would you replay comments in sync with the recorded video afterwards?',
      'A raid of 20k bot accounts floods a stream. What layers stop it?',
      'How would you rank comments in real time for a 10M-viewer stream?',
    ],
    whatIf: [
      'A head of state starts a live stream and 20M viewers join within 60 seconds.',
      'The pub/sub cluster in one region fails during the World Cup final.',
      'Moderation ML latency jumps to 5 s.',
      'Legal requires that comments from a banned user disappear from all live screens within 5 seconds.',
      'Product wants threaded replies to appear live under their parent comment.',
    ],
    next: ['live-likes-updates', 'chat-application', 'youtube'],
  },
  // ───────────────────────────────────────────── Page viewer count (Booking.com)
  {
    slug: 'page-viewer-count',
    kind: 'HLD',
    title: 'Design a Feature to Show the Number of Users Viewing a Page',
    difficulty: 'Medium',
    tags: ['real-time', 'presence', 'counters', 'heartbeats', 'caching'],
    companies: ['Booking.com'],
    summary: 'Show "23 people are looking at this hotel right now" on millions of hotel pages using heartbeats, TTL-based presence and approximate counting.',
    statement: `## Design "N People Are Viewing This Page Right Now"

On Booking.com, a hotel page shows a message like **"23 people are looking at this property right now"** (social proof / urgency). Design the feature end to end.

**Scale**
- 28M listed properties; **~5M concurrent visitors** at peak, each with 1-3 property pages open (tabs).
- Pages are viewed ~**1B times/day**; a popular hotel in Paris during a festival can have **10k concurrent viewers**.
- The number should update while the user stays on the page (e.g. every 10-30 seconds).

**Requirements**
- "Viewing" means: the page is open (and ideally visible) in a browser or app right now. Closing the tab, navigating away or a crashed browser must stop counting within ~30-60 s.
- Count distinct visitors (one user with 3 tabs on the same hotel counts once).
- The number is **approximate** — ±10% is fine — but it must never be absurd (negative, or stuck at 500 after everybody left).
- Must not slow down the hotel page; the core page must render even if this feature is down.

**Focus on:** how presence is detected (heartbeats vs WebSocket connections vs page-view logs), the data structure for "active viewers per page with expiry", read/write volume, and the trade-off between push and polling.

**Out of scope:** the booking flow, price/availability, fake-urgency ethics (mention that numbers must be honest; regulators have fined dark patterns).`,
    functional: [
      'Track which visitors currently have a property page open',
      'Show the count of distinct current viewers on the property page',
      'Update the displayed count periodically while the page is open',
      'Stop counting a viewer within ~60 s after they leave or their browser dies',
      'Count a visitor once across multiple tabs/devices of the same session or user',
      'Suppress the message below a threshold (e.g. show only if ≥ 2 viewers) and never inflate numbers',
    ],
    nonFunctional: [
      '5M concurrent visitors, ~10M open property pages at peak',
      'Heartbeat ingest ~500k-1M requests/s at peak (30 s interval)',
      'Count read p99 < 50 ms; feature must add 0 ms to page render (async load)',
      'Freshness: count reflects leaves/arrivals within 60 s',
      'Accuracy ±10%; availability 99.9% (it is non-critical, fail closed by hiding the badge)',
    ],
    clarifyingQuestions: [
      { q: 'What counts as "viewing"?', a: 'The property page is open and the tab is visible, measured by the client. Background tabs may count with a longer timeout or not at all; pick visible-only for honesty.' },
      { q: 'How fresh and exact must the number be?', a: 'Within about a minute and ±10%. It is social proof, not billing.' },
      { q: 'Logged-out users?', a: 'Most visitors are anonymous; use a first-party visitor_id cookie / device id for dedup.' },
      { q: 'Does it need to be live (push) or is periodic refresh OK?', a: 'Periodic refresh every 15-30 s is fine; no need for instant updates.' },
      { q: 'Do we need history?', a: 'Not for the feature; analytics may want aggregated views per hotel per hour, which comes from page-view logs anyway.' },
    ],
    hints: [
      'Define "viewing" precisely. How do you know someone has left if their browser just crashed? (You cannot rely on an unload event.)',
      'Heartbeats: while the page is visible, the client pings every N seconds. A viewer is active if their last heartbeat is within T. What N and T, and what is the resulting QPS?',
      'Data structure: per property, a set of (visitor_id → last_seen). A Redis sorted set with score = timestamp lets you ZADD on heartbeat, ZREMRANGEBYSCORE to expire, and ZCARD to count.',
      'Can the heartbeat response itself carry the current count? That removes a separate read request entirely.',
      'Hot properties (10k viewers) and 1M heartbeats/s: shard by property_id; for extreme pages, approximate with per-minute HyperLogLogs or local counting at the edge.',
      'Compare: WebSocket connection per viewer (count = open connections) vs HTTP heartbeats vs approximating from page-view logs in a stream processor. What does each cost at 5M concurrent users?',
    ],
    sections: sections(
      `
**Functional**
- Client reports presence for a property page while it is visible.
- Service returns the distinct-viewer count for that property (excluding the viewer).
- Count updates every ~20 s while the page stays open; viewers expire after ~60 s of silence.
- Dedup by visitor_id (cookie/device/user id) across tabs.
- Display rules: hide if < 2; never inflate; honest wording.

**Non-functional**
- 5M concurrent visitors, ~10M open pages; heartbeat ingest up to ~1M/s.
- Count p99 < 50 ms; loaded async so page render is unaffected.
- ±10% accuracy; ~60 s freshness; feature fails closed (badge hidden).

**Out of scope:** booking, pricing, analytics dashboards.

**Framing:** this is a **presence** problem: "set of active members per key with expiry", queried as a count.
`,
      `
**Presence state:** 10M open (property, visitor) pairs at peak. Redis sorted set entry ≈ visitor_id 16 B + score 8 B + skiplist overhead ~40 B ≈ **64 B** → 10M × 64 B ≈ **640 MB**. Tiny; even ×3 for replicas fits a small Redis Cluster.

**Active properties:** maybe 2M properties have ≥1 viewer at peak → 2M keys; average 5 viewers each, max ~10k.

**Alternative with HyperLogLog** per property per minute: 12 KB dense (or ~few hundred bytes sparse) × 2M properties × 2 minutes ≈ much bigger for small sets → sorted sets are better for the long tail; HLL only for extreme pages.

**Logs:** heartbeats are not stored durably (no value); page-view logs already exist for analytics.
`,
      `
**Heartbeat interval** N = 20 s, expiry T = 60 s (tolerates 2 lost heartbeats).

~~~
open visible pages at peak ≈ 10M (5M visitors × ~2 tabs; only visible ones beat → ~6M)
heartbeat QPS = 6M / 20 s  ≈ 300k req/s   (design for 1M/s with headroom and spikes)
each heartbeat = 1 ZADD + (occasionally) ZREMRANGEBYSCORE + 1 ZCARD → ~3 Redis ops
Redis ops ≈ 1M/s → ~10-15 Redis shards at ~100k ops/s each
~~~

**Reads:** the count is returned **in the heartbeat response**, so there is no separate read QPS. The initial page load makes one call (the first heartbeat) → +1B/day / 86,400 ≈ 12k/s avg, ~50k/s peak.

**Bandwidth:** heartbeat request ~300 B with headers, response ~100 B → 300k × 400 B ≈ **120 MB/s**. Use HTTP/2 keep-alive to cut handshake overhead.
`,
      `
~~~http
POST /v1/presence/heartbeat
Cookie: visitor_id=v_8f3...           (first-party, HttpOnly; or user id when logged in)
{ "property_id": 123456, "page": "property", "visible": true }
→ 200 { "viewers": 23, "next_heartbeat_s": 20, "show": true }

POST /v1/presence/leave                (best-effort via navigator.sendBeacon on pagehide)
{ "property_id": 123456 }
→ 204

GET /v1/presence/count?property_id=123456      (cacheable fallback, max-age=15)
→ 200 { "viewers": 23, "as_of": "..." }
~~~

- **next_heartbeat_s** lets the server slow clients down under load (adaptive interval: 20 s → 60 s) without a client release.
- The heartbeat is the read: one round trip both refreshes presence and fetches the count.
- **show** encodes display rules (threshold, kill switch, A/B experiment bucket) server-side.
- Client stops heartbeating when document.visibilityState becomes hidden, resumes on visible.
`,
      `
| Need | Choice | Why |
|---|---|---|
| Active viewers per property with expiry | **Redis sorted set** per property (member = visitor_id, score = last_seen) | O(log n) upsert, range-delete by time, O(1) ZCARD |
| Extreme pages (≥ 5k viewers) | **HyperLogLog** per property per 30 s bucket (PFADD/PFCOUNT over last 2 buckets) | Fixed 12 KB, ~1% error |
| Display config / thresholds | Feature flag service | Kill switch, experiments |
| Analytics | Existing page-view logs (Kafka → warehouse) | No need to persist heartbeats |

Why not a relational table (property_id, visitor_id, last_seen) with an index? 300k-1M upserts/s of ephemeral data with constant deletes is the worst workload for an OLTP DB (write amplification, vacuum). The data is **soft state**: losing it means the count is briefly low and self-heals within one heartbeat interval. In-memory is the right fit.

Why not count WebSocket connections? Holding 6M+ persistent connections costs ~60 gateways and complex infra for a number that updates every 20 s. Heartbeats over HTTP are simpler; WebSocket is only worth it if Booking already has a socket channel.
`,
      `
**Redis (sorted set per property)**
~~~
key:    pv:{property_id}
member: visitor_id
score:  last_seen_epoch_seconds

heartbeat(property, visitor, now):
  MULTI
    ZADD pv:{p} now visitor
    ZREMRANGEBYSCORE pv:{p} -inf (now - 60)
    ZCARD pv:{p}
    EXPIRE pv:{p} 120
  EXEC
~~~
(Run as a single Lua script for atomicity and one round trip. ZREMRANGEBYSCORE can be done only every ~5th call per key to save work.)

**HLL mode for hot properties**
~~~
pvh:{property_id}:{bucket30s}  → HyperLogLog, EXPIRE 90
count = PFCOUNT pvh:{p}:{b} pvh:{p}:{b-1}      (union of last 60 s)
hot:{property_id}              → flag set when ZCARD > 5000
~~~

**Local counter cache (app server)**
~~~
count_cache[property_id] = (count, fetched_at)   TTL 5 s
~~~
`,
      `
~~~
Browser/app (visible property page)
  └─ every 20 s: POST /presence/heartbeat  (sendBeacon "leave" on pagehide)
       → CDN/edge (TLS, no caching for POST)
       → Load Balancer
       → Presence Service (stateless)
            ├─ Lua script on Redis Cluster shard owning pv:{property_id}
            │     ZADD + trim + ZCARD → count
            └─ returns { viewers: count − 1, show, next_heartbeat_s }
~~~

- Count excludes the viewer themselves ("23 other people").
- **Hot properties:** when ZCARD exceeds 5k, the Presence Service switches that property to HLL mode, and caches the count locally for 5 s, so 10k viewers × 1 heartbeat/20 s = 500 req/s on that key → only a few PFADDs + PFCOUNT per second after local batching.
- **Adaptive load shedding:** if Redis latency rises, the service returns next_heartbeat_s = 60 to all clients, cutting load 3x within a minute.
- **Bot filtering:** heartbeats from known bots / no-JS crawlers are ignored (bots do not run the visibility logic; also filter by user-agent and rate per visitor).
- Analytics remains on the existing page-view pipeline; heartbeats are not logged.
`,
      `
- **Local in-process count cache** (TTL 5 s) per property on each Presence Service instance: for hot properties, most heartbeats only need ZADD; the count can be 5 s stale.
- **Write batching:** a Presence Service instance can buffer ZADDs for 1 s and pipeline them per Redis shard (cuts round trips ~10x).
- **GET /count fallback** (for clients that cannot heartbeat, e.g. AMP pages or search result cards) is **CDN-cacheable** with max-age=15.
- Search result pages that show "Booked 5 times today" use different, batch-computed data — not this system.
`,
      `
- Clients → GeoDNS → regional L7 load balancer → Presence Service pods (stateless, round-robin). Autoscale on RPS.
- **Redis Cluster** routes by hash slot of pv:{property_id}; hot keys are handled by the local cache and HLL mode, not by the LB.
- Use **HTTP/2 / keep-alive** between client and edge to make the frequent heartbeat cheap; edge to origin connection pooling.
- **Jittered heartbeats** (20 s ± 3 s) prevent synchronized bursts, e.g. after a marketing email lands and 500k people open pages at the same moment.
`,
      `
- **No queue on the hot path:** a heartbeat must return the current count synchronously, and the state is ephemeral; adding Kafka would add latency and cost without benefit.
- **Optional async variant:** if the count does not need to be in the response, clients could fire-and-forget heartbeats into Kafka, a stream processor (Flink) keeps per-property sessions with a 60 s session window and writes counts to a cache every 10 s. Better for very high scale, but adds 10-20 s of lag and a second read path. Mention it as the scale-out option.
- **Kafka is used only for analytics** via the existing page-view event stream.
- Config changes (threshold, kill switch) are pushed via the feature-flag system's pub/sub.
`,
      `
- **Shard key:** property_id. All viewers of a property live in one sorted set on one shard → ZCARD is a single-key O(1) call.
- 2M active keys spread evenly over ~16 shards via hash slots.
- **Hot key** (a Paris hotel at 10k viewers): sorted set of 10k entries is small (640 KB); the issue is ops/s, mitigated by local caching, batching and HLL mode. If one property ever needed more, split into pv:{p}:{0..7} by hash(visitor_id) and sum ZCARDs (distinct because a visitor always hashes to the same sub-key).
- No cross-shard queries are needed.
`,
      `
- Redis Cluster with **1 replica per primary**, automatic failover. Async replication may lose the last second of heartbeats on failover — irrelevant, the next heartbeat repopulates.
- No persistence (no AOF/RDB needed): presence is soft state. After a full Redis loss, counts are low for up to 20-60 s, then self-heal.
- Multi-region: each region has its own Redis; a visitor's heartbeats go to their nearest region. Global count = sum over regions — query each region's ZCARD (cache 10 s) or replicate per-region counts via a small pub/sub. Double counting is impossible because one visitor talks to one region (GeoDNS stickiness).
`,
      `
- The hotel page HTML is CDN-cached and **must not** include the count (it would break caching and be stale). The badge is loaded **client-side** after render via the heartbeat call.
- The CDN edge terminates TLS and keeps HTTP/2 connections warm for heartbeat POSTs (not cached).
- GET /count fallback is cached at the edge for 15 s per property: for a 10k-viewer page, origin sees one request per POP every 15 s.
- The JS snippet for the badge is a static CDN asset.
`,
      `
- **Eventual and approximate:** a viewer that left is counted for up to 60 s; a new viewer appears on others' screens at their next heartbeat (≤ 20 s). ±10% is acceptable.
- **Atomic per key:** the Lua script (ZADD + trim + ZCARD) runs atomically on the shard, so counts are self-consistent for that moment.
- **Dedup:** a visitor with 3 tabs has one member in the set (same visitor_id); logged-in users use user_id so phone + laptop count once.
- **Clock skew:** use the Presence Service's clock (not the client's) for scores; servers are NTP-synced, and 1-2 s skew is irrelevant against a 60 s window.
- **Honesty:** never show cached high values once the key has expired; if data is missing, hide the badge.
`,
      `
- Non-critical feature: if the Presence Service or Redis is down, the client hides the badge. The hotel page and booking are unaffected because the badge loads asynchronously with a 500 ms timeout.
- Kill switch via feature flag; the server can also return show=false globally.
- Adaptive heartbeat interval (next_heartbeat_s) is the main load-shedding lever.
- Multi-AZ Redis replicas; stateless service across 3 AZs.
`,
      `
- **Lost heartbeats** (mobile network): T = 3 × N tolerates two lost beats before a viewer drops.
- **Browser crash / tab killed:** no leave event, so the viewer expires after 60 s (this is why heartbeats + TTL, not open/close events).
- **Redis shard failover:** count dips for one interval, then recovers.
- **Thundering herd after failover:** clients use jittered retry; the service caps Redis concurrency per shard and returns show=false on timeout.
- **Bots/scrapers** inflating counts: JS visibility gating, per-visitor rate limit (1 heartbeat per 10 s per property), known-bot filter.
`,
      `
- **10x visitors:** heartbeats scale linearly → more stateless pods and Redis shards; or raise the interval to 30-60 s (halves load at slight freshness cost).
- **Beyond that:** switch to the async stream variant (Kafka + Flink session windows) where counts are computed every 10 s and served from cache; or count at the edge (each CDN POP keeps local per-property HLLs and periodically merges them — HLLs are mergeable).
- **More page types** (flights, attractions): same API with a namespaced key (pv:{type}:{id}).
`,
      `
- **Heartbeat volume** is the dominant cost → longer intervals, visibility gating, HTTP/2, response-carried counts.
- **Hot properties** → local caches, HLL mode, sub-key split.
- **ZREMRANGEBYSCORE on every call** for big sets → amortize (every 5th call) or let EXPIRE + lazy trim handle it.
- **Synchronized load spikes** (email campaigns, app push) → jittered intervals.
`,
      `
| Decision | Option A | Option B | Choice |
|---|---|---|---|
| Presence detection | Page-load events only | Heartbeats + TTL | **Heartbeats**: detects leaves and crashes |
| Transport | WebSocket per viewer | HTTP heartbeat every 20 s | **HTTP**: far simpler; 20 s freshness is enough |
| Data structure | Exact sorted set | HyperLogLog | **Sorted set** for most; **HLL** for very hot pages |
| Count delivery | Separate read call | Returned in heartbeat response | **In response**: halves requests |
| Durability | Persist presence | Soft state in memory | **Soft state**: self-heals in one interval |
| Sync vs async | Synchronous Redis update | Kafka + Flink sessionization | **Sync** at this scale; async if 10x |

Main point: presence = "set with expiry per key". Heartbeats plus a TTL'd sorted set give a correct, self-healing, approximate count with a tiny footprint; the rest is load shedding.
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'Browser / app (property page)', kind: 'client' },
        { id: 'cdn', label: 'CDN / edge (TLS, cached page & JS)', kind: 'cdn' },
        { id: 'lb', label: 'Load Balancer (GeoDNS + L7)', kind: 'loadbalancer' },
        { id: 'web', label: 'Property Page Web Server', kind: 'webserver' },
        { id: 'ps', label: 'Presence Service', kind: 'microservice' },
        { id: 'redis', label: 'Redis Cluster (pv:{property_id} sorted sets)', kind: 'redis' },
        { id: 'cache', label: 'Local count cache (5 s)', kind: 'cache' },
        { id: 'flags', label: 'Feature Flags (threshold, kill switch)', kind: 'microservice' },
        { id: 'kafka', label: 'Kafka (page-view analytics)', kind: 'kafka' },
        { id: 'mon', label: 'Monitoring (heartbeat QPS, Redis latency)', kind: 'monitoring' },
      ],
      edges: [
        { from: 'client', to: 'cdn', label: 'GET page, POST heartbeat' },
        { from: 'cdn', to: 'web', label: 'page miss' },
        { from: 'cdn', to: 'lb', label: 'heartbeat' },
        { from: 'lb', to: 'ps', label: 'route' },
        { from: 'ps', to: 'cache', label: 'hot counts' },
        { from: 'ps', to: 'redis', label: 'Lua ZADD/trim/ZCARD' },
        { from: 'ps', to: 'flags', label: 'display rules' },
        { from: 'web', to: 'kafka', label: 'page views' },
        { from: 'ps', to: 'mon', label: 'metrics' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['distinct', 'visitor_id', 'expire', 'visible', 'threshold', 'honest'] },
      { dimension: 'API design', keywords: ['post /v1/presence/heartbeat', 'next_heartbeat_s', 'sendbeacon', 'leave', 'show'] },
      { dimension: 'Database design', keywords: ['sorted set', 'zadd', 'zcard', 'zremrangebyscore', 'hyperloglog', 'soft state'] },
      { dimension: 'Scalability', keywords: ['heartbeat', 'interval', 'hot', 'local cache', 'shard', 'jitter'] },
      { dimension: 'Concurrency', keywords: ['lua', 'atomic', 'dedup', 'clock', 'tabs'] },
      { dimension: 'Fault tolerance', keywords: ['self-heal', 'kill switch', 'hide', 'timeout', 'load shedding', 'replica'] },
      { dimension: 'Trade-offs', keywords: ['websocket', 'polling', 'approximate', 'async', 'flink'] },
      { dimension: 'Communication', keywords: ['out of scope', 'framing', 'presence', 'main point', 'define'] },
    ],
    followUps: [
      'Why can you not rely on the browser unload event to decrement the count?',
      'Pick a heartbeat interval and expiry. Show the QPS math and what happens to freshness if you double the interval.',
      'How do you count a user with three tabs and a phone exactly once?',
      'One hotel has 50k concurrent viewers. What changes?',
      'How would you do this with WebSockets, and when would that be the better choice?',
      'How would you make this work across three regions without double counting?',
      'How do you stop scrapers from inflating the number, and how do you keep it honest?',
    ],
    whatIf: [
      'A marketing email causes 2M users to open hotel pages within the same minute.',
      'The Redis cluster restarts and all presence data is lost.',
      'A regulator requires that the number shown be provably accurate within 10%.',
      'Product wants to show "5 people from your country are looking" (segmented counts).',
      'Heartbeat traffic costs more than the rest of the page; finance asks you to cut it by 80%.',
    ],
    next: ['live-likes-updates', 'distributed-rate-limiter'],
  },
  // ───────────────────────────────────────────── Latest stock prices worldwide
  {
    slug: 'stock-price-viewer',
    kind: 'HLD',
    title: 'Design a System to View Latest Stock Prices Worldwide',
    difficulty: 'Hard',
    tags: ['real-time', 'pub-sub', 'market-data', 'caching', 'websockets'],
    companies: ['Google', 'Bloomberg', 'Amazon'],
    summary: 'Ingest exchange market-data feeds and serve latest quotes and live ticks to 50M users worldwide with sub-second freshness.',
    statement: `## Design a System to View Latest Stock Prices Worldwide

Build the backend for a **finance site / app (Google Finance, Bloomberg, Yahoo Finance)** where users look up the **latest price** of any listed instrument and watch **live updating quotes** on watchlists and charts.

**Inputs:** market-data feeds from ~**100 exchanges** worldwide (NYSE, NASDAQ, LSE, TSE, NSE, ...) and data vendors, delivered as binary multicast/TCP streams (e.g. ITCH, FIX/FAST) or vendor APIs. Feeds carry trades and best bid/ask updates.

**Scale**
- ~**100,000 instruments** (stocks, ETFs, indices, FX, crypto); popular tickers (AAPL, TSLA, NVDA, SPY) dominate traffic.
- Inbound: **~5M updates/s** at market open across all feeds (raw quote churn), ~500k trades/s.
- Users: **50M daily**, **5M concurrent** at US market open; each watches ~10-20 symbols.
- Reads: **1M quote lookups/s** (pages, search, widgets) plus live push to concurrent users.

**Requirements**
- Latest price, change %, volume, day high/low per symbol, freshness **< 1 s** for real-time-licensed users; **15-minute delayed** data for free users on exchanges that require it (licensing!).
- Live updates on open watchlists; intraday chart (1-minute candles) and historical daily candles.
- Correctness: never show a price from the wrong instrument or out-of-order (price jumping back).

**Focus on:** feed ingestion/normalization, the latest-quote store, fan-out of ticks to millions of clients (conflation!), global distribution, delayed vs real-time entitlement.

**Out of scope:** order placement/trading, news, portfolio P&L accounting. This is a **viewing** system, not a trading system (no microsecond HFT requirements).`,
    functional: [
      'Ingest and normalize trades and quotes from ~100 exchange/vendor feeds',
      'Serve the latest quote (last, bid/ask, change, volume, high/low) for any symbol',
      'Push live updates for symbols on a user’s open watchlist or page',
      'Intraday 1-minute candles and historical daily candles for charts',
      'Respect entitlements: real-time vs 15-minute delayed per exchange and user plan',
      'Show market status (pre-market, open, closed, halted) per exchange',
      'Symbol search / lookup (ticker, name, ISIN) across exchanges',
    ],
    nonFunctional: [
      'Ingest 5M updates/s peak with no data loss at the feed handler',
      'Freshness: exchange → user screen p95 < 1 s for real-time users',
      'Quote lookup p99 < 50 ms globally at 1M reads/s',
      '5M concurrent push connections; per-client update rate bounded (≤ 4 updates/s per symbol)',
      'Availability 99.99% during market hours; graceful degrade to delayed data',
      'Per-symbol ordering: displayed prices never go backwards in sequence',
    ],
    clarifyingQuestions: [
      { q: 'Is this for trading or for viewing?', a: 'Viewing. Sub-second is fine; we are not an HFT system. Bloomberg Terminal pro users get faster data, but the consumer app tolerates ~1 s.' },
      { q: 'Do all users get real-time data?', a: 'No. Many exchanges charge per real-time user. Free users get delayed data (15 min) for those exchanges; paid users get real-time. Enforcing this is a legal requirement.' },
      { q: 'How many updates per second should a client receive?', a: 'Humans cannot read more than a few per second; conflate to at most ~4 updates/s per symbol per client.' },
      { q: 'Do we need full order book depth?', a: 'No, only top of book (best bid/ask) and last trade for the consumer product.' },
      { q: 'Historical data?', a: 'Daily candles for 30+ years and intraday 1-minute candles for the last 30 days.' },
      { q: 'Where are users?', a: 'Worldwide; the biggest concurrency peak is at US market open (9:30 ET).' },
    ],
    hints: [
      'Start with the input side: exchanges push millions of updates per second, but you only need the latest state per symbol for most reads. What does that suggest?',
      'Feed handlers normalize each exchange format into one internal message {symbol_id, seq, ts, last, bid, ask, volume} and publish to Kafka partitioned by symbol.',
      'The latest-quote store is a tiny key-value map: 100k symbols × ~200 B = 20 MB. Where can you keep copies of it? (Everywhere: Redis, every API server, every edge.)',
      'Conflation: if a symbol updates 1,000 times per second, a viewer needs only the latest value every 250 ms. Where do you conflate: at the source, at the gateway, or both?',
      'For push: gateways hold WebSocket/SSE connections; they subscribe to symbol channels from a regional pub/sub fed by the global stream. Fan-out math: 5M users × 15 symbols.',
      'Delayed data is just the same stream run through a 15-minute delay buffer. Entitlements decide which channel a user subscribes to: quote.rt.AAPL vs quote.delayed.AAPL.',
    ],
    sections: sections(
      `
**Functional**
- Feed ingestion & normalization from ~100 exchanges/vendors (trades + top of book).
- Latest quote API per symbol (batch for watchlists), live push for open views.
- Candles: 1-minute intraday (30 days), daily (30+ years).
- Entitlements: real-time vs 15-minute delayed per exchange per user plan.
- Market status, halts, symbol search.

**Non-functional**
- 5M inbound updates/s; 1M quote reads/s; 5M concurrent push connections.
- < 1 s exchange-to-screen for real-time users; per-symbol monotonic sequence.
- 99.99% availability during market hours.

**Out of scope:** trading, order book depth, news, portfolio accounting.

**Framing:** the inbound stream is huge but the **state** is tiny (latest quote per symbol). Conflate early, replicate the state everywhere, and bound per-client push rates.
`,
      `
**Latest quote state:** 100k symbols × ~200 B (last, bid, ask, sizes, open/high/low/close, volume, change, seq, ts) = **20 MB**. Fits in memory of every server, trivially.

**Raw feed volume:** 5M updates/s × ~60 B normalized = **300 MB/s** at peak; a 6.5-hour session ≈ 3-4 TB/day raw if all quotes are archived. We archive trades (~500k/s × 40 B ≈ 20 MB/s ≈ 470 GB/day) and conflated quotes, not every raw quote.

**Candles:**
~~~
1-min candles: 100k symbols × 390 min/day × 48 B = 1.9 GB/day → 30 days ≈ 56 GB
daily candles: 100k × 252 days × 30 years × 48 B ≈ 36 GB
~~~
A time-series store (TimescaleDB / ClickHouse / kdb+ / Bigtable) handles this easily.

**Connections:** 5M concurrent / ~100k per gateway → **50 gateways** + headroom (~80) spread across regions.
`,
      `
~~~
Inbound updates      : 5M/s at open (~1M/s average in session)
After source conflation (latest per symbol every 100 ms): ≤ 100k symbols × 10/s = 1M/s max,
   realistically ~200k/s (most symbols update less than 10x/s)
Quote reads (REST)   : 1M/s (pages, search, embeds), heavily skewed to ~500 symbols
Push subscriptions   : 5M users × 15 symbols = 75M (user, symbol) subscriptions
~~~

**Push fan-out math:** with per-client conflation at 4 updates/s per symbol and ~1/3 of watched symbols changing in a 250 ms window:
~~~
75M subs × 4/s × 1/3 ≈ 100M symbol-updates/s → batched per client into 1 frame per 250 ms
frames = 5M clients × 4/s = 20M frames/s ÷ 80 gateways = 250k frames/s per gateway
~~~
Heavy but feasible with efficient gateways (binary/compact JSON frames, epoll, batching). Lower to 2 frames/s per client for mobile to halve it.

**REST reads:** 1M/s served from in-memory state on API servers + CDN micro-caching (1 s TTL) for anonymous traffic, so origin sees far less.
`,
      `
~~~http
GET /v1/quotes?symbols=AAPL,MSFT,TSLA&fields=last,change,volume
Authorization: Bearer <token>            (entitlement derived from user plan)
→ 200 { "quotes": [ { "symbol": "AAPL", "exchange": "XNAS", "last": 231.42, "change_pct": 1.23,
          "bid": 231.41, "ask": 231.43, "volume": 51234567, "seq": 88123401,
          "ts": "2026-12-24T14:31:02.123Z", "delayed": false, "market_status": "open" } ] }

GET /v1/candles?symbol=AAPL&interval=1m&from=..&to=..
GET /v1/candles?symbol=AAPL&interval=1d&from=1996-01-01
GET /v1/symbols/search?q=apple&limit=10
~~~

**Live stream (WebSocket or SSE)**
~~~json
// client → gateway
{ "op": "sub", "symbols": ["AAPL", "TSLA"] }
{ "op": "unsub", "symbols": ["TSLA"] }
// gateway → client (batched every 250 ms, only changed symbols)
{ "op": "q", "t": 1766586662123, "u": [ ["AAPL", 231.42, 1.23, 88123401], ["MSFT", 498.10, -0.4, 5512200] ] }
~~~

- Compact arrays in frames save ~60% bandwidth vs verbose JSON.
- **seq** lets clients drop out-of-order updates (apply only if seq > last).
- Entitlement is enforced server-side: the gateway maps a user to rt or delayed channels; the client cannot choose.
`,
      `
| Data | Store | Why |
|---|---|---|
| Raw normalized feed | **Kafka** partitioned by symbol (RF 3, 24 h retention) | Ordered per symbol, replayable, multiple consumers |
| Latest quote per symbol | **In-memory** on every API/gateway node + **Redis** as the shared copy | 20 MB; sub-ms reads |
| 1-minute & daily candles | **ClickHouse / TimescaleDB** (or Bigtable / kdb+ at Bloomberg) | Time-series, columnar, fast range scans |
| Symbol reference data | **Postgres** + **Elasticsearch** for search | Relational master data; fuzzy search |
| Entitlements | Postgres + cache | Per user, per exchange licensing |
| Trade archive | **S3** Parquet | Cheap, analytics, audit for licensing reports |

The key point: the latest-quote "database" is so small that the best store is **RAM everywhere**; Redis is just the bootstrap/shared copy for nodes that start up mid-session.
`,
      `
**Normalized market data message (Kafka, binary e.g. SBE/Protobuf)**
~~~
MarketUpdate {
  symbol_id: u32, exchange: u16, seq: u64,       // per-symbol monotonic sequence
  exch_ts_ns: u64, recv_ts_ns: u64,
  type: TRADE | QUOTE | STATUS,
  last: i64 (price × 10^4), last_size: u32,
  bid: i64, bid_size: u32, ask: i64, ask_size: u32,
  cum_volume: u64
}
~~~

**Redis**
~~~
q:rt:{symbol_id}       → HASH last, bid, ask, change, volume, high, low, seq, ts
q:delayed:{symbol_id}  → same, 15 minutes behind
status:{exchange}      → open | closed | halted | pre
~~~

**Time-series (ClickHouse)**
~~~sql
CREATE TABLE candles_1m (
  symbol_id UInt32, minute DateTime, open Decimal(18,4), high Decimal(18,4),
  low Decimal(18,4), close Decimal(18,4), volume UInt64
) ENGINE = ReplacingMergeTree ORDER BY (symbol_id, minute);
~~~

Prices as fixed-point integers (price × 10^4) avoid floating point errors.
`,
      `
~~~
Exchanges (multicast / TCP / vendor APIs) — colocated feed handlers in NY4, LD4, TY3...
   └─► Feed Handlers (A/B redundant lines, gap detection, normalize)
         └─► Kafka "md.normalized" (key = symbol_id)
               ├─► Quote Builder: maintains latest quote per symbol, conflates to ≤ 10 updates/s/symbol
               │       └─► Kafka "md.conflated" + Redis q:rt:*
               ├─► Delay Service: 15-minute buffer → Kafka "md.delayed" + Redis q:delayed:*
               ├─► Candle Builder: 1-min OHLCV (tumbling windows) → ClickHouse
               └─► Archiver → S3
"md.conflated"/"md.delayed" replicated to each region (MirrorMaker or a global backbone)
   └─► Regional Fan-out: pub/sub channels per symbol (rt.AAPL, delayed.AAPL)
         └─► Push Gateways (WebSocket/SSE): per-client conflation to 250 ms frames
REST Quote API: in-memory snapshot (subscribed to md.conflated) → CDN micro-cache
~~~

- **Feed handlers** sit close to exchanges (colocation or vendor POPs), consume both redundant A/B multicast lines and arbitrate by sequence number; gaps trigger retransmission/snapshot requests.
- **Conflation at two levels:** source (Quote Builder, 100 ms) and per client (gateway, 250 ms). Conflation always keeps the **latest** value; no queue builds up.
- **Global distribution:** ingest where exchanges are; distribute conflated streams over a private backbone to regional fan-out clusters near users.
`,
      `
- **The latest-quote cache is the product.** Every REST API node and gateway holds the full 20 MB snapshot in memory, kept current by subscribing to md.conflated. Reads are local hash lookups: microseconds.
- **Redis** holds the shared snapshot so new nodes can bootstrap (load all 100k keys in ~1 s), then follow the stream from the latest offset.
- **CDN micro-caching:** anonymous GET /quotes for popular symbols cached for **1 s** at the edge. 1M req/s of AAPL lookups → 1 origin request per second per POP.
- **Candles:** historical daily candles are immutable → long TTL in CDN/Redis; the current minute's candle is built in memory and merged on read.
- **Entitlement cache:** user → plan/exchanges, cached for the session in the gateway/API (TTL 5 min).
`,
      `
- Users → GeoDNS/anycast to nearest region → **L4 LB** for WebSocket gateways (balance at connect, least-connections), **L7 LB** for REST APIs.
- Gateways are stateless apart from connections; clients re-subscribe on reconnect.
- **US open thundering herd:** at 9:30 ET millions of apps connect/subscribe at once → pre-scale gateways at 9:00 ET (scheduled scaling), and stagger reconnects with jitter.
- Feed handlers are not load balanced: each exchange feed is pinned to a primary + hot standby handler pair.
`,
      `
- **Kafka md.normalized**: partitioned by symbol_id (e.g. 256 partitions), RF 3, acks=all, 24 h retention. Keying by symbol gives per-symbol ordering, which is required for monotonic sequences.
- **md.conflated** and **md.delayed**: lower volume, replicated cross-region.
- **Regional pub/sub** (custom fan-out tier, NATS, or Redis pub/sub) with one channel per (entitlement, symbol). Gateways subscribe once per symbol with ≥ 1 local subscriber.
- **Back-pressure:** never queue stale prices. Gateways keep a "last value per symbol" slot per client; a slow client simply gets fewer, newer updates (conflation), not a growing queue.
- Low-latency alternative for pro users (Bloomberg Terminal): bypass Kafka with direct multicast/UDP distribution inside the data centre; Kafka adds ~5-20 ms, acceptable for consumers.
`,
      `
- **Ingest** sharded by exchange (feed handlers) and then by symbol_id (Kafka partitions, Quote Builder tasks).
- **Hot symbols** (SPY, AAPL, TSLA at open: thousands of updates/s each) stay on one partition; that is fine because per-symbol processing is a tiny in-memory update, and conflation cuts output to 10/s.
- **Time-series** sharded by symbol_id with time ordering; ClickHouse distributed tables.
- **Fan-out channels** sharded by symbol across the pub/sub cluster; the hottest channels (SPY) use a relay tree to reach all gateways.
- Gateways shard by connection, not by symbol.
`,
      `
- **Feed handlers:** active/active A/B line arbitration + hot standby process per feed in a second data centre; exchange-provided snapshot/recovery channels to fill gaps.
- **Kafka:** RF 3 within region; MirrorMaker 2 / cluster linking to user-facing regions.
- **Redis snapshot:** replicated per region (primary + replicas).
- **ClickHouse:** ReplicatedMergeTree with 2-3 replicas per shard.
- **Reference data / entitlements (Postgres):** synchronous standby; read replicas in each region.
`,
      `
- **REST quotes:** CDN micro-cache 1 s for anonymous/delayed users (huge offload for viral tickers on news). Real-time-entitled responses are per-user-authorized → cache key includes the entitlement tier, not the user (e.g. tier=rt or tier=delayed).
- **Candles and historical charts:** immutable past data cached for hours/days at the edge.
- **Static assets / chart libraries** via CDN.
- **Edge WebSocket termination** near users reduces connect latency; the stream itself is not cacheable.
`,
      `
- **Per-symbol monotonicity:** every update carries a per-symbol seq; Quote Builder, gateways and clients apply an update only if seq > last_seq. Prices never jump backwards on screen.
- **Eventual across regions:** Tokyo users may see an update ~100-200 ms after New York users. Fine for viewing.
- **Exchange corrections / busted trades:** the feed sends a correction; the Quote Builder and Candle Builder apply it (ReplacingMergeTree updates the affected minute); clients receive the corrected quote.
- **Delayed stream** is deterministic: delayed quote at time t = latest real-time quote at t − 15 min, so different nodes agree.
- **Closing prices** are authoritative from the exchange's official close message, not our last tick.
`,
      `
- 99.99% during market hours: multi-AZ everything, multi-region user-facing clusters.
- If real-time distribution to a region fails, gateways fall back to REST polling of the snapshot or to the delayed stream with a visible "delayed" label (never present stale data as live: show ts).
- If an exchange feed is down, mark that exchange's symbols as **stale** (UI shows "as of 10:31:02") instead of silently freezing prices.
- Feature flags to reduce push frequency globally under load (250 ms → 1 s).
`,
      `
- **Feed gap (lost multicast packets):** detected via exchange sequence numbers; request retransmission or a snapshot; until healed, mark affected symbols stale.
- **Feed handler crash:** hot standby takes over within seconds; Kafka dedups via (exchange, exchange_seq) idempotency in the Quote Builder.
- **Quote Builder crash:** state is tiny; rebuild from Redis snapshot + replay last minutes from Kafka.
- **Gateway crash:** clients reconnect with jitter, re-subscribe, receive current snapshot immediately.
- **Bad tick** (fat-finger price from a vendor): sanity checks (price band vs previous close, e.g. ±50%) quarantine suspicious updates pending confirmation.
`,
      `
- **More instruments** (options chains: millions of contracts): state grows to GBs; shard the in-memory snapshot by symbol range and use Redis for long-tail lookups.
- **More users:** add gateways and regional fan-out; per-client cost is bounded by conflation.
- **More feeds:** feed handlers scale per exchange; Kafka partitions grow.
- **New regions:** deploy a regional fan-out + REST cluster fed by the conflated stream; no change to ingest.
`,
      `
- **Market open spike** (5M updates/s in, millions of connects) → conflation, pre-scaling, jittered reconnects.
- **Hot symbol channels** → relay tree, gateway-level dedup of subscriptions.
- **Gateway egress** (20M frames/s) → batching per client, compact binary frames, adaptive rates for mobile.
- **Kafka latency** for pro users → direct multicast path.
- **Licensing reports** (exchanges bill per real-time user) → accurate entitlement logging via the archiver; often overlooked.
`,
      `
| Decision | Option A | Option B | Choice |
|---|---|---|---|
| Delivery | Every tick to every client | Conflated latest value | **Conflation** at source and per client |
| Latest state store | Database | In-memory everywhere + Redis bootstrap | **RAM**: 20 MB total |
| Transport | Polling | WebSocket/SSE push | **Push** for live views; REST + CDN 1 s micro-cache for lookups |
| Delayed data | Separate vendor feed | 15-min delay buffer on our stream | **Delay buffer**: one pipeline, two entitlements |
| Internal bus | Kafka | Multicast/UDP | **Kafka** for consumers; multicast for pro low-latency tier |
| Prices | Float | Fixed-point integers | **Fixed-point**: exact decimal math |

Main point: millions of updates per second in, but the state is tiny. Conflate aggressively, replicate the snapshot everywhere, and treat entitlements as part of routing.
`,
    ),
    reference: {
      nodes: [
        { id: 'exch', label: 'Exchange / vendor feeds', kind: 'client' },
        { id: 'fh', label: 'Feed Handlers (A/B arbitration, normalize)', kind: 'worker' },
        { id: 'kafka', label: 'Kafka (md.normalized, keyed by symbol)', kind: 'kafka' },
        { id: 'qb', label: 'Quote Builder (conflation)', kind: 'worker' },
        { id: 'delay', label: 'Delay Service (15-min buffer)', kind: 'worker' },
        { id: 'candle', label: 'Candle Builder', kind: 'worker' },
        { id: 'ts', label: 'TimescaleDB / ClickHouse (candles_1m, daily)', kind: 'timeseries' },
        { id: 'redis', label: 'Redis (q:rt / q:delayed snapshot)', kind: 'redis' },
        { id: 'fan', label: 'Regional Fan-out Pub/Sub', kind: 'eventbus' },
        { id: 'gw', label: 'Push Gateways (WebSocket/SSE)', kind: 'webserver' },
        { id: 'api', label: 'Quote REST API (in-memory snapshot)', kind: 'microservice' },
        { id: 'cdn', label: 'CDN (1 s micro-cache)', kind: 'cdn' },
        { id: 'users', label: 'Users (web / app)', kind: 'client' },
        { id: 'auth', label: 'Entitlement Service', kind: 'auth' },
        { id: 's3', label: 'S3 (trade archive)', kind: 's3' },
      ],
      edges: [
        { from: 'exch', to: 'fh', label: 'multicast / TCP' },
        { from: 'fh', to: 'kafka', label: 'normalized updates' },
        { from: 'kafka', to: 'qb', label: 'consume' },
        { from: 'kafka', to: 'delay', label: 'consume' },
        { from: 'kafka', to: 'candle', label: 'consume' },
        { from: 'kafka', to: 's3', label: 'archive' },
        { from: 'candle', to: 'ts', label: 'OHLCV' },
        { from: 'qb', to: 'redis', label: 'latest quote' },
        { from: 'qb', to: 'fan', label: 'conflated rt' },
        { from: 'delay', to: 'fan', label: 'delayed' },
        { from: 'fan', to: 'gw', label: 'symbol channels' },
        { from: 'gw', to: 'auth', label: 'entitlement' },
        { from: 'users', to: 'gw', label: 'subscribe' },
        { from: 'users', to: 'cdn', label: 'GET /quotes' },
        { from: 'cdn', to: 'api', label: 'miss' },
        { from: 'api', to: 'redis', label: 'bootstrap' },
        { from: 'api', to: 'ts', label: 'candles' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['latest quote', 'watchlist', 'candles', 'delayed', 'entitlement', 'market status'] },
      { dimension: 'API design', keywords: ['get /v1/quotes', 'get /v1/candles', 'websocket', 'seq', 'sub'] },
      { dimension: 'Database design', keywords: ['clickhouse', 'time-series', 'fixed-point', 'redis', 'in-memory', 'candles_1m'] },
      { dimension: 'Scalability', keywords: ['conflation', 'fan-out', 'gateway', 'micro-cache', 'relay', 'pre-scale'] },
      { dimension: 'Concurrency', keywords: ['monotonic', 'sequence', 'out-of-order', 'last value', 'per-symbol'] },
      { dimension: 'Fault tolerance', keywords: ['a/b', 'gap', 'retransmission', 'hot standby', 'stale', 'snapshot'] },
      { dimension: 'Trade-offs', keywords: ['multicast', 'kafka', 'push', 'polling', 'delay buffer', 'latency'] },
      { dimension: 'Communication', keywords: ['out of scope', 'framing', 'licensing', 'main point', 'viewing'] },
    ],
    followUps: [
      'AAPL updates 3,000 times per second at the open. Walk through what each layer does with those updates.',
      'How do you guarantee a client never sees a price go backwards?',
      'How do you implement 15-minute delayed data, and how do you enforce entitlements?',
      'What happens when a feed handler misses multicast packets?',
      'How would you serve users in Tokyo with low latency for US stocks?',
      'How would you change the design for professional traders who need < 10 ms?',
      'How would you build 1-minute candles that stay correct when the exchange busts a trade?',
    ],
    whatIf: [
      'A meme-stock frenzy makes one ticker 40% of all traffic for a day.',
      'The NASDAQ feed goes silent for 3 minutes during market hours.',
      'An exchange audits you for showing real-time data to unpaid users.',
      'You must add options chains: 2M contracts with very high quote churn.',
      'A vendor sends a bad tick showing AAPL at $0.01.',
    ],
    next: ['price-alert-system', 'live-likes-updates'],
  },
  // ───────────────────────────────────────────── Price alert system
  {
    slug: 'price-alert-system',
    kind: 'HLD',
    title: 'Design a Price Alert System for Amazon (or for Stock prices)',
    difficulty: 'Medium',
    tags: ['event-driven', 'notifications', 'indexing', 'stream-processing', 'idempotency'],
    companies: ['Facebook', 'Bloomberg', 'Coinbase', 'Swyftx', 'Trade Republic'],
    summary: 'Let users set "notify me when X drops below $Y" alerts on products or stocks, and fire hundreds of millions of alerts quickly and exactly once when prices cross thresholds.',
    statement: `## Design a Price Alert System (Amazon products or stocks/crypto)

Users create alerts such as **"Notify me when this product drops below $199"** (Amazon / CamelCamelCamel) or **"Notify me when BTC goes above $120,000"** / **"when TSLA falls 5% today"** (Coinbase, Bloomberg, Trade Republic, Swyftx). When the price crosses the threshold, the user gets a **push notification, email or SMS**.

**Scale**
- **100M users**, **500M active alerts** (avg 5 per user), skewed: a popular symbol like BTC or a hot product (PS5) can have **10M alerts** on it.
- Price changes: e-commerce: ~**50M product price updates/day** in bursts (repricing jobs, Prime Day); markets: ~**100k instruments** with up to thousands of ticks/s each (crypto trades 24/7).
- A sharp market move (BTC −10% in a minute) can trigger **5M alerts within seconds**.

**Requirements**
- Alerts fire within **~5 s** of the price crossing for markets (latency matters to traders), within minutes for e-commerce.
- **Each alert fires once** (or once per re-arm), never duplicated, never silently lost.
- Alert types: above / below threshold, percent change from reference, optional repeat with cool-down.
- Users manage alerts (create, list, edit, delete), and see alert history.

**Focus on:** how you evaluate 500M alerts against a stream of price changes without scanning everything (**index alerts by price**), hot symbols, burst handling for notifications, exactly-once firing semantics, and the notification pipeline.

**Out of scope:** price ingestion itself (assume a stream of price updates exists), the trading engine, ML price predictions.`,
    functional: [
      'Create, list, update and delete price alerts (above/below threshold, % change)',
      'Evaluate alerts against a stream of price updates and trigger when the condition is met',
      'Send notifications via push, email or SMS according to user preferences',
      'Each alert fires exactly once per arming; optional re-arm with cool-down for repeating alerts',
      'Alert history: when it fired, at what price, delivery status',
      'Handle alert creation when the condition is already true (fire immediately or warn)',
      'Expire alerts after a user-defined or default period (e.g. 90 days)',
    ],
    nonFunctional: [
      '500M active alerts; 10M alerts on a single hot symbol',
      'Market alerts: price cross → notification sent p95 < 5 s; e-commerce < 5 min',
      'Burst: 5M triggered alerts within 60 s without dropping any',
      'No duplicate notifications for the same trigger (idempotent delivery)',
      'Alert CRUD p99 < 200 ms; 99.95% availability for evaluation during market hours',
    ],
    clarifyingQuestions: [
      { q: 'Products or stocks?', a: 'Design generically: an "instrument" with a price stream. For stocks/crypto the update rate is high and latency matters; for products updates are rarer but the catalogue is huge (hundreds of millions of items).' },
      { q: 'Which alert conditions?', a: 'Price above X, price below X, and % change vs a reference (previous close or price at creation). Complex boolean conditions are out of scope.' },
      { q: 'What if the price oscillates around the threshold?', a: 'A one-shot alert fires once and is disarmed. Repeating alerts re-arm only after the price moves back by a hysteresis band and a cool-down (e.g. 1 hour).' },
      { q: 'How fast must alerts fire?', a: 'Seconds for markets; minutes are fine for products.' },
      { q: 'Which price do we use for stocks: trade, bid or mid?', a: 'Last trade price, from the conflated market-data stream (≤ 1 update per second per symbol is enough for alerts).' },
      { q: 'Are notifications our job?', a: 'We produce trigger events; an existing notification service handles channels, but we must design for the burst and dedup.' },
    ],
    hints: [
      'Naive approach: for every price update, scan all alerts on that symbol. With 10M alerts on BTC and several updates per second, what does that cost?',
      'Index alerts by threshold: for a symbol, keep "below" alerts sorted by threshold descending and "above" alerts ascending. When the price moves from p_old to p_new, which alerts fired? (A range query!)',
      'A Redis sorted set per (symbol, direction) with score = threshold supports ZRANGEBYSCORE between old and new price. Or keep the sorted structure in memory in a partitioned evaluator.',
      'Partition evaluators by symbol (Kafka keyed by symbol) so each symbol has one owner with its in-memory alert index. How do new alerts reach the right owner?',
      'Firing must be exactly once: mark the alert as triggered atomically (conditional update) before or together with emitting the event, and make the notification consumer idempotent by trigger_id.',
      'Bursts: 5M triggers in a minute → a durable queue between evaluation and notification, with rate limits per channel provider (APNs, FCM, SES, SMS) and priority for time-sensitive alerts.',
    ],
    sections: sections(
      `
**Functional**
- CRUD for alerts: type ∈ {above, below, pct_change}, threshold, channels, repeat (one-shot or re-arm with cool-down), expiry.
- Evaluate against a price stream; trigger exactly once per arming; history.
- Immediate check on creation (condition already true → fire or reject per product choice).

**Non-functional**
- 500M active alerts; hot symbols with 10M alerts.
- p95 < 5 s from price cross to notification for markets.
- 5M triggers/min bursts; no duplicates; no losses.

**Out of scope:** price ingestion (given as a Kafka stream), notification channel internals (existing service), trading.

**Framing:** this is an **inverted query** problem: instead of "given a price, scan all alerts", **index alerts by threshold** so each price change becomes a cheap **range query** for the alerts it crossed.
`,
      `
**Alerts:** 500M × ~150 B (alert_id 16, user_id 8, symbol 8, type 1, threshold 8, reference 8, channels 2, status 1, timestamps 24, overhead) ≈ **75 GB**. × RF 3 ≈ 225 GB. Fits a sharded DynamoDB/Cassandra/MySQL cluster comfortably.

**In-memory evaluation index:** per alert only (threshold 8 B, alert_id 16 B) + tree overhead ~40 B ≈ 64 B → 500M × 64 B ≈ **32 GB** spread across evaluator nodes (e.g. 32 nodes × 1 GB, or fewer, bigger nodes). The hottest symbol (10M alerts) ≈ 640 MB on one node — fine.

**Trigger history:** say 20M triggers/day × 200 B = **4 GB/day**, retained 1 year ≈ 1.5 TB.

**Notifications at burst:** 5M in 60 s ≈ **83k/s** to push providers — must be queued and rate limited.
`,
      `
~~~
Alert CRUD          : 100M users, ~0.5 alert ops/user/day → 50M/day ≈ 600/s (peaks ~5k/s)
Price updates (mkt) : 100k instruments, conflated to ≤ 1/s each → ≤ 100k/s (crypto 24/7)
Price updates (e-com): 50M/day ≈ 600/s avg, bursts 50k/s during repricing
Triggers            : normal ~200/s; burst 5M/min ≈ 83k/s
~~~

**Naive scan cost:** BTC with 10M alerts × 1 update/s = 10M comparisons/s per symbol, and most updates trigger nothing. With a sorted index the cost is **O(log n + k)** where k = alerts actually crossed. A typical tick crosses 0-100 alerts.

**Burst math:** BTC drops from 100,000 to 90,000 in one minute → every "below" alert with threshold in (90,000, 100,000] fires: could be 3-5M alerts. The evaluator produces those as range scans (fast, sequential) and the bottleneck moves to the **notification** pipeline, which is designed for it.
`,
      `
~~~http
POST /v1/alerts
Idempotency-Key: <uuid>
{ "instrument": "BTC-USD", "type": "below", "threshold": "90000.00",
  "repeat": { "mode": "rearm", "cooldown_s": 3600, "hysteresis_pct": 1.0 },
  "channels": ["push", "email"], "expires_at": "2027-03-01T00:00:00Z" }
→ 201 { "alert_id": "al_7f..", "status": "armed", "current_price": "97120.55" }
→ 409 { "error": "condition_already_met", "current_price": "88900.10" }   (if product rejects)

GET    /v1/alerts?status=armed&cursor=&limit=50
PATCH  /v1/alerts/{alert_id}   { "threshold": "88000.00" }
DELETE /v1/alerts/{alert_id}
GET    /v1/alerts/{alert_id}/history
~~~

**Internal events (Kafka)**
~~~
prices         key=instrument  { instrument, price, seq, ts }
alert-changes  key=instrument  { op: upsert|delete, alert_id, type, threshold, version }
alert-triggers key=user_id     { trigger_id, alert_id, user_id, instrument, price, ts }
~~~

- Prices are decimals as strings / fixed-point to avoid float issues.
- Per-user limits (e.g. 200 active alerts) to bound abuse.
`,
      `
| Data | Store | Why |
|---|---|---|
| Alerts (source of truth) | **DynamoDB** (or sharded MySQL / Cassandra) keyed by alert_id, GSI on user_id and on instrument | Point CRUD, list per user, scan per instrument for index rebuild |
| Evaluation index | **In-memory sorted structures** in evaluator nodes (or Redis sorted sets per symbol+direction) | Range queries over thresholds |
| Price stream | **Kafka** keyed by instrument | Ordered per instrument, replayable |
| Triggers / history | Kafka alert-triggers → **Cassandra** trigger_history | Append-only, per-user reads |
| Notification queue | **Kafka / SQS** per channel | Absorbs bursts, retries |

**Redis sorted sets vs in-memory evaluator:** Redis ZSET per (instrument, direction) with score = threshold gives ZRANGEBYSCORE for free and is simple. At 500M members it is ~50-60 GB in Redis Cluster: affordable. In-memory evaluators (keyed by Kafka partition) avoid a network hop per tick and are what high-scale market systems do. Both are valid; pick Redis for e-commerce simplicity, in-process for market latency.
`,
      `
~~~sql
-- Alerts table (DynamoDB / MySQL)
alerts (
  alert_id       CHAR(26) PRIMARY KEY,          -- ULID
  user_id        BIGINT NOT NULL,
  instrument     VARCHAR(32) NOT NULL,
  type           ENUM('above','below','pct_change'),
  threshold      DECIMAL(20,8),                 -- for pct_change: computed absolute price at arm time
  reference      DECIMAL(20,8),
  status         ENUM('armed','triggered','cooldown','expired','deleted'),
  repeat_mode    ENUM('once','rearm'), cooldown_s INT, hysteresis_pct DECIMAL(5,2),
  channels       SET('push','email','sms'),
  version        INT,                           -- optimistic concurrency
  armed_at, last_triggered_at, expires_at TIMESTAMP,
  INDEX (user_id, status), INDEX (instrument, status)
)

-- trigger_history (Cassandra)
PRIMARY KEY ((user_id), triggered_at, trigger_id)   -- trigger_id = hash(alert_id, arm_version)
~~~

**Redis (e-commerce variant)**
~~~
alerts:{instrument}:below  → ZSET member=alert_id score=threshold
alerts:{instrument}:above  → ZSET member=alert_id score=threshold
lastprice:{instrument}     → last evaluated price + seq
~~~

**pct_change** alerts are converted to an absolute threshold when armed (reference × (1 − 5%)), so every alert type becomes a simple above/below range query.
`,
      `
~~~
Clients → API Gateway → Alert Service ──► DynamoDB (alerts)
                                     └──► Kafka "alert-changes" (key = instrument)

Price feed → Kafka "prices" (key = instrument, conflated ≤ 1/s per symbol for markets)

Alert Evaluators (consumer group over BOTH topics, same partitioning by instrument)
   per instrument in memory:
     below: sorted by threshold desc     above: sorted by threshold asc
   on price p_new (previous p_old):
     if p_new < p_old: fired = below alerts with p_new ≤ threshold < p_old   (range scan)
     if p_new > p_old: fired = above alerts with p_old < threshold ≤ p_new
   for each fired alert:
     conditional update in DynamoDB: status armed → triggered WHERE version = v
     emit trigger { trigger_id = hash(alert_id, version) } to "alert-triggers"
     remove from index (or move to cooldown list for re-arm)

Notification Dispatcher (consumes alert-triggers) → Notification Service → APNs / FCM / SES / SMS
   dedup by trigger_id, user preferences, quiet hours, per-provider rate limits
~~~

- **Co-partitioning** alert-changes and prices by instrument means each evaluator owns all alerts and all prices for its instruments: no cross-node coordination.
- **Bootstrap:** on start or rebalance, an evaluator loads armed alerts for its instruments from the instrument GSI (or a compacted Kafka topic of alert state), then consumes changes + prices from the checkpointed offsets.
- **Creation race:** the Alert Service returns current_price; the evaluator also checks a newly added alert against its last price immediately, so an alert created after the cross still fires (or is rejected per product rules).
`,
      `
- **Evaluation index** is itself an in-memory cache of the alerts table, organized for range queries; rebuilt from the database or a **compacted Kafka topic** (alert-state, key = alert_id) on restart.
- **Last price per instrument** in evaluator memory (and Redis lastprice:{instrument} for the API to show current price on create).
- **User preferences** (channels, quiet hours, device tokens) cached in the Notification Dispatcher with TTL 10 min; a burst of 5M triggers would otherwise hammer the profile service.
- **Alert list per user** is read rarely; served from the database GSI, optionally cached for the alerts screen.
`,
      `
- Alert Service: stateless behind an L7 load balancer.
- **Evaluators:** balanced by Kafka partition assignment; instruments hash to partitions. Hot instruments (BTC with 10M alerts) can be **pinned** to dedicated partitions/nodes via a custom partitioner (instrument → partition map) so they do not share a node with other hot symbols.
- **Notification dispatchers:** consumer group scaled horizontally on lag; dispatching is keyed by user_id so a user's notifications are processed in order and deduped in one place.
- Provider-side rate limits (APNs/FCM/SMS) enforced with token buckets in the dispatcher.
`,
      `
- **prices** (key instrument): conflated stream; evaluators commit offsets after processing.
- **alert-changes** (key instrument): every create/update/delete; ensures the evaluator's index stays in sync with the DB without polling.
- **alert-triggers** (key user_id): durable buffer that absorbs a 5M-trigger burst; consumers can lag for a minute without loss.
- **notifications.push / .email / .sms**: per-channel queues with separate rate limits and retry policies (exponential backoff, DLQ after N attempts).
- **Priority:** market alerts go to a high-priority queue; e-commerce price drops to a normal queue, so a Prime Day flood does not delay a trader's stop alert.
`,
      `
- **Alerts table** sharded by alert_id (uniform); GSIs by user_id and instrument.
- **Evaluators** sharded by instrument (Kafka partition = hash(instrument) or explicit mapping). 100k instruments over 128 partitions.
- **Hot instrument split:** if one instrument's alert index outgrows a node (e.g. 100M alerts), split by **threshold range**: node A owns thresholds < 80k, node B 80k-100k, etc.; every node receives that instrument's prices (price stream is tiny), each evaluates its own range.
- **E-commerce**: 300M products, most with 0 alerts → only products with alerts are indexed; price updates for products with no alerts are dropped by a cheap Bloom/set filter before evaluation.
`,
      `
- DynamoDB: multi-AZ by default; Global Tables if the alert UI is multi-region.
- Kafka: RF 3, min.insync.replicas 2, acks=all for alert-changes and alert-triggers (losing a trigger means a missed alert).
- Evaluator state: not replicated in memory; recoverable from the compacted alert-state topic + DB, and Kafka offsets. For faster failover, run a **hot standby** consumer per partition that maintains the same index but does not emit (promoted on failure).
- trigger_history in Cassandra RF 3.
`,
      `
- Alerts are personal and event-driven; there is little to cache at a CDN beyond the static app/web assets.
- The **current price** shown when creating an alert can be fetched from the existing quote/product API, which is itself CDN micro-cached.
- Email notification images (product thumbnails) come from the product image CDN.
`,
      `
- **Exactly-once firing** = at-least-once evaluation + idempotent state transition + idempotent delivery:
  - The evaluator flips status armed → triggered with a **conditional write** (version check). If the evaluator crashes and replays the same price, the conditional write fails → no second trigger.
  - trigger_id = hash(alert_id, arm_version) → the dispatcher dedups (Redis SET NX trigger_id with 7-day TTL) so a re-emitted trigger is not sent twice.
- **Index vs DB consistency:** the index is updated from alert-changes (ordered per instrument with prices), so an alert deleted at time t never fires on a price after t. A delete that races with a trigger: the conditional update checks status = armed, so a deleted alert cannot be triggered.
- **Edit threshold:** version increments; the old version can no longer be triggered.
- **Gaps in prices:** we evaluate crossings between consecutive prices (p_old, p_new], so a jump past the threshold still fires even if no tick landed exactly on it.
`,
      `
- Evaluation is the critical path during market hours; multi-AZ consumers with fast partition reassignment (cooperative rebalancing) and hot standbys.
- If the notification service degrades, triggers queue durably in Kafka and are delivered late rather than lost; show triggered alerts in-app immediately (the app reads trigger_history).
- Alert CRUD can be briefly unavailable without affecting evaluation of existing alerts.
- Degrade policy: if lag grows, prioritize market alerts over e-commerce; skip non-critical channels (email) before push.
`,
      `
- **Evaluator crash:** partition moves to another node; it rebuilds the index (from compacted topic, ~seconds to a minute for a big partition) and replays prices from the last committed offset. Conditional writes prevent double triggers.
- **Price glitch** (bad tick BTC = $1): would fire millions of alerts. Guard: sanity filter on the price stream (reject moves > X% vs median of last N ticks without confirmation), and a **circuit breaker** that pauses dispatch if trigger rate per instrument exceeds a threshold, pending a second confirming tick.
- **Push provider outage (APNs):** retries with backoff; fall back to email/SMS for critical alerts per user preference.
- **Kafka trigger topic lag:** autoscale dispatchers; per-provider rate limits keep us within quota.
`,
      `
- **More alerts:** more partitions/evaluators; memory grows ~64 B per alert.
- **More instruments / faster ticks:** conflation to 1 update/s per instrument bounds evaluation cost; alerts do not need every tick.
- **Bigger bursts:** the notification pipeline scales horizontally; provider quotas become the true limit → negotiate higher quotas, use multiple sender pools.
- **Complex conditions** (moving averages, "RSI < 30"): add a derived-indicator stream processor that publishes indicator values as their own "instruments", reusing the same evaluator.
`,
      `
- **Scanning alerts per tick** → threshold-sorted index + range query (the key optimization).
- **Hot instrument** with 10M alerts → dedicated partition, threshold-range split.
- **Trigger bursts** → durable queue + per-channel rate limiting + priority classes.
- **Conditional writes at 83k/s** during bursts → DynamoDB scales, but batch the state updates (BatchWrite with conditions per item) or store trigger state in the evaluator's own log and reconcile to the DB asynchronously.
- **Index rebuild time** on failover → compacted topic + hot standby.
`,
      `
| Decision | Option A | Option B | Choice |
|---|---|---|---|
| Evaluation | Scan all alerts per price update | Threshold-sorted index, range query | **Index**: O(log n + k) per tick |
| Index location | Redis ZSET per (symbol, direction) | In-memory evaluators co-partitioned with prices | **In-memory** for markets; Redis fine for e-commerce |
| Price input | Every tick | Conflated ≤ 1/s | **Conflated**, but evaluate crossings between consecutive prices |
| Firing semantics | At-least-once | Exactly-once via conditional write + dedup | **Exactly-once effect** |
| Notification | Direct send | Durable queue + rate limits | **Queue**: absorbs 5M bursts |
| Oscillation | Re-fire on every cross | Hysteresis + cool-down | **Hysteresis** |

Main point: invert the problem (index the alerts by price), co-partition alerts with their price stream, and make the "armed → triggered" transition the single idempotent point of truth.
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'Users (app / web)', kind: 'client' },
        { id: 'gw', label: 'API Gateway', kind: 'apigateway' },
        { id: 'alert', label: 'Alert Service (CRUD)', kind: 'microservice' },
        { id: 'db', label: 'DynamoDB (alerts)', kind: 'dynamodb' },
        { id: 'kafka', label: 'Kafka (prices, alert-changes, alert-triggers)', kind: 'kafka' },
        { id: 'feed', label: 'Price Feed (quotes / catalog repricing)', kind: 'microservice' },
        { id: 'eval', label: 'Alert Evaluators (threshold index per instrument)', kind: 'worker' },
        { id: 'disp', label: 'Notification Dispatcher (dedup, rate limits)', kind: 'worker' },
        { id: 'notif', label: 'Notification Service (push/email/SMS)', kind: 'notification' },
        { id: 'redis', label: 'Redis (dedup trigger_id, last price)', kind: 'redis' },
        { id: 'hist', label: 'Cassandra (trigger_history)', kind: 'cassandra' },
        { id: 'mon', label: 'Monitoring (trigger rate circuit breaker)', kind: 'monitoring' },
      ],
      edges: [
        { from: 'client', to: 'gw', label: 'POST /alerts' },
        { from: 'gw', to: 'alert', label: 'route' },
        { from: 'alert', to: 'db', label: 'write alert' },
        { from: 'alert', to: 'kafka', label: 'alert-changes' },
        { from: 'feed', to: 'kafka', label: 'prices' },
        { from: 'kafka', to: 'eval', label: 'co-partitioned by instrument' },
        { from: 'eval', to: 'db', label: 'conditional armed→triggered' },
        { from: 'eval', to: 'kafka', label: 'alert-triggers' },
        { from: 'kafka', to: 'disp', label: 'consume triggers' },
        { from: 'disp', to: 'redis', label: 'SET NX trigger_id' },
        { from: 'disp', to: 'notif', label: 'send' },
        { from: 'disp', to: 'hist', label: 'record' },
        { from: 'eval', to: 'mon', label: 'trigger rate' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['above', 'below', 'pct_change', 'cool-down', 'history', 'expire'] },
      { dimension: 'API design', keywords: ['post /v1/alerts', 'idempotency-key', 'patch', 'delete', 'condition_already_met'] },
      { dimension: 'Database design', keywords: ['dynamodb', 'alerts', 'gsi', 'version', 'trigger_history', 'zset'] },
      { dimension: 'Scalability', keywords: ['range query', 'sorted', 'index', 'co-partition', 'hot instrument', 'conflated'] },
      { dimension: 'Concurrency', keywords: ['conditional write', 'exactly-once', 'trigger_id', 'dedup', 'race'] },
      { dimension: 'Fault tolerance', keywords: ['compacted topic', 'hot standby', 'circuit breaker', 'retry', 'dlq', 'replay'] },
      { dimension: 'Trade-offs', keywords: ['scan', 'in-memory', 'redis', 'hysteresis', 'priority'] },
      { dimension: 'Communication', keywords: ['out of scope', 'framing', 'invert', 'main point', 'burst'] },
    ],
    followUps: [
      'BTC has 10M alerts and ticks 50 times per second. How does your evaluator avoid scanning them?',
      'Prices jump from 101 to 97 with no tick at 99. Does an alert at 99 fire? Why?',
      'The evaluator crashes after updating the DB but before emitting the trigger. What happens?',
      'A user creates "below $100" while the price is already $95. What do you do?',
      'How do you stop a bad tick from sending millions of false alerts?',
      'How would you support "alert me when the 50-day moving average crosses the 200-day"?',
      'How would the design differ for Amazon products vs crypto?',
    ],
    whatIf: [
      'BTC falls 15% in two minutes and 6M alerts trigger at once.',
      'APNs is down for 20 minutes during a market crash.',
      'A bug in the price feed publishes prices 10x too high for 30 seconds.',
      'Product wants alerts evaluated on every tick with < 100 ms latency for pro traders.',
      'One partition’s evaluator takes 5 minutes to rebuild its index after failover.',
    ],
    next: ['stock-price-viewer', 'hld-notification-service'],
  },
];
