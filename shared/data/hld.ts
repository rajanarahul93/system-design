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

export const hld: Problem[] = [
  // ───────────────────────────────────────────── URL Shortener
  {
    slug: 'url-shortener',
    kind: 'HLD',
    title: 'URL Shortener',
    difficulty: 'Easy',
    tags: ['caching', 'sharding', 'database-indexing', 'api-design', 'scalability'],
    companies: ['Google', 'Amazon', 'Microsoft', 'Bitly', 'Uber'],
    summary: 'Design a read-heavy service like bit.ly that maps 7-char codes to long URLs at 100k+ redirects/s.',
    statement: `## Design a URL Shortener (bit.ly / tinyurl)

Users submit a long URL and receive a short link such as **sho.rt/aZ3k9Qx**. Anyone who opens the short link is redirected to the original URL.

Design the service for **100M new links per day** and a **100:1 read-to-write ratio**. Cover code generation, storage, the redirect hot path, custom aliases, expiry and click analytics.

Focus on: how you generate unique, non-guessable short codes without coordination bottlenecks, and how you keep redirect latency low globally.`,
    functional: [
      'Create a short URL for a given long URL; return a 7-character base62 code',
      'Redirect GET /{code} to the long URL with HTTP 301/302',
      'Optional custom alias (e.g. sho.rt/summer-sale) if not already taken',
      'Optional expiry time per link; expired links return 410 Gone',
      'Per-link click analytics: total clicks, by country, referrer, device, per day',
      'Authenticated users can list, update destination of, and delete their links',
      'Same long URL from the same user may return the existing code (dedupe per user)',
    ],
    nonFunctional: [
      'p99 redirect latency < 50ms at the edge region, < 10ms server time on cache hit',
      'Redirect availability 99.99% (≈ 52 min downtime/yr); creation 99.9%',
      'Sustain 350k redirects/s peak and 3.5k creates/s peak',
      'Links durable for 5+ years; zero code collisions',
      'Codes not sequentially enumerable (no trivially guessable next link)',
      'Analytics may lag by up to 1 minute (eventually consistent)',
    ],
    clarifyingQuestions: [
      { q: 'What is the write and read volume?', a: '100M new links/day; 10B redirects/day (100:1). Peak is ~3x average.' },
      { q: 'How long are links retained?', a: 'Default forever (retain at least 5 years); users may set an expiry.' },
      { q: 'Do we need custom aliases?', a: 'Yes, for logged-in users, 4-30 chars, first-come-first-served.' },
      { q: '301 or 302 redirects?', a: '302 by default so every click reaches us for analytics; 301 opt-in for SEO users who do not need analytics.' },
      { q: 'Is analytics real-time?', a: 'Near real-time: dashboard may lag up to 1 minute.' },
      { q: 'Can the destination of a link be edited?', a: 'Yes by its owner; changes must propagate within ~1 minute (bounded cache TTL).' },
      { q: 'Abuse concerns?', a: 'Yes: rate-limit creation per IP/API key and scan URLs against a malware/phishing list.' },
    ],
    hints: [
      'Start with the numbers: 100M writes/day and 100:1 reads. What is the peak redirect QPS, and how many characters of base62 do you need for 5+ years of links?',
      'You need just two core APIs: POST /urls (create) and GET /{code} (redirect). Which status code do you return and why does it matter for analytics?',
      'The data is a simple key-value lookup by code with no joins. Which store gives single-digit ms point reads and scales horizontally? How do you enforce alias uniqueness?',
      'Separate the write path (create, key generation) from the read path (redirect). Where does a key-generation service or counter-range allocator fit to avoid collisions without a central lock?',
      'Redirects are extremely read-heavy and skewed (hot links). Put Redis in front of the KV store, shard by code with consistent hashing, and push click events to Kafka instead of writing analytics synchronously.',
      'What happens if the key generator dies, a cache node fails, or one link goes viral at 50k QPS? Think pre-allocated ranges, replica reads, request coalescing and local in-process caches.',
    ],
    sections: sections(
      `
- **Core:** shorten, redirect, custom alias, expiry, delete/update by owner.
- **Analytics:** clicks by day, country, referrer, device; eventually consistent.
- **Out of scope:** link previews, QR codes, A/B routing (mention as extensions).
- **Key NFRs:** read-heavy (100:1), low-latency redirect, high availability, unguessable codes, durability for years.
`,
      `
**Code space:** base62 with 7 chars = 62^7 ≈ **3.5 trillion** codes.
Links over 10 years = 100M × 365 × 10 = **365B** → 7 chars gives ~10x headroom.

**Storage per link:** code 7B + long URL ~200B + owner_id 8B + created/expiry 16B + metadata ≈ **500 B** with index overhead.

~~~
100M links/day × 500 B = 50 GB/day
50 GB × 365            = ~18 TB/year
5 years                = ~90 TB (×3 replicas = 270 TB raw)
~~~

**Click events:** 10B/day × 100 B = 1 TB/day raw → compress to ~150 GB/day in Parquet on S3.

**Cache:** 20% of daily-active links serve 80% of traffic. Say 1B distinct links hit per day × 20% × 500 B = **100 GB** Redis → a 6-node cluster (with replicas) handles it.
`,
      `
~~~
Writes: 100M / 86,400 s     ≈ 1,160 creates/s   (peak ×3 ≈ 3.5k/s)
Reads : 10B  / 86,400 s     ≈ 116k redirects/s  (peak ×3 ≈ 350k/s)
~~~

**Bandwidth:**
- Redirect response ≈ 500 B (headers + Location) → 116k × 500 B ≈ **58 MB/s** egress avg, ~175 MB/s peak.
- Create request ≈ 1 KB → 1.2 MB/s ingress (negligible).

**Cache hit target 90%+** → DB sees ~12k reads/s avg, ~35k peak — comfortably within a 12-partition DynamoDB table or a 6-node Cassandra cluster.
`,
      `
~~~http
POST /v1/urls
Authorization: Bearer <token>        (optional; anonymous allowed with stricter rate limit)
Idempotency-Key: <uuid>
{ "long_url": "https://...", "custom_alias": "summer-sale", "expires_at": "2027-01-01T00:00:00Z" }
→ 201 { "code": "aZ3k9Qx", "short_url": "https://sho.rt/aZ3k9Qx", "expires_at": ... }
→ 409 alias taken, 422 invalid/malicious URL, 429 rate limited

GET /{code}
→ 302 Location: <long_url>   Cache-Control: private, max-age=60
→ 404 unknown, 410 expired

PATCH  /v1/urls/{code}   { "long_url": ... }   (owner only)
DELETE /v1/urls/{code}                          (owner only, soft delete)
GET    /v1/urls/{code}/stats?from=&to=&group_by=country
GET    /v1/users/me/urls?cursor=&limit=50
~~~

- **302 vs 301:** 301 is cached by browsers forever → we lose analytics and cannot change the destination. Default 302.
- Cursor pagination for listing; idempotency key so client retries do not create duplicate codes.
`,
      `
| Need | Choice | Why |
|---|---|---|
| code → URL lookup | **DynamoDB** (or Cassandra) | Pure KV, single-digit ms, horizontal scale, conditional writes for alias uniqueness |
| user → their links | GSI on owner_id (or separate table) | List by owner without scatter-gather |
| Hot redirect cache | **Redis Cluster** | Sub-ms reads, LRU eviction |
| Click analytics | Kafka → S3 Parquet + ClickHouse/Druid | Append-only, columnar aggregation |

A relational DB works for the first ~1B rows but the access pattern has no joins and needs linear write scaling — a KV store is the boring, correct choice.
`,
      `
~~~sql
-- urls (partition key: code)
code         VARCHAR(30)  PRIMARY KEY   -- base62 or custom alias
long_url     TEXT         NOT NULL
owner_id     BIGINT       NULL
created_at   TIMESTAMP
expires_at   TIMESTAMP    NULL          -- DynamoDB TTL attribute
is_deleted   BOOLEAN
redirect_type SMALLINT    DEFAULT 302

-- GSI: owner_id + created_at DESC  (list my links)
-- Optional: dedupe table hash(owner_id, long_url) → code

-- click_events (S3/Parquet, partitioned by dt/hour)
code, ts, country, referrer_domain, device, ua_family, ip_hash
~~~

Custom alias insert uses a **conditional put** (attribute_not_exists(code)) → atomic uniqueness without locks.
`,
      `
**Write path:** Client → LB → API Gateway (auth, rate limit) → **Shortener Service** → takes next code from its locally cached range from the **Key Generation Service** → conditional put into DynamoDB → returns short URL.

**Read path:** Client → LB → **Redirect Service** → in-process LRU → Redis → DynamoDB on miss (read-through, populate cache) → 302. It emits a click event to **Kafka** asynchronously (fire-and-forget, buffered).

**Analytics:** Kafka consumers enrich (GeoIP, UA parsing), write raw events to S3 and roll up per-minute counters into ClickHouse for the stats API.

**Key generation:** a counter-range allocator (ZooKeeper/etcd or a DynamoDB atomic counter) hands each Shortener instance a block of 10k IDs. IDs are permuted (e.g. Feistel cipher / multiply by a large odd number mod 62^7) then base62-encoded → unique and non-sequential with zero per-request coordination.
`,
      `
- **Tiered:** in-process LRU (10k hottest codes, 5s TTL) → Redis Cluster (100 GB, TTL 24h, LRU) → DynamoDB.
- **Read-through** on redirect; on PATCH/DELETE, **delete** the Redis key and rely on short local TTL for convergence (≤ 5s).
- **Negative caching:** cache 404s for 60s to absorb scanners probing random codes.
- **Hot keys:** a viral code at 50k QPS would melt one Redis shard → in-process cache absorbs it; optionally replicate hot keys with suffixed keys (code#1..#N).
- **Request coalescing (singleflight)** on cache miss so a stampede only issues one DB read.
`,
      `
- **GeoDNS / anycast** routes users to the nearest region.
- L7 load balancer (ALB/Envoy) with **round-robin / least-connections**; services are stateless, so any instance serves any request.
- Separate target groups for redirect vs. create so a creation spike (spam wave) cannot starve redirects.
- Health checks every 5s; eject instance after 2 consecutive failures.
`,
      `
- **Kafka topic "clicks"** partitioned by code (keeps per-link ordering, enables per-key aggregation), 7-day retention, RF=3.
- Redirect service publishes asynchronously with batching (linger.ms=5) — redirects never wait on analytics.
- If Kafka is unavailable, buffer in memory up to N MB then drop and count dropped events (analytics is best-effort; redirect is not).
- Separate topic "url.events" (created/updated/deleted) for cache invalidation in other regions and malware rescans.
`,
      `
- DynamoDB partitions on code automatically; for Cassandra, **consistent hashing** on code with vnodes.
- Because codes are permuted, writes spread uniformly — no hot partition from sequential IDs.
- Redis Cluster: 16,384 hash slots across 6 primaries.
- **Do not** shard by owner_id for the redirect table (redirects only know the code); keep owner listing in a GSI.
`,
      `
- DynamoDB: 3 AZ synchronous replication by default; **Global Tables** for multi-region active-active (last-writer-wins is fine — a code is written once).
- Redis: 1 replica per primary, automatic failover (Sentinel/cluster mode).
- Kafka: RF=3, min.insync.replicas=2, acks=all for url.events; acks=1 acceptable for clicks.
`,
      `
- Redirect responses can be cached at the CDN edge (CloudFront/Fastly) for popular links with **short TTL (60s)** — massive offload for viral links at the cost of analytics accuracy; count edge hits via CDN logs shipped to Kafka.
- The marketing site and dashboard static assets are served from CDN.
- Edge workers (Cloudflare Workers / Lambda@Edge) can hold a KV replica of the top 1M codes for ~5ms global redirects.
`,
      `
- Code → URL mapping is write-once, so **eventual consistency** across regions is acceptable; a new link may 404 for <1s in a far region → mitigate by reading from the home region on miss (or embed region in the code).
- Alias uniqueness needs **strong consistency** on a single key: conditional write in the home region.
- Edits/deletes converge within cache TTL (≤ 60s) — documented behavior.
- Analytics: eventually consistent, ~1 minute lag.
`,
      `
- Redirect path depends only on Redis + DynamoDB; analytics, auth and creation can be down without affecting redirects.
- Multi-AZ everything; multi-region active-active via Global Tables + GeoDNS failover.
- Degrade gracefully: if DynamoDB is slow, serve from cache only and return 503 for misses rather than queueing.
- Target 99.99% for redirect: no single region or AZ is required.
`,
      `
- **Key Generation Service down:** each Shortener holds a pre-fetched range (10k codes); allocator is replicated (etcd quorum). Lost ranges on crash just waste IDs — 3.5T space makes this irrelevant.
- **Redis node loss:** replica promoted in seconds; misses fall through to DB (DB provisioned for 2x normal miss rate).
- **Kafka down:** redirects continue; click events dropped with metrics.
- **Bad deploy:** canary 1% traffic, automatic rollback on 5xx/latency SLO burn.
`,
      `
- Stateless services scale horizontally behind the LB with autoscaling on CPU/RPS.
- 10x growth (1M redirects/s): add Redis shards, rely more on CDN edge caching and in-process caches; DynamoDB on-demand scales partitions.
- Analytics scales via Kafka partitions + more consumers; ClickHouse cluster sharded by code.
`,
      `
- **Hot links** → in-process cache + CDN edge.
- **Central counter** → replaced by range allocation; never a per-request call.
- **Cache stampede after a Redis failover** → singleflight + jittered TTLs.
- **Malicious URL scanning** on create adds latency → do it async: create immediately, scan in background, disable link if flagged.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Code generation | Hash(long_url) truncated | Counter range + permutation | **B**: no collision handling, no retries |
| Redirect code | 301 (cacheable, cheap) | 302 (analytics, editable) | **302** default |
| Store | Postgres | DynamoDB/Cassandra | **KV**: access pattern is pure point lookup |
| Analytics write | Sync DB increment | Async Kafka | **Async**: keeps p99 low, tolerates loss |
| Edge caching | Accurate analytics | Lower latency/cost | Short TTL + CDN log ingestion |
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'Browser / API client', kind: 'client' },
        { id: 'cdn', label: 'CDN (edge redirect cache)', kind: 'cdn' },
        { id: 'lb', label: 'Load Balancer (GeoDNS + L7)', kind: 'loadbalancer' },
        { id: 'gw', label: 'API Gateway', kind: 'apigateway' },
        { id: 'rl', label: 'Rate Limiter', kind: 'ratelimiter' },
        { id: 'write', label: 'Shortener Service', kind: 'microservice' },
        { id: 'kgs', label: 'Key Generation Service (ranges)', kind: 'microservice' },
        { id: 'read', label: 'Redirect Service', kind: 'microservice' },
        { id: 'redis', label: 'Redis (url cache)', kind: 'redis' },
        { id: 'db', label: 'DynamoDB (code → long_url)', kind: 'dynamodb' },
        { id: 'kafka', label: 'Kafka (click events)', kind: 'kafka' },
        { id: 'analytics', label: 'Analytics Consumer', kind: 'worker' },
        { id: 's3', label: 'S3 (click log, Parquet)', kind: 's3' },
      ],
      edges: [
        { from: 'client', to: 'cdn', label: 'GET /{code}' },
        { from: 'cdn', to: 'lb', label: 'cache miss' },
        { from: 'client', to: 'lb', label: 'POST /urls' },
        { from: 'lb', to: 'gw', label: 'HTTPS' },
        { from: 'gw', to: 'rl', label: 'check quota' },
        { from: 'gw', to: 'write', label: 'create' },
        { from: 'gw', to: 'read', label: 'redirect' },
        { from: 'write', to: 'kgs', label: 'fetch ID range' },
        { from: 'write', to: 'db', label: 'conditional put' },
        { from: 'read', to: 'redis', label: 'read-through' },
        { from: 'read', to: 'db', label: 'on miss' },
        { from: 'read', to: 'kafka', label: 'publish click' },
        { from: 'kafka', to: 'analytics', label: 'consume' },
        { from: 'analytics', to: 's3', label: 'write Parquet' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['redirect', 'custom alias', 'expiry', 'ttl', 'analytics', 'clicks'] },
      { dimension: 'Requirement coverage', keywords: ['qps', '100:1', 'read-heavy', 'storage', 'tb', 'peak'] },
      { dimension: 'API design', keywords: ['post /urls', 'get /{code}', '302', '301', 'idempotency', '409', '410'] },
      { dimension: 'Database design', keywords: ['key-value', 'dynamodb', 'cassandra', 'conditional write', 'primary key', 'code'] },
      { dimension: 'Scalability', keywords: ['base62', 'counter', 'range', 'key generation', 'kgs', 'snowflake', 'permutation'] },
      { dimension: 'Scalability', keywords: ['cache', 'redis', 'read-through', 'lru', 'hot key', 'cdn'] },
      { dimension: 'Scalability', keywords: ['shard', 'consistent hashing', 'partition', 'stateless', 'horizontal'] },
      { dimension: 'Fault tolerance', keywords: ['replica', 'multi-az', 'failover', 'global tables', 'multi-region', 'degrade'] },
      { dimension: 'Trade-offs', keywords: ['eventual consistency', 'collision', 'hash vs counter', '301 vs 302', 'async analytics', 'kafka'] },
    ],
    followUps: [
      'Traffic grows 10x to 1M redirects/s. What breaks first and how do you fix it?',
      'One link goes viral at 200k QPS from a Super Bowl ad. Walk me through the hot-key path.',
      'How do you guarantee two Shortener instances never hand out the same code, even across regions?',
      'Why not MD5(long_url) and take 7 chars? Quantify the collision probability at 10B links.',
      'How would you make the analytics count exactly-once rather than at-least-once?',
      'A user edits the destination of a link. How quickly do all regions see it, and why?',
      'How do you prevent the service from being used for phishing at scale?',
      'How would you delete expired links efficiently at billions of rows?',
    ],
    whatIf: [
      'A single short link receives 50% of all traffic for an hour.',
      'The Key Generation Service cluster loses quorum for 20 minutes.',
      'A competitor scrapes you by enumerating random 7-char codes at 100k QPS.',
      'Legal requires deleting all links of a user within 24h across all regions and caches.',
      'You must support 5-character codes for a premium tier.',
    ],
    next: ['distributed-rate-limiter', 'twitter'],
  },
  // ───────────────────────────────────────────── WhatsApp
  {
    slug: 'whatsapp',
    kind: 'HLD',
    title: 'WhatsApp',
    difficulty: 'Hard',
    tags: ['message-queues', 'consistency', 'availability', 'storage', 'scalability'],
    companies: ['Facebook', 'Microsoft', 'Amazon', 'Uber', 'Atlassian'],
    summary: 'Design a 1:1 and group messenger for 2B users with delivery receipts, offline delivery, media and E2E encryption.',
    statement: `## Design WhatsApp

Design a mobile-first messaging system supporting **1:1 chats, group chats (up to 1,024 members), media sharing, delivery/read receipts, presence (last seen) and offline delivery** for **2B users**.

Messages are end-to-end encrypted; the server stores a message only until it is delivered to every recipient device.

Focus on: the persistent connection layer, routing a message to the right gateway, ordering, at-least-once delivery with de-duplication, and group fan-out.`,
    functional: [
      'Send and receive 1:1 text messages in real time',
      'Group chats up to 1,024 members with admin controls',
      'Message states: sent (1 tick), delivered (2 ticks), read (blue ticks)',
      'Offline delivery: messages queued and delivered when the device reconnects',
      'Media messages (image, video, voice notes, documents up to 2 GB)',
      'Presence: online / last seen / typing indicator',
      'Multi-device: phone plus up to 4 linked devices',
      'Push notification when the app is in the background',
    ],
    nonFunctional: [
      'p99 end-to-end delivery latency < 500ms when both parties are online in the same region',
      '500M concurrent persistent connections; 1.2M messages/s average, 3.5M/s peak',
      'Never lose an acknowledged message (durable before ack to sender)',
      'Per-conversation ordering preserved; duplicates suppressed on client',
      '99.99% availability for the messaging path',
      'End-to-end encryption: server cannot read message content',
    ],
    clarifyingQuestions: [
      { q: 'How many users and messages?', a: '2B MAU, ~500M concurrently connected at peak, 100B messages/day.' },
      { q: 'Do we keep message history on the server?', a: 'No. Store only until delivered (max 30 days), history lives on devices / user backups.' },
      { q: 'Max group size?', a: '1,024 members. Larger broadcast is Channels, out of scope.' },
      { q: 'Is E2E encryption in scope?', a: 'Yes, Signal protocol; server handles key distribution (prekey bundles) but never plaintext.' },
      { q: 'Media sizes?', a: 'Average 200 KB images, up to 2 GB documents; media goes to blob storage, not through the chat socket.' },
      { q: 'Multi-region?', a: 'Yes; users are homed to the nearest region, cross-region messages are routed between data centers.' },
    ],
    hints: [
      'Quantify concurrent connections and messages per second first. How many connections can one gateway box hold, and how many boxes does that imply?',
      'Clients keep one long-lived WebSocket/MQTT-style connection. Define the frames: send(msg_id, to, ciphertext), ack, delivered, read. Why must the client generate msg_id?',
      'The server only needs a per-recipient inbox of undelivered messages plus a session registry (user/device → gateway). Which stores fit: Cassandra/HBase for inbox, Redis for sessions?',
      'Draw: client → gateway → chat/router service → (lookup session) → recipient gateway, or persist to inbox + push notification if offline. Where does group fan-out happen?',
      'Scale via sharding users across gateways and inbox partitions by recipient_id. Use Kafka or per-user queues for durable hand-off, and fan out groups server-side per member device.',
      'Consider gateway crashes (reconnect storms), duplicate delivery after retries, cross-region partitions, and a device offline for 30 days.',
    ],
    sections: sections(
      `
- 1:1 + group (≤1,024) messaging, receipts, presence, typing, offline queue, push, media, multi-device.
- **Server is a relay**, not an archive: E2E ciphertext stored until delivered.
- **Out of scope:** voice/video calls (mention WebRTC + TURN), Channels, payments, status/stories.
`,
      `
~~~
Messages: 100B/day, avg ciphertext + envelope ≈ 300 B
Inbox (undelivered) at any time: ~5% of a day ≈ 5B msgs × 300 B = 1.5 TB (×3 RF = 4.5 TB)
Media: 6B media/day × 200 KB avg = 1.2 PB/day ingress to blob storage
Media retention 30 days on server → ~36 PB hot (then deleted / cold)
Sessions: 500M connections × 100 B registry entry = 50 GB in Redis
~~~

**Gateways:** a tuned Erlang/Go box holds ~1–2M idle connections, but plan for **~200k active** to bound blast radius → 500M / 200k ≈ **2,500 gateway servers**.
`,
      `
~~~
Messages: 100B / 86,400     ≈ 1.16M msgs/s avg, ~3.5M/s peak
Group fan-out: assume 30% of msgs are group, avg 20 recipients
  → deliveries ≈ 0.7×1.16M + 0.3×1.16M×20 ≈ 7.8M deliveries/s
Receipts: each delivery generates ~2 receipts (delivered, read) → ~15M small frames/s
Bandwidth (text): 7.8M × 300 B ≈ 2.3 GB/s ≈ 19 Gbps
Media: 1.2 PB/day / 86,400 ≈ 14 GB/s ingress ≈ 110 Gbps (served via CDN)
~~~
`,
      `
**Persistent connection** (WebSocket over TLS, or Noise-encrypted custom protocol like WhatsApp's FunXMPP):

~~~
C→S  send      { msg_id: uuid, conv_id, to: [user_id], ciphertext, ts_client }
S→C  ack       { msg_id, server_ts, seq }                  // durable on server = 1 tick
S→C  message   { msg_id, from, conv_id, ciphertext, seq }
C→S  delivered { msg_id }  /  read { conv_id, up_to_seq }  // 2 ticks / blue ticks
C↔S  presence  { user_id, status }   typing { conv_id }
C→S  sync      { last_seq }                                // after reconnect
~~~

**REST:** POST /v1/media (pre-signed upload URL), GET /v1/keys/{user_id} (prekey bundle), POST /v1/groups, PATCH /v1/groups/{id}/members.

msg_id is **client-generated** → retries are idempotent end to end.
`,
      `
| Data | Store | Reason |
|---|---|---|
| Undelivered inbox per device | **Cassandra** (or HBase/RocksDB) | High write throughput, partition by recipient, TTL 30d |
| Session registry user/device → gateway | **Redis Cluster** | Sub-ms lookup, ephemeral, heartbeated |
| Users, groups, membership | **MySQL/Postgres** sharded by user_id/group_id | Relational, modest volume, strong consistency |
| Prekey bundles | Cassandra/MySQL | One-time keys consumed atomically |
| Media blobs | **S3**-like object store + CDN | Large immutable objects |
`,
      `
~~~sql
-- inbox (Cassandra) : partition = (user_id, device_id), clustering = seq ASC
user_id bigint, device_id int, seq bigint, msg_id uuid, sender_id bigint,
conv_id bigint, ciphertext blob, server_ts timestamp
PRIMARY KEY ((user_id, device_id), seq)   WITH default_time_to_live = 2592000

-- groups (MySQL, shard by group_id)
groups(group_id PK, name, created_by, created_at)
group_members(group_id, user_id, role, joined_at, PRIMARY KEY(group_id, user_id))

-- sessions (Redis)
HSET session:{user_id} {device_id} "gw-1734:conn-88123"   EXPIRE 120 (refreshed by heartbeat)
~~~

Delete inbox rows on delivered-ack (tombstones compacted; use TTL + time-window compaction).
`,
      `
1. Client holds a TLS socket to a **Chat Gateway** (stateful, connection-only, no business logic).
2. Gateway forwards **send** to the **Message Service**, which assigns a per-conversation sequence, writes to recipient inboxes in Cassandra, then acks the sender (1 tick).
3. Message Service looks up each recipient device in **Redis sessions**. Online → publish to that gateway via the internal router (Kafka partition per gateway, or direct gRPC). Offline → **Notification Service** sends APNs/FCM push.
4. Recipient gateway pushes the frame; client replies **delivered** → inbox row deleted, receipt routed back to sender.
5. **Group Service** expands membership (cached) and fans out per member device (sender-key encryption means one ciphertext per group).
6. Media: client uploads encrypted blob to **S3** via pre-signed URL, sends a message carrying the URL + key; recipients fetch via **CDN**.
`,
      `
- **Session registry** in Redis is the hottest read: cache user → gateway in the Message Service process for 30s with invalidation on reconnect.
- **Group membership** cached in Redis (group:{id}:members) — read on every group message.
- **Prekey bundles** cached; one-time keys popped atomically (LPOP).
- Media is cached at CDN edges; most media is viewed within minutes of sending, so a 24h edge TTL is effective.
`,
      `
- Clients connect via **L4 (TCP) load balancers** — L7 is pointless for long-lived encrypted sockets.
- Gateway selection: DNS gives the nearest region; LB uses least-connections. On deploy, **drain** gateways gradually (send reconnect hint with jittered backoff) to avoid thundering-herd reconnects.
- Internal services are stateless behind L7 (gRPC) with round-robin.
`,
      `
- **Kafka** between Message Service and delivery workers decouples write durability from delivery: topic partitioned by recipient_id keeps per-recipient ordering.
- Per-gateway delivery topics (or Redis Streams) so a gateway consumes only frames for its connections.
- Push notifications, receipts and analytics are separate topics with independent consumers and DLQs.
- At-least-once delivery + client de-dupe by msg_id = effectively-once UX.
`,
      `
- Users / inbox sharded by **user_id** (consistent hashing).
- Groups sharded by **group_id**; membership fan-out reads one shard.
- Sequence numbers are per conversation, allocated by the shard that owns the conversation → no global counter.
- Gateways are sharded implicitly by connection; the session registry is the index.
`,
      `
- Cassandra RF=3 across AZs, **LOCAL_QUORUM** writes before acking the sender → no acked message lost on single-node failure.
- MySQL primary + semi-sync replica per shard; read replicas for profile lookups.
- Redis sessions replicated but treated as soft state: losing it only causes extra pushes until clients re-register on heartbeat.
- Cross-region: user's home region owns their inbox; async replication for DR.
`,
      `
- Only **media** goes through the CDN; messages never do.
- Encrypted media is immutable and content-addressed (hash in URL) → long edge TTL, high hit ratio for group media.
- Thumbnails embedded inline in the message for instant preview.
`,
      `
- **Per-conversation ordering:** server-assigned seq per conv; clients render by seq and request gaps via sync(last_seq).
- **Delivery semantics:** at-least-once (retry until ack) + idempotent msg_id → no visible duplicates.
- **Receipts and presence:** eventually consistent; last-seen may be seconds stale.
- **Group membership changes** must be strongly consistent with sender-key rotation (a removed member must not decrypt later messages).
`,
      `
- Gateways hold no durable state: a crash only drops connections; clients reconnect to another gateway and **sync** from inbox.
- Multi-AZ Cassandra/MySQL; region-level failover by re-homing users via DNS.
- Graceful degradation: presence/typing can be shed under load before messages.
`,
      `
- **Sender retry:** no ack within 5s → resend with same msg_id.
- **Gateway death:** ~200k clients reconnect with exponential backoff + jitter; session registry TTL expires stale entries.
- **Message Service crash after inbox write but before routing:** recipient pulls on next sync or push wakes it up — inbox is the source of truth.
- **Poison messages:** DLQ after N retries; alert.
- **Hot group/celebrity contact:** fan-out bounded by 1,024 members; rate-limit per sender.
`,
      `
- Gateways scale linearly with connections (add boxes, update DNS/LB).
- Message Service and fan-out workers scale with Kafka partitions.
- Cassandra scales by adding nodes; inbox is small because it is drained on delivery.
- 10x: move from Redis session registry to a sharded in-memory registry co-located with routers; batch receipts.
`,
      `
- **Session lookup** on every delivery → local caching + gateway-affine routing.
- **Reconnect storms** after a regional blip → jittered backoff, connection admission control on gateways.
- **Receipt volume** exceeds message volume → batch read receipts (read up_to_seq).
- **Tombstones** from deleting delivered inbox rows → TWCS compaction, TTLs.
`,
      `
| Decision | Choice | Trade-off |
|---|---|---|
| Server-side history | Store until delivered | Cheap + private, but new devices need backup restore |
| Push vs pull | Push over socket, pull on reconnect | Complexity of two paths, but no lost messages |
| Group encryption | Sender keys | One ciphertext per group (cheap) vs. pairwise (stronger forward secrecy per member) |
| Delivery guarantee | At-least-once + de-dupe | Simpler than distributed exactly-once |
| Protocol | Custom binary over TLS | Smaller frames than JSON, more client complexity |
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'Mobile client', kind: 'client' },
        { id: 'lb', label: 'L4 Load Balancer', kind: 'loadbalancer' },
        { id: 'gw', label: 'Chat Gateway (WebSocket)', kind: 'webserver' },
        { id: 'msg', label: 'Message Service', kind: 'microservice' },
        { id: 'group', label: 'Group Service', kind: 'microservice' },
        { id: 'sessions', label: 'Redis (session registry)', kind: 'redis' },
        { id: 'inbox', label: 'Cassandra (undelivered inbox)', kind: 'cassandra' },
        { id: 'kafka', label: 'Kafka (delivery topics)', kind: 'kafka' },
        { id: 'delivery', label: 'Delivery Workers', kind: 'worker' },
        { id: 'push', label: 'Push Service (APNs/FCM)', kind: 'notification' },
        { id: 'users', label: 'MySQL (users, groups)', kind: 'mysql' },
        { id: 'media', label: 'S3 (encrypted media)', kind: 's3' },
        { id: 'cdn', label: 'CDN (media)', kind: 'cdn' },
      ],
      edges: [
        { from: 'client', to: 'lb', label: 'TLS socket' },
        { from: 'lb', to: 'gw', label: 'TCP' },
        { from: 'gw', to: 'msg', label: 'send frame' },
        { from: 'msg', to: 'inbox', label: 'write (quorum)' },
        { from: 'msg', to: 'group', label: 'expand members' },
        { from: 'group', to: 'users', label: 'read membership' },
        { from: 'msg', to: 'kafka', label: 'publish delivery' },
        { from: 'kafka', to: 'delivery', label: 'consume' },
        { from: 'delivery', to: 'sessions', label: 'lookup gateway' },
        { from: 'delivery', to: 'gw', label: 'route to recipient' },
        { from: 'delivery', to: 'push', label: 'offline → push' },
        { from: 'gw', to: 'sessions', label: 'register/heartbeat' },
        { from: 'client', to: 'media', label: 'pre-signed upload' },
        { from: 'client', to: 'cdn', label: 'fetch media' },
        { from: 'cdn', to: 'media', label: 'origin fetch' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['receipt', 'delivered', 'read', 'offline', 'group', 'presence', 'media'] },
      { dimension: 'Requirement coverage', keywords: ['concurrent connections', 'messages/s', 'qps', 'peak', '500m', 'storage'] },
      { dimension: 'API design', keywords: ['websocket', 'persistent connection', 'ack', 'msg_id', 'sync', 'last_seq', 'mqtt', 'xmpp'] },
      { dimension: 'Database design', keywords: ['cassandra', 'inbox', 'partition', 'user_id', 'ttl', 'hbase', 'sequence'] },
      { dimension: 'Scalability', keywords: ['gateway', 'session registry', 'redis', 'route', 'shard', 'consistent hashing'] },
      { dimension: 'Scalability', keywords: ['fan-out', 'group', 'kafka', 'queue', 'sender key', 'partition'] },
      { dimension: 'Fault tolerance', keywords: ['reconnect', 'backoff', 'jitter', 'at-least-once', 'retry', 'quorum', 'replica'] },
      { dimension: 'Concurrency', keywords: ['ordering', 'sequence', 'idempotent', 'de-dupe', 'dedup', 'duplicate'] },
      { dimension: 'Trade-offs', keywords: ['e2e', 'end-to-end encryption', 'signal', 'store until delivered', 'push notification', 'apns', 'fcm'] },
    ],
    followUps: [
      'A gateway with 200k connections crashes. Walk through what each affected client and the server do.',
      'How do you guarantee ordering in a group where three members send simultaneously?',
      'How do you deliver to a user with a phone and 4 linked devices, some offline?',
      'Sender and recipient are homed in different regions. How is the message routed, and what if the link between regions is down?',
      'How do you implement "last seen" for 2B users without a write storm?',
      'How do you remove a member from a group so they cannot read future messages?',
      'Message volume spikes 5x on New Year\'s Eve midnight in each timezone. How do you prepare?',
    ],
    whatIf: [
      'A region loses connectivity for 10 minutes and 100M clients reconnect simultaneously when it recovers.',
      'A device has been offline for 29 days with 40k pending messages.',
      'A 1,024-member group receives 50 messages/s during a live sports match.',
      'The session registry (Redis) is wiped by an operator error.',
      'Regulation requires storing message metadata (not content) for 90 days in one country.',
    ],
    next: ['chat-application', 'hld-notification-service'],
  },
  // ───────────────────────────────────────────── Instagram
  {
    slug: 'instagram',
    kind: 'HLD',
    title: 'Instagram',
    difficulty: 'Medium',
    tags: ['caching', 'cdn', 'storage', 'sharding', 'scalability'],
    companies: ['Facebook', 'Google', 'Amazon', 'Snap', 'Pinterest'],
    summary: 'Design a photo-sharing network: uploads, media processing, follow graph and a fast home feed for 500M DAU.',
    statement: `## Design Instagram

Users upload photos and short videos with captions, follow other users, and scroll a **home feed** of posts from people they follow. They can like and comment.

Design for **500M DAU**, **100M new posts/day**, and a feed that loads in under 300ms. Cover media upload and processing, storage and delivery, the follow graph, feed generation, and likes/comments counters.

Focus on: the media pipeline (resizing, CDN), feed generation (push vs pull, celebrities), and ID generation for sharded storage.`,
    functional: [
      'Upload a photo/video with caption, location, tags',
      'Follow / unfollow users; public and private accounts',
      'Home feed of posts from followed accounts, newest/ranked, infinite scroll',
      'Like and comment on posts; show counts',
      'User profile grid of their posts',
      'Media served in multiple resolutions for different devices',
      'Notifications for likes, comments, new followers',
    ],
    nonFunctional: [
      'Feed p99 latency < 300ms (excluding image download)',
      'Image first byte from CDN < 100ms for 95% of users',
      'Uploaded media never lost (11 nines durability)',
      'New post visible to followers\' feeds within 5s (eventual)',
      '99.95% availability for reads; uploads may degrade first',
      'Read:write ratio ~100:1 for feed vs posts',
    ],
    clarifyingQuestions: [
      { q: 'Scale?', a: '2B MAU, 500M DAU, 100M posts/day, each user opens feed ~20 times/day.' },
      { q: 'Photos only or also video?', a: 'Both; assume 80% photos (avg 2 MB original), 20% short videos (avg 20 MB). Reels out of scope.' },
      { q: 'Ranked or chronological feed?', a: 'Ranked, but candidate generation is the focus; ranking is a pluggable ML service.' },
      { q: 'Max followers?', a: 'Celebrities have up to 600M followers; median user ~150 followers.' },
      { q: 'Stories, DMs, search?', a: 'Out of scope; mention briefly.' },
      { q: 'Do counts need to be exact?', a: 'No, like counts may be approximate/stale by a few seconds.' },
    ],
    hints: [
      'Estimate uploads/s, media storage per year, and feed reads/s. Media dominates storage; feed dominates QPS.',
      'Design upload as two steps: get a pre-signed URL and upload directly to object storage, then create the post. Feed API should be cursor-paginated.',
      'Post metadata, users and follows are relational and need sharding (Instagram used sharded Postgres with 64-bit time-ordered IDs). Feeds are precomputed lists in Cassandra/Redis.',
      'Separate services: Upload/Media, Post, Graph, Feed, and a Media Processing worker pipeline that creates renditions and pushes to CDN.',
      'Fan-out on write for normal users into feed caches; fan-out on read for celebrities, merged at read time. Counters via Redis + async aggregation.',
      'What if the processing pipeline backs up, a celebrity posts, or a feed shard is down? Consider queues with backpressure and serving stale feeds.',
    ],
    sections: sections(
      `
- Post photo/video, follow graph, ranked home feed, likes/comments, profile grid, notifications.
- **Non-goals:** Stories, Reels, DMs, Explore/search (mention they reuse the media + graph infra).
- **Key NFRs:** low-latency feed, global image delivery, media durability, eventual consistency OK.
`,
      `
~~~
Posts: 100M/day; 80M photos × 2 MB + 20M videos × 20 MB
  original media/day = 160 TB + 400 TB = 560 TB
Renditions (photo: 3 sizes ≈ +50%; video: 3 bitrates ≈ +100%) → ~1 PB/day stored
Per year ≈ 365 PB  (hot tier 30 days, then infrequent-access / cold)

Post metadata: 100M × 1 KB = 100 GB/day → 36 TB/yr
Follows: 2B users × 150 avg = 300B edges × 16 B ≈ 5 TB (×2 for both directions)
Feed cache: 500M DAU × 500 post IDs × 8 B = 2 TB in Redis/Cassandra
~~~
`,
      `
~~~
Uploads:     100M / 86,400        ≈ 1.2k posts/s (peak ~5k/s)
Feed loads:  500M × 20 / 86,400   ≈ 115k req/s (peak ~350k/s)
Likes:       500M × 10 / 86,400   ≈ 58k writes/s
Fan-out:     1.2k posts/s × 150 followers ≈ 180k feed inserts/s

Upload ingress: 560 TB/day / 86,400 ≈ 6.5 GB/s ≈ 52 Gbps
Image egress: 115k feed loads × 10 images × 150 KB (mobile size) ≈ 170 GB/s ≈ 1.4 Tbps → CDN
~~~
`,
      `
~~~http
POST /v1/media/uploads           → { upload_id, presigned_url, expires_in }
PUT  <presigned_url>             (client → S3 directly, multipart for video)
POST /v1/posts  { upload_ids:[], caption, location_id }  Idempotency-Key
     → 202 { post_id, status: "processing" }
GET  /v1/feed?cursor=<opaque>&limit=20
     → { items:[{post_id, author, media:{thumb, medium, full}, like_count, liked_by_me}], next_cursor }
GET  /v1/users/{id}/posts?cursor=
POST /v1/users/{id}/follow    DELETE /v1/users/{id}/follow
POST /v1/posts/{id}/likes     DELETE /v1/posts/{id}/likes
POST /v1/posts/{id}/comments  { text }
~~~
Responses return CDN URLs for each rendition; the client picks based on screen density.
`,
      `
| Data | Store | Why |
|---|---|---|
| Users, posts metadata, comments | **PostgreSQL**, sharded (logical shards → physical hosts) | Relational, transactions per shard, proven at Instagram |
| Follow graph | Postgres shards (or a graph store like TAO) + Redis cache | Adjacency lists by user_id |
| Home feed lists | **Cassandra** / Redis | Wide row per user, time-ordered post IDs |
| Likes counters | **Redis** + periodic flush to Postgres | High write rate |
| Media | **S3** + CDN | Immutable blobs, 11 nines durability |
| Search/Explore | Elasticsearch | Out of scope |
`,
      `
~~~sql
-- ID: 64-bit = 41 bits ms timestamp | 13 bits logical shard id | 10 bits sequence
users(user_id PK, username UNIQUE, name, bio, is_private, created_at)
posts(post_id PK, author_id, caption, media_keys JSONB, location_id, created_at, status)
  INDEX (author_id, post_id DESC)            -- profile grid
follows(follower_id, followee_id, created_at, PRIMARY KEY (follower_id, followee_id))
followers(followee_id, follower_id, created_at, PRIMARY KEY (followee_id, follower_id))
likes(post_id, user_id, created_at, PRIMARY KEY (post_id, user_id))
comments(comment_id PK, post_id, author_id, text, created_at) INDEX (post_id, comment_id)

-- feed (Cassandra)
feed(user_id, post_id timeuuid, author_id, PRIMARY KEY (user_id, post_id)) WITH CLUSTERING ORDER BY (post_id DESC)
~~~
Posts are co-located with their author's shard (shard id embedded in post_id) → profile grid is one shard.
`,
      `
**Upload:** client → API → Upload Service issues pre-signed S3 URL → client uploads → S3 event → **Kafka media.uploaded** → **Media Processing workers** (resize 3 sizes, strip EXIF, transcode video, perceptual hash for abuse) → write renditions → mark ready.

**Post create:** Post Service writes metadata to the author's Postgres shard, publishes **post.created**.

**Fan-out:** Fan-out workers read followers from the Graph Service and insert post_id into each follower's feed row (skip if author is a celebrity >1M followers).

**Feed read:** Feed Service reads precomputed IDs from feed store, merges recent posts from followed celebrities (pull), calls Ranking Service, hydrates post objects from cache, returns CDN URLs.
`,
      `
- **Post object cache** (Memcached/Redis): post_id → hydrated post, TTL 1h; hit ratio > 95% because feeds are dominated by recent posts.
- **Feed cache:** Redis list of the latest 500 post IDs per active user; cold users rebuilt on demand from Cassandra.
- **Counters:** INCR in Redis, flushed to Postgres every few seconds; displayed counts are approximate.
- **Graph cache:** follower/followee lists for active users.
- **Lease / thundering herd protection** on hot posts (Memcache leases as in Facebook's paper).
`,
      `
- GeoDNS → regional L7 LB → API tier (stateless).
- Uploads routed to a dedicated pool (long-lived connections, large bodies) so they do not starve feed APIs.
- Least-outstanding-requests balancing for Feed Service (variable latency due to hydration).
`,
      `
- **media.uploaded** → processing workers (CPU/GPU heavy, autoscaled on lag).
- **post.created** → fan-out workers, notification service, search indexer, abuse scanning.
- **like.created** → counter aggregation, notifications (batched: "X and 20 others liked").
- Kafka partitioned by author_id for post events (ordering per author), by post_id for likes.
- Backpressure: if fan-out lags, feeds are still correct via pull fallback for missing recent posts.
`,
      `
- **Logical shards** (e.g. 8,192) mapped to physical Postgres hosts; move logical shards to rebalance without re-hashing.
- Users/posts/follows by **user_id**; likes and comments by **post_id**.
- Feed store partitioned by user_id; Cassandra token ring with consistent hashing.
- Media keys are random UUID prefixes → S3 partitions spread evenly.
`,
      `
- Postgres: primary + 2 streaming replicas per shard; reads of profiles/posts go to replicas (read-your-writes for the author via primary pinning for 10s).
- Cassandra RF=3 per region.
- S3: cross-region replication for originals; renditions can be regenerated.
- Multi-region: home region per user for writes, async replication for reads elsewhere.
`,
      `
- All media served from CDN (Akamai/CloudFront/own edge) with immutable URLs (content hash) → TTL 1 year.
- Pre-warm CDN for celebrity posts (push renditions to edge on publish).
- Serve WebP/AVIF by Accept header; responsive sizes cut egress ~40%.
- Origin shield layer to collapse misses before S3.
`,
      `
- **Eventual consistency** for feeds, counts, and follower lists — a post may appear in followers\' feeds a few seconds late.
- **Read-your-writes** for the author: their own post appears immediately (served from primary / client-side insertion).
- Unique constraints (username) are strongly consistent within the user shard + a global username index.
- Unfollow must remove posts from feed lazily (filter at read time against current follow set).
`,
      `
- Reads (feed, media) prioritized: if Postgres primary fails, replicas keep serving reads while failover completes (~30s).
- Degrade: if Ranking Service is slow, fall back to chronological; if fan-out lags, use pull.
- Upload path can return 503 with client retry; never block feed.
`,
      `
- **Media processing failure:** Kafka retry with exponential backoff, DLQ, post stays in "processing" and user sees a retry option.
- **Fan-out worker crash:** consumer group rebalances; inserts are idempotent (same post_id key).
- **Cache cluster loss:** feeds rebuilt from Cassandra; post objects from Postgres replicas with request coalescing.
- Originals stored before acking upload → no data loss.
`,
      `
- API and workers stateless → horizontal autoscaling.
- Feed write amplification capped by the celebrity threshold.
- Postgres scales by adding physical hosts and moving logical shards.
- 10x users: regionalize feeds, more aggressive tiered storage for old media (S3 IA/Glacier after 90 days, ~60% cheaper).
`,
      `
- **Celebrity fan-out:** 600M inserts per post → switch to pull for accounts >1M followers.
- **Hot post counters:** single Redis key at 100k likes/s → shard counter (post:{id}:likes:{0..15}) and sum.
- **Hydration fan-out:** 20 posts × author + counts → batch multi-get.
- **Image egress cost** → modern codecs and CDN.
`,
      `
| Decision | Options | Choice |
|---|---|---|
| Feed generation | push (fast reads, heavy writes) / pull (cheap writes, slow reads) | **Hybrid** by follower count |
| Metadata DB | Cassandra / sharded Postgres | **Postgres**: relational, transactions, mature ops |
| IDs | UUID / Snowflake-style | **Time-ordered 64-bit with shard id** — sortable + routable |
| Counters | exact SQL count / approximate Redis | **Approximate**, async reconciled |
| Upload | through API / direct to S3 | **Direct** via pre-signed URL — no API bandwidth |
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'Mobile app', kind: 'client' },
        { id: 'cdn', label: 'CDN (images/video)', kind: 'cdn' },
        { id: 'lb', label: 'Load Balancer', kind: 'loadbalancer' },
        { id: 'gw', label: 'API Gateway', kind: 'apigateway' },
        { id: 'upload', label: 'Upload Service', kind: 'microservice' },
        { id: 'post', label: 'Post Service', kind: 'microservice' },
        { id: 'feed', label: 'Feed Service', kind: 'microservice' },
        { id: 'graph', label: 'Graph Service', kind: 'microservice' },
        { id: 's3', label: 'S3 (originals + renditions)', kind: 's3' },
        { id: 'media', label: 'Media Processing Workers', kind: 'worker' },
        { id: 'pg', label: 'PostgreSQL (sharded users/posts)', kind: 'postgres' },
        { id: 'kafka', label: 'Kafka (post.created)', kind: 'kafka' },
        { id: 'fanout', label: 'Fan-out Workers', kind: 'worker' },
        { id: 'feedstore', label: 'Cassandra (feed lists)', kind: 'cassandra' },
        { id: 'cache', label: 'Redis (post + feed cache)', kind: 'redis' },
      ],
      edges: [
        { from: 'client', to: 'lb', label: 'HTTPS' },
        { from: 'lb', to: 'gw', label: 'route' },
        { from: 'gw', to: 'upload', label: 'get presigned URL' },
        { from: 'client', to: 's3', label: 'direct upload' },
        { from: 's3', to: 'media', label: 'object created event' },
        { from: 'media', to: 's3', label: 'write renditions' },
        { from: 'gw', to: 'post', label: 'create post' },
        { from: 'post', to: 'pg', label: 'write' },
        { from: 'post', to: 'kafka', label: 'publish post.created' },
        { from: 'kafka', to: 'fanout', label: 'consume' },
        { from: 'fanout', to: 'graph', label: 'get followers' },
        { from: 'fanout', to: 'feedstore', label: 'fan-out insert' },
        { from: 'gw', to: 'feed', label: 'GET /feed' },
        { from: 'feed', to: 'cache', label: 'read-through' },
        { from: 'feed', to: 'feedstore', label: 'read IDs' },
        { from: 'client', to: 'cdn', label: 'fetch media' },
        { from: 'cdn', to: 's3', label: 'origin' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['upload', 'feed', 'follow', 'like', 'comment', 'profile'] },
      { dimension: 'Requirement coverage', keywords: ['dau', 'qps', 'pb', 'storage', 'bandwidth', 'peak'] },
      { dimension: 'API design', keywords: ['presigned', 'pre-signed', 'cursor', 'pagination', 'post /posts', 'get /feed'] },
      { dimension: 'Database design', keywords: ['postgres', 'shard', 'snowflake', 'id', 'follows', 'cassandra', 'feed table'] },
      { dimension: 'Scalability', keywords: ['fan-out', 'fan-out on write', 'fan-out on read', 'hybrid', 'celebrity', 'push', 'pull'] },
      { dimension: 'Scalability', keywords: ['cdn', 'renditions', 'resize', 'thumbnail', 's3', 'object storage'] },
      { dimension: 'Scalability', keywords: ['cache', 'redis', 'memcached', 'counter', 'hydrate'] },
      { dimension: 'Fault tolerance', keywords: ['kafka', 'queue', 'retry', 'dlq', 'replica', 'failover'] },
      { dimension: 'Trade-offs', keywords: ['eventual consistency', 'read-your-writes', 'approximate', 'ranking', 'chronological'] },
    ],
    followUps: [
      'A celebrity with 600M followers posts. Walk me through exactly what happens.',
      'How would you generate globally unique, time-sortable IDs without a central service?',
      'How do you keep like counts accurate for a post getting 100k likes/second?',
      'A user unfollows someone. How do their posts disappear from the feed?',
      'How do you handle a private account being made public (and vice versa)?',
      'Storage costs are growing 365 PB/yr. How do you cut them?',
      'How would you add Stories that expire after 24 hours?',
    ],
    whatIf: [
      'A celebrity with 600M followers posts during the Super Bowl halftime.',
      'The media processing queue has a 2-hour backlog after a bad deploy.',
      'One Postgres physical host with 200 logical shards fails.',
      'The CDN provider has a regional outage in Europe.',
      'A user with 5,000 followings opens the app after 6 months away.',
    ],
    next: ['news-feed', 'twitter'],
  },
  // ───────────────────────────────────────────── YouTube
  {
    slug: 'youtube',
    kind: 'HLD',
    title: 'YouTube',
    difficulty: 'Hard',
    tags: ['cdn', 'storage', 'message-queues', 'scalability', 'caching'],
    companies: ['Google', 'Facebook', 'Netflix', 'Amazon', 'TikTok'],
    summary: 'Design user-generated video upload, transcoding and adaptive streaming for 2.5B users and 500 hours uploaded per minute.',
    statement: `## Design YouTube

Any user can upload a video; it becomes watchable worldwide in multiple resolutions within minutes. Viewers stream with adaptive bitrate, see view/like counts, comments and recommendations.

Design for **500 hours of video uploaded every minute** and **1B hours watched per day**.

Focus on: resumable uploads, the transcoding DAG (chunked, parallel), storage tiers, adaptive streaming (HLS/DASH) through CDN, and view counting at scale.`,
    functional: [
      'Upload videos up to 256 GB / 12 hours with resumable uploads',
      'Transcode into a bitrate ladder (144p to 4K) and codecs (H.264, VP9, AV1)',
      'Stream with adaptive bitrate (HLS/DASH), seek, resume from last position',
      'Video metadata: title, description, tags, thumbnails, visibility (public/unlisted/private)',
      'View counts, likes, comments',
      'Search and home-page recommendations (high level)',
      'Creator sees processing status and analytics',
    ],
    nonFunctional: [
      'Time to first frame < 2s at p95; rebuffering ratio < 0.5%',
      'Upload to watchable (720p) within 10 min for a 10-min video',
      '99.99% playback availability; uploads 99.9%',
      'Durable originals (no video loss once upload is acknowledged)',
      'Serve ~170 Tbps aggregate egress, > 95% from CDN edge',
      'View counts eventually consistent within minutes, deduplicated against fraud',
    ],
    clarifyingQuestions: [
      { q: 'Upload and watch volume?', a: '500 hours/min uploaded (~720k hours/day); 1B hours watched/day; 5B views/day.' },
      { q: 'Max file size and length?', a: '256 GB or 12 hours.' },
      { q: 'Which devices?', a: 'Web, mobile, TV; so we need multiple codecs and resolutions.' },
      { q: 'Live streaming?', a: 'Out of scope here (see Video Streaming Platform).' },
      { q: 'Copyright detection?', a: 'Mention Content ID as an async step in the pipeline; no deep dive.' },
      { q: 'Recommendations depth?', a: 'High level only: offline candidate generation + online ranking.' },
    ],
    hints: [
      'Compute upload ingest, stored bytes per hour of video across the ladder, and concurrent viewer egress. Which number forces a CDN?',
      'Uploads must be resumable (chunked, with an upload session). Playback returns a manifest URL, not a video file.',
      'Separate metadata (MySQL/Vitess or Spanner, sharded by video_id) from blobs (object storage, multiple tiers). Views/likes need a counter store.',
      'Draw upload → object store → transcoding DAG (split into GOP-aligned segments, parallel encode, merge manifest) → CDN; and a playback path via a manifest service.',
      'Scale transcoding with a queue + autoscaled worker fleet; cache popular content at edge and ISP PoPs; long tail served from regional origin.',
      'Failure modes: worker crash mid-segment, a viral video cold on the edge, a region\'s origin down, view-count fraud.',
    ],
    sections: sections(
      `
- **Creators:** resumable upload, processing status, metadata, thumbnails.
- **Viewers:** ABR streaming, seek, watch history/resume, counts, comments.
- **Platform:** transcoding ladder, Content ID scan, search & recommendations (black boxes).
- **Out of scope:** live, monetization/ads (mention ad insertion via manifest).
`,
      `
~~~
Upload: 720k hours/day. Original avg bitrate ~8 Mbps → 3.6 GB/hour
  originals/day = 720k × 3.6 GB ≈ 2.6 PB/day
Transcoded ladder (144p..4K × 2 codecs) ≈ 1.5× original ≈ 3.9 PB/day
Total ≈ 6.5 PB/day → ~2.4 EB/year (before tiering/erasure coding)

Metadata: 720k hours ≈ 4M videos/day × 5 KB = 20 GB/day (tiny)
~~~
Storage tiering is essential: >90% of views hit <10% of videos. Long-tail renditions can be dropped (keep original + 2 renditions) and re-encoded on demand.
`,
      `
~~~
Views: 5B/day / 86,400 ≈ 58k playback starts/s (peak ~150k/s)
Watch time: 1B hours/day / 24 = 41.7M concurrent streams avg
Egress: 41.7M × 4 Mbps avg ≈ 167 Tbps (peak ~300 Tbps)
Upload ingress: 2.6 PB/day / 86,400 ≈ 30 GB/s ≈ 240 Gbps
Segment requests: 41.7M streams / 4 s segments ≈ 10M segment GETs/s (CDN)
Metadata API (watch page, search): ~200k QPS
~~~
`,
      `
~~~http
POST /v1/uploads  { filename, size, sha256 }  → { upload_id, chunk_size: 8MB, upload_url }
PUT  /v1/uploads/{id}?offset=..    (resumable chunk; server returns committed offset)
POST /v1/videos  { upload_id, title, description, tags, visibility }  → 202 { video_id, status:"processing" }
GET  /v1/videos/{id}/status        → { status, renditions_ready:["360p","720p"] }

GET  /v1/videos/{id}               → metadata + counts
GET  /v1/videos/{id}/play          → { manifest_url: "https://cdn/.../master.m3u8?token=...", resume_at }
POST /v1/videos/{id}/views  { session_id, watched_ms }   (batched heartbeat)
POST /v1/videos/{id}/likes ; GET /v1/videos/{id}/comments?cursor=
~~~
Manifest URLs are signed with short expiry to prevent hotlinking.
`,
      `
| Data | Store | Why |
|---|---|---|
| Video metadata, channels | **MySQL + Vitess** (YouTube's own) or Spanner | Relational, sharded by video_id / channel_id |
| Originals + renditions | **Object storage** (GCS/S3), erasure coded | EB scale, cheap, durable |
| View/like counters | Bigtable/Cassandra + streaming aggregation | Massive write rate |
| Watch history | **Cassandra/Bigtable** keyed by user_id | Append-heavy, time ordered |
| Comments | Sharded MySQL / Spanner | Threading, moderation |
| Search | Elasticsearch | Full-text over titles/tags/captions |
`,
      `
~~~sql
videos(video_id CHAR(11) PK, channel_id, title, description, duration_s, status,
       visibility, created_at, default_thumbnail, original_key)
renditions(video_id, codec, height, bitrate_kbps, manifest_key, segment_prefix, PRIMARY KEY(video_id, codec, height))
channels(channel_id PK, owner_user_id, name, subscriber_count)
video_counters(video_id PK, views BIGINT, likes BIGINT, updated_at)   -- materialized from stream
watch_history(user_id, watched_at, video_id, position_s)  -- Cassandra, PK ((user_id), watched_at DESC)
transcode_jobs(job_id, video_id, segment_idx, profile, state, attempts, worker_id)
~~~
`,
      `
**Upload:** client → Upload Service (resumable sessions) → chunks to object storage → **upload.completed** event.

**Processing DAG** (orchestrator, e.g. a workflow engine):
1. Validate + probe → split into ~4s GOP-aligned segments.
2. Fan out **segment × profile** tasks to a transcoding queue → stateless Transcoder workers (CPU/GPU/ASIC).
3. Merge → generate HLS/DASH manifests, thumbnails, Content ID fingerprint, captions (ASR).
4. Mark renditions ready progressively (360p first) → video playable before 4K finishes.

**Playback:** client → Playback Service returns signed manifest → segments fetched from **CDN** (edge → regional cache → origin storage). Player does ABR based on throughput/buffer.

**Counters:** player heartbeats → Kafka → stream processor (dedupe, fraud filtering) → counter store.
`,
      `
- **CDN** is the cache for segments (see CDN section).
- **Metadata cache:** Memcached/Redis in front of Vitess for watch-page reads (title, channel, counts), TTL 60s; >99% hit for popular videos.
- **Manifest cache:** manifests are small and per-video → cached at edge with short TTL (they may change as renditions complete).
- **Recommendation results** cached per user for a few minutes.
`,
      `
- Anycast/GeoDNS steers users to the nearest edge PoP; CDN request routing considers PoP load and health.
- Within PoPs, **consistent hashing** of segment URL across cache servers maximizes hit ratio (each object cached on one node).
- Upload endpoints are regional to minimize RTT for large transfers.
- API tier: L7 LB with least-requests.
`,
      `
- **Transcode task queue** (Pub/Sub / Kafka / SQS) with visibility timeout; workers ack after writing output → at-least-once, idempotent by (video, segment, profile).
- **video.ready** event → notify subscribers, index in search, warm CDN for big channels.
- **view.events** Kafka topic, partitioned by video_id for aggregation.
- Priority queues: popular creators / short videos get faster lanes; backfill (re-encode to AV1) runs at low priority.
`,
      `
- Metadata sharded by **video_id** in Vitess (keyspace id = hash(video_id)).
- Channel data sharded by channel_id; channel → video list via secondary index table.
- Object storage key prefix randomized (hash(video_id)/...) to avoid hot partitions.
- View counters: shard hot videos\' counters into N sub-counters.
`,
      `
- Originals: erasure coding (e.g. RS(10,4)) + cross-region copy for popular/monetized videos.
- Renditions: single-region EC is enough — they can be regenerated from the original.
- Vitess: primary + replicas per shard, semi-sync; reads from replicas.
- Counters/history: Bigtable/Cassandra multi-cluster replication.
`,
      `
- **Multi-tier:** ISP-embedded caches (Google Global Cache) → edge PoPs → regional mid-tier → origin.
- Popular content proactively **pushed** to edges (predicted from velocity); long tail pulled on demand.
- Segments are immutable → long TTL; manifests short TTL.
- Target: >95% egress from edge; ISP caches cut transit cost dramatically.
`,
      `
- Metadata: strong consistency on writes (Vitess primary), replicas for reads with seconds of lag.
- **View counts are eventually consistent** and may be frozen/validated (the historic "301 views" behavior) while fraud filters run.
- Processing status reflects renditions as they land (monotonic state machine).
`,
      `
- Playback only needs CDN + manifest service + signed URL; metadata outage → player can still play cached manifests.
- Multi-region origins; CDN fails over between origins.
- Uploads are resumable, so a regional upload outage only delays creators.
`,
      `
- **Transcoder crash:** task re-delivered after visibility timeout; output written to temp key and atomically promoted.
- **Poison video** (corrupt file crashing encoder): after 3 attempts mark failed, notify creator.
- **Edge cache miss storm** for a viral video: request collapsing at the mid-tier so origin sees one fetch per segment.
- **Player:** ABR downshifts on throughput drop; multiple CDN hostnames for client-side failover.
`,
      `
- Transcoding scales by adding workers; segment-level parallelism cuts a 1-hour video\'s latency to minutes.
- Use hardware encoders (ASICs like YouTube's Argos) for 10-20x efficiency.
- Storage scales by tiering: hot (SSD caches) → standard → cold (archival) by view recency.
- 10x traffic: more ISP caches; egress is the cost driver, not compute.
`,
      `
- **Egress bandwidth / cost** → ISP caches, efficient codecs (AV1 saves ~30% vs H.264).
- **Transcode compute** → only encode high resolutions for videos that get views; encode AV1 lazily for popular videos.
- **Counter hot spots** for viral videos → sharded counters + stream aggregation.
- **Metadata hot rows** (viral video page) → cache with request coalescing.
`,
      `
| Decision | Choice | Trade-off |
|---|---|---|
| Encode all renditions upfront | Progressive: low-res first, high-res + AV1 lazily | Faster time-to-watch, less wasted compute; first viewers of rare 4K may wait |
| Segment length | 4s | Shorter = faster ABR switching & startup, more requests/overhead |
| Protocol | HLS + DASH (CMAF) | One set of fMP4 segments for both |
| View counting | Async + fraud filtering | Accurate & cheap, but delayed |
| Storage | Keep everything vs. drop long-tail renditions | Storage cost vs. re-encode latency on rare views |
`,
    ),
    reference: {
      nodes: [
        { id: 'creator', label: 'Creator client', kind: 'client' },
        { id: 'viewer', label: 'Viewer (player)', kind: 'client' },
        { id: 'lb', label: 'Load Balancer', kind: 'loadbalancer' },
        { id: 'upload', label: 'Upload Service (resumable)', kind: 'microservice' },
        { id: 'raw', label: 'Object Storage (originals)', kind: 'objectstorage' },
        { id: 'queue', label: 'Transcode Task Queue', kind: 'queue' },
        { id: 'orch', label: 'Processing Orchestrator (DAG)', kind: 'microservice' },
        { id: 'trans', label: 'Transcoder Workers', kind: 'worker' },
        { id: 'out', label: 'Object Storage (renditions)', kind: 'objectstorage' },
        { id: 'meta', label: 'MySQL/Vitess (video metadata)', kind: 'mysql' },
        { id: 'play', label: 'Playback Service (manifests)', kind: 'microservice' },
        { id: 'cdn', label: 'CDN / ISP caches', kind: 'cdn' },
        { id: 'cache', label: 'Memcached (metadata)', kind: 'cache' },
        { id: 'kafka', label: 'Kafka (view events)', kind: 'kafka' },
        { id: 'counter', label: 'Counter Aggregator', kind: 'worker' },
        { id: 'bt', label: 'Cassandra (counters, history)', kind: 'cassandra' },
      ],
      edges: [
        { from: 'creator', to: 'lb', label: 'HTTPS chunks' },
        { from: 'lb', to: 'upload', label: 'route' },
        { from: 'upload', to: 'raw', label: 'write chunks' },
        { from: 'upload', to: 'orch', label: 'upload.completed' },
        { from: 'orch', to: 'queue', label: 'enqueue segment×profile' },
        { from: 'queue', to: 'trans', label: 'consume' },
        { from: 'trans', to: 'raw', label: 'read segment' },
        { from: 'trans', to: 'out', label: 'write rendition' },
        { from: 'orch', to: 'meta', label: 'update status' },
        { from: 'viewer', to: 'lb', label: 'GET /play' },
        { from: 'lb', to: 'play', label: 'route' },
        { from: 'play', to: 'cache', label: 'read-through' },
        { from: 'cache', to: 'meta', label: 'miss' },
        { from: 'viewer', to: 'cdn', label: 'GET segments (HLS/DASH)' },
        { from: 'cdn', to: 'out', label: 'origin fetch' },
        { from: 'viewer', to: 'kafka', label: 'view heartbeat' },
        { from: 'kafka', to: 'counter', label: 'consume' },
        { from: 'counter', to: 'bt', label: 'aggregate write' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['upload', 'transcode', 'stream', 'resolution', 'views', 'comments'] },
      { dimension: 'Requirement coverage', keywords: ['pb', 'tbps', 'bandwidth', 'egress', 'concurrent', 'storage'] },
      { dimension: 'API design', keywords: ['resumable', 'chunk', 'manifest', 'signed url', 'm3u8', 'upload_id'] },
      { dimension: 'Database design', keywords: ['metadata', 'vitess', 'mysql', 'object storage', 'blob', 'shard'] },
      { dimension: 'Scalability', keywords: ['transcod', 'segment', 'parallel', 'dag', 'worker', 'queue'] },
      { dimension: 'Scalability', keywords: ['cdn', 'edge', 'isp', 'cache', 'origin', 'adaptive bitrate', 'abr', 'hls', 'dash'] },
      { dimension: 'Fault tolerance', keywords: ['retry', 'idempotent', 'visibility timeout', 'erasure coding', 'replica', 'failover'] },
      { dimension: 'Scalability', keywords: ['view count', 'counter', 'kafka', 'stream processing', 'aggregate', 'dedupe'] },
      { dimension: 'Trade-offs', keywords: ['codec', 'av1', 'h.264', 'storage tier', 'cold', 'eventual consistency', 'cost'] },
    ],
    followUps: [
      'A 3-hour 4K video is uploaded. How long until it is watchable at 720p and at 4K, and why?',
      'How do you decide which videos get AV1 encodes?',
      'A new video from a top creator gets 10M views in the first hour. What happens at the CDN?',
      'How do you prevent view-count fraud from bots?',
      'Storage grows 2.4 EB/yr. Propose a tiering policy and estimate the savings.',
      'How does the player choose bitrates and recover when a CDN node fails mid-stream?',
      'How would you add server-side ad insertion?',
    ],
    whatIf: [
      'A transcoder version bug corrupts 1% of segments for 6 hours.',
      'A creator uploads a 12-hour, 250 GB file over a flaky mobile connection.',
      'The origin storage region for popular content becomes unreachable.',
      'A breaking-news video goes from 0 to 50M views in 30 minutes.',
      'You must take down a copyrighted video globally within 5 minutes.',
    ],
    next: ['netflix', 'video-streaming'],
  },
  // ───────────────────────────────────────────── Netflix
  {
    slug: 'netflix',
    kind: 'HLD',
    title: 'Netflix',
    difficulty: 'Hard',
    tags: ['cdn', 'availability', 'caching', 'replication', 'scalability'],
    companies: ['Netflix', 'Amazon', 'Disney', 'Google', 'Apple'],
    summary: 'Design subscription video-on-demand: catalog, per-title encoding, Open Connect CDN, playback and personalization for 260M members.',
    statement: `## Design Netflix

Members browse a personalized catalog and stream professionally produced movies and series on TVs, phones and browsers. Content is licensed or produced in-house and ingested by Netflix, not uploaded by users.

Design for **260M subscribers**, **~40M concurrent streams at peak**, and very high availability.

Focus on: control plane vs data plane split, the content pipeline (per-title encoding, DRM), a CDN embedded in ISPs, playback steering, resiliency (chaos engineering, regional failover), and personalization at a high level.`,
    functional: [
      'Browse personalized home page (rows of titles) and search catalog',
      'Play a title with adaptive bitrate, subtitles and multiple audio tracks',
      'Resume playback across devices (continue watching)',
      'Multiple profiles per account; concurrent stream limits by plan',
      'DRM-protected playback (Widevine, PlayReady, FairPlay)',
      'Downloads for offline viewing on mobile',
      'Ingest and encode studio masters into streamable assets',
    ],
    nonFunctional: [
      'Playback start (time to first frame) < 2s p90 on broadband',
      'Peak 40M concurrent streams ≈ 200+ Tbps egress, > 95% served from ISP-embedded caches',
      '99.99% availability for playback start; survive loss of a whole AWS region',
      'Continue-watching position consistent across devices within ~10s',
      'Home page API p99 < 500ms',
      'Encoding efficiency: per-title encoding to minimize bits at a given quality (VMAF)',
    ],
    clarifyingQuestions: [
      { q: 'Scale?', a: '260M members, ~100M daily viewers, peak ~40M concurrent streams; catalog ~20k titles.' },
      { q: 'Who uploads content?', a: 'Studios deliver high-quality masters (mezzanine files, hundreds of GB); no user uploads.' },
      { q: 'Live events?', a: 'Out of scope; VOD only.' },
      { q: 'How deep on recommendations?', a: 'Architecture of serving precomputed recommendations, not the ML models.' },
      { q: 'Device range?', a: 'Smart TVs, consoles, mobile, web: thousands of device types with different codec/DRM support.' },
      { q: 'Account sharing/limits?', a: 'Enforce concurrent stream limits per plan (1, 2 or 4).' },
    ],
    hints: [
      'Notice the asymmetry: tiny catalog, gigantic egress. Compute peak bandwidth and how many cache appliances it takes.',
      'Key APIs: GET /home (personalized rows), POST /playback/start (returns license + manifest with CDN URLs), heartbeat for position and stream limits.',
      'Control plane data (members, viewing history, bookmarks) suits Cassandra (multi-region, AP); billing suits a relational store; caching via EVCache (Memcached).',
      'Split control plane (AWS: API gateway like Zuul, microservices, Cassandra) from data plane (Open Connect appliances in ISPs, filled nightly). Add a steering service.',
      'Proactive caching: predict tomorrow\'s popular titles and pre-position files during off-peak fill windows. Scale microservices with autoscaling + caching.',
      'Resilience: circuit breakers/fallbacks (Hystrix-style), regional evacuation, chaos testing, and graceful degradation of personalization.',
    ],
    sections: sections(
      `
- Members: browse, search, play, resume, profiles, downloads, stream limits.
- Content ops: ingest masters, QC, encode, package, DRM, distribute.
- **Out of scope:** billing details, ML model internals, live events, games.
`,
      `
~~~
Catalog: 20k titles; series average ~30 episodes → ~200k video assets
Per asset: ~1,200 files (bitrate ladder × codecs (H.264, HEVC, AV1) × DRM × audio × subtitles)
Encoded size per hour across all profiles ≈ 50 GB → assume 150k content hours × 50 GB ≈ 7.5 PB total
Master/mezzanine archive: 150k hours × 250 GB/h ≈ 37 PB (cold storage)

Viewing history: 100M viewers × 5 events/day × 200 B = 100 GB/day → 36 TB/yr
~~~
Total encoded catalog (~7.5 PB) is small enough that a large ISP cache (~300 TB usable flash/HDD) holds the vast majority of what is actually watched.
`,
      `
~~~
Peak concurrent streams: 40M × 5 Mbps avg ≈ 200 Tbps
Open Connect Appliance: ~100 Gbps per box (flash) → ≥ 2,000 appliances at peak (+ headroom ×2) → ~4,000+ OCAs across ISPs / IXPs
Playback starts: 100M viewers × 3 starts/day ≈ 300M/day ≈ 3.5k/s avg, ~20k/s peak (evening)
Home page API: 100M × 10 loads/day ≈ 1B/day ≈ 12k/s avg, ~50k/s peak; each fans out to ~20 internal calls
Heartbeats (every 60s per stream): 40M / 60 ≈ 670k/s at peak
~~~
`,
      `
~~~http
GET  /v1/profiles/{pid}/home?device=tv&rows=40      → [{ row_title, items:[{title_id, artwork_url}] }]
GET  /v1/titles/{id}                                → metadata, episodes, maturity rating
POST /v1/playback/start { title_id, profile_id, device_caps:{codecs, drm, hdr} }
     → { session_id, manifest: { tracks..., cdn_urls:[oca1, oca2, oca3] }, license_url, resume_at }
POST /v1/playback/license  (DRM challenge → license)
POST /v1/playback/heartbeat { session_id, position_s, bitrate, rebuffer_events }
POST /v1/playback/stop { session_id, position_s }
GET  /v1/search?q=..&profile_id=..
~~~
Manifest lists several ranked OCA URLs so the client can fail over without another API call.
`,
      `
| Data | Store | Why |
|---|---|---|
| Viewing history, bookmarks, profiles | **Cassandra** (multi-region) | High write rate, AP, region-local reads |
| Hot reads (home rows, title metadata) | **EVCache** (Memcached, replicated per region) | Sub-ms, cross-region replication |
| Billing, subscriptions | **MySQL/Aurora** (ACID) | Money needs transactions |
| Catalog metadata | Cassandra + EVCache / in-memory replicated datasets | Small, read-mostly |
| Encoded assets | **S3** (origin) + OCAs (cache) | |
| Search | Elasticsearch | |
| Analytics/ML features | S3 data lake + Spark/Flink | Offline training |
`,
      `
~~~sql
-- Cassandra
viewing_history(profile_id, watched_at timeuuid, title_id, position_s, device, PRIMARY KEY ((profile_id), watched_at)) CLUSTERING DESC
bookmarks(profile_id, title_id, position_s, updated_at, PRIMARY KEY ((profile_id), title_id))
active_streams(account_id, session_id, device_id, started_at, last_heartbeat, PRIMARY KEY ((account_id), session_id)) TTL 120s

-- MySQL
accounts(account_id PK, plan, max_streams, country, status)
-- Catalog
titles(title_id PK, type, name, maturity, availability_by_country, artwork_keys)
assets(title_id, profile, codec, bitrate, drm, s3_key, PRIMARY KEY(title_id, profile, codec))
~~~
`,
      `
**Control plane (AWS, multi-region active-active):** Client → **Zuul API gateway** → device-specific API layer (BFF) → microservices (Personalization, Catalog, Playback, Licensing, Steering, Profiles) with **EVCache** and **Cassandra**.

**Data plane (Open Connect):** OCAs deployed inside ISPs and at IXPs. Every night during off-peak, the **Fill/Steering** service computes which files each OCA should hold (popularity predictions per region) and OCAs pull from S3 or peer OCAs.

**Playback start:** Playback Service checks entitlement & stream limit → Steering Service picks the best OCAs for this client IP (BGP, health, load) → returns manifest + license URL → client streams segments directly from OCA.

**Content pipeline:** studio master → inspection/QC → split into chunks → parallel encode (per-title / per-shot optimized ladder, VMAF) → package (CMAF) + DRM encrypt → S3 → OCA fill.
`,
      `
- **EVCache** (Memcached with cross-AZ and cross-region replication) fronts almost every read: home rows, title metadata, bookmarks. Hit rate > 99%.
- **Precomputed personalization:** recommendation rows computed offline (Spark) and online (near-real-time) and stored in EVCache keyed by profile.
- **OCAs** are the content cache; proactive fill means "cache misses" are rare (fall back to IXP OCA, then S3).
- Client-side caching of artwork and home page with background refresh.
`,
      `
- **Steering service** = the content load balancer: maps client → OCA by network proximity (BGP feed from ISP), OCA health, and load.
- AWS side: Route 53 latency-based DNS → ELB → Zuul; Zuul uses Eureka for service discovery and **client-side load balancing** (Ribbon-style) to services.
- Regional evacuation: shift traffic between AWS regions via DNS in minutes.
`,
      `
- **Kafka (Keystone pipeline)** carries playback events, heartbeats, logs → Flink stream processing → S3 data lake / Elasticsearch / real-time dashboards.
- Viewing events update "continue watching" and feed near-real-time recommendations.
- Encoding pipeline uses a workflow engine (Conductor) over task queues for chunked encodes.
`,
      `
- Cassandra partitions by **profile_id** / account_id (consistent hashing ring).
- EVCache sharded by key across Memcached nodes via consistent hashing.
- OCAs "shard" content: within a site, files are hashed across appliances so each holds a distinct subset; popular files replicated on many.
`,
      `
- **Cassandra:** RF=3 per region, replicated across 3+ AWS regions; writes at LOCAL_QUORUM.
- **EVCache:** replicated to all AZs; cross-region replication for user-data caches.
- **S3:** origin content replicated across regions.
- **OCAs:** popular titles stored on many appliances; long tail on fewer, with IXP fallback.
`,
      `
- **Open Connect** is Netflix\'s own CDN: free appliances to ISPs reduce their transit costs and give Netflix the edge.
- Fill during off-peak (e.g. 2–8 AM local) to avoid competing with viewing traffic.
- Tiered: ISP embedded OCA → IXP OCA → S3 origin.
- Clients get multiple OCA URLs and switch on errors/throughput drops.
`,
      `
- **AP over CP** for user data: a bookmark might be a few seconds stale in another region; acceptable.
- **Stream limits:** soft consistency using active_streams with TTL heartbeats — brief overshoot tolerated rather than blocking playback.
- Billing/entitlement: strongly consistent in MySQL, cached with short TTL.
`,
      `
- Active-active across 3 AWS regions; any region can serve any member. **Regional evacuation** tested regularly.
- **Chaos engineering:** Chaos Monkey (instances), Chaos Kong (regions) prove failover works.
- Data plane is independent: if AWS control plane degrades, already-playing streams continue from OCAs.
`,
      `
- **Fallbacks everywhere:** if personalization is down, serve popular-by-country rows; if artwork service is slow, use cached defaults.
- **Circuit breakers + bulkheads** (Hystrix/resilience4j) isolate failing dependencies; timeouts sized from p99.
- **OCA failure:** client retries the next URL in the manifest.
- **Retry storms:** retry budgets and exponential backoff with jitter.
`,
      `
- Stateless microservices autoscale on RPS; predictive scaling for evening peaks.
- Data plane scales by shipping more OCAs to ISPs; growth in bandwidth is linear in appliances.
- Encoding scales on spot/idle capacity (internal "trough" borrowing).
`,
      `
- **Fan-out in home page** (~20 service calls) → BFF with parallel calls, caching, timeouts and partial responses.
- **New release night** (e.g. a hit series) → pre-fill all OCAs days in advance.
- **Heartbeat volume** (670k/s) → lightweight ingestion via Kafka, not synchronous DB writes.
`,
      `
| Decision | Choice | Trade-off |
|---|---|---|
| CDN | Build Open Connect | Huge capex & ops vs. commercial CDN; wins on cost, control, quality |
| Caching model | Proactive fill | Requires good popularity prediction; near-zero misses at peak |
| User data store | Cassandra AP | Possible staleness vs. availability across regions |
| Encoding | Per-title/per-shot | More compute upfront, ~20-50% bandwidth savings forever |
| Resilience | Active-active multi-region | 3x infra cost vs. surviving region loss |
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'TV / mobile / web client', kind: 'client' },
        { id: 'oca', label: 'Open Connect (ISP caches)', kind: 'cdn' },
        { id: 'lb', label: 'ELB (latency DNS)', kind: 'loadbalancer' },
        { id: 'zuul', label: 'Zuul API Gateway', kind: 'apigateway' },
        { id: 'perso', label: 'Personalization Service', kind: 'microservice' },
        { id: 'play', label: 'Playback Service', kind: 'microservice' },
        { id: 'steer', label: 'Steering Service', kind: 'microservice' },
        { id: 'license', label: 'DRM License Service', kind: 'auth' },
        { id: 'evcache', label: 'EVCache', kind: 'cache' },
        { id: 'cass', label: 'Cassandra (history, bookmarks)', kind: 'cassandra' },
        { id: 'kafka', label: 'Kafka (Keystone events)', kind: 'kafka' },
        { id: 'encode', label: 'Encoding Pipeline Workers', kind: 'worker' },
        { id: 's3', label: 'S3 (encoded assets)', kind: 's3' },
        { id: 'billing', label: 'MySQL (accounts/billing)', kind: 'mysql' },
      ],
      edges: [
        { from: 'client', to: 'lb', label: 'HTTPS API' },
        { from: 'lb', to: 'zuul', label: 'route' },
        { from: 'zuul', to: 'perso', label: 'GET /home' },
        { from: 'perso', to: 'evcache', label: 'read precomputed rows' },
        { from: 'zuul', to: 'play', label: 'playback start' },
        { from: 'play', to: 'billing', label: 'entitlement' },
        { from: 'play', to: 'steer', label: 'pick OCAs' },
        { from: 'play', to: 'license', label: 'license' },
        { from: 'play', to: 'cass', label: 'bookmark/stream limit' },
        { from: 'client', to: 'oca', label: 'stream segments' },
        { from: 'oca', to: 's3', label: 'nightly fill' },
        { from: 'encode', to: 's3', label: 'write encodes' },
        { from: 'client', to: 'kafka', label: 'heartbeat/events' },
        { from: 'kafka', to: 'cass', label: 'update history' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['playback', 'profiles', 'continue watching', 'drm', 'stream limit', 'downloads'] },
      { dimension: 'Requirement coverage', keywords: ['tbps', 'concurrent streams', 'bandwidth', 'peak', 'appliances'] },
      { dimension: 'API design', keywords: ['manifest', 'playback/start', 'license', 'heartbeat', 'bff', 'home'] },
      { dimension: 'Database design', keywords: ['cassandra', 'evcache', 'memcached', 'mysql', 'viewing history', 'bookmark'] },
      { dimension: 'Scalability', keywords: ['open connect', 'cdn', 'isp', 'proactive', 'fill', 'edge', 'oca'] },
      { dimension: 'Scalability', keywords: ['encoding', 'per-title', 'bitrate ladder', 'vmaf', 'chunk', 'codec'] },
      { dimension: 'Fault tolerance', keywords: ['circuit breaker', 'fallback', 'hystrix', 'chaos', 'bulkhead', 'retry'] },
      { dimension: 'Fault tolerance', keywords: ['multi-region', 'active-active', 'evacuation', 'failover', 'replica'] },
      { dimension: 'Trade-offs', keywords: ['control plane', 'data plane', 'eventual consistency', 'ap', 'cost', 'steering'] },
    ],
    followUps: [
      'A whole AWS region fails during peak. What do members experience and how is traffic moved?',
      'How do you decide what goes on each Open Connect appliance every night?',
      'A massive new season launches globally at midnight PT. How do you prepare?',
      'How do you enforce "2 concurrent streams" without making playback start depend on a strongly consistent lock?',
      'Personalization service latency spikes to 5s. What does the home page show?',
      'How does per-title encoding save bandwidth versus a fixed bitrate ladder?',
      'How would you add live events (e.g. a boxing match for 60M viewers)?',
    ],
    whatIf: [
      'An ISP\'s embedded OCAs go offline in a city during prime time.',
      'Cassandra cross-region replication lags 10 minutes.',
      'A new hit title was mis-predicted and is not on edge caches.',
      'A DRM provider outage blocks license issuance on one device family.',
      'Netflix launches in a new country where ISPs refuse to host appliances.',
    ],
    next: ['youtube', 'video-streaming'],
  },
  // ───────────────────────────────────────────── Uber
  {
    slug: 'uber',
    kind: 'HLD',
    title: 'Uber',
    difficulty: 'Hard',
    tags: ['sharding', 'consistency', 'message-queues', 'availability', 'scalability'],
    companies: ['Uber', 'Lyft', 'Grab', 'DoorDash', 'Ola'],
    summary: 'Design ride-hailing: real-time driver locations, geospatial matching, trip lifecycle, ETA, surge and payments.',
    statement: `## Design Uber

Riders request a ride from their location; the system finds a nearby available driver, the driver accepts, both see each other live on a map, the trip completes and the rider is charged.

Design for **20M trips/day** and **5M concurrently online drivers** sending GPS updates every 4 seconds.

Focus on: ingesting high-frequency location updates, a geospatial index for nearest-driver queries, the dispatch/matching flow (no double-booking), the trip state machine, and surge pricing.`,
    functional: [
      'Drivers go online/offline and stream GPS location every 4s',
      'Riders see nearby cars and an ETA + fare estimate before requesting',
      'Request a ride: match to a nearby available driver who accepts within 15s',
      'Live tracking of driver for rider and of rider pickup for driver',
      'Trip lifecycle: requested → accepted → arrived → in-progress → completed / cancelled',
      'Dynamic (surge) pricing by area and demand',
      'Charge rider and pay driver after trip; receipts',
      'Ratings for riders and drivers',
    ],
    nonFunctional: [
      'Match a rider to a driver in < 2s p95 (excluding driver accept time)',
      'Ingest 1.25M location updates/s; location freshness < 5s',
      'A driver is never assigned to two trips at once (strong consistency on assignment)',
      'Trip and payment state durable; no trip lost on failures',
      '99.99% availability for request/dispatch in each city',
      'Nearby-driver query p99 < 100ms',
    ],
    clarifyingQuestions: [
      { q: 'Scale?', a: '100M MAU riders, 5M drivers online at peak, 20M trips/day, ~10k cities.' },
      { q: 'Location update frequency?', a: 'Every 4s from driver app while online.' },
      { q: 'Ride types?', a: 'UberX and UberXL; pooling out of scope (mention matching becomes harder).' },
      { q: 'How is matching done?', a: 'Nearest available by ETA (road network), not straight-line, with driver accept/decline.' },
      { q: 'Payments depth?', a: 'Integrate a payment service/PSP; authorize on request, capture after trip.' },
      { q: 'Multi-region?', a: 'Each city is served from its nearest region; trips are local by nature.' },
    ],
    hints: [
      'Compute location update QPS and how much memory the live driver index needs. Notice trips/s is small, but locations/s is huge.',
      'APIs: driver location stream (WebSocket/gRPC), POST /trips (request), driver accept/decline, trip status subscription.',
      'Live locations are ephemeral — keep them in memory (Redis with geo index, or H3/geohash cells). Trips need a durable, strongly consistent store.',
      'Draw: Location Service (ingest) → Geo Index; Dispatch Service queries candidates by cell → ETA service ranks → offers to a driver with a lock; Trip Service owns the state machine.',
      'Shard everything by geography (city / H3 cell). Kafka carries location streams to surge, ETA and analytics consumers.',
      'Failure modes: driver loses connectivity mid-trip, dispatch node crash while holding offers, a stadium event creates a hot cell, region failover with in-flight trips.',
    ],
    sections: sections(
      `
- Driver presence + location streaming; rider nearby cars, ETA, fare estimate.
- Dispatch with accept/decline; live tracking; trip state machine; surge; payments; ratings.
- **Out of scope:** pooling, food delivery, fraud ML, driver onboarding.
`,
      `
~~~
Live driver state: 5M × (id, lat, lng, heading, status, cell, ts ≈ 100 B) = 500 MB → fits in memory per region easily
Location history (for trip replay, disputes, ML):
  1.25M updates/s × 86,400 × 50 B ≈ 5.4 TB/day → ~2 PB/yr (S3/HDFS, compressed ~5x)
Trips: 20M/day × 2 KB = 40 GB/day → 15 TB/yr
~~~
`,
      `
~~~
Location updates: 5M drivers / 4 s = 1.25M writes/s (peak)
Nearby-cars queries: riders with app open ≈ 10M × 1 query / 5 s ≈ 2M reads/s (mostly served from cell-level caches)
Trip requests: 20M / 86,400 ≈ 230/s avg, ~2k/s peak (Friday night / New Year ×10)
Ingress bandwidth: 1.25M × 200 B (with protocol overhead) ≈ 250 MB/s ≈ 2 Gbps
Live tracking pushes: ~3M active trips/peak × 2 parties / 4 s ≈ 1.5M pushes/s
~~~
`,
      `
~~~
// Driver app: persistent gRPC/WebSocket stream
driver → { type: "location", lat, lng, heading, speed, ts, status }
server → { type: "offer", trip_id, pickup, eta, expires_in: 15 }
driver → { type: "accept" | "decline", trip_id }

// Rider REST + push
GET  /v1/estimates?pickup=..&dropoff=..       → { products:[{type, eta_s, fare_range, surge_multiplier, quote_id}] }
POST /v1/trips { quote_id, pickup, dropoff, payment_method_id }   Idempotency-Key
     → 201 { trip_id, status: "MATCHING" }
GET  /v1/trips/{id}   (and server push of status + driver location)
POST /v1/trips/{id}/cancel
POST /v1/trips/{id}/rating { stars, comment }
~~~
quote_id locks in the surge price for ~2 minutes so the rider pays what they saw.
`,
      `
| Data | Store | Why |
|---|---|---|
| Live driver locations + status | **Redis** (GEO / per-cell sets) or in-memory sharded service (Ringpop) | 1M+ writes/s, ephemeral, geo queries |
| Trips (state machine) | **MySQL/Postgres** sharded by city or trip_id (Uber used Schemaless on MySQL, later Docstore) | ACID transitions, conditional updates |
| Location history | Kafka → **Cassandra**/HDFS | Append-only, time series |
| Surge multipliers | Redis per cell, TTL 60s | Read on every estimate |
| Payments ledger | Postgres (strongly consistent) | Money |
`,
      `
~~~sql
trips(trip_id PK, city_id, rider_id, driver_id NULL, status, product,
      pickup_lat, pickup_lng, dropoff_lat, dropoff_lng, quote_id, surge,
      fare_cents, requested_at, accepted_at, completed_at, version INT)
  INDEX (rider_id, requested_at DESC), INDEX (driver_id, requested_at DESC)

driver_state (Redis) : HSET driver:{id} lat lng status cell ts trip_id
cell index  (Redis)  : SADD cell:{h3_res9}:available {driver_id}   (or GEOADD drivers:{city})
driver lock (Redis)  : SET driver:{id}:lock {trip_id} NX PX 15000

location_history (Cassandra): PRIMARY KEY ((driver_id, day), ts)
~~~
State transitions use optimistic concurrency: UPDATE trips SET status='ACCEPTED', driver_id=?, version=version+1 WHERE trip_id=? AND status='MATCHING' AND version=?.
`,
      `
1. **Location Service** (stateless, behind L4 LB with driver sockets) receives updates → updates in-memory **Geo Index** (sharded by H3 cell) and publishes to **Kafka locations**.
2. Rider requests estimate → **Pricing Service** reads surge for the pickup cell + ETA from **ETA/Routing Service** (road graph, traffic).
3. POST /trips → **Trip Service** creates trip (MATCHING) → **Dispatch Service** queries Geo Index for available drivers in the pickup cell + k-ring neighbors → ranks by road ETA → atomically **locks** the best driver (SET NX) → sends offer.
4. Accept → Trip Service transitions with conditional update → driver status = ON_TRIP. Decline/timeout → release lock, next candidate.
5. During trip, locations stream to rider via **Push/Tracking Service** (WebSocket).
6. Complete → **Payment Service** captures the pre-authorized amount; **Kafka trip.completed** → receipts, ratings, driver payouts, analytics.
7. **Surge workers** consume locations + requests per cell, compute supply/demand every 30-60s.
`,
      `
- Geo Index itself is an in-memory cache of authoritative "last known" positions.
- **Cell-level snapshot** of nearby cars for riders: computed every 2s per H3 cell and cached → riders read snapshots instead of querying per request.
- ETA results cached per (origin cell, dest cell, 5-min bucket).
- Surge multiplier per cell in Redis, TTL 60s.
`,
      `
- Driver/rider sockets through **L4 LBs** to connection servers; reconnect lands anywhere, session state in Redis.
- Requests routed to the **city's shard** of Dispatch/Geo Index via consistent hashing on city_id / cell id (Uber's Ringpop: gossip-based hash ring).
- GeoDNS sends each city to its home region.
`,
      `
- **Kafka locations** (partition by driver_id) feeds: geo index replicas, surge computation, ETA model features, location history sink.
- **trip.events** (partition by trip_id) feeds: notifications, payments, analytics, fraud.
- Dispatch offers are not queued — they are synchronous with timeouts (15s); queueing would add latency to a real-time interaction.
`,
      `
- Geographic sharding: **H3 hexagonal cells** (res 7–9) or geohash prefixes; each cell maps to a geo-index shard.
- Avoid hot shards: dense areas (Manhattan) use finer cells; consistent hashing lets busy cells be split across nodes.
- Trips sharded by **trip_id** (with city_id for locality), indexes by rider_id/driver_id in separate tables.
`,
      `
- Geo Index: each shard has a replica receiving the same Kafka stream; loss of a shard = promote replica; worst case rebuild from the next 4s of updates.
- Trip DB: primary + synchronous replica within region (no lost trips), async replica to DR region.
- Kafka RF=3.
`,
      `
- Static content only: map tiles, vehicle icons, app assets via CDN.
- Map tiles are a big egress item; vector tiles cached at edge.
`,
      `
- **Driver assignment: strong consistency** — distributed lock (SET NX with TTL) plus conditional DB update guarantees one driver ↔ one trip.
- **Locations: eventual** — a few seconds stale is fine.
- **Surge: eventual** but price-locked per quote for fairness.
- Payments: exactly-once effect via idempotency keys on PSP calls.
`,
      `
- Cities are isolated failure domains: an outage in one city shard does not affect others.
- Region failover: trip state replicated; drivers/riders reconnect to backup region; geo index rebuilds within seconds from fresh updates.
- Degraded mode: if ETA service fails, fall back to straight-line distance × city speed factor.
`,
      `
- **Dispatch crash after locking a driver:** lock TTL (15s) expires automatically; trip stays MATCHING and another dispatcher picks it up (trips have a lease owner).
- **Driver offline mid-trip:** trip continues using last-known position; phone buffers GPS and uploads on reconnect for accurate fare.
- **Duplicate trip requests** (rider double-taps): Idempotency-Key.
- **Payment failure post-trip:** trip completes; payment retried asynchronously; account flagged if it ultimately fails.
`,
      `
- Location ingestion scales horizontally (stateless) + geo shards scale by splitting cells.
- Dispatch scales per city; the largest cities get dedicated shards.
- 10x events (New Year\'s Eve): pre-scale, enable batching of matching (match every 2s globally optimal per cell instead of greedy).
`,
      `
- **Hot cells** (stadiums, airports) → finer resolution, queue-based airport dispatch (FIFO lots).
- **Write amplification** of 1.25M updates/s → only update the index when the driver changes cell or every N updates; downsample history.
- **ETA computation cost** → precomputed contraction hierarchies on road graph, cached.
`,
      `
| Decision | Choice | Trade-off |
|---|---|---|
| Geo index | H3 cells in memory vs. Postgres PostGIS | In-memory handles 1M+ writes/s; PostGIS too slow at this rate |
| Matching | Greedy nearest vs. batched global optimization | Batch reduces total ETA but adds ~2s latency |
| Assignment consistency | Lock + conditional update | Extra round trip, but no double booking |
| Location transport | WebSocket/gRPC stream vs. HTTP polling | Lower overhead and battery use |
| Surge | Per-cell periodic vs. per-request | Periodic is cheaper and more stable |
`,
    ),
    reference: {
      nodes: [
        { id: 'rider', label: 'Rider app', kind: 'client' },
        { id: 'driver', label: 'Driver app', kind: 'client' },
        { id: 'lb', label: 'L4/L7 Load Balancer', kind: 'loadbalancer' },
        { id: 'gw', label: 'API Gateway', kind: 'apigateway' },
        { id: 'loc', label: 'Location Service (sockets)', kind: 'microservice' },
        { id: 'geo', label: 'Redis Geo Index (H3 cells)', kind: 'redis' },
        { id: 'kafka', label: 'Kafka (locations, trip events)', kind: 'kafka' },
        { id: 'dispatch', label: 'Dispatch Service', kind: 'microservice' },
        { id: 'eta', label: 'ETA / Routing Service', kind: 'microservice' },
        { id: 'pricing', label: 'Pricing & Surge Service', kind: 'microservice' },
        { id: 'trip', label: 'Trip Service', kind: 'microservice' },
        { id: 'tripdb', label: 'MySQL (trips, sharded)', kind: 'mysql' },
        { id: 'pay', label: 'Payment Service', kind: 'payment' },
        { id: 'hist', label: 'Cassandra (location history)', kind: 'cassandra' },
        { id: 'push', label: 'Push / Tracking Service', kind: 'notification' },
      ],
      edges: [
        { from: 'driver', to: 'lb', label: 'gRPC stream' },
        { from: 'rider', to: 'lb', label: 'HTTPS' },
        { from: 'lb', to: 'loc', label: 'location updates' },
        { from: 'lb', to: 'gw', label: 'API' },
        { from: 'loc', to: 'geo', label: 'update cell' },
        { from: 'loc', to: 'kafka', label: 'publish location' },
        { from: 'kafka', to: 'hist', label: 'sink' },
        { from: 'kafka', to: 'pricing', label: 'supply/demand' },
        { from: 'gw', to: 'pricing', label: 'estimate' },
        { from: 'gw', to: 'trip', label: 'POST /trips' },
        { from: 'trip', to: 'dispatch', label: 'match' },
        { from: 'dispatch', to: 'geo', label: 'nearby available' },
        { from: 'dispatch', to: 'eta', label: 'rank by ETA' },
        { from: 'dispatch', to: 'loc', label: 'send offer' },
        { from: 'trip', to: 'tripdb', label: 'conditional update' },
        { from: 'trip', to: 'pay', label: 'authorize/capture' },
        { from: 'trip', to: 'push', label: 'status updates' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['location', 'match', 'dispatch', 'eta', 'surge', 'trip', 'payment'] },
      { dimension: 'Requirement coverage', keywords: ['1.25m', 'updates/s', 'qps', 'every 4', 'peak', 'trips/day'] },
      { dimension: 'API design', keywords: ['websocket', 'grpc', 'stream', 'offer', 'accept', 'idempotency', 'quote'] },
      { dimension: 'Database design', keywords: ['geohash', 'h3', 'quadtree', 'geo index', 'redis geo', 'cell', 's2'] },
      { dimension: 'Database design', keywords: ['trip', 'state machine', 'mysql', 'postgres', 'conditional update', 'version'] },
      { dimension: 'Concurrency', keywords: ['lock', 'double booking', 'setnx', 'optimistic', 'atomic', 'lease'] },
      { dimension: 'Scalability', keywords: ['shard', 'city', 'consistent hashing', 'ringpop', 'kafka', 'partition'] },
      { dimension: 'Fault tolerance', keywords: ['ttl', 'timeout', 'replica', 'failover', 'fallback', 'retry'] },
      { dimension: 'Trade-offs', keywords: ['batch matching', 'greedy', 'eventual', 'strong consistency', 'in-memory', 'hot cell'] },
    ],
    followUps: [
      'How do you guarantee a driver is never offered two trips at the same time?',
      'A concert ends and 50k riders request within 10 minutes from one block. What breaks?',
      'Why H3 hexagons over geohash or a quadtree?',
      'The dispatch node holding a pending offer dies. What happens to the trip?',
      'How do you compute surge pricing, and how do you stop it from oscillating?',
      'How would you add UberPool (shared rides) to matching?',
      'How do you calculate the final fare if GPS was lost for 5 minutes of the trip?',
      'How do you fail over a city to another region with trips in progress?',
    ],
    whatIf: [
      'A stadium with 70k people empties at once into a single H3 cell.',
      'The Redis geo index for a large city is lost.',
      'The payment provider is down for 30 minutes on Friday night.',
      'GPS drift makes drivers appear on the wrong side of a river.',
      'A region-wide network partition separates connection servers from the trip DB.',
    ],
    next: ['hld-payment-system', 'distributed-rate-limiter'],
  },
  // ───────────────────────────────────────────── Twitter
  {
    slug: 'twitter',
    kind: 'HLD',
    title: 'Twitter/X',
    difficulty: 'Medium',
    tags: ['caching', 'message-queues', 'sharding', 'scalability', 'consistency'],
    companies: ['Twitter', 'Facebook', 'Google', 'LinkedIn', 'Amazon'],
    summary: 'Design posting tweets, a follow graph, home timelines with hybrid fan-out, search and trends for 250M DAU.',
    statement: `## Design Twitter / X

Users post short text tweets (280 chars, optional media), follow others, and read a **home timeline** of tweets from followed accounts. They can like, retweet, reply and search. Trending topics are shown.

Design for **250M DAU**, **500M tweets/day**, and timeline reads at **~100x** the write rate.

Focus on: home timeline generation (fan-out on write vs read, celebrities), tweet storage and IDs, search indexing in near real-time, and trends.`,
    functional: [
      'Post a tweet (text up to 280 chars, up to 4 images or 1 video)',
      'Follow / unfollow users',
      'Home timeline: tweets and retweets from followed accounts, reverse chronological or ranked',
      'User timeline: a user\'s own tweets',
      'Like, retweet, reply (threads)',
      'Search tweets by keyword and hashtag in near real-time',
      'Trending topics per region',
      'Notifications for mentions, likes, follows',
    ],
    nonFunctional: [
      'Home timeline p99 < 200ms',
      'Tweet visible in followers\' timelines within 5s p99 (excluding celebrities: < 1 min)',
      'Search index freshness < 10s',
      '99.99% availability for reads; 99.9% for writes',
      'Handle 10x spikes (e.g. 150k tweets/s during major events)',
      'Durable tweets; no data loss after ack',
    ],
    clarifyingQuestions: [
      { q: 'Scale?', a: '500M MAU, 250M DAU, 500M tweets/day, avg 200 followers, celebrities up to 150M followers.' },
      { q: 'How often do users read timelines?', a: '~30 timeline loads per DAU per day.' },
      { q: 'Ranked or chronological?', a: 'Both; candidate generation is in scope, ranking is a black box service.' },
      { q: 'Edit/delete tweets?', a: 'Delete yes (must vanish from timelines); edit out of scope.' },
      { q: 'DMs and Spaces?', a: 'Out of scope.' },
      { q: 'Timeline length?', a: 'Keep the latest ~800 tweet IDs per home timeline in cache; older via pagination fallback.' },
    ],
    hints: [
      'Compute tweet writes/s, timeline reads/s, and fan-out deliveries/s. Which one dominates?',
      'APIs: POST /tweets, GET /timeline/home?cursor, GET /users/{id}/tweets, follow, like/retweet, GET /search.',
      'Tweets: a sharded store keyed by Snowflake ID (time-sortable). Timelines: Redis lists of tweet IDs per user. Graph: follower/following adjacency lists.',
      'Draw: Tweet Service → Kafka tweet.created → Fan-out Service → Redis timeline cache; Timeline Service reads cache + merges celebrity tweets + hydrates.',
      'Hybrid fan-out: push for normal accounts, pull for accounts with >1M followers. Cache only for active users. Search via Kafka → Earlybird/Elasticsearch.',
      'What if a Redis timeline shard dies, Kafka lags during the World Cup final, or a celebrity deletes a tweet that was fanned out to 50M timelines?',
    ],
    sections: sections(
      `
- Post, follow, home/user timelines, engagement (like/RT/reply), search, trends, notifications.
- Deletes must propagate; edits out of scope.
- **Key NFRs:** extremely read-heavy timelines, low latency, spiky writes, near-real-time search.
`,
      `
~~~
Tweet: id 8 B + user 8 B + text ≤ 280 chars (~560 B UTF-8 worst, ~150 B avg) + metadata ≈ 300 B
500M × 300 B = 150 GB/day → ~55 TB/yr (×3 replicas)
Media: 20% of tweets × 500 KB = 50 TB/day → 18 PB/yr (object storage + CDN)
Timeline cache: active users 250M × 800 IDs × 8 B (+ overhead ×2) ≈ 3.2 TB Redis
Social graph: 500M × 200 = 100B edges × 16 B × 2 directions ≈ 3.2 TB
~~~
`,
      `
~~~
Tweets: 500M / 86,400        ≈ 5.8k/s avg, 12k/s peak, 150k/s record spikes
Timeline reads: 250M × 30 / 86,400 ≈ 87k/s avg, ~300k/s peak
Fan-out deliveries: 5.8k tweets/s × 200 followers ≈ 1.2M timeline inserts/s
Search queries: ~20k/s; search indexing = tweet rate (5.8k/s)
Egress: 87k timeline loads × 20 tweets × 1 KB hydrated ≈ 1.7 GB/s ≈ 14 Gbps (+ media via CDN)
~~~
`,
      `
~~~http
POST /2/tweets { text, media_ids?, reply_to?, quote_of? }   Idempotency-Key
     → 201 { id: "1765432109876543210", created_at }
DELETE /2/tweets/{id}
GET  /2/timeline/home?cursor=<max_id>&limit=50      → { tweets:[hydrated], next_cursor }
GET  /2/users/{id}/tweets?cursor=
POST /2/users/{id}/following    DELETE /2/users/{id}/following/{target}
POST /2/tweets/{id}/likes ; POST /2/tweets/{id}/retweets
GET  /2/search/recent?q=..&cursor=
GET  /2/trends?woeid=..
POST /2/media/upload (chunked INIT/APPEND/FINALIZE)
~~~
Cursor = tweet ID (Snowflake) → "give me tweets with id < cursor", naturally time ordered.
`,
      `
| Data | Store | Why |
|---|---|---|
| Tweets | **Manhattan / Cassandra** (KV, sharded by tweet_id) | Massive scale, simple access by ID |
| User timelines (own tweets) | Same store, index (user_id, tweet_id DESC) | Range scan per user |
| Home timelines | **Redis** lists (Twitter's own Redis cluster) | Sub-ms reads, LPUSH + LTRIM |
| Social graph | Sharded **MySQL** (FlockDB-style) + cache | Adjacency lists, set operations |
| Users | MySQL | Relational, low volume |
| Search | **Elasticsearch** / Lucene (Earlybird) | Inverted index, real-time |
| Counters | Redis + Cassandra | High write rate |
`,
      `
~~~sql
-- Snowflake ID: 41 bits ms since epoch | 10 bits machine id | 12 bits sequence
tweets(tweet_id PK, author_id, text, media_keys, reply_to, quote_of, created_at, is_deleted)
user_tweets(author_id, tweet_id, PRIMARY KEY ((author_id), tweet_id)) CLUSTERING DESC
followers(user_id, follower_id, PRIMARY KEY ((user_id), follower_id))
following(user_id, followee_id, PRIMARY KEY ((user_id), followee_id))
engagement(tweet_id PK, likes, retweets, replies)  -- approximate counters

-- Redis
home:{user_id}  → LIST of tweet_id (LPUSH, LTRIM 0 799)
tweet:{id}      → hash of hydrated fields (TTL 24h)
~~~
`,
      `
**Write:** Client → LB → **Tweet Service** (validate, Snowflake ID, store in tweets + user_tweets) → publish **tweet.created** to Kafka → 201.

**Fan-out:** **Fan-out Service** consumes, fetches followers from **Graph Service** (paginated), and for each *active* follower LPUSH tweet_id into home:{follower} on the right Redis shard. Skipped if author has >1M followers (marked celebrity).

**Read:** **Timeline Service** reads home:{user} (precomputed), fetches recent tweets of followed celebrities from their user_tweets (pull), merges by ID, filters (blocks, deletes), optionally calls Ranking, hydrates via tweet cache, returns.

**Search:** Indexer consumes tweet.created → Elasticsearch (time-partitioned indices); **Trends** service consumes the same stream (Flink) computing per-region count-min sketches over sliding windows.
`,
      `
- **Home timeline cache** is the core of the design; only for users active in the last 30 days (inactive users rebuilt on login by pull).
- **Tweet object cache** (Memcached/Redis) with hydrated author info; hot tweets replicated across several cache nodes to avoid hot keys.
- **Graph cache** for follower lists used by fan-out.
- Timeline response cache for 10–30s for extremely active users who refresh constantly.
`,
      `
- GeoDNS → L7 LB → API services (stateless).
- Fan-out workers balance by Kafka partition assignment.
- Redis access via client-side consistent hashing (twemproxy-like) to timeline shards.
`,
      `
- **tweet.created / tweet.deleted** topics (partitioned by author_id) consumed by fan-out, search indexer, trends, notifications, analytics.
- Fan-out is asynchronous: posting returns immediately; followers see the tweet within seconds.
- During spikes, Kafka absorbs bursts (hours of retention); consumers scale out by partition.
- Priority: fan-out to **online** users first, offline users lazily.
`,
      `
- Tweets sharded by **tweet_id** (hash) — uniform; user timeline index sharded by author_id.
- Home timelines sharded by **user_id** across Redis nodes.
- Graph sharded by user_id; celebrity follower lists are huge → paginated scans.
- Search indices partitioned by **time** (recent index in memory, older on disk) and replicated for QPS.
`,
      `
- Tweets: RF=3 across AZs; async cross-DC replication.
- Redis timelines: replica per shard; on full loss, timelines can be rebuilt from the graph + user_tweets (expensive but possible).
- Search: multiple replicas of each partition to serve query load.
`,
      `
- Images/videos uploaded to object storage, served through CDN with immutable URLs.
- Profile pictures and static web assets on CDN.
- Video uses HLS segments via CDN.
`,
      `
- **Eventual consistency** for timelines, counts, search, trends.
- **Read-your-writes:** author's own tweet inserted client-side and in their own home timeline synchronously.
- **Deletes:** tombstone in tweet store; timelines filter deleted IDs at hydration time (no need to remove from 50M lists synchronously), plus async cleanup.
- Ordering by Snowflake ID is roughly time ordered (clock skew of ms is acceptable).
`,
      `
- Reads are served from Redis even if the tweet store is degraded (hydration cache).
- If fan-out lags, timeline service can pull recent tweets for followed accounts as a fallback.
- Multi-DC active-active for reads; writes routed to the user's home DC.
`,
      `
- **Fan-out worker crash:** Kafka offset not committed → re-processing; LPUSH duplicates removed at read (dedupe by ID).
- **Redis shard loss:** rebuild affected users' timelines on demand via pull.
- **Snowflake worker id collision:** worker IDs leased from ZooKeeper.
- **Search cluster lag:** queries still served; freshness SLO violated temporarily.
`,
      `
- Fan-out capacity scales with workers + Redis shards.
- Write amplification is bounded via the celebrity threshold and active-user filter.
- 10x: raise the celebrity threshold dynamically, prioritize online followers, and reduce timeline length per user.
`,
      `
- **Celebrity tweets** (150M followers): pull model at read time + caching of celebrity user timelines.
- **Hot tweets** (viral): replicate cache entry; engagement counters sharded.
- **Big events** (World Cup goal): 150k tweets/s → Kafka buffering, autoscaled fan-out, degrade non-critical consumers.
- **Timeline merge cost** for users following many celebrities → cap and cache merged results briefly.
`,
      `
| Decision | Options | Choice |
|---|---|---|
| Timeline | fan-out on write / on read | **Hybrid**: write for normal, read for celebrities |
| Cache scope | all users / active users | **Active only** — saves memory and write amplification |
| Deletes | sync remove from every timeline / filter on read | **Filter on read** + async cleanup |
| IDs | DB auto-increment / Snowflake | **Snowflake**: no coordination, time sortable |
| Search | DB LIKE / inverted index | **Inverted index**, time-partitioned |
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'Web / mobile client', kind: 'client' },
        { id: 'lb', label: 'Load Balancer', kind: 'loadbalancer' },
        { id: 'gw', label: 'API Gateway', kind: 'apigateway' },
        { id: 'tweet', label: 'Tweet Service', kind: 'microservice' },
        { id: 'store', label: 'Cassandra (tweets)', kind: 'cassandra' },
        { id: 'kafka', label: 'Kafka (tweet.created)', kind: 'kafka' },
        { id: 'fanout', label: 'Fan-out Service', kind: 'worker' },
        { id: 'graph', label: 'Graph Service', kind: 'microservice' },
        { id: 'graphdb', label: 'MySQL (social graph)', kind: 'mysql' },
        { id: 'timeline', label: 'Redis (home timelines)', kind: 'redis' },
        { id: 'tl', label: 'Timeline Service', kind: 'microservice' },
        { id: 'search', label: 'Search Indexer', kind: 'search' },
        { id: 'es', label: 'Elasticsearch (tweets)', kind: 'elasticsearch' },
        { id: 'trends', label: 'Trends Stream Processor', kind: 'worker' },
        { id: 'cdn', label: 'CDN (media)', kind: 'cdn' },
      ],
      edges: [
        { from: 'client', to: 'lb', label: 'HTTPS' },
        { from: 'lb', to: 'gw', label: 'route' },
        { from: 'gw', to: 'tweet', label: 'POST /tweets' },
        { from: 'tweet', to: 'store', label: 'write' },
        { from: 'tweet', to: 'kafka', label: 'publish tweet.created' },
        { from: 'kafka', to: 'fanout', label: 'consume' },
        { from: 'fanout', to: 'graph', label: 'get followers' },
        { from: 'graph', to: 'graphdb', label: 'read' },
        { from: 'fanout', to: 'timeline', label: 'fan-out LPUSH' },
        { from: 'gw', to: 'tl', label: 'GET /timeline' },
        { from: 'tl', to: 'timeline', label: 'read IDs' },
        { from: 'tl', to: 'store', label: 'pull celebrities + hydrate' },
        { from: 'kafka', to: 'search', label: 'consume' },
        { from: 'search', to: 'es', label: 'index' },
        { from: 'kafka', to: 'trends', label: 'consume' },
        { from: 'client', to: 'cdn', label: 'media' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['tweet', 'timeline', 'follow', 'search', 'trends', 'like', 'retweet'] },
      { dimension: 'Requirement coverage', keywords: ['qps', 'tweets/s', 'read-heavy', 'storage', 'peak', 'dau'] },
      { dimension: 'API design', keywords: ['cursor', 'max_id', 'pagination', 'post /tweets', 'timeline/home', 'idempotency'] },
      { dimension: 'Database design', keywords: ['snowflake', 'tweet_id', 'cassandra', 'manhattan', 'graph', 'followers'] },
      { dimension: 'Scalability', keywords: ['fan-out', 'fan-out on write', 'fan-out on read', 'hybrid', 'celebrity', 'push', 'pull'] },
      { dimension: 'Scalability', keywords: ['redis', 'timeline cache', 'cache', 'active users', 'lpush', 'hydrate'] },
      { dimension: 'Scalability', keywords: ['kafka', 'queue', 'async', 'consumer', 'partition'] },
      { dimension: 'Scalability', keywords: ['search', 'inverted index', 'elasticsearch', 'earlybird', 'trends', 'count-min', 'sliding window'] },
      { dimension: 'Fault tolerance', keywords: ['replica', 'rebuild', 'fallback', 'retry', 'dedupe', 'failover'] },
      { dimension: 'Trade-offs', keywords: ['eventual consistency', 'read-your-writes', 'write amplification', 'tombstone', 'delete'] },
    ],
    followUps: [
      'A user with 150M followers tweets. Walk through write and read paths.',
      'How do you delete a tweet that was already fanned out to 50M timelines?',
      'The World Cup final generates 150k tweets/s for 2 minutes. What scales and what degrades?',
      'How do you compute trending topics per city in near real-time?',
      'How would you make home timelines ranked instead of chronological?',
      'How do you generate unique, sortable IDs across 1,000 machines?',
      'A user follows 5,000 accounts including 200 celebrities. How fast is their timeline?',
    ],
    whatIf: [
      'A celebrity with 150M followers tweets every minute during a live event.',
      'A Redis cluster holding 10% of home timelines is lost.',
      'A bot network creates 1M accounts and follows the same user.',
      'Search indexing falls 30 minutes behind during an election night.',
      'The product changes the celebrity threshold from 1M to 100k followers.',
    ],
    next: ['news-feed', 'instagram'],
  },
  // ───────────────────────────────────────────── Amazon
  {
    slug: 'amazon',
    kind: 'HLD',
    title: 'Amazon',
    difficulty: 'Hard',
    tags: ['consistency', 'caching', 'sharding', 'message-queues', 'availability'],
    companies: ['Amazon', 'Flipkart', 'Walmart', 'Shopify', 'eBay'],
    summary: 'Design an e-commerce marketplace: catalog, search, cart, inventory reservation, checkout saga and order lifecycle at Prime Day scale.',
    statement: `## Design Amazon (e-commerce)

Customers search and browse a catalog of hundreds of millions of products, add items to a cart, check out, pay, and track orders. Sellers manage listings and inventory across warehouses.

Design for **300M customers**, **500M SKUs**, **10M orders/day normally** and a **Prime Day peak of 10x**.

Focus on: the catalog & search read path, an always-available cart, **inventory correctness (no overselling)** under contention, and a checkout flow that coordinates inventory, payment and order creation without distributed transactions.`,
    functional: [
      'Search products by keyword with filters (price, brand, rating, Prime) and facets',
      'Product detail page: details, price, availability, reviews, seller offers',
      'Cart: add/remove/update quantity, persisted across devices, guest carts merged on login',
      'Checkout: address, delivery option, payment, place order',
      'Inventory reserved at checkout; no overselling of limited stock (e.g. lightning deals)',
      'Order lifecycle: placed → paid → packed → shipped → delivered / cancelled / returned',
      'Order history and tracking; email/push notifications',
      'Sellers update price and stock',
    ],
    nonFunctional: [
      'Product page p99 < 200ms; search p99 < 300ms',
      'Cart always writable (99.99%+), even during partial outages',
      'Checkout p99 < 2s; zero oversell for reserved inventory',
      'Orders and payments never lost; exactly one order per checkout attempt',
      'Handle Prime Day: 100k product page views/s, 5k orders/s peak',
      'Price/stock changes visible on product pages within 1 minute',
    ],
    clarifyingQuestions: [
      { q: 'Scale?', a: '300M customers, 50M DAU, 500M SKUs, 10M orders/day (Prime Day 10x peak).' },
      { q: 'Marketplace with third-party sellers?', a: 'Yes, multiple offers per product; buy box selection is a black box.' },
      { q: 'When is inventory reserved?', a: 'At checkout (place order), with a 15-min hold for payment; not at add-to-cart.' },
      { q: 'Payment in scope?', a: 'Call a Payment Service (see Payment System problem) with idempotency keys.' },
      { q: 'Multi-region?', a: 'Yes, per marketplace (US, EU, IN); inventory belongs to fulfillment centers in that region.' },
      { q: 'Recommendations?', a: 'Out of scope beyond a widget fed by a separate service.' },
    ],
    hints: [
      'Separate read volume (browse/search, huge) from write volume (orders, modest but critical). Size both, especially the Prime Day peak.',
      'List the APIs: search, product detail, cart CRUD, POST /checkout (idempotent), order status. Which ones need strong consistency?',
      'Catalog fits a document/KV store + search index; cart fits a highly available KV (Dynamo heritage); inventory and orders need conditional writes / transactions.',
      'Draw microservices: Catalog, Search, Pricing, Cart, Inventory, Checkout (orchestrator), Order, Payment, Fulfillment, Notification, connected by Kafka events.',
      'Use a saga for checkout: reserve inventory → authorize payment → create order, with compensations. Cache product pages aggressively and shard hot SKUs\' inventory counts.',
      'Think about a lightning deal with 10k units and 1M buyers, payment timeouts after inventory was reserved, and duplicate checkout clicks.',
    ],
    sections: sections(
      `
- **Browse path:** search, product page, offers, reviews — read-heavy, cacheable.
- **Transaction path:** cart → checkout → reserve inventory → pay → order → fulfillment.
- **Correctness hotspots:** inventory (no oversell), payment (no double charge), order (no duplicates).
- **Out of scope:** recommendations, ads, seller payouts, logistics routing.
`,
      `
~~~
Catalog: 500M SKUs × 10 KB (attributes, descriptions) = 5 TB; images 500M × 8 × 200 KB ≈ 800 TB (S3 + CDN)
Orders: 10M/day × 5 KB (items, addresses, events) = 50 GB/day → 18 TB/yr
Carts: 100M active carts × 2 KB = 200 GB
Inventory rows: 500M SKUs × 50 FCs (sparse, ~2B rows) × 100 B = 200 GB
Search index: 500M docs × ~3 KB = 1.5 TB (× replicas)
~~~
`,
      `
~~~
Normal: 10M orders/day ≈ 115 orders/s; Prime Day peak ≈ 10× → ~1.2k/s avg, 5k/s peak bursts
Product page views: 50M DAU × 20 = 1B/day ≈ 11.5k/s; Prime Day peak ~100k/s
Search: ~0.5B/day ≈ 6k/s; peak ~50k/s
Cart writes: ~2B/day of add/update ≈ 23k/s
Bandwidth (page HTML/JSON): 100k/s × 100 KB ≈ 10 GB/s at peak — images from CDN separately
~~~
Read:write for catalog ≈ 1000:1 → caching + CDN carry the load; the transactional core handles only thousands of TPS but must be correct.
`,
      `
~~~http
GET  /v1/search?q=..&filters=brand:sony,prime:true&sort=relevance&cursor=
GET  /v1/products/{asin}               → details, offers (seller, price, delivery promise), rating summary
GET  /v1/cart                          → items with current price & availability
POST /v1/cart/items { asin, offer_id, qty }   PATCH /v1/cart/items/{id} { qty }   DELETE ...
POST /v1/checkout { cart_version, address_id, delivery_option, payment_method_id }
     Idempotency-Key: <uuid>
     → 201 { order_id, status: "PENDING_PAYMENT" | "CONFIRMED" }   409 if cart changed / out of stock
GET  /v1/orders/{id} ; GET /v1/orders?cursor= ; POST /v1/orders/{id}/cancel
// Seller
PUT  /v1/sellers/{id}/offers/{offer_id} { price, qty_by_fc }
~~~
`,
      `
| Data | Store | Why |
|---|---|---|
| Catalog / product docs | **DynamoDB** (or MongoDB) | Flexible attributes per category, KV access by ASIN |
| Search | **Elasticsearch / OpenSearch** | Full-text, facets, ranking |
| Cart | **DynamoDB** | Always-writable, KV by customer_id (Dynamo paper origin) |
| Inventory | **DynamoDB with conditional writes** or Aurora | Atomic decrement with condition qty ≥ n |
| Orders | **Aurora PostgreSQL / MySQL**, sharded by customer_id | Transactions over order + items, rich queries |
| Prices | DynamoDB + Redis cache | Frequently updated, read on every page |
| Events | **Kafka / Kinesis** | Order lifecycle, CDC, search indexing |
`,
      `
~~~sql
products(asin PK, title, brand, category_path, attributes JSON, images[], updated_at)
offers(asin, offer_id, seller_id, price_cents, condition, fc_ids[], PRIMARY KEY(asin, offer_id))
inventory(sku_id, fc_id, on_hand INT, reserved INT, version, PRIMARY KEY(sku_id, fc_id))
reservations(reservation_id PK, order_id, sku_id, fc_id, qty, expires_at, status)
carts(customer_id PK, items JSON[{offer_id, qty, added_at}], version)
orders(order_id PK, customer_id, status, total_cents, currency, address JSON, idempotency_key UNIQUE, created_at)
order_items(order_id, line_no, offer_id, sku_id, qty, price_cents, fc_id, PRIMARY KEY(order_id, line_no))
order_events(order_id, seq, type, payload, ts)  -- audit + outbox
~~~
Reserve = UPDATE inventory SET reserved = reserved + :n WHERE sku_id=:s AND fc_id=:f AND on_hand - reserved >= :n.
`,
      `
**Read path:** Client → CDN (images, static, cached page fragments) → LB → API gateway → **Product Page BFF** fans out in parallel to Catalog, Pricing/Offers, Inventory (availability summary), Reviews; results cached in Redis/ElastiCache.
**Search:** Search Service → Elasticsearch; catalog changes arrive via CDC → Kafka → indexer.

**Checkout saga (orchestrated by Checkout Service):**
1. Validate cart version and recompute prices.
2. **Inventory Service: reserve** (conditional decrement, 15-min TTL).
3. **Payment Service: authorize** with Idempotency-Key = checkout id.
4. **Order Service:** create order (CONFIRMED) + outbox event **order.placed**.
5. On failure: compensate (release reservation, void authorization).
Downstream consumers: Fulfillment (pick/pack/ship, converts reservation to allocation), Notification, Analytics.
`,
      `
- **CDN** for images and static assets; edge-cached product page fragments for anonymous users (TTL 60s).
- **Redis/ElastiCache** for product docs (TTL 10 min, invalidated by CDC), price (TTL 60s), review summaries.
- **Availability** cached as coarse buckets (in stock / low / out) for browse; exact counts checked only at checkout.
- Search result caching for top queries (head queries are a small set with massive volume).
`,
      `
- Route 53 latency routing → ALB per region → services in multiple AZs.
- Cell-based architecture: customers hashed into **cells** (independent stacks) to limit blast radius.
- Least-outstanding-requests balancing for BFFs with high fan-out.
`,
      `
- **order.placed / order.cancelled / shipment.updated** on Kafka (partition by order_id) → fulfillment, email, analytics, search ranking signals.
- **Transactional outbox** in Order DB ensures events are published iff the order commits.
- **SQS** queues per consumer with DLQ for fulfillment tasks.
- Reservation expiry: delayed message / TTL sweeper releases stock not converted within 15 min.
`,
      `
- Catalog, offers by **ASIN** hash.
- Carts by **customer_id**.
- Orders by **customer_id** (order history queries) with order_id embedding the shard id.
- Inventory by **sku_id**; for hot deal SKUs split stock into N **sub-buckets** (sku#0..sku#9 each with qty/10) to spread contention.
`,
      `
- DynamoDB: multi-AZ synchronous; Global Tables for carts (multi-region, LWW / merge).
- Aurora: 6 copies across 3 AZs, quorum writes; read replicas for order history.
- Elasticsearch: 1–2 replicas per shard for read throughput.
- Kafka: RF=3, min.insync=2.
`,
      `
- Product images (multiple sizes, WebP/AVIF), JS/CSS bundles, and anonymous page fragments via CloudFront.
- Pre-warm for Prime Day deal pages.
- Signed URLs not needed (public content).
`,
      `
- **Cart: AP**, merge on conflict (union of items, max qty) — the classic Dynamo trade-off; better to resurrect a deleted item than lose an add.
- **Inventory reservation: strongly consistent** single-item conditional write.
- **Order + payment: exactly-once effect** via idempotency keys + saga state persisted.
- **Catalog/search/prices on product page: eventual** (≤ 1 min); price is re-validated at checkout.
`,
      `
- Browse survives backend issues via caches and degraded widgets (hide reviews/recs if down).
- Cart is always writable (DynamoDB multi-AZ/region).
- Checkout depends on inventory + payment; if payment provider is slow, accept order as PENDING_PAYMENT and authorize async (Amazon does this) — better than refusing orders.
- Cells limit outage blast radius to a fraction of customers.
`,
      `
- **Saga step fails:** compensations are idempotent; saga state machine persisted so a crashed orchestrator resumes.
- **Payment timeout (unknown outcome):** query PSP by idempotency key before retrying; never charge twice.
- **Reservation leak:** TTL-based release; reconciliation job compares reservations vs orders.
- **Duplicate checkout:** UNIQUE(idempotency_key) on orders.
`,
      `
- Read path scales via CDN + caches + ES replicas.
- Transactional services scale by sharding and cells.
- Prime Day: pre-provision (load tests at 2x expected), queue-based admission for deal pages ("waiting room"), sub-bucketed inventory for deals.
`,
      `
- **Hot SKU inventory** (lightning deal) → sub-buckets, or a single-writer in-memory counter per SKU with async persistence and token pre-allocation.
- **Product page fan-out** → parallel calls, timeouts, partial rendering.
- **Search indexing lag** after massive price updates → prioritize price/availability partial updates over full reindex.
`,
      `
| Decision | Choice | Trade-off |
|---|---|---|
| Distributed transaction | **Saga** vs. 2PC | Saga = availability, but compensations and temporary inconsistency |
| Reserve at | Checkout vs. add-to-cart | Add-to-cart reservations would lock stock for abandoned carts |
| Cart consistency | AP with merge | Occasional resurrected item vs. never losing writes |
| Payment | Sync authorize vs. async | Async keeps checkout available, may cancel later on decline |
| Architecture | Cells | Duplication & ops overhead vs. contained blast radius |
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'Web / app client', kind: 'client' },
        { id: 'cdn', label: 'CDN (images, static, fragments)', kind: 'cdn' },
        { id: 'lb', label: 'Load Balancer', kind: 'loadbalancer' },
        { id: 'gw', label: 'API Gateway', kind: 'apigateway' },
        { id: 'catalog', label: 'Catalog / Product Service', kind: 'microservice' },
        { id: 'search', label: 'Search Service', kind: 'search' },
        { id: 'es', label: 'Elasticsearch (products)', kind: 'elasticsearch' },
        { id: 'cart', label: 'Cart Service', kind: 'microservice' },
        { id: 'ddb', label: 'DynamoDB (catalog, carts, inventory)', kind: 'dynamodb' },
        { id: 'checkout', label: 'Checkout Orchestrator (saga)', kind: 'microservice' },
        { id: 'inv', label: 'Inventory Service', kind: 'microservice' },
        { id: 'pay', label: 'Payment Service', kind: 'payment' },
        { id: 'order', label: 'Order Service', kind: 'microservice' },
        { id: 'orderdb', label: 'Aurora Postgres (orders)', kind: 'postgres' },
        { id: 'kafka', label: 'Kafka (order events)', kind: 'kafka' },
        { id: 'redis', label: 'Redis (product/price cache)', kind: 'redis' },
      ],
      edges: [
        { from: 'client', to: 'cdn', label: 'static/images' },
        { from: 'client', to: 'lb', label: 'HTTPS' },
        { from: 'lb', to: 'gw', label: 'route' },
        { from: 'gw', to: 'catalog', label: 'product page' },
        { from: 'catalog', to: 'redis', label: 'read-through' },
        { from: 'catalog', to: 'ddb', label: 'read' },
        { from: 'gw', to: 'search', label: 'search' },
        { from: 'search', to: 'es', label: 'query' },
        { from: 'gw', to: 'cart', label: 'cart CRUD' },
        { from: 'cart', to: 'ddb', label: 'write' },
        { from: 'gw', to: 'checkout', label: 'POST /checkout' },
        { from: 'checkout', to: 'inv', label: '1. reserve' },
        { from: 'inv', to: 'ddb', label: 'conditional decrement' },
        { from: 'checkout', to: 'pay', label: '2. authorize' },
        { from: 'checkout', to: 'order', label: '3. create order' },
        { from: 'order', to: 'orderdb', label: 'write + outbox' },
        { from: 'order', to: 'kafka', label: 'publish order.placed' },
        { from: 'kafka', to: 'search', label: 'CDC / reindex' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['search', 'product', 'cart', 'checkout', 'inventory', 'order', 'payment'] },
      { dimension: 'Requirement coverage', keywords: ['prime day', 'peak', 'orders/s', 'qps', 'read-heavy', 'storage'] },
      { dimension: 'API design', keywords: ['idempotency', 'post /checkout', 'cart', 'cursor', '409', 'cart_version'] },
      { dimension: 'Database design', keywords: ['dynamodb', 'elasticsearch', 'postgres', 'aurora', 'conditional write', 'orders table'] },
      { dimension: 'Concurrency', keywords: ['oversell', 'reserve', 'reservation', 'conditional', 'atomic', 'optimistic', 'lock'] },
      { dimension: 'Fault tolerance', keywords: ['saga', 'compensat', 'outbox', 'idempotent', 'retry', 'dlq'] },
      { dimension: 'Scalability', keywords: ['cache', 'cdn', 'redis', 'shard', 'cell', 'hot sku', 'sub-bucket'] },
      { dimension: 'Scalability', keywords: ['kafka', 'event', 'async', 'cdc', 'queue', 'fulfillment'] },
      { dimension: 'Trade-offs', keywords: ['eventual consistency', 'strong consistency', '2pc', 'ap', 'merge', 'availability'] },
    ],
    followUps: [
      'A lightning deal: 10,000 units, 1M customers click "Buy" in the first second. How do you avoid overselling and melting the database?',
      'Payment authorization times out after inventory was reserved. What happens?',
      'Why not use a distributed transaction (2PC) across inventory, payment and order?',
      'How do you keep the search index consistent with price and stock changes?',
      'A customer adds items on mobile and laptop at the same time while offline. How do carts merge?',
      'How do you design for Prime Day traffic 10x normal?',
      'How would you split inventory across fulfillment centers and pick the FC for an order?',
    ],
    whatIf: [
      'A lightning deal with 1,000 units receives 2M checkout attempts in 10 seconds.',
      'The payment provider returns 30% timeouts during checkout.',
      'A seller fat-fingers a price to $0.01 on a $2,000 TV.',
      'The Elasticsearch cluster is down; product pages still work.',
      'An AZ hosting the Order DB primary fails at peak.',
    ],
    next: ['hld-payment-system', 'distributed-rate-limiter'],
  },
  // ───────────────────────────────────────────── Payment System
  {
    slug: 'hld-payment-system',
    kind: 'HLD',
    title: 'Payment System',
    difficulty: 'Hard',
    tags: ['consistency', 'message-queues', 'availability', 'api-design', 'replication'],
    companies: ['Stripe', 'PayPal', 'Amazon', 'Razorpay', 'Uber'],
    summary: 'Design a payment platform: idempotent charge APIs, PSP integration, payment state machine, double-entry ledger and reconciliation.',
    statement: `## Design a Payment System

Design the payment backend for a large e-commerce marketplace (or a Stripe-like platform). Merchants/clients create payments; the system charges cards and wallets via external **Payment Service Providers (PSPs)**, records money movement in a **ledger**, pays out sellers, and handles refunds.

Design for **10M payments/day** with **peaks of 3k payments/s**.

Focus on: **exactly-once money movement** (idempotency, retries with unknown outcomes), the payment state machine, a double-entry ledger, PSP webhooks, and daily reconciliation.`,
    functional: [
      'Create a payment (amount, currency, payment method) with an idempotency key',
      'Authorize and capture card payments via PSPs (Stripe/Adyen/Braintree); support 3-D Secure',
      'Refunds (full and partial) and voids',
      'Double-entry ledger recording every money movement',
      'Seller payouts on a schedule (net of fees)',
      'Webhook notifications to merchants on payment state changes',
      'Daily reconciliation against PSP settlement files',
      'Multi-currency amounts (store minor units + currency)',
    ],
    nonFunctional: [
      'Never double charge; never lose a successful payment (exactly-once effect)',
      'Payment API p99 < 1s excluding PSP latency; PSP calls time out at 10s',
      '99.99% availability for accepting payments',
      'Ledger is append-only, immutable and balanced (sum of debits = credits)',
      'PCI-DSS: raw card data never touches our core services (tokenization)',
      'Reconciliation discrepancies detected within 24h; full audit trail retained 7+ years',
    ],
    clarifyingQuestions: [
      { q: 'Are we the PSP or using PSPs?', a: 'We integrate external PSPs; we do not connect to card networks directly.' },
      { q: 'Volume?', a: '10M payments/day, peak 3k/s (flash sales), avg ticket $50.' },
      { q: 'Payment methods?', a: 'Cards (tokenized via PSP vault), wallets; bank transfers out of scope.' },
      { q: 'Auth and capture separately?', a: 'Yes: authorize at checkout, capture at shipment (or immediately for digital goods).' },
      { q: 'Payouts?', a: 'Daily batch payouts to sellers via PSP payout API.' },
      { q: 'Multi-currency/FX?', a: 'Accept multiple currencies; FX conversion via PSP; store amounts as integer minor units.' },
    ],
    hints: [
      'Payments are low QPS but zero-tolerance for errors. List the failure cases first: timeout with unknown result, duplicate request, PSP webhook arriving before our response.',
      'Design POST /payments with an Idempotency-Key; responses must be replayable. Define the payment state machine (CREATED → AUTHORIZED → CAPTURED → REFUNDED / FAILED).',
      'Use a relational ACID database (Postgres) for payments and the ledger. Model the ledger as double-entry: each transaction = balanced debit/credit entries.',
      'Components: Payment API, Payment Orchestrator, PSP Adapter (per provider), Ledger Service, Webhook Ingest, Reconciliation, Payout Service, and Kafka for events via an outbox.',
      'Scale is easy (shard by merchant); the hard part is correctness: idempotency table with unique constraint, outbox pattern, and PSP idempotency keys on every call.',
      'What happens if our DB commit fails after the PSP charged? If the PSP is down? If the webhook is duplicated or out of order? Reconciliation is the final safety net.',
    ],
    sections: sections(
      `
- Pay-in (authorize/capture), refunds, payouts, ledger, merchant webhooks, reconciliation.
- **Correctness > latency > throughput.**
- **Out of scope:** fraud ML (call Risk Service as a black box), card network connectivity, tax.
`,
      `
~~~
Payments: 10M/day × 2 KB (payment + attempts) = 20 GB/day
Ledger: ~4 entries per payment (charge, fee, seller credit, platform) × 200 B × 10M = 8 GB/day
Events/audit: ~10 per payment × 500 B = 50 GB/day
Total ≈ 80 GB/day → ~30 TB/yr; retain 7 years ≈ 200 TB (older partitions to cold storage)
~~~
`,
      `
~~~
Payments: 10M / 86,400 ≈ 115/s avg, 3k/s peak
PSP calls: ~2 per payment (auth + capture) → 230/s avg, 6k/s peak
Webhooks in: ~3 per payment → 350/s avg
Ledger writes: 4 entries × 115 = 460 rows/s avg, ~12k rows/s peak
Bandwidth is trivial (< 10 MB/s); the constraint is PSP latency (300ms–3s) → many concurrent in-flight calls
  Little's law: 3k/s × 2s = 6,000 concurrent PSP requests at peak → async I/O
~~~
`,
      `
~~~http
POST /v1/payments
Idempotency-Key: 5f3c...   (required)
{ "amount": 4999, "currency": "USD", "payment_method": "pm_tok_123", "capture": "manual",
  "order_id": "ord_9", "merchant_id": "m_1", "metadata": {...} }
→ 201 { "id": "pay_abc", "status": "requires_action" | "authorized" | "failed", "next_action": {3ds_url} }
   Same key + same body → same response; same key + different body → 422

POST /v1/payments/{id}/capture { amount? }     Idempotency-Key
POST /v1/payments/{id}/refunds { amount, reason } Idempotency-Key
GET  /v1/payments/{id}
POST /internal/psp/{provider}/webhooks   (signature verified)
~~~
Card data is collected by the PSP's hosted fields/SDK → we only see tokens (keeps us out of most PCI scope).
`,
      `
| Data | Store | Why |
|---|---|---|
| Payments, attempts, idempotency keys | **PostgreSQL** (sharded by merchant_id) | ACID, unique constraints, row locks |
| Ledger | **PostgreSQL** append-only (or a dedicated ledger DB like TigerBeetle) | Serializable balanced transactions |
| Events / outbox relay | **Kafka** | Durable fan-out to webhooks, analytics, payouts |
| Webhook delivery queue | Kafka/SQS with retries | At-least-once to merchants |
| Settlement files | **S3** | Raw PSP reports for reconciliation, audit |

NoSQL eventual consistency is the wrong default for money.
`,
      `
~~~sql
idempotency_keys(merchant_id, key, request_hash, response JSONB, status, created_at,
                 PRIMARY KEY (merchant_id, key))          -- TTL 24h-7d
payments(payment_id PK, merchant_id, order_id, amount BIGINT, currency CHAR(3),
         status, psp, psp_payment_id UNIQUE, version INT, created_at, updated_at)
payment_attempts(attempt_id PK, payment_id, op, psp_idempotency_key UNIQUE, request, response, status, created_at)
ledger_transactions(txn_id PK, payment_id, type, created_at)
ledger_entries(entry_id PK, txn_id, account_id, direction CHAR(1) CHECK (direction IN ('D','C')),
               amount BIGINT CHECK (amount > 0), currency)   -- per txn: SUM(D) = SUM(C)
accounts(account_id PK, owner_type, owner_id, currency, kind)   -- customer_receivable, merchant_payable, platform_fees, psp_clearing
outbox(id BIGSERIAL PK, aggregate_id, event_type, payload, created_at, published_at NULL)
~~~
Balances are derived (SUM of entries) or maintained in a balances table updated in the same transaction.
`,
      `
1. **Payment API** validates, checks **idempotency_keys** (INSERT … ON CONFLICT → return stored response), calls Risk Service.
2. **Payment Orchestrator** persists payment (CREATED) + attempt with a deterministic **PSP idempotency key**, then calls the **PSP Adapter**.
3. PSP response → update state (AUTHORIZED/FAILED) + write ledger entries + outbox row **in one DB transaction**.
4. **Outbox relay** (CDC/Debezium) publishes payment events to Kafka → **Webhook Service** (to merchants), Order Service, analytics.
5. **Webhook Ingest** receives PSP webhooks (async results, 3DS, chargebacks), verifies signature, dedupes by PSP event id, applies state transitions idempotently.
6. **Reconciliation** job daily: download PSP settlement files to S3 → match against ledger → flag mismatches.
7. **Payout Service**: daily, compute merchant_payable balances → PSP payout API → ledger entries.
`,
      `
- Minimal by design: correctness requires reading payment state from the primary.
- Cache **idempotent responses** (they are immutable once completed) and merchant config (fees, PSP routing) in Redis.
- Never cache balances used for authorization decisions.
`,
      `
- L7 LB with TLS termination, mTLS between internal services.
- PSP Adapter keeps **connection pools** per PSP; route between PSPs by success rate, cost, and health (smart routing).
- Sticky routing not needed — idempotency makes any instance safe to retry.
`,
      `
- **Outbox → Kafka** (partition by payment_id) guarantees events only for committed state.
- Consumers must be idempotent (dedupe on event_id).
- **Webhook delivery** to merchants: at-least-once with exponential backoff up to 3 days; DLQ + dashboard.
- **Delayed jobs:** auto-void uncaptured authorizations after 7 days; poll PSP for payments stuck in PENDING.
`,
      `
- Shard payments and ledger by **merchant_id** (keeps a merchant's ledger balanced within one shard).
- Platform-wide accounts (fees, PSP clearing) would be hot rows → split into N sub-accounts and aggregate.
- Idempotency table co-located with payments on the same shard (same transaction).
`,
      `
- Postgres with **synchronous replication** to a standby in another AZ (RPO = 0); async to DR region.
- Failover via Patroni; clients retry with the same idempotency key.
- Kafka RF=3, acks=all, min.insync.replicas=2.
- Settlement files and audit logs: S3 with versioning + Object Lock (WORM) for compliance.
`,
      `
- Not used for payment APIs.
- The checkout payment SDK/hosted fields JS is served from the PSP's CDN (keeps card entry in PSP scope).
`,
      `
- **Strong consistency** for payment state and ledger (single-shard ACID transactions; SERIALIZABLE or SELECT … FOR UPDATE on the payment row).
- **State machine** with allowed transitions + version column (optimistic concurrency) → webhook and API updates cannot race into invalid states.
- **External consistency with PSP** is eventual → closed by webhooks, status polling and reconciliation.
- Exactly-once = **at-least-once delivery + idempotent processing** at every hop.
`,
      `
- Multi-PSP routing: if one PSP's error rate spikes, route new payments to another (circuit breaker per PSP).
- Accept payment and process async (PENDING) when PSP is slow, if the business permits.
- Region active-passive for the DB (strong consistency) with fast failover; stateless API active-active.
`,
      `
- **Timeout with unknown outcome:** mark attempt UNKNOWN; retry with the **same PSP idempotency key** (PSP dedupes) or query PSP status — never create a new charge.
- **Crash after PSP success, before DB commit:** recovery worker scans attempts in IN_FLIGHT and queries the PSP; webhook also arrives.
- **Duplicate/out-of-order webhooks:** dedupe by event id; state machine ignores transitions that move backward.
- **Reconciliation mismatch:** auto-fix known patterns, otherwise ticket for finance ops.
`,
      `
- Throughput scales by merchant sharding + async PSP I/O.
- 10x: more PSP connections, more shards; ledger write rate ~120k rows/s handled by sharded Postgres or a purpose-built ledger.
- Reconciliation parallelized per PSP/day/merchant.
`,
      `
- **PSP latency** dominates; use non-blocking clients and bounded concurrency per PSP.
- **Hot ledger accounts** (platform fees) → sub-accounts.
- **Idempotency table growth** → partition by day, drop after retention.
`,
      `
| Decision | Choice | Trade-off |
|---|---|---|
| Store | Postgres (CP) | Less write scale than NoSQL, but ACID is non-negotiable |
| Distributed workflow | Orchestrated saga + outbox | No 2PC with PSPs (impossible anyway); needs reconciliation |
| Ledger | Double-entry, append-only | More rows; but auditable and self-checking |
| Sync vs async PSP | Sync for auth with timeout + async recovery | Simpler UX, careful unknown-state handling |
| Multi-PSP | Smart routing | Better uptime & cost; more adapters to maintain |
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'Checkout client / Merchant', kind: 'client' },
        { id: 'gw', label: 'API Gateway (auth, mTLS)', kind: 'apigateway' },
        { id: 'api', label: 'Payment API (idempotency)', kind: 'microservice' },
        { id: 'risk', label: 'Risk Service', kind: 'microservice' },
        { id: 'orch', label: 'Payment Orchestrator', kind: 'microservice' },
        { id: 'psp', label: 'PSP Adapter → Stripe/Adyen', kind: 'payment' },
        { id: 'db', label: 'PostgreSQL (payments, idempotency)', kind: 'postgres' },
        { id: 'ledger', label: 'Ledger Service', kind: 'microservice' },
        { id: 'ledgerdb', label: 'PostgreSQL (double-entry ledger)', kind: 'postgres' },
        { id: 'kafka', label: 'Kafka (outbox events)', kind: 'kafka' },
        { id: 'webhook', label: 'Webhook Ingest (PSP events)', kind: 'microservice' },
        { id: 'notify', label: 'Merchant Webhook Delivery', kind: 'notification' },
        { id: 'recon', label: 'Reconciliation Job', kind: 'worker' },
        { id: 's3', label: 'S3 (settlement files, audit)', kind: 's3' },
      ],
      edges: [
        { from: 'client', to: 'gw', label: 'POST /payments + Idempotency-Key' },
        { from: 'gw', to: 'api', label: 'HTTPS' },
        { from: 'api', to: 'db', label: 'insert idempotency key' },
        { from: 'api', to: 'risk', label: 'score' },
        { from: 'api', to: 'orch', label: 'process' },
        { from: 'orch', to: 'psp', label: 'authorize (psp idempotency key)' },
        { from: 'orch', to: 'db', label: 'state + outbox (1 txn)' },
        { from: 'orch', to: 'ledger', label: 'post entries' },
        { from: 'ledger', to: 'ledgerdb', label: 'balanced write' },
        { from: 'db', to: 'kafka', label: 'outbox relay (CDC)' },
        { from: 'kafka', to: 'notify', label: 'payment.updated' },
        { from: 'psp', to: 'webhook', label: 'async webhook' },
        { from: 'webhook', to: 'orch', label: 'apply transition' },
        { from: 'recon', to: 's3', label: 'read settlement' },
        { from: 'recon', to: 'ledgerdb', label: 'match entries' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['authorize', 'capture', 'refund', 'payout', 'ledger', 'reconciliation'] },
      { dimension: 'API design', keywords: ['idempotency', 'idempotency-key', 'post /payments', 'replay', '422', 'webhook'] },
      { dimension: 'Database design', keywords: ['postgres', 'acid', 'double-entry', 'debit', 'credit', 'ledger', 'unique constraint'] },
      { dimension: 'Database design', keywords: ['state machine', 'status', 'authorized', 'captured', 'version', 'transition'] },
      { dimension: 'Fault tolerance', keywords: ['timeout', 'unknown', 'retry', 'reconcil', 'poll', 'recovery'] },
      { dimension: 'Fault tolerance', keywords: ['outbox', 'cdc', 'kafka', 'at-least-once', 'dedupe', 'exactly-once'] },
      { dimension: 'Concurrency', keywords: ['optimistic', 'for update', 'lock', 'serializable', 'race', 'version'] },
      { dimension: 'Scalability', keywords: ['shard', 'merchant_id', 'psp routing', 'circuit breaker', 'async'] },
      { dimension: 'Trade-offs', keywords: ['strong consistency', 'saga', '2pc', 'pci', 'tokeniz', 'eventual'] },
    ],
    followUps: [
      'The PSP call times out after 10s. Did the customer get charged? What do you do next?',
      'Our service crashes after the PSP returns success but before we commit. How do we recover?',
      'How do you guarantee merchant webhooks are delivered exactly once from the merchant\'s point of view?',
      'Walk me through the ledger entries for a $100 purchase with a $3 platform fee and a later $40 refund.',
      'How do you reconcile against PSP settlement files and what kinds of mismatches do you expect?',
      'How would you add a second PSP and route traffic between them?',
      'How do you handle chargebacks arriving 60 days later?',
    ],
    whatIf: [
      'The primary PSP has a 45-minute outage during a flash sale.',
      'A bug double-posted ledger entries for 2 hours.',
      'A client retries the same idempotency key with a different amount.',
      'PSP webhooks arrive before your synchronous response is committed.',
      'Finance reports a $12,000 mismatch in yesterday\'s settlement.',
    ],
    next: ['amazon', 'hld-notification-service'],
  },
  // ───────────────────────────────────────────── Notification Service
  {
    slug: 'hld-notification-service',
    kind: 'HLD',
    title: 'Notification Service',
    difficulty: 'Medium',
    tags: ['message-queues', 'rate-limiting', 'availability', 'scalability', 'api-design'],
    companies: ['Google', 'Pinterest', 'OCI', 'Stubhub', 'Amazon', 'Airbnb', 'Instacart', 'Uber', 'LinkedIn', 'Swiggy'],
    summary: 'Design a multi-channel (push, SMS, email, in-app) notification platform with priorities, preferences, dedupe and retries at 1B/day.',
    statement: `## Design a Notification Service

Internal services (orders, payments, social, marketing) need to notify users via **push (APNs/FCM), SMS, email and in-app**. Build a shared platform that accepts notification requests, applies user preferences and rate limits, renders templates, delivers through third-party providers, and tracks delivery.

Design for **1B notifications/day** with marketing campaigns that burst to **100k/s**, while keeping transactional messages (OTP, order updates) fast.

Focus on: priority isolation, at-least-once delivery with deduplication, provider failover, user preferences/quiet hours, and per-user frequency caps.`,
    functional: [
      'API for services to send a notification to a user (or segment) on one or more channels',
      'Channels: iOS/Android push, SMS, email, in-app inbox',
      'Templates with localization and variables',
      'User preferences: opt-out per channel and category, quiet hours, time zone',
      'Priorities: critical (OTP), transactional, marketing',
      'Scheduling (send at time T) and bulk campaigns to segments',
      'Delivery tracking: sent, delivered, opened, clicked, failed',
      'Device token registry; remove invalid tokens',
    ],
    nonFunctional: [
      'OTP/critical: enqueue-to-provider p99 < 1s; transactional < 5s; marketing best-effort within the campaign window',
      'Sustain 12k/s average, 100k/s campaign bursts without delaying critical traffic',
      'At-least-once delivery to providers; duplicate user-visible notifications < 0.01%',
      '99.99% availability of the ingestion API',
      'Per-user frequency caps (e.g. max 3 marketing pushes/day) enforced',
      'Delivery status queryable within 1 minute',
    ],
    clarifyingQuestions: [
      { q: 'Volume and mix?', a: '1B/day: 70% push, 20% email, 8% in-app, 2% SMS. Campaigns up to 100M users in an hour.' },
      { q: 'Who calls us?', a: 'Internal services only, authenticated via service tokens; not end users.' },
      { q: 'Do we build SMS/email delivery ourselves?', a: 'No, use providers: APNs, FCM, Twilio/SNS for SMS, SES/SendGrid for email.' },
      { q: 'Exactly-once?', a: 'Best effort: at-least-once with dedupe; OTP duplicates are tolerable, marketing duplicates are not great.' },
      { q: 'Segments?', a: 'A segmentation service gives us user lists; we must expand and throttle.' },
      { q: 'Retention of logs?', a: 'Delivery logs 90 days, aggregates 2 years.' },
    ],
    hints: [
      'Estimate per-channel throughput and the burst rate. Note SMS providers often limit you to a few hundred/s per sender — plan around provider limits.',
      'Design POST /notifications with idempotency key, user_id or segment, channel list, template id, priority, and optional send_at.',
      'You need a preferences store (user → opt-ins, quiet hours), a device token store, a template store, and an append-heavy delivery log (Cassandra).',
      'Pipeline: API → validate & dedupe → Kafka per priority → preference/rate-limit filter → render → per-channel queues → channel workers → providers.',
      'Isolate priorities with separate topics/consumer pools. Throttle per provider (token bucket) and per user (frequency caps in Redis). Expand campaigns in batches.',
      'Provider outage, invalid tokens, retry storms, duplicate sends after worker crash, and a campaign that accidentally targets all users twice.',
    ],
    sections: sections(
      `
- Multi-channel send, templates, preferences, priorities, scheduling, campaigns, tracking, token registry.
- **Out of scope:** building SMTP/SMS infra, segmentation logic, A/B testing of content.
- Key NFRs: priority isolation, provider rate limits, dedupe, high availability of ingestion.
`,
      `
~~~
Delivery log: 1B/day × 300 B ≈ 300 GB/day → 90 days ≈ 27 TB (×3 RF ≈ 81 TB)
In-app inbox: 80M/day × 500 B ≈ 40 GB/day; keep 30 days ≈ 1.2 TB
Device tokens: 1B devices × 200 B = 200 GB
Preferences: 500M users × 500 B = 250 GB
Templates: thousands × few KB — negligible
~~~
`,
      `
~~~
Average: 1B / 86,400 ≈ 11.6k/s
  push 8.1k/s, email 2.3k/s, in-app 0.9k/s, SMS 230/s
Campaign burst: 100M users in 1h ≈ 28k/s extra; peak design 100k/s
Provider calls: FCM supports batch (500 tokens/request); APNs HTTP/2 multiplexed streams
Status callbacks (delivered/open/click): ~1.5× sends ≈ 17k/s
Bandwidth: email avg 30 KB → 2.3k × 30 KB ≈ 70 MB/s; push ~1 KB → 8 MB/s
~~~
`,
      `
~~~http
POST /v1/notifications
Idempotency-Key: order-123-shipped
{
  "recipient": { "user_id": "u_42" }  | { "segment_id": "seg_9" },
  "category": "order_updates", "priority": "transactional",
  "channels": ["push", "email"],      // or "auto" → use preferences + fallback
  "template_id": "order_shipped_v3", "data": { "order_id": "123", "eta": "Tue" },
  "send_at": "2026-12-24T09:00:00+05:30", "ttl_s": 86400, "collapse_key": "order-123"
}
→ 202 { "notification_id": "n_abc", "status": "accepted" }

GET  /v1/notifications/{id}          → per-channel statuses
POST /v1/devices { user_id, platform, token, app_version }   DELETE /v1/devices/{token}
GET/PUT /v1/users/{id}/preferences
GET  /v1/users/{id}/inbox?cursor=     (in-app)
POST /v1/providers/{p}/callbacks      (delivery receipts)
~~~
`,
      `
| Data | Store | Why |
|---|---|---|
| Notification requests & status log | **Cassandra** | Write-heavy, time series, TTL |
| In-app inbox | Cassandra partitioned by user_id | Per-user time-ordered reads |
| Preferences, device tokens | **DynamoDB / MySQL** + Redis cache | Read on every send, low latency |
| Templates | Postgres + local cache | Versioned, small |
| Dedupe + frequency caps | **Redis** | SETNX with TTL, INCR counters |
| Queues | **Kafka** (pipeline) + per-channel queues | Durable buffering of bursts |
| Scheduled sends | Redis sorted set / DynamoDB TTL / scheduler DB | Time-ordered due jobs |
`,
      `
~~~sql
notifications(notification_id, user_id, category, priority, template_id, data, created_at, idem_key)
  -- Cassandra PK ((user_id), created_at, notification_id)
deliveries(notification_id, channel, provider, status, provider_msg_id, attempts, updated_at,
  PRIMARY KEY ((notification_id), channel))
devices(user_id, token, platform, app_version, last_seen, is_valid, PRIMARY KEY ((user_id), token))
preferences(user_id PK, channels JSON {push:true,sms:false}, categories JSON, quiet_hours, tz, locale)
templates(template_id, version, channel, locale, subject, body, PRIMARY KEY(template_id, version, channel, locale))

-- Redis
SET dedupe:{idem_key} 1 NX EX 86400
INCR cap:{user_id}:marketing:{yyyymmdd}  EXPIRE 2d
ZADD scheduled {send_at_epoch} {notification_id}
~~~
`,
      `
1. **Notification API** authenticates the calling service, validates, dedupes on Idempotency-Key (Redis SETNX), persists request, publishes to **Kafka topic by priority** (critical / transactional / marketing). Scheduled requests go to the **Scheduler** which publishes when due.
2. **Campaign Expander** turns a segment into per-user messages in batches (paginated user lists), throttled to the campaign rate.
3. **Router/Filter workers:** load preferences + device tokens (cached), apply opt-outs, quiet hours (defer), frequency caps, choose channels → **render** template → enqueue to **per-channel queues** (push-ios, push-android, email, sms, inapp).
4. **Channel workers** call providers with per-provider rate limiting (token bucket), batching (FCM multicast), and retries; write status to Cassandra.
5. **Callback ingest** processes provider receipts, bounces, invalid tokens (deactivate), opens/clicks → status + analytics via Kafka.
`,
      `
- **Preferences and device tokens** cached in Redis (TTL 10 min, invalidated on update) — read for every notification.
- **Templates** cached in-process (versioned, immutable).
- **Dedupe keys** in Redis with TTL equal to the idempotency window.
- Avoid caching statuses — written once per transition, read rarely.
`,
      `
- API behind L7 LB, stateless, autoscaled.
- Workers scale by Kafka consumer group partitions; separate consumer pools per priority so marketing cannot starve OTP.
- Provider connections: persistent HTTP/2 pools to APNs per worker; spread load across multiple provider accounts/regions.
`,
      `
- **Kafka topics per priority** + **per-channel** queues decouple ingestion, filtering and delivery stages.
- Retry topics with increasing delays (retry-1m, retry-10m, retry-1h) → then **DLQ**.
- Partition by user_id: keeps per-user ordering and makes frequency caps local.
- Backpressure: if a provider throttles, channel workers slow consumption; Kafka buffers hours of traffic.
`,
      `
- Kafka partitions by **user_id**.
- Cassandra deliveries/inbox by **user_id** / notification_id.
- Redis cluster by key hash (dedupe, caps, cache).
- Campaign expansion sharded by segment chunk (user_id range).
`,
      `
- Kafka RF=3, acks=all for critical & transactional topics.
- Cassandra RF=3, LOCAL_QUORUM writes.
- Multi-region deployment; critical OTP traffic can be served from either region with provider accounts per region.
`,
      `
- Not on the send path. Email images and rich-push media are hosted on a CDN with long TTL (tracked click redirects go through a link service).
`,
      `
- Delivery is **at-least-once**; idempotency key at ingestion + provider-level idempotency (e.g. collapse keys, apns-id) reduce duplicates.
- Status is eventually consistent (callbacks arrive seconds to hours later).
- Preferences updates take effect within cache TTL (≤ 10 min); unsubscribe must be honored quickly → invalidate cache on update.
`,
      `
- Ingestion API only depends on Redis + Kafka; downstream outages just grow the backlog.
- **Provider failover:** SMS via Twilio → fallback to SNS/another vendor; email via SES → SendGrid; circuit breaker per provider.
- Graceful degradation: pause marketing topics entirely during incidents to protect critical traffic.
`,
      `
- **Worker crash after provider call, before status write:** message redelivered → duplicate risk mitigated by checking deliveries status + provider idempotency where available.
- **Invalid tokens** (APNs 410, FCM NotRegistered): deactivate token, stop retrying.
- **Retry storms:** exponential backoff + jitter; cap attempts; respect Retry-After.
- **Poison messages** (bad template data): DLQ + alert the owning team.
`,
      `
- All stages horizontally scalable via partitions.
- Provider throughput is the true ceiling → negotiate higher limits, use multiple sender IDs/accounts, batch APIs.
- 10x campaigns: pre-render per locale, expand segments ahead of send time, spread across the window.
`,
      `
- **Provider rate limits** (SMS ~100-1000/s per sender) → distributed token bucket per provider account.
- **Preference lookups** at 100k/s → cache + batch reads.
- **Hot users** (power users with many devices) — cap per user.
- **Campaign "thundering herd"** of opens → the app backend, not us, gets hammered → stagger sends.
`,
      `
| Decision | Choice | Trade-off |
|---|---|---|
| Delivery semantics | At-least-once + dedupe | Rare duplicates vs. never losing an OTP |
| Priority isolation | Separate topics & pools | More infra, guaranteed latency for critical |
| Channel choice | Caller specifies vs. platform decides ("auto") | Platform decides → consistent UX & fallback, less caller control |
| Quiet hours | Defer vs. drop | Defer keeps value; drop for time-sensitive marketing past TTL |
| Store | Cassandra for logs | Cheap high-volume writes; weak ad-hoc querying (export to warehouse) |
`,
    ),
    reference: {
      nodes: [
        { id: 'svc', label: 'Internal services (orders, social)', kind: 'client' },
        { id: 'gw', label: 'API Gateway (service auth)', kind: 'apigateway' },
        { id: 'api', label: 'Notification API', kind: 'microservice' },
        { id: 'redis', label: 'Redis (dedupe, caps, prefs cache)', kind: 'redis' },
        { id: 'kafka', label: 'Kafka (priority topics)', kind: 'kafka' },
        { id: 'sched', label: 'Scheduler / Campaign Expander', kind: 'worker' },
        { id: 'router', label: 'Router & Preference Filter', kind: 'worker' },
        { id: 'prefs', label: 'DynamoDB (prefs, device tokens)', kind: 'dynamodb' },
        { id: 'queues', label: 'Per-channel Queues', kind: 'queue' },
        { id: 'push', label: 'Push Workers → APNs/FCM', kind: 'notification' },
        { id: 'email', label: 'Email Workers → SES', kind: 'worker' },
        { id: 'sms', label: 'SMS Workers → Twilio', kind: 'worker' },
        { id: 'log', label: 'Cassandra (delivery log, inbox)', kind: 'cassandra' },
        { id: 'rl', label: 'Provider Rate Limiter', kind: 'ratelimiter' },
      ],
      edges: [
        { from: 'svc', to: 'gw', label: 'POST /notifications' },
        { from: 'gw', to: 'api', label: 'HTTPS' },
        { from: 'api', to: 'redis', label: 'SETNX idempotency' },
        { from: 'api', to: 'kafka', label: 'publish by priority' },
        { from: 'api', to: 'sched', label: 'send_at / segment' },
        { from: 'sched', to: 'kafka', label: 'publish when due' },
        { from: 'kafka', to: 'router', label: 'consume' },
        { from: 'router', to: 'prefs', label: 'read prefs/tokens' },
        { from: 'router', to: 'redis', label: 'frequency cap' },
        { from: 'router', to: 'queues', label: 'enqueue per channel' },
        { from: 'queues', to: 'push', label: 'consume' },
        { from: 'queues', to: 'email', label: 'consume' },
        { from: 'queues', to: 'sms', label: 'consume' },
        { from: 'push', to: 'rl', label: 'acquire token' },
        { from: 'sms', to: 'rl', label: 'acquire token' },
        { from: 'push', to: 'log', label: 'write status' },
        { from: 'email', to: 'log', label: 'write status' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['push', 'sms', 'email', 'in-app', 'template', 'preferences', 'scheduling'] },
      { dimension: 'Requirement coverage', keywords: ['1b/day', 'per second', 'burst', 'campaign', 'peak', 'qps'] },
      { dimension: 'API design', keywords: ['idempotency', 'post /notifications', 'priority', '202', 'template_id', 'callback'] },
      { dimension: 'Database design', keywords: ['cassandra', 'device token', 'preferences', 'delivery log', 'redis', 'ttl'] },
      { dimension: 'Scalability', keywords: ['kafka', 'queue', 'priority', 'topic', 'partition', 'worker'] },
      { dimension: 'Scalability', keywords: ['rate limit', 'token bucket', 'frequency cap', 'throttle', 'provider limit', 'batch'] },
      { dimension: 'Fault tolerance', keywords: ['retry', 'backoff', 'dlq', 'dead letter', 'failover', 'circuit breaker'] },
      { dimension: 'Fault tolerance', keywords: ['dedupe', 'duplicate', 'at-least-once', 'idempotent', 'invalid token'] },
      { dimension: 'Trade-offs', keywords: ['quiet hours', 'opt-out', 'isolation', 'apns', 'fcm', 'eventual'] },
    ],
    followUps: [
      'A marketing campaign to 100M users starts while users are logging in with OTPs. How do OTPs stay under 1s?',
      'Twilio is down. How do OTPs still go out?',
      'A worker crashes right after calling FCM. How do you avoid a duplicate push?',
      'How do you enforce "max 3 marketing pushes per user per day" across 200 workers?',
      'How do you implement quiet hours across time zones for a global campaign?',
      'How would you support "send email only if push is not opened within 1 hour"?',
      'How do you handle 20% of device tokens being invalid after a big app update?',
    ],
    whatIf: [
      'A bug enqueues the same 50M-user campaign twice.',
      'APNs starts returning 429 for 20 minutes.',
      'A user unsubscribes from marketing while a campaign is mid-flight.',
      'The Kafka cluster for marketing topics runs out of disk.',
      'Legal requires all SMS in one country to go through a specific local provider.',
    ],
    next: ['distributed-rate-limiter', 'whatsapp'],
  },
  // ───────────────────────────────────────────── Distributed Rate Limiter
  {
    slug: 'distributed-rate-limiter',
    kind: 'HLD',
    title: 'Distributed Rate Limiter',
    difficulty: 'Medium',
    tags: ['rate-limiting', 'caching', 'consistency', 'availability', 'api-design'],
    companies: ['Amazon', 'Atlassian', 'Uber', 'Patreon', 'Microsoft', 'Stripe', 'Headway', 'Reputation.com', 'Pinterest', 'Cloudflare', 'Google'],
    summary: 'Design a low-latency rate limiter shared by hundreds of gateway nodes enforcing per-key quotas at 1M requests/s.',
    statement: `## Design a Distributed Rate Limiter

Our public API is served by **500 API gateway instances across 3 regions**. We need to enforce limits like **"100 requests/s per API key"**, **"1,000 requests/min per user per endpoint"** and **global limits per tenant**, consistently across all instances.

Design for **1M requests/s** aggregate with **< 1ms p99 added latency**.

Focus on: algorithm choice (token bucket, sliding window log/counter), where state lives, atomicity under concurrency, multi-region behavior, rule configuration, and what happens when the limiter itself fails.`,
    functional: [
      'Limit requests per key (API key, user, IP, tenant) per endpoint with configurable rules',
      'Support burst + sustained rates (token bucket) and fixed/sliding windows',
      'Return 429 with Retry-After and X-RateLimit-Limit / Remaining / Reset headers',
      'Rules editable at runtime without redeploying gateways',
      'Different tiers (free, pro, enterprise) with different quotas',
      'Shadow mode: evaluate and log without enforcing',
      'Metrics: allowed/blocked per rule and key',
    ],
    nonFunctional: [
      'Added latency p99 < 1ms in-region (< 2ms worst case)',
      'Handle 1M checks/s; 50M active keys',
      'Accuracy: overshoot ≤ 5% of the limit under normal conditions',
      'Limiter failure must not take down the API (fail-open by default, fail-closed for sensitive rules like login)',
      'Rule changes propagate to all gateways within 10s',
      '99.99% availability',
    ],
    clarifyingQuestions: [
      { q: 'Client-side or server-side?', a: 'Server-side, in the API gateway (middleware), protecting backend services.' },
      { q: 'Granularity?', a: 'Per API key, per user, per IP, per endpoint and combinations; ~50M active keys.' },
      { q: 'How strict must it be?', a: 'Soft: ~5% overshoot acceptable for most rules; strict for login/OTP abuse rules.' },
      { q: 'Multi-region?', a: 'Yes; per-region enforcement is acceptable for most limits; a few global tenant quotas need cross-region aggregation.' },
      { q: 'Window sizes?', a: 'Per second, per minute, per day quotas.' },
      { q: 'What if the limiter store is down?', a: 'Fail open for general traffic; fail closed for auth endpoints.' },
    ],
    hints: [
      'Size the state: active keys × bytes per counter, and the ops/s against the store. Will it fit in a Redis cluster?',
      'Define the decision API: check(key, rule, cost) → allow/deny, remaining, reset. What headers does the client see?',
      'Compare token bucket, fixed window, sliding window log and sliding window counter on memory, accuracy and burst behavior.',
      'Place the limiter as gateway middleware that talks to a Redis cluster; make check-and-update atomic with a Lua script. Rules come from a config service.',
      'Reduce store round trips: local in-memory pre-check / token leasing (batches of tokens per gateway), pipeline Redis calls, shard by key.',
      'Redis node failure, network partition between regions, hot keys (one tenant at 100k req/s), and clock skew between gateways.',
    ],
    sections: sections(
      `
- Per-key, per-endpoint rules; tiers; burst + sustained; windows from 1s to 1 day.
- 429 + headers; runtime rule updates; shadow mode; metrics.
- **Out of scope:** DDoS at L3/L4 (handled by edge/CDN), billing quotas reconciliation.
`,
      `
~~~
Active keys: 50M; rules per key ~2 → 100M counters
Token bucket state: tokens (8 B) + last_refill_ts (8 B) + key (~40 B) + Redis overhead (~50 B) ≈ 110 B
100M × 110 B ≈ 11 GB → a Redis cluster of 6 primaries (+6 replicas) with headroom
Sliding window log would store every request timestamp: 100 req/s × 60 s × 8 B per key → infeasible at 50M keys
Rules: ~10k rules × 1 KB → in-memory on every gateway
~~~
`,
      `
~~~
Checks: 1M req/s × ~1.5 rules evaluated = 1.5M Redis ops/s
One Redis primary ≈ 100-200k simple ops/s (Lua script ~50-100k/s)
  → 1.5M / 80k ≈ 19 primaries; with local token leasing cutting calls ~10x → ~3-6 primaries
Per gateway: 1M / 500 = 2k req/s
Network: 1.5M ops × ~150 B ≈ 225 MB/s across the cluster
~~~
`,
      `
~~~
// Internal (gateway → limiter library or sidecar)
check(keys: ["apikey:k_9:/v1/charges", "tenant:t_1"], cost: 1)
  → { allowed: bool, limit: 100, remaining: 37, reset_ms: 420, rule_id }

// HTTP response to clients
HTTP/1.1 429 Too Many Requests
Retry-After: 1
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 0
X-RateLimit-Reset: 1735000000

// Admin
PUT /v1/rate-limit-rules/{id}
{ "match": { "endpoint": "/v1/charges", "tier": "pro" }, "key": "api_key",
  "algorithm": "token_bucket", "rate": 100, "per": "1s", "burst": 200,
  "mode": "enforce" | "shadow", "failure_mode": "open" | "closed" }
~~~
`,
      `
| Data | Store | Why |
|---|---|---|
| Counters / buckets | **Redis Cluster** | Sub-ms ops, atomic Lua scripts, TTL expiry |
| Rules | **Postgres** (source of truth) → pushed to gateways via config service (etcd/Consul watch) | Versioned, audited |
| Decisions log/metrics | Kafka → time-series DB | High-volume, async |

Alternatives: in-memory only per gateway (inaccurate with 500 nodes — limit / N), Memcached (no atomic scripts), DynamoDB (too slow for < 1ms).
`,
      `
~~~
-- Redis token bucket per (rule, key)
HSET rl:{apikey:k_9}:r12  tokens 37.5  ts 1735000000123   EXPIRE 2 × (burst/rate)

-- Atomic Lua (simplified)
local tokens, ts = redis.call('HMGET', KEYS[1], 'tokens', 'ts')
local now = tonumber(ARGV[1]); local rate = tonumber(ARGV[2]); local burst = tonumber(ARGV[3]); local cost = tonumber(ARGV[4])
tokens = math.min(burst, (tonumber(tokens) or burst) + (now - (tonumber(ts) or now)) * rate / 1000)
local allowed = tokens >= cost
if allowed then tokens = tokens - cost end
redis.call('HSET', KEYS[1], 'tokens', tokens, 'ts', now)
redis.call('PEXPIRE', KEYS[1], math.ceil(burst / rate * 2000))
return { allowed and 1 or 0, tokens }

-- Sliding window counter: two fixed-window counters
INCR rl:{k}:{minute}  ; estimate = cur + prev × (1 - elapsed/60)

rules(rule_id PK, match JSON, key_type, algorithm, rate, per_ms, burst, mode, failure_mode, version, updated_at)
~~~
Hash tags {apikey:k_9} keep all of a key's rule buckets in one slot so one script can check several.
`,
      `
1. Request hits **API Gateway** → limiter middleware matches rules (in-memory rule trie by endpoint/tier).
2. **Local fast path:** each gateway keeps a small local bucket per hot key leased from Redis (e.g. grab 10 tokens at a time) → most checks need no network call.
3. **Global path:** EVALSHA Lua token bucket on the Redis shard owning the key (pipelined, 1 RTT ≈ 0.3ms in-AZ).
4. Allowed → forward to backend; denied → 429 with headers.
5. **Config Service** watches rule DB and pushes versioned rule sets to gateways (etcd watch / long poll) within seconds.
6. Decisions emitted async to **Kafka** → metrics, abuse detection, shadow-mode analysis.
`,
      `
- Rules cached in-process on every gateway (the "cache" is the whole rule set).
- **Token leasing** is effectively a write-back cache of quota: a gateway holds up to N tokens locally, accepting at most N × gateways overshoot.
- Deny-cache: once a key is denied, cache "denied until reset_ms" locally to stop hammering Redis during abuse.
`,
      `
- Gateways behind L4/L7 LB; the limiter is a library (no extra hop) or a sidecar on localhost.
- If using a separate limiter service, route requests for the same key to the same limiter node (consistent hashing) so it can keep counters in memory.
- Redis cluster client routes by slot.
`,
      `
- Not on the decision path (adds latency).
- Kafka for decision events/metrics, and for async **cross-region quota reconciliation**: regions publish usage deltas every second and adjust local budgets.
`,
      `
- Redis Cluster shards by key hash (16,384 slots) — keys spread uniformly.
- **Hot key** (one tenant at 100k req/s) → split the bucket into N sub-buckets (key#0..#7), each with rate/N, chosen randomly; or rely on local leasing.
`,
      `
- Redis primary + replica per shard; async replication → on failover a few hundred ms of counter updates lost → brief overshoot (acceptable).
- Per region independent clusters; global quotas use periodic sync rather than synchronous cross-region calls (50-150ms would blow the latency budget).
`,
      `
- Edge/CDN (Cloudflare/Akamai) can enforce coarse IP-level limits before traffic reaches gateways → protects origin from floods.
- Application-level per-key limits stay at the gateway where API keys are known.
`,
      `
- Exact global consistency is unnecessary: limiter correctness is "approximately ≤ limit".
- Atomicity per key via Lua (single-threaded Redis) avoids read-modify-write races between gateways.
- Use **Redis server time** (redis.call("TIME")) or a monotonic source to avoid gateway clock skew.
- Multi-region: each region gets a share of the global limit (static split or dynamic rebalancing via usage gossip).
`,
      `
- **Fail-open** by default: if Redis times out (budget 2ms), allow and fall back to a conservative local in-memory limiter (limit / gateways × 2).
- **Fail-closed** for sensitive rules (login, OTP send).
- Circuit breaker around Redis to avoid adding timeouts to every request when it is unhealthy.
`,
      `
- **Redis shard down:** replica promotion (~seconds); during failover use local limiter.
- **Config service down:** gateways keep last known rule set.
- **Gateway restart:** loses leased tokens (minor under-use, no harm).
- **Bad rule pushed** (limit 0 for all): rules are versioned with staged rollout + shadow mode first; one-click rollback.
`,
      `
- Scale Redis horizontally by adding shards; leasing reduces ops by 5-10x.
- 10x traffic (10M req/s): most checks become local with leased tokens; Redis only sees lease refills.
- Rule evaluation is O(matching rules), kept small via a trie on path + map on tier.
`,
      `
- **Network RTT to Redis** on every request → leasing, pipelining, co-located Redis per AZ.
- **Hot keys** → sub-buckets.
- **Lua script CPU** on Redis → keep scripts tiny; use EVALSHA.
- **Memory for long windows** (per-day quotas) → fixed-window counters with coarse granularity.
`,
      `
| Algorithm | Memory | Accuracy | Bursts | Use |
|---|---|---|---|---|
| Fixed window | 1 counter | Edge spikes (2x at boundary) | Allows boundary burst | Daily quotas |
| Sliding window log | O(requests) | Exact | Smooth | Low-volume strict (login) |
| **Sliding window counter** | 2 counters | ~exact (approximation) | Smooth | Per-minute limits |
| **Token bucket** | 2 fields | Exact rate + burst | Configurable burst | Default for APIs |
| Leaky bucket | Queue | Smooth output | No burst | Traffic shaping |

Also: **local-only** (fast, inaccurate) vs **centralized** (accurate, +RTT) → hybrid with leasing. **Fail-open** (availability) vs **fail-closed** (protection) per rule.
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'API clients', kind: 'client' },
        { id: 'cdn', label: 'CDN / Edge (IP limits)', kind: 'cdn' },
        { id: 'lb', label: 'Load Balancer', kind: 'loadbalancer' },
        { id: 'gw', label: 'API Gateway + limiter middleware', kind: 'apigateway' },
        { id: 'local', label: 'Local token lease cache', kind: 'cache' },
        { id: 'rl', label: 'Rate Limiter (Lua token bucket)', kind: 'ratelimiter' },
        { id: 'redis', label: 'Redis Cluster (buckets)', kind: 'redis' },
        { id: 'config', label: 'Rule Config Service', kind: 'microservice' },
        { id: 'rulesdb', label: 'PostgreSQL (rules)', kind: 'postgres' },
        { id: 'backend', label: 'Backend services', kind: 'microservice' },
        { id: 'kafka', label: 'Kafka (decision events)', kind: 'kafka' },
        { id: 'mon', label: 'Monitoring (allowed/blocked)', kind: 'monitoring' },
      ],
      edges: [
        { from: 'client', to: 'cdn', label: 'HTTPS' },
        { from: 'cdn', to: 'lb', label: 'forward' },
        { from: 'lb', to: 'gw', label: 'route' },
        { from: 'gw', to: 'local', label: 'fast-path check' },
        { from: 'gw', to: 'rl', label: 'check(key, cost)' },
        { from: 'rl', to: 'redis', label: 'EVALSHA atomic' },
        { from: 'config', to: 'rulesdb', label: 'read rules' },
        { from: 'config', to: 'gw', label: 'push rule set' },
        { from: 'gw', to: 'backend', label: 'allowed' },
        { from: 'gw', to: 'client', label: '429 + Retry-After' },
        { from: 'gw', to: 'kafka', label: 'publish decision' },
        { from: 'kafka', to: 'mon', label: 'metrics' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['per key', 'api key', 'per user', 'per ip', 'tier', 'rule', 'quota'] },
      { dimension: 'API design', keywords: ['429', 'retry-after', 'x-ratelimit', 'remaining', 'reset', 'headers'] },
      { dimension: 'Trade-offs', keywords: ['token bucket', 'sliding window', 'fixed window', 'leaky bucket', 'sliding log'] },
      { dimension: 'Database design', keywords: ['redis', 'lua', 'ttl', 'counter', 'hash tag', 'expire'] },
      { dimension: 'Concurrency', keywords: ['atomic', 'race', 'lua', 'incr', 'read-modify-write', 'clock skew'] },
      { dimension: 'Scalability', keywords: ['shard', 'local cache', 'lease', 'batch', 'hot key', 'pipeline'] },
      { dimension: 'Fault tolerance', keywords: ['fail open', 'fail-open', 'fail closed', 'fallback', 'circuit breaker', 'replica'] },
      { dimension: 'Scalability', keywords: ['multi-region', 'global limit', 'gossip', 'sync', 'eventual', 'overshoot'] },
    ],
    followUps: [
      'Why is a sliding window counter more accurate than a fixed window, and when does it still err?',
      'Redis adds 0.5ms per request. How do you get the added latency under 0.2ms?',
      'One enterprise tenant sends 200k req/s to a single key. What happens to its Redis shard?',
      'How do you enforce a global limit of 10k req/s for a tenant across 3 regions without cross-region calls per request?',
      'Redis is unreachable for 30 seconds. What does each gateway do?',
      'How would you rate-limit by cost (e.g. a bulk endpoint costs 10 units)?',
      'How do you roll out a new, stricter rule without breaking customers?',
    ],
    whatIf: [
      'A credential-stuffing attack hits /login from 1M IPs at 1 request each.',
      'A rules push accidentally sets the free-tier limit to 0.',
      'A Redis failover loses the last second of counter writes.',
      'Gateways in one region have clocks 3 seconds ahead.',
      'A customer complains they got 429s while under their documented limit.',
    ],
    next: ['url-shortener', 'hld-notification-service'],
  },
  // ───────────────────────────────────────────── Chat Application
  {
    slug: 'chat-application',
    kind: 'HLD',
    title: 'Chat Application',
    difficulty: 'Medium',
    tags: ['message-queues', 'sharding', 'storage', 'scalability', 'database-indexing'],
    companies: ['Slack', 'Discord', 'Microsoft', 'Atlassian', 'Salesforce'],
    summary: 'Design a Slack/Discord-style team chat: workspaces, channels, persistent searchable history, presence and real-time fan-out.',
    statement: `## Design a Chat Application (Slack / Discord)

Users belong to **workspaces/servers** containing **channels** (public, private) and DMs. Messages are **stored permanently** and searchable; users scroll back through history, react, reply in threads, and see who is online and typing.

Design for **50M DAU**, **5B messages/day**, channels with up to **500k members**.

Focus on: real-time delivery over WebSockets, channel fan-out (especially huge channels), message storage partitioned for fast history scroll, unread counts, and search.`,
    functional: [
      'Workspaces with public/private channels, DMs and group DMs',
      'Send/receive messages in real time; edit and delete',
      'Persistent history with infinite scroll back to the first message',
      'Threads (replies) and emoji reactions',
      'Unread counts and mentions per channel',
      'Presence (online/away) and typing indicators',
      'Full-text search within a workspace, respecting permissions',
      'File attachments',
    ],
    nonFunctional: [
      'Message delivery p99 < 300ms to online members',
      'History page load (50 msgs) p99 < 100ms',
      '10M+ concurrent WebSocket connections',
      'Messages durable once acknowledged; per-channel ordering',
      'Search freshness < 30s',
      '99.99% availability for send/receive',
    ],
    clarifyingQuestions: [
      { q: 'Scale?', a: '50M DAU, 15M concurrent connections at peak, 5B messages/day.' },
      { q: 'Biggest channels?', a: 'Up to 500k members (announcement or community channels); median ~20.' },
      { q: 'History retention?', a: 'Forever by default; enterprise may configure retention policies.' },
      { q: 'E2E encryption?', a: 'No; server must index for search (enterprise key management optional).' },
      { q: 'Voice/video?', a: 'Out of scope.' },
      { q: 'Multi-region?', a: 'Workspaces are homed to one region; users connect to the nearest edge.' },
    ],
    hints: [
      'Estimate messages/s, storage/year, and concurrent connections. How does this differ from WhatsApp (history is permanent here)?',
      'Use WebSocket for real-time events and REST for history: GET /channels/{id}/messages?before=<id>. Messages need server-generated, time-ordered IDs.',
      'Store messages partitioned by (channel_id, time bucket) in Cassandra/ScyllaDB so a history page is one partition read. Metadata (workspaces, membership) in sharded MySQL.',
      'Gateways hold sockets and subscribe to channels; a pub/sub layer (Redis/Kafka) routes channel events to only the gateways that have subscribed members.',
      'Huge channels: fan out to gateways (not users), lazy-load member lists, and compute unreads from read cursors rather than per-user counters.',
      'Gateway crash and reconnect with gap fill, hot partitions for busy channels, search index lag, and deleted messages lingering in caches.',
    ],
    sections: sections(
      `
- Workspaces, channels, DMs, threads, reactions, edits/deletes, presence, typing, unreads, mentions, search, files.
- Differs from WhatsApp: **server-side permanent history**, channels with huge membership, search.
- **Out of scope:** calls, bots/integrations platform (mention as webhook consumers).
`,
      `
~~~
Messages: 5B/day × 1 KB (text ~200 B + metadata, reactions, indexes, RF) ≈ 5 TB/day
Per year ≈ 1.8 PB (Cassandra/ScyllaDB with compression ~ 0.6 PB on disk per replica)
Search index ≈ 30-50% of raw text size → ~150 TB/yr
Attachments: 5% of messages × 500 KB ≈ 125 TB/day → S3
Connections: 15M × ~20 KB memory per socket ≈ 300 GB across gateways → ~300 gateway hosts (50k sockets each)
~~~
`,
      `
~~~
Message sends: 5B / 86,400 ≈ 58k/s avg, ~200k/s peak (Mon 9am)
Fan-out: avg channel 20 online-recipient gateways → ~1.2M socket pushes/s avg
History reads: 50M DAU × 40 page loads / 86,400 ≈ 23k/s
Typing/presence events: ~10× messages, but ephemeral (no persistence)
Bandwidth: 1.2M pushes × 1 KB ≈ 1.2 GB/s ≈ 10 Gbps egress from gateways
~~~
`,
      `
~~~
// WebSocket (wss://gateway/…)
C→S { op: "send", client_msg_id, channel_id, text, thread_ts? }
S→C { op: "ack", client_msg_id, message_id, ts }
S→C { op: "message", channel_id, message }   { op: "message_changed" | "message_deleted" | "reaction_added" }
S→C { op: "typing", channel_id, user_id }    { op: "presence", user_id, status }
C→S { op: "mark_read", channel_id, message_id }
C→S { op: "resume", last_event_id }          // after reconnect

// REST
GET  /v1/channels/{id}/messages?before=<message_id>&limit=50
GET  /v1/channels/{id}/threads/{root_id}
POST /v1/channels  ; POST /v1/channels/{id}/members
GET  /v1/search?q=..&workspace_id=..&in=channel
GET  /v1/users/me/unreads
~~~
Message IDs are Snowflake-style (time-ordered) → "before" pagination is a clustering-key range scan.
`,
      `
| Data | Store | Why |
|---|---|---|
| Messages | **Cassandra / ScyllaDB** (Discord's choice) | Massive append-heavy writes, partition by channel + time bucket |
| Workspaces, channels, membership, users | **MySQL / Vitess** sharded by workspace_id (Slack's choice) | Relational, permissions |
| Read cursors / unreads | Redis + Cassandra | Frequent small updates |
| Presence | **Redis** (ephemeral, TTL) | |
| Search | **Elasticsearch** per workspace shard | Full-text + ACL filters |
| Files | **S3** + CDN | |
`,
      `
~~~sql
-- Cassandra
messages(channel_id bigint, bucket int,            -- bucket = 10-day window from message_id
         message_id bigint, author_id bigint, text text, thread_root bigint,
         attachments list<text>, edited_at timestamp, deleted boolean,
         PRIMARY KEY ((channel_id, bucket), message_id)) WITH CLUSTERING ORDER BY (message_id DESC)
reactions(channel_id, message_id, emoji, user_id, PRIMARY KEY ((channel_id, message_id), emoji, user_id))
read_state(user_id, channel_id, last_read_message_id, mention_count, PRIMARY KEY ((user_id), channel_id))

-- MySQL (shard by workspace_id)
channels(channel_id PK, workspace_id, name, type, created_by)
channel_members(channel_id, user_id, role, joined_at, PRIMARY KEY(channel_id, user_id)), INDEX(user_id)
~~~
Time buckets bound partition size so a 10-year-old busy channel does not create a giant partition.
`,
      `
1. Client connects via WebSocket to an **Edge Gateway** (nearest region); gateway authenticates and loads the user\'s channel list.
2. Gateway **subscribes** to each channel on the **Pub/Sub layer** (Redis pub/sub or a channel-server tier keyed by consistent hashing on channel_id).
3. **send** → Gateway → **Message Service**: permission check, assign message_id, write to Cassandra (QUORUM), publish to channel topic, ack.
4. Channel server pushes the event to **every subscribed gateway once**; each gateway delivers to its local members.
5. Message Service also publishes to **Kafka** → search indexer, notification service (push/email for offline mentions), unread/mention counters, webhooks/bots.
6. History: REST → Message Service → Cassandra partition range scan (with cache for the latest page).
`,
      `
- **Latest 50 messages per active channel** cached in Redis; most loads hit the head of the channel.
- Channel membership and permission cache (Redis) — checked on every send.
- User profile cache (avatars, display names) for hydration on the client side (client caches heavily too).
- Presence in Redis with TTL heartbeats; clients subscribe to presence only for visible users.
`,
      `
- L4 LB for WebSockets with least-connections; edge PoPs terminate TLS close to users.
- **Consistent hashing** maps channel_id → channel server so all events for a channel go through one owner (ordering + single fan-out point).
- Graceful deploys: drain gateways, client reconnects with resume(last_event_id).
`,
      `
- **Kafka** (partition by channel_id) for durable event stream: indexing, notifications, analytics, integrations.
- Real-time fan-out uses an in-memory pub/sub path for latency; Kafka is the durable side channel.
- Edits/deletes are events too — consumers (search, caches) apply them.
`,
      `
- Messages: **(channel_id, time bucket)** partition key → hot channels spread over buckets over time.
- Metadata: by **workspace_id** (Vitess); huge workspaces (enterprise grid) may be split by channel_id.
- Channel servers: consistent hashing on channel_id; very large channels get dedicated servers.
- Search: index per workspace (or shard group), routed by workspace_id.
`,
      `
- Cassandra RF=3, QUORUM writes/reads for messages.
- Vitess primary + replicas; replicas serve membership reads.
- Redis pub/sub is not durable → durability comes from Cassandra + resume/gap-fill.
- Cross-region DR via async replication of the workspace\'s home region.
`,
      `
- File attachments and image previews via CDN with signed, expiring URLs (private workspace content).
- Emoji packs, avatars, client bundles on CDN.
`,
      `
- **Per-channel ordering** via single channel owner assigning sequence/message_id.
- **At-least-once** delivery to clients; client de-dupes by message_id / client_msg_id.
- Unreads and mention counts eventually consistent across devices.
- Search eventually consistent (< 30s); deletes must be removed from search promptly (privacy).
`,
      `
- Gateway and channel servers are stateless w.r.t. durable data; losing one triggers reconnect/resubscribe.
- If pub/sub fails, clients fall back to polling history (degraded but functional).
- Region failover: workspace re-homed; clients reconnect to new region.
`,
      `
- **Reconnect gap:** client sends resume(last_event_id); server replays from a per-user event buffer (Redis Streams, ~5 min) or client refetches channel heads.
- **Channel server crash:** consistent hash ring reassigns channel; new owner reads latest sequence from DB.
- **Cassandra hot partition** for a very active channel → bucket size tuned per channel activity.
`,
      `
- Gateways scale with connections; channel servers scale with channel count/activity.
- **Large channels (500k members):** fan out to gateways (maybe 300) not users; do not send typing indicators; lazy member lists; presence only for visible members.
- 10x: regional channel servers with cross-region relay for global workspaces.
`,
      `
- **Fan-out to huge channels** → gateway-level fan-out, batching, rate-limit announcements.
- **Unread count computation** for users in 1,000 channels → store last_read per channel; compute badge from channel head message_id comparisons, not per-message counters.
- **Monday-morning reconnect storm** → staggered reconnect, cache warmup.
- **Search on big workspaces** → per-workspace shards, time-partitioned indices.
`,
      `
| Decision | Choice | Trade-off |
|---|---|---|
| Message store | Cassandra/Scylla vs. MySQL | Write scale & partitioned scans vs. relational queries |
| Fan-out unit | Gateways vs. users | Far fewer messages internally; gateways must track local subscriptions |
| Durability path | Persist before fan-out | +few ms latency, but nothing shown that is not stored |
| Unreads | Cursor-based | Cheap writes; mention counts still need counters |
| Presence | Subscribe-on-view | Less traffic; presence slightly delayed for off-screen users |
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'Desktop / mobile client', kind: 'client' },
        { id: 'lb', label: 'L4 Load Balancer', kind: 'loadbalancer' },
        { id: 'gw', label: 'Edge Gateway (WebSocket)', kind: 'webserver' },
        { id: 'msg', label: 'Message Service', kind: 'microservice' },
        { id: 'chan', label: 'Channel Servers (pub/sub)', kind: 'eventbus' },
        { id: 'cass', label: 'Cassandra (messages)', kind: 'cassandra' },
        { id: 'meta', label: 'MySQL/Vitess (workspaces, members)', kind: 'mysql' },
        { id: 'redis', label: 'Redis (presence, recent msgs)', kind: 'redis' },
        { id: 'kafka', label: 'Kafka (message events)', kind: 'kafka' },
        { id: 'indexer', label: 'Search Indexer', kind: 'worker' },
        { id: 'es', label: 'Elasticsearch (per workspace)', kind: 'elasticsearch' },
        { id: 'notify', label: 'Notification Service', kind: 'notification' },
        { id: 's3', label: 'S3 (attachments)', kind: 's3' },
      ],
      edges: [
        { from: 'client', to: 'lb', label: 'wss://' },
        { from: 'lb', to: 'gw', label: 'TCP' },
        { from: 'gw', to: 'msg', label: 'send' },
        { from: 'msg', to: 'meta', label: 'check membership' },
        { from: 'msg', to: 'cass', label: 'write (quorum)' },
        { from: 'msg', to: 'chan', label: 'publish to channel' },
        { from: 'chan', to: 'gw', label: 'fan-out to subscribed gateways' },
        { from: 'gw', to: 'redis', label: 'presence heartbeat' },
        { from: 'msg', to: 'redis', label: 'cache channel head' },
        { from: 'msg', to: 'kafka', label: 'publish message.created' },
        { from: 'kafka', to: 'indexer', label: 'consume' },
        { from: 'indexer', to: 'es', label: 'index' },
        { from: 'kafka', to: 'notify', label: 'offline mentions' },
        { from: 'client', to: 's3', label: 'upload attachment (presigned)' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['channel', 'history', 'thread', 'unread', 'presence', 'typing', 'search'] },
      { dimension: 'Requirement coverage', keywords: ['messages/s', 'concurrent', 'connections', 'pb', 'storage', 'peak'] },
      { dimension: 'API design', keywords: ['websocket', 'before', 'pagination', 'cursor', 'resume', 'ack', 'client_msg_id'] },
      { dimension: 'Database design', keywords: ['cassandra', 'scylla', 'partition', 'channel_id', 'bucket', 'clustering', 'snowflake'] },
      { dimension: 'Scalability', keywords: ['pub/sub', 'gateway', 'fan-out', 'subscribe', 'consistent hashing', 'channel server'] },
      { dimension: 'Scalability', keywords: ['large channel', 'cache', 'redis', 'shard', 'workspace'] },
      { dimension: 'Fault tolerance', keywords: ['reconnect', 'gap', 'replay', 'replica', 'quorum', 'retry'] },
      { dimension: 'Concurrency', keywords: ['ordering', 'sequence', 'dedupe', 'idempotent', 'single owner'] },
      { dimension: 'Trade-offs', keywords: ['elasticsearch', 'search', 'eventual consistency', 'kafka', 'unread cursor'] },
    ],
    followUps: [
      'A 500k-member announcement channel gets a message. How many internal messages are sent?',
      'How do you compute the unread badge for a user in 2,000 channels on app launch?',
      'A client was offline for 3 minutes on a flaky train. How does it catch up without missing or duplicating messages?',
      'How do you make search respect private channel permissions?',
      'A user deletes a message. Which systems must react and how fast?',
      'Why partition messages by (channel_id, bucket) and how do you choose bucket size?',
      'How would you support a workspace spread across US and EU with data residency rules?',
    ],
    whatIf: [
      'Monday 9am: 10M clients reconnect within 5 minutes.',
      'A bot posts 1,000 messages/s into one channel.',
      'A channel server owning 100k channels crashes.',
      'Enterprise customer enables 90-day retention: delete everything older, daily.',
      'Elasticsearch for a large workspace is 2 hours behind.',
    ],
    next: ['whatsapp', 'hld-notification-service'],
  },
  // ───────────────────────────────────────────── News Feed
  {
    slug: 'news-feed',
    kind: 'HLD',
    title: 'News Feed System',
    difficulty: 'Medium',
    tags: ['caching', 'message-queues', 'scalability', 'sharding', 'consistency'],
    companies: ['Facebook', 'LinkedIn', 'Twitter', 'Pinterest', 'Reddit'],
    summary: 'Design a ranked social news feed: post ingestion, fan-out, candidate generation, ML ranking and hydration for 1B DAU.',
    statement: `## Design a News Feed System (Facebook / LinkedIn)

Users create posts (text, photos, links) and see a **ranked feed** of posts from friends, followed pages and groups. The feed should feel fresh, load instantly and support infinite scroll.

Design for **1B DAU**, average **300 friends**, **500M new posts/day**, and **10 feed loads per user per day**.

Focus on: fan-out strategy (write/read/hybrid), candidate generation, multi-stage ranking, feed caching and pagination stability, and how engagement signals flow back.`,
    functional: [
      'Create posts (text, media, links) with audience (public, friends, custom)',
      'Ranked home feed from friends, pages, groups; infinite scroll',
      'Like, comment, share; counts shown on posts',
      'New posts from close friends appear quickly',
      'Hide/snooze/unfollow affects the feed',
      'Privacy: never show a post to someone outside its audience',
      'Seen-state: avoid showing the same post repeatedly',
    ],
    nonFunctional: [
      'Feed first page p99 < 500ms; subsequent pages < 300ms',
      'Post visible to friends within 10s (eventual)',
      '115k feed requests/s average, ~350k/s peak',
      '99.95% availability; degrade to a simpler feed rather than error',
      'Privacy checks must be strongly correct (no leaks)',
      'Pagination stable: no duplicates or jumps during a session',
    ],
    clarifyingQuestions: [
      { q: 'Scale?', a: '2B MAU, 1B DAU, 500M posts/day, avg 300 friends, pages with up to 100M followers.' },
      { q: 'Ranked or chronological?', a: 'Ranked by predicted engagement; ranking model is a service we call.' },
      { q: 'Ads in feed?', a: 'Out of scope (inserted by a separate ad server at fixed slots).' },
      { q: 'Media?', a: 'Stored in object storage + CDN; we handle references only.' },
      { q: 'Feed freshness?', a: 'Pull-to-refresh should show new posts within ~10s of creation.' },
      { q: 'How far back?', a: 'Candidates from the last ~7 days, older content rarely ranks.' },
    ],
    hints: [
      'Compute posts/s, feed loads/s, and fan-out writes/s if you push to every friend. Is pure fan-out on write affordable?',
      'APIs: POST /posts, GET /feed?cursor (cursor encodes a ranked session snapshot), engagement endpoints.',
      'Store posts in a sharded store keyed by post_id/author; keep per-user feed candidate lists (IDs only) in a cache/KV; social graph in a graph store (TAO-like).',
      'Pipeline: post → Kafka → fan-out to friends\' candidate lists; feed request → candidate retrieval (push list + pull from pages/celebrities) → rank (light then heavy model) → privacy filter → hydrate.',
      'Hybrid fan-out by follower count; precompute feed for active users; cache ranked pages per session; aggregate counters asynchronously.',
      'Ranking service timeout, cache cluster loss, a page with 100M followers posting breaking news, and privacy changes after fan-out.',
    ],
    sections: sections(
      `
- Post creation, ranked feed, engagement, freshness, privacy, negative feedback, seen-state.
- **Out of scope:** ads auction, ML model training details, Stories/Reels.
`,
      `
~~~
Posts: 500M/day × 1 KB metadata = 500 GB/day → 180 TB/yr (media separate, PB-scale in blob store)
Feed candidate lists: 1B users × 1,000 IDs × 8 B ≈ 8 TB (+ metadata like author/ts ×2 → 16 TB) in memory/flash KV
Social graph: 2B users × 300 edges × 2 directions × 16 B ≈ 19 TB
Engagement events: 1B DAU × 50 actions × 100 B ≈ 5 TB/day (Kafka → warehouse)
~~~
`,
      `
~~~
Posts: 500M / 86,400 ≈ 5.8k/s avg, ~15k/s peak
Feed loads: 1B × 10 / 86,400 ≈ 115k/s avg, ~350k/s peak
Fan-out on write: 5.8k posts/s × 300 friends ≈ 1.7M candidate inserts/s
Ranking: each feed load scores ~500 candidates → 115k × 500 ≈ 58M scores/s (needs light first-pass model)
Hydration: 115k × 10 posts ≈ 1.2M post lookups/s → cache hit > 99%
Egress: 115k × 10 posts × 2 KB JSON ≈ 2.3 GB/s (media via CDN)
~~~
`,
      `
~~~http
POST /v1/posts { text, media_ids[], link, audience: "friends" | "public" | {custom_list_id} }  Idempotency-Key
GET  /v1/feed?cursor=<opaque>&limit=10
     → { items:[{post_id, author, content, counts, viewer_state}], cursor }
     cursor = { session_id, offset } — server keeps the ranked list for the session (stable pagination)
GET  /v1/feed/new_count?since=<ts>    (pull-to-refresh hint)
POST /v1/posts/{id}/reactions { type } ; POST /v1/posts/{id}/comments
POST /v1/feed/feedback { post_id, action: "hide" | "snooze_author" | "seen" }
~~~
`,
      `
| Data | Store | Why |
|---|---|---|
| Posts | Sharded **MySQL** (behind a TAO-like cache) or Cassandra | Durable, keyed by post_id |
| Social graph | **TAO-style** graph cache over MySQL | Edge queries at billions/s |
| Feed candidate lists | **Redis** / Cassandra (wide rows) | Per-user ordered IDs |
| Ranked session pages | Redis (TTL 30 min) | Stable pagination |
| Counters | Redis + async to MySQL | Write-heavy |
| Features for ranking | Feature store (Redis/Cassandra) | Low-latency per-user/per-post features |
| Engagement log | **Kafka** → data warehouse | Training data |
`,
      `
~~~sql
posts(post_id PK, author_id, type, content JSON, audience, created_at, is_deleted)
  INDEX (author_id, created_at DESC)
edges(src_id, type, dst_id, created_at, PRIMARY KEY (src_id, type, dst_id))   -- friend, follows_page, member_of

-- Feed candidates (Cassandra)
feed_candidates(user_id, post_id, author_id, source, inserted_at,
                PRIMARY KEY ((user_id), post_id)) WITH CLUSTERING ORDER BY (post_id DESC) AND default_time_to_live = 604800

-- Redis
feed:session:{user}:{session_id} → LIST of ranked post_ids  (EXPIRE 1800)
seen:{user}                      → Bloom filter / bitset of seen post_ids (7 days)
~~~
`,
      `
**Write path:** Post Service → persist → **Kafka post.created** → **Fan-out workers** look up the author's friends/followers in the Graph Service and insert (post_id, author_id) into each active recipient\'s **feed_candidates** (skip for authors with > ~10k followers / pages → pull).

**Read path (Feed Service):**
1. **Candidate generation:** read pushed candidates + pull recent posts from followed pages/high-follower authors (author timelines cached) + groups.
2. **Filter:** privacy/audience check, blocks, hidden, already seen.
3. **Rank:** first-pass lightweight model (~500 → 100), then heavy model (100 → ordered), diversity rules (no 3 consecutive from one author).
4. Store ranked list in session cache, return the first page; **hydrate** via post/user caches.

**Feedback loop:** impressions & engagement → Kafka → counters, feature store updates (real-time), training pipelines.
`,
      `
- **Post object cache** (TAO/Memcached) — the most important cache; 99%+ hit rate.
- **Candidate lists** precomputed for active users; inactive users computed on demand.
- **Ranked session cache** for stable pagination (TTL 30 min).
- **Author timelines** for pull sources (pages/celebrities) cached in Redis.
- Request coalescing + leases to prevent thundering herd on viral posts.
`,
      `
- GeoDNS → regional L7 LB → Feed Service (stateless).
- Feed Service → Ranking Service via client-side LB with least-outstanding-requests (ML inference latency varies).
- Fan-out workers scale with Kafka partitions.
`,
      `
- **post.created / post.deleted / audience.changed** topics → fan-out, search, notifications, integrity checks.
- **engagement** topic → counters, real-time features, training.
- Fan-out prioritizes recipients online now; others processed in a slower lane.
- Backlog during peaks is fine because pull fallback covers recent posts from close friends.
`,
      `
- Posts and author timelines by **author_id** (post_id embeds shard).
- Feed candidates by **user_id**.
- Graph by src_id.
- Ranking features by entity id.
`,
      `
- MySQL primaries per shard in one region, read replicas + caches in all regions (Facebook model: writes go to the master region of the shard).
- Cassandra/Redis candidate lists: RF=3; regenerate from graph + author timelines if lost.
- Kafka RF=3.
`,
      `
- Images/videos served via CDN with multiple renditions; feed JSON contains CDN URLs.
- Prefetch next page media on client.
`,
      `
- **Eventual consistency** for feeds, counts and freshness.
- **Privacy must be checked at read time** (audience could change after fan-out) — the fanned-out candidate is just a hint, not an authorization.
- **Read-your-writes:** author sees own new post at the top immediately.
- Deletes: filtered at hydration time (tombstone), async purge from candidate lists.
`,
      `
- Degrade gracefully: if heavy ranker is slow, use first-pass scores; if ranking is down, chronological from candidates; if candidates are missing, pull from top friends.
- Per-dependency timeouts within a 500ms budget.
- Regional failover for read path.
`,
      `
- **Fan-out worker crash:** re-consume from Kafka; inserts idempotent by (user_id, post_id).
- **Cache cluster failure:** fall back to DB with rate limiting to avoid overload; warm cache gradually.
- **Ranking timeouts:** return partial results with fallback ordering.
- **Hot post** (viral): hydrate from replicated cache keys.
`,
      `
- Stateless services autoscale; storage scales by sharding.
- 10x: lower the push threshold, rely more on pull with author-timeline caching, cache ranked feeds for users who refresh frequently.
- Ranking cost managed by multi-stage funnel and GPU inference batching.
`,
      `
- **Fan-out write amplification** (1.7M inserts/s) → hybrid + active-user filter.
- **Ranking compute** → multi-stage, precomputed embeddings.
- **Privacy checks** at read time for every candidate → batch graph lookups, cache audience lists.
- **Celebrity/page posts** → pull path.
`,
      `
| Decision | Choice | Trade-off |
|---|---|---|
| Fan-out | Hybrid | Complexity of two paths vs. bounded write cost and fast reads |
| Ranking | Multi-stage | Slight quality loss in first pass vs. 10x lower compute |
| Pagination | Server-side ranked session | Memory per session vs. stable, duplicate-free scroll |
| Privacy | Check on read | Extra latency vs. never leaking after audience changes |
| Freshness | Seconds-level eventual | Cheap vs. strict real-time |
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'App / web client', kind: 'client' },
        { id: 'lb', label: 'Load Balancer', kind: 'loadbalancer' },
        { id: 'gw', label: 'API Gateway', kind: 'apigateway' },
        { id: 'post', label: 'Post Service', kind: 'microservice' },
        { id: 'postdb', label: 'MySQL (posts, sharded)', kind: 'mysql' },
        { id: 'kafka', label: 'Kafka (post.created, engagement)', kind: 'kafka' },
        { id: 'fanout', label: 'Fan-out Workers', kind: 'worker' },
        { id: 'graph', label: 'Graph Service (TAO-like)', kind: 'microservice' },
        { id: 'cand', label: 'Cassandra (feed candidates)', kind: 'cassandra' },
        { id: 'feed', label: 'Feed Service', kind: 'microservice' },
        { id: 'rank', label: 'Ranking Service (ML)', kind: 'microservice' },
        { id: 'cache', label: 'Memcached (post objects)', kind: 'cache' },
        { id: 'session', label: 'Redis (ranked sessions, seen)', kind: 'redis' },
        { id: 'cdn', label: 'CDN (media)', kind: 'cdn' },
      ],
      edges: [
        { from: 'client', to: 'lb', label: 'HTTPS' },
        { from: 'lb', to: 'gw', label: 'route' },
        { from: 'gw', to: 'post', label: 'POST /posts' },
        { from: 'post', to: 'postdb', label: 'write' },
        { from: 'post', to: 'kafka', label: 'publish post.created' },
        { from: 'kafka', to: 'fanout', label: 'consume' },
        { from: 'fanout', to: 'graph', label: 'friends/followers' },
        { from: 'fanout', to: 'cand', label: 'fan-out insert' },
        { from: 'gw', to: 'feed', label: 'GET /feed' },
        { from: 'feed', to: 'cand', label: 'candidates' },
        { from: 'feed', to: 'rank', label: 'score' },
        { from: 'feed', to: 'session', label: 'store ranked page' },
        { from: 'feed', to: 'cache', label: 'hydrate (read-through)' },
        { from: 'cache', to: 'postdb', label: 'miss' },
        { from: 'client', to: 'cdn', label: 'media' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['ranked', 'feed', 'post', 'privacy', 'freshness', 'engagement'] },
      { dimension: 'Requirement coverage', keywords: ['dau', 'qps', 'fan-out writes', 'storage', 'peak', 'friends'] },
      { dimension: 'API design', keywords: ['cursor', 'pagination', 'session', 'get /feed', 'post /posts', 'stable'] },
      { dimension: 'Database design', keywords: ['candidate', 'cassandra', 'graph', 'tao', 'posts table', 'shard'] },
      { dimension: 'Scalability', keywords: ['fan-out', 'fan-out on write', 'fan-out on read', 'hybrid', 'celebrity', 'push', 'pull'] },
      { dimension: 'Scalability', keywords: ['ranking', 'multi-stage', 'candidate generation', 'ml', 'feature store'] },
      { dimension: 'Scalability', keywords: ['cache', 'memcached', 'redis', 'hydrate', 'lease', 'kafka'] },
      { dimension: 'Fault tolerance', keywords: ['fallback', 'chronological', 'timeout', 'degrade', 'replica', 'retry'] },
      { dimension: 'Trade-offs', keywords: ['eventual consistency', 'privacy check', 'read time', 'write amplification', 'freshness'] },
    ],
    followUps: [
      'A page with 100M followers posts breaking news. How does it reach feeds quickly?',
      'A user changes a post from public to friends-only after it was fanned out. How do you prevent leaks?',
      'How do you keep pagination stable when new posts arrive while scrolling?',
      'Ranking takes 400ms of the 500ms budget. How do you cut it?',
      'How do you avoid showing the same post on every app open?',
      'How would you mix in posts from groups and suggested content?',
      'What changes if you must support 3B DAU?',
    ],
    whatIf: [
      'The ranking service is down for 15 minutes.',
      'A viral post gets 10M reactions in an hour.',
      'The feed candidate store loses one region\'s data.',
      'A user with 5,000 friends and 2,000 pages opens the app after 1 year.',
      'A bug fanned out posts ignoring custom audience lists for 10 minutes.',
    ],
    next: ['twitter', 'instagram'],
  },
  // ───────────────────────────────────────────── File Storage
  {
    slug: 'file-storage',
    kind: 'HLD',
    title: 'File Storage System',
    difficulty: 'Hard',
    tags: ['storage', 'consistency', 'replication', 'sharding', 'database-indexing'],
    companies: ['Dropbox', 'Facebook', 'Google', 'Amazon', 'Microsoft', 'OCI', 'Box', 'Apple'],
    summary: 'Design Dropbox/Google Drive: chunked dedup uploads, block storage, metadata journal, multi-device sync, sharing and conflicts.',
    statement: `## Design a File Storage & Sync System (Dropbox / Google Drive)

Users store files in the cloud, sync them across desktop and mobile clients, share files and folders, and restore previous versions.

Design for **500M users**, **100M DAU**, average **10 GB stored per user**, and **files up to 50 GB**.

Focus on: chunking + content-addressed deduplication, separating metadata from block storage, the sync protocol (how a change on one device reaches others), conflict handling, and durability.`,
    functional: [
      'Upload, download, rename, move, delete files and folders',
      'Automatic sync across a user\'s devices (desktop client watches local folder)',
      'Resumable uploads/downloads for large files (up to 50 GB)',
      'Version history: restore previous versions for 30 days; trash/undelete',
      'Share files/folders with users (view/edit) or via links',
      'Offline edits on desktop synced when back online; conflicts produce "conflicted copy"',
      'Notifications to other devices when files change',
    ],
    nonFunctional: [
      'Durability 99.999999999% (11 nines); no acknowledged change lost',
      'Small-file change propagated to other online devices in < 5s p95',
      'Upload/download throughput limited only by client bandwidth (parallel chunks)',
      'Metadata operations (list folder) p99 < 200ms',
      'Strongly consistent metadata per namespace (no lost updates)',
      'Dedup + compression to reduce stored bytes by 30%+',
    ],
    clarifyingQuestions: [
      { q: 'Scale?', a: '500M users, 100M DAU, 10 GB average used → ~5 EB logical; 1B file changes/day.' },
      { q: 'Max file size?', a: '50 GB.' },
      { q: 'Collaborative real-time editing (Google Docs)?', a: 'Out of scope; whole-file sync only.' },
      { q: 'Cross-user dedup?', a: 'Yes at block level for storage savings, but never leak existence across users (security).' },
      { q: 'Version retention?', a: '30 days of versions and deleted files.' },
      { q: 'Clients?', a: 'Desktop (sync folder), mobile (on-demand), web.' },
    ],
    hints: [
      'Estimate logical storage, daily upload bytes, and metadata ops/s. Which dominates cost and which dominates QPS?',
      'Split files into 4 MB blocks identified by SHA-256. API: check which blocks the server is missing, upload only those, then commit the file version (list of block hashes).',
      'Metadata (namespaces, files, versions, journal) in a sharded relational DB keyed by namespace; blocks in an object/blob store keyed by hash.',
      'Components: Block Service (upload/download blocks), Metadata Service (commit, list, journal), Notification Service (long-poll/WebSocket), Sharing/ACL service.',
      'Sync via a per-namespace journal with a monotonically increasing cursor: clients ask "changes since cursor X". Dedup saves storage and bandwidth; delta sync cuts uploads further.',
      'Concurrent edits on two offline devices, client crash mid-upload, block store node loss, and garbage collection of unreferenced blocks.',
    ],
    sections: sections(
      `
- File/folder CRUD, sync, resumable transfer, versions, trash, sharing, conflicts, change notifications.
- **Out of scope:** real-time co-editing, full-text search of contents, previews (mention as async workers).
`,
      `
~~~
Logical data: 500M users × 10 GB = 5 EB
Dedup (cross-user ~20%) + compression (~10%) → ~3.6 EB unique
Replication/erasure coding overhead ×1.5 (RS 6+3 style) → ~5.4 EB raw disk
Daily new data: 1B changes × avg 1 MB changed bytes ≈ 1 PB/day ingress (less after dedup/delta)
Metadata: 500M users × 2k files avg = 1T files × 1 KB (file row + versions + journal) ≈ 1 PB
  across sharded MySQL; hot subset (recently active namespaces) cached
Block index: unique blocks ≈ 3.6 EB / 4 MB ≈ 900B blocks × 64 B ≈ 58 TB
~~~
`,
      `
~~~
File changes: 1B/day / 86,400 ≈ 11.6k commits/s avg, ~35k/s peak
Block uploads: 1 PB/day / 4 MB ≈ 250M blocks/day ≈ 2.9k blocks/s avg (12 GB/s ≈ 93 Gbps ingress)
Downloads ≈ 2× uploads → ~25 GB/s egress
Metadata reads (list, sync polls): 100M DAU × 3 devices; long-poll held connections ≈ 300M
Sync "changes since cursor" calls after notifications ≈ 50k/s
~~~
`,
      `
~~~http
// Upload a file version
POST /v1/blocks/check  { hashes:[sha256...] }            → { missing:[...] }
PUT  /v1/blocks/{sha256}   (body = compressed block ≤ 4 MB; server verifies hash)
POST /v1/files/commit {
  namespace_id, path, parent_rev, size, block_hashes:[...], client_mtime
} → 200 { file_id, rev, journal_cursor }  | 409 { conflict, server_rev }

// Download
GET  /v1/files/{file_id}?rev=   → { block_hashes:[...], block_urls (signed) }
GET  /v1/blocks/{sha256}

// Sync
GET  /v1/namespaces/{ns}/changes?cursor=<c>&limit=1000  → { entries:[...], cursor, has_more }
GET  /v1/notify/longpoll?cursors={ns:c,...}  → { changed: true } within 60s
// Sharing
POST /v1/shares { path, grantee, role }  ; POST /v1/links { path, expires_at, password? }
~~~
parent_rev enables optimistic concurrency: commit fails with 409 if someone else committed first.
`,
      `
| Data | Store | Why |
|---|---|---|
| Namespaces, files, revisions, journal, ACLs | **MySQL** sharded by namespace_id (Dropbox Edgestore) | Transactions, strong consistency per namespace |
| Block index (hash → location, refcount) | Sharded KV (**DynamoDB/Cassandra** or MySQL) | Huge, simple lookups |
| Blocks | **Object storage** (S3 or in-house like Dropbox Magic Pocket), erasure coded | EB scale, 11 nines |
| Notification sessions | Redis | Ephemeral connection mapping |
| Hot metadata cache | Memcached/Redis | Folder listings |
`,
      `
~~~sql
namespaces(ns_id PK, owner_user_id, type ENUM('user','shared'), quota_bytes, used_bytes)
files(ns_id, file_id, path, parent_id, is_dir, latest_rev, size, deleted_at NULL,
      PRIMARY KEY (ns_id, file_id), UNIQUE (ns_id, parent_id, name))
revisions(ns_id, file_id, rev, block_hashes JSON, size, author_device, created_at,
      PRIMARY KEY (ns_id, file_id, rev))
journal(ns_id, cursor BIGINT AUTO_INCREMENT-per-ns, file_id, rev, op ENUM('add','modify','delete','move'),
      PRIMARY KEY (ns_id, cursor))
acl(ns_id, principal_id, role, PRIMARY KEY (ns_id, principal_id))

-- Block index (KV)
block(hash PK, storage_locator, size, refcount, created_at)
~~~
Commit = one transaction on the namespace shard: insert revision, update files.latest_rev, append journal row.
`,
      `
1. **Desktop client** watches the folder, splits changed files into 4 MB blocks (content-defined chunking for better delta dedup), hashes them.
2. Calls **Metadata Service** /blocks/check → uploads only missing blocks to **Block Service**, which writes to **block storage** and records them in the block index.
3. Commits the new revision (block list) → Metadata Service transaction on the namespace shard → journal entry.
4. Metadata Service publishes **namespace.changed** → **Notification Service** wakes long-poll/WebSocket connections of other devices subscribed to that namespace.
5. Other devices call /changes?cursor → get new revisions → download missing blocks (often already local due to dedup) → reconstruct file.
6. Async workers: thumbnails/previews, virus scan, search indexing, GC of unreferenced blocks after the 30-day window.
`,
      `
- **Metadata cache** for folder listings and file → latest_rev (invalidate on commit).
- **Client-side block cache**: clients keep local blocks → moves/copies need zero transfer.
- Hot shared files (company-wide PDFs) served from CDN-like edge caches with signed URLs.
- Block index lookups cached (hash existence) with Bloom filters to skip DB on "definitely new" blocks.
`,
      `
- Separate endpoints for block traffic (bandwidth-heavy, long transfers) and metadata (latency-sensitive) → different LB pools and autoscaling.
- Block uploads can go directly to object storage via pre-signed URLs.
- Long-poll servers behind L4 LB; many idle connections per host.
`,
      `
- **namespace.changed** events (Kafka, partition by ns_id) → notification servers, previews, search, audit.
- Upload processing tasks (virus scan, thumbnail) via queue with retries.
- GC pipeline: refcount decrement events → delayed deletion queue (after retention).
`,
      `
- Metadata sharded by **namespace_id** (a user root or a shared folder) — all journal/commit operations for a namespace are on one shard → single-shard transactions.
- Very large shared namespaces (enterprise) may need further split by subtree.
- Block index sharded by **hash prefix** (uniform by construction).
- Blocks placed by hash across storage cells.
`,
      `
- Blocks: erasure coding within a region + replication to a second region (Magic Pocket stores across multiple zones) → 11 nines.
- Metadata MySQL: primary + semi-sync replicas; cross-region async replica for DR.
- Journals are the source of truth for sync; backups + point-in-time recovery.
`,
      `
- Shared links and popular downloads through CDN with signed, expiring URLs.
- Web app assets on CDN.
- Private blocks generally not CDN-cached (low reuse, privacy) except shared links.
`,
      `
- **Metadata: strongly consistent per namespace** (single-shard ACID, monotonically increasing journal cursor).
- **Optimistic concurrency** via parent_rev: concurrent commits → second gets 409 → client creates a **"conflicted copy"** rather than silently overwriting.
- Blocks are immutable and content-addressed → no consistency issues; a revision is visible only after all its blocks are durable.
- Cross-device sync is eventually consistent (seconds).
`,
      `
- Metadata and block planes fail independently; downloads of local-cached files work offline.
- Clients queue changes offline and retry with backoff.
- Region failover for metadata promotes the replica (small RPO window mitigated by semi-sync).
`,
      `
- **Client crash mid-upload:** blocks already uploaded remain (dedup makes resume trivial); commit never happened → no partial file visible.
- **Block store node loss:** erasure coding reconstructs; background repair.
- **Orphaned blocks** (uploaded but never committed): GC after 7 days if refcount = 0.
- **Corruption:** hashes verified on write and periodically scrubbed on read.
`,
      `
- Block storage scales by adding storage cells; metadata by adding shards and moving namespaces.
- Notification servers scale with connections.
- 10x: tiered storage — rarely accessed blocks moved to cold storage (SMR HDDs / archive) with slightly higher latency.
`,
      `
- **Metadata hot spots** (huge shared namespaces) → subtree sharding, caching.
- **Small-file overhead** (millions of tiny files) → pack small blocks into larger storage extents.
- **Initial sync** of a new device with 100 GB → parallel downloads, LAN sync between devices.
- **GC correctness** — refcounting bugs can delete live data → mark-and-sweep verification before delete.
`,
      `
| Decision | Choice | Trade-off |
|---|---|---|
| Chunking | Fixed 4 MB vs. content-defined | CDC dedups insertions better, costs CPU |
| Dedup scope | Cross-user | Storage savings vs. side-channel risk (mitigate: check per-user ownership, rate-limit) |
| Conflict policy | Conflicted copy | Never lose data vs. user must merge manually |
| Notification | Long-poll vs. WebSocket | Long-poll simpler through proxies; WS lower overhead |
| Storage | Own block store vs. S3 | Dropbox moved off S3 to cut cost at EB scale; S3 is right until then |
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'Desktop / mobile client', kind: 'client' },
        { id: 'lb', label: 'Load Balancer', kind: 'loadbalancer' },
        { id: 'gw', label: 'API Gateway', kind: 'apigateway' },
        { id: 'auth', label: 'Auth / Sharing ACL', kind: 'auth' },
        { id: 'meta', label: 'Metadata Service', kind: 'microservice' },
        { id: 'metadb', label: 'MySQL (namespaces, journal)', kind: 'mysql' },
        { id: 'cache', label: 'Redis (metadata cache)', kind: 'redis' },
        { id: 'block', label: 'Block Service', kind: 'microservice' },
        { id: 'blockidx', label: 'DynamoDB (block index)', kind: 'dynamodb' },
        { id: 'store', label: 'Object Storage (blocks, EC)', kind: 'objectstorage' },
        { id: 'kafka', label: 'Kafka (namespace.changed)', kind: 'kafka' },
        { id: 'notify', label: 'Notification Service (long-poll)', kind: 'notification' },
        { id: 'workers', label: 'Async Workers (preview, GC)', kind: 'worker' },
        { id: 'cdn', label: 'CDN (shared links)', kind: 'cdn' },
      ],
      edges: [
        { from: 'client', to: 'lb', label: 'HTTPS' },
        { from: 'lb', to: 'gw', label: 'route' },
        { from: 'gw', to: 'auth', label: 'authorize' },
        { from: 'gw', to: 'meta', label: 'check / commit / changes' },
        { from: 'meta', to: 'metadb', label: 'txn: revision + journal' },
        { from: 'meta', to: 'cache', label: 'read-through' },
        { from: 'meta', to: 'blockidx', label: 'missing hashes?' },
        { from: 'gw', to: 'block', label: 'PUT/GET blocks' },
        { from: 'block', to: 'store', label: 'write/read' },
        { from: 'block', to: 'blockidx', label: 'record hash' },
        { from: 'meta', to: 'kafka', label: 'publish change' },
        { from: 'kafka', to: 'notify', label: 'consume' },
        { from: 'notify', to: 'client', label: 'wake device' },
        { from: 'kafka', to: 'workers', label: 'consume' },
        { from: 'client', to: 'cdn', label: 'shared link download' },
        { from: 'cdn', to: 'store', label: 'origin' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['upload', 'sync', 'version', 'share', 'conflict', 'resumable'] },
      { dimension: 'Requirement coverage', keywords: ['eb', 'pb', 'storage', 'bandwidth', 'qps', 'per day'] },
      { dimension: 'API design', keywords: ['chunk', 'block', 'commit', 'cursor', 'changes', 'long-poll', 'parent_rev'] },
      { dimension: 'Database design', keywords: ['metadata', 'namespace', 'journal', 'revision', 'mysql', 'block index'] },
      { dimension: 'Scalability', keywords: ['dedup', 'sha-256', 'content-addressed', 'hash', 'delta', 'chunking'] },
      { dimension: 'Scalability', keywords: ['object storage', 's3', 'blob', 'shard', 'namespace_id', 'separate metadata'] },
      { dimension: 'Fault tolerance', keywords: ['erasure coding', 'replica', '11 nines', 'durability', 'gc', 'scrub'] },
      { dimension: 'Concurrency', keywords: ['optimistic', 'conflict', 'conflicted copy', '409', 'version', 'lost update'] },
      { dimension: 'Trade-offs', keywords: ['strong consistency', 'eventual', 'notification', 'websocket', 'cost'] },
    ],
    followUps: [
      'Two offline laptops edit the same file and come online. What does each user see?',
      'A user renames a folder containing 1M files. What happens in metadata and on other devices?',
      'How do you prevent cross-user dedup from leaking whether a file exists in someone else\'s account?',
      'A 50 GB upload fails at 90%. How do you resume?',
      'How do you garbage-collect blocks safely when versions expire?',
      'How would delta sync work for a 2 GB file where 10 KB changed in the middle?',
      'How does a brand-new device with 200 GB to sync get up to date quickly?',
    ],
    whatIf: [
      'A refcount bug marks 0.01% of live blocks as garbage.',
      'An enterprise shared folder with 50k members and 20M files changes constantly.',
      'The metadata shard for a large namespace fails over and loses the last 2 seconds of commits.',
      'Ransomware encrypts all files on a user\'s laptop and the client syncs them.',
      'A user shares a public link that suddenly gets 1M downloads.',
    ],
    next: ['youtube', 'url-shortener'],
  },
  // ───────────────────────────────────────────── Video Streaming Platform
  {
    slug: 'video-streaming',
    kind: 'HLD',
    title: 'Video Streaming Platform',
    difficulty: 'Hard',
    tags: ['cdn', 'scalability', 'message-queues', 'availability', 'storage'],
    companies: ['Twitch', 'YouTube', 'Netflix', 'Disney+ Hotstar', 'Zoom'],
    summary: 'Design live streaming (Twitch-style): RTMP/SRT ingest, real-time transcoding, low-latency HLS over CDN, live chat and VOD.',
    statement: `## Design a Live Video Streaming Platform (Twitch / Hotstar live)

Broadcasters stream live video from OBS or a phone; viewers worldwide watch with a few seconds of delay, chat in real time, and can watch the recording (VOD) later.

Design for **100k concurrent broadcasters**, **10M concurrent viewers**, and single events with **25M concurrent viewers** (e.g. a cricket final).

Focus on: ingest, real-time transcoding into an ABR ladder, low-latency packaging (LL-HLS/CMAF), CDN fan-out for massive single streams, live chat at scale, and the latency vs. stability trade-off.`,
    functional: [
      'Broadcaster streams via RTMP/SRT with a stream key',
      'Real-time transcoding to 1080p60/720p/480p/160p + audio-only',
      'Viewers watch with adaptive bitrate; latency target 2-5s (low-latency mode)',
      'Live chat per channel with emotes, moderation, slow mode',
      'Viewer count and stream discovery (directory by category)',
      'Automatic VOD recording available after the stream ends',
      'Clips: viewers create 30s highlights',
    ],
    nonFunctional: [
      'Glass-to-glass latency < 5s p95 in low-latency mode (< 2s stretch goal with WebRTC for small audiences)',
      'Rebuffering ratio < 0.3%',
      'Egress 40+ Tbps sustained; 100 Tbps for mega-events',
      'Ingest availability 99.95%; a single ingest failure must not end the stream (reconnect within 5s)',
      'Chat message delivery < 1s to all viewers of a channel',
      'Start-up time < 2s for viewers',
    ],
    clarifyingQuestions: [
      { q: 'Scale?', a: '100k concurrent broadcasters, 10M concurrent viewers normally; 25M for one mega-event.' },
      { q: 'Latency requirement?', a: 'Low-latency HLS 2-5s; standard mode 10-15s acceptable for stability.' },
      { q: 'Transcode every channel?', a: 'Partner/popular channels get a full ladder; small channels may get source-only pass-through to save cost.' },
      { q: 'VOD retention?', a: '14 days for regular, 60 days for partners; highlights forever.' },
      { q: 'Interactivity?', a: 'Chat is in scope; co-streaming/video calls out of scope.' },
      { q: 'DRM?', a: 'Required only for premium sports events (mention).' },
    ],
    hints: [
      'Size ingest bandwidth, transcoding compute (streams × renditions), and viewer egress. Note the extreme skew: one stream can have 25M viewers, most have < 10.',
      'Ingest is RTMP/SRT with a stream key; playback is an HLS/DASH manifest URL. Chat is WebSocket. Define those three interfaces.',
      'Metadata (channels, streams, VODs) in a relational DB; segments in object storage (for VOD) and in CDN caches (for live); chat history in Cassandra.',
      'Pipeline: ingest edge → origin/transcoder (per stream) → packager (2s segments, LL-HLS partial segments) → origin shield → CDN edges → players.',
      'Scale with a CDN tree (edge ← mid-tier ← shield) and request collapsing so origin serves each segment once. Chat fans out via pub/sub tiers; sample messages in huge channels.',
      'Transcoder crash mid-stream, broadcaster network drop, a CDN PoP saturated during the final over, and chat floods in a 1M-viewer channel.',
    ],
    sections: sections(
      `
- Ingest, transcode, package, deliver live; chat; viewer counts; directory; VOD; clips.
- **Latency modes:** low-latency (LL-HLS, 2-5s) and normal (10-15s).
- **Out of scope:** monetization (subs, ads — mention SSAI), recommendations.
`,
      `
~~~
VOD storage: 100k broadcasters × 4 h/day avg × ladder (~10 Mbps combined) = 100k × 4 × 4.5 GB ≈ 1.8 PB/day
  14-day retention ≈ 25 PB (store source + 2 renditions; regenerate others on demand)
Chat: 10M viewers, 5% chatting at 1 msg/min ≈ 8k msgs/s × 200 B ≈ 140 GB/day
Metadata: tiny (millions of channels)
~~~
`,
      `
~~~
Ingest: 100k streams × 6 Mbps = 600 Gbps into ingest PoPs
Transcoding: full ladder for top 20k channels × 5 renditions = 100k concurrent encodes
  (1080p60 → ~4 vCPU-equivalent per rendition set on GPUs/ASICs: ~1 GPU per 10-20 streams → ~1.5k GPUs)
Viewer egress: 10M × 4 Mbps = 40 Tbps; mega-event 25M × 4 Mbps = 100 Tbps
Segment requests: 2s segments → 10M / 2 = 5M req/s (LL-HLS partials ×4 → ~20M req/s, mostly edge hits)
Chat fan-out: 8k msgs/s × avg viewers per chat channel... dominated by big channels:
  a 1M-viewer channel at 50 msgs/s = 50M message deliveries/s → must batch/sample
~~~
`,
      `
~~~
// Broadcaster
rtmp://ingest-<pop>.live.example.com/app/<stream_key>      (or srt:// for lossy networks)
POST /v1/streams/{channel}/start | stop   (dashboard), GET stream health (bitrate, dropped frames)

// Viewer
GET /v1/channels/{name}/playback → { master_url: "https://cdn/live/{stream_id}/master.m3u8?token=..", latency_mode }
GET https://cdn/live/{stream_id}/720p/index.m3u8   (LL-HLS: #EXT-X-PART, blocking playlist reload)
GET https://cdn/live/{stream_id}/720p/seg_1234.m4s (CMAF)

// Chat (WebSocket)
C→S { op:"join", channel } ; { op:"send", channel, text, nonce }
S→C { op:"msg", id, user, text, badges, ts } ; { op:"delete" | "timeout" | "clear" }

// VOD / clips
GET /v1/vods/{id}/playback ; POST /v1/clips { stream_id, offset_s, duration_s }
~~~
`,
      `
| Data | Store | Why |
|---|---|---|
| Channels, streams, VOD metadata | **PostgreSQL** | Relational, modest volume |
| Live state (stream → origin, health, viewer counts) | **Redis** | Fast-changing, ephemeral |
| Live segments | Origin memory/SSD + **CDN caches** | Seconds-lived objects |
| VOD + clips | **S3** + CDN | Durable, cheap |
| Chat history & moderation logs | **Cassandra** | Write-heavy, partition by channel + time |
| Search/directory | Elasticsearch | Category/title search |
`,
      `
~~~sql
channels(channel_id PK, name UNIQUE, owner_id, stream_key_hash, tier ENUM('partner','affiliate','basic'))
streams(stream_id PK, channel_id, started_at, ended_at, title, category_id, ingest_pop, origin_id, status)
vods(vod_id PK, stream_id, s3_prefix, duration_s, expires_at, renditions JSON)
clips(clip_id PK, vod_id, offset_s, duration_s, creator_id, s3_key, views)
-- Cassandra
chat_messages(channel_id, day, message_id timeuuid, user_id, text, deleted, PRIMARY KEY ((channel_id, day), message_id))
-- Redis
live:{channel} → { stream_id, origin, renditions, started_at }
viewers:{stream_id} → HyperLogLog of viewer session ids (unique count) + INCR concurrent per edge
~~~
`,
      `
1. **Ingest PoP** (anycast, near the broadcaster) terminates RTMP/SRT, authenticates the stream key, and forwards the source over a reliable backbone to an **Origin/Transcoder** chosen by the **Stream Router**.
2. **Transcoder** decodes and encodes the ABR ladder in real time (GPU/ASIC), aligned keyframes every 2s.
3. **Packager** cuts CMAF segments (2s) and LL-HLS partial segments (~500ms), writes manifests; keeps a short live window in memory/SSD and asynchronously uploads to **S3** for VOD.
4. **CDN tree:** edges → regional mid-tier → **origin shield** → origin. Request collapsing ensures each segment is fetched from origin once per tier.
5. **Players** fetch master manifest from the Playback API (signed token), then segments from CDN, using ABR.
6. **Chat:** WebSocket edge servers subscribe to channel topics on a **pub/sub tier**; chat service validates (moderation, rate limits) and publishes; history to Cassandra via Kafka.
7. **Stream events** (start/stop/health) → Kafka → directory, notifications ("X went live"), VOD finalization.
`,
      `
- Live segments are extremely cacheable for their short lifetime: TTL ≈ segment window (e.g. 10-30s); playlists TTL ≈ part duration (≤ 1s) with blocking reload.
- **Origin shield** collapses requests from hundreds of edges into one.
- Playback API caches live:{channel} state in Redis.
- Chat: recent messages per channel cached for new joiners (last 50).
`,
      `
- Broadcaster: anycast/GeoDNS to nearest ingest PoP; Stream Router picks transcoder with capacity (bin-packing by GPU slots).
- Viewers: CDN request routing by latency + PoP load; for mega-events, multi-CDN with client-side or DNS-based switching.
- Chat edges: L4 LB least-connections; channel → pub/sub node via consistent hashing.
`,
      `
- **Kafka** for stream lifecycle events, chat persistence, viewer metrics, clips jobs.
- Live video path is **not** queued (latency) — it is a streaming pipeline.
- Chat pub/sub: in-memory fan-out tier (similar to Redis pub/sub but sharded), Kafka only for durability.
- VOD processing and clip generation via job queue with workers.
`,
      `
- Transcoders: each stream pinned to one transcoder (stateful), streams distributed across a large fleet.
- Chat: sharded by channel; huge channels split across multiple pub/sub nodes (each handling a subset of edge servers).
- Chat history in Cassandra by (channel_id, day).
- VOD segments in S3 with hashed prefixes.
`,
      `
- **Hot standby transcoding** for premium streams: two transcoders in different AZs consume the same ingest; packager switches on failure (seamless).
- Ingest: broadcaster can reconnect to another PoP; stream key session resumes on same stream_id.
- S3 durable for VOD; live segments replicated only within the CDN cache tiers.
`,
      `
- CDN carries > 99% of bytes. For mega-events: pre-provision capacity with multiple CDN vendors and own edge; ISP partnerships; multicast-ABR inside ISP networks where available.
- Live edge efficiency relies on many viewers watching the same few segments → hit ratios > 99% for popular streams.
- Long tail (streams with 3 viewers) is the hard case: low hit ratio, so serve from mid-tier/origin directly.
`,
      `
- Video is a one-way stream: consistency means **all renditions aligned** (same segment numbers/keyframes) so ABR switching is seamless.
- Viewer counts are **approximate** (HyperLogLog / per-edge sums, updated every 10-30s).
- Chat ordering per channel by server timestamp/sequence on the pub/sub node; moderation deletes propagate as events.
`,
      `
- Ingest PoPs redundant per region; broadcasters auto-reconnect.
- Origin redundancy: dual packagers; CDN can fail over between origins.
- Graceful degradation: if transcoding capacity is exhausted, offer source-only for smaller channels.
- Chat outage does not affect video.
`,
      `
- **Broadcaster network drop:** keep the stream "live" for ~30s showing a slate, then end; reconnect resumes.
- **Transcoder crash:** hot standby or quick re-assignment (viewers see ~2-6s stall; players retry playlists).
- **CDN PoP overload:** steer to next-closest PoP; players lower bitrate automatically.
- **Chat flood:** rate limit per user, slow mode, and server-side sampling for >100k-viewer channels.
`,
      `
- Transcoding scales with GPUs/ASICs; prioritize ladders for channels with viewers (start source-only, add renditions when viewers > N).
- Egress scales with CDN tiers; mega-events planned months ahead.
- Chat scales via hierarchical fan-out (pub/sub node → edge servers → clients) and batching (send 10 messages per frame every 100ms).
`,
      `
- **Mega-event egress** (100 Tbps) → multi-CDN, ISP caches, lower default bitrate for mobile.
- **Origin load** from long-tail streams → regional origins, cache partial segments.
- **Transcoding cost** → per-channel ladder decisions, hardware encoders.
- **Chat fan-out** in million-viewer channels → batching and sampling (viewers cannot read 500 msgs/s anyway).
`,
      `
| Decision | Choice | Trade-off |
|---|---|---|
| Protocol | LL-HLS/CMAF vs. WebRTC | LL-HLS scales via CDN at 2-5s; WebRTC < 1s but costly SFU fan-out |
| Segment size | 2s + 0.5s parts | Lower latency vs. more requests and lower CDN efficiency |
| Transcode all | Only popular channels | Cost savings vs. worse experience for small channels on bad networks |
| Viewer count | Approximate HLL | Cheap & scalable vs. exact |
| Chat | Sampling in huge channels | Not every message shown vs. a usable chat |
`,
    ),
    reference: {
      nodes: [
        { id: 'broadcaster', label: 'Broadcaster (OBS)', kind: 'client' },
        { id: 'viewer', label: 'Viewer player', kind: 'client' },
        { id: 'ingest', label: 'Ingest PoP (RTMP/SRT)', kind: 'reverseproxy' },
        { id: 'router', label: 'Stream Router', kind: 'microservice' },
        { id: 'trans', label: 'Live Transcoders (GPU)', kind: 'worker' },
        { id: 'pack', label: 'Packager / Origin (LL-HLS)', kind: 'webserver' },
        { id: 'cdn', label: 'CDN (edge + shield)', kind: 'cdn' },
        { id: 's3', label: 'S3 (VOD, clips)', kind: 's3' },
        { id: 'api', label: 'Playback API', kind: 'microservice' },
        { id: 'redis', label: 'Redis (live state, viewer counts)', kind: 'redis' },
        { id: 'pg', label: 'PostgreSQL (channels, streams)', kind: 'postgres' },
        { id: 'chat', label: 'Chat Edge (WebSocket)', kind: 'webserver' },
        { id: 'pubsub', label: 'Chat Pub/Sub Tier', kind: 'eventbus' },
        { id: 'kafka', label: 'Kafka (stream + chat events)', kind: 'kafka' },
        { id: 'cass', label: 'Cassandra (chat history)', kind: 'cassandra' },
      ],
      edges: [
        { from: 'broadcaster', to: 'ingest', label: 'RTMP/SRT' },
        { from: 'ingest', to: 'router', label: 'auth stream key' },
        { from: 'router', to: 'trans', label: 'assign' },
        { from: 'ingest', to: 'trans', label: 'source feed' },
        { from: 'trans', to: 'pack', label: 'ABR renditions' },
        { from: 'pack', to: 's3', label: 'archive VOD' },
        { from: 'cdn', to: 'pack', label: 'origin fetch (collapsed)' },
        { from: 'viewer', to: 'api', label: 'GET /playback' },
        { from: 'api', to: 'redis', label: 'live state' },
        { from: 'api', to: 'pg', label: 'channel metadata' },
        { from: 'viewer', to: 'cdn', label: 'LL-HLS segments' },
        { from: 'viewer', to: 'chat', label: 'wss chat' },
        { from: 'chat', to: 'pubsub', label: 'publish/subscribe' },
        { from: 'pubsub', to: 'kafka', label: 'persist' },
        { from: 'kafka', to: 'cass', label: 'write history' },
        { from: 'router', to: 'kafka', label: 'stream.started' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['ingest', 'transcode', 'live', 'chat', 'vod', 'latency', 'viewer count'] },
      { dimension: 'Requirement coverage', keywords: ['tbps', 'gbps', 'concurrent viewers', 'bandwidth', 'egress', 'gpu'] },
      { dimension: 'API design', keywords: ['rtmp', 'srt', 'stream key', 'manifest', 'm3u8', 'websocket', 'playback'] },
      { dimension: 'Database design', keywords: ['postgres', 'redis', 'cassandra', 's3', 'segments', 'hyperloglog'] },
      { dimension: 'Scalability', keywords: ['cdn', 'edge', 'origin shield', 'request collapsing', 'mid-tier', 'multi-cdn'] },
      { dimension: 'Scalability', keywords: ['ll-hls', 'low latency', 'cmaf', 'segment', 'partial segment', 'abr', 'webrtc'] },
      { dimension: 'Scalability', keywords: ['chat', 'pub/sub', 'fan-out', 'batch', 'sampling', 'slow mode'] },
      { dimension: 'Fault tolerance', keywords: ['standby', 'redundant', 'reconnect', 'failover', 'retry', 'degrade'] },
      { dimension: 'Trade-offs', keywords: ['latency vs', 'cost', 'source-only', 'approximate', 'segment size', 'webrtc'] },
    ],
    followUps: [
      'A cricket final has 25M concurrent viewers. Walk through the CDN tree and what origin sees per segment.',
      'How do you get glass-to-glass latency from 15s down to 3s, and what do you give up?',
      'The transcoder for a top streamer crashes mid-stream. What do viewers experience?',
      'How do you show an accurate-enough viewer count for a stream watched on 2,000 CDN edges?',
      'Chat in a 1M-viewer channel receives 2,000 messages/s. Design the fan-out.',
      'Transcoding every stream is too expensive. How do you decide which channels get a ladder?',
      'How would you support sub-second latency for interactive streams with < 1k viewers?',
    ],
    whatIf: [
      'A major CDN vendor fails 10 minutes before the final over of a 25M-viewer match.',
      'A popular broadcaster\'s home internet drops to 2 Mbps upload mid-stream.',
      'A raid sends 200k viewers to a channel that had 50 viewers and no transcoding ladder.',
      'Copyrighted content appears on a live stream and must be cut within 30 seconds.',
      'Chat spam bots join 10k channels simultaneously.',
    ],
    next: ['youtube', 'netflix'],
  },
];
