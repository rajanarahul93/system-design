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

export const hldA2: Problem[] = [
  // ───────────────────────────────────────────── Distributed Metrics Logging and Aggregation
  {
    slug: 'metrics-logging-aggregation',
    kind: 'HLD',
    title: 'Design a Distributed Metrics Logging and Aggregation System',
    difficulty: 'Hard',
    tags: ['time-series', 'stream-processing', 'aggregation', 'observability', 'sharding'],
    companies: ['Google', 'Facebook', 'Amazon', 'eBay', 'Datadog', 'Atlassian'],
    summary: 'Ingest 10M app-level metric points/s and logs from thousands of services, pre-aggregate them in streams and serve dashboard queries in under a second.',
    statement: `## Design a Distributed Metrics Logging and Aggregation System

Thousands of microservices (written in many languages) emit **application-level metrics** (counters such as \`orders_placed\`, gauges such as \`queue_depth\`, histograms such as \`checkout_latency_ms\`) and **structured log lines**. Engineers use dashboards and ad-hoc queries like *"p99 checkout latency by region for the last 6 hours"* or *"error count for service=payments, status=5xx, grouped by endpoint"*.

Scale to design for:
- **5,000 services, 200,000 instances**, emitting a combined **10M metric data points/s** and **2M log lines/s** (avg 500 B).
- **50M active time series** (unique metric name + tag combination).
- Raw data kept 15 days, 1-minute rollups 13 months, 1-hour rollups 3 years.
- Dashboards refresh every 30s; **p95 query latency < 1s** for the last 24h.

Focus on: the client library / ingestion API, the streaming aggregation tier (counters, percentiles, windowing, late data), time-series storage layout and the query layer. Discuss high-cardinality tags and how you protect the system from one noisy tenant.

**Out of scope:** host-level agent collection (CPU, disk, which is a separate problem), the alerting rule engine (mention only how it reads data), and the dashboard UI.`,
    functional: [
      'Client SDK lets services emit counters, gauges, histograms and timers with key-value tags',
      'Ingest structured log lines with service, level, trace_id and free-text message',
      'Stream-aggregate raw points into 10s / 1m / 1h rollups (sum, count, min, max, percentiles)',
      'Query API: metric + tag filters + group-by + time range + aggregation function, e.g. p99 by region',
      'Log search by service, level, time range and full-text keywords',
      'Retention policies per tier (raw 15d, 1m 13mo, 1h 3y) with automatic downsampling',
      'Per-tenant / per-service quotas on data points and on series cardinality',
    ],
    nonFunctional: [
      'Ingest 10M points/s and 2M log lines/s steady, 3x burst for 10 minutes without loss',
      'End-to-end freshness: a point is queryable within 30s (p99)',
      'p95 query latency < 1s for 24h ranges, < 5s for 30-day ranges',
      '99.9% availability for ingestion (writes are never blocked by a slow query path)',
      'Durability: no acknowledged point lost; at most 0.01% sampled-away logs under overload',
      'Storage cost under ~2 bytes per compressed data point',
    ],
    clarifyingQuestions: [
      { q: 'Push or pull? Do services push to us or do we scrape them?', a: 'Push. App-level metrics are emitted by the SDK and batched every 10s to an ingestion endpoint. Pull-based host scraping is a separate system.' },
      { q: 'Do percentiles need to be exact?', a: 'No. Approximate percentiles within 1% relative error are fine, so we can use mergeable sketches (t-digest / DDSketch) instead of storing every raw value.' },
      { q: 'How many tag combinations can one metric have?', a: 'Typically under 10k; we must cap it per metric (e.g. 100k series) because tags like user_id would explode cardinality.' },
      { q: 'Is this multi-tenant?', a: 'Yes, internal teams are tenants. One team must not be able to degrade ingestion or queries for others.' },
      { q: 'How long until data is visible?', a: 'Under 30 seconds for dashboards; alerting reads the same 10s rollups.' },
      { q: 'Do logs and metrics share storage?', a: 'They share the ingestion pipeline (Kafka) but land in different stores: TSDB for metrics, a search index for logs.' },
    ],
    hints: [
      'Start with the numbers: 10M points/s at ~100 B raw is how many GB/s, and how much is that per day before and after compression?',
      'Think about what the SDK should do locally. Can it pre-aggregate counters and histograms for 10s before sending, cutting network traffic by orders of magnitude?',
      'Put a durable buffer between ingestion and storage so a slow database never back-pressures your producers. Which log-based queue fits, and how do you partition it?',
      'Aggregate in a stream processor with tumbling windows keyed by series id. How do you handle late points, and how do you merge percentiles across instances?',
      'A time-series store wants rows keyed by (series, time bucket) with columnar compression (delta-of-delta timestamps, XOR floats). How do you index tags to find series quickly?',
      'Protect the system: cardinality limits per metric, per-tenant rate limits, query cost limits, and tiered retention with downsampled rollups for long ranges.',
    ],
    sections: sections(
      `
**Functional**
- Emit counter / gauge / histogram / timer with tags (service, region, endpoint, status).
- Ingest structured logs with trace_id so logs and metrics can be correlated.
- Rollups at 10s, 1m, 1h; aggregation functions sum, avg, min, max, count, rate, p50/p90/p99.
- Query by metric + tag filter + group-by; log search by fields + full text.
- Retention per resolution; per-tenant quotas.

**Non-functional**
- Write-heavy (writes outnumber reads ~1000:1), append-only, time-ordered data.
- Freshness < 30s, query p95 < 1s, ingestion 99.9% available and decoupled from queries.
- Approximate percentiles acceptable (1% error).

**Out of scope:** host agents, alert rule evaluation, UI.
`,
      `
**Metric points**
~~~
10M points/s × 86,400 s       = 864B points/day
Raw size ~16 B (8 B ts + 8 B value) + series id
Compressed (Gorilla: delta-of-delta + XOR) ≈ 1.5 B/point
864B × 1.5 B                  ≈ 1.3 TB/day raw tier
15 days raw                   ≈ 20 TB  (× 3 replicas = 60 TB)
~~~
**Rollups**: 50M series × 1,440 min/day × ~40 B (sum,count,min,max,sketch ref) ≈ 2.9 TB/day uncompressed, ~300 GB/day compressed → 13 months ≈ **120 TB**. 1h rollups are 60x smaller (~2 TB for 3 years).

**Logs**
~~~
2M lines/s × 500 B = 1 GB/s = 86 TB/day raw
Compressed ~10x    = 8.6 TB/day; hot index 7 days ≈ 60 TB, then S3 for 30 days
~~~
**Series index**: 50M series × ~200 B (name + tags) ≈ 10 GB → fits in memory on index nodes.
`,
      `
**Ingestion**: SDKs flush every 10s. 200k instances / 10 s = **20k batch requests/s**, each ~500 points (after local pre-aggregation) ≈ 50 KB compressed → ~1 GB/s ingress.

Without client pre-aggregation every increment would be a point (≈ 100M+/s), so the SDK aggregation is a 10x+ saving.

**Kafka**: 10M points/s × ~60 B (protobuf, before columnar compression) ≈ 600 MB/s → at ~30 MB/s per partition we need ~**40 partitions minimum; use 256** for headroom and consumer parallelism.

**Queries**: 20k engineers, ~5k open dashboards × 20 panels / 30 s refresh ≈ **3.3k queries/s**, plus alerting ~2k queries/s on 10s rollups. With a 30s result cache, backend load drops to ~1.5k/s.

**Burst**: 3x = 30M points/s for 10 min = 18B points buffered in Kafka (~1 TB) — trivially absorbed by 24h Kafka retention.
`,
      `
~~~http
POST /v1/metrics              (SDK → ingestion, protobuf, gzip)
Authorization: Bearer <service-token>
{ "service": "checkout", "host": "i-0ab", "interval_s": 10,
  "points": [
    { "name": "http_requests_total", "type": "counter", "tags": {"endpoint":"/pay","status":"200"}, "ts": 1735000000, "value": 1532 },
    { "name": "checkout_latency_ms", "type": "histogram", "tags": {"region":"us-east"}, "ts": 1735000000, "sketch": "<ddsketch bytes>" } ] }
→ 202 Accepted { "accepted": 498, "dropped": 2, "reason": "cardinality_limit" }
→ 429 Too Many Requests (Retry-After) when tenant quota exceeded

POST /v1/logs                 { "service":"checkout", "lines":[{ "ts":..., "level":"ERROR", "trace_id":"...", "msg":"..." }] } → 202

GET /v1/query?q=p99:checkout_latency_ms{region=*,service=checkout} by {region}&from=-6h&to=now&step=60s
→ 200 { "series":[{ "tags":{"region":"us-east"}, "points":[[1735000000, 182.4], ...] }], "resolution":"1m" }

GET /v1/logs/search?service=payments&level=ERROR&q="timeout"&from=-1h&limit=100&cursor=...
GET /v1/metrics/names?prefix=checkout_   (metadata / autocomplete)
~~~
- **202 not 200**: accepted into Kafka, not yet stored — ingestion stays fast.
- Query language similar to PromQL/Datadog; the server picks the **resolution** from the time range.
`,
      `
| Data | Store | Why |
|---|---|---|
| Raw and rolled-up points | **Cassandra** (or a purpose-built TSDB like M3DB / Gorilla-style in-memory + Cassandra) | Massive sequential writes, wide rows keyed by (series, bucket), TTL per table, linear scale |
| Recent 2h hot points | In-memory Gorilla blocks on TSDB nodes | Dashboard queries mostly hit last few hours |
| Series / tag index | **Elasticsearch** or an inverted index in memory | Tag filter → set of series ids |
| Logs | **Elasticsearch** (hot 7d) + S3 Parquet (cold) | Full-text search plus cheap archive |
| Ingestion buffer | **Kafka** | Durable, replayable, decouples write rate from storage |
| Query result cache | **Redis** | 30s cache for repeated dashboard panels |
| Long-term rollups | S3 + columnar (Parquet) | Cheap, queried rarely |

Relational DBs are wrong here: billions of rows/day, no joins, and B-tree inserts would melt.
`,
      `
~~~sql
-- series index (one row per unique metric+tags)
series_id   BIGINT  PRIMARY KEY    -- hash64(name + sorted tags)
tenant      TEXT
metric_name TEXT
tags        MAP<TEXT,TEXT>
first_seen  TIMESTAMP
-- inverted index: (tenant, tag_key=tag_value) → bitmap of series_id

-- raw points (Cassandra), TTL 15 days
PRIMARY KEY ((series_id, bucket_2h), ts)
value DOUBLE          -- stored as compressed Gorilla block per bucket in practice

-- rollup_1m (TTL 13 months), rollup_1h (TTL 3 years)
PRIMARY KEY ((series_id, day), minute)
sum DOUBLE, count BIGINT, min DOUBLE, max DOUBLE, sketch BLOB   -- DDSketch, mergeable

-- logs (Elasticsearch index per day: logs-2026.12.24)
ts, tenant, service, host, level, trace_id, msg (text), attrs (flattened)
~~~
Partition key **(series_id, time bucket)** bounds row width (~720 points per 2h at 10s) and spreads writes; the bucket lets a time-range query read a few contiguous partitions.
`,
      `
**Write path**: SDK (pre-aggregates 10s) → **Load Balancer** → **Ingestion Service** (auth, validate, quota and cardinality check, assign series_id) → **Kafka (raw-metrics, raw-logs)** partitioned by series_id.

**Stream aggregation**: **Aggregator workers** (Flink) consume raw-metrics, keyed by series_id; tumbling windows of 10s/1m/1h; merge counters by sum, gauges by last/avg, histograms by sketch merge; watermark with 60s allowed lateness. Output to **TSDB (Cassandra)** and to Kafka (rollups-10s) for alerting.

**Logs**: Log indexer workers consume raw-logs, batch bulk-index into **Elasticsearch**, and archive Parquet to **S3** hourly.

**Read path**: Dashboard → **Query Service** → Redis result cache → parse query → series index lookup (tag filter → series ids) → pick resolution by range (≤ 6h: 10s, ≤ 30d: 1m, else 1h) → parallel fan-out reads to TSDB shards → merge, group-by, apply function → cache and return.

**Control**: a metadata service holds tenant quotas, retention policies and cardinality counters (HyperLogLog per metric).
`,
      `
- **Query result cache (Redis)**: key = hash(normalized query, aligned time range), TTL 30s; dashboards with 50 viewers hit the backend once. Align "now" to the step (e.g. floor to 10s) so keys repeat.
- **Hot head blocks in memory**: the last 2h of points per series live in TSDB node memory (Gorilla blocks, ~1.4 B/point) — 50M series × 720 points × 1.4 B ≈ 50 GB across the cluster.
- **Series index cache**: tag → series bitmap in memory on query nodes, refreshed from the index store.
- **Partial-result caching**: cache immutable past buckets (older than 5 min) forever; only recompute the trailing window.
- Ingestion caches series_id lookups (bloom filter of known series) so new-series detection is O(1).
`,
      `
- **L4/L7 load balancer** in front of stateless Ingestion Service; least-connections, SDKs retry with jitter on 5xx/429.
- **Kafka partition assignment** spreads by hash(series_id) so one chatty service is spread over many partitions; a single extremely hot series stays on one partition but is already pre-aggregated.
- **Query fan-out**: query service scatters per TSDB shard and gathers; use hedged requests (send to a second replica after p95 latency) to cut tail latency.
- Separate LB pools for **ingest** and **query** so a query storm cannot starve writes.
`,
      `
- **Kafka topics**: raw-metrics (256 partitions, RF=3, 24h retention), raw-logs (512 partitions), rollups-10s (consumed by alerting), and late-data.
- Kafka is the **shock absorber**: if Cassandra is slow, consumer lag grows instead of dropping data; we alert on lag > 60s.
- **Exactly-once-ish**: Flink checkpoints offsets + window state; TSDB writes are idempotent upserts keyed by (series_id, ts), so replays overwrite rather than double-count.
- Late points beyond allowed lateness go to the late-data topic and are merged by a batch job that recomputes the affected 1m/1h rollups.
`,
      `
- **Shard by series_id** (hash) across TSDB nodes with consistent hashing + vnodes; a series' whole history lives on one replica set, so a single-series query touches one shard.
- A group-by over many series fans out to many shards — acceptable and parallel.
- **Time-based partitioning** on top: separate tables per retention tier, and per-day buckets so TTL/compaction drops whole SSTables cheaply.
- **Logs**: Elasticsearch index per day per tenant group, 1 primary shard per ~40 GB; rollover keeps shards sized.
- Tenant isolation: big tenants get dedicated Kafka partitions / ES indices.
`,
      `
- **Kafka**: RF=3, min.insync.replicas=2, acks=all from ingestion — a 202 means the point is on 2+ brokers.
- **Cassandra**: RF=3 across 3 AZs; writes at LOCAL_QUORUM for rollups, ONE acceptable for raw points (replays from Kafka fix gaps).
- **Elasticsearch**: 1 replica per shard; cold data in S3 (11 nines).
- **Cross-region**: each region has its own pipeline (data stays local); a global query service fans out to regions for global dashboards. Optional async replication of 1h rollups to a DR region.
`,
      `
A CDN does not help the data path — metrics are private, write-heavy and change every 10s.

- The dashboard web app's static assets (JS bundles, chart libraries) are served from a **CDN**.
- SDK ingestion endpoints use **regional anycast / GeoDNS** so instances send to the nearest region, which matters more than a CDN.
- For public status pages built on top of metrics, a CDN with 30s TTL can cache rendered graphs.
`,
      `
- **Ingestion**: at-least-once into Kafka; idempotent writes keyed by (series_id, ts) make replays safe.
- **Freshness**: eventual — a point is visible after the 10s window closes + processing (< 30s).
- **Rollups**: the 1m rollup for minute M may be revised if late data arrives within the allowed lateness; dashboards show slight changes on the trailing edge (normal for monitoring).
- **Counters**: SDK sends deltas per interval, not cumulative totals, so restarts do not produce negative rates; or with cumulative counters the aggregator detects resets.
- **Series index**: new series appear within seconds; eventual consistency is fine.
`,
      `
- Ingestion is the priority: Ingestion Service + Kafka must accept writes even if TSDB, Elasticsearch or query service is down.
- Multi-AZ for every component; no single node owns a partition alone.
- **Graceful degradation under overload**: (1) drop debug-level logs, (2) sample INFO logs, (3) reject new series over cardinality limits, (4) never drop already-known metric series.
- Query path can degrade to lower resolution (serve 1m instead of 10s) when TSDB is under pressure.
- The monitoring system must be monitored by an **independent** minimal system (meta-monitoring) so it is not blind when it fails.
`,
      `
- **Ingestion node crash**: stateless; SDK retries to another node; SDK keeps a 5-minute local buffer.
- **Kafka broker loss**: leader election, RF=3 → no data loss.
- **Flink worker crash**: restore window state from last checkpoint (every 30s), reprocess from committed offsets; idempotent sink prevents double counts.
- **Cassandra node loss**: quorum continues; hinted handoff + repair.
- **Poison data** (NaN, huge timestamps): validated at ingestion; reject points > 10 min in the future or > 1h in the past.
- **Noisy tenant**: per-tenant token-bucket rate limiter and cardinality cap; excess returns 429 with dropped counts so the team sees it.
`,
      `
- Every tier scales horizontally: stateless ingestion, Kafka partitions, Flink parallelism = partitions, Cassandra nodes, ES shards.
- **10x growth (100M points/s)**: push more aggregation into the SDK and a local sidecar, increase Kafka partitions (plan 1,024), add TSDB nodes; rollups grow with series count, not point rate.
- **Cardinality** is the real scaling axis: 50M → 500M series makes the index the bottleneck → shard the index by tenant + metric name.
- Query layer scales with read replicas and caching; long-range queries hit pre-computed 1h rollups so cost is bounded.
`,
      `
- **High-cardinality tags** (user_id, request_id): explode series count and index memory → enforce limits, reject tags matching id patterns, steer people to logs/traces for per-request data.
- **Hot series**: one metric emitted by 200k instances with the same tags → pre-aggregation at the SDK and in Flink with a two-stage (local then global) combine.
- **Fan-out queries** over 1M series × 30 days → force 1h resolution and a query cost limit (max series × points).
- **Elasticsearch indexing** is CPU heavy at 2M lines/s → index only selected fields, keep message as keyword-free text with compression, consider Loki-style label-only indexing.
- **Compaction storms** in Cassandra → use time-window compaction strategy (TWCS).
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Pre-aggregate | Send every raw event | SDK aggregates 10s | **SDK**: 10-100x less traffic; lose per-event detail (that is what logs/traces are for) |
| Percentiles | Store raw values | Mergeable sketch (DDSketch) | **Sketch**: bounded size, mergeable across hosts and windows, ~1% error |
| Storage | Generic Cassandra | Specialized TSDB (M3, Gorilla) | Cassandra + Gorilla blocks; specialized TSDB if team can run it |
| Consistency | Exactly-once | At-least-once + idempotent upsert | **Idempotent upsert**: simpler, same result |
| Logs index | Full-text everything | Label-only index + grep on chunks | Full-text hot 7d, label-only for cold |
| Late data | Drop | Allowed lateness + batch repair | **Both**: 60s in-stream, older via batch |
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'Service with Metrics SDK', kind: 'client' },
        { id: 'lb', label: 'Load Balancer (ingest pool)', kind: 'loadbalancer' },
        { id: 'ingest', label: 'Ingestion Service', kind: 'microservice' },
        { id: 'rl', label: 'Rate Limiter (tenant quota)', kind: 'ratelimiter' },
        { id: 'kafka', label: 'Kafka (raw-metrics, raw-logs)', kind: 'kafka' },
        { id: 'agg', label: 'Aggregator Workers (Flink)', kind: 'worker' },
        { id: 'tsdb', label: 'TSDB (Cassandra)', kind: 'cassandra' },
        { id: 'logidx', label: 'Log Indexer', kind: 'worker' },
        { id: 'es', label: 'Elasticsearch (logs + series index)', kind: 'elasticsearch' },
        { id: 's3', label: 'S3 (cold logs, long rollups)', kind: 's3' },
        { id: 'query', label: 'Query Service', kind: 'microservice' },
        { id: 'redis', label: 'Redis (query result cache)', kind: 'redis' },
        { id: 'dash', label: 'Dashboard UI', kind: 'client' },
      ],
      edges: [
        { from: 'client', to: 'lb', label: 'POST /v1/metrics' },
        { from: 'lb', to: 'ingest', label: 'HTTPS' },
        { from: 'ingest', to: 'rl', label: 'check quota' },
        { from: 'ingest', to: 'kafka', label: 'produce acks=all' },
        { from: 'kafka', to: 'agg', label: 'consume' },
        { from: 'agg', to: 'tsdb', label: 'write rollups' },
        { from: 'kafka', to: 'logidx', label: 'consume logs' },
        { from: 'logidx', to: 'es', label: 'bulk index' },
        { from: 'logidx', to: 's3', label: 'archive Parquet' },
        { from: 'dash', to: 'query', label: 'GET /v1/query' },
        { from: 'query', to: 'redis', label: 'cache' },
        { from: 'query', to: 'tsdb', label: 'range read' },
        { from: 'query', to: 'es', label: 'tag lookup / log search' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['counter', 'gauge', 'histogram', 'tags', 'retention', 'rollup', 'logs'] },
      { dimension: 'API design', keywords: ['post /v1/metrics', '202', '429', 'get /v1/query', 'group-by', 'batch'] },
      { dimension: 'Database design', keywords: ['series_id', 'time bucket', 'partition key', 'cassandra', 'ttl', 'inverted index'] },
      { dimension: 'Scalability', keywords: ['pre-aggregat', 'kafka', 'partition', 'flink', 'tumbling window', 'shard'] },
      { dimension: 'Scalability', keywords: ['cardinality', 'downsampl', 'resolution', 'sketch', 'compression', 'gorilla'] },
      { dimension: 'Fault tolerance', keywords: ['replay', 'idempotent', 'checkpoint', 'rf=3', 'degrad', 'meta-monitoring'] },
      { dimension: 'Trade-offs', keywords: ['approximate', 'ddsketch', 'at-least-once', 'late data', 'allowed lateness', 'sampl'] },
      { dimension: 'Communication', keywords: ['out of scope', 'write-heavy', 'freshness', 'p95', 'trade-off'] },
    ],
    followUps: [
      'A team adds user_id as a tag and series count jumps from 50M to 400M in an hour. What happens and how do you stop it?',
      'How exactly do you compute p99 latency across 2,000 instances of a service? Why can you not average p99s?',
      'Kafka consumer lag hits 15 minutes. How do dashboards and alerting behave, and how do you catch up?',
      'How do you serve a 1-year dashboard in under 5 seconds?',
      'How would you correlate a latency spike in metrics with the relevant logs and traces?',
      'How do you migrate retention from 13 to 25 months without rewriting data?',
      'How do you bill or charge back each team for their usage?',
    ],
    whatIf: [
      'A bad deploy makes every service emit timestamps one hour in the future.',
      'The Cassandra cluster loses an entire availability zone during peak traffic.',
      'An incident causes log volume to spike 20x for 30 minutes while everyone is querying dashboards.',
      'Finance mandates cutting storage cost by 50% without losing 13-month trend dashboards.',
      'A new region launches and needs a global dashboard that merges data from all regions.',
    ],
    next: ['server-performance-metrics', 'distributed-tracing', 'logging-framework'],
  },
  // ───────────────────────────────────────────── Performance metrics from thousands of servers
  {
    slug: 'server-performance-metrics',
    kind: 'HLD',
    title: 'System to Collect Performance Metrics from Thousands of Servers',
    difficulty: 'Medium',
    tags: ['time-series', 'monitoring', 'push-vs-pull', 'downsampling', 'scalability'],
    companies: ['Google', 'Datadog', 'Amazon', 'eBay', 'LinkedIn'],
    summary: 'Collect CPU, memory, disk and network metrics every 10s from 100k hosts via agents, store them in a TSDB and downsample for long-term trends.',
    statement: `## Design a System to Collect Performance Metrics from Thousands of Servers

You run a fleet of **100,000 servers** (bare metal and VMs) across **10 data centers**. Every host should report **host-level performance metrics**: CPU utilization per core, load average, memory used/free/cached, disk IOPS and latency per device, filesystem usage, network bytes/packets/errors per interface, process counts, and a handful of daemon health checks.

Requirements to design for:
- **~500 metrics per host every 10 seconds** → 100k × 500 / 10 = **5M samples/s**.
- Operators open fleet dashboards (*"CPU of all hosts in rack R12"*, *"top 20 hosts by disk latency in dc=sjc"*), and capacity planners look at **1-year trends**.
- Keep full 10s resolution for 7 days, 1-minute for 90 days, 1-hour for 2 years.
- A host that stops reporting must be detected within **1 minute**.

Focus on: the **agent/collector** design on each host, **push vs pull**, the collection tier topology (per-DC aggregation), handling network partitions between a DC and the central store, storage format and **downsampling**.

**Out of scope:** application-level business metrics emitted by service code, log search, and the alert routing/paging workflow (only mention how alert evaluation consumes the data).`,
    functional: [
      'Lightweight agent on every host collects CPU, memory, disk, network, process metrics every 10s',
      'Agent config (which collectors, interval, extra tags) pushed centrally without redeploying',
      'Per-DC collectors receive/scrape agents and forward to central storage',
      'Query metrics by host, rack, DC, role and metric name with aggregation (avg, max, top-k)',
      'Automatic downsampling: 10s → 1m → 1h with min/max/avg/count kept',
      'Detect missing hosts (no data for 60s) and expose a host liveness status',
      'Backfill: data buffered during a network partition is delivered when connectivity returns',
    ],
    nonFunctional: [
      'Agent overhead < 1% CPU and < 50 MB RAM per host',
      'Ingest 5M samples/s steady with headroom for 2x',
      'Data visible on dashboards within 20s; missing-host detection within 60s',
      '99.9% ingestion availability; tolerate a DC being cut off for 2 hours without data loss',
      'Fleet query (10k hosts, 1 metric, 24h) returns in < 2s',
      'Storage: 2-year retention under ~200 TB total',
    ],
    clarifyingQuestions: [
      { q: 'Push from agents or pull (scrape) from a central server?', a: 'Your choice; justify it. The fleet is behind firewalls per DC, and hosts come and go frequently (autoscaling).' },
      { q: 'Do we have a service discovery / inventory system?', a: 'Yes, a CMDB lists every host with DC, rack, role and owner team. It can lag by a few minutes for new hosts.' },
      { q: 'Is network between DCs and the central region reliable?', a: 'Mostly, but WAN links have had multi-hour partitions. Data must not be lost in that case.' },
      { q: 'What precision do capacity planners need for old data?', a: 'Hourly avg and max (and p95 of the 10s samples) per host is enough for 2-year trends.' },
      { q: 'Are hosts multi-tenant or do they belong to teams?', a: 'Each host belongs to one team; teams can add up to 50 custom host metrics.' },
    ],
    hints: [
      'Compute the sample rate and bytes per day first. How much does compression change the storage picture?',
      'Push vs pull: what do you gain from scraping (central control, easy liveness), and what breaks with firewalls, NAT and short-lived hosts?',
      'Do not ship 100k connections straight to the central store. What does a per-DC collector tier buy you (batching, buffering, fan-in)?',
      'What should the agent do when it cannot reach the collector? How big a local buffer is needed for a 2-hour partition?',
      'Store samples keyed by (host, metric) series with time buckets and Gorilla-style compression. How do downsampling jobs produce 1m and 1h rollups that keep min/max/avg?',
      'Missing-host detection: absence of data is itself a signal. Where do you keep "last seen" per host and how do you avoid paging for 5,000 hosts during a DC partition?',
    ],
    sections: sections(
      `
**Functional**
- Host agent: CPU (user/system/iowait per core), memory, disk IOPS/latency/util, filesystem %, network bytes/errors, process count, NTP offset.
- Central config for collectors and intervals; tags from CMDB (dc, rack, role, team).
- Fleet queries with tag filters, group-by and top-k.
- Downsampling tiers and retention: 10s/7d, 1m/90d, 1h/2y.
- Liveness: host is "missing" if no samples for 60s.

**Non-functional**
- Agent overhead < 1% CPU; ingestion 5M samples/s; freshness 20s.
- Survive 2-hour DC partition without loss (buffering).
- Distinct from app-level metrics: fixed, well-known metric set, cardinality bounded by hosts × metrics (~50M series).

**Out of scope:** app business metrics, logs, paging workflow.
`,
      `
~~~
Series      = 100k hosts × 500 metrics        = 50M series
Samples/s   = 50M / 10 s                       = 5M samples/s
Samples/day = 5M × 86,400                      = 432B samples/day
Raw size    = 16 B (ts + float)                → 6.9 TB/day uncompressed
Gorilla     ≈ 1.4 B/sample                     → ~600 GB/day
10s tier, 7 days                               ≈ 4.2 TB (×3 RF = 12.6 TB)
~~~
**1m tier**: 50M series × 1,440/day × 4 values (min,max,sum,count) × ~2 B compressed ≈ 576 GB/day... × 90 days ≈ 52 TB (×3 = 155 TB) — too much; keep only avg/max/count in 1m → ~40 TB ×3.

**1h tier**: 50M × 24 × 3 values × 2 B ≈ 7 GB/day × 730 days ≈ 5 TB (×3 = 15 TB).

**Agent buffer**: 500 metrics × 360 samples/h × 2 h × 16 B ≈ **5.8 MB** per host — tiny, keep it on local disk.
`,
      `
**Agent → collector** (push model): each host sends one batch every 10s:
~~~
100k hosts / 10 s = 10k requests/s fleet-wide = 1k req/s per DC
Batch: 500 samples × ~12 B (protobuf, delta-encoded) ≈ 6 KB, gzip → ~2 KB
Ingress ≈ 10k × 2 KB = 20 MB/s fleet-wide (tiny)
~~~
**Collector → central**: collectors batch 1s worth (≈ 500k samples/DC/s) into large compressed blocks → ~10 requests/s per collector instance.

**Queries**: ~500 operators + ~3k dashboards refreshing every 60s with ~10 panels → ~500 queries/s; alert evaluation ~1k rule queries/s on recent data (served from memory).

**Peak**: rolling restarts and catch-up after a partition can create 10x bursts for one DC — Kafka absorbs it.
`,
      `
~~~http
# agent → DC collector (push, every 10s)
POST /v1/agent/samples   (protobuf, gzip, mTLS with host certificate)
{ "host_id": "sjc-r12-h0451", "seq": 88231, "ts": 1735000000,
  "samples": [ { "m": "cpu.util", "tags": {"core":"all","mode":"user"}, "v": 41.2 },
               { "m": "disk.latency_ms", "tags": {"dev":"nvme0"}, "v": 0.8 } ] }
→ 204 No Content     |  429 with Retry-After (collector overloaded, agent keeps buffering)

# agent config pull (every 5 min, ETag)
GET /v1/agent/config?host_id=...&role=db   → 200 { "interval_s":10, "collectors":["cpu","mem","disk","net","proc"], "extra_tags":{...} }  | 304

# query API
GET /v1/query?metric=cpu.util&filter=dc:sjc,role:db&agg=avg&group_by=rack&from=-24h&step=5m
GET /v1/topk?metric=disk.latency_ms&filter=dc:sjc&k=20&window=15m
GET /v1/hosts/{host_id}/status   → { "status":"missing", "last_seen":"...", "dc":"sjc" }
~~~
- **seq** number per batch lets the collector detect gaps and dedupe retries (idempotency).
- mTLS host identity prevents a compromised host from spoofing another host's metrics.
`,
      `
| Data | Store | Why |
|---|---|---|
| 10s samples, recent | **TSDB** — Prometheus-style head blocks / M3DB, persisted to **Cassandra** | Append-only, compressed blocks per series, TTL |
| 1m and 1h rollups | Cassandra tables with longer TTL, old 1h blocks in **S3** (Parquet) | Cheap long-term storage |
| Transport buffer | **Kafka** per region | Decouples DC collectors from storage, replay after outages |
| Host inventory + last_seen | **Redis** (last_seen) + **Postgres** (CMDB mirror) | Fast liveness checks; relational host metadata |
| Agent config | Postgres + config service | Small, transactional, versioned |

The fixed metric set means cardinality is predictable (~50M series), so a single TSDB cluster sharded by series is sufficient; no need for a general-purpose analytics DB.
`,
      `
~~~sql
-- hosts (Postgres, synced from CMDB)
host_id TEXT PRIMARY KEY, dc TEXT, rack TEXT, role TEXT, team TEXT, agent_version TEXT, created_at TIMESTAMP

-- series index
series_id BIGINT PRIMARY KEY  -- hash(host_id, metric, tags)
host_id, metric, tags MAP<TEXT,TEXT>

-- samples_10s (Cassandra, TTL 7d)
PRIMARY KEY ((series_id, bucket_2h), ts)   -- or one compressed Gorilla block per (series, 2h)

-- rollup_1m (TTL 90d): PRIMARY KEY ((series_id, day), minute)   avg, max, count
-- rollup_1h (TTL 2y):  PRIMARY KEY ((series_id, month), hour)   avg, max, p95, count

-- liveness (Redis)
HSET last_seen:{dc} host_id epoch_s      ZADD lastseen_z epoch host_id
~~~
Keeping **max and p95** in rollups is essential: an hourly average hides a 10-second CPU spike that capacity planners care about.
`,
      `
**On each host — Agent** (single static binary, Go/Rust): collectors read /proc, /sys, sysfs block stats, ethtool; compute deltas/rates locally (e.g. CPU % from jiffies), tag with host_id, batch every 10s, push to the DC collector over mTLS. Writes a **local disk ring buffer** (spool) when sends fail.

**Per DC — Collector tier** (stateless, 5-10 nodes behind a DC load balancer): authenticate, dedupe by (host_id, seq), enrich with CMDB tags (rack, role, team), update last_seen in Redis, batch into big blocks, produce to **Kafka (host-metrics)** in the region. Collectors also run a local short-term buffer so a WAN outage does not hit agents.

**Central — Ingest writers**: consume Kafka, append to **TSDB** (in-memory head blocks, flushed every 2h to Cassandra/object storage).

**Downsampler workers**: stream job computes 1m rollups as data arrives; hourly batch job computes 1h rollups from 1m (avg, max, p95 using the 10s samples) and compacts old blocks to S3.

**Query Service**: picks resolution by time range, fans out to TSDB shards, merges, caches. **Liveness checker** scans last_seen every 15s and emits host-missing events for the alerting system.
`,
      `
- **TSDB head cache**: last 2h of 10s samples in memory (50M series × 720 × 1.4 B ≈ 50 GB over the cluster) — serves dashboards and alert rules without disk.
- **Query result cache (Redis)**, 30-60s TTL, keyed by normalized query + aligned range; fleet dashboards are shared by many operators.
- **CMDB tag cache** in each collector (refreshed every 5 min, plus change events) so enrichment never calls the CMDB per batch.
- **Agent config** cached on host with ETag; agents keep running last-known config if the config service is down.
`,
      `
- Agents resolve the DC collector VIP via DNS; a **DC load balancer** (L4) spreads 1k req/s per DC across collectors with least-connections.
- Agents add **jitter** to their 10s schedule (offset = hash(host_id) mod 10s) so 10k hosts do not send in the same millisecond.
- On 429/5xx, agents back off exponentially and keep spooling; collectors shed load by returning 429 rather than queueing unbounded.
- Central ingest writers are Kafka consumer-group members; partition assignment balances load automatically.
`,
      `
- **Kafka topic host-metrics** in the central region: 128 partitions keyed by series_id hash (or host_id to keep a host's series together for liveness), RF=3, 72h retention so a TSDB outage can be replayed.
- Optional per-DC **local Kafka / disk queue** in the collector tier: during a WAN partition the DC keeps accepting agent data and forwards it after reconnecting (store-and-forward).
- Backfilled data arrives with old timestamps; TSDB must accept **out-of-order writes** within a 3h window, and downsampler recomputes affected rollups.
`,
      `
- **Shard by series_id** (hash of host_id + metric + tags) with consistent hashing over TSDB nodes; ~50M series / 60 nodes ≈ 830k series per node.
- Alternative: shard by host_id so all metrics of a host live together — fast per-host dashboards, but fleet-wide "cpu across 10k hosts" fans out anyway. Hash by series is more even.
- **Time partitioning**: blocks per 2h window; retention drops whole blocks (no per-row deletes).
- Rollup tables sharded the same way so a query for one series at any resolution hits the same shard.
`,
      `
- Kafka RF=3, acks=all from collectors; TSDB replication factor 3 across AZs (write quorum 2).
- Cold 1h data in S3 (cross-region replication for DR).
- **Per-DC autonomy**: each DC's collector tier can run a small local TSDB with 24h retention so local operators still see their DC during a WAN partition.
- Redis last_seen replicated (primary + replica); it is reconstructible from the stream, so loss is tolerable.
`,
      `
There is no user-facing content to cache at the edge — agents talk to in-DC collectors, not to the internet.

- Dashboard UI static assets are served from the company **CDN**.
- The relevant "edge" idea here is the **per-DC collector tier**: it is the regional point of presence that terminates 10k connections close to the hosts and forwards compact batches over the WAN — the same role a CDN edge plays for content.
`,
      `
- Metrics are **eventually consistent**: freshness ~20s normally; after a partition, backfilled data appears minutes or hours later.
- Writes are idempotent by (series_id, ts) — duplicate retries from agent spool or Kafka replay overwrite the same sample.
- Rollups are recomputed when late data lands in a window, so 1m/1h values can change for recent windows; older than 3h are final.
- Liveness uses **last_seen** with a 60s threshold; during backfill, a host can be marked missing then recover — acceptable and visible.
`,
      `
- No single point of failure: agents buffer locally, collectors are stateless and multi-node per DC, Kafka and TSDB replicated across AZs.
- Ingestion is never blocked by queries (separate services and resources).
- **Partition handling**: when a whole DC goes silent, the liveness checker sees thousands of hosts missing at once → classify as "DC unreachable" (correlated failure) and raise one event instead of 5,000.
- Agent watchdog: systemd restarts the agent; the agent exposes its own health metrics (dropped samples, spool size).
`,
      `
- **Agent crash**: restarted by systemd; loses at most 10s of in-memory samples (spool on disk survives).
- **Collector crash**: agents retry another collector; dedupe by (host_id, seq) prevents duplicates.
- **WAN partition 2h**: DC collectors spool to local disk (500k samples/s × 7,200 s × ~2 B ≈ 7 GB per DC); on reconnect, forward with rate limiting so catch-up does not overload central storage.
- **TSDB node loss**: replicas serve reads; Kafka replay restores lost head data.
- **Clock skew**: agents report NTP offset; collectors reject samples > 5 min in the future and can re-stamp with receive time.
`,
      `
- Agents scale with the fleet automatically (one per host); collectors scale per DC by hosts count (~1 collector per 2k hosts at 10s).
- Central tier scales with Kafka partitions and TSDB nodes.
- **10x hosts (1M)**: add a second level of fan-in (rack-level or zone-level collectors), increase the interval for low-value metrics to 60s, and pre-aggregate fleet-level rollups (per rack/role) at collectors so common dashboards read 1 series instead of 10k.
- Query scaling: precompute top-k and group-by rack/role as recording rules.
`,
      `
- **Fleet-wide queries** (avg CPU over 100k hosts) read 100k series → solve with pre-computed recording rules (avg_by_dc, avg_by_role) updated every 10s.
- **Thundering herd** after a partition heals → rate-limited backfill and Kafka buffering.
- **Agent overhead** on small VMs → read /proc efficiently, avoid forking processes, configurable collectors.
- **CMDB lag** for new hosts → collectors tag unknown hosts with "pending" and re-tag later; do not drop their data.
- **Downsampling job** falling behind → make it streaming for 1m and batch only for 1h.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Collection | **Pull** (Prometheus scrape) | **Push** (agent sends) | **Push**: works through firewalls/NAT, short-lived hosts register themselves, agent can buffer during partitions. Pull gives free liveness (scrape failed) and central rate control — we replicate liveness with last_seen. |
| Topology | Agents → central | Agents → per-DC collector → central | **Per-DC collector**: fan-in, buffering, WAN efficiency |
| Shard key | host_id | series_id | **series_id** for even load |
| Downsampling | Keep avg only | Keep avg + max + p95 | **avg+max+p95**: spikes matter for capacity |
| Interval | 1s | 10s | **10s**: 10x cheaper, good enough for host health |
`,
    ),
    reference: {
      nodes: [
        { id: 'agent', label: 'Host Agent (local spool)', kind: 'client' },
        { id: 'lb', label: 'DC Load Balancer', kind: 'loadbalancer' },
        { id: 'collector', label: 'DC Collector', kind: 'microservice' },
        { id: 'config', label: 'Agent Config Service', kind: 'microservice' },
        { id: 'kafka', label: 'Kafka (host-metrics)', kind: 'kafka' },
        { id: 'writer', label: 'Ingest Writer', kind: 'worker' },
        { id: 'tsdb', label: 'TSDB (Cassandra)', kind: 'cassandra' },
        { id: 'down', label: 'Downsampler Workers', kind: 'worker' },
        { id: 's3', label: 'S3 (1h rollups, cold blocks)', kind: 's3' },
        { id: 'redis', label: 'Redis (last_seen)', kind: 'redis' },
        { id: 'live', label: 'Liveness Checker', kind: 'monitoring' },
        { id: 'pg', label: 'Postgres (host inventory)', kind: 'postgres' },
        { id: 'query', label: 'Query Service', kind: 'microservice' },
      ],
      edges: [
        { from: 'agent', to: 'lb', label: 'push every 10s' },
        { from: 'lb', to: 'collector', label: 'mTLS' },
        { from: 'agent', to: 'config', label: 'GET config' },
        { from: 'collector', to: 'pg', label: 'tag enrichment' },
        { from: 'collector', to: 'redis', label: 'update last_seen' },
        { from: 'collector', to: 'kafka', label: 'produce batches' },
        { from: 'kafka', to: 'writer', label: 'consume' },
        { from: 'writer', to: 'tsdb', label: 'append' },
        { from: 'tsdb', to: 'down', label: 'read 10s' },
        { from: 'down', to: 'tsdb', label: 'write 1m/1h' },
        { from: 'down', to: 's3', label: 'archive' },
        { from: 'live', to: 'redis', label: 'scan' },
        { from: 'query', to: 'tsdb', label: 'range read' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['cpu', 'memory', 'disk', 'network', 'agent', 'retention', 'missing'] },
      { dimension: 'API design', keywords: ['/v1/agent/samples', 'seq', 'mtls', 'config', 'topk', '429'] },
      { dimension: 'Database design', keywords: ['series_id', 'bucket', 'ttl', 'rollup', 'last_seen', 'host_id'] },
      { dimension: 'Scalability', keywords: ['push', 'pull', 'collector', 'per-dc', 'fan-in', 'jitter'] },
      { dimension: 'Scalability', keywords: ['downsampl', '1m', '1h', 'gorilla', 'compression', 'recording rules'] },
      { dimension: 'Fault tolerance', keywords: ['spool', 'buffer', 'partition', 'backfill', 'replay', 'dedupe'] },
      { dimension: 'Trade-offs', keywords: ['push vs pull', 'scrape', 'max', 'p95', 'avg', 'interval'] },
      { dimension: 'Communication', keywords: ['out of scope', 'overhead', 'freshness', 'trade-off', 'cardinality'] },
    ],
    followUps: [
      'Argue for pull (Prometheus-style scraping) instead. What would you need to change to make it work across 10 DCs?',
      'A DC is partitioned for 3 hours. Walk through what agents, collectors and the liveness checker do, and what happens on reconnect.',
      'How do you roll out a new agent version to 100k hosts safely?',
      'How do you compute "top 20 hosts by disk latency in the last 15 minutes" efficiently?',
      'Capacity planners want p99 CPU per cluster for last year. Can you answer it from your rollups?',
      'How do you keep agent overhead under 1% CPU on a 2-vCPU VM?',
    ],
    whatIf: [
      'An agent bug reports CPU as 0-10000 instead of 0-100 on 30% of hosts.',
      'The fleet doubles overnight because of a migration to many small VMs.',
      'You must reduce the interval to 1 second for 500 critical database hosts.',
      'The CMDB is down for a day, so new hosts have no rack/role tags.',
      'A noisy team adds 2,000 custom metrics per host.',
    ],
    next: ['metrics-logging-aggregation', 'cluster-health-monitoring'],
  },
  // ───────────────────────────────────────────── Cluster health monitoring
  {
    slug: 'cluster-health-monitoring',
    kind: 'HLD',
    title: 'Design a System to Monitor the Health of a Cluster',
    difficulty: 'Medium',
    tags: ['monitoring', 'failure-detection', 'heartbeat', 'alerting', 'availability'],
    companies: ['Uber', 'Lacework', 'Amazon', 'Google'],
    summary: 'Detect unhealthy nodes and services in a 50k-node cluster within seconds using heartbeats, health checks and rule evaluation, without false alarms during partitions.',
    statement: `## Design a System to Monitor the Health of a Cluster

You operate a compute cluster of **50,000 nodes** running **~2,000 services** (~500k containers) across **3 regions**. Build the system that answers, at any moment: *Which nodes and services are healthy? What just broke? Who should know?*

It should:
- Track **node liveness** (heartbeats) and **service health** (HTTP/TCP/gRPC health checks, error rate, latency SLOs).
- Evaluate health rules such as *"node disk > 90% for 5 min"*, *"service X error rate > 2% over 1 min"*, *"less than 3 healthy replicas"*.
- Show a live **cluster health dashboard** (per region, zone, rack, service) and emit **health-change events** to the scheduler (to stop placing work on bad nodes), to the on-call/alerting system, and to auto-remediation (restart, drain, replace).

Scale: heartbeats every **5s** per node (10k/s), health checks for 500k containers every **10s** (50k checks/s), ~**200k alert rules**. A dead node must be detected in **< 15s**; a service-level problem in **< 1 min**.

Focus on: failure detection (heartbeats vs probes, phi-accrual / timeouts), avoiding false positives during network partitions, the rule evaluation engine, state storage, and event fan-out.

**Out of scope:** the paging/escalation workflow itself (that is the on-call system), long-term metrics storage design (assume a TSDB exists), and log analysis.`,
    functional: [
      'Nodes send heartbeats with basic vitals (CPU, mem, disk, kernel/agent status) every 5s',
      'Active health checks of service endpoints (HTTP/TCP/gRPC) from distributed probers',
      'Rule engine evaluates threshold, rate and "for N minutes" conditions over metrics and health states',
      'Maintain current health state per node, container and service (healthy / degraded / unhealthy / unknown)',
      'Publish health-change events to scheduler, alerting and auto-remediation subscribers',
      'Live dashboard with drill-down: region → zone → rack → node, and service → replicas',
      'Maintenance mode / silences so planned work does not trigger alerts',
    ],
    nonFunctional: [
      'Node failure detection < 15s, service failure < 60s',
      'False-positive rate low: a single lost heartbeat or one failed probe must not mark a node dead',
      'Monitoring system availability 99.99% — higher than what it monitors',
      'Handle 10k heartbeats/s + 50k health checks/s + 200k rules every 15s',
      'Dashboard state staleness < 5s',
      'Correlated failures (whole rack/zone) produce one grouped event, not thousands',
    ],
    clarifyingQuestions: [
      { q: 'Is there an agent on every node?', a: 'Yes, a node agent already runs (it also manages containers). It can send heartbeats and run local checks.' },
      { q: 'Who consumes health state?', a: 'The scheduler (avoid bad nodes), the load balancers (remove unhealthy backends), the on-call system (alerts) and an auto-remediation service.' },
      { q: 'What should happen during a network partition?', a: 'We must not declare an entire zone dead and trigger mass rescheduling just because the monitor lost connectivity to it.' },
      { q: 'Where do metrics come from for rules?', a: 'A TSDB already stores 10s metrics; the rule engine can query it, and also uses heartbeat/probe state directly.' },
      { q: 'How many alert rules and who writes them?', a: 'About 200k rules authored by service teams via config-as-code, evaluated every 15s.' },
      { q: 'Should remediation be automatic?', a: 'For well-understood cases (restart a crashed container, drain a node with failing disk), yes, with rate limits.' },
    ],
    hints: [
      'Separate the two questions: is the node alive (liveness) and is the service doing its job (health). Which needs push heartbeats and which needs active probes?',
      'A fixed timeout of "3 missed heartbeats" is simple. How do you make it adaptive to network jitter (phi-accrual detector)?',
      'Where do you keep current state for 50k nodes and 500k containers so many readers can query it fast? What is the source of truth?',
      'Rule evaluation at 200k rules every 15s: how do you shard rules across evaluators and avoid double-firing?',
      'Probe from multiple vantage points. Declare failure only when a quorum of probers in different zones agree. How does that protect against partitions?',
      'Group correlated failures (rack, zone, dependency) and publish state transitions, not raw samples, on an event bus to scheduler, alerting and remediation.',
    ],
    sections: sections(
      `
**Functional**
- Node liveness via heartbeats; service health via active probes and SLO rules (error rate, latency, replica count).
- Health states: HEALTHY, DEGRADED, UNHEALTHY, UNKNOWN (no data — never treat unknown as dead without corroboration).
- Rule engine: threshold, rate-of-change, absence ("no data for 2 min"), "for" duration, composite rules.
- Event fan-out on state transitions; dashboard; silences / maintenance windows; auto-remediation hooks.

**Non-functional**
- Detection: node < 15s, service < 60s; low false positives; 99.99% availability.
- Scale: 10k heartbeats/s, 50k probes/s, 200k rules / 15s ≈ 13k rule evals/s.
- Correlated failures grouped.

**Out of scope:** paging/escalation, TSDB internals, logs.
`,
      `
**Heartbeats**: 50k nodes × ~1 KB payload (vitals + agent status) = 50 MB per round; every 5s → 10 MB/s ingest. Store only latest per node: 50k × 1 KB = **50 MB** state.

**Probe results**: 500k targets × 10s → 50k results/s × 200 B = 10 MB/s; current state 500k × 300 B ≈ **150 MB**.

**Health history** (state transitions only): ~1M transitions/day × 300 B = 300 MB/day → 30 days ≈ 9 GB in Cassandra / Postgres partitioned by day.

**Rules**: 200k rules × 2 KB definition = 400 MB; rule state (pending since, last value) 200k × 200 B = 40 MB.

Everything "current" fits in memory (~250 MB) — the design challenge is **availability and correctness of detection**, not raw storage.
`,
      `
~~~
Heartbeats   : 50,000 nodes / 5 s          = 10,000 req/s
Probes       : 500,000 targets / 10 s      = 50,000 checks/s
               × 3 vantage points (quorum) = 150,000 checks/s total
Rule evals   : 200,000 / 15 s              ≈ 13,300 evals/s → each one TSDB query (batched)
Events out   : normal ~10-100/s, incident burst 50,000 in 1 min (zone loss)
Dashboard    : ~2,000 viewers, websocket push of deltas every 2s
~~~
A prober node can do ~5k HTTP checks/s with async I/O → 150k / 5k = **30 probers minimum**, deploy **60** (20 per region, spread across zones).

Rule evaluators: ~1k evals/s per node with batched queries → **15-20 evaluator nodes**.
`,
      `
~~~http
# node agent → health ingest (gRPC stream or HTTP)
POST /v1/heartbeat
{ "node_id":"usw2-az1-r07-n031", "seq": 991, "ts": 1735000000,
  "vitals": {"cpu":0.62,"mem":0.71,"disk_root":0.93,"load1":12.3},
  "checks": [{"name":"kubelet","ok":true},{"name":"ntp","ok":true,"offset_ms":3}] }
→ 200 { "next_interval_s": 5 }

# register / update a health check (config as code, CI pushes)
PUT /v1/checks/{service}   { "type":"http", "path":"/healthz", "interval_s":10, "timeout_ms":2000, "unhealthy_after":3, "healthy_after":2 }

# rules
PUT /v1/rules/{rule_id}  { "expr":"rate(http_5xx{svc=\\"pay\\"}[1m]) / rate(http_total[1m]) > 0.02", "for":"2m", "severity":"page", "owner":"payments" }

# read state
GET /v1/health/nodes?region=us-west-2&state=UNHEALTHY
GET /v1/health/services/{service}  → { "state":"DEGRADED", "healthy_replicas": 7, "total": 10, "since": "..." }
GET /v1/stream/health-events  (websocket / SSE, filter by service or zone)

# silences
POST /v1/silences  { "match": {"rack":"r07"}, "until":"2026-12-24T18:00Z", "reason":"rack maintenance" }
~~~
`,
      `
| Data | Store | Why |
|---|---|---|
| Current health state (nodes, containers, services) | **Redis** (in-memory, replicated) as read model; authoritative copy in **etcd** for service-level states consumed by scheduler | Sub-ms reads by many consumers; etcd gives watches + strong consistency for decisions that move workloads |
| Health transitions history | **Cassandra** (time-partitioned) | Append-only audit for postmortems |
| Rules, checks, silences | **Postgres** | Small, relational, versioned config |
| Metrics for rules | Existing **TSDB** | Reuse, do not rebuild |
| Health events | **Kafka** | Fan-out to many subscribers, replay |

etcd is small and consistent but limited in write throughput (~10k writes/s) → only write **transitions** to it, never raw heartbeats.
`,
      `
~~~sql
-- node_state (Redis hash per node; key node:{id})
state, last_heartbeat_ts, phi, vitals_json, zone, rack, since

-- target_state (Redis, key target:{service}:{instance})
state, consecutive_fail, consecutive_ok, last_check_ts, per_prober_results {prober_zone: ok|fail}

-- rules (Postgres)
rule_id UUID PK, owner TEXT, expr TEXT, for_seconds INT, severity TEXT, labels JSONB, shard INT, version INT

-- rule_state (in evaluator memory + Redis checkpoint)
rule_id, status (inactive|pending|firing), pending_since, last_eval_ts, last_value

-- health_transitions (Cassandra)
PRIMARY KEY ((entity_type, day), ts, entity_id)
from_state, to_state, reason, evidence_json

-- silences (Postgres)
silence_id, matchers JSONB, starts_at, ends_at, created_by, reason
~~~
`,
      `
**Liveness path**: Node agents → **Load Balancer** → **Heartbeat Ingest** (stateless, sharded by node_id) → update node_state in Redis. A **Failure Detector** (sharded by node_id) runs a **phi-accrual** detector per node using inter-arrival history; phi > 8 (≈ 15s silence with normal jitter) → suspect.

**Health path**: **Probers** in every zone execute HTTP/TCP/gRPC checks per the check config (targets from the service registry), write results to **Kafka (probe-results)**. A **Health Aggregator** consumes, applies hysteresis (unhealthy after 3 fails, healthy after 2 OKs) and **cross-zone quorum** (≥ 2 of 3 vantage zones must fail).

**Rules path**: **Rule Evaluators** (rules sharded by rule_id hash) every 15s query the TSDB and the health state, keep pending/firing state, and emit alerts.

**Correlation & events**: a **Correlator** groups simultaneous failures by topology (rack, zone, switch, dependency) and publishes **health-events** to Kafka. Subscribers: scheduler (cordon node), **Auto-remediation workers** (restart/drain with rate limits), on-call/**Notification** system, dashboard websocket gateway.
`,
      `
- Current state lives in **Redis** — the cache *is* the read model; Kafka + heartbeat stream can rebuild it.
- Dashboard gateway keeps an in-memory snapshot and pushes deltas; 2,000 viewers never touch Redis directly.
- Rule evaluators cache **topology** (node → rack → zone) and the **silence list** (refresh every 10s) locally.
- Batch TSDB queries across rules that share the same selector, and cache 15s results so multiple rules on the same series do one read.
- Probers cache target lists from the service registry with watch-based updates.
`,
      `
- Heartbeat Ingest behind an L4 **load balancer**; but failure detectors need all heartbeats for a node in one place → ingest forwards to detector shard by **consistent hash of node_id**.
- Probers: targets assigned by consistent hashing within each zone, so each target is probed once per zone.
- Rule evaluators: rule shards assigned via a coordination lease (etcd/ZooKeeper); if an evaluator dies, its shard is reassigned within ~10s.
- Probes have jitter so 500k checks spread evenly across the 10s interval.
`,
      `
- **Kafka topics**: probe-results (keyed by target), health-events (keyed by entity), alerts. RF=3, 3-day retention.
- Consumers are independent groups: scheduler, remediation, alerting, dashboard, audit writer — a slow consumer never delays others.
- Only **transitions** go to health-events (not every OK) → small volume, easy fan-out.
- Remediation consumes with a **rate limit/budget** (e.g. drain at most 2% of nodes per zone per hour) so a monitoring bug cannot take down the cluster.
`,
      `
- Shard heartbeat processing and failure detection by **node_id** (50k nodes / 10 detector nodes = 5k each).
- Shard probe target ownership per zone by target hash.
- Shard rules by rule_id; keep all rules of one owner team together optionally for isolation.
- Cluster per **region**: each region runs its own complete monitoring stack (monitor locally, aggregate globally) so a cross-region link failure does not blind a region.
`,
      `
- Redis primary + replica per shard with automatic failover; etcd 5-node quorum across zones.
- Kafka RF=3, min.insync.replicas=2.
- Detector and evaluator state is soft: rebuilt from the next 15-30s of heartbeats/evaluations; checkpoint "pending since" for long "for" clauses to Redis so a failover does not reset a 10-minute timer.
- A **global view** service subscribes to each region's health-events for the cross-region dashboard.
`,
      `
CDN is not on the critical path — health data is internal, real-time and per-cluster.

- The dashboard SPA's static assets are served from the internal **CDN**.
- External **synthetic probes** (from CDN/edge locations or third-party vantage points) can test public endpoints from the user's perspective — this complements internal probers and catches DNS/CDN-level failures the cluster cannot see from inside.
`,
      `
- Per-entity state is **eventually consistent** across readers (Redis replicas, dashboard), staleness < 5s.
- Decisions that move workloads (cordon/drain) use the **etcd** state with a compare-and-swap on version so two remediation workers cannot both act.
- **Hysteresis** (3 failures to go unhealthy, 2 successes to recover) prevents flapping.
- Alerts are at-least-once; the alerting system dedupes by (rule_id, labels fingerprint).
- "Unknown" is a distinct state: lack of data is never equal to failure unless a quorum of independent observers confirms.
`,
      `
- The monitor must be more available than the cluster: multi-zone deployment, no dependency on the services it monitors (separate auth, separate DNS fallback, its own small Kafka/Redis).
- **Meta-monitoring**: a tiny independent watchdog (in another region) alerts if the monitoring pipeline itself stops producing evaluations — a "dead man's switch" alert that should always be firing.
- Degraded mode: if the TSDB is down, liveness and probe-based health still work; rules that need TSDB go to UNKNOWN and raise a single "rules evaluation degraded" alert.
`,
      `
- **Network partition**: probers in zone A cannot reach zone B. Quorum rule (≥ 2 of 3 zones) and heartbeat-via-multiple-paths prevent declaring zone B dead. If *all* nodes of a zone go silent at once, the correlator emits one "zone unreachable" event and remediation is **frozen** for that zone (no mass rescheduling).
- **Detector node crash**: shard reassigned; new owner waits one full window (15s) before declaring anything (grace period).
- **Flapping service**: hysteresis + flap detection (≥ 5 transitions in 10 min → mark FLAPPING, alert once).
- **Bad rule** (expensive query): per-rule query timeout and cost limit; disable after repeated timeouts and notify owner.
- **Remediation runaway**: global budget and kill switch.
`,
      `
- Horizontal: more ingest nodes, detector shards, probers per zone, evaluator shards.
- **10x nodes (500k)**: hierarchical heartbeats — node → rack aggregator (or per-zone gossip like SWIM), and only rack summaries plus exceptions go to the central detector.
- **Gossip-based failure detection** (SWIM/memberlist) scales to large clusters with O(1) per-node load and indirect probing, reducing false positives.
- Rules: compile rules into shared query plans; recording rules pre-aggregate common expressions.
`,
      `
- **Heartbeat storm** after a network blip (50k nodes reconnect at once) → jittered reconnect, ingest autoscale.
- **Event storm** during zone loss (50k node-down + 200k container-down) → correlator collapses into grouped incidents; downstream sees 1-10 events.
- **etcd write limits** → only transitions, batched.
- **TSDB load** from 13k rule evals/s → batching, caching, recording rules.
- **Prober capacity** for 500k targets × 3 zones → async I/O, connection reuse, gRPC health protocol.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Liveness | Push heartbeats | Central pull/ping | **Push** for nodes (cheap, agent exists) + **pull probes** for service endpoints (tests real path) |
| Timeout | Fixed 3 × 5s | Phi-accrual adaptive | **Phi-accrual**: fewer false positives on jittery networks |
| Detection | Single observer | Quorum of zones | **Quorum**: protects against partitions, costs 3x probes |
| Detection speed vs false alarms | Aggressive 5s | Conservative 15s + hysteresis | **15s**: rescheduling on a false positive is expensive |
| Remediation | Fully automatic | Human approval | **Automatic with budgets** for known patterns, humans otherwise |
| Centralized vs per-region | One global | Per-region + global view | **Per-region** |
`,
    ),
    reference: {
      nodes: [
        { id: 'agent', label: 'Node Agent', kind: 'client' },
        { id: 'lb', label: 'Load Balancer', kind: 'loadbalancer' },
        { id: 'hb', label: 'Heartbeat Ingest', kind: 'microservice' },
        { id: 'fd', label: 'Failure Detector (phi-accrual)', kind: 'worker' },
        { id: 'prober', label: 'Probers (per zone)', kind: 'worker' },
        { id: 'kafka', label: 'Kafka (probe-results, health-events)', kind: 'kafka' },
        { id: 'aggr', label: 'Health Aggregator + Correlator', kind: 'microservice' },
        { id: 'redis', label: 'Redis (current health state)', kind: 'redis' },
        { id: 'rules', label: 'Rule Evaluators', kind: 'worker' },
        { id: 'tsdb', label: 'TSDB (Cassandra)', kind: 'cassandra' },
        { id: 'pg', label: 'Postgres (rules, checks, silences)', kind: 'postgres' },
        { id: 'remed', label: 'Auto-remediation Workers', kind: 'worker' },
        { id: 'notify', label: 'Notification (on-call)', kind: 'notification' },
        { id: 'dash', label: 'Health Dashboard', kind: 'monitoring' },
      ],
      edges: [
        { from: 'agent', to: 'lb', label: 'heartbeat 5s' },
        { from: 'lb', to: 'hb', label: 'HTTP/gRPC' },
        { from: 'hb', to: 'fd', label: 'by node_id' },
        { from: 'fd', to: 'redis', label: 'node state' },
        { from: 'prober', to: 'kafka', label: 'probe results' },
        { from: 'kafka', to: 'aggr', label: 'consume' },
        { from: 'aggr', to: 'redis', label: 'service state' },
        { from: 'aggr', to: 'kafka', label: 'health-events' },
        { from: 'rules', to: 'tsdb', label: 'query metrics' },
        { from: 'rules', to: 'pg', label: 'load rules' },
        { from: 'rules', to: 'notify', label: 'alerts' },
        { from: 'kafka', to: 'remed', label: 'transitions' },
        { from: 'dash', to: 'redis', label: 'read state' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['heartbeat', 'health check', 'probe', 'rule', 'dashboard', 'silence'] },
      { dimension: 'API design', keywords: ['/v1/heartbeat', '/v1/rules', '/v1/health', 'websocket', 'unhealthy_after'] },
      { dimension: 'Database design', keywords: ['redis', 'etcd', 'transitions', 'rule_state', 'postgres', 'pending'] },
      { dimension: 'Scalability', keywords: ['shard', 'node_id', 'consistent hash', 'gossip', 'swim', 'hierarchical'] },
      { dimension: 'Fault tolerance', keywords: ['phi-accrual', 'quorum', 'partition', 'hysteresis', 'meta-monitoring', 'dead man'] },
      { dimension: 'Trade-offs', keywords: ['false positive', 'push', 'pull', 'detection', 'budget', 'flapping'] },
      { dimension: 'Communication', keywords: ['out of scope', 'correlat', 'unknown', 'trade-off', 'remediation'] },
    ],
    followUps: [
      'How exactly does a phi-accrual failure detector work, and how do you pick the threshold?',
      'The monitor in zone A loses connectivity to zone B. Walk through what each component does so you do not drain zone B.',
      'How do you make sure the monitoring system itself is healthy? Who watches the watcher?',
      'A rule with "for: 10m" is pending for 9 minutes when its evaluator crashes. What happens?',
      'How would you scale failure detection to 1M nodes?',
      'How do you stop auto-remediation from making an outage worse?',
    ],
    whatIf: [
      'A top-of-rack switch fails and 40 nodes stop heartbeating at the same second.',
      'A kernel bug makes heartbeats arrive with 20s delay on 10% of nodes, but workloads are fine.',
      'A team pushes a rule whose query scans 5M series every 15 seconds.',
      'The Kafka cluster used by the monitor is down for 10 minutes.',
      'Leadership wants detection of dead nodes in under 3 seconds.',
    ],
    next: ['oncall-escalation', 'server-performance-metrics'],
  },
  // ───────────────────────────────────────────── Distributed tracing
  {
    slug: 'distributed-tracing',
    kind: 'HLD',
    title: 'Design a Distributed Tracing System',
    difficulty: 'Hard',
    tags: ['observability', 'sampling', 'stream-processing', 'storage', 'context-propagation'],
    companies: ['Uber', 'Amazon'],
    summary: 'Design a Jaeger/X-Ray style tracer: propagate trace context across 3,000 services, sample smartly, assemble spans into traces and query them in seconds.',
    statement: `## Design a Distributed Tracing System (like Jaeger, Zipkin, AWS X-Ray)

A user request at a ride-hailing company fans out across **20-200 microservices** (API gateway → dispatch → pricing → maps → payments ...). When a request is slow or fails, engineers need to see the full **trace**: a tree of **spans** with service name, operation, start time, duration, tags (http.status, db.statement), logs/events and errors.

Scale:
- **3,000 services**, **2M user requests/s** at peak, average **40 spans per trace** → 80M spans/s if everything were traced.
- Average span ~**500 B** encoded.
- Engineers search traces by service, operation, tags (e.g. \`user_id\`, \`http.status=500\`), duration (> 2s) and time range; open a trace by **trace_id** in < 2s.
- Retain sampled traces **7 days**; derived service dependency graph and RED metrics (rate, errors, duration) per service/operation for 30 days.

Focus on: **context propagation** (headers, async messaging), **sampling** strategy (head-based vs tail-based), the collection pipeline, trace assembly, storage layout and indexing, and how to keep instrumentation overhead tiny.

**Out of scope:** the UI rendering of the waterfall view, profiling, and general log/metric storage.`,
    functional: [
      'SDKs create spans and propagate trace context (trace_id, span_id, sampling flag) over HTTP, gRPC and Kafka messages',
      'Agents/collectors receive spans asynchronously from services',
      'Sampling: probabilistic head sampling plus tail-based keep of errors and slow traces',
      'Assemble spans into complete traces and store them for 7 days',
      'Look up a trace by trace_id; search traces by service, operation, tags, duration, time',
      'Derive service dependency graph and per-operation RED metrics from spans',
      'Link traces to logs (trace_id in log lines) and to metrics exemplars',
    ],
    nonFunctional: [
      'Instrumentation overhead < 1% CPU and < 1ms added latency per request (span export is async)',
      'Ingest up to 8M spans/s after head sampling (10%) with bursts to 2x',
      'Trace available for lookup within 60s of request completion',
      'Trace-by-id p99 < 2s; search p99 < 5s over 24h',
      'Tracing outages must never affect production traffic (fail open, drop spans)',
      'Storage for 7 days within budget (~ hundreds of TB, compressed)',
    ],
    clarifyingQuestions: [
      { q: 'Must every request be traced?', a: 'No. Sample, but we must keep (almost) every error trace and every trace slower than the service SLO.' },
      { q: 'Which protocols carry context?', a: 'HTTP/1.1, HTTP/2 gRPC, and Kafka messages. Use W3C traceparent headers.' },
      { q: 'Is clock synchronization reliable?', a: 'NTP within a few ms; spans from different hosts can be skewed, so the UI must tolerate a child starting before its parent.' },
      { q: 'How long can a trace be?', a: 'Most finish in < 5s, but some async workflows span minutes. Treat a trace as complete after 30s of no new spans for tail decisions.' },
      { q: 'Who queries and how often?', a: 'A few thousand engineers, ~200 queries/s, mostly trace-by-id from logs/alerts and searches during incidents.' },
    ],
    hints: [
      'First compute raw span volume. Can you afford to store 80M spans/s? What does 10% head sampling buy you, and what do you lose?',
      'Context propagation: what goes in the header, and who decides the sampling bit? Why must downstream services respect the upstream decision?',
      'Never block the request: spans should go to a local agent over UDP/gRPC in batches. What happens when the buffer is full?',
      'Tail-based sampling needs all spans of a trace in one place before deciding. How do you route spans so that happens (partition by trace_id)?',
      'Store spans keyed by trace_id for fast lookup, plus a secondary index for search by service/operation/tag/duration. Which stores fit?',
      'Derive aggregated RED metrics and the dependency graph from 100% of spans before sampling, so dashboards are accurate even when traces are dropped.',
    ],
    sections: sections(
      `
**Functional**
- Span model: trace_id (128-bit), span_id (64-bit), parent_span_id, service, operation, start_ts, duration, kind (client/server/producer/consumer), status, tags, events.
- Propagation over HTTP/gRPC (W3C traceparent / tracestate) and Kafka headers.
- Sampling: head (probabilistic, per-service rate) + tail (keep errors, slow, rare).
- Trace-by-id, search, dependency graph, RED metrics, trace ↔ log links.

**Non-functional**
- Near-zero overhead, fail-open, async export.
- Freshness 60s; trace-by-id < 2s; 7-day retention.

**Out of scope:** waterfall UI rendering, continuous profiling.
`,
      `
~~~
Unsampled:  2M req/s × 40 spans          = 80M spans/s × 500 B = 40 GB/s  (impossible to keep)
Head 10%:   8M spans/s × 500 B           = 4 GB/s
Tail keeps ~10% of those + all errors/slow ≈ 1M spans/s stored
Stored/day: 1M × 86,400 × 500 B          = 43 TB/day raw
Compressed (zstd, ~5x)                   ≈ 8.6 TB/day
7 days                                    ≈ 60 TB (× RF 2-3 ≈ 150 TB)
~~~
**Indexes**: per trace ~10 index entries (service, operation, a few tags, duration bucket) × 25k traces/s (1M/40) × 100 B ≈ 2.5 MB/s ≈ 216 GB/day.

**RED metrics** from all spans: 3,000 services × ~30 operations × 10s buckets — tiny (~ GBs) compared to spans.

**Tail-sampling buffer**: 8M spans/s × 30s window × 500 B ≈ **120 GB** in memory across the tail-sampler fleet (e.g. 40 nodes × 3 GB).
`,
      `
- Services → local agent: 8M spans/s (after head sampling) via UDP/gRPC, batched (≈ 100 spans per batch) → 80k batches/s.
- Agents → collectors: aggregated per host, ~200k hosts × few batches/s.
- Collector tier: 4 GB/s; at ~100 MB/s per collector node → **40+ collectors**, deploy 60-80.
- Kafka: 4 GB/s with compression (~1 GB/s on wire) → ~**512 partitions**.
- Reads: ~200 queries/s; trace-by-id is ~70% (from logs/alert links), search ~30%.
- Writes dominate reads by ~10^5 : 1 → optimize the write path; reads can be a bit slower.
`,
      `
**Propagation (W3C Trace Context)**
~~~
traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01
             ver  trace_id (16 bytes)              parent span_id   flags (01 = sampled)
tracestate:  uber=p:0.1
Kafka message headers: same traceparent key
~~~
**Span export (SDK → agent)**: OTLP over gRPC/UDP, fire-and-forget, batch of spans.

**Collector API**
~~~http
POST /v1/traces   (OTLP protobuf)  → 202 Accepted

GET /api/traces/{trace_id}
→ 200 { "trace_id":"4bf9...", "spans":[ { "span_id":"00f0...", "parent":null, "service":"api-gw", "op":"POST /ride", "start":1735000000123456, "duration_us":842000, "tags":{"http.status":200}, "events":[...] }, ... ] }

GET /api/traces?service=pricing&operation=GetQuote&tags=http.status:500&min_duration=2s&start=-1h&limit=20
→ 200 { "traces":[ { "trace_id":"...", "root":"api-gw POST /ride", "duration_ms":2310, "span_count":57, "errors":2 } ], "next_cursor":"..." }

GET /api/dependencies?start=-24h          → service graph edges with call counts
GET /api/services/{svc}/operations/{op}/red?step=1m
PUT /api/sampling/{service}  { "head_rate": 0.05, "tail_rules":[{"if":"error"},{"if":"duration>slo"}] }
~~~
`,
      `
| Data | Store | Why |
|---|---|---|
| Spans by trace_id | **Cassandra** (wide row per trace_id) or object storage blocks (Tempo-style S3 + bloom filters) | Massive write throughput, TTL 7d, single-partition read for a trace |
| Search index | **Elasticsearch** (index per day) | Tag/duration/service queries |
| Transport + tail buffer | **Kafka** partitioned by trace_id | Durable, groups a trace's spans on one partition |
| Sampling config | **Postgres** + config push via agents | Small, versioned |
| RED metrics, dependency graph | TSDB / **Redis** for latest graph | Aggregates from 100% of spans |

**Cheaper variant**: store spans in S3 as compressed blocks with a per-block bloom filter on trace_id (Grafana Tempo approach) — 10x cheaper than Cassandra, trace-by-id via bloom lookups; search via a smaller tag index.
`,
      `
~~~sql
-- spans (Cassandra), TTL 7 days
PRIMARY KEY ((trace_id), span_id)
parent_span_id BLOB, service TEXT, operation TEXT, start_us BIGINT, duration_us BIGINT,
kind TINYINT, status TINYINT, tags MAP<TEXT,TEXT>, events BLOB (compressed)

-- trace summary (written by assembler)
trace_id PK, root_service, root_operation, start_us, duration_us, span_count, error_count, services SET<TEXT>

-- search index (Elasticsearch doc per trace, index traces-2026.12.24)
{ trace_id, start, duration_ms, services:[...], operations:[...], tags:{ "http.status":"500", "user_id":"u_123" }, error:true }

-- service_dependencies (daily + 1-minute)
PRIMARY KEY ((day), parent_service, child_service)  call_count, error_count, p99_us

-- sampling_policies (Postgres)
service TEXT PK, head_rate FLOAT, tail_rules JSONB, updated_at
~~~
Indexing one **document per trace** (not per span) cuts index volume ~40x.
`,
      `
1. **SDK** (OpenTelemetry) in each service: creates spans, injects/extracts traceparent, makes the **head sampling** decision at the root (e.g. 10%, per-service configurable), and exports spans asynchronously to the local **Agent** (sidecar/daemonset) via UDP/gRPC. Bounded in-memory queue; drop on overflow.
2. **Agent**: batches, compresses, adds host tags, sends to **Collectors** through a load balancer.
3. **Collectors**: validate, normalize, compute **RED metrics + dependency edges from all spans** (before tail sampling), then produce spans to **Kafka (spans)** partitioned by **trace_id**.
4. **Tail Sampler** workers consume Kafka; buffer spans per trace for 30s after last span; decide keep/drop (keep if error, duration > SLO, rare operation, debug flag, or random 10%).
5. **Trace Writer** writes kept spans to the **span store (Cassandra/S3)**, a trace summary, and a search document to **Elasticsearch**.
6. **Query Service**: trace-by-id → span store; search → Elasticsearch → trace ids → summaries.
7. **Dependency/RED aggregator** writes the service graph and metrics to TSDB/Redis.
`,
      `
- **Query cache (Redis)**: recently opened traces (incident links are shared to many engineers) — cache the assembled trace JSON for 10 min.
- **Sampling config cache** in agents (refreshed every 60s); SDKs ask the agent, not a central service.
- **Tail sampler** is effectively an in-memory cache of in-flight traces (LRU with 30s idle eviction).
- **Bloom filters** per storage block (S3 variant) cached in memory on query nodes for trace-by-id.
- Dependency graph for the last 24h cached and recomputed every minute.
`,
      `
- Agents → collectors via L4 **load balancer** (round robin); collectors are stateless.
- Collectors → tail samplers: **must** route by trace_id so all spans of a trace meet on one sampler — done by Kafka partitioning on hash(trace_id).
- Rebalancing a consumer group moves partitions → in-flight trace buffers on the old owner are flushed with "decide now" rule to avoid losing them.
- Query service is stateless behind its own LB; Elasticsearch searches fan out across index shards.
`,
      `
- **Kafka topic spans**: 512 partitions, key = trace_id, RF=3, retention 6h (just a buffer).
- Kafka absorbs bursts (2x traffic during incidents, which is exactly when tracing is most needed).
- Separate topic **kept-spans** after tail sampling, consumed by writers and the indexer independently.
- Async **Kafka messaging between services** also carries traceparent in message headers so producer → consumer spans link (span kind PRODUCER/CONSUMER; long gaps are fine).
`,
      `
- **Spans partitioned by trace_id** in Cassandra → a trace is one partition (fast reads); random 128-bit ids spread load evenly.
- **Search index time-partitioned** (daily indices), shards sized ~30-50 GB; drop whole indices at retention.
- Hot partitions are impossible by trace_id, but a single huge trace (100k spans from a batch job) is capped: SDK limits spans per trace (e.g. 10k), store the rest as a truncated marker.
- Tail samplers sharded by trace_id via Kafka partitions.
`,
      `
- Kafka RF=3; Cassandra RF=2 (traces are diagnostic data, losing a few is acceptable — lower cost) or RF=3 for critical environments.
- Elasticsearch: 1 replica.
- S3 variant: durable by default.
- Per-region pipelines; cross-region traces (rare) are stitched at query time by querying all regions for the trace_id.
`,
      `
Not applicable to span data (private, write-heavy).

- The tracing UI static assets (waterfall view JS) are served via **CDN**.
- **Edge/CDN tracing**: CDN or edge proxies can start the trace (generate traceparent) so time spent at the edge and in TLS termination is included — the CDN becomes the first span of the trace.
`,
      `
- Eventually consistent: a trace appears ~30-60s after completion (tail window + write + index).
- Spans for a trace may arrive late (async consumers minutes later) → late spans for an already-decided trace follow the decision kept in a small "decision cache" (trace_id → keep/drop, 10 min TTL).
- **Consistent sampling** across services: the head decision is in the traceparent flags; all downstream services obey it, so traces are complete instead of randomly partial.
- Clock skew: UI adjusts child spans that start before parent using client/server span pairs (server span must be inside client span).
`,
      `
- **Fail open**: if agent/collector is down, SDK drops spans silently and increments a dropped counter — production is never impacted.
- Collectors and samplers multi-AZ; Kafka as buffer during storage outages.
- Query path independent from ingest: queries still work for stored traces during ingest outage.
- Priority: under overload, collectors shed debug-level spans first, then random-sampled ones, keeping error traces.
`,
      `
- **Tail sampler crash**: in-flight traces on it are lost or incomplete; new owner replays from last committed Kafka offset (commit only after decision) → at-least-once, dedupe by (trace_id, span_id) on write.
- **Cassandra slow**: Kafka lag grows; writers back off; freshness degrades, no loss within 6h retention.
- **Runaway service** emitting 1M spans/s due to a loop: per-service rate limit at collectors; excess dropped and reported.
- **Bad sampling config** (100% for a huge service): config validation with max rate and gradual rollout.
`,
      `
- Each stage scales horizontally: agents per host, collectors stateless, Kafka partitions, samplers = partitions, Cassandra nodes, ES shards.
- **10x traffic**: lower head sampling (adaptive sampling targeting N traces/s per operation, so low-traffic operations are still covered), more Kafka partitions, move span storage to S3 blocks.
- **Adaptive sampling**: a controller watches per-operation traffic and pushes rates so each operation gets ~1 trace/s plus all errors.
`,
      `
- **Tail sampler memory** (120 GB in flight) — the most expensive part; reduce window, or keep only span summaries until decision.
- **Indexing** high-cardinality tags (user_id) → index only allow-listed tags; trace document per trace.
- **Huge traces** (fan-out to 10k spans) → span limits and truncation.
- **Collector CPU** for decoding/compressing → efficient protobuf, batching.
- Overhead in SDK: allocation per span; use sampling to skip span creation entirely for unsampled requests (only propagate context).
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Sampling | **Head-based** (decide at root) | **Tail-based** (decide after trace completes) | **Both**: head 10% cuts cost cheaply; tail keeps errors/slow among head-sampled, plus "always trace errors" via a late upgrade flag |
| Storage | Cassandra wide rows | S3 blocks + bloom filters | **S3 blocks** for cost at scale; Cassandra for simpler fast lookup |
| Index granularity | Per span | Per trace | **Per trace**: 40x smaller index |
| Metrics | From sampled traces | From 100% of spans at collector | **100% at collector**: accurate RED metrics |
| Transport | Sync HTTP from service | Async to local agent | **Async agent**: no latency impact, fail-open |
`,
    ),
    reference: {
      nodes: [
        { id: 'svc', label: 'Service with OpenTelemetry SDK', kind: 'client' },
        { id: 'agent', label: 'Local Agent (sidecar)', kind: 'worker' },
        { id: 'lb', label: 'Load Balancer', kind: 'loadbalancer' },
        { id: 'collector', label: 'Collector', kind: 'microservice' },
        { id: 'kafka', label: 'Kafka (spans by trace_id)', kind: 'kafka' },
        { id: 'tail', label: 'Tail Sampler', kind: 'worker' },
        { id: 'writer', label: 'Trace Writer', kind: 'worker' },
        { id: 'cass', label: 'Span Store (Cassandra)', kind: 'cassandra' },
        { id: 'es', label: 'Elasticsearch (trace search index)', kind: 'elasticsearch' },
        { id: 'red', label: 'RED / Dependency Aggregator', kind: 'monitoring' },
        { id: 'query', label: 'Query Service', kind: 'microservice' },
        { id: 'redis', label: 'Redis (trace cache)', kind: 'redis' },
        { id: 'pg', label: 'Postgres (sampling policies)', kind: 'postgres' },
      ],
      edges: [
        { from: 'svc', to: 'agent', label: 'OTLP async' },
        { from: 'agent', to: 'lb', label: 'batches' },
        { from: 'lb', to: 'collector', label: 'gRPC' },
        { from: 'collector', to: 'red', label: 'all spans' },
        { from: 'collector', to: 'kafka', label: 'key trace_id' },
        { from: 'kafka', to: 'tail', label: 'consume' },
        { from: 'tail', to: 'writer', label: 'kept traces' },
        { from: 'writer', to: 'cass', label: 'spans' },
        { from: 'writer', to: 'es', label: 'trace doc' },
        { from: 'query', to: 'cass', label: 'by trace_id' },
        { from: 'query', to: 'es', label: 'search' },
        { from: 'query', to: 'redis', label: 'cache' },
        { from: 'agent', to: 'pg', label: 'sampling config' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['span', 'trace_id', 'parent', 'search', 'dependency graph', 'retention'] },
      { dimension: 'API design', keywords: ['traceparent', 'w3c', '/api/traces', 'otlp', 'headers', 'sampled'] },
      { dimension: 'Database design', keywords: ['cassandra', 'partition', 'trace summary', 'elasticsearch', 'ttl', 'bloom filter'] },
      { dimension: 'Scalability', keywords: ['head', 'tail', 'sampling', 'kafka', 'collector', 'adaptive'] },
      { dimension: 'Fault tolerance', keywords: ['fail open', 'drop', 'async', 'buffer', 'replay', 'rate limit'] },
      { dimension: 'Trade-offs', keywords: ['head-based', 'tail-based', 'per trace', 'cost', 'red metrics', 'overhead'] },
      { dimension: 'Communication', keywords: ['out of scope', 'propagation', 'clock skew', 'trade-off', 'freshness'] },
    ],
    followUps: [
      'Explain head-based vs tail-based sampling. How do you keep every error trace if the head decision dropped it?',
      'How does context propagate through a Kafka message that is consumed 10 minutes later?',
      'How would you compute accurate p99 latency per endpoint if only 1% of traces are stored?',
      'A trace has 100,000 spans from a batch fan-out. What breaks?',
      'How do you link a log line and a metric spike to the relevant trace?',
      'How would you reduce storage cost 10x?',
    ],
    whatIf: [
      'A popular library upgrade stops forwarding traceparent headers, so traces break into fragments.',
      'During a major incident, span volume doubles and everyone opens traces at once.',
      'Legal requires removing user_id from all stored spans within 24 hours.',
      'A tail sampler node is OOM-killed every few minutes under load.',
      'Product wants 100% tracing for one critical payments flow.',
    ],
    next: ['metrics-logging-aggregation', 'cluster-health-monitoring'],
  },
  // ───────────────────────────────────────────── On-call escalation
  {
    slug: 'oncall-escalation',
    kind: 'HLD',
    title: 'Design an On-Call Escalation System',
    difficulty: 'Medium',
    tags: ['notifications', 'scheduling', 'reliability', 'workflow', 'deduplication'],
    companies: ['Uber'],
    summary: 'Design PagerDuty: route alerts to the right on-call engineer by schedule, escalate if unacknowledged, and never lose a page.',
    statement: `## Design an On-Call Escalation System (like PagerDuty / Opsgenie)

Monitoring systems fire **alerts**. The on-call system turns them into **incidents**, figures out **who is on call right now** for the affected service, **notifies** them (push, SMS, phone call, Slack, email) and, if nobody **acknowledges** within the configured time, **escalates** to the next level (secondary, then manager) — repeating until someone acks or the policy is exhausted.

Scale (company-wide):
- **4,000 services**, **1,500 teams**, **20,000 engineers** with rotations (weekly, follow-the-sun, overrides, holidays).
- Normal: ~**100 alerts/min**; during a large outage **50,000 alerts in 5 minutes** that should collapse into a handful of incidents.
- An alert must result in the first notification within **30 seconds**; escalation timers accurate to **±10 seconds**.

Features: alert ingestion API and integrations, **deduplication** and grouping, schedules and rotations with overrides, escalation policies (levels, timeouts, repeat), multi-channel notifications with retries and fallbacks, ack/resolve/reassign from phone or Slack, incident timeline and audit.

Focus on: the reliability of the notification path (this is the system of last resort), the durable **escalation timer** design, deduplication under alert storms, and schedule resolution.

**Out of scope:** the monitoring/alert rule engine itself, building SMS/voice carriers (use Twilio-like providers), and postmortem tooling.`,
    functional: [
      'Ingest alerts via API/integrations with a dedup_key; group into incidents per service',
      'Define schedules and rotations (layers, handoff time, time zones) and temporary overrides',
      'Escalation policies: ordered levels with targets (schedule, user, team) and timeouts, repeat N times',
      'Notify via push, SMS, voice call, Slack and email per user contact rules',
      'Acknowledge, resolve, snooze, reassign, escalate manually from app, SMS reply, call keypad or Slack',
      'Incident timeline with every notification attempt, ack and state change (audit)',
      'Maintenance windows and service dependencies to suppress downstream noise',
    ],
    nonFunctional: [
      'First notification within 30s of alert receipt (p99)',
      'Escalation timers fire within ±10s of due time, even across node failures',
      '99.99%+ availability for ingest and notify; zero lost pages (at-least-once delivery)',
      'Exactly-one incident per dedup_key while open, even with concurrent duplicate alerts',
      'Survive 50k alerts in 5 min with grouping, and carrier provider outages via fallback',
      'Multi-region active-passive or active-active: a region loss must not stop paging',
    ],
    clarifyingQuestions: [
      { q: 'Is duplicate notification acceptable?', a: 'Yes, a duplicate SMS is far better than a missed one. At-least-once with best-effort dedupe.' },
      { q: 'How are alerts deduplicated?', a: 'Sender supplies a dedup_key (e.g. rule id + labels). Same key while incident is open → appended to that incident, no new page.' },
      { q: 'What triggers escalation?', a: 'No acknowledgement within the level timeout (e.g. 5 min). An ack stops escalation; resolve closes the incident.' },
      { q: 'How complex are schedules?', a: 'Multiple layers (primary/secondary), rotations of N users with handoff at a local time, overrides for vacations, follow-the-sun across time zones.' },
      { q: 'Which channels and providers?', a: 'Mobile push (APNs/FCM), SMS and voice via two providers (Twilio, a backup), Slack, email.' },
      { q: 'Should the system notify if nobody is on call?', a: 'Yes: fall back to the team escalation contact and flag the gap as a configuration error.' },
    ],
    hints: [
      'Model the core entities first: alert, incident, service, escalation policy, schedule, user, notification attempt.',
      'Dedup under concurrency: two identical alerts arrive on two nodes at the same millisecond. What database primitive guarantees a single open incident?',
      'Escalation is a timer: "if not acked by T, go to level 2". How do you implement millions of durable timers that survive crashes (DB polling vs delay queue)?',
      'Who is on call right now? Schedules are rules, not rows. Resolve them on demand, or precompute the next N weeks of shifts?',
      'Notifications are side effects through unreliable providers. Use an outbox/queue with retries, provider fallback and per-attempt status callbacks.',
      'This is the system of last resort: think multi-region, independence from the infrastructure it alerts about, and storms (group 50k alerts, rate limit per user).',
    ],
    sections: sections(
      `
**Functional**
- Alert ingest (API, email, monitoring integrations) with dedup_key, severity, service, summary, details.
- Incident lifecycle: TRIGGERED → ACKNOWLEDGED → RESOLVED (+ reassign, snooze, manual escalate).
- Schedules (layers, rotations, overrides), escalation policies (levels, timeouts, repeats).
- Notification channels and per-user contact rules (push at 0 min, SMS at 2 min, call at 4 min).
- Timeline/audit; maintenance windows; dependency suppression.

**Non-functional**
- 30s to first notification; timers ±10s; zero lost pages; 99.99%+.
- Correct dedup under concurrency; storm handling.

**Out of scope:** alert rules, carrier implementation, postmortems.
`,
      `
- Alerts: normal 100/min ≈ 144k/day; storms 50k in 5 min. Alert payload ~2 KB → ~300 MB/day; keep 1 year ≈ 110 GB.
- Incidents: ~10k/day × 1 KB + timeline entries (≈ 20 per incident × 300 B) ≈ 70 MB/day.
- Notification attempts: ~10k incidents × ~3 attempts × 300 B → ~10 MB/day.
- Schedules/policies: 1,500 teams × few KB ≈ few MB; users 20k × 2 KB = 40 MB.
- Precomputed on-call shifts: 4,000 services × ~2 layers × 52 weeks × ~2 shifts/week ≈ 830k rows ≈ 100 MB.

**Conclusion:** data volume is tiny — one well-replicated relational cluster holds it all. The hard parts are **correctness, durability of timers, and availability**, not scale.
`,
      `
~~~
Alerts ingest     : avg ~2/s, storm 50,000 / 300 s ≈ 170/s (design for 1,000/s)
Incidents created : storm collapses to ~50-500 via dedup + grouping
Notifications     : per incident ~1-5 sends; storm: 500 incidents × 5 = 2,500 sends in minutes
Timers            : open incidents × levels: ~1k concurrent normally, ~10k in storm
Acks/API reads    : mobile app + Slack ~50 req/s; schedule views ~100 req/s
~~~
Provider throughput: SMS providers allow ~100-1,000 msg/s per account → use multiple accounts/providers and **per-user rate limits** (e.g. max 1 SMS/min per user, digest the rest) so a storm does not spam one engineer with 500 texts.
`,
      `
~~~http
POST /v1/alerts
Authorization: Token <integration-key>          (identifies the service)
{ "dedup_key":"cpu-high:db-17", "severity":"critical", "summary":"CPU > 95% on db-17",
  "source":"prometheus", "details":{...}, "event_action":"trigger" | "resolve" }
→ 202 { "incident_id":"INC-88213", "status":"triggered" | "appended" }

POST /v1/incidents/{id}/acknowledge   { "user_id":"u_42", "via":"push" }   → 200  (idempotent)
POST /v1/incidents/{id}/resolve
POST /v1/incidents/{id}/reassign      { "to":"user|policy", "id":"..." }
POST /v1/incidents/{id}/escalate      { "level": 2 }
GET  /v1/incidents?service=...&status=triggered,acknowledged

GET  /v1/oncall?service=payments&at=2026-12-24T03:00Z  → [{ "level":1, "user":"u_42", "until":"..." }]
PUT  /v1/schedules/{id}               { "layers":[{ "users":["u1","u2","u3"], "rotation":"weekly", "handoff":"Mon 10:00 America/Los_Angeles" }] }
POST /v1/schedules/{id}/overrides     { "user":"u7", "start":"...", "end":"..." }
PUT  /v1/escalation_policies/{id}     { "levels":[{ "targets":["schedule:pay-primary"], "timeout_min":5 }, { "targets":["schedule:pay-secondary"], "timeout_min":10 }, { "targets":["user:mgr_9"] }], "repeat":2 }

# provider callbacks
POST /v1/callbacks/twilio/status   (delivered / failed / no-answer)
POST /v1/callbacks/twilio/sms      (reply "4" = ack)
~~~
`,
      `
| Data | Store | Why |
|---|---|---|
| Incidents, alerts, policies, schedules, users | **Postgres** (multi-AZ, sync replica; cross-region replica) | Strong consistency, transactions, unique constraints for dedup, small data |
| Escalation timers | Postgres **timers table** polled with SKIP LOCKED (or a delay queue: SQS delay / Redis sorted set) | Durable, survives crashes |
| Notification jobs | **Queue** (SQS/RabbitMQ) or Kafka with outbox | Retries, DLQ, decoupled send workers |
| On-call resolution cache | **Redis** | Fast "who is on call" for every alert |
| Timeline / audit | Postgres partitioned by month (or Cassandra if huge) | Append-only |

A KV store would make the dedup constraint and multi-row incident transitions harder; volumes are small enough that Postgres is the boring right answer.
`,
      `
~~~sql
services(service_id PK, team_id, escalation_policy_id, integration_key UNIQUE)
escalation_policies(policy_id PK, repeat_count INT)
escalation_levels(policy_id, level INT, timeout_s INT, targets JSONB, PRIMARY KEY(policy_id, level))
schedules(schedule_id PK, tz TEXT)  schedule_layers(schedule_id, layer INT, users UUID[], rotation_len_s INT, handoff_at TIMESTAMPTZ)
overrides(schedule_id, user_id, starts_at, ends_at)
shifts(schedule_id, starts_at, ends_at, user_id)        -- precomputed 8 weeks ahead

incidents(incident_id PK, service_id, dedup_key, status, severity, current_level INT, loop INT,
          created_at, acked_by, acked_at, resolved_at, version INT)
-- only one OPEN incident per (service, dedup_key):
CREATE UNIQUE INDEX one_open ON incidents(service_id, dedup_key) WHERE status <> 'resolved';

alerts(alert_id PK, incident_id FK, payload JSONB, received_at)
escalation_timers(incident_id, level INT, due_at TIMESTAMPTZ, state TEXT, PRIMARY KEY(incident_id, level))
notifications(notif_id PK, incident_id, user_id, channel, provider, status, attempt INT, created_at, provider_msg_id)
timeline(incident_id, ts, actor, event, details JSONB)
~~~
The **partial unique index** is the dedup guarantee: concurrent duplicate alerts → one INSERT wins, the other gets a conflict and appends (INSERT ... ON CONFLICT DO UPDATE).
`,
      `
1. **Alert API** (behind load balancer, multi-region) authenticates the integration key, writes the alert and upserts the incident in one transaction (dedup via unique index). New incident → write first escalation step + an **outbox** row.
2. **Escalation Engine**: computes level-1 targets by asking the **Schedule Service** "who is on call for policy level 1 now" (precomputed shifts + overrides, cached in Redis). Creates notification jobs per user per contact rule (push now, SMS +2 min, call +4 min) and a **timer** for level timeout.
3. **Timer Service**: polls escalation_timers WHERE due_at <= now() AND state='pending' FOR UPDATE SKIP LOCKED every second; for each, checks incident still TRIGGERED (not acked) → escalates to next level (or repeats), else cancels.
4. **Notification Queue** → **Notification Workers** per channel call APNs/FCM, Twilio (SMS/voice), Slack, email; record attempts; on failure retry with backoff and **fail over to a backup provider**.
5. **Ack paths**: mobile app API, SMS reply webhook, voice keypad, Slack button → Incident API → status ACKNOWLEDGED (compare-and-set on version), cancel pending timers and queued notifications.
6. **Storm Grouping**: alerts within a window for the same service / correlated root (dependency map) attach to one incident; downstream services in maintenance or depending on a failed service are suppressed.
`,
      `
- **On-call cache (Redis)**: key oncall:{schedule_id} → current user + until timestamp; invalidated on schedule/override change; TTL until next handoff. Every alert needs this lookup, so it must be fast — but the source of truth is the precomputed shifts table, used on cache miss.
- **Policy cache** in the escalation engine (policies change rarely), invalidated by change events.
- **User contact rules** cached per user.
- Never cache incident status for decisions: timers re-read the row with a lock before escalating.
`,
      `
- Global DNS/anycast → regional **load balancers** → stateless Alert API and Incident API instances.
- Timer Service instances all poll the same table with SKIP LOCKED → natural load balancing and no double-processing.
- Notification workers are competing consumers on per-channel queues; voice workers are a separate pool because calls are slow (30-60s).
- Integrations that send storms are **rate limited per integration key** with 202 + append semantics, not rejections (never drop an alert).
`,
      `
- **Transactional outbox**: incident changes and outbox rows are written in the same DB transaction; a relay publishes them to the notification queue → no "incident created but nobody paged" gap.
- Queues per channel (push, sms, voice, slack, email) with retry (exponential backoff, max 5 attempts) and **DLQ** that itself pages the platform team.
- **Delay queue alternative** for timers: SQS with delay / Redis ZSET (score = due_at) — faster than polling, but the DB table remains the source of truth and is reconciled.
- Messages carry notif_id for idempotency; provider_msg_id recorded to correlate callbacks.
`,
      `
Data is small, so **no sharding needed** initially — a single Postgres primary handles thousands of writes/s.

If it grows (multi-tenant SaaS like PagerDuty with 100k+ customer accounts):
- Shard by **account_id / tenant** — every entity (services, schedules, incidents) belongs to one account, so no cross-shard transactions.
- Timer table and queues shard along the same key.
- Large tenants can get dedicated shards (cell-based architecture), which also limits blast radius.
`,
      `
- Postgres: primary + **synchronous standby** in another AZ (no committed incident lost on failover), async replica in a second region.
- Redis cache: replicated but rebuildable from Postgres.
- Queues: replicated (SQS is multi-AZ; RabbitMQ quorum queues).
- **Cross-region**: active-passive with automated failover in < 1 min; or active-active cells per tenant with home region and a warm standby region. Ingest endpoints in both regions accept alerts and forward to the home region; if the home region is down, the standby promotes.
`,
      `
CDN is not on the paging path — every alert and ack is dynamic and must reach origin.

- The web app/dashboard static assets and the mobile app's assets go through a **CDN**.
- Status pages (public "is the service up?") built on incident data are cached at the CDN with short TTL (30s) to survive traffic spikes during an outage — exactly when everyone refreshes them.
`,
      `
- **Strong consistency** for incident state (single primary, row versioning). Ack vs escalate race: the timer locks the incident row; if status is ACKNOWLEDGED it cancels; if the ack commits first, the timer sees it. Compare-and-set on version prevents lost updates.
- Notifications are **at-least-once**: a crash after sending SMS but before marking it sent re-sends → acceptable (duplicate page beats missed page).
- Dedup: guaranteed by the partial unique index while open.
- Schedule changes are effective immediately for new escalations; already-sent notifications are not revoked.
`,
      `
- Target 99.99%+ — the on-call system must be up when everything else is down. Hence **independence**: run in a different cloud/region than production, own DNS, minimal dependencies (no shared auth service, no shared Kafka).
- Multiple notification providers per channel; multiple channels per user (if push fails, SMS; if SMS fails, voice).
- **Heartbeat monitoring of the on-call system itself** from an external provider (if our own Alert API is down, an external canary pages the platform team via a separate path).
- Degraded mode: if Schedule Service is down, use the last cached on-call snapshot (exported every minute to object storage).
`,
      `
- **Timer node dies mid-escalation**: timers are rows; another node's SKIP LOCKED poll picks them up next second. A timer is marked done in the same transaction that enqueues the escalation notifications (outbox) → no lost or double escalation.
- **SMS provider outage**: worker sees errors/timeouts → circuit breaker opens → route to backup provider; voice falls back similarly.
- **Push not delivered** (phone offline): contact rules escalate channel after 2 min to SMS, then call.
- **Nobody on call** (gap in schedule): notify team fallback contact and flag config error.
- **Alert storm**: grouping + per-user notification rate limit (bundle: "37 new alerts on payments").
- **Duplicate alert after resolve**: creates a new incident (unique index applies only to open incidents).
`,
      `
- Stateless APIs and workers scale horizontally; Postgres vertical + read replicas suffice for one company.
- Timers: polling at 1s with an index on (state, due_at) handles 100k+ pending timers; beyond that use a hierarchical timing wheel or delay queue in front.
- For SaaS scale, cell-based architecture: each cell = full stack for a set of tenants; add cells to grow.
- Voice/SMS capacity scales by adding provider accounts and numbers.
`,
      `
- **Schedule resolution** with complex layers/overrides is CPU-heavy if computed per alert → precompute shifts 8 weeks ahead, recompute on change, cache current on-call.
- **Provider rate limits** during storms → multiple accounts, per-user throttling and digests.
- **Single Postgres primary** is the write bottleneck and SPOF → sync standby + fast failover; small writes only.
- **Voice calls** are slow (30-60s each) → separate worker pool so they do not block push/SMS.
- **Hot incident** receiving 10k appended alerts → batch appends, store counts not every payload.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Delivery semantics | Exactly-once | At-least-once | **At-least-once**: a duplicate page is acceptable, a missed page is not |
| Timers | DB polling (SKIP LOCKED) | Delay queue / timing wheel | **DB polling** at this scale: simple, durable, transactional with incident state |
| Store | Postgres | Cassandra/DynamoDB | **Postgres**: small data, needs unique constraints and transactions |
| Schedules | Compute on demand | Precompute shifts | **Precompute + cache**, recompute on change |
| Regions | Active-active | Active-passive | Active-passive per tenant cell: simpler consistency, < 1 min failover |
| Storm | Page every alert | Group + rate limit | **Group** with dependency-aware suppression |
`,
    ),
    reference: {
      nodes: [
        { id: 'mon', label: 'Monitoring / Alert Sources', kind: 'monitoring' },
        { id: 'lb', label: 'Load Balancer (multi-region)', kind: 'loadbalancer' },
        { id: 'alertapi', label: 'Alert API', kind: 'microservice' },
        { id: 'pg', label: 'Postgres (incidents, policies, timers)', kind: 'postgres' },
        { id: 'esc', label: 'Escalation Engine', kind: 'microservice' },
        { id: 'sched', label: 'Schedule Service', kind: 'microservice' },
        { id: 'redis', label: 'Redis (on-call cache)', kind: 'redis' },
        { id: 'timer', label: 'Timer Service (SKIP LOCKED poller)', kind: 'worker' },
        { id: 'queue', label: 'Notification Queue (per channel)', kind: 'queue' },
        { id: 'notif', label: 'Notification Workers', kind: 'notification' },
        { id: 'providers', label: 'Providers (APNs/FCM, Twilio, Slack)', kind: 'external' },
        { id: 'app', label: 'On-call Mobile App / Slack', kind: 'client' },
        { id: 'incapi', label: 'Incident API (ack/resolve)', kind: 'microservice' },
      ],
      edges: [
        { from: 'mon', to: 'lb', label: 'POST /v1/alerts' },
        { from: 'lb', to: 'alertapi', label: 'HTTPS' },
        { from: 'alertapi', to: 'pg', label: 'upsert incident + outbox' },
        { from: 'pg', to: 'esc', label: 'outbox relay' },
        { from: 'esc', to: 'sched', label: 'who is on call' },
        { from: 'sched', to: 'redis', label: 'cache' },
        { from: 'esc', to: 'queue', label: 'enqueue notify' },
        { from: 'timer', to: 'pg', label: 'poll due timers' },
        { from: 'timer', to: 'esc', label: 'escalate' },
        { from: 'queue', to: 'notif', label: 'consume' },
        { from: 'notif', to: 'providers', label: 'send / fallback' },
        { from: 'providers', to: 'app', label: 'push/SMS/call' },
        { from: 'app', to: 'incapi', label: 'acknowledge' },
        { from: 'incapi', to: 'pg', label: 'CAS status' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['schedule', 'rotation', 'override', 'escalation policy', 'acknowledge', 'timeline'] },
      { dimension: 'API design', keywords: ['post /v1/alerts', 'dedup_key', '/acknowledge', '/v1/oncall', 'callback', 'idempotent'] },
      { dimension: 'Database design', keywords: ['postgres', 'unique index', 'incidents', 'escalation_timers', 'shifts', 'on conflict'] },
      { dimension: 'Scalability', keywords: ['storm', 'group', 'rate limit', 'cell', 'precompute', 'stateless'] },
      { dimension: 'Fault tolerance', keywords: ['outbox', 'retry', 'fallback', 'provider', 'skip locked', 'synchronous standby'] },
      { dimension: 'Concurrency', keywords: ['race', 'compare-and-set', 'version', 'lock', 'for update'] },
      { dimension: 'Trade-offs', keywords: ['at-least-once', 'duplicate', 'polling', 'delay queue', 'active-passive'] },
      { dimension: 'Communication', keywords: ['out of scope', 'last resort', 'independence', 'trade-off', 'zero lost'] },
    ],
    followUps: [
      'An engineer acks at the exact second the level-1 timer fires. Walk through the race and how you resolve it.',
      'How do you implement durable escalation timers that survive a node crash? Compare DB polling with a delay queue.',
      'Twilio is down globally. What happens to a critical page?',
      'How do you represent a follow-the-sun schedule with overrides, and answer "who is on call at 03:00 UTC Tuesday"?',
      '50,000 alerts arrive in 5 minutes because a core database failed. What does the on-call engineer see?',
      'How do you make sure the on-call system is not taken down by the same outage it is alerting about?',
    ],
    whatIf: [
      'The primary region hosting the incidents database goes down during a company-wide outage.',
      'A misconfigured integration sends the same alert with a random dedup_key 1,000 times per second.',
      'A daylight-saving-time change shifts a rotation handoff by one hour.',
      'An engineer leaves the company but is still on three schedules.',
      'Product wants AI-based grouping of related alerts across services.',
    ],
    next: ['cluster-health-monitoring', 'hld-notification-service'],
  },
  // ───────────────────────────────────────────── Google Analytics
  {
    slug: 'google-analytics',
    kind: 'HLD',
    title: 'Design Google Analytics - User Analytics Dashboard and Pipeline',
    difficulty: 'Hard',
    tags: ['analytics', 'stream-processing', 'olap', 'batch-processing', 'data-pipeline'],
    companies: ['Microsoft', 'Facebook', 'Qualtrics', 'Google'],
    summary: 'Collect billions of page views and events from millions of websites, sessionize them, and power real-time and historical dashboards with slice-and-dice queries.',
    statement: `## Design Google Analytics: User Analytics Dashboard and Pipeline

Website owners embed a small JavaScript tag (or a mobile SDK). It sends **events** — page views, clicks, custom events (\`add_to_cart\`, \`purchase\` with value), plus context (URL, referrer, UTM campaign, device, browser, country). Owners log into a dashboard to see:
- **Real-time**: active users right now, top pages in the last 30 minutes.
- **Reports**: users, sessions, bounce rate, avg session duration, conversions, by date range and any dimension (country, device, source/medium, landing page), with filters and comparisons.
- **Funnels** (step 1 → step 2 → purchase) and **unique user** counts over arbitrary ranges.

Scale:
- **10M tracked properties (websites)**, very skewed: top 1% generate 80% of traffic.
- **500k events/s average, 1.5M/s peak**, ~1 KB each → ~40B events/day.
- Real-time panel freshness **< 10s**; standard reports **< 3s** over 90 days; data retained **14 months** (raw) and aggregated forever.

Focus on: the collection endpoint (high-QPS, cheap, never blocking pages), the streaming and batch pipeline (Lambda/Kappa), **sessionization**, the OLAP storage layout and pre-aggregation, approximate unique counts, and multi-tenant isolation.

**Out of scope:** ad attribution modeling, ML insights, the tag manager product, and billing.`,
    functional: [
      'Tracking JS/SDK sends page_view and custom events with context; supports batching and offline queue (mobile)',
      'Collection endpoint accepts events, enriches (geo-IP, user-agent, bot filtering) and never blocks the page',
      'Sessionization: group events of a client into sessions (30 min inactivity, midnight and campaign change split)',
      'Real-time dashboard: active users last 5/30 minutes, top pages, top sources',
      'Reports by date range with dimensions, filters, metrics (users, sessions, bounce rate, conversions, revenue)',
      'Funnel and unique-users queries over arbitrary ranges',
      'Per-property configuration: goals, filters (exclude internal IPs), data retention, user deletion (GDPR)',
    ],
    nonFunctional: [
      'Collection: 1.5M events/s peak, p99 < 50ms, 99.99% available (data loss = lost revenue insight)',
      'Real-time freshness < 10s; daily reports final within 4h after day end',
      'Report queries < 3s p95 for 90-day ranges on large properties',
      'Unique counts within ~1-2% error are acceptable',
      'Multi-tenant isolation: one huge property cannot slow others',
      'Privacy: IP anonymization, consent mode, GDPR delete within 30 days',
    ],
    clarifyingQuestions: [
      { q: 'How is a user identified?', a: 'A first-party cookie client_id (random UUID, 2 years); optionally a logged-in user_id supplied by the site.' },
      { q: 'Do reports need exact numbers?', a: 'Totals (pageviews) should be exact; unique users and very large ranges may be approximate (HyperLogLog) and sampled for ad-hoc queries on huge properties.' },
      { q: 'How fresh must standard reports be?', a: 'Intra-day data within minutes is nice; final numbers after daily batch reprocessing (late events, bot filtering) are acceptable within hours.' },
      { q: 'Can site owners define custom dimensions?', a: 'Yes, up to 50 custom dimensions per property, plus event parameters.' },
      { q: 'What about ad blockers and bots?', a: 'Filter known bots via user-agent lists and behavior; ad-blocked traffic is simply not collected.' },
      { q: 'Time zones?', a: 'Each property has a reporting time zone; day boundaries for reports use it.' },
    ],
    hints: [
      'Start with collection: what is the cheapest possible request (GET pixel vs POST beacon), and what must the edge do before returning?',
      'Put a durable log between collection and processing. How do you partition it to make sessionization easy?',
      'Sessionization is a stateful stream problem keyed by (property, client_id) with a 30-minute inactivity gap. What windowing does that map to?',
      'Real-time vs historical: do you use one streaming path (Kappa) or streaming + nightly batch recompute (Lambda)? What does batch fix?',
      'Reports are group-by over dimensions. Which columnar OLAP store fits, and what pre-aggregated cubes/rollups do you materialize per day?',
      'Unique users over arbitrary ranges cannot be summed. Which mergeable sketch solves it? How do you isolate a giant property from small ones?',
    ],
    sections: sections(
      `
**Functional**
- Track: page_view, custom events, ecommerce events with value; context (url, referrer, utm, device, geo).
- Process: enrich, filter bots, sessionize, attribute traffic source.
- Serve: real-time (active users), standard reports (dimensions × metrics × date range), funnels, uniques.
- Configure: goals, filters, custom dimensions, retention, GDPR deletion.

**Non-functional**
- Ingest 1.5M events/s peak, write-heavy; collection never impacts the website.
- Real-time < 10s; reports < 3s; approximate uniques OK.
- Multi-tenant, skewed (top 1% = 80% of traffic).

**Out of scope:** attribution models, ML insights, billing.
`,
      `
~~~
Events/day     = 500k/s × 86,400        ≈ 43B events/day
Raw size       = 1 KB                    → 43 TB/day raw JSON
Columnar (Parquet/ORC, ~10x compression) → ~4.3 TB/day
14 months      ≈ 425 days × 4.3 TB       ≈ 1.8 PB (S3 / data lake, RF from S3 itself)
~~~
**Aggregates**: per property per day per dimension combination. Typical property: ~50 dimension values × 10 common report cubes ≈ small; heavy properties produce large cubes. Estimate ~5% of raw → **~200 GB/day** in the OLAP store (ClickHouse/Druid), ~80 TB for 14 months hot, older aggregates to cold tier.

**Real-time state**: active clients in last 30 min: ~50M concurrent clients × 100 B ≈ **5 GB** in stream state / Redis.

**Session state** for sessionization: ~50M open sessions × 200 B ≈ 10 GB across stream workers (RocksDB state backend).
`,
      `
~~~
Collection   : 500k req/s avg, 1.5M peak (one event per request; batching on mobile ~5/request)
Ingress      : 1.5M × 1 KB ≈ 1.5 GB/s peak
Kafka        : 1.5 GB/s → ~1,000 partitions at ~2 MB/s each with headroom
Dashboards   : ~5M daily active owners, ~2k report queries/s peak, real-time panel polling every 5s for ~200k open tabs = 40k req/s (served from a cache)
~~~
Collection runs at the edge in ~30 regions → 50k req/s per region average; each collector node (Go/Nginx-level) handles ~20k req/s → ~100+ nodes globally (×2 for headroom).

Query side is modest in QPS but **heavy per query** (scans), so cost comes from scan size, not request count.
`,
      `
**Collection (tracking)**
~~~http
POST https://collect.analytics.example/g/collect?v=2&tid=G-ABC123
Content-Type: text/plain   (navigator.sendBeacon, survives page unload)
en=page_view&cid=1234.5678&sid=1735000000&dl=https%3A%2F%2Fshop.com%2Fp%2F9&dr=google.com&ul=en-us&sr=1920x1080&_et=1532
→ 204 No Content   (always, even on validation errors, so pages never retry-storm)

GET /g/collect?...  → 1x1 GIF fallback for old browsers
POST /mp/collect    (server-side Measurement Protocol, API secret, JSON batch up to 25 events)
~~~
**Reporting**
~~~http
POST /v1/properties/{pid}/reports:run
{ "dateRanges":[{"start":"2026-11-01","end":"2026-11-30"}],
  "dimensions":["country","deviceCategory"], "metrics":["activeUsers","sessions","bounceRate","conversions"],
  "dimensionFilter":{"field":"sessionSource","in":["google","bing"]}, "orderBy":"-sessions", "limit":100 }
→ 200 { "rows":[{"dims":["US","mobile"],"metrics":[123456, 150222, 0.41, 3021]}], "sampled": false, "dataFreshness":"intraday" }

GET  /v1/properties/{pid}/realtime?metrics=activeUsers&dimensions=pagePath&minutes=30
POST /v1/properties/{pid}/funnels:run  { "steps":[{"event":"view_item"},{"event":"add_to_cart"},{"event":"purchase"}], "window":"1d" }
DELETE /v1/properties/{pid}/users/{client_id}    (GDPR deletion request)
~~~
`,
      `
| Data | Store | Why |
|---|---|---|
| Raw event log | **Kafka** (3 days) → **S3** Parquet data lake (14 months) | Durable, replayable, cheap; source of truth for batch recompute |
| Pre-aggregated reports + recent detailed events | **ClickHouse** (or Druid/Pinot) | Columnar, vectorized group-by, fast scans, rollups, HLL states |
| Real-time counters | **Redis** (or Pinot real-time table) | Sliding-window active users, top pages, sub-second reads |
| Property config, users, goals | **Postgres** | Relational, small, transactional |
| Report query cache | **Redis** | Repeated dashboard loads |

Why not Bigtable/Cassandra for reports? Reports are ad-hoc group-bys over many dimensions — columnar OLAP wins by 10-100x on scans.
`,
      `
~~~sql
-- raw/enriched events (Parquet on S3, partitioned by dt and property bucket)
event_ts, property_id, client_id, user_id, session_id, event_name, page_path, page_title,
referrer, source, medium, campaign, country, region, city, device_category, browser, os,
event_params MAP<STRING,STRING>, value DOUBLE, is_bot BOOL

-- ClickHouse: sessions table (one row per session)
ENGINE = MergeTree PARTITION BY toYYYYMM(date) ORDER BY (property_id, date, session_id)
property_id, date, session_id, client_id, start_ts, duration_s, pageviews, is_bounce, landing_page,
source, medium, campaign, country, device_category, conversions, revenue

-- ClickHouse: daily rollup (AggregatingMergeTree)
ORDER BY (property_id, date, country, device_category, source, medium)
sessions SimpleAggregateFunction(sum), pageviews sum, bounces sum, conversions sum, revenue sum,
users AggregateFunction(uniqHLL12, client_id)      -- mergeable HLL sketch

-- Redis real-time
ZADD rt:{pid}:active <last_seen_ts> <client_id>   (ZREMRANGEBYSCORE older than 30 min, ZCARD = active users)
HINCRBY rt:{pid}:pages:{minute} <page_path> 1
~~~
ORDER BY (property_id, date, ...) clusters each tenant's data together, so a report reads only its own contiguous parts.
`,
      `
1. **Tracking tag** → **Edge Collector** (anycast, ~30 PoPs): validate tid, anonymize IP (drop last octet after geo lookup), parse UA, attach server timestamp, return 204 immediately, append to **Kafka (raw-events)** keyed by (property_id, client_id).
2. **Stream processor (Flink)**:
   - Bot filtering, geo/device enrichment, property filters (exclude internal IP).
   - **Sessionization** with keyed **session windows** (gap 30 min) per (property, client_id); emits session updates and closed sessions.
   - Real-time aggregates → **Redis** (active users, top pages per minute).
   - Writes enriched events to S3 (Parquet, hourly files) and streaming inserts into **ClickHouse** intraday tables.
3. **Batch (Spark), nightly per property time zone**: recompute the finished day from S3 — late events (mobile offline up to 72h), final bot filtering, attribution — and **replace** that day's partition in ClickHouse rollups (Lambda architecture: stream for speed, batch for correctness).
4. **Query Service**: authorizes the user for the property, chooses table (rollup if dimensions are covered, else sessions/events table, else sampled), caches results, enforces per-tenant query quotas.
5. **Dashboard** (SPA via CDN) calls Query Service and the Real-time API.
`,
      `
- **Report result cache (Redis)**: key = hash(property, normalized report spec, date range); TTL 1h for finished days (immutable after batch), 1-5 min when the range includes today.
- **Real-time** panel: Redis is the cache — counters updated by the stream, read by 40k polls/s.
- **Pre-aggregated rollups** are a form of caching computation: most dashboards (users by country/device/source per day) hit an AggregatingMergeTree rollup instead of scanning sessions.
- Property config cached at collectors (tid → valid, filters, consent settings) with 5 min refresh.
- Tracking JS (gtag.js) cached on the CDN for hours.
`,
      `
- **Anycast + GeoDNS** route tracking requests to the nearest PoP; L4 load balancers spread to collector nodes; collectors are stateless.
- Kafka partitioning by hash(property_id, client_id) spreads load and keeps a client's events together for sessionization; huge properties naturally span many partitions because client_ids differ.
- Query Service: least-loaded routing; ClickHouse distributed tables fan out to shards.
- **Tenant fairness**: separate query pools/priorities for large properties so a heavy 1-year funnel cannot starve small customers.
`,
      `
- **Kafka raw-events**: ~1,000 partitions, RF=3, 72h retention (lets us replay after a Flink bug).
- **Kafka enriched-events / sessions** topics feed ClickHouse inserters, S3 writers and real-time aggregators as independent consumer groups.
- Collectors buffer to local disk if Kafka is unreachable (minutes), then replay — tracking calls still return 204.
- Batch jobs triggered by a workflow scheduler (Airflow) per property time zone after day close + late-data grace period.
`,
      `
- **ClickHouse sharded by property_id** (hash) with replication; within a shard, ordered by (property_id, date). A small property lives on one shard; a giant property is **sub-sharded** by hash(client_id) across multiple shards so its queries parallelize.
- S3 lake partitioned by dt / property_bucket for pruning in batch jobs.
- Redis real-time keys sharded by property_id across a Redis Cluster.
- Kafka partitioned by (property_id, client_id) — not by property alone, which would create hot partitions for top sites.
`,
      `
- Kafka RF=3 across AZs; ClickHouse each shard 2 replicas (ReplicatedMergeTree via Keeper).
- S3: durable, versioned; lake is the source of truth — any OLAP table can be rebuilt from it.
- Postgres config: primary + sync standby.
- Collection is multi-region; each region writes to its local Kafka, and MirrorMaker replicates to the processing region(s).
`,
      `
- **gtag.js / SDK** delivered via **CDN** with long cache (versioned URL) — every page load on 10M sites fetches it.
- Collection endpoint runs **at the edge** (CDN PoPs / edge compute) so the beacon round trip is short and the edge terminates TLS close to users.
- Dashboard SPA static assets from CDN.
- Report data itself is private per tenant and not CDN-cached.
`,
      `
- **Eventual consistency** throughout: real-time numbers (< 10s) are approximations; intraday reports update every few minutes; final numbers after nightly batch can differ slightly (late events, bots) — the UI marks data as "intraday" vs "final".
- **At-least-once** event delivery (beacon retries, Kafka replay) → dedupe by event_id (client-generated random id + client_id) within a 24h window in Flink.
- **Unique users** via HyperLogLog (~1.6% error with uniqHLL12) — mergeable across days and dimensions, unlike exact counts.
- **Sampling** for ad-hoc queries over huge properties: read a hash(client_id) % N subset, and label the report as sampled.
`,
      `
- Collection is the priority: 99.99% — even if processing is down, events are captured to Kafka/local disk.
- Reporting can degrade: serve cached/final data, mark intraday as delayed.
- Multi-region collection; anycast routes around a failed PoP.
- Bulkheads: real-time, reporting and batch use separate resources so a batch backlog does not stall the real-time panel.
`,
      `
- **Collector crash**: stateless; client beacons lost only for in-flight requests (sendBeacon has no retry, so a tiny loss is accepted).
- **Flink failure**: restore from checkpoint (session state in RocksDB); replay Kafka; idempotent ClickHouse inserts via dedup tokens / ReplacingMergeTree.
- **Bad enrichment deploy** (wrong geo): rerun batch for affected days from S3 and swap partitions — the Lambda batch path is the correction mechanism.
- **ClickHouse shard down**: replica serves; inserts queue in Kafka.
- **Traffic spike** (Black Friday, 3x): Kafka absorbs; autoscale collectors at the edge.
`,
      `
- Collection scales with edge PoPs and stateless nodes; Kafka with partitions; Flink with parallelism.
- OLAP scales by adding shards; heavy tenants get sub-sharding and dedicated pools.
- **10x data**: lean harder on rollups (most queries hit cubes), tiered storage (hot SSD for 3 months, S3-backed cold parts), and sampling for ad-hoc analysis.
- Batch scales on ephemeral Spark clusters per time-zone wave.
`,
      `
- **Sessionization state** for 50M open sessions — RocksDB-backed state, incremental checkpoints.
- **Hot properties** (top 1%) → sub-sharding, separate query pools, pre-aggregations tailored to their common reports.
- **High-cardinality dimensions** (page_path with 10M URLs) → top-N truncation ("(other)") in rollups, full detail only in raw tables.
- **Late mobile events** up to 72h → allowed lateness in stream + batch recompute.
- **GDPR deletes** in immutable columnar files → batch rewrite of partitions (weekly), with lookups filtered in the meantime via a deleted-ids table.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Pipeline | **Kappa** (stream only) | **Lambda** (stream + batch recompute) | **Lambda**: stream for real-time, batch from S3 for final, correct numbers and easy backfills |
| Storage for reports | Pre-computed cubes only | Raw columnar scans | **Both**: rollups for common reports, ClickHouse scans for ad-hoc |
| Uniques | Exact (set of ids) | HyperLogLog | **HLL**: mergeable, tiny, ~1.6% error |
| Ad-hoc on huge properties | Full scan | Sampling | **Sampling** with a "sampled" badge, full on request (async) |
| Collection response | Validate and reject | Always 204 | **Always 204**: never break or retry-storm customer sites |
`,
    ),
    reference: {
      nodes: [
        { id: 'site', label: 'Website with Tracking JS', kind: 'client' },
        { id: 'cdn', label: 'CDN (gtag.js + edge collect)', kind: 'cdn' },
        { id: 'collector', label: 'Edge Collector', kind: 'microservice' },
        { id: 'kafka', label: 'Kafka (raw-events)', kind: 'kafka' },
        { id: 'flink', label: 'Stream Processor (Flink sessionization)', kind: 'worker' },
        { id: 'redis', label: 'Redis (real-time counters)', kind: 'redis' },
        { id: 's3', label: 'S3 Data Lake (Parquet)', kind: 's3' },
        { id: 'spark', label: 'Batch Recompute (Spark)', kind: 'worker' },
        { id: 'olap', label: 'OLAP Store (ClickHouse)', kind: 'olap' },
        { id: 'query', label: 'Query Service', kind: 'microservice' },
        { id: 'pg', label: 'Postgres (property config)', kind: 'postgres' },
        { id: 'dash', label: 'Analytics Dashboard', kind: 'client' },
        { id: 'gw', label: 'API Gateway (auth, quotas)', kind: 'apigateway' },
      ],
      edges: [
        { from: 'site', to: 'cdn', label: 'load JS / beacon' },
        { from: 'cdn', to: 'collector', label: 'POST /g/collect' },
        { from: 'collector', to: 'kafka', label: 'append' },
        { from: 'kafka', to: 'flink', label: 'consume' },
        { from: 'flink', to: 'redis', label: 'real-time' },
        { from: 'flink', to: 'olap', label: 'intraday insert' },
        { from: 'flink', to: 's3', label: 'Parquet' },
        { from: 's3', to: 'spark', label: 'daily input' },
        { from: 'spark', to: 'olap', label: 'replace day partition' },
        { from: 'dash', to: 'gw', label: 'reports:run' },
        { from: 'gw', to: 'query', label: 'authorized' },
        { from: 'query', to: 'olap', label: 'group-by' },
        { from: 'query', to: 'redis', label: 'real-time + cache' },
        { from: 'query', to: 'pg', label: 'config' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['page_view', 'session', 'real-time', 'funnel', 'bounce rate', 'gdpr'] },
      { dimension: 'API design', keywords: ['/g/collect', 'sendbeacon', '204', 'reports:run', 'dimensions', 'metrics'] },
      { dimension: 'Database design', keywords: ['clickhouse', 'columnar', 'parquet', 'order by', 'rollup', 'property_id'] },
      { dimension: 'Scalability', keywords: ['kafka', 'flink', 'session window', 'partition', 'sub-shard', 'edge'] },
      { dimension: 'Fault tolerance', keywords: ['replay', 'checkpoint', 'batch recompute', 'replica', 'late events', 'dedupe'] },
      { dimension: 'Trade-offs', keywords: ['lambda', 'kappa', 'hyperloglog', 'sampling', 'approximate', 'pre-aggregat'] },
      { dimension: 'Communication', keywords: ['out of scope', 'multi-tenant', 'intraday', 'trade-off', 'skew'] },
    ],
    followUps: [
      'How do you count unique users for an arbitrary 90-day range with any filter, quickly?',
      'Walk through sessionization when a user has two tabs open and crosses midnight.',
      'Why Lambda over Kappa here? What would it take to go Kappa-only?',
      'A top-10 website triples traffic on Black Friday. Which parts of the pipeline feel it and how do you isolate other tenants?',
      'How do you process a GDPR deletion when your data is in immutable Parquet files and ClickHouse parts?',
      'How would you support funnels with "within 1 day" constraints efficiently?',
    ],
    whatIf: [
      'A bug in the bot filter marked 30% of real traffic as bots for 3 days.',
      'Mobile apps upload events that are 3 days late after a flight.',
      'A customer adds a custom dimension with 50M unique values (session ids).',
      'The real-time Redis cluster in one region is lost.',
      'A regulator forbids sending EU user data outside the EU.',
    ],
    next: ['ab-testing-platform', 'metrics-logging-aggregation'],
  },
  // ───────────────────────────────────────────── A/B testing
  {
    slug: 'ab-testing-platform',
    kind: 'HLD',
    title: 'Design an A/B Testing System (like Optimizely)',
    difficulty: 'Hard',
    tags: ['experimentation', 'feature-flags', 'stream-processing', 'statistics', 'caching'],
    companies: ['Affirm', 'Some FAANG'],
    summary: 'Assign 300M users to experiment variants deterministically in < 1ms, log exposures and conversions, and compute statistically sound results per experiment.',
    statement: `## Design an A/B Testing / Experimentation Platform (like Optimizely, LaunchDarkly experiments, Statsig)

Product teams want to run experiments: *"Does the new checkout button increase conversion?"* A PM defines an **experiment** with **variants** (control, treatment A, B), **traffic allocation** (e.g. 10% of US Android users, split 50/50), **targeting rules**, and **metrics** (primary: purchase conversion; guardrails: latency, crash rate, revenue per user).

The platform must:
- **Assign** each user to a variant **deterministically and consistently** (same user, same variant, across devices/sessions) with **sub-millisecond** latency, in backend services and in web/mobile clients.
- Log **exposure events** (user actually saw the variant) and join them with **metric events** (purchases, clicks).
- Compute results: per-variant metric means, lift, **confidence intervals, p-values**, sample ratio mismatch checks, and show them in a dashboard updated at least **hourly**.
- Support **mutually exclusive layers**, gradual ramp-ups, kill switches, and holdouts.

Scale: **300M monthly users**, **1,000 concurrent experiments**, assignment calls **2M/s** across services, **5B exposure + metric events/day**.

Focus on: the assignment algorithm (hashing, buckets, layers), SDK vs central service, config distribution, the event pipeline and join, and the statistics computation at scale.

**Out of scope:** multi-armed bandits (mention as follow-up), the UI for writing targeting rules, and the products' own analytics.`,
    functional: [
      'Create experiments: variants, allocation %, targeting (country, platform, app version, user attributes), metrics, start/stop',
      'Deterministic assignment: hash(user_id, experiment salt) → bucket → variant; sticky across sessions',
      'Layers / namespaces so experiments touching the same surface are mutually exclusive',
      'Server-side and client-side SDKs evaluate locally from a cached config; kill switch propagates in seconds',
      'Log exposure events and ingest metric events; join on user and time (only post-exposure events count)',
      'Results dashboard: per-variant metrics, lift, confidence intervals, p-values, SRM alarm, guardrails',
      'Audit log of experiment changes; prevent changing allocation in a way that reshuffles users',
    ],
    nonFunctional: [
      'Assignment latency < 1ms p99 in-process (no network call on the hot path)',
      'Config changes (start/stop/kill) propagate to all SDKs within 30s; kill switch within 10s',
      'Assignment is deterministic: same user + experiment → same variant forever unless re-randomized explicitly',
      'Event pipeline handles 5B events/day (~60k/s avg, 200k/s peak) with < 0.1% loss',
      'Results refreshed hourly; daily final results statistically correct (no peeking bias with sequential testing)',
      'Platform outage must not break products: SDK falls back to control / last known config',
    ],
    clarifyingQuestions: [
      { q: 'What is the unit of randomization?', a: 'Usually logged-in user_id; for logged-out traffic, a device/anonymous id. Some experiments randomize by session or by organization.' },
      { q: 'Where is assignment evaluated?', a: 'In-process via SDKs in backend services (Java, Go, Python) and in web/mobile clients; a central API exists for languages without an SDK.' },
      { q: 'Which statistics are required?', a: 'Two-sample t-test / z-test for proportions with CIs, CUPED variance reduction is a plus, and SRM detection via chi-square.' },
      { q: 'Can users be in multiple experiments?', a: 'Yes, across different layers. Within a layer, experiments are mutually exclusive.' },
      { q: 'How fresh must results be?', a: 'Hourly is fine; nobody should make decisions on minute-level data.' },
      { q: 'Do metric events come from our pipeline?', a: 'Products already emit business events (purchases, clicks) into Kafka; we consume them.' },
    ],
    hints: [
      'How do you assign a user to a variant without storing an assignment row for 300M users × 1,000 experiments?',
      'Hash(user_id + experiment_salt) mod 10,000 gives a stable bucket. How do allocation % and variant splits map to bucket ranges, and what happens when you ramp from 10% to 20%?',
      'Assignment must be < 1ms: who evaluates the rules? How does the config reach every SDK and how quickly does a kill switch propagate?',
      'Why log exposures separately from assignments? What goes wrong if you analyze everyone who was merely eligible?',
      'Results need a join of exposures with metric events per user. Which batch/stream engine and what pre-aggregation (per user per variant per day) makes it cheap?',
      'Think about statistics pitfalls: peeking, sample ratio mismatch, multiple metrics, novelty effects. How does the platform protect users from them?',
    ],
    sections: sections(
      `
**Functional**
- Experiment lifecycle: draft → running (ramping) → stopped → decided; variants with weights; targeting rules; layers; holdouts.
- Deterministic, sticky assignment via SDK in-process; central API fallback.
- Exposure logging; metric definitions (conversion, sum/mean, ratio metrics, guardrails).
- Analysis: mean, lift, CI, p-value, SRM, CUPED; dashboard; alerts on guardrail regressions.

**Non-functional**
- < 1ms assignment; 2M assignments/s; config propagation 30s (kill 10s).
- 5B events/day; hourly results; fail-safe to control.

**Out of scope:** bandits, rule-builder UI, product analytics.
`,
      `
**No assignment storage needed**: assignment is computed from a hash, so 300M users × 1,000 experiments = 300B potential assignments need **zero rows**. Only exposures are logged.

**Config**: 1,000 experiments × ~5 KB (variants, rules, metrics) ≈ **5 MB** — small enough to ship to every SDK.

**Events**
~~~
Exposures  : ~2B/day (deduped per user/experiment/day at SDK) × 150 B = 300 GB/day
Metric evts: ~3B/day × 200 B                                         = 600 GB/day
Total ~1 TB/day raw → Parquet ~150 GB/day; keep 1 year ≈ 55 TB in S3
~~~
**Aggregates**: per (experiment, variant, user, day) row for each metric: ~1,000 experiments × avg 1M users × 30 days ≈ 30B rows... too many → aggregate per (experiment, variant, user) over experiment lifetime: ~1B rows × 50 B ≈ 50 GB, plus per-variant sufficient statistics (n, sum, sum of squares) which are tiny.
`,
      `
~~~
Assignment calls : 2M/s, all in-process (zero network)
Config fetches   : 50k service instances + 100M client devices
                   servers poll/stream every 10-30s → ~5k req/s
                   clients fetch on app start (~20M starts/hour ≈ 5.5k req/s) via CDN
Exposure events  : 2B/day ≈ 23k/s avg, ~80k/s peak
Metric events    : 3B/day ≈ 35k/s avg, ~120k/s peak
Results queries  : ~1k analysts, ~50 req/s (precomputed, cheap)
~~~
SDKs batch exposure events (every 5s or 100 events) → ~1-2k ingest requests/s for the event collector.
`,
      `
~~~http
# management (UI / CI)
POST /v1/experiments
{ "key":"checkout_button_v2", "layer":"checkout", "unit":"user_id",
  "allocation_pct": 10, "variants":[{"key":"control","weight":50},{"key":"green","weight":50}],
  "targeting": {"all":[{"attr":"country","in":["US","CA"]},{"attr":"platform","eq":"android"}]},
  "metrics": {"primary":"purchase_conversion","guardrails":["p99_latency","crash_rate"]} }
→ 201 { "id":"exp_123", "salt":"a9f3...", "status":"draft" }
POST /v1/experiments/{id}/start | /ramp {"allocation_pct": 50} | /stop | /kill

# config distribution (SDKs)
GET /v1/sdk/config?env=prod&sdk_key=...   (ETag; streaming via SSE for servers)
→ 200 { "version": 8812, "layers":[...], "experiments":[...] }   | 304 Not Modified

# SDK (in-process)
variant = client.getVariant("checkout_button_v2", user={ id:"u_42", country:"US", platform:"android" })
→ "green"  (and enqueues exposure event)

# central fallback
POST /v1/assign  { "user": {...}, "experiments":["checkout_button_v2"] } → { "checkout_button_v2":"green" }

# events
POST /v1/events/exposures  [{ "exp":"exp_123", "variant":"green", "unit_id":"u_42", "ts":..., "config_version":8812 }]

# results
GET /v1/experiments/{id}/results?metric=purchase_conversion
→ { "variants":[{"key":"control","n":501233,"mean":0.0412},{"key":"green","n":499870,"mean":0.0431,"lift":0.046,"ci95":[0.012,0.080],"p_value":0.008}], "srm_p":0.41 }
~~~
`,
      `
| Data | Store | Why |
|---|---|---|
| Experiment definitions, audit | **Postgres** | Relational, transactional, versioned config |
| Config snapshots for SDKs | **S3** + **CDN** (clients), config service with **Redis** cache (servers) | Read-mostly, global fan-out |
| Exposure + metric events | **Kafka** → **S3** (Parquet) data lake | High volume, replayable |
| Per-user aggregates and results | Warehouse / OLAP (Spark + ClickHouse/BigQuery-like) | Large joins and aggregations |
| Precomputed results for the UI | **Postgres** (or Redis) | Small, fast to serve |

No per-user assignment table: assignment is a pure function of (unit_id, salt, config).
`,
      `
~~~sql
experiments(id PK, key UNIQUE, layer_id, unit TEXT, salt TEXT, status, allocation_pct NUMERIC,
            targeting JSONB, primary_metric, guardrails TEXT[], started_at, stopped_at, version INT)
variants(experiment_id, key, weight INT, payload JSONB, PRIMARY KEY(experiment_id, key))
layers(id PK, name, buckets INT DEFAULT 10000)
layer_allocations(layer_id, experiment_id, bucket_start INT, bucket_end INT)   -- non-overlapping
metrics(id PK, name, event_name, type ['conversion','sum','mean','ratio'], filter JSONB, window_days INT)
audit_log(experiment_id, ts, actor, change JSONB)

-- events (Parquet, partitioned by dt, experiment_id)
exposures(ts, experiment_id, variant, unit_id, config_version, platform, country)
metric_events(ts, unit_id, event_name, value, props)

-- aggregates
user_metrics(experiment_id, variant, unit_id, first_exposure_ts, metric_id, value, pre_period_value)
variant_stats(experiment_id, variant, metric_id, as_of, n, sum, sum_sq, cuped_theta)
~~~
**variant_stats** stores sufficient statistics (n, sum, sum of squares) so mean, variance, CI and p-value are computed instantly without rescanning.
`,
      `
**Assignment algorithm (in SDK)**
~~~
layer_bucket   = hash(unit_id + layer_salt) mod 10,000          -- which experiment in the layer
exp            = layer_allocations.find(bucket in [start,end))
if not targeted(user, exp.targeting): return default
alloc_bucket   = hash(unit_id + exp.salt) mod 10,000
if alloc_bucket >= exp.allocation_pct × 100: return default     -- not in experiment
variant        = pick by alloc_bucket within the allocated range by weights
log exposure (deduped locally per unit/exp per day)
~~~
Use **MurmurHash3 / xxHash** (fast, uniform). Ramping 10% → 20% only *adds* buckets 1000-1999, so existing users keep their variant.

**Components**
- **Experiment Service** (Postgres) — CRUD, validation, audit; on change publishes a new **config snapshot** (versioned JSON) to S3 + CDN and notifies the **Config Service**.
- **Config Service** streams updates (SSE/long-poll) to server SDKs; mobile/web clients fetch via CDN at startup and every N minutes.
- **SDKs** evaluate locally and batch exposure events to the **Event Collector** → **Kafka (exposures)**; product metric events already in Kafka.
- **Analysis pipeline**: hourly **Spark** job: dedupe exposures → first exposure per unit → join metric events after first exposure → per-user aggregates → variant_stats → stats engine (t-test, CUPED, SRM, sequential testing) → **Results DB** → dashboard; guardrail breach → alert/auto-stop.
`,
      `
- **SDK in-memory config**: the whole 5 MB config lives in each service process; assignment is a few hashes + rule checks → microseconds.
- **CDN-cached config snapshots** for mobile/web (versioned URL, short TTL 60s for the pointer, immutable snapshot files).
- **Config Service + Redis** cache the latest snapshot per environment so 50k servers polling do not hit Postgres.
- **Exposure dedupe cache** in SDK (LRU of (unit, exp) seen today) cuts exposure volume 10x.
- Results are precomputed and cached; dashboards never trigger big queries.
`,
      `
- Config Service behind an L7 load balancer; long-lived SSE connections distributed by least-connections; on deploy, connections drain gradually to avoid reconnect storms (with jitter).
- Event Collector stateless behind a load balancer; SDKs retry with backoff.
- Assignment has **no load balancing at all** — it runs in-process — which is the main scalability trick.
- Central /v1/assign fallback is a stateless, horizontally scaled service with the same SDK inside.
`,
      `
- **Kafka topics**: exposures (keyed by unit_id, so a user's exposures and metric events co-partition for streaming joins), metric-events (existing), config-changes (for SDK push and audit).
- RF=3, 7-day retention; S3 sink writes hourly Parquet for the batch analysis.
- Real-time **guardrail monitor** (Flink) consumes exposures + crash/latency events to detect severe regressions within minutes and trigger the kill switch without waiting for the hourly batch.
`,
      `
- **Event lake** partitioned by dt and experiment_id for pruning; aggregates bucketed by hash(unit_id) for efficient joins (same bucketing on both sides avoids shuffle).
- Postgres for experiments needs no sharding (thousands of rows).
- Kafka partitions keyed by unit_id → joins per user are local.
- Analysis jobs run per experiment in parallel; big experiments split by unit_id hash buckets and merge sufficient statistics (sums are additive).
`,
      `
- Postgres primary + standby; config snapshots in S3 (cross-region replicated) → even if Postgres is down, SDKs keep the last config.
- Config Service multi-region; SDKs fall back to CDN snapshot, then to the **bundled default** (control) config.
- Kafka RF=3; S3 durable.
- Results DB replicated; it is recomputable from the lake.
`,
      `
- **Config snapshots served via CDN** to millions of web/mobile clients: GET /v1/sdk/config → CDN → origin only on miss. Immutable versioned snapshot files (config-8812.json) cached forever; a tiny "latest pointer" cached for 30-60s.
- Edge-side assignment (CDN workers) for web experiments avoids flicker: the edge computes the variant and serves the right HTML, instead of the browser swapping content after load.
- Dashboard static assets via CDN.
`,
      `
- **Assignment is deterministic**: given the same config version, every SDK in every language computes the same variant (shared hash spec and test vectors across SDKs).
- Config propagation is **eventually consistent** (≤ 30s): during a ramp, a user might see the old allocation briefly; exposures record config_version so analysis can exclude the transition window.
- Exposure events are **at-least-once** → dedupe by (experiment, unit_id) taking the first exposure ts.
- Never change salt, buckets or variant weights of a running experiment in-place (would reshuffle users and bias results); require a new experiment iteration.
`,
      `
- Products must not depend on the platform being up: in-process evaluation + last-known config + default variant means the platform can be fully down with zero product impact (experiments just freeze).
- Event loss during outages only reduces sample size (analysis still valid if loss is random across variants — SRM check verifies this).
- Kill switch path is separate and prioritized (pushed via SSE + short TTL pointer).
`,
      `
- **Config Service down**: SDKs keep cached config; mobile uses CDN snapshot.
- **Bad config** (allocation > 100%, overlapping buckets): validated at save; SDK rejects invalid snapshots and keeps the previous version.
- **Treatment causes crashes**: real-time guardrail monitor triggers auto-kill → all SDKs return control within 10s.
- **Sample Ratio Mismatch** (expected 50/50, got 48/52): chi-square p < 0.001 alarm — usually a logging bug or redirect issue; results flagged as untrustworthy.
- **Analysis job fails**: retried; dashboard shows last successful hour with timestamp.
`,
      `
- Assignment scales linearly with service instances (no shared resource).
- Event pipeline scales with Kafka partitions and Spark cluster size.
- Stats computation: sufficient statistics are additive → compute per hour/per bucket in parallel and merge; incremental (only new hours) instead of recomputing the whole experiment.
- 10x experiments (10k): config grows to ~50 MB → SDKs download only the experiments for their service/app (scoped configs).
`,
      `
- **Join of exposures with metric events** (billions × billions) is the expensive part → bucket both by unit_id, incremental hourly processing, per-user pre-aggregation.
- **Client-side flicker** (web) → edge-side or server-side assignment.
- **Config size on mobile** → scoped configs, delta updates.
- **Peeking**: analysts stop experiments the moment p < 0.05 → use sequential testing (always-valid p-values) or enforce a fixed horizon.
- **Many metrics** → false discoveries; apply multiple-comparison corrections and focus on one primary metric.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Assignment | Central service call | In-process SDK with cached config | **SDK**: < 1ms, no dependency; cost: SDKs in many languages, consistent hashing spec |
| Persistence | Store every assignment | Hash-based stateless | **Stateless hash**; store only exposures |
| Exposure | Log at assignment | Log when user actually sees it | **Actual exposure**: avoids diluting effect with users who never saw the change |
| Analysis | Real-time streaming stats | Hourly batch | **Hourly batch** + real-time guardrails only |
| Statistics | Fixed-horizon t-test | Sequential testing | **Sequential** (or enforce horizon) to allow safe peeking |
| Variance | Plain means | CUPED with pre-period covariate | **CUPED**: 20-50% smaller variance, faster decisions |
`,
    ),
    reference: {
      nodes: [
        { id: 'ui', label: 'Experiment UI', kind: 'client' },
        { id: 'expsvc', label: 'Experiment Service', kind: 'microservice' },
        { id: 'pg', label: 'Postgres (experiments, results)', kind: 'postgres' },
        { id: 's3cfg', label: 'S3 (config snapshots)', kind: 's3' },
        { id: 'cdn', label: 'CDN (config for clients)', kind: 'cdn' },
        { id: 'cfg', label: 'Config Service (SSE)', kind: 'microservice' },
        { id: 'redis', label: 'Redis (latest config)', kind: 'redis' },
        { id: 'app', label: 'App / Service with SDK', kind: 'appserver' },
        { id: 'collector', label: 'Event Collector', kind: 'microservice' },
        { id: 'kafka', label: 'Kafka (exposures, metric-events)', kind: 'kafka' },
        { id: 'lake', label: 'S3 Event Lake (Parquet)', kind: 's3' },
        { id: 'spark', label: 'Analysis Pipeline (Spark + stats engine)', kind: 'worker' },
        { id: 'guard', label: 'Guardrail Monitor (Flink)', kind: 'monitoring' },
      ],
      edges: [
        { from: 'ui', to: 'expsvc', label: 'create / ramp / kill' },
        { from: 'expsvc', to: 'pg', label: 'store' },
        { from: 'expsvc', to: 's3cfg', label: 'publish snapshot' },
        { from: 's3cfg', to: 'cdn', label: 'origin' },
        { from: 'expsvc', to: 'cfg', label: 'notify' },
        { from: 'cfg', to: 'redis', label: 'cache' },
        { from: 'cfg', to: 'app', label: 'stream config' },
        { from: 'cdn', to: 'app', label: 'client config' },
        { from: 'app', to: 'collector', label: 'exposures' },
        { from: 'collector', to: 'kafka', label: 'produce' },
        { from: 'kafka', to: 'lake', label: 'sink' },
        { from: 'lake', to: 'spark', label: 'hourly job' },
        { from: 'spark', to: 'pg', label: 'results' },
        { from: 'kafka', to: 'guard', label: 'guardrails' },
        { from: 'guard', to: 'expsvc', label: 'auto-kill' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['variant', 'allocation', 'targeting', 'exposure', 'guardrail', 'kill switch'] },
      { dimension: 'API design', keywords: ['/v1/experiments', '/v1/sdk/config', 'etag', 'getvariant', '/results', 'ramp'] },
      { dimension: 'Database design', keywords: ['salt', 'bucket', 'layer', 'variant_stats', 'sufficient statistics', 'postgres'] },
      { dimension: 'Scalability', keywords: ['in-process', 'sdk', 'hash', 'cdn', 'kafka', 'incremental'] },
      { dimension: 'Fault tolerance', keywords: ['fallback', 'default', 'last-known', 'srm', 'auto-kill', 'validated'] },
      { dimension: 'Trade-offs', keywords: ['deterministic', 'sequential testing', 'peeking', 'cuped', 'stateless', 'flicker'] },
      { dimension: 'Communication', keywords: ['out of scope', 'p-value', 'confidence interval', 'trade-off', 'lift'] },
    ],
    followUps: [
      'Walk me through exactly how a user is assigned. What happens to existing users when you ramp from 10% to 50%?',
      'Why log exposure separately from assignment? Give an example where analyzing everyone assigned gives the wrong answer.',
      'Your 50/50 experiment shows 49.2% / 50.8% with 10M users. Is that a problem? How do you detect and debug it?',
      'An analyst checks results every hour and stops when p < 0.05. What is wrong and how does the platform prevent it?',
      'How would you run experiments on a two-sided marketplace (riders and drivers) where users interfere with each other?',
      'How would you add multi-armed bandits on top of this platform?',
    ],
    whatIf: [
      'A treatment variant increases crash rate by 5x in the first 10 minutes.',
      'The iOS SDK and the Java SDK compute different variants for the same user because of a hashing bug.',
      'A PM changes the variant weights from 50/50 to 90/10 mid-experiment.',
      'Logged-out users convert to logged-in mid-experiment, changing their unit id.',
      'The hourly analysis job falls 12 hours behind.',
    ],
    next: ['google-analytics', 'database-control-plane'],
  },
  // ───────────────────────────────────────────── Database control plane
  {
    slug: 'database-control-plane',
    kind: 'HLD',
    title: 'Design a Control Plane for a Distributed Database',
    difficulty: 'Hard',
    tags: ['control-plane', 'consensus', 'orchestration', 'availability', 'workflow'],
    companies: ['Netflix'],
    summary: 'Design the control plane that provisions, scales, fails over, upgrades and backs up 5,000 Cassandra-style database clusters without touching the data path.',
    statement: `## Design a Control Plane for a Distributed Database

A company runs its own managed distributed database service (think Cassandra / CockroachDB / a DynamoDB-like store) for internal teams: **5,000 clusters**, **100,000 nodes** across **4 regions × 3 AZs**, from 3-node test clusters to 600-node production clusters storing petabytes.

The **data plane** (the database nodes serving reads/writes) already exists. Design the **control plane** that lets teams and automation:
- **Provision** a cluster (size, instance type, regions, replication factor), **delete** it, change config.
- **Scale** in/out (add/remove nodes, rebalance token ranges/shards) and **resize** instances.
- **Detect node failures and replace** nodes automatically; perform **failover** of leaders if the engine has them.
- **Rolling upgrades** of engine version and OS with health gates and automatic rollback.
- **Backups** (snapshots + incremental to S3) and **point-in-time restore**; **schema changes**.
- Track desired vs actual state, every operation's progress, and an audit trail.

Constraints: the control plane must **never be on the data path** — if it is down, databases keep serving. Operations on one cluster must be **serialized** (no two operations racing), while thousands of clusters operate in parallel. Long operations (a 600-node rolling upgrade takes ~2 days) must survive control-plane restarts.

Focus on: the API and desired-state model, the reconciliation/workflow engine, the node agent, safety (concurrency, blast radius, quorum awareness), metadata storage and the control plane's own availability.

**Out of scope:** the database storage engine internals, query routing in the data plane, and billing.`,
    functional: [
      'API to create, delete, scale, resize, configure and upgrade clusters (declarative desired state)',
      'Node agent on every database node executes local actions (start/stop, config, bootstrap, decommission, snapshot)',
      'Automatic failure detection and node replacement respecting quorum and rack/AZ placement',
      'Rolling upgrades and config changes with health gates, canaries and automatic rollback',
      'Scheduled snapshots, incremental backups to S3, point-in-time restore into a new cluster',
      'Per-cluster operation serialization (locks/leases) with operation history and progress',
      'Inventory: clusters, nodes, versions, placement, health; audit trail of every change',
    ],
    nonFunctional: [
      'Control plane outage has zero effect on data-plane reads/writes',
      'Failed node detected in < 1 min and replacement started in < 5 min automatically',
      'Operations are durable and resumable: a 2-day rolling upgrade survives control-plane restarts',
      'Safety: never take down more nodes than RF-1 per token range / never violate quorum during operations',
      'Handle 5,000 clusters with ~500 concurrent operations and ~100k agents heartbeating every 10s',
      'Control plane availability 99.95% per region; regional failure isolated (cell per region)',
    ],
    clarifyingQuestions: [
      { q: 'Is the control plane allowed to sit in the request path, e.g. for routing?', a: 'No. Clients discover nodes via the data plane gossip/seed nodes; the control plane only manages lifecycle.' },
      { q: 'Where do nodes run?', a: 'On cloud VMs (EC2) with local NVMe; the control plane calls the cloud APIs (ASG/EC2) to create and terminate instances.' },
      { q: 'What does "safe" mean for operations?', a: 'At most one node per replica set (rack/AZ) down at a time, and only when the rest of the cluster is healthy (no pending streaming, no down replicas).' },
      { q: 'Who triggers operations?', a: 'Humans via UI/CLI, CI pipelines (config as code), and automation (auto-replace, auto-scale on disk usage).' },
      { q: 'How fast must backups restore?', a: 'Point-in-time restore within 1 hour of the target time for clusters up to 50 TB, into a new cluster.' },
      { q: 'Multi-region clusters?', a: 'Yes, many clusters span 2-4 regions; operations on them must coordinate across regional control planes.' },
    ],
    hints: [
      'Separate the control plane from the data plane. What is the minimum the data plane needs from the control plane to keep serving?',
      'Model clusters declaratively: desired spec vs observed status. Who closes the gap — imperative scripts or a reconciliation loop?',
      'Long, multi-step operations (rolling upgrade of 600 nodes) need durable workflow state. How do you persist steps so a crash resumes instead of restarting?',
      'Two operations on the same cluster must not interleave. Which primitive gives you a per-cluster lock that expires if the worker dies?',
      'An agent on each node reports health and executes commands. Pull or push commands? How do you make commands idempotent?',
      'Safety and blast radius: health gates before each step, one rack at a time, canary clusters first, rate limits on automatic replacements, and per-region cells.',
    ],
    sections: sections(
      `
**Functional**
- Cluster lifecycle: create, delete, scale out/in, resize instance type, change config, upgrade version, add region.
- Node lifecycle: provision VM, bootstrap (join ring, stream data), decommission, replace dead node.
- Backup: daily snapshot + incremental SSTable/commit log upload; PITR restore.
- Operations: queued, serialized per cluster, resumable, observable (progress %, current step), cancellable/rollback.
- Inventory + audit.

**Non-functional**
- Never in data path; failure detection < 1 min; durable operations; safety invariants (quorum, one rack at a time).
- Scale: 5,000 clusters, 100k nodes, ~500 concurrent operations.

**Out of scope:** storage engine, query routing, billing.
`,
      `
**Metadata** (control-plane DB)
~~~
Clusters   : 5,000 × 10 KB (spec, status, config)        = 50 MB
Nodes      : 100,000 × 2 KB (instance, AZ, tokens, ver)   = 200 MB
Operations : ~5,000/day × 50 steps × 1 KB                 = 250 MB/day → 1 year ≈ 90 GB (archive older)
Audit log  : ~50k events/day × 1 KB                       = 50 MB/day
Heartbeat state: 100k × 500 B                             = 50 MB (in memory / Redis)
~~~
**Backups** (data plane, but orchestrated by us): fleet data ~20 PB; daily incremental ~2% = 400 TB/day to S3; snapshots retained 30 days.

The control plane's own data is small — **correctness and durability matter far more than size**. A strongly consistent, replicated store (etcd-like or Postgres) is enough.
`,
      `
~~~
Agent heartbeats  : 100,000 nodes / 10 s           = 10,000 req/s (small payloads)
Agent command poll: long-poll / stream, ~100k open connections
API calls         : humans + CI + automation ≈ 50-200 req/s (reads dominate)
Reconcile loops   : 5,000 clusters × every 30 s     ≈ 170 reconciliations/s
Workflow steps    : 500 concurrent ops × ~1 step/min ≈ 10 steps/s
Cloud API calls   : rate limited by provider (e.g. EC2 ~100 mutating req/s per account) → must be throttled and batched
~~~
Heartbeats dominate traffic; everything else is low QPS but long-running. The cloud provider's API rate limits are a real bottleneck for mass replacement during an AZ outage (e.g. 30k nodes).
`,
      `
**Declarative cluster API**
~~~http
PUT /v1/clusters/{name}
{ "engine":"cassandra", "version":"4.1.5", "regions":[{"name":"us-east-1","nodes":48,"instance":"i4i.4xlarge","azs":3}],
  "replication_factor":3, "config":{"compaction":"TWCS","concurrent_writes":64},
  "backup":{"schedule":"daily 02:00","retention_days":30,"pitr":true} }
→ 202 { "cluster":"orders-prod", "generation": 17, "operation_id":"op_9f2", "status":"RECONCILING" }

GET  /v1/clusters/{name}         → { "spec":{...,"generation":17}, "status":{ "observed_generation":16, "nodes_ready":45, "phase":"Upgrading", "conditions":[...] } }
PATCH /v1/clusters/{name}        { "regions":[{"name":"us-east-1","nodes":60}] }          (scale out)
POST /v1/clusters/{name}/operations  { "type":"rolling_restart" | "replace_node", "node":"i-0abc", "dry_run":true }
GET  /v1/operations/{op_id}      → { "type":"upgrade", "state":"RUNNING", "step":"rack-b node 7/16", "progress":0.43, "started_at":... }
POST /v1/operations/{op_id}/pause | /resume | /cancel | /rollback
POST /v1/clusters/{name}/restore { "target_time":"2026-12-24T09:15:00Z", "new_cluster":"orders-restore-1" }
DELETE /v1/clusters/{name}       (requires deletion protection off + confirmation token)
~~~
**Agent API** (gRPC, mTLS)
~~~
rpc Heartbeat(NodeStatus) returns (Ack)                // every 10s: process up, disk, streaming, version, gossip view
rpc StreamCommands(NodeId) returns (stream Command)    // command_id, type, params, deadline
rpc ReportResult(CommandResult)                        // idempotent by command_id
~~~
- **If-Match / generation** on PUT prevents two users overwriting each other's spec (optimistic concurrency).
`,
      `
| Data | Store | Why |
|---|---|---|
| Cluster specs, node inventory, operations, locks | **Postgres** (or etcd / CockroachDB for multi-region) | Strong consistency, transactions, conditional updates; small data |
| Workflow state | Durable workflow engine (**Temporal** / Step Functions / Netflix Conductor) on top of Postgres/Cassandra | Resumable multi-day workflows, retries, timers |
| Agent heartbeat state | **Redis** | High write rate, latest-value only, rebuildable |
| Backups | **S3** (versioned, cross-region replication) | Durable, cheap, large |
| Audit/events | **Kafka** → S3/Elasticsearch | Fan-out, search |

etcd gives watches + leases natively (great for locks and reconcile triggers) but limits data size to ~8 GB and write throughput; Postgres with advisory locks/leases is equally valid at this size.
`,
      `
~~~sql
clusters(name PK, engine, spec JSONB, generation INT, observed_generation INT, phase TEXT,
         owner_team, deletion_protection BOOL, region_cell TEXT, updated_at)
nodes(node_id PK, cluster_name FK, instance_id, region, az, rack, ip, tokens TEXT, version,
      state ['provisioning','bootstrapping','up','down','decommissioning','terminated'], last_heartbeat_at)
operations(op_id PK, cluster_name, type, params JSONB, state ['queued','running','paused','succeeded','failed','rolled_back'],
           current_step TEXT, progress REAL, created_by, created_at, started_at, finished_at)
operation_steps(op_id, seq INT, action, target_node, state, attempts INT, output JSONB, PRIMARY KEY(op_id, seq))
cluster_locks(cluster_name PK, op_id, holder TEXT, lease_expires_at TIMESTAMPTZ)   -- one op per cluster
commands(command_id PK, node_id, type, params JSONB, state, deadline, result JSONB)
backups(backup_id PK, cluster_name, type ['snapshot','incremental'], started_at, s3_prefix, size_bytes, status)
audit(ts, actor, cluster_name, action, before JSONB, after JSONB)
~~~
Acquire the per-cluster lock with a conditional update: UPDATE cluster_locks SET op_id=?, lease_expires_at=now()+'5 min' WHERE cluster_name=? AND (op_id IS NULL OR lease_expires_at < now()).
`,
      `
**Control plane (per region "cell")**
- **API Server** (behind load balancer, auth via SSO/IAM): validates spec, writes desired state with generation++, enqueues reconcile.
- **Reconciler / Operator**: for each cluster compares **spec vs status** every 30s and on change events; computes a plan (e.g. "add 12 nodes in 3 racks") and starts a **workflow**. It never acts directly.
- **Workflow Engine** (Temporal-like): runs operations as durable step sequences with retries and timers; acquires the **cluster lock** first; each step is idempotent (create instance with client token, "join ring if not joined").
- **Cloud Provisioner**: wraps EC2/ASG APIs with rate limiting and idempotency tokens.
- **Agent Gateway**: terminates 100k agent gRPC streams; forwards heartbeats to **Health Service** (Redis) and delivers commands.
- **Health Service / Failure Detector**: marks node down after 3 missed heartbeats + data-plane confirmation (peers' gossip says DOWN) → creates "replace_node" operation (rate limited).
- **Backup Scheduler**: triggers snapshot commands; agents upload SSTables/commit logs to **S3**.
- **Event bus (Kafka)**: operation and audit events → UI, alerting, audit store.

**Data plane**: DB nodes + **Node Agent** (sidecar) — keeps working with no control plane; the agent only executes commands and reports.
`,
      `
- **Cluster status cache**: aggregated health per cluster (nodes up/down, version mix) in Redis, refreshed from heartbeats; UI and reconciler read it instead of querying 600 agents.
- **Spec cache** in reconcilers (watch-based invalidation on generation change).
- **Cloud inventory cache**: periodically list instances (describe calls are rate-limited) and diff against the nodes table to find orphans/missing instances.
- Agents cache their last applied config locally so a node restart does not need the control plane.
- Never cache locks or operation state — always read from the source of truth.
`,
      `
- API servers stateless behind an L7 **load balancer**.
- **Agent Gateway**: L4 load balancer for long-lived gRPC streams; agents reconnect with jitter; consistent hashing of node_id to gateway is not required because commands are stored in the DB and any gateway can deliver.
- Reconcilers: clusters partitioned across reconciler instances by hash(cluster_name) with leader leases; on instance failure, its partitions move.
- Workflow workers pull tasks from task queues (competing consumers) — natural load balancing.
`,
      `
- **Workflow task queues** (Temporal task queues or **SQS/RabbitMQ**) per activity type (cloud-provision, agent-command, backup), so slow cloud calls do not block agent commands.
- **Kafka (cluster-events)**: spec changes, operation transitions, node health transitions; consumers: reconciler triggers, UI websockets, audit writer, alerting.
- Commands to agents are stored rows + stream push; if the stream is down, the agent polls on reconnect (outbox-style delivery, at-least-once, idempotent by command_id).
`,
      `
- Control-plane data is small; no sharding of the DB needed per region.
- **Cell-based architecture**: one control-plane cell per region (own DB, gateway, workers). A cell manages the nodes in its region; ~25k nodes per cell.
- Multi-region clusters: a **global coordinator** holds the cluster spec and delegates per-region sub-operations to the cells (like a two-level workflow).
- Reconcile work sharded by cluster_name hash across reconciler replicas.
`,
      `
- Control-plane DB: Postgres primary + synchronous standby across AZs (or a 3/5-node etcd/CockroachDB quorum).
- Workflow engine persistence replicated the same way.
- Global spec store replicated across regions (CockroachDB/Spanner-like or async Postgres with a single writer region and failover).
- S3 backups with cross-region replication so a region loss still allows restore elsewhere.
- **Data plane replication** (RF=3 across AZs) is the database's job; the control plane enforces placement (one replica per AZ/rack).
`,
      `
A CDN plays no role in control traffic.

- The control-plane UI and CLI binaries are distributed via the internal **CDN**/artifact store.
- **Engine binaries and node images** (hundreds of MB) for upgrades are pulled by 100k nodes — served from a regional artifact cache / object storage close to the nodes (CDN-like) so a fleet-wide upgrade does not saturate a single origin.
`,
      `
- Control-plane state (specs, locks, operations) is **strongly consistent** — two operations must never think they own the same cluster.
- **Spec vs status** is eventually consistent by design: status converges to spec through reconciliation; observed_generation tells users whether the latest spec was applied.
- Agent commands are at-least-once and idempotent (command_id; operations like "set config X" are naturally idempotent; "decommission" checks if already decommissioned).
- **Fencing**: lock lease carries a fencing token (op_id + epoch); agents reject commands from an older epoch, so a zombie worker whose lease expired cannot act.
`,
      `
- **Static stability**: if the control plane is down, the data plane is unaffected; we only lose automation (no replacements, no upgrades) until it recovers.
- Per-region cells limit blast radius: a bug or outage in one region's control plane affects only that region.
- Control plane deploys go to a canary cell first.
- Failure detection requires agreement (missed heartbeats **and** peers reporting DOWN) to avoid replacing healthy nodes when only the control plane's network path is broken.
`,
      `
- **Worker crash mid-operation**: workflow resumes from the last completed step on another worker; lock lease renewed by the new worker.
- **Cloud API throttling / insufficient capacity** in an AZ: retry with backoff, try alternative instance types, or pause the operation and alert.
- **Upgrade breaks nodes**: health gate after each node (node up, gossip normal, latency/error SLOs ok for 10 min) → auto-pause and rollback the touched nodes.
- **AZ outage (25k nodes down)**: do **not** mass-replace (would trigger huge streaming and hit API limits); detect correlated failure, freeze auto-replacement, wait for AZ recovery or replace gradually with a global budget (e.g. max 1% of nodes per hour).
- **Agent lost** but DB process healthy: mark node "unmanaged", alert; never replace solely because the agent is silent.
`,
      `
- Agents: horizontal Agent Gateway fleet (each ~10k streams).
- Reconcilers and workflow workers scale horizontally; operations per cluster are serialized but clusters are independent → near-linear parallelism.
- Global limits: cloud API budgets and **concurrency limits per region** (e.g. ≤ 200 concurrent node replacements) protect both the provider and network bandwidth for streaming.
- Scaling to 50k clusters: add cells; each cell remains small and independently operable.
`,
      `
- **Data streaming** during bootstrap/replacement (moving TBs per node) is the slowest step — throttle per node, schedule big moves off-peak.
- **Cloud provider API rate limits** during mass events.
- **Thundering herd of agents** reconnecting after a gateway deploy → jittered reconnect, connection draining.
- **Single control-plane DB** per cell → small writes, avoid storing heartbeats in it (Redis instead).
- **Human bottleneck**: large rolling upgrades need automatic health gates so nobody babysits 2-day operations.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Model | Imperative scripts | Declarative desired state + reconcile | **Declarative** (Kubernetes-operator style): self-healing, idempotent |
| Operation engine | Cron + scripts | Durable workflow engine | **Workflow engine**: resumable multi-day operations, retries, visibility |
| Agent comms | Control plane SSH-pushes | Agent pulls/streams commands | **Agent stream** with stored commands: works through restarts, auditable |
| State store | etcd | Postgres | Either; **Postgres** for richer queries at this size, etcd for watches/leases |
| Topology | One global control plane | Cell per region + global coordinator | **Cells**: blast radius, static stability |
| Auto-replace | Aggressive | Rate-limited with correlation check | **Rate-limited**: false replacements are expensive |
`,
    ),
    reference: {
      nodes: [
        { id: 'user', label: 'UI / CLI / CI', kind: 'client' },
        { id: 'lb', label: 'Load Balancer', kind: 'loadbalancer' },
        { id: 'auth', label: 'Auth (SSO/IAM)', kind: 'auth' },
        { id: 'api', label: 'Control Plane API Server', kind: 'apigateway' },
        { id: 'pg', label: 'Postgres (specs, nodes, ops, locks)', kind: 'postgres' },
        { id: 'recon', label: 'Reconciler', kind: 'microservice' },
        { id: 'wf', label: 'Workflow Engine Workers', kind: 'worker' },
        { id: 'queue', label: 'Task Queues', kind: 'queue' },
        { id: 'cloud', label: 'Cloud Provisioner (EC2 API)', kind: 'microservice' },
        { id: 'gw', label: 'Agent Gateway', kind: 'microservice' },
        { id: 'agent', label: 'Node Agent + DB Node', kind: 'cassandra' },
        { id: 'redis', label: 'Redis (heartbeat / health)', kind: 'redis' },
        { id: 'health', label: 'Health Service (failure detector)', kind: 'monitoring' },
        { id: 's3', label: 'S3 (backups)', kind: 's3' },
        { id: 'kafka', label: 'Kafka (cluster-events, audit)', kind: 'kafka' },
      ],
      edges: [
        { from: 'user', to: 'lb', label: 'PUT /v1/clusters' },
        { from: 'lb', to: 'api', label: 'HTTPS' },
        { from: 'api', to: 'auth', label: 'authorize' },
        { from: 'api', to: 'pg', label: 'desired spec' },
        { from: 'recon', to: 'pg', label: 'spec vs status' },
        { from: 'recon', to: 'wf', label: 'start workflow' },
        { from: 'wf', to: 'queue', label: 'activities' },
        { from: 'queue', to: 'cloud', label: 'provision VM' },
        { from: 'wf', to: 'gw', label: 'commands' },
        { from: 'gw', to: 'agent', label: 'gRPC stream' },
        { from: 'agent', to: 'gw', label: 'heartbeat' },
        { from: 'gw', to: 'redis', label: 'node health' },
        { from: 'health', to: 'redis', label: 'detect failures' },
        { from: 'health', to: 'recon', label: 'replace_node' },
        { from: 'agent', to: 's3', label: 'snapshots' },
        { from: 'wf', to: 'kafka', label: 'events' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['provision', 'scale', 'replace', 'rolling upgrade', 'backup', 'restore'] },
      { dimension: 'API design', keywords: ['put /v1/clusters', 'generation', '/operations', 'dry_run', 'grpc', 'idempotent'] },
      { dimension: 'Database design', keywords: ['spec', 'status', 'cluster_locks', 'operation_steps', 'lease', 'postgres'] },
      { dimension: 'Scalability', keywords: ['cell', 'reconcil', 'workflow', 'agent gateway', 'rate limit', 'concurrency limit'] },
      { dimension: 'Fault tolerance', keywords: ['static stability', 'data plane', 'health gate', 'rollback', 'resum', 'correlated failure'] },
      { dimension: 'Concurrency', keywords: ['lock', 'fencing token', 'serialized', 'optimistic', 'epoch'] },
      { dimension: 'Trade-offs', keywords: ['declarative', 'imperative', 'etcd', 'temporal', 'blast radius'] },
      { dimension: 'Communication', keywords: ['out of scope', 'never in data path', 'quorum', 'trade-off', 'safety'] },
    ],
    followUps: [
      'The control plane is completely down for 2 hours. What still works and what does not?',
      'Walk through replacing a dead node in a 3-AZ, RF=3 cluster step by step. Which safety checks run before each step?',
      'Two engineers start an upgrade and a scale-out on the same cluster at the same time. What happens?',
      'A workflow worker pauses for 6 minutes (GC) and its lease expires; another worker takes over. How do you prevent both from acting?',
      'An entire AZ goes down. Why might automatic replacement make things worse, and what do you do instead?',
      'How would you implement point-in-time restore for a 50 TB cluster within 1 hour?',
    ],
    whatIf: [
      'A new engine version corrupts SSTables on 1 in 1,000 nodes, only visible after 6 hours.',
      'The cloud provider has no capacity for your instance type in one AZ for a day.',
      'A bug in the reconciler computes desired nodes = 0 for 50 clusters.',
      'A multi-region cluster needs a schema change that must be applied consistently in 4 regions.',
      'Agents on 20% of nodes stop heartbeating after a TLS certificate expires.',
    ],
    next: ['cluster-health-monitoring', 'ab-testing-platform'],
  },
];
