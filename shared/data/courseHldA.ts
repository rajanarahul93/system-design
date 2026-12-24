import type { ChapterSource } from '../types';

// Markdown code fence, kept out of the template literals so they need no escaping.
const F = '```';

export const hldChaptersA: ChapterSource[] = [
  // ───────────────────────────────────────────── Requirements and NFRs
  {
    slug: 'requirements-and-nfrs',
    title: 'Requirements and Non-Functional Requirements',
    subtitle: 'Turn a one-line prompt into a scoped problem with numbers you can design against.',
    level: 'L1',
    body: `## Why requirements come first

Every system design interview starts with a prompt that is deliberately vague: "Design a URL shortener", "Design a chat app". The interviewer is not hiding the answer; they are testing whether you can turn ambiguity into a problem small enough to solve in 45 minutes. Candidates who skip this step usually design something impressive for the wrong problem, then run out of time when the interviewer redirects them.

Spend the first five to eight minutes on requirements. The output should be a short list you can point back to for the rest of the session: what the system does, how well it must do it, and what you are explicitly not building.

## Functional requirements

**Functional requirements** describe behaviour: what a user or another system can do. They are usually verbs.

- A user can create a short link for a long URL.
- Visiting the short link redirects to the original URL.
- A user can optionally choose a custom alias.
- Links can expire.

Keep the list to three to five core features. Each one will need an API, a data model and a path through the architecture, so every extra feature costs you minutes. When the interviewer mentions something peripheral (analytics dashboards, admin tools), acknowledge it and park it: "I'll treat analytics as out of scope unless you want it; I'll leave a hook for it in the write path."

## Non-functional requirements

**Non-functional requirements (NFRs)** describe qualities: how fast, how available, how consistent, how durable, how secure. They drive almost every architectural decision, which is why they matter more than the feature list.

| NFR | Question to ask | Typical answer shape |
|---|---|---|
| Scale | How many users, requests, objects? | 100M DAU, 10k writes/s |
| Latency | What does "fast" mean, at which percentile? | p99 redirect under 50 ms |
| Availability | How much downtime is tolerable? | 99.99% (about 52 min/year) |
| Consistency | Can readers see stale data? For how long? | Eventual, within seconds |
| Durability | Can we ever lose data? | Never lose a created link |
| Read/write ratio | Is this read-heavy or write-heavy? | 100:1 reads to writes |

Two NFRs often conflict. Strong consistency across regions costs latency; very high availability during a network partition costs consistency. Stating the trade-off you are choosing is a strong signal.

## Clarifying questions that pay off

Good questions change the design. Bad questions just collect trivia. Prefer questions whose answer would push you down a different branch:

- **Who are the users and where are they?** Global users suggest multi-region and a CDN.
- **What is the read/write ratio?** Read-heavy systems lean on caches and replicas; write-heavy systems need partitioning and append-friendly storage.
- **How fresh must reads be?** If a user must see their own write immediately, you need read-your-writes, not just eventual consistency.
- **What is the size of each object?** A 500-byte record and a 50 MB video need completely different storage.
- **What happens on failure?** Is it better to show stale data or an error?

If the interviewer says "you decide", decide out loud and write it down. That is a perfectly good outcome.

## Turning vague prompts into numbers

Back-of-envelope numbers anchor everything else. You do not need precision; you need the right order of magnitude. A few constants are worth memorising: a day is about 86,400 seconds (round to 100k), a million requests per day is roughly 12 per second, and peak traffic is often two to three times the average.

### Worked example: a link shortener

Assume 100M new links per month and a 100:1 read/write ratio.

${F}
Writes: 100M / (30 * 86,400 s) ≈ 40 writes/s average, ~120/s peak
Reads:  40 * 100 = 4,000 reads/s average, ~12,000/s peak
Storage per link: ~500 bytes (URL, alias, owner, timestamps)
5 years of links: 100M * 12 * 5 = 6B links
Storage: 6B * 500 B = 3 TB (plus replicas and indexes, say 10 TB)
Short code space: base62, 7 chars = 62^7 ≈ 3.5 trillion codes
${F}

Each number now justifies a decision. 12k reads/s with a heavily skewed popularity distribution says a cache in front of the store will absorb most traffic. 3 TB fits comfortably in a sharded key-value store. 3.5 trillion codes against 6 billion links means collisions are rare enough that random generation plus a uniqueness check is fine.

### SLAs, SLOs and latency targets

An **SLA** is a contract with consequences (credits, penalties). An **SLO** is the internal target you engineer towards, usually stricter than the SLA. An **SLI** is the measurement itself, such as "fraction of redirects served in under 50 ms".

Always talk about percentiles, not averages. An average of 20 ms can hide a p99 of 2 seconds, and at 12k requests per second the p99 is 120 unhappy users every second. Latency budgets also compose: if a request crosses a gateway, a service and a database, each hop needs its own slice of the 50 ms budget.

Availability numbers are worth translating into downtime, because it makes the cost concrete:

| Target | Downtime per year | Downtime per month |
|---|---|---|
| 99.9% | ~8.8 hours | ~44 minutes |
| 99.99% | ~53 minutes | ~4.4 minutes |
| 99.999% | ~5 minutes | ~26 seconds |

Four nines usually implies automated failover and no single points of failure; five nines usually implies multi-region active-active, which is expensive. Ask whether the business really needs it.

## Scoping: what you will not build

Saying what is out of scope is as valuable as saying what is in scope. Typical exclusions: authentication details (assume a token), billing, internal admin tools, and machine-learning features. Write them in a short "Out of scope" list so that neither you nor the interviewer is surprised later.

## Common mistakes

- **Jumping to boxes.** Drawing a load balancer before knowing the traffic means you cannot justify it.
- **Too many features.** Ten features in the list means none of them gets designed properly.
- **Averages instead of percentiles.** Latency targets without a percentile are meaningless.
- **Numbers with no consequence.** Every estimate should change a decision; if it does not, skip it.
- **Ignoring the read/write ratio.** It is the single number that most shapes caching, replication and storage choices.
- **Silent assumptions.** If you assume eventual consistency, say so and say why it is acceptable.

## In the interview

Open with a structure, not a question dump: "Let me spend a few minutes on functional requirements, then non-functional ones, then some rough numbers." Ask two or three high-leverage questions, propose defaults for the rest, and confirm: "So we are optimising for a read-heavy, globally distributed service with p99 redirect latency under 50 ms and four nines of availability. Links must never be lost; slightly stale analytics is fine. Does that match what you had in mind?"

Keep the list visible on the board. When you later choose a cache, a database or a replication strategy, tie it back: "Because reads outnumber writes 100 to 1, I'm putting a cache in front of the store." That traceability from requirement to decision is what separates a structured answer from a tour of buzzwords.`,
    quiz: [
      {
        q: 'Which of these is a non-functional requirement?',
        options: ['Users can upload a profile photo', 'p99 feed load time under 200 ms', 'Users can follow other users', 'Admins can ban accounts'],
        answer: 1,
        explain: 'Latency targets describe a quality of the system, not a behaviour. The other options are features a user or admin can perform.',
      },
      {
        q: 'A service gets 50M writes per day and has a 20:1 read/write ratio. Roughly how many reads per second on average?',
        options: ['About 600', 'About 1,200', 'About 12,000', 'About 120,000'],
        answer: 2,
        explain: '50M per day is about 580 writes/s (50M / 86,400). Multiplying by 20 gives roughly 11,600, so about 12,000 reads/s.',
      },
      {
        q: 'Why are latency targets usually stated as percentiles such as p99?',
        options: ['Percentiles are cheaper to compute than averages', 'Averages are not allowed in SLAs', 'Percentiles only measure successful requests', 'Averages hide the slow tail that many users still experience'],
        answer: 3,
        explain: 'A low average can coexist with a very slow tail. At high request rates, even 1% slow requests means many unhappy users every second.',
      },
    ],
    diagram: {
      nodes: [
        { id: 'prompt', label: 'Vague prompt', kind: 'client' },
        { id: 'fr', label: 'Functional\nrequirements', kind: 'appserver' },
        { id: 'nfr', label: 'Non-functional\nrequirements', kind: 'monitoring' },
        { id: 'est', label: 'Estimates\n(QPS, storage)', kind: 'worker' },
        { id: 'scope', label: 'Scope and\nassumptions', kind: 'logging' },
        { id: 'design', label: 'Architecture', kind: 'microservice' },
      ],
      edges: [
        { from: 'prompt', to: 'fr', label: 'what it does' },
        { from: 'prompt', to: 'nfr', label: 'how well' },
        { from: 'nfr', to: 'est', label: 'numbers' },
        { from: 'fr', to: 'scope', label: 'trim' },
        { from: 'est', to: 'design', label: 'justifies' },
        { from: 'scope', to: 'design', label: 'bounds' },
      ],
    },
    practice: ['url-shortener', 'twitter', 'google-calendar'],
  },

  // ───────────────────────────────────────────── Choosing a database
  {
    slug: 'choosing-a-database',
    title: 'Choosing a Database',
    subtitle: 'Pick storage from access patterns, not brand names, and defend the trade-offs.',
    level: 'L2',
    body: `## Start from access patterns

"Which database would you use?" is one of the most common follow-ups in a design interview, and "Postgres, because I like it" is one of the weakest answers. The right question is: **how will this data be written and read?** Once you list the queries, the storage choice usually falls out.

For each core entity, write down:

- The **write pattern**: inserts only, updates in place, high-rate appends, bulk loads.
- The **read pattern**: lookup by key, range scan, multi-field filter, full-text search, aggregation over millions of rows.
- The **consistency need**: does a read have to see the latest write? Do several writes have to succeed or fail together?
- The **volume and growth**: gigabytes, terabytes, petabytes; per day or total.

## The main families

### Relational (Postgres, MySQL)

Tables with a schema, joins, secondary indexes and multi-row ACID transactions. Relational databases are the right default for business data with relationships and invariants: orders, payments, bookings, inventory. A single well-tuned primary handles tens of thousands of writes per second; read replicas scale reads. Beyond one machine you shard by a key, which makes cross-shard joins and transactions hard.

### Key-value (Redis, DynamoDB)

Get and put by key, sometimes with a sort key for range queries within a partition. Extremely predictable latency at almost any scale, because every request touches one partition. The price is that you must know your queries up front; there is no ad-hoc filtering. Ideal for sessions, carts, feature flags, URL mappings and caches.

### Wide-column (Cassandra, HBase)

Rows grouped by a partition key and sorted by clustering columns, stored as log-structured files. Writes are cheap appends, so these stores excel at very high write throughput: messages, activity logs, sensor readings. You model one table per query and accept denormalisation. Consistency is tunable per request.

### Document (MongoDB)

JSON-like documents with flexible schemas and secondary indexes. Good when each entity is read and written as a whole and its shape varies: product catalogues, user profiles, CMS content. Joins are limited, so deeply relational data fits poorly.

### Search engines (Elasticsearch, OpenSearch)

Inverted indexes for full-text search, fuzzy matching, faceting and relevance ranking. Almost never the source of truth; they are fed from a primary store and can be rebuilt.

### Object storage (S3, GCS)

Cheap, durable, effectively unlimited storage for blobs: images, video, backups, data-lake files. High per-request latency compared to a database, no in-place updates, but eleven nines of durability. Store the blob here and its metadata in a database.

### Time-series (InfluxDB, Prometheus, TimescaleDB)

Optimised for append-mostly data keyed by a series and a timestamp: metrics, prices, IoT readings. They compress aggressively, downsample old data and answer "average over the last hour by host" very quickly.

### OLAP / columnar (ClickHouse, BigQuery, Druid)

Column-oriented storage for analytical queries that scan and aggregate billions of rows. Terrible for single-row updates, excellent for dashboards and reports.

## Summary table

| Family | Best at | Weak at |
|---|---|---|
| Relational | Transactions, joins, constraints | Horizontal write scaling |
| Key-value | Lookups by key at any scale | Ad-hoc queries |
| Wide-column | Massive write throughput, time-ordered partitions | Joins, flexible queries |
| Document | Whole-entity reads, flexible schema | Cross-document transactions at scale |
| Search | Full-text, relevance, facets | Being a source of truth |
| Object storage | Large blobs, durability, cost | Low-latency small reads |
| Time-series | Metrics over time windows | General-purpose queries |
| OLAP | Aggregations over huge scans | Point updates |

## A decision checklist

1. **Do you need multi-row transactions or strong invariants?** Start with relational.
2. **Is every read a lookup by a known key?** A key-value store gives the best latency and scaling.
3. **Is the write rate very high and append-shaped?** Wide-column or time-series.
4. **Is the data large binary content?** Object storage, metadata elsewhere.
5. **Do users search free text or filter on many fields?** Add a search index fed from the primary.
6. **Is the query an aggregation over history?** Send events to an OLAP store.
7. **Can one machine hold it?** If the dataset is under a few terabytes and writes are modest, one relational primary with replicas is simpler than any distributed store.

Most real systems use several stores, each fed from one source of truth. That is called **polyglot persistence**, and it is normal, but every extra store adds a pipeline you must keep in sync.

## Worked examples

### Chat messages

A chat app stores 20 billion messages per day and reads them as "latest 50 messages in conversation X". That is about 230k writes per second, append-only, always read by conversation and time. A wide-column store with partition key conversation_id and clustering key message_id (time-ordered) fits exactly: one partition per conversation, newest-first scans, cheap appends. A relational database would need heavy sharding to keep up and gives you joins you do not use.

### Hotel bookings

A booking system handles perhaps 500 bookings per second at peak, but must never double-book a room. The core operation is "check availability and reserve atomically". That is a transaction across inventory and booking rows, so a relational database with row-level locking or a conditional update is the natural fit. Search over hotels by city, dates and amenities goes to a search index updated from the relational store.

### Video platform

Video files go to object storage behind a CDN. Video metadata (title, owner, status) goes to a relational or document store. View counts are high-rate increments, so they are buffered in a cache or stream and periodically flushed. Analytics on watch time go to an OLAP store.

## Common mistakes

- **Choosing by popularity.** "MongoDB because it scales" is not an argument; name the access pattern it serves.
- **NoSQL by default.** If the data is a few hundred gigabytes with relationships, a relational database is simpler and safer.
- **Using a search index as the source of truth.** Indexes can lag, drop documents and need rebuilding.
- **Storing blobs in the database.** Large binaries bloat backups and replication; use object storage.
- **Forgetting the sync cost.** Every secondary store needs a change-data-capture or dual-write path and a plan for drift.
- **Ignoring hot partitions.** A key-value store scales only if the partition key spreads load evenly.

## In the interview

Say the access pattern first, then the choice, then the trade-off: "Messages are written at about 200k per second and always read by conversation in time order, so I'd use a wide-column store partitioned by conversation_id. We lose cross-conversation queries, but we don't need them. Search over messages, if required, would go to a separate index." Mention what you would do if the requirements changed. Interviewers are less interested in the product name than in whether your reasoning connects the data shape to the storage engine.`,
    quiz: [
      {
        q: 'A payments ledger must debit one account and credit another atomically. Which store is the most natural default?',
        options: ['Relational database', 'Object storage', 'Search engine', 'Time-series database'],
        answer: 0,
        explain: 'Atomic multi-row updates with invariants are what relational databases with ACID transactions are built for.',
      },
      {
        q: 'Why is a search index such as Elasticsearch usually not the source of truth?',
        options: ['It cannot store JSON', 'It does not support sharding', 'It is fed asynchronously, can lag or drop documents, and is designed to be rebuilt', 'It only supports numeric fields'],
        answer: 2,
        explain: 'Search indexes are derived views. The primary store holds the authoritative copy, and the index can be rebuilt from it.',
      },
      {
        q: 'An app writes 300k sensor readings per second and queries averages per device over time windows. Best fit?',
        options: ['A single relational primary', 'A time-series or wide-column store partitioned by device', 'Object storage with one file per reading', 'A document store with joins'],
        answer: 1,
        explain: 'High-rate, append-shaped writes keyed by series and time match time-series or wide-column stores, which make appends cheap and time-range reads fast.',
      },
    ],
    diagram: {
      nodes: [
        { id: 'svc', label: 'Service', kind: 'appserver' },
        { id: 'pg', label: 'Relational\n(orders)', kind: 'postgres' },
        { id: 'kv', label: 'Key-value\n(sessions)', kind: 'dynamodb' },
        { id: 'wc', label: 'Wide-column\n(messages)', kind: 'cassandra' },
        { id: 'obj', label: 'Object storage\n(media)', kind: 'objectstorage' },
        { id: 'cdc', label: 'CDC stream', kind: 'kafka' },
        { id: 'es', label: 'Search index', kind: 'elasticsearch' },
        { id: 'olap', label: 'OLAP\n(analytics)', kind: 'olap' },
      ],
      edges: [
        { from: 'svc', to: 'pg', label: 'transactions' },
        { from: 'svc', to: 'kv', label: 'get/put' },
        { from: 'svc', to: 'wc', label: 'appends' },
        { from: 'svc', to: 'obj', label: 'blobs' },
        { from: 'pg', to: 'cdc', label: 'changes' },
        { from: 'cdc', to: 'es', label: 'index' },
        { from: 'cdc', to: 'olap', label: 'load' },
      ],
    },
    practice: ['whatsapp', 'hld-hotel-booking', 'youtube'],
  },

  // ───────────────────────────────────────────── Search and inverted indexes
  {
    slug: 'search-and-inverted-indexes',
    title: 'Search and Inverted Indexes',
    subtitle: 'How text becomes terms, terms become postings, and postings become ranked results.',
    level: 'L2',
    body: `## Why databases are bad at search

A query like "find posts containing wireless headphones" against a relational table becomes a LIKE '%wireless%' scan. A B-tree index cannot help with a pattern that starts with a wildcard, so the database reads every row. At a few thousand rows that is fine; at a billion it is not. It also gives no notion of relevance: a post that mentions headphones once ranks the same as a detailed review.

Search engines solve both problems with the same structure: the **inverted index**.

## Tokenisation and analysis

Before anything is indexed, text goes through an **analyser** that turns it into **terms**:

1. **Tokenise**: split on whitespace and punctuation. "Wireless, noise-cancelling headphones!" becomes wireless / noise / cancelling / headphones.
2. **Normalise**: lowercase, strip accents.
3. **Remove stop words** (optional): drop "the", "a", "of".
4. **Stem or lemmatise**: "headphones" becomes "headphon", "running" becomes "run", so different forms match.
5. **Synonyms** (optional): map "earbuds" to "headphones".

The same analyser must run on queries, otherwise a query for "Headphones" would not match the indexed "headphon". Different fields can use different analysers: product titles get stemming, SKU codes get none.

## The inverted index

A forward index maps a document to its words. An inverted index maps each **term** to a **postings list**: the sorted list of document ids that contain it, often with term frequency and positions.

${F}
headphon  -> [3, 8, 21, 40, 77]
wireless  -> [3, 9, 21, 77, 102]
cancel    -> [3, 21, 55]
${F}

A query for "wireless headphones" intersects the two lists: documents 3, 21 and 77. Because postings lists are sorted, intersection is a linear merge, and skip pointers make it faster still. Positions allow phrase queries ("noise cancelling" as adjacent words).

Postings lists compress very well: store gaps between ids instead of the ids themselves (3, 5, 13, 19, 37) and encode them with variable-length integers. A term that appears in millions of documents might take a few megabytes.

## Ranking: TF-IDF and BM25

Matching tells you which documents qualify; ranking tells you which to show first. The classic intuition has two parts:

- **Term frequency (TF)**: a document that mentions "headphones" five times is probably more about headphones than one that mentions it once.
- **Inverse document frequency (IDF)**: rare terms carry more signal. "the" appears everywhere and tells you nothing; "anc" (active noise cancelling) is rare and very specific.

TF-IDF multiplies the two. **BM25**, the default in most modern engines, refines it in two ways: term frequency saturates (the tenth mention adds far less than the second), and scores are normalised by document length so long documents do not win just by containing more words.

Real systems combine this text score with other signals: recency, popularity, the user's location, click-through rate, and sometimes a learned re-ranker over the top few hundred results.

### Worked example

Suppose the index holds 1,000,000 documents. "wireless" appears in 50,000 of them and "anc" in 500.

${F}
IDF(wireless) ≈ log(1,000,000 / 50,000) = log(20)   ≈ 3.0
IDF(anc)      ≈ log(1,000,000 / 500)    = log(2000) ≈ 7.6
${F}

A document mentioning "anc" once scores higher on that term than a document mentioning "wireless" twice. That matches intuition: the rare term is the one the user really cares about.

## The indexing pipeline

The primary database stays the source of truth. Search is a derived view fed asynchronously:

1. A write lands in the primary database.
2. **Change data capture (CDC)** reads the database log and publishes change events to a stream such as Kafka.
3. An **indexer** consumes events, joins in any extra data (seller name, category), runs the analyser and writes to the search cluster.
4. Deletes and updates are events too; the indexer must apply them in order per document.

This decouples write latency from indexing and lets you rebuild the index from scratch by replaying the stream or bulk-exporting the database. Avoid dual writes from the application (write to the database, then to the index), because a crash between the two leaves them permanently out of sync.

## Sharding: by document or by term

**Document-partitioned** (also called local index): each shard holds a subset of documents and a complete inverted index for them. A query is sent to every shard, each returns its top-k, and a coordinator merges. Writes touch one shard. This is what Elasticsearch and most engines do.

**Term-partitioned** (global index): each shard owns a range of terms and the full postings lists for them. A query touches only the shards owning its terms, but a single document write touches many shards, and very common terms create hot shards.

Document partitioning is the usual choice because writes are simple and load is even. The cost is scatter-gather: every query fans out, so tail latency depends on the slowest shard. Replicas of each shard spread query load.

## Near-real-time refresh

Engines buffer new documents in memory and periodically write them as an immutable **segment** that becomes searchable. The interval (often one second) is the **refresh interval**: a new document is invisible to search until the next refresh. Small segments are merged in the background. Shorter refresh means fresher results but more segments and more merge work; for bulk loads, refresh is often disabled entirely and re-enabled afterwards.

## Typeahead

Autocomplete has a stricter latency budget (often under 50 ms per keystroke) and a different shape: prefix matching on short strings, ranked by popularity. Common approaches:

- A **trie** or finite-state transducer of popular queries, each node storing the top-k completions.
- **Edge n-gram** indexing ("hea", "head", "headp") in the search engine.
- Precomputed top suggestions per prefix in a key-value cache, rebuilt offline from query logs.

Debounce on the client, cache aggressively, and keep the suggestion dataset small compared to the full corpus.

## Common mistakes

- **Making the index the source of truth.** It can lag or lose documents; keep the primary store authoritative.
- **Dual writes from the app.** Use CDC or an outbox so the index eventually matches the database.
- **Analyser mismatch.** Indexing with stemming and querying without it gives baffling misses.
- **Ignoring refresh lag.** A user who creates a listing and searches for it immediately may not find it; read the primary for "my items".
- **Too many shards.** Each query fans out to every shard; hundreds of tiny shards hurt tail latency.

## In the interview

Describe the flow end to end: "Writes go to Postgres. Debezium streams changes to Kafka, an indexer enriches and writes to an Elasticsearch cluster sharded by document id with two replicas. Queries scatter to all shards, each returns top 100 by BM25, the coordinator merges and a re-ranker applies popularity. New items are searchable within about a second." Then mention one trade-off you chose deliberately, such as document partitioning over term partitioning, and how you would handle typeahead separately.`,
    quiz: [
      {
        q: 'What does an inverted index map?',
        options: ['Document id to its full text', 'Term to the list of documents containing it', 'User id to their search history', 'Shard id to replica location'],
        answer: 1,
        explain: 'An inverted index maps each term to a postings list of documents (with optional frequencies and positions), which makes term lookups and intersections fast.',
      },
      {
        q: 'In a document-partitioned search cluster, what happens on a query?',
        options: ['Only the shard owning the first term is queried', 'The query is sent to the primary database instead', 'A random shard answers for all documents', 'Every shard is queried, returns its top-k, and a coordinator merges'],
        answer: 3,
        explain: 'Each shard has a complete local index for its documents, so a query must scatter to all shards and the results are gathered and merged.',
      },
      {
        q: 'A user creates a listing and immediately searches for it but does not find it. The most likely cause?',
        options: ['The index refresh interval has not elapsed yet', 'BM25 ignores new documents', 'Stop words removed the title', 'Term partitioning lost the document'],
        answer: 0,
        explain: 'New documents become searchable only after the next refresh writes a new segment. Show the user their own items from the primary store to hide this lag.',
      },
    ],
    diagram: {
      nodes: [
        { id: 'app', label: 'App service', kind: 'appserver' },
        { id: 'db', label: 'Primary DB', kind: 'postgres' },
        { id: 'cdc', label: 'CDC stream', kind: 'kafka' },
        { id: 'idx', label: 'Indexer\n(analyse, enrich)', kind: 'worker' },
        { id: 'es', label: 'Search shards', kind: 'elasticsearch' },
        { id: 'q', label: 'Query service', kind: 'search' },
        { id: 'ta', label: 'Typeahead cache', kind: 'redis' },
      ],
      edges: [
        { from: 'app', to: 'db', label: 'writes' },
        { from: 'db', to: 'cdc', label: 'changes' },
        { from: 'cdc', to: 'idx', label: 'events' },
        { from: 'idx', to: 'es', label: 'bulk index' },
        { from: 'q', to: 'es', label: 'scatter-gather' },
        { from: 'q', to: 'ta', label: 'prefixes' },
      ],
    },
    practice: ['facebook-marketplace', 'amazon', 'twitter'],
  },

  // ───────────────────────────────────────────── Time, clocks and ordering
  {
    slug: 'time-clocks-and-ordering',
    title: 'Time, Clocks and Ordering',
    subtitle: 'Why wall clocks lie, and the logical clocks and tokens that order events safely.',
    level: 'L3',
    body: `## Why time is hard in distributed systems

On a single machine, "which happened first?" is easy: read the clock. Across machines, every node has its own clock, and those clocks disagree. Quartz oscillators drift by tens of parts per million, which is a few seconds per day if left uncorrected. Virtual machines pause, garbage collectors stop the world, and a clock can jump backwards when it is corrected. Any design that compares timestamps from different machines to decide order is relying on something that is only approximately true.

## Clock skew and NTP

**Network Time Protocol (NTP)** keeps clocks close to a reference by exchanging messages with time servers and estimating network delay. In a well-run data centre, NTP keeps skew within a few milliseconds; across the public internet, tens of milliseconds is common, and a misconfigured node can be off by seconds or more.

Two clock types matter:

- **Wall clock (time-of-day)**: seconds since the epoch. NTP can step it forward or backward, and leap seconds complicate it further. Use it for display and coarse ordering only.
- **Monotonic clock**: only moves forward, has no meaningful absolute value, and is local to one machine. Use it to measure durations such as timeouts and latencies.

A classic bug is measuring elapsed time with the wall clock: if NTP steps the clock back by 200 ms in the middle, your request appears to have taken negative time.

## Last-write-wins and its hazards

Many replicated stores resolve concurrent writes with **last-write-wins (LWW)**: attach a timestamp to each write and keep the highest. It is simple, but with skewed clocks it silently loses data.

### Worked example

Node A's clock runs 80 ms fast. Two clients update the same key:

${F}
real time 10:00:00.000  client 1 -> node A  write x=1  stamped 10:00:00.080
real time 10:00:00.050  client 2 -> node B  write x=2  stamped 10:00:00.050
${F}

Client 2 wrote later in real time, but its timestamp is lower. Every replica keeps x=1, and client 2's write vanishes without any error. With 80 ms of skew, any two writes within 80 ms of each other can be ordered backwards. At 1,000 writes per second to a hot key, that is roughly 80 writes per second at risk.

LWW is acceptable when losing a concurrent write is harmless (a "last seen" timestamp, a cache entry). It is dangerous for counters, carts or anything where both writes carry meaning.

## Lamport clocks

A **Lamport clock** is a single counter per node that captures causality without physical time:

1. Before each local event, increment the counter.
2. Attach the counter to every message sent.
3. On receiving a message, set the counter to max(local, received) + 1.

If event a causally happened before event b, then L(a) < L(b). The reverse is not guaranteed: L(a) < L(b) does not mean a caused b; they may be concurrent. Ties are broken by node id to get a **total order** that every node agrees on, which is useful for things like ordering operations in a replicated log. Lamport clocks are tiny (one integer) but cannot detect concurrency.

## Vector clocks

A **vector clock** keeps one counter per node. Each node increments its own entry on a local event and merges by taking the element-wise maximum on receipt.

${F}
A: [A:2, B:0]   B: [A:1, B:1]
${F}

Comparing two vectors gives three outcomes: one dominates the other (it happened after), or neither dominates (they are **concurrent**). Concurrency is exactly what you need to detect conflicts: a key-value store can keep both versions as siblings and let the application or a CRDT merge them, instead of silently dropping one as LWW would.

The cost is size: one entry per node that has written the key. Systems bound this by using per-replica rather than per-client entries and pruning old ones.

## Hybrid logical clocks

**Hybrid logical clocks (HLC)** combine a physical timestamp with a logical counter. The physical part stays close to wall time, so timestamps are meaningful to humans and usable for "read as of time T". The logical part breaks ties and preserves causality when physical clocks are equal or slightly behind. HLCs fit in a 64-bit value, never go backwards, and are used by several distributed SQL databases for transaction ordering and snapshot reads. They still assume bounded skew; if a node's clock is wildly off, the system must reject it.

## Fencing tokens

Leases and distributed locks often rely on time: "you hold the lock for 10 seconds". But a client can pause (a long GC, a VM migration) past its lease, wake up, and keep writing while another client now holds the lock. Two writers corrupt the data.

A **fencing token** fixes this. The lock service hands out a monotonically increasing number with each grant. The client sends the token with every write, and the storage layer rejects any write carrying a token lower than one it has already seen.

${F}
client 1 gets lock, token 33 -> pauses
lease expires; client 2 gets lock, token 34 -> writes with 34
client 1 wakes, writes with 33 -> storage rejects (33 < 34)
${F}

Safety now depends on a counter, not on anyone's clock.

## Ordering in Kafka partitions

Kafka guarantees order **within a partition**, not across a topic. Messages with the same key go to the same partition, so all events for order 123 are seen in sequence by one consumer. Across partitions there is no global order, and you should not try to reconstruct one from producer timestamps.

Caveats worth knowing: with retries and more than one in-flight request, a producer could reorder messages unless idempotence is enabled. Increasing the partition count changes the key-to-partition mapping, so ordering for a key can break across the change. A consumer that processes messages from one partition in parallel threads also loses order.

## Common mistakes

- **Comparing wall-clock timestamps across machines** to decide which write wins.
- **Measuring timeouts with the wall clock** instead of a monotonic clock.
- **Trusting a lease without fencing.** A paused process will eventually write after its lease expires.
- **Expecting global order from Kafka.** Only per-partition order exists; pick the key carefully.
- **Using LWW for data where both concurrent writes matter**, such as carts or counters.

## In the interview

When ordering matters, say so explicitly and name the mechanism: "I won't rely on wall clocks to order writes. Events for one order are keyed by order_id so they land in one Kafka partition and stay ordered. The inventory lock uses a lease plus a fencing token checked by the database. For the multi-leader replicated profile store, I'll use vector clocks to detect concurrent edits and merge them rather than last-write-wins." Mentioning the failure you are guarding against (clock skew, GC pauses, partition reassignment) shows you understand why the mechanism exists, not just its name.`,
    quiz: [
      {
        q: 'Which clock should you use to measure a request timeout on one machine?',
        options: ['Wall clock from the database', 'Lamport clock', 'Monotonic clock', 'Vector clock'],
        answer: 2,
        explain: 'Monotonic clocks never jump backwards when NTP adjusts time, so they are the right tool for measuring durations on a single machine.',
      },
      {
        q: 'What can vector clocks detect that Lamport clocks cannot?',
        options: ['That two events are concurrent', 'The exact wall time of an event', 'Network latency between nodes', 'Which node has the fastest clock'],
        answer: 0,
        explain: 'Comparing vector clocks shows whether one event happened before the other or neither did. Lamport timestamps impose an order even on concurrent events.',
      },
      {
        q: 'A lock holder pauses past its lease and then writes. What prevents corruption?',
        options: ['Shorter NTP sync intervals', 'Last-write-wins on the storage layer', 'Adding more Kafka partitions', 'A fencing token that storage checks on every write'],
        answer: 3,
        explain: 'The lock service issues increasing tokens; storage rejects writes with a token lower than the highest seen, so the stale holder is fenced off regardless of clocks.',
      },
    ],
    diagram: {
      nodes: [
        { id: 'c1', label: 'Client 1\n(paused)', kind: 'client' },
        { id: 'c2', label: 'Client 2', kind: 'client' },
        { id: 'lock', label: 'Lock service\n(tokens 33, 34)', kind: 'auth' },
        { id: 'prod', label: 'Producer\n(key=order_id)', kind: 'microservice' },
        { id: 'kafka', label: 'Kafka partition\n(ordered)', kind: 'kafka' },
        { id: 'cons', label: 'Consumer', kind: 'worker' },
        { id: 'store', label: 'Storage\n(rejects old token)', kind: 'postgres' },
      ],
      edges: [
        { from: 'c1', to: 'lock', label: 'token 33' },
        { from: 'c2', to: 'lock', label: 'token 34' },
        { from: 'c2', to: 'prod', label: 'events' },
        { from: 'prod', to: 'kafka', label: 'same key' },
        { from: 'kafka', to: 'cons', label: 'in order' },
        { from: 'cons', to: 'store', label: 'write + token' },
      ],
    },
    practice: ['distributed-key-value-store', 'distributed-log-kafka', 'collaborative-document-system'],
  },
];
