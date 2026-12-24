import type { ChapterSource } from '../types';

// Markdown code fence, kept out of the template literals so they need no escaping.
const F = '```';

export const hldChaptersD: ChapterSource[] = [
  // ───────────────────────────────────────────── URL shortener walkthrough
  {
    slug: 'walkthrough-url-shortener',
    title: 'Walkthrough: URL Shortener',
    subtitle: 'A minute-by-minute run of the classic read-heavy round, from numbers to hot links.',
    level: 'L2',
    body: `## How to read this walkthrough

This chapter follows a strong candidate through a 45-minute round on "Design a URL shortener". The problem looks easy, which is the trap: interviewers use it to see whether you can be precise about numbers, code generation and the redirect hot path instead of drawing five boxes and stopping. The quoted lines are the kind of thing you should actually say out loud.

## Minutes 0–5: requirements

The candidate does not start drawing. They restate the prompt and propose a scope.

"Let me confirm the core features. A user submits a long URL and gets back a short code. Anyone opening the short link is redirected. I would like to include custom aliases and optional expiry, because both change the data model. Click analytics I will include, but as an asynchronous side path. Link previews, QR codes and A/B routing I will park unless you want them."

Then the non-functional side, asked as questions whose answers change the design:

- **Volume?** The interviewer says 100M new links per day, 100:1 reads to writes.
- **Latency?** Redirect p99 under 50 ms at the edge.
- **Can codes be sequential?** No, they should not be guessable.
- **Can owners edit the destination?** Yes, visible within about a minute.

The candidate writes these on the board as a short list. Everything later points back to it.

## Minutes 5–10: estimates

"I will do rough numbers so the storage and cache choices are justified."

${F}
Creates:   100M / 86,400 s   ≈ 1,160/s avg, ~3.5k/s peak (x3)
Redirects: 10B  / 86,400 s   ≈ 116k/s avg, ~350k/s peak
Per link:  ~500 B (code, URL, owner, timestamps, index overhead)
Storage:   100M x 500 B = 50 GB/day ≈ 18 TB/year, ~90 TB over 5 years
Code space: base62, 7 chars = 62^7 ≈ 3.5 trillion
10 years of links = 365B → 7 chars leaves ~10x headroom
Cache: ~20% of links hit per day serve 80% of traffic ≈ 100 GB hot set
${F}

The key sentence: "This is a read-heavy key-value lookup. 350k redirects per second at peak means the database must not be on the hot path for most requests, so a cache with a 90%+ hit rate is not optional."

## Minutes 10–15: API

${F}
POST /v1/urls                 Idempotency-Key: <uuid>
  { long_url, custom_alias?, expires_at? }
  → 201 { code, short_url }   409 alias taken   422 bad URL   429 limited

GET /{code}
  → 302 Location: <long_url>  404 unknown  410 expired

PATCH  /v1/urls/{code}  { long_url }     (owner only)
DELETE /v1/urls/{code}                   (owner only, soft delete)
GET    /v1/urls/{code}/stats?from=&to=&group_by=country
${F}

The candidate volunteers the 301 versus 302 decision before being asked: "I default to 302. A 301 is cached by the browser permanently, so we lose analytics and can never change the destination. Users who only care about SEO can opt into 301." They also mention the idempotency key, so a client retry does not mint two codes for one request.

## Minutes 15–20: data model

| Table | Key | Columns | Store |
|---|---|---|---|
| links | code (partition key) | long_url, owner_id, created_at, expires_at, deleted | DynamoDB or Cassandra |
| links_by_owner | owner_id + created_at | code | same store, secondary table |
| click_events | (append only) | code, ts, country, referrer, device | Kafka → object storage |
| click_rollups | code + day | counts by dimension | OLAP store |

"There are no joins on the hot path, just a point read by code, so a horizontally scaled key-value store fits. Alias uniqueness is a conditional put: insert only if the code does not exist. That gives me first-come-first-served without a lock."

## Minutes 20–28: high-level design

The candidate draws two separate paths and says why: "Reads and writes have a 100:1 ratio and very different needs, so I want them to scale independently."

**Write path:** client → load balancer → shorten service. The service validates the URL against a malware list, takes a code from a locally held range, and does a conditional put into the links table.

**Read path:** client → CDN or edge → redirect service → Redis → key-value store on a miss. The redirect service returns a 302 and emits a click event to Kafka without waiting on it. A worker consumes the events and writes rollups for the stats API.

## Deep dive 1: generating codes

This is where the interviewer usually pushes, and the candidate compares three options out loud.

1. **Hash the long URL** (for example MD5, take 7 base62 chars). Simple, but collisions need retry loops, and two users shortening the same URL collide on purpose.
2. **Random 7 characters plus conditional put.** With 3.5 trillion codes and a few hundred billion used, a collision is rare and the retry is cheap. Not guessable.
3. **Counter ranges.** A small coordination service (backed by a strongly consistent store) hands each shorten server a block of, say, 100,000 IDs. The server encodes each ID to base62 locally. No per-request coordination.

"I would use counter ranges, but pass the ID through a reversible permutation before encoding, so consecutive IDs do not produce consecutive codes. If a server dies, its unused range is simply skipped; losing a few thousand codes out of trillions costs nothing."

## Deep dive 2: the redirect hot path and hot links

"At 350k redirects per second, the shape of the traffic matters more than the average. One viral link can take 50k requests per second on its own."

- **Layered caching:** a short-lived in-process cache on each redirect server absorbs the hottest keys, Redis holds the 100 GB hot set, and the key-value store handles the rest.
- **Request coalescing:** on a cache miss, only one request per key goes to the store; others wait for that result. This stops a thundering herd when a hot key expires.
- **Bounded TTLs:** cache entries live about 60 seconds, which is how the "edits visible within a minute" requirement is met without a cache invalidation system.
- **Negative caching:** unknown codes are cached briefly so scanners cannot hammer the database.

## Minutes 40–45: wrap-up

The candidate summarises in four lines: two independent paths, range-based unguessable codes, three cache layers with bounded staleness, analytics fully asynchronous through Kafka. Then they name what they would do next: multi-region replication of the links table, abuse scanning, and per-key creation limits.

## Follow-ups the interviewer asks

- **"What if Redis loses a node?"** Consistent hashing means only that slice of keys misses; replicas take over, and the store can absorb the temporary 10x miss rate for one slice.
- **"How do you handle expiry?"** Check expires_at on read and return 410; a background sweeper or the store's native TTL removes old rows later.
- **"Same user, same URL twice?"** Optional dedupe: a lookup table keyed by owner plus URL hash returns the existing code.
- **"Why not a relational database?"** It would work at small scale, but the access pattern is a pure point lookup at very high volume, and a KV store shards without application changes.

## Mistakes that cost points

- Skipping estimates, then being unable to justify the cache.
- Writing analytics synchronously in the redirect handler, which puts a write on a 350k/s read path.
- Using auto-increment IDs directly as codes, making every link enumerable.
- Choosing 301 without noticing it breaks analytics and edits.
- Spending fifteen minutes on base62 arithmetic and never reaching hot keys.`,
    quiz: [
      {
        q: 'Why does the candidate default to a 302 redirect instead of a 301?',
        options: ['302 responses are smaller', 'Browsers cache 301 permanently, losing analytics and the ability to change destinations', '301 is not supported by CDNs', '302 is required for HTTPS'],
        answer: 1,
        explain: 'A permanent redirect is cached by the browser, so later clicks never reach the service. That breaks click counting and destination edits.',
      },
      {
        q: 'What is the main advantage of handing each shorten server a pre-allocated range of IDs?',
        options: ['Codes become shorter', 'It removes the need for a database', 'No coordination is needed per request, and collisions are impossible', 'It makes codes sequential and easy to read'],
        answer: 2,
        explain: 'Each server encodes IDs from its own block locally. Coordination happens once per block, and no two servers hold the same IDs.',
      },
      {
        q: 'A single link goes viral at 50k requests/s and its cache entry expires. Which technique stops all those requests hitting the database at once?',
        options: ['Request coalescing so one request per key fetches from the store', 'Switching to 301 redirects', 'Increasing the code length', 'Writing clicks synchronously'],
        answer: 0,
        explain: 'Coalescing lets one request repopulate the cache while the others wait for its result, preventing a thundering herd on the store.',
      },
    ],
    diagram: {
      nodes: [
        { id: 'client', label: 'Browser / app', kind: 'client' },
        { id: 'cdn', label: 'CDN / edge', kind: 'cdn' },
        { id: 'lb', label: 'Load balancer', kind: 'loadbalancer' },
        { id: 'svc', label: 'Shorten +\nredirect services', kind: 'appserver' },
        { id: 'redis', label: 'Redis cache', kind: 'redis' },
        { id: 'kv', label: 'Links KV store', kind: 'dynamodb' },
        { id: 'kafka', label: 'Click events', kind: 'kafka' },
        { id: 'olap', label: 'Analytics rollups', kind: 'olap' },
      ],
      edges: [
        { from: 'client', to: 'cdn', label: 'GET /code' },
        { from: 'cdn', to: 'lb' },
        { from: 'lb', to: 'svc' },
        { from: 'svc', to: 'redis', label: 'lookup' },
        { from: 'redis', to: 'kv', label: 'miss' },
        { from: 'svc', to: 'kafka', label: 'click event' },
        { from: 'kafka', to: 'olap', label: 'aggregate' },
      ],
    },
    practice: ['url-shortener'],
  },

  // ───────────────────────────────────────────── News feed walkthrough
  {
    slug: 'walkthrough-news-feed',
    title: 'Walkthrough: News Feed',
    subtitle: 'How a strong candidate handles fan-out, ranking and celebrity accounts in 45 minutes.',
    level: 'L2',
    body: `## How to read this walkthrough

"Design a news feed" (or "Design Twitter") is the round where fan-out strategy is the whole game. The interviewer wants to see you quantify the cost of pushing posts to followers, notice that celebrities break the naive answer, and arrive at a hybrid without being dragged there. This is how a strong candidate spends the 45 minutes.

## Minutes 0–5: requirements

"I will scope to the home feed. Users create posts with text and media references. Each user sees a ranked feed of posts from people and pages they follow, with infinite scroll. Likes and comments exist and their counts appear on posts. I will treat ads, ML model training and stories as out of scope."

The questions that matter:

- **Scale?** 1B daily users, average 300 friends, 500M posts per day, about 10 feed loads per user per day. Some pages have 100M followers.
- **Ranked or chronological?** Ranked; there is a ranking service we can call.
- **Freshness?** A new post should reach friends within about 10 seconds.
- **Privacy?** A post must never be shown outside its audience. The candidate underlines this one: "Freshness can be eventual. Privacy cannot."

## Minutes 5–10: estimates

${F}
Posts:      500M / 86,400 ≈ 5.8k/s avg, ~15k/s peak
Feed loads: 1B x 10 / 86,400 ≈ 115k/s avg, ~350k/s peak
Push to all friends: 5.8k x 300 ≈ 1.7M list inserts/s
A 100M-follower page posting once = 100M inserts for one post
Candidate lists: 1B users x 1,000 IDs x 8 B ≈ 8 TB (in-memory/flash KV)
Hydration: 115k loads x 10 posts ≈ 1.2M post lookups/s
${F}

"Two numbers drive the design. Pushing every post to every follower is about 1.7M small writes per second, which is affordable for normal users. But one celebrity post is 100M writes, which is not. So I already expect a hybrid fan-out."

## Minutes 10–14: API

${F}
POST /v1/posts                   Idempotency-Key: <uuid>
  { text, media_ids[], audience: "friends" | "public" | list_id }
  → 201 { post_id }

GET /v1/feed?cursor=<opaque>&limit=10
  → { items: [{ post_id, author, content, counts, viewer_state }], cursor }

POST /v1/posts/{id}/reactions   { type }
POST /v1/feed/feedback          { post_id, action: "hide" | "snooze" | "seen" }
${F}

"The cursor is opaque on purpose. It encodes a session ID and an offset into a ranked list the server keeps for that session. If I paginated by timestamp on a ranked feed, re-ranking between pages would cause duplicates and skipped posts."

## Minutes 14–18: data model

| Data | Key | Store | Why |
|---|---|---|---|
| Posts | post_id (sharded by author) | Cassandra or sharded MySQL | High write rate, lookup by ID |
| Social graph | user_id → followee IDs | Graph store with cache | Fast adjacency lists both directions |
| Feed candidates | user_id → recent post IDs | Redis or flash KV | Small, hot, bounded to ~1,000 IDs |
| Counters | post_id → likes, comments | Redis plus periodic flush | Very high write rate, approximate is fine |
| Engagement events | append only | Kafka → warehouse | Feeds ranking features |

"The candidate list stores IDs only. Content is hydrated at read time from the post cache, so an edit or delete only touches one row."

## Minutes 18–28: high-level design

The candidate draws the write path first.

**Write path:** client → API gateway → post service → posts store, then publish a "post created" event to Kafka. Fan-out workers consume it, read the author's followers from the graph, and append the post ID to each follower's candidate list.

**Read path:** client → API gateway → feed service. The feed service gathers candidates from the user's precomputed list, pulls recent posts from the celebrities and pages they follow, sends roughly 500 candidates to the ranking service, applies the privacy filter, hydrates the top 10 from the post cache and stores the ranked list against the session for later pages.

## Deep dive 1: hybrid fan-out

The interviewer asks: "Why not fan out on write for everyone?"

"Fan-out on write makes reads cheap, because the list is ready. But its cost scales with follower count, and a single 100M-follower post would back up the workers for minutes, delaying every normal user's posts behind it. Fan-out on read has the opposite problem: every feed load would query hundreds of authors."

The rule the candidate proposes:

- Authors under a threshold (say 10k followers) are pushed to followers' lists.
- Authors above it are not pushed. Their recent posts sit in a per-author cache, and the feed service pulls them at read time. A user follows only a handful of such accounts, so the pull is a few cache reads.
- Inactive users (not seen in 30 days) are skipped at fan-out time; their feed is built on demand when they return.

## Deep dive 2: ranking within the latency budget

"Scoring 500 candidates for 115k loads per second is about 58M scores per second. A heavy model cannot do that inside a 500 ms page budget."

- **Two stages:** a cheap first-pass model trims 500 candidates to about 50, then the heavy model scores those 50.
- **Timeouts with fallback:** if ranking misses its deadline, return the candidates sorted by recency with a simple affinity boost. The requirement says degrade, not error.
- **Session caching:** the ranked list is cached per session so scrolling does not re-rank.

## Deep dive 3: privacy after fan-out

"A post was fanned out, then the author changes its audience or blocks someone. The candidate list is now wrong." The answer: never trust the list for privacy. The privacy check runs at read time, after ranking and before hydration, against the current audience and block lists. Fan-out is an optimisation; the read-time filter is the guarantee.

## Minutes 40–45: wrap-up

The summary: hybrid fan-out by follower count, ID-only candidate lists, two-stage ranking with a recency fallback, privacy enforced on read, counters aggregated asynchronously. Next steps the candidate would mention: multi-region feed caches, backfilling lists for returning users, and protecting the fan-out queue with priorities.

## Follow-ups the interviewer asks

- **"A breaking news page posts and 100M users refresh."** That author is on the pull path, so the post lives in one hot cache entry; replicate that key and serve it from in-process caches.
- **"How fresh are like counts?"** Approximate within seconds: increments batch in Redis and flush to the store. Exact counts are not worth the write cost.
- **"How do you avoid showing the same post again?"** A per-user seen set (a bloom filter or recent ID list) filters candidates before ranking.
- **"Fan-out workers fall behind?"** Kafka buffers; scale consumers by partition; posts from close friends can go to a high-priority topic.

## Mistakes that cost points

- Picking pure fan-out on write and never doing the celebrity arithmetic.
- Storing full post content in each follower's list, multiplying storage and making edits impossible.
- Relying on fan-out time to enforce privacy.
- Timestamp pagination on a ranked feed.
- Spending the deep dive on ML model details the interviewer scoped out.
- Treating likes and comments as strongly consistent writes on the post row. That turns one viral post into a hot row with thousands of contending updates per second. Say early that counters are approximate and aggregated, and the interviewer will usually move on.`,
    quiz: [
      {
        q: 'Why does the candidate avoid fan-out on write for accounts with millions of followers?',
        options: ['Their posts are larger', 'One post would create millions of list writes and delay everyone else in the fan-out queue', 'Celebrities post less often', 'Ranking cannot handle their posts'],
        answer: 1,
        explain: 'Write fan-out cost scales with follower count. Pulling celebrity posts at read time costs only a few cache reads per feed load.',
      },
      {
        q: 'Where must the privacy check run to stay correct when a post audience changes after fan-out?',
        options: ['Only in the fan-out worker', 'In the client app', 'In the CDN', 'At read time, before hydrating the feed'],
        answer: 3,
        explain: 'Candidate lists can be stale. Checking the current audience at read time is what guarantees a post never leaks.',
      },
      {
        q: 'Why is the feed cursor opaque and tied to a session rather than a timestamp?',
        options: ['Ranking can reorder posts between pages, so a timestamp cursor would duplicate or skip items', 'Timestamps are too large to send', 'It hides the server clock', 'It lets the CDN cache pages'],
        answer: 0,
        explain: 'Keeping the ranked list per session gives stable pagination even though ranking is not chronological.',
      },
    ],
    diagram: {
      nodes: [
        { id: 'client', label: 'Mobile / web', kind: 'client' },
        { id: 'gw', label: 'API gateway', kind: 'apigateway' },
        { id: 'post', label: 'Post service', kind: 'microservice' },
        { id: 'kafka', label: 'Post events', kind: 'kafka' },
        { id: 'fan', label: 'Fan-out workers', kind: 'worker' },
        { id: 'feedcache', label: 'Feed candidate\nlists', kind: 'redis' },
        { id: 'feed', label: 'Feed + ranking\nservice', kind: 'appserver' },
        { id: 'posts', label: 'Posts store', kind: 'cassandra' },
      ],
      edges: [
        { from: 'client', to: 'gw' },
        { from: 'gw', to: 'post', label: 'POST /posts' },
        { from: 'post', to: 'posts', label: 'write' },
        { from: 'post', to: 'kafka', label: 'post created' },
        { from: 'kafka', to: 'fan' },
        { from: 'fan', to: 'feedcache', label: 'append IDs' },
        { from: 'gw', to: 'feed', label: 'GET /feed' },
        { from: 'feed', to: 'feedcache', label: 'candidates' },
        { from: 'feed', to: 'posts', label: 'hydrate' },
      ],
    },
    practice: ['news-feed', 'twitter'],
  },

  // ───────────────────────────────────────────── Chat system walkthrough
  {
    slug: 'walkthrough-chat-system',
    title: 'Walkthrough: Chat System',
    subtitle: 'Persistent connections, routing, ordering and offline delivery, minute by minute.',
    level: 'L2',
    body: `## How to read this walkthrough

A chat round ("Design WhatsApp", "Design a chat application") tests whether you understand stateful connections. Most web designs are stateless request and response; here the server must know which machine each user is connected to and push messages to them. This walkthrough shows how a strong candidate keeps that idea at the centre for 45 minutes.

## Minutes 0–5: requirements

"Core features: one-to-one messages in real time, group chats, delivery states of sent, delivered and read, offline delivery when a device reconnects, and media. Presence and typing indicators I will cover lightly. Voice and video calls are out of scope."

Questions the candidate asks:

- **Scale?** 2B monthly users, about 500M connected at peak, 100B messages per day.
- **Group size?** Up to 1,024 members.
- **Does the server keep history?** No. Messages are end-to-end encrypted, and the server holds them only until every recipient device has them, up to 30 days.
- **Latency?** p99 under 500 ms when both users are online in one region.

"That last answer about history changes everything. The server is a relay with a durable inbox, not an archive, so storage is bounded by undelivered messages."

## Minutes 5–10: estimates

${F}
Messages:     100B / 86,400 ≈ 1.16M/s avg, ~3.5M/s peak
Group share:  30% of messages, avg 20 recipients
Deliveries:   0.7 x 1.16M + 0.3 x 1.16M x 20 ≈ 7.8M/s
Receipts:     ~2 per delivery ≈ 15M small frames/s
Connections:  500M; plan ~200k active per gateway → ~2,500 gateways
Inbox:        ~5% of a day undelivered ≈ 5B x 300 B = 1.5 TB (x3 replicas)
Sessions:     500M x 100 B ≈ 50 GB registry
${F}

"Deliveries are almost seven times messages because of groups, and receipts double that again. The receipt path needs to be as cheap as the message path."

## Minutes 10–15: API

The candidate explains there is no REST for messages: "Clients hold one long-lived WebSocket over TLS. I will define frames instead of endpoints."

${F}
C→S  send       { msg_id, conv_id, to, ciphertext, client_ts }
S→C  ack        { msg_id, server_ts, seq }        // stored: 1 tick
S→C  message    { msg_id, conv_id, from, ciphertext, seq }
C→S  delivered  { msg_id }                         // 2 ticks to sender
C→S  read       { conv_id, up_to_seq }             // blue ticks
C→S  sync       { last_seq_per_conv }              // after reconnect

POST /v1/media  → presigned upload URL (media never goes through the socket)
${F}

"The client generates msg_id. If the network drops after send, the client retries with the same ID and the server deduplicates. Without a client ID, retries create duplicates."

## Minutes 15–19: data model

| Data | Key | Store | Notes |
|---|---|---|---|
| Inbox | recipient_device_id + seq | Cassandra | Undelivered messages, deleted on delivery ack, 30-day TTL |
| Sessions | user_id/device_id → gateway_id | Redis | Written on connect, expires on heartbeat loss |
| Groups | group_id → member list | MySQL or Postgres with cache | Small, read often, changes rarely |
| Media | object key | Object storage + CDN | Encrypted blobs, 30-day retention |
| Dedupe | msg_id | Redis with short TTL | Rejects retried sends |

## Minutes 19–28: high-level design

The candidate draws the message path:

1. Sender's device → load balancer → **gateway** holding its socket.
2. Gateway → **chat service**, which assigns a per-conversation sequence number, writes the message to each recipient device's inbox and acks the sender. "The ack goes out only after the inbox write is durable. That is what makes one tick a promise."
3. Chat service looks up the recipient's gateway in the **session registry**.
4. If online, it forwards the message to that gateway, which pushes it down the socket. If offline, it calls the **push notification** service.
5. When the recipient's device acks delivery, the inbox row is deleted and a delivered receipt is routed back to the sender the same way.

Group messages go through the same chat service, which expands the member list and writes one inbox entry per member device. Kafka sits between the chat service and the fan-out workers for large groups so a 1,024-member send does not block the sender's ack.

## Deep dive 1: ordering and exactly-once feel

The interviewer asks: "How do you keep messages in order?"

"Global ordering is not needed and would be a bottleneck. Users care about order within one conversation. The chat service assigns a monotonically increasing seq per conversation, using a counter owned by the partition for that conversation. Clients display by seq, not by client clock, which can be wrong."

For delivery guarantees: "The network gives me at-least-once at best. I combine at-least-once delivery from the inbox with deduplication by msg_id on both server and client. To the user that looks like exactly once."

## Deep dive 2: gateway failure and reconnect storms

"A gateway holding 200k connections crashes. All 200k clients reconnect at once."

- Clients reconnect with **jittered exponential backoff** so the load spreads over seconds, not milliseconds.
- On reconnect, the client sends sync with its last seq per conversation, and the new gateway drains that device's inbox. Nothing is lost, because messages were durable in the inbox before the original ack.
- Session entries for the dead gateway expire through heartbeat timeouts, so messages are not routed to a machine that no longer exists.
- Gateways are kept to 200k active connections rather than the 1–2M a tuned box can hold, which caps the blast radius.

## Deep dive 3: presence without melting the system

"Broadcasting every online and offline change to every contact is a fan-out problem of its own." The candidate keeps presence in Redis with a TTL refreshed by heartbeats, and only pushes presence to users who currently have that conversation open. Everyone else reads last-seen lazily when they open the chat.

## Minutes 40–45: wrap-up

Summary: stateful gateways plus a session registry for routing, a durable per-device inbox written before the ack, per-conversation sequence numbers, client-generated IDs for deduplication, media out of band through object storage. Next steps: multi-region homing of users with cross-region routing, multi-device key management, and abuse controls.

## Follow-ups the interviewer asks

- **"How does end-to-end encryption affect the server?"** The server stores ciphertext and distributes public prekeys; it cannot read or search content, so features like server-side search are off the table.
- **"A device is offline for 31 days?"** Its inbox rows expire; on return, the client is told some messages were not retained.
- **"Why not store messages in Kafka as the inbox?"** Kafka is great for the hand-off, but per-device random reads and deletes fit a wide-column store better.
- **"How do you scale the session registry?"** Shard Redis by user ID; it is 50 GB, small enough to replicate fully.

## Mistakes that cost points

- Designing chat as HTTP polling without discussing cost at 500M users.
- Acking the sender before the message is durable.
- Relying on client timestamps for order.
- Sending media bytes through the chat socket.
- Forgetting that groups multiply delivery and receipt volume.
- Drawing one giant chat server and never explaining how a message finds the recipient's machine. The session registry is the piece interviewers listen for, so name it early and come back to it whenever you describe a failure or a scaling step.`,
    quiz: [
      {
        q: 'Why must the server write the message to the recipient inbox before acking the sender?',
        options: ['To compress the message', 'So the sent tick is a durable promise and nothing is lost if a server crashes', 'Because the recipient must be online', 'To compute the read receipt'],
        answer: 1,
        explain: 'If the ack went out first and the server crashed, the sender would believe the message was sent while it was actually lost.',
      },
      {
        q: 'What gives users an exactly-once experience over an unreliable network?',
        options: ['TCP guarantees it', 'Global ordering of all messages', 'At-least-once delivery combined with deduplication by a client-generated message ID', 'Sending each message twice'],
        answer: 2,
        explain: 'Retries make delivery at-least-once; deduplicating by msg_id on server and client hides the duplicates.',
      },
      {
        q: 'How does the chat service find where to deliver a message to an online user?',
        options: ['It looks up the device in a session registry mapping device to gateway', 'It broadcasts to every gateway', 'The CDN routes it', 'It asks the sender for the address'],
        answer: 0,
        explain: 'Gateways register each connection in a session store such as Redis, so the chat service can forward to exactly one gateway.',
      },
    ],
    diagram: {
      nodes: [
        { id: 'client', label: 'Phone / device', kind: 'client' },
        { id: 'lb', label: 'Load balancer', kind: 'loadbalancer' },
        { id: 'gw', label: 'WebSocket\ngateways', kind: 'webserver' },
        { id: 'chat', label: 'Chat service', kind: 'microservice' },
        { id: 'sess', label: 'Session registry', kind: 'redis' },
        { id: 'inbox', label: 'Per-device inbox', kind: 'cassandra' },
        { id: 'kafka', label: 'Group fan-out', kind: 'kafka' },
        { id: 'push', label: 'Push notifications', kind: 'notification' },
        { id: 'media', label: 'Media blobs', kind: 'objectstorage' },
      ],
      edges: [
        { from: 'client', to: 'lb', label: 'WebSocket' },
        { from: 'lb', to: 'gw' },
        { from: 'gw', to: 'chat', label: 'send frame' },
        { from: 'chat', to: 'inbox', label: 'durable write' },
        { from: 'chat', to: 'sess', label: 'find gateway' },
        { from: 'chat', to: 'kafka', label: 'groups' },
        { from: 'chat', to: 'push', label: 'offline' },
        { from: 'client', to: 'media', label: 'presigned upload' },
      ],
    },
    practice: ['whatsapp', 'chat-application'],
  },

  // ───────────────────────────────────────────── Rate limiter walkthrough
  {
    slug: 'walkthrough-rate-limiter',
    title: 'Walkthrough: Distributed Rate Limiter',
    subtitle: 'Algorithm choice, shared state, atomicity and failure modes in a 45-minute round.',
    level: 'L2',
    body: `## How to read this walkthrough

A rate limiter round is short on boxes and long on precision. The interviewer wants an algorithm chosen for a reason, state that is shared correctly across hundreds of servers, a check that adds almost no latency, and a clear answer for what happens when the limiter itself breaks. Here is how a strong candidate spends the time.

## Minutes 0–5: requirements

"Let me pin down where this lives and what it protects. I am assuming a server-side limiter inside our API gateways, protecting backend services, not a client-side throttle and not DDoS defence at the network layer."

The interviewer confirms: 500 gateway instances across 3 regions, rules like 100 requests per second per API key and 1,000 per minute per user per endpoint, plus some per-tenant global quotas.

Further questions:

- **Throughput and latency?** 1M requests per second total; the check may add under 1 ms at p99.
- **How strict?** About 5% overshoot is fine for most rules, but login and OTP rules must be strict.
- **Multi-region?** Per-region enforcement is acceptable except for a few global tenant quotas.
- **What if the limiter is down?** Fail open for general traffic, fail closed for auth endpoints.

"Those failure answers are important. I will make failure mode a per-rule setting."

## Minutes 5–10: estimates

${F}
Active keys: 50M, ~2 rules each → 100M counters
Token bucket state: tokens + last_refill + key + overhead ≈ 110 B
Memory: 100M x 110 B ≈ 11 GB → small Redis cluster
Sliding log: 100 req/s x 60 s x 8 B per key = 48 KB/key → 2.4 PB, not viable
Checks: 1M req/s x 1.5 rules ≈ 1.5M store ops/s
One Redis primary with Lua ≈ 50–100k ops/s → ~19 primaries, fewer with leasing
Per gateway: 1M / 500 = 2k req/s
${F}

"The sliding-log number rules that algorithm out before we even discuss it. The ops count says one Redis box will not do; I need a sharded cluster or to cut round trips."

## Minutes 10–14: API

${F}
// Gateway → limiter (library or sidecar)
check(keys: ["apikey:k_9:/v1/charges", "tenant:t_1"], cost: 1)
  → { allowed, limit, remaining, reset_ms, rule_id }

// Response to the API client when blocked
HTTP/1.1 429 Too Many Requests
Retry-After: 1
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 0

// Admin
PUT /v1/rate-limit-rules/{id}
  { match, key, algorithm, rate, per, burst, mode: enforce | shadow,
    failure_mode: open | closed }
${F}

"Shadow mode lets us roll out a new rule, watch what it would have blocked, and only then enforce it. It is the cheapest way to avoid blocking a big customer by mistake."

## Minutes 14–18: data model

| Data | Key | Store | Why |
|---|---|---|---|
| Buckets / counters | rule_id + subject key | Redis Cluster | Sub-ms ops, atomic scripts, TTL cleans idle keys |
| Rules | rule_id | Postgres, pushed to gateways | Versioned and audited; read from memory at request time |
| Decisions | append only | Kafka → time-series store | Allowed/blocked metrics per rule, never on the hot path |

## Minutes 18–25: choosing the algorithm

The candidate compares four algorithms in one breath each:

- **Fixed window counter:** one integer per window. Cheap, but allows a burst of twice the limit across a window boundary.
- **Sliding window log:** exact, but stores a timestamp per request; the estimate already killed it.
- **Sliding window counter:** weights the previous window's count by the overlap. Two integers per key, accurate within a few percent.
- **Token bucket:** tokens refill at a steady rate up to a burst size; each request spends one. Two numbers per key, supports burst plus sustained rate directly.

"I will default to token bucket because the requirements ask for burst and sustained rates, and it is two fields per key. For per-day quotas, a fixed window counter is fine, because a boundary burst on a daily quota does not matter."

## Minutes 25–30: high-level design

Request → load balancer → gateway. The gateway's rate-limit middleware finds the matching rules in its in-memory rule set, calls Redis with one atomic script per check, and either forwards the request to the backend or returns 429 with headers. Decisions are logged asynchronously to Kafka. A config service watches Postgres and pushes rule changes to every gateway within seconds.

## Deep dive 1: atomicity under concurrency

The interviewer asks: "Two gateways check the same key at the same moment. What happens?"

"If each gateway reads the bucket, computes, and writes back, both can see one token left and both allow, which is a lost update. So the read, refill, decrement and write happen inside one Lua script on the Redis shard that owns the key. Redis runs scripts one at a time per shard, so the check is atomic without any distributed lock. The script also uses Redis server time for the refill calculation, so clock skew between gateways does not matter."

## Deep dive 2: cutting latency and load

"1.5M script calls per second is expensive, and each is a network round trip inside a 1 ms budget."

- **Token leasing:** a gateway takes a batch of tokens (say 10% of the limit) for a hot key and spends them locally, returning to Redis only when the lease runs out. This cuts store calls roughly tenfold, at the cost of slight overshoot, which is within the 5% allowance.
- **Pipelining:** multiple rule checks for one request go in a single round trip.
- **Hot keys:** one tenant at 100k requests per second would pin a single shard; leasing handles most of it, and the tenant's global limit can be split into per-region sub-limits.

## Deep dive 3: failure modes

"If a Redis shard is unreachable, the middleware has a hard timeout of a few milliseconds. For rules marked fail-open, it allows the request and records a metric; for fail-closed rules such as login, it returns 429 or 503." A local in-memory limiter per gateway, set to the limit divided by the gateway count, acts as a coarse backstop while Redis recovers.

For the global tenant quotas across regions: "Synchronous cross-region checks would blow the latency budget. Each region enforces its share, and a background job rebalances shares every few seconds based on observed usage."

## Minutes 40–45: wrap-up

Summary: gateway middleware, token bucket in Redis via atomic scripts, rules in memory pushed from a config service, leasing for hot keys, per-rule fail-open or fail-closed, regional enforcement with rebalanced global quotas. Next steps: tooling for rule simulation in shadow mode and alerting on sudden block-rate spikes.

## Follow-ups the interviewer asks

- **"Why not keep counters only in gateway memory?"** With 500 gateways and a load balancer spreading traffic, each sees a fraction of a key's requests, so local counts would allow up to 500 times the limit.
- **"How do clients behave well?"** Retry-After and the remaining header let well-behaved clients back off instead of hammering.
- **"Rule update propagation?"** Push through a watch on the config store, with periodic full refresh as a safety net; the 10-second target is easy.
- **"Redis failover loses recent writes?"** A replica promoted with slightly stale counts means brief overshoot, acceptable for soft rules.

## Mistakes that cost points

- Naming an algorithm without saying why it fits the requirements.
- Read-modify-write from the gateway, which races under concurrency.
- Making the limiter a separate network service with its own extra hop when a library or sidecar would do.
- Never stating fail-open versus fail-closed.
- Using gateway clocks for window boundaries.`,
    quiz: [
      {
        q: 'Why does the candidate run the token bucket check as a single Lua script in Redis?',
        options: ['Lua is faster than C', 'It makes read, refill, decrement and write atomic, preventing two gateways from spending the same token', 'It compresses the counters', 'It avoids the need for TTLs'],
        answer: 1,
        explain: 'Redis executes a script without interleaving other commands on that shard, so concurrent checks cannot both see the last token.',
      },
      {
        q: 'Which algorithm did the estimates rule out before the design discussion?',
        options: ['Token bucket', 'Fixed window counter', 'Sliding window counter', 'Sliding window log'],
        answer: 3,
        explain: 'Storing a timestamp per request for 50M keys would need petabytes of memory, so the log variant is not viable at this scale.',
      },
      {
        q: 'What is the trade-off of token leasing to individual gateways?',
        options: ['Fewer store calls in exchange for slight overshoot of the limit', 'Exact accuracy in exchange for more latency', 'It removes the need for Redis entirely', 'It requires synchronised gateway clocks'],
        answer: 0,
        explain: 'Spending a batch of tokens locally cuts round trips about tenfold, but tokens held by one gateway cannot be used by others, causing small overshoot.',
      },
    ],
    diagram: {
      nodes: [
        { id: 'client', label: 'API client', kind: 'client' },
        { id: 'lb', label: 'Load balancer', kind: 'loadbalancer' },
        { id: 'gw', label: 'API gateway +\nlimit middleware', kind: 'apigateway' },
        { id: 'redis', label: 'Redis buckets\n(Lua scripts)', kind: 'redis' },
        { id: 'backend', label: 'Backend services', kind: 'microservice' },
        { id: 'config', label: 'Rules config', kind: 'postgres' },
        { id: 'kafka', label: 'Decision events', kind: 'kafka' },
        { id: 'metrics', label: 'Limit metrics', kind: 'timeseries' },
      ],
      edges: [
        { from: 'client', to: 'lb' },
        { from: 'lb', to: 'gw' },
        { from: 'gw', to: 'redis', label: 'check(key)' },
        { from: 'gw', to: 'backend', label: 'allowed' },
        { from: 'config', to: 'gw', label: 'push rules' },
        { from: 'gw', to: 'kafka', label: 'decisions' },
        { from: 'kafka', to: 'metrics' },
      ],
    },
    practice: ['distributed-rate-limiter'],
  },
];
