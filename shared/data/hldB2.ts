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

export const hldB2: Problem[] = [
  // ───────────────────────────────────────────── Distributed log (Kafka)
  {
    slug: 'distributed-log-kafka',
    kind: 'HLD',
    title: 'Design a Distributed Stream Processing System like Kafka',
    difficulty: 'Hard',
    tags: ['message-queues', 'replication', 'partitioning', 'consistency', 'storage'],
    companies: ['Amazon', 'Microsoft', 'Wise', 'Confluent'],
    summary: 'Design a partitioned, replicated, append-only commit log with consumer groups that sustains 10 GB/s ingest and replay.',
    statement: `## Design a Distributed Stream Processing System like Kafka

Build the platform that every team in the company uses to move events between services: producers append records to named **topics**, and any number of independent **consumer groups** read them, in order, at their own pace, and can **replay** from an older offset.

**Scale to design for**
- 5,000 topics, 200,000 partitions across the cluster
- Ingest **10 GB/s** average (≈ 10M records/s of 1 KB), 3x peak during business hours
- Fan-out: each record is read by **5 consumer groups** on average → 50 GB/s egress
- Retention: 7 days by default, some topics compacted (keep latest value per key) forever
- p99 produce latency **< 10 ms** with acks=all inside one region

**What the interviewer wants to see**
- The storage model: why an append-only, segmented log on local disk is fast (sequential I/O, page cache, zero-copy)
- Partitioning and ordering guarantees (ordered per partition, not per topic)
- Replication with leader/follower, in-sync replica set (ISR), high-watermark, and what happens on leader failure
- Consumer groups, offset commits, rebalancing, and delivery semantics (at-most / at-least / exactly-once)
- Cluster metadata and controller (ZooKeeper vs a Raft-based controller quorum)

**Out of scope:** a full SQL stream processor (Flink/ksqlDB) — mention how one plugs in; schema registry internals; cross-region mirroring beyond a short discussion.`,
    functional: [
      'Create/delete topics with N partitions, replication factor and retention or compaction policy',
      'Producers append records (key, value, headers, timestamp) to a topic; key chooses the partition',
      'Consumers read sequentially from a partition starting at any offset (earliest, latest, timestamp, explicit)',
      'Consumer groups: each partition is assigned to exactly one member of a group; groups are independent',
      'Commit and fetch consumer offsets so a restarted consumer resumes where it left off',
      'Time-based and size-based retention; log compaction keeps the latest record per key',
      'Idempotent producers and transactions for exactly-once read-process-write pipelines',
      'Admin APIs: partition reassignment, add brokers, describe lag per group',
    ],
    nonFunctional: [
      'Throughput: 10 GB/s average ingest, 30 GB/s peak; 50 GB/s consumer egress',
      'p99 produce latency < 10 ms (acks=all, same region); end-to-end p99 < 50 ms',
      'Durability: no acknowledged record lost with RF=3, min.insync.replicas=2 and a single broker or AZ failure',
      'Availability 99.95% per partition; leader failover < 5 s',
      'Ordering guaranteed within a partition; no ordering across partitions',
      'Horizontal scale to 1,000+ brokers and 200k+ partitions without a metadata bottleneck',
    ],
    clarifyingQuestions: [
      { q: 'Is ordering required globally or per key?', a: 'Per key is enough. Records with the same key go to the same partition and are strictly ordered there; there is no global order.' },
      { q: 'What delivery semantics do consumers need?', a: 'At-least-once by default; payment pipelines need exactly-once processing via idempotent producers plus transactions.' },
      { q: 'How long is data retained and can consumers replay?', a: '7 days default (configurable per topic); compacted topics keep the latest value per key forever. Replay from any retained offset is a core feature.' },
      { q: 'What is the record size distribution?', a: 'Median 1 KB, p99 100 KB, hard max 1 MB. Large blobs go to object storage and we pass a pointer.' },
      { q: 'Single region or multi-region?', a: 'Each cluster lives in one region across 3 AZs. Cross-region replication is async mirroring (MirrorMaker-style) and is a follow-up.' },
      { q: 'Do we need to push to consumers?', a: 'No, consumers pull. Pull lets slow consumers fall behind without the broker buffering for them, and enables batching.' },
    ],
    hints: [
      'Think about what data structure gives you both high write throughput and cheap replay. What is the cheapest thing a disk can do?',
      'A single log does not scale. How do you split a topic so that many machines share the load, and what ordering do you give up?',
      'Each partition has one leader that takes writes. How do followers stay in sync, and when is a record safe to acknowledge?',
      'Introduce the in-sync replica set (ISR) and the high-watermark: consumers only see records replicated to all ISR members.',
      'Consumer groups: one partition per consumer within a group; offsets are stored in an internal compacted topic (__consumer_offsets). What triggers a rebalance?',
      'Metadata (which broker leads which partition) lives in a controller quorum using Raft (KRaft). Exactly-once = idempotent producer (producer id + sequence number) + transactional markers + read_committed consumers.',
    ],
    sections: sections(
      `
- **Core:** topics → partitions → append-only log; produce, fetch by offset, consumer groups, offset commit.
- **Retention:** delete by time/size, or **log compaction** by key.
- **Semantics:** per-partition ordering; at-least-once default; exactly-once via idempotent producer + transactions.
- **Ops:** add brokers, reassign partitions, monitor consumer lag.
- **Out of scope:** stream SQL engine, schema registry internals, multi-region active-active.
- **Key NFRs:** 10 GB/s ingest, p99 produce < 10 ms, durable with RF=3, leader failover < 5 s.
`,
      `
~~~
Ingest avg          = 10 GB/s
Per day             = 10 GB/s × 86,400 s ≈ 864 TB/day
7-day retention     = 864 TB × 7 ≈ 6 PB logical
× RF 3              = ~18 PB raw disk
~~~

With compression (lz4/zstd, ~3x on JSON) → **~6 PB raw on disk**.

**Brokers:** a broker with 12 × 16 TB HDD (or 8 × 8 TB NVMe) ≈ 150 TB usable at 70% fill → 6 PB / 150 TB ≈ **40-50 brokers for storage**. Network is the tighter limit (see traffic) so we end up with ~**300 brokers**.

**Page cache:** consumers mostly read the tail (last few minutes). 5 min × 10 GB/s = 3 TB of hot data → 300 brokers × 64 GB page cache = 19 TB, so tail reads are served from memory.

**Partitions:** 200k partitions × 3 replicas = 600k replicas / 300 brokers ≈ **2,000 replicas per broker** — within limits for KRaft (ZooKeeper-based clusters struggled past ~200k partitions total).
`,
      `
~~~
Produce: 10M records/s (1 KB) ≈ 10 GB/s, peak 30 GB/s
Replication: each byte copied to 2 followers → +20 GB/s inter-broker
Consume: 5 groups × 10 GB/s = 50 GB/s egress
Total NIC traffic ≈ 10 in + 20 repl + 50 out ≈ 80 GB/s ≈ 640 Gbps
~~~

A broker with a 25 Gbps NIC can comfortably push ~2 GB/s → 80 GB/s / 2 GB/s ≈ **40 brokers at average, ~120 at peak**; with 50% headroom and AZ failure tolerance we plan **~300 brokers**.

**Requests:** producers batch (linger.ms=5, batch.size=64 KB) → 10 GB/s / 64 KB ≈ **160k produce requests/s** cluster-wide, i.e. ~500/s per broker — batching is what makes 10M records/s cheap.

**Consumer fetch:** long-poll fetch (fetch.min.bytes=1 MB, fetch.max.wait.ms=500) keeps fetch request rate similar to produce.
`,
      `
Binary protocol over TCP (length-prefixed request/response, pipelined, versioned) — HTTP is too expensive per record. Logical API:

~~~
Produce(topic, partition, records[], acks=0|1|all, producerId, epoch, baseSequence)
  → { baseOffset, logAppendTime } | NOT_LEADER | NOT_ENOUGH_REPLICAS | OUT_OF_ORDER_SEQUENCE

Fetch(replicaId=-1, [{topic, partition, fetchOffset, maxBytes}], isolation=read_uncommitted|read_committed)
  → { records[], highWatermark, lastStableOffset }

ListOffsets(topic, partition, timestamp | EARLIEST | LATEST) → offset
Metadata(topics[]) → brokers[], partitions[{id, leader, replicas, isr}]

JoinGroup / SyncGroup / Heartbeat / LeaveGroup   (group coordinator)
OffsetCommit(group, [{topic, partition, offset, metadata}])
OffsetFetch(group, partitions[])

InitProducerId(transactionalId) → {producerId, epoch}
AddPartitionsToTxn / EndTxn(COMMIT|ABORT)

Admin: CreateTopics(name, partitions, rf, configs), DeleteTopics, AlterPartitionReassignments
~~~

Clients cache metadata and route produce/fetch **directly to the partition leader**; a NOT_LEADER error triggers a metadata refresh.
`,
      `
| Data | Store | Why |
|---|---|---|
| Records | **Local append-only segment files** on each broker | Sequential writes, OS page cache, sendfile() zero-copy to consumers |
| Index | Sparse offset index + time index (mmap) per segment | Binary search to locate an offset in O(log n) without loading the log |
| Cluster metadata | **KRaft controller quorum** (Raft log, 3-5 nodes) | Strongly consistent leader/ISR changes; replaces ZooKeeper |
| Consumer offsets | Internal compacted topic **__consumer_offsets** | Reuses the log itself; compaction keeps the latest offset per (group, partition) |
| Cold tiers (optional) | **S3 tiered storage** | Keep 7 days hot locally, months in S3 at 1/5 the cost |

A general-purpose database would be the wrong choice: we need sequential append at disk bandwidth, not random-access updates.
`,
      `
**On-disk layout per partition replica:**

~~~
/data/orders-7/
  00000000000000000000.log        # segment: batches of records
  00000000000000000000.index      # sparse: relativeOffset → file position (every 4 KB)
  00000000000000000000.timeindex  # timestamp → offset
  00000000000005242880.log        # next segment starts at base offset 5,242,880
  leader-epoch-checkpoint         # epoch → start offset (for truncation after failover)
~~~

**Record batch format:** baseOffset (int64), batchLength, partitionLeaderEpoch, magic, crc32c, attributes (compression, transactional, control), lastOffsetDelta, firstTimestamp, maxTimestamp, **producerId, producerEpoch, baseSequence**, records[] (varint-encoded key, value, headers).

**Metadata log (KRaft):** TopicRecord(name, topicId), PartitionRecord(topicId, partition, replicas[], isr[], leader, leaderEpoch), BrokerRegistration(id, rack, endpoints).

**Consumer offsets:** key = (group, topic, partition) → value = (offset, leaderEpoch, metadata, commitTimestamp).

Segments roll every 1 GB or 1 hour; retention deletes whole segments, so deletion is O(1) per segment.
`,
      `
**Components**
- **Brokers** (stateless compute + local disks): host partition replicas; act as leader for some, follower for others.
- **Controller quorum** (KRaft, 3 or 5 nodes): owns metadata, elects partition leaders, tracks broker liveness via heartbeats.
- **Group coordinator** (a broker chosen by hash(group) → partition of __consumer_offsets): manages membership, assignments, and offsets.
- **Transaction coordinator**: similar, keyed by transactionalId, writes to __transaction_state.

**Write path:** Producer → partitioner (murmur2(key) % partitions, or sticky for null keys) → leader broker → append to page cache → followers pull via Fetch → when all ISR replicas have it, **high-watermark** advances → ack (acks=all).

**Read path:** Consumer → Fetch to leader (or closest follower via rack-aware fetch) → broker uses **sendfile()** from page cache straight to socket → consumer processes and commits offset.

**Stream processing:** Flink / Kafka Streams run as clients: consume, keep local state (RocksDB) backed by changelog topics, produce results — exactly-once via transactions.

Monitoring: per-partition under-replicated count, ISR shrink rate, consumer lag (Burrow / Prometheus).
`,
      `
- **OS page cache is the cache.** Brokers do not keep an application-level cache; recently written segments stay in memory, so tail consumers get memory-speed reads and producers never wait for fsync.
- **Zero-copy (sendfile)** transfers bytes from page cache to NIC without copying into user space.
- **Lagging consumers** reading old data cause disk reads that evict the hot tail → mitigate by serving catch-up reads from **followers** or from **tiered storage (S3)**, and by throttling replay bandwidth with quotas.
- **Client metadata cache:** producers/consumers cache partition → leader mapping and refresh on error or every 5 minutes.
- **Consumer side:** processing services cache lookups locally; Kafka Streams keeps state in RocksDB with a changelog topic for recovery.
`,
      `
- There is **no load balancer in the data path**: clients connect directly to partition leaders. Load balancing is achieved by **spreading partition leadership evenly** across brokers.
- Controller assigns replicas rack-aware (one per AZ) and runs **preferred leader election** periodically so leaders do not pile up on one broker after failovers.
- **Cruise Control**-style rebalancer moves replicas based on disk, network-in, network-out and CPU goals, with throttled replication to avoid saturating links.
- **Quotas** per client-id (produce bytes/s, fetch bytes/s, request %) stop one noisy tenant from starving others.
- Bootstrap servers behind DNS / an L4 load balancer only for the initial metadata request.
- Within a consumer group, partitions are assigned by range / round-robin / **cooperative sticky** assignor, which minimizes partition movement on rebalance.
`,
      `
This system **is** the message queue, so this section is about its queue semantics:

- **Pull model:** consumers fetch batches; broker does not track per-message state, only per-group committed offsets → millions of messages/s per broker.
- **Consumer groups:** within a group each partition → one consumer (parallelism = partition count); different groups each get every record (pub/sub).
- **Delivery semantics:**
  - at-most-once: commit offset before processing
  - at-least-once: process, then commit (default)
  - exactly-once: **idempotent producer** (producerId + sequence number per partition, broker rejects duplicates) + **transactions** (atomic writes to several partitions plus offset commit; consumers use isolation.level=read_committed and skip aborted batches using the lastStableOffset)
- **Rebalancing:** triggered by join/leave/session timeout (heartbeat, session.timeout.ms=45s). Incremental cooperative rebalancing avoids stop-the-world.
- **Dead letter topic** pattern for poison messages lives in the client, not the broker.
`,
      `
- **Topic → partitions** is the sharding unit. Partition = hash(key) % N (murmur2). Choose N for target throughput: if one partition handles ~10 MB/s and a consumer ~5 MB/s, a 100 MB/s topic needs ≥ 20 partitions.
- **Partitions → brokers:** controller places replicas round-robin, rack-aware, balancing replica count and leader count.
- **Increasing partitions** breaks key → partition mapping (ordering for existing keys) → advise over-provisioning up front, or create a new topic and migrate.
- **Hot partition:** a skewed key (one huge tenant) overloads one leader → salt the key (tenant#0..#7) when per-key order is not needed, or give the tenant its own topic.
- **Metadata scale:** KRaft keeps metadata as an event log replicated to all brokers, so 1M+ partitions are possible, versus ~200k with ZooKeeper.
`,
      `
- **Leader-follower per partition**, RF=3, one replica per AZ.
- Followers issue Fetch requests to the leader (pull replication) — same code path as consumers, batched, cheap.
- **ISR (in-sync replicas):** followers within replica.lag.time.max.ms (30 s) of the leader. A follower that falls behind is removed from the ISR; when it catches up it rejoins.
- **High-watermark (HW):** highest offset replicated to all ISR members; only offsets < HW are visible to consumers, so a consumer never reads a record that could be lost.
- **acks=all + min.insync.replicas=2:** produce succeeds only if at least 2 replicas have the record → survives one broker loss without data loss. If ISR shrinks to 1, produce fails with NOT_ENOUGH_REPLICAS (choose availability vs durability).
- **Leader epoch:** on failover a new leader bumps the epoch; old leaders that come back **truncate** their log to the epoch boundary, preventing divergent logs.
- **Unclean leader election** (allow out-of-sync replica to become leader) is disabled by default: trades availability for no data loss.
- Cross-region: async mirroring (MirrorMaker 2 / Cluster Linking) with offset translation.
`,
      `
A CDN does not fit the data path: records are tiny, ordered, ephemeral and consumed by back-end services, not users.

Where edge-like ideas do apply:
- **Rack-aware / follower fetching:** consumers read from the replica in their own AZ, cutting cross-AZ transfer cost (often the largest bill line at 50 GB/s egress).
- **Regional clusters + mirroring:** producers write to the local regional cluster; aggregate clusters mirror topics for global analytics — like edge collection points feeding an origin.
- **Edge ingestion gateways** (REST proxy) for mobile/IoT clients that cannot hold a TCP connection to brokers; they batch and forward.
- Static assets (admin UI, client binaries) can be served from a CDN, but that is incidental.
`,
      `
- **Per-partition linearizable order:** a single leader assigns offsets; all replicas store the same sequence (enforced by leader epochs and truncation).
- **Committed = replicated to ISR**: consumers only see records below the high-watermark, so what they read is durable.
- **Producer retries** could duplicate records → idempotent producer (enable.idempotence=true) dedupes by (producerId, partition, sequence).
- **Transactions** give atomic multi-partition writes; read_committed consumers see either all or none of a transaction.
- **Across partitions** there is no ordering; consumers needing cross-partition order must use event timestamps and watermarks in the stream processor.
- **Metadata** is strongly consistent (Raft); clients may see stale metadata briefly and get NOT_LEADER, then refresh.
- **Trade-off knob:** acks=1 gives lower latency but can lose the last few ms of writes on leader crash.
`,
      `
- 3 AZs, RF=3, rack-aware placement → losing a whole AZ leaves 2 replicas per partition, and min.insync.replicas=2 keeps writes going.
- **Leader failover:** controller detects missed broker heartbeats (~6-9 s), picks a new leader from the ISR, publishes metadata; clients refresh → typical unavailability per partition < 5 s.
- **Controller quorum** of 3 or 5 nodes tolerates 1 or 2 failures; a new active controller is elected via Raft in < 1 s.
- **Rolling upgrades:** controlled shutdown moves leadership away before a broker restarts → zero produce errors.
- Availability vs durability choice per topic: logs/metrics topics may allow unclean election (prefer availability); payment topics never (prefer durability).
`,
      `
| Failure | Handling |
|---|---|
| Broker crash | Leaders on it fail over to ISR followers; when it returns it truncates to leader epoch and catches up |
| Disk failure (JBOD) | Only partitions on that disk go offline; controller re-replicates elsewhere |
| Slow follower | Dropped from ISR after 30 s so it does not block acks=all |
| Network partition isolating a leader | It can no longer reach ISR → produce with acks=all fails; controller fences it with a new leader epoch |
| Consumer crash | Session timeout → rebalance; new owner resumes from last committed offset (at-least-once replays a few records) |
| Producer crash mid-transaction | Transaction coordinator aborts after transaction.timeout.ms; new instance with same transactionalId bumps epoch and fences the zombie |
| Controller loss | Raft elects a new controller from the quorum |

Data corruption is detected by **CRC32C per batch**; replicas re-fetch from the leader.
`,
      `
- **Scale writes:** add partitions and brokers; throughput scales roughly linearly with partitions until NIC limits.
- **Scale reads:** add consumers up to the partition count per group; add more groups freely (they only add egress).
- **Add brokers:** new brokers are empty → run a throttled reassignment (e.g. 100 MB/s per broker) to move replicas onto them.
- **Tiered storage:** offload closed segments to S3, keep only hours locally → brokers become lighter, retention becomes cheap, and adding brokers needs less data movement.
- **Multi-cluster:** at some size (blast radius, upgrades) split by domain into several clusters, connected by mirroring.
- 10x growth (100 GB/s): ~3,000 brokers is unwieldy → split into ~5 clusters per domain plus tiered storage.
`,
      `
- **Network egress** (50 GB/s consumer reads + 20 GB/s replication) is the first limit, not disk → follower fetching, compression (zstd), and fewer redundant consumer groups.
- **Partition count:** too many partitions raises open file handles, memory per partition, and leader-election time on broker failure → keep < 4k replicas/broker.
- **Consumer rebalances** stop processing → cooperative sticky assignor and static group membership (group.instance.id).
- **Catch-up consumers** evict page cache → serve them from followers/tiered storage, use fetch quotas.
- **Hot partitions** from skewed keys → key salting or dedicated topics.
- **fsync:** we rely on replication rather than fsync per write for durability; forcing fsync would cut throughput by 10x.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Delivery to consumers | Push (broker tracks each message) | **Pull** (consumer tracks offset) | Pull: batching, backpressure, replay |
| Durability | fsync every write | **Replication to ISR** + page cache | Replication: 10x throughput, survives node loss |
| Metadata | ZooKeeper | **KRaft (Raft in brokers)** | KRaft: one system, faster failover, more partitions |
| Ordering | Global per topic | **Per partition** | Per partition: enables horizontal scale |
| Leader election | Unclean (available) | **Clean (ISR only)** | Clean for important data; per-topic knob |
| acks | 1 (fast) | **all** (durable) | all + min.insync=2 for critical topics |
| Storage | All local | **Local hot + S3 tiered** | Tiered for long retention |

Kafka vs a queue like RabbitMQ: Kafka keeps data after consumption (replayable, many groups) but has no per-message acks or routing; RabbitMQ is better for task queues with per-message ack, priorities and complex routing.
`,
    ),
    reference: {
      nodes: [
        { id: 'producer', label: 'Producer clients (services)', kind: 'client' },
        { id: 'bootstrap', label: 'Bootstrap DNS / L4 LB', kind: 'loadbalancer' },
        { id: 'broker', label: 'Broker fleet (partition leaders + followers)', kind: 'kafka' },
        { id: 'disk', label: 'Segment log files (local disk)', kind: 'filestorage' },
        { id: 'controller', label: 'KRaft controller quorum', kind: 'microservice' },
        { id: 'coord', label: 'Group coordinator (__consumer_offsets)', kind: 'microservice' },
        { id: 'tier', label: 'Tiered storage (S3 segments)', kind: 's3' },
        { id: 'consumer', label: 'Consumer groups', kind: 'worker' },
        { id: 'stream', label: 'Stream processor (Flink / Kafka Streams)', kind: 'worker' },
        { id: 'mon', label: 'Lag and ISR monitoring', kind: 'monitoring' },
      ],
      edges: [
        { from: 'producer', to: 'bootstrap', label: 'metadata' },
        { from: 'producer', to: 'broker', label: 'produce to leader' },
        { from: 'broker', to: 'disk', label: 'append segment' },
        { from: 'broker', to: 'broker', label: 'follower fetch (ISR)' },
        { from: 'controller', to: 'broker', label: 'leader/ISR metadata' },
        { from: 'consumer', to: 'coord', label: 'join group, commit offset' },
        { from: 'consumer', to: 'broker', label: 'fetch by offset' },
        { from: 'broker', to: 'tier', label: 'offload closed segments' },
        { from: 'stream', to: 'broker', label: 'consume + transactional produce' },
        { from: 'mon', to: 'broker', label: 'scrape metrics' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['topic', 'partition', 'offset', 'retention', 'replay', 'consumer group', 'compaction'] },
      { dimension: 'API design', keywords: ['produce', 'fetch', 'acks', 'offsetcommit', 'metadata', 'listoffsets'] },
      { dimension: 'Database design', keywords: ['segment', 'append-only', 'index', 'page cache', 'sendfile', '__consumer_offsets'] },
      { dimension: 'Scalability', keywords: ['partition', 'hash(key)', 'brokers', 'tiered storage', 'quotas', 'reassignment'] },
      { dimension: 'Fault tolerance', keywords: ['isr', 'high-watermark', 'leader epoch', 'min.insync.replicas', 'failover', 'truncate'] },
      { dimension: 'Concurrency', keywords: ['idempotent producer', 'sequence', 'transactions', 'read_committed', 'rebalance', 'fence'] },
      { dimension: 'Trade-offs', keywords: ['pull', 'push', 'kraft', 'zookeeper', 'unclean', 'acks=1', 'fsync'] },
    ],
    followUps: [
      'A consumer group is 6 hours behind and catching up is evicting the page cache for everyone. What do you do?',
      'Walk through exactly what happens, step by step, when the leader of a partition crashes mid-write with acks=all.',
      'How does the idempotent producer detect a duplicate, and what state does the broker keep for it?',
      'A team asks to increase partitions from 12 to 48 on a keyed topic. What breaks?',
      'How do you design cross-region disaster recovery, and how do consumer offsets translate between clusters?',
      'Why does Kafka not fsync every write, and when would you force it?',
      'How would you implement a delayed-delivery or per-message TTL feature on top of a log?',
    ],
    whatIf: [
      'One AZ goes down and min.insync.replicas=2 can no longer be met for partitions that had two replicas in that AZ.',
      'A single tenant key produces 40% of a topic’s traffic and its partition leader is at 100% NIC.',
      'The controller quorum loses 2 of 3 nodes.',
      'Retention must change from 7 days to 1 year for an audit topic of 2 GB/s.',
      'A buggy producer writes corrupted (bad CRC) batches.',
    ],
    next: ['distributed-queue-rabbitmq', 'distributed-key-value-store'],
  },
  // ───────────────────────────────────────────── Key-Value Store
  {
    slug: 'distributed-key-value-store',
    kind: 'HLD',
    title: 'Design a Key-Value Store',
    difficulty: 'Hard',
    tags: ['consistent-hashing', 'replication', 'consistency', 'storage', 'availability'],
    companies: ['Apple', 'Google', 'Canva', 'Avalara', 'Rubrik', 'OpenDoor'],
    summary: 'Design a Dynamo-style distributed KV store with consistent hashing, tunable quorums, and LSM-tree storage at 1M ops/s.',
    statement: `## Design a Distributed Key-Value Store

Design a horizontally scalable key-value store (think **Amazon Dynamo / DynamoDB, Cassandra, Riak**) that other teams use as their primary datastore for sessions, carts, user profiles and feature flags.

**API surface:** get(key), put(key, value), delete(key), with optional conditional put. Keys up to 256 B, values up to 400 KB (typical 1 KB).

**Scale to design for**
- **100 TB** of data (before replication), growing 50% a year
- **1M operations/s** (70% reads, 30% writes), with 3x peak
- p99 latency **< 10 ms** for get and put inside a region
- **Always writable:** a shopping cart write must succeed even during node or AZ failures

**What the interviewer wants to see**
- Data partitioning with **consistent hashing and virtual nodes**
- Replication with a tunable quorum **N / R / W** and what R + W > N buys you
- Handling failures: **sloppy quorum, hinted handoff, read repair, Merkle-tree anti-entropy**, gossip membership
- Conflict resolution: **vector clocks vs last-write-wins**
- The single-node storage engine: **LSM tree** (memtable, WAL, SSTables, compaction, bloom filters) vs B-tree

**Out of scope:** secondary indexes, range scans across partitions, multi-key transactions (mention as extensions), SQL.`,
    functional: [
      'put(key, value) stores or overwrites a value; returns success after W replicas ack',
      'get(key) returns the latest value (or sibling versions when conflicting) after R replicas respond',
      'delete(key) removes a key (implemented as a tombstone)',
      'Per-request tunable consistency (ONE, QUORUM, ALL)',
      'Optional conditional put (compare-and-set on version) for optimistic concurrency',
      'Optional per-key TTL for automatic expiry',
      'Add or remove nodes without downtime; data rebalances automatically',
    ],
    nonFunctional: [
      '1M ops/s steady (700k reads, 300k writes), 3M ops/s peak',
      'p99 get/put < 10 ms within a region',
      'Availability 99.99% for writes, even with one AZ down',
      'Durability: no loss of acknowledged writes with N=3, W=2 and a single node loss',
      'Linear horizontal scale: 2x nodes → ~2x throughput; rebalancing moves only ~1/N of data',
      '100 TB logical data, 300 TB with replication, 50% yearly growth',
    ],
    clarifyingQuestions: [
      { q: 'Do we favour consistency or availability during a partition (CAP)?', a: 'Availability (AP) by default: writes must never be rejected. Strong reads are opt-in with R + W > N quorum, accepting higher latency.' },
      { q: 'What is the value size and access pattern?', a: 'Typical value 1 KB, max 400 KB; point lookups by key only; read-heavy 70/30.' },
      { q: 'Do we need range queries or secondary indexes?', a: 'No, point lookups only. Range scans within a partition key are a follow-up.' },
      { q: 'How should concurrent writes to the same key be resolved?', a: 'Default last-write-wins by timestamp; clients that need it (shopping cart) can request vector clocks and get siblings to merge.' },
      { q: 'Single region or multi-region?', a: 'Single region across 3 AZs for the core design; async multi-region replication is a follow-up.' },
      { q: 'Is the store multi-tenant?', a: 'Yes, many teams share clusters, so we need per-table quotas and isolation from noisy neighbours.' },
    ],
    hints: [
      'One machine cannot hold 100 TB or serve 1M ops/s. How do you decide which machine owns a key, in a way that survives adding a machine?',
      'Plain hash(key) % N reshuffles almost everything when N changes. What does a hash ring give you, and why add virtual nodes?',
      'Store each key on N replicas (the next N distinct nodes clockwise). How many must ack a write (W) and answer a read (R) so reads see the latest write?',
      'Nodes fail constantly at this size. If a replica is down, who takes the write temporarily, and how does the data get back (hinted handoff)? How do replicas that silently diverged get repaired (Merkle trees)?',
      'Two clients write the same key concurrently on different replicas. Compare last-write-wins with vector clocks: what does each lose or cost?',
      'Inside a node: writes go to a WAL + memtable, flushed to immutable SSTables, merged by compaction; reads check memtable, then bloom filters, then SSTables. Why does this beat a B-tree for write-heavy workloads?',
    ],
    sections: sections(
      `
- **Core:** get / put / delete by key; values ≤ 400 KB; optional CAS and TTL.
- **Tunable consistency** per request: ONE / QUORUM / ALL.
- **Always writable** (AP), conflicts resolved by LWW or vector clocks.
- **Elastic:** add/remove nodes online; failures handled automatically.
- **Out of scope:** secondary indexes, cross-key transactions, SQL.
- **Key NFRs:** 1M ops/s, p99 < 10 ms, 99.99% write availability, 100 TB.
`,
      `
~~~
Logical data          = 100 TB
Replication N = 3     = 300 TB
LSM overhead (space amplification ~1.3x from compaction) ≈ 400 TB on disk
Growth 50%/yr         → ~600 TB in a year
~~~

**Per node:** 4 TB NVMe usable at ~60% fill (headroom for compaction and rebalancing) → 400 TB / 2.4 TB ≈ **~170 nodes**; plan **200 nodes** across 3 AZs.

**Keys:** 100 TB / 1 KB ≈ **100 billion keys**. Bloom filter at 10 bits/key = 125 GB cluster-wide ≈ 0.6 GB per node per replica set → fits in RAM.

**Memory:** 64-128 GB per node: block cache (hot 20% of reads), memtables (~1 GB), bloom filters and indexes.
`,
      `
~~~
Average ops         = 1M/s  (700k reads, 300k writes)
Peak                = 3M/s
Per node (200)      = 5k ops/s avg, 15k peak  (well within an NVMe node's ~50k ops/s)
~~~

**Replica fan-out:** each write goes to N=3 replicas → 900k replica writes/s; each QUORUM read touches R=2 replicas → 1.4M replica reads/s.

**Bandwidth:** writes 300k × 1 KB × 3 = 0.9 GB/s cluster-wide; reads 700k × 1 KB × 2 ≈ 1.4 GB/s → ~12 MB/s per node, trivial.

**Hot keys:** a celebrity profile at 100k reads/s would hit 3 replicas only → needs a cache tier or read-from-any-replica (R=1) for that table.
`,
      `
Client library (smart client, knows the ring) or HTTP/gRPC through a coordinator:

~~~http
PUT /v1/tables/{table}/keys/{key}?consistency=QUORUM
If-Match: <version-context>        (optional CAS / vector clock context)
X-TTL: 3600
body: <bytes>
→ 200 { "version": "<context>" } | 412 Precondition Failed | 503 not enough replicas

GET /v1/tables/{table}/keys/{key}?consistency=ONE|QUORUM|ALL
→ 200 body, ETag: <context>
→ 300 Multiple Choices  { "siblings": [ {value, context}, ... ] }   (vector clock conflict)
→ 404

DELETE /v1/tables/{table}/keys/{key}   → writes a tombstone

Admin: POST /v1/tables {name, n, defaultR, defaultW, conflict: "lww"|"vclock"}
       POST /v1/cluster/nodes  (join) / DELETE (decommission)
~~~

The opaque **context** returned on get must be passed back on put so the store can tell overwrite from concurrent write.
`,
      `
We are **building** the database, so the question is the storage engine and metadata store:

| Concern | Choice | Why |
|---|---|---|
| Node storage engine | **LSM tree (RocksDB-like)** | Writes are sequential (WAL + memtable flush), high write throughput, good compression |
| Alternative | B-tree (InnoDB/BoltDB) | Better read latency and no compaction spikes, but random writes and write amplification on updates |
| Cluster membership | **Gossip** (SWIM / phi-accrual failure detector) | Decentralized, no SPOF, scales to 1000s of nodes |
| Ring / token metadata | Gossip + a small **etcd/ZooKeeper** for admin ops (optional) | Ring changes are rare and benefit from consensus to avoid conflicting moves |

LSM is the default for a write-heavy, always-writable store; we can still tune for reads with bloom filters and a block cache.
`,
      `
**Logical record:**

~~~
key          bytes (≤ 256 B)
value        bytes (≤ 400 KB)
version      vector clock [(nodeId, counter), ...]  or  timestamp (LWW)
ttl_expiry   int64 (optional)
tombstone    bool
~~~

**On-disk (per node, per vnode range):**

~~~
WAL:        append-only log, fsync every 10 ms group commit
Memtable:   skip list sorted by key (~64 MB), flushed when full
SSTable:    sorted key/value blocks (4-16 KB, compressed)
            + block index (first key per block)
            + bloom filter (10 bits/key ≈ 1% false positive)
            + metadata (min/max key, max timestamp)
Levels:     L0 (overlapping) → L1..L6 (non-overlapping, 10x per level) for leveled compaction
~~~

**Ring metadata:** vnode token → (physical node, AZ); table → (N, R, W, conflict policy). Tombstones kept for gc_grace (e.g. 10 days) so deletes propagate before being purged.
`,
      `
**Partitioning:** hash the key (MurmurHash3/MD5) onto a **consistent-hashing ring** of 2^64 tokens. Each physical node owns ~256 **virtual nodes** (tokens) → even load and fast, parallel rebalancing.

**Replication:** the **preference list** for a key = the next N distinct physical nodes (in distinct AZs) clockwise from hash(key).

**Request flow (put, N=3, W=2):**
1. Client (smart client or via any node) → **coordinator** = first healthy node in the preference list.
2. Coordinator assigns version (increments its vector clock entry or timestamp), writes locally, sends to the other 2 replicas in parallel.
3. Returns success when W=2 acks arrive (p99 bounded by the 2nd fastest replica).

**Get (R=2):** coordinator asks all 3 replicas, returns after 2 replies; if versions differ, returns the newest (LWW) or siblings (vector clock) and triggers **read repair** in the background.

**Background:** gossip membership every 1 s, **hinted handoff** replay, **Merkle-tree anti-entropy**, compaction, TTL expiry.
`,
      `
- **Per-node block cache** (LRU of decompressed SSTable blocks, ~30% RAM) plus the OS page cache; hot keys hit memory.
- **Row/key cache** for the hottest small values.
- **Bloom filters** in memory avoid disk reads for SSTables that do not contain the key → a miss costs ~1 disk read, not one per level.
- **Optional external cache** (Redis/Memcached) in front, owned by the client team, for extremely hot keys; invalidate on write or use short TTL.
- **Client-side caching of ring metadata** so requests go straight to a replica (one hop instead of two).
- **Hot-key mitigation:** allow reads from any replica (R=1) for tables marked hot, or replicate hot keys to more nodes.
`,
      `
- **Consistent hashing is the load balancer**: vnodes spread each node's ownership in 256 small slices, so load is even (± ~5%) and a joining node takes small ranges from every node.
- **Smart clients** hash keys locally and send to a replica directly (token-aware routing); a thin L4 load balancer is only used for bootstrapping or for HTTP clients.
- **Heterogeneous hardware:** a bigger node gets more vnodes.
- **Coordinator choice:** pick the fastest replica (latency-aware / dynamic snitch) to avoid slow nodes.
- **Speculative retries:** if a replica has not answered by p95 latency, send the read to another replica → protects p99 from a GC pause or slow disk.
`,
      `
A KV store does not need a broker in the read/write path, but queue-like logs appear internally:

- **Hinted handoff queue:** when a replica is down, a healthy node stores the write locally with a hint "belongs to node X" and replays it when X returns (sloppy quorum keeps W satisfied).
- **WAL / commit log** on each node is an append-only log replayed after crash.
- **Change data capture (CDC) stream:** optionally publish every mutation to **Kafka** so other systems (search index, cache invalidation, analytics, cross-region replication) can follow changes.
- **Repair / streaming jobs:** anti-entropy and bootstrapping stream SSTable ranges between nodes in throttled background tasks.
`,
      `
- **Consistent hashing ring with virtual nodes** (256 per node).
  - Adding 1 node to 200 moves only ~1/201 of the data, streamed in parallel from many nodes.
  - Without vnodes, a new node takes half of one neighbour's range → imbalance and slow bootstrap.
- **Why not hash % N:** changing N remaps ~ (N-1)/N of keys → massive data movement.
- **Alternative:** fixed number of partitions (e.g. 16k) mapped to nodes (Riak / DynamoDB style) — moving whole partitions makes rebalancing and metadata simpler.
- **Hot partitions:** a key that is too hot or too big stays on N nodes → cache tier or application-level key splitting (key#shard).
- **Multi-tenancy:** each table hashed independently; per-table throughput quotas.
`,
      `
- **N = 3** replicas, placed in **3 different AZs** (rack-aware preference list skips nodes in an already-used AZ).
- **Leaderless replication** (Dynamo style): any replica can accept writes; coordinator fans out.
- **Quorum math:** R + W > N ⇒ the read set and write set overlap in at least one replica, so a quorum read sees the latest acknowledged write (absent sloppy quorum).
  - N=3, W=2, R=2: balanced, tolerates 1 failure for both reads and writes.
  - W=1, R=3: fast writes, slow reads. W=3, R=1: fast reads, writes fail if any replica is down.
  - W=1, R=1: lowest latency, eventual consistency.
- **Repair mechanisms:**
  - **Read repair:** stale replica fixed during a get.
  - **Hinted handoff:** missed writes replayed after a short outage.
  - **Merkle-tree anti-entropy:** each node builds a hash tree per key range; replicas compare roots and descend only into differing branches → exchange O(diff) data, not the whole range.
`,
      `
Not applicable to the data path: values are private, mutable and served to back-end services over the internal network with sub-10 ms latency, not public static assets.

Related ideas that do apply:
- **Regional replicas** close to compute (multi-region tables with async replication) play the "edge copy" role.
- **Client-side / sidecar caches** near the application act as a mini-CDN for read-mostly tables like feature flags.
- If customers store large blobs, put them in **S3 + CDN** and store only the object key in the KV store — keeps values small and the cluster fast.
`,
      `
- **Default: eventual consistency** with tunable quorums; R + W > N gives read-your-latest-write when no sloppy quorum occurred.
- **Sloppy quorum caveat:** during failures W can be satisfied by non-preferred nodes, so a strict quorum read may miss the write until hinted handoff completes.
- **Conflict resolution:**
  - **Last-write-wins (LWW)** by timestamp: simple, no siblings, but **silently drops** one of two concurrent writes and depends on clock sync (NTP drift of ms).
  - **Vector clocks:** each version carries [(node, counter)]; if neither dominates, both are kept as **siblings** and returned to the client to merge (e.g. union of cart items). Costs metadata and client complexity; prune clocks beyond ~10 entries.
  - **CRDTs** (counters, sets) merge automatically for specific data types.
- **Strong consistency option:** per-key **CAS** via a Paxos/Raft round among replicas (Cassandra lightweight transactions) — ~4x latency, used sparingly.
- **Tombstones** ensure deletes are not resurrected by a stale replica during repair.
`,
      `
- **Always writable:** with sloppy quorum + hinted handoff, a write succeeds as long as any W healthy nodes are reachable.
- 3 AZs: losing an AZ leaves 2 replicas of every key → QUORUM reads/writes still work.
- **No single point of failure:** no master; gossip membership; any node can coordinate.
- **Failure detection:** phi-accrual detector on gossip heartbeats marks nodes down in ~5-10 s without false positives from GC pauses.
- **Graceful degradation:** clients can drop to consistency=ONE when QUORUM fails (explicit opt-in).
- Target: 99.99% writes; reads at QUORUM 99.95%.
`,
      `
| Failure | Handling |
|---|---|
| Temporary node outage (minutes) | Sloppy quorum + **hinted handoff**; hints replayed on return |
| Permanent node loss | Mark node removed; ranges re-replicated from the 2 surviving replicas via streaming |
| Silent divergence (missed hint, bit rot) | **Merkle-tree anti-entropy** repair weekly; checksums per SSTable block |
| Node crash | Replay **WAL** to rebuild memtable; SSTables are immutable so never half-written |
| Disk full | Reject writes on that node; rebalancing / adding nodes; alert at 70% |
| AZ outage | Rack-aware replicas mean ≤ 1 replica per key lost |
| Clock skew (LWW) | NTP/chrony with monotonic hybrid logical clocks; alert on skew > 50 ms |

Backups: periodic SSTable snapshots (immutable files, cheap hard links) shipped to S3 for point-in-time restore.
`,
      `
- **Horizontal:** add nodes; vnodes spread the new ranges; throughput scales ~linearly because there is no coordination between keys.
- **Bootstrapping a node:** streams ~1/N of data from many peers in parallel, throttled (e.g. 200 MB/s) to protect latency.
- **Compaction tuning:** leveled compaction for read-heavy tables (read amplification ~1-2 SSTables), size-tiered for write-heavy tables (lower write amplification).
- **Multi-region:** each region a full ring; async replication of mutations with LWW or vector clocks across regions.
- At 10x (10M ops/s, 1 PB): ~2,000 nodes → split into multiple clusters per tenant group to limit gossip size and blast radius.
`,
      `
- **Compaction spikes** consume disk I/O and raise p99 → rate-limit compaction, use separate disks or I/O scheduling, leveled compaction.
- **Hot keys / large values** → caching, key splitting, value size limits (400 KB).
- **Tombstone build-up** slows reads of deleted ranges → tune gc_grace and compaction.
- **Gossip and metadata** at thousands of nodes → hierarchical gossip or multiple clusters.
- **Repair cost:** full Merkle repair of 4 TB nodes is heavy → incremental repair of only un-repaired SSTables.
- **Tail latency** from GC pauses → off-heap memtables or a non-GC language, speculative retries.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| CAP | CP (Raft per shard, e.g. etcd/TiKV) | **AP (Dynamo-style)** | AP: always writable carts/sessions; CP for metadata |
| Partitioning | hash % N | **Consistent hashing + vnodes** | Minimal data movement |
| Conflicts | **LWW** (simple) | Vector clocks (no lost writes) | LWW default, vector clocks per table |
| Engine | B-tree (fast reads) | **LSM** (fast writes) | LSM + bloom filters + block cache |
| Membership | Central master | **Gossip** | Gossip: no SPOF |
| Repair | Read repair only | + hinted handoff + **Merkle anti-entropy** | All three: different failure windows |
| Quorum | R=1/W=1 | **R=2/W=2 (N=3)** | Quorum default, tunable per request |

The core tension: latency and availability (small R/W, sloppy quorums) vs consistency (R + W > N, strict quorums, CAS).
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'Application with smart client', kind: 'client' },
        { id: 'lb', label: 'L4 Load Balancer (bootstrap / HTTP clients)', kind: 'loadbalancer' },
        { id: 'coord', label: 'Coordinator node (request router)', kind: 'appserver' },
        { id: 'ring', label: 'Storage nodes on hash ring (vnodes)', kind: 'cassandra' },
        { id: 'lsm', label: 'LSM engine (WAL, memtable, SSTables)', kind: 'filestorage' },
        { id: 'gossip', label: 'Gossip membership + failure detector', kind: 'microservice' },
        { id: 'repair', label: 'Anti-entropy repair (Merkle trees)', kind: 'worker' },
        { id: 'hints', label: 'Hinted handoff store', kind: 'queue' },
        { id: 'cdc', label: 'CDC stream (Kafka)', kind: 'kafka' },
        { id: 'backup', label: 'Snapshot backups (S3)', kind: 's3' },
        { id: 'mon', label: 'Metrics / monitoring', kind: 'monitoring' },
      ],
      edges: [
        { from: 'client', to: 'coord', label: 'token-aware get/put' },
        { from: 'client', to: 'lb', label: 'bootstrap' },
        { from: 'lb', to: 'coord', label: 'route' },
        { from: 'coord', to: 'ring', label: 'replicate N=3, wait W/R' },
        { from: 'ring', to: 'lsm', label: 'write WAL + memtable' },
        { from: 'gossip', to: 'ring', label: 'membership' },
        { from: 'coord', to: 'hints', label: 'replica down' },
        { from: 'hints', to: 'ring', label: 'replay' },
        { from: 'repair', to: 'ring', label: 'compare Merkle trees' },
        { from: 'ring', to: 'cdc', label: 'mutations' },
        { from: 'ring', to: 'backup', label: 'SSTable snapshots' },
        { from: 'mon', to: 'ring', label: 'scrape' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['get', 'put', 'delete', 'ttl', 'tunable consistency', 'always writable'] },
      { dimension: 'API design', keywords: ['consistency=', 'context', 'siblings', 'if-match', 'tombstone', '412'] },
      { dimension: 'Database design', keywords: ['lsm', 'memtable', 'sstable', 'wal', 'compaction', 'bloom filter', 'b-tree'] },
      { dimension: 'Scalability', keywords: ['consistent hashing', 'virtual nodes', 'vnodes', 'ring', 'preference list', 'rebalanc'] },
      { dimension: 'Fault tolerance', keywords: ['hinted handoff', 'sloppy quorum', 'merkle', 'anti-entropy', 'read repair', 'gossip'] },
      { dimension: 'Concurrency', keywords: ['vector clock', 'last-write-wins', 'lww', 'cas', 'conflict', 'crdt'] },
      { dimension: 'Trade-offs', keywords: ['r + w > n', 'quorum', 'cap', 'eventual consistency', 'availability', 'latency'] },
    ],
    followUps: [
      'With N=3, R=2, W=2, construct a scenario where a quorum read still returns stale data.',
      'How does a Merkle tree let two replicas find 10 differing keys among 1 billion without shipping everything?',
      'A shopping cart loses an item after a network partition heals. Explain why with LWW and how vector clocks fix it.',
      'Walk through adding a node to the ring: which data moves, from where, and how reads behave during the move.',
      'Why do deletes need tombstones, and what goes wrong if you purge them too early?',
      'How would you add range scans or a secondary index?',
      'How would you offer strongly consistent reads for one table without hurting the rest?',
    ],
    whatIf: [
      'An entire AZ is lost for 3 hours; hints accumulate beyond the hint window.',
      'NTP breaks on one node and its clock jumps 10 minutes ahead while using LWW.',
      'One key (a global feature-flag blob) gets 200k reads/s.',
      'Disk usage hits 85% on a third of the nodes because of compaction backlog.',
      'Product asks for multi-region active-active writes with p99 < 10 ms.',
    ],
    next: ['distributed-log-kafka', 'url-shortener'],
  },
  // ───────────────────────────────────────────── Distributed Queue (RabbitMQ)
  {
    slug: 'distributed-queue-rabbitmq',
    kind: 'HLD',
    title: 'Design a Distributed Queue like RabbitMQ',
    difficulty: 'Hard',
    tags: ['message-queues', 'replication', 'fault-tolerance', 'consistency', 'scalability'],
    companies: ['Amazon', 'Apple', 'Instacart'],
    summary: 'Design a durable, replicated work queue (RabbitMQ / SQS) with per-message ack, visibility timeouts, routing, retries and DLQs.',
    statement: `## Design a Distributed Queue like RabbitMQ (or Amazon SQS)

Teams need a managed **work queue**: producers enqueue tasks (send an email, charge a card, resize an image) and a pool of competing consumers process them. Each message must be processed by **one** consumer, acknowledged individually, retried on failure, and moved to a **dead-letter queue** after N attempts.

**Scale to design for**
- **100,000 queues** across many tenants; the largest single queue sees 50k msgs/s
- **1M messages/s** enqueued cluster-wide (average 2 KB, max 256 KB), 3x peak
- Messages may sit in a queue for up to **14 days** if consumers are down
- p99 enqueue latency **< 20 ms** (durable), p99 dequeue **< 20 ms** when messages are available

**Features**
- Exchanges and routing (direct, topic with wildcards, fanout) binding to queues
- Per-message **ack / nack**, **visibility timeout** (in-flight lease), redelivery
- **Delayed** messages and per-message TTL; priority queues (optional)
- **FIFO queues** with message-group ordering and deduplication (optional)

**Focus on:** durability and replication of queue state, at-least-once delivery, how you avoid losing or duplicating messages when brokers or consumers crash, and how a single hot queue scales beyond one node.

**Out of scope:** stream replay for many independent consumer groups (that is Kafka — contrast it), cross-region active-active.`,
    functional: [
      'Create/delete queues with settings: visibility timeout, max receives, DLQ, retention, FIFO flag',
      'Publish messages to an exchange with a routing key; bindings route them to one or many queues',
      'Consumers receive messages (long-poll pull or push with prefetch limit) and ack, nack or extend the lease',
      'Unacked messages become visible again after the visibility timeout and are redelivered',
      'After maxReceiveCount failed deliveries, move the message to the dead-letter queue',
      'Delayed delivery (deliver after N seconds) and per-message TTL',
      'FIFO queues: strict order per message group id and 5-minute deduplication by message id',
      'Metrics per queue: depth, in-flight count, oldest message age, publish/ack rates',
    ],
    nonFunctional: [
      'Throughput: 1M msgs/s average, 3M peak; one queue up to 50k msgs/s',
      'p99 durable enqueue < 20 ms; p99 receive < 20 ms when non-empty',
      'Durability: an acknowledged publish survives loss of any single node or AZ',
      'At-least-once delivery; no message silently dropped',
      'Availability 99.95% per queue; failover < 10 s',
      'Retention up to 14 days → backlog up to tens of TB must not degrade the hot path',
    ],
    clarifyingQuestions: [
      { q: 'At-least-once or exactly-once?', a: 'At-least-once. Exactly-once delivery is impossible across a network; we offer deduplication ids on publish and expect idempotent consumers.' },
      { q: 'Do we need strict ordering?', a: 'Standard queues are best-effort order. FIFO queues guarantee order per message group id, with lower throughput per group.' },
      { q: 'Push or pull consumers?', a: 'Both: AMQP-style push with a prefetch window for long-lived consumers, and HTTP long-polling (SQS style) for serverless consumers.' },
      { q: 'How big is the backlog in the worst case?', a: 'Consumers can be down for days: 1M/s × 2 KB × 1 day ≈ 170 TB worst case cluster-wide, so the queue must page to disk, not live in RAM.' },
      { q: 'Multi-tenant?', a: 'Yes: per-tenant quotas on publish rate, queue count and storage, and isolation of noisy queues.' },
      { q: 'Do consumers need to replay old messages?', a: 'No. Once acked a message is deleted. Replay is a log (Kafka) feature.' },
    ],
    hints: [
      'Start with one queue on one machine: what state does each message need (visible, in-flight, acked), and what must hit disk before you confirm a publish?',
      'A consumer can crash after receiving a message. How does the queue know to redeliver it? Think lease / visibility timeout and receipt handles.',
      'One machine is a single point of failure. How do you replicate a queue so a node loss loses nothing? Compare mirrored queues with a Raft-based quorum queue.',
      'A single queue at 50k msgs/s may exceed one Raft group. How can you split one logical queue into several shards while keeping the API the same?',
      'Messages that fail repeatedly must not block the queue forever: receive count, exponential backoff with delayed redelivery, dead-letter queue.',
      'Routing: exchanges (direct, topic, fanout) and bindings are metadata; store them in a strongly consistent metadata store and cache them on every broker.',
    ],
    sections: sections(
      `
- **Core:** create queue, publish (via exchange + routing key), receive, ack / nack / extend visibility, delete.
- **Reliability:** at-least-once, visibility timeout, redelivery, retries with backoff, **DLQ** after maxReceiveCount.
- **Extras:** delayed messages, TTL, priority, FIFO with dedup and message groups.
- **Observability:** depth, in-flight, oldest age, rates, DLQ size.
- **Out of scope:** multi-group replay (Kafka), global ordering, cross-region active-active.
- **Key NFRs:** 1M msgs/s, p99 < 20 ms, durable on single node/AZ loss, 14-day retention.
`,
      `
~~~
Messages/day        = 1M/s × 86,400 ≈ 86B
Bytes/day           = 86B × 2 KB ≈ 172 TB/day
~~~

In steady state consumers keep up, so **queue depth is small** (seconds of data): 1M/s × 2 KB × 10 s ≈ 20 GB in flight cluster-wide.

**Worst-case backlog** (consumers down 1 day for some tenants, say 10% of traffic): 17 TB × replication 3 ≈ **51 TB** of disk → size disks for it.

**Brokers:** a broker with NVMe can sustain ~30-50k durable msgs/s (fsync group commit) including replication → 3M peak / 40k ≈ **75 broker nodes**, plan **100** across 3 AZs, each with 2 TB NVMe.

**Per-message metadata:** id 16 B, queue id 8 B, state + receive count + timestamps ~32 B, receipt handle → ~100 B overhead on top of payload.
`,
      `
~~~
Publish            = 1M/s avg, 3M/s peak
Receive            = 1M/s (batch of up to 10 → 100k receive calls/s)
Ack / delete       = 1M/s (batched → 100k calls/s)
Replication writes = publish + ack each replicated to 2 followers
~~~

**Bandwidth:** in 2 GB/s + out to consumers 2 GB/s + replication 4 GB/s ≈ **8 GB/s** cluster-wide → ~80 MB/s per broker, comfortable on 25 Gbps NICs.

**Empty receives:** thousands of idle consumers polling empty queues would cost more than real work → **long polling** (wait up to 20 s) cuts empty receives by >90%.

**Largest queue:** 50k msgs/s × 2 KB = 100 MB/s — above what one Raft group comfortably handles with fsync → must be **sharded** across ~5 partitions.
`,
      `
**AMQP-style (long-lived TCP channel):**

~~~
exchange.declare(name, type=direct|topic|fanout|headers, durable)
queue.declare(name, {durable, visibilityTimeout, maxReceiveCount, deadLetterQueue, fifo, retention})
queue.bind(queue, exchange, bindingKey)        e.g. "orders.*.eu"
basic.publish(exchange, routingKey, body, {messageId, deliveryMode=persistent, priority, delayMs, ttlMs})
  ← publisher confirm (ack) after quorum replication
basic.qos(prefetchCount=50)                    flow control for push consumers
basic.consume(queue) → deliveries {deliveryTag, redelivered, body}
basic.ack(deliveryTag, multiple) | basic.nack(deliveryTag, requeue)
~~~

**HTTP (SQS-style):**

~~~http
POST /v1/queues/{q}/messages          { body, delaySeconds, dedupId, groupId }   → 200 { messageId }
POST /v1/queues/{q}/receive           { max: 10, waitSeconds: 20, visibilityTimeout: 30 }
  → 200 [ { messageId, receiptHandle, body, receiveCount } ]
DELETE /v1/queues/{q}/messages/{receiptHandle}                                    (ack)
POST /v1/queues/{q}/messages/{receiptHandle}/visibility { timeout: 120 }        (extend / nack=0)
GET  /v1/queues/{q}/attributes  → depth, inFlight, oldestAgeSec
~~~

The **receipt handle** encodes (shard, message id, lease epoch) so a stale consumer cannot ack a message re-leased to someone else.
`,
      `
| Data | Store | Why |
|---|---|---|
| Message bodies + state per queue shard | **Local append-only log + index on each broker, replicated with Raft** | Sequential writes, fsync batching, consistent replication |
| Per-shard visible/in-flight index | In-memory index (ordered by visible-at time) rebuilt from the log | O(log n) next-visible lookup |
| Queue/exchange/binding metadata, shard map | **etcd / ZooKeeper** (or a Postgres metadata DB) | Small, strongly consistent, changes rarely |
| Large backlogs (days) | Log segments on disk; optionally offload to **S3** | Keep RAM for the hot head of the queue |
| DLQ | Just another queue | Same machinery |

Why not just use a database table with SELECT … FOR UPDATE SKIP LOCKED? Works up to ~5-10k msgs/s per Postgres primary; beyond that the row churn (insert + update + delete per message) and vacuum costs dominate.
`,
      `
**Message record (in the shard log):**

~~~
message_id      UUID / 128-bit
queue_id        int64
shard_id        int32
enqueued_at     int64 ms
visible_at      int64 ms     -- delay / visibility timeout
receive_count   int32
lease_epoch     int32        -- bumps on every receive; part of receipt handle
group_id        string (FIFO)
dedup_id        string (FIFO, 5-min window)
priority        int8
headers         map
body            bytes (≤ 256 KB; larger → S3 pointer)
~~~

**Log entries:** ENQUEUE(msg), LEASE(msgId, epoch, until), ACK(msgId), NACK(msgId, visible_at), EXPIRE(msgId). State = replay of the log; snapshots + segment compaction remove acked messages.

**Metadata:**

~~~sql
queues(queue_id PK, tenant_id, name, visibility_timeout_s, max_receive, dlq_queue_id, retention_s, fifo, shard_count)
exchanges(exchange_id PK, tenant_id, name, type)
bindings(exchange_id, queue_id, binding_key)    -- PK (exchange_id, queue_id, binding_key)
shards(queue_id, shard_id, raft_group_id, leader_broker)
~~~
`,
      `
**Components**
- **Front-end / router nodes** (stateless): authenticate, apply quotas, resolve exchange → bindings → queues, pick shard, forward to the shard leader.
- **Broker nodes:** host **queue shards**, each a **Raft group** of 3 replicas in 3 AZs (like RabbitMQ quorum queues).
- **Metadata service** (etcd): queues, bindings, shard → Raft group placement.
- **Placement controller:** creates shards, balances leaders, splits hot queues.
- **Scheduler inside each shard:** delayed messages and visibility timeouts via a timing wheel / min-heap on visible_at.

**Publish flow:** client → router → exchange routing (topic match via trie) → for each target queue pick shard (round-robin, or hash(groupId) for FIFO) → leader appends ENQUEUE to Raft log → majority fsync → confirm to client.

**Receive flow:** consumer long-polls router → router fans out to shards of that queue (or a sticky shard) → leader pops next visible messages, appends LEASE(epoch, visibleUntil) → returns with receipt handles.

**Ack flow:** receipt handle → shard leader → append ACK → message removed from index; space reclaimed by compaction.

**Redelivery:** when visibleUntil passes without ACK, message becomes visible again with receive_count+1; if > maxReceiveCount → move to DLQ (enqueue into DLQ + ack original, atomically within the broker when co-located, or via an outbox).
`,
      `
- **Metadata cache:** every router caches exchanges, bindings and shard leaders (watch on etcd for changes) → no metadata lookup on the hot path.
- **Hot head of queue in RAM:** the next few thousand visible messages per shard are kept in memory; the rest are on disk and paged in as the head advances → constant memory even with a 1 TB backlog (RabbitMQ "lazy queues" idea).
- **Topic-exchange routing cache:** memoize routingKey → matched queues (LRU) since keys repeat a lot.
- **Dedup cache (FIFO):** dedupId → messageId for 5 minutes per shard, replicated in the Raft state.
- Consumers do **not** cache messages beyond their prefetch window; a large prefetch hurts fairness and redelivery time on crash.
`,
      `
- **L4/L7 load balancer** in front of stateless router nodes (least connections; AMQP connections are long-lived so rebalance with connection max-age).
- **Shard leaders spread** evenly across brokers by the placement controller; leadership transfers on overload.
- **Consumer fairness:** with push, prefetchCount bounds unacked messages per consumer so a slow consumer gets fewer messages (credit-based flow control).
- **Receive across shards:** router chooses shards with the most visible messages (it knows depth from heartbeats), or each consumer sticks to a subset of shards to avoid fan-out on every poll.
- **Publisher backpressure:** when a shard's memory/disk is high, the broker blocks publishers on that connection (flow control) or returns 429 / throttle errors.
`,
      `
Queue semantics, which is the heart of the design:
- **Competing consumers:** each message is leased to exactly one consumer at a time; other consumers never see it during the lease.
- **Visibility timeout (lease):** default 30 s; long tasks call extend. If the consumer dies, the lease expires and the message is redelivered → **at-least-once**, so consumers must be **idempotent** (dedupe on messageId in their own DB).
- **Retry with backoff:** nack with delay → visible_at = now + base × 2^receiveCount (capped) — avoids hammering a failing dependency.
- **Dead-letter queue:** after maxReceiveCount (e.g. 5) the message moves to the DLQ for inspection and redrive.
- **Fanout:** a fanout/topic exchange copies one publish into several queues (pub/sub) — each queue then has its own competing consumers.
- **Kafka vs this queue:** Kafka keeps messages after consumption and tracks one offset per group (cheap, replayable, ordered per partition); a queue tracks state **per message** (individual ack, redelivery, priority, delays) but cannot replay.
`,
      `
- **Unit of sharding: queue shard** (a Raft group). Small queues = 1 shard; hot queues get up to N shards.
- **Placement:** shards distributed across brokers by load (msgs/s, bytes, disk). 100k queues × 1 shard × 3 replicas = 300k replicas over 100 brokers = 3k Raft groups per broker → use **multi-Raft** with batched heartbeats (like TiKV/CockroachDB) to keep overhead low.
- **Standard queues:** publish to shards round-robin; receive from any shard → order is only per shard (best-effort).
- **FIFO queues:** shard = hash(groupId) % shards; within a group strict order and only one in-flight message per group (otherwise order breaks on redelivery).
- **Splitting a hot queue:** add shards; new publishes go to all shards; old shards drain naturally — no data movement needed.
- Tenants never share a shard, which also isolates noisy neighbours.
`,
      `
- **Raft quorum queues:** each shard replicated to 3 nodes in 3 AZs. Leader appends ENQUEUE/LEASE/ACK entries; commit after **majority (2 of 3) fsync** → publish confirm.
- **Why Raft over classic mirrored queues:** mirrored queues (primary + async/sync mirrors) had split-brain and message loss issues on partition; Raft gives a single, consistent log and safe leader election.
- **Replicating LEASE entries** means a new leader knows which messages are in flight and their lease expiry → no mass redelivery after failover (only leases that genuinely expired).
- **Snapshots:** periodic state snapshots (visible index, in-flight table, dedup cache) + log truncation so followers catch up quickly.
- **Optional async cross-region replica** for disaster recovery (may lose last seconds; acceptable with documented RPO).
`,
      `
Not applicable to the message data path: messages are private, short-lived, and exchanged between back-end services.

Where it matters indirectly:
- Payloads larger than 256 KB → **claim-check pattern**: store the body in **S3** and enqueue only the object key; if consumers are globally distributed, those objects can be fetched via a CDN/edge cache with signed URLs.
- Static console and SDK downloads can be served from a CDN.
- For global producers, **regional queue endpoints** (publish to the nearest region and route asynchronously) play the edge role, rather than a CDN.
`,
      `
- **Per shard:** Raft gives linearizable state transitions — a message is either visible, leased to exactly one (epoch, consumer), or acked.
- **Lease epoch fencing:** ack with an old receipt handle (epoch mismatch) is rejected → a slow consumer whose lease expired cannot delete a message another consumer is processing.
- **At-least-once:** duplicates occur on consumer crash, lease expiry, or publisher retry → **publish dedup** by messageId (FIFO 5-min window) and idempotent consumers.
- **Ordering:** standard queues best-effort; FIFO strict per group with one in-flight message per group.
- **Metadata** (bindings) strongly consistent in etcd; routers may route with a slightly stale binding cache for ~1 s after a change (documented).
- **Queue depth metrics** are approximate (aggregated from shard heartbeats).
`,
      `
- 3 AZs, Raft groups survive 1 AZ loss → publishes keep working with 2/3 replicas.
- Stateless routers behind the LB; any router can serve any queue.
- **Leader failover** in ~2-5 s (election timeout + metadata update); clients retry publishes idempotently with the same messageId.
- **Degraded mode:** if a shard of a multi-shard queue is down, publishers write to the remaining shards; receivers skip it.
- **Overload protection:** per-tenant quotas, publisher flow control, and max queue size (reject when full rather than crash the broker by filling disk).
`,
      `
| Failure | Handling |
|---|---|
| Consumer crashes mid-task | Lease expires → redelivered; receive_count++ → DLQ after N tries |
| Poison message crashes every consumer | maxReceiveCount → DLQ; alert on DLQ depth |
| Broker (shard leader) dies | Raft elects new leader from followers with the full log; in-flight leases preserved |
| Publisher gets timeout (unknown outcome) | Retry with same messageId → dedup prevents double enqueue (FIFO) / consumer idempotency handles standard queues |
| Disk fills from backlog | Max queue size + retention; offload old segments to S3; alert on oldest message age |
| Network partition isolates leader | It loses majority → cannot commit, steps down; clients reconnect to the new leader |
| Consumer acks after lease expiry | Epoch mismatch → rejected; consumer logs a duplicate-processing warning |

Every state change is in the replicated log, so recovery = replay snapshot + log tail.
`,
      `
- **More queues:** add brokers; placement controller spreads new shards. Queues are independent → near-linear scaling.
- **Hotter queue:** add shards (each ~10-20k msgs/s); routers spread publishes; receivers read across shards.
- **Batching:** publish and ack in batches of 10-100, group-commit fsync every 1-2 ms → 10x more msgs/s per broker.
- **Long polling and push** cut empty receives.
- **Backlog scale:** segment files on disk + S3 offload; memory holds only the head.
- **Delayed messages at scale:** hierarchical timing wheel per shard, with far-future messages kept on disk and loaded an hour ahead.
`,
      `
- **fsync latency** bounds durable publish throughput → group commit, NVMe, batch publishes.
- **Too many Raft groups per broker** → multi-Raft with coalesced heartbeats, or fewer, bigger shards for small queues (pack many small queues into one Raft group).
- **Single in-flight per FIFO group** limits throughput per group → advise many group ids.
- **Visibility-timeout scanning** of millions of in-flight messages → per-shard min-heap / timing wheel instead of periodic full scans.
- **Topic exchange matching** with thousands of wildcard bindings → trie on routing key segments + result cache.
- **Very large prefetch** hides messages from other consumers and slows redelivery → cap prefetch.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Delivery model | Push with prefetch (low latency) | Pull with long polling (simple, serverless) | **Both**; prefetch caps unacked |
| Replication | Classic mirrored queues | **Raft quorum queues** | Raft: no split-brain, no silent loss |
| Semantics | At-most-once | **At-least-once + idempotent consumers** | Exactly-once delivery is not achievable end-to-end |
| Ordering | Strict per queue (1 shard) | **Best-effort + FIFO groups** | Scale with shards; strict order only where needed |
| Storage | All in RAM (fast) | **Log on disk + RAM head** | Survives multi-day backlogs |
| Retry | Immediate requeue | **Exponential backoff + DLQ** | Protects downstream, isolates poison messages |
| Queue vs log | RabbitMQ/SQS style | Kafka style | Queue for tasks needing per-message ack; log for event streams and replay |
`,
    ),
    reference: {
      nodes: [
        { id: 'producer', label: 'Producer services', kind: 'client' },
        { id: 'lb', label: 'Load Balancer (AMQP / HTTPS)', kind: 'loadbalancer' },
        { id: 'router', label: 'Router / front-end nodes (auth, quotas, exchange routing)', kind: 'apigateway' },
        { id: 'meta', label: 'Metadata store (etcd: queues, bindings, shard map)', kind: 'microservice' },
        { id: 'broker', label: 'Broker shards (Raft quorum queues)', kind: 'rabbitmq' },
        { id: 'log', label: 'Shard log segments (NVMe)', kind: 'filestorage' },
        { id: 'dlq', label: 'Dead-letter queue', kind: 'queue' },
        { id: 'consumer', label: 'Competing consumers', kind: 'worker' },
        { id: 's3', label: 'S3 (claim-check payloads, cold segments)', kind: 's3' },
        { id: 'mon', label: 'Queue metrics (depth, oldest age)', kind: 'monitoring' },
      ],
      edges: [
        { from: 'producer', to: 'lb', label: 'publish' },
        { from: 'lb', to: 'router', label: 'route' },
        { from: 'router', to: 'meta', label: 'cache bindings / leaders' },
        { from: 'router', to: 'broker', label: 'enqueue to shard leader' },
        { from: 'broker', to: 'log', label: 'Raft append + fsync' },
        { from: 'consumer', to: 'router', label: 'receive / ack' },
        { from: 'broker', to: 'dlq', label: 'after maxReceiveCount' },
        { from: 'producer', to: 's3', label: 'large payload' },
        { from: 'mon', to: 'broker', label: 'scrape' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['ack', 'visibility timeout', 'dead-letter', 'dlq', 'delayed', 'fifo', 'retry'] },
      { dimension: 'API design', keywords: ['publish', 'receive', 'receipt handle', 'prefetch', 'long poll', 'nack'] },
      { dimension: 'Database design', keywords: ['log', 'lease', 'receive_count', 'visible_at', 'bindings', 'etcd'] },
      { dimension: 'Scalability', keywords: ['shard', 'batch', 'group commit', 'multi-raft', 'quotas', 'backlog'] },
      { dimension: 'Fault tolerance', keywords: ['raft', 'quorum queue', 'majority', 'failover', 'redeliver', 'poison message'] },
      { dimension: 'Concurrency', keywords: ['competing consumers', 'lease epoch', 'fencing', 'idempotent', 'dedup', 'in-flight'] },
      { dimension: 'Trade-offs', keywords: ['at-least-once', 'exactly-once', 'push', 'pull', 'kafka', 'mirrored'] },
    ],
    followUps: [
      'A consumer takes 10 minutes for some tasks with a 30-second visibility timeout. What happens and how do you fix it?',
      'How do you implement a message delayed by 7 days without holding it in memory?',
      'Explain why "exactly-once delivery" is impossible and what you offer instead.',
      'A FIFO queue has one huge group id. How does that limit throughput and what would you recommend?',
      'How does the new leader know which messages were in flight when the old leader crashed?',
      'Compare this design with using Postgres SKIP LOCKED as a queue. When is Postgres good enough?',
      'How would you support message priorities without starving low-priority messages?',
    ],
    whatIf: [
      'All consumers of a 50k msgs/s queue go down for 12 hours.',
      'A poison message causes every consumer to crash immediately on receive.',
      'A broker AZ is partitioned away while it holds leaders for 30% of shards.',
      'A tenant creates 1 million tiny queues.',
      'Consumers ack successfully but the ack response is lost and they retry.',
    ],
    next: ['distributed-log-kafka', 'distributed-job-scheduler'],
  },
  // ───────────────────────────────────────────── Sorting large data sets
  {
    slug: 'external-sort-large-datasets',
    kind: 'HLD',
    title: 'Design a System for Sorting Large Data Sets',
    difficulty: 'Medium',
    tags: ['batch-processing', 'partitioning', 'fault-tolerance', 'storage', 'scalability'],
    companies: ['Google', 'Microsoft'],
    summary: 'Design a distributed sort (MapReduce / TeraSort style) that sorts 100 TB of records on a cluster in about an hour.',
    statement: `## Design a System for Sorting Large Data Sets

You are given a data set far larger than any machine's memory and must produce a **globally sorted** output. Example: sort **100 TB** of 100-byte records (10-byte key, 90-byte payload) stored in a distributed file system, and write the sorted result back as a set of files where file *i* contains keys smaller than file *i+1*.

**Start small, then scale:**
1. Sort 1 TB on **one machine** with 64 GB RAM (external merge sort).
2. Sort 100 TB on a **cluster of 1,000 machines** (each 64 GB RAM, 12 disks, 10 Gbps NIC) within roughly an hour.

**What the interviewer wants to see**
- External merge sort: run generation, k-way merge with a heap, I/O cost in passes
- Distributed sort: **sampling to pick range-partition boundaries**, shuffle, per-partition local sort (TeraSort / MapReduce / Spark sortByKey)
- Handling **skew** (many duplicate keys), stragglers, machine failures mid-job
- I/O and network arithmetic: where the time actually goes
- Job orchestration: master/coordinator, task retries, speculative execution

**Out of scope:** writing a general SQL engine; real-time sorted streams (top-k on streams is a different problem).`,
    functional: [
      'Accept a job: input path(s), record format, key extractor, comparator, output path, number of output partitions',
      'Produce globally sorted output: every key in part-i ≤ every key in part-(i+1); each part internally sorted',
      'Support data sets from GBs up to PBs (single machine for small, cluster for large)',
      'Support custom comparators, ascending/descending, and stable sort when requested',
      'Report job progress (percent of map/shuffle/reduce done) and allow cancellation',
      'Validate output (sortedness check and record count / checksum equal to input)',
    ],
    nonFunctional: [
      'Sort 100 TB on 1,000 nodes in ~1 hour (≈ 28 GB/s aggregate sustained throughput)',
      'Survive the loss of any machine mid-job without restarting the whole job',
      'Bounded memory per worker (64 GB) regardless of input size',
      'Output partitions balanced within ±10% in size even with skewed keys',
      'Deterministic: same input produces byte-identical output',
    ],
    clarifyingQuestions: [
      { q: 'What is the record size and key size?', a: 'Fixed 100-byte records with a 10-byte binary key (TeraSort format). We also want variable-length records later.' },
      { q: 'Where does the input live and where should output go?', a: 'Input is in a distributed file system (GFS/HDFS/S3-like) split into 256 MB blocks; output goes back to the same file system.' },
      { q: 'Does output have to be a single file?', a: 'No, a set of range-partitioned sorted files is fine; concatenating them in order gives the global order.' },
      { q: 'Is the key distribution uniform?', a: 'Not guaranteed. Assume skew is possible, including many duplicate keys.' },
      { q: 'What hardware do we have?', a: '1,000 machines, 64 GB RAM, 12 HDDs at ~150 MB/s each, 10 Gbps NIC, full bisection bandwidth network.' },
      { q: 'Is this a one-off or a service?', a: 'A reusable batch service other teams submit jobs to, so scheduling, retries and monitoring matter.' },
    ],
    hints: [
      'Start on one machine: you can sort only 64 GB in memory at a time. What do you do with the sorted chunks?',
      'Merging k sorted runs: what data structure picks the next smallest record, and how many passes over disk does it take?',
      'On a cluster, if each machine just sorts its own piece, the output is not globally sorted. How can you make machine i receive only keys in range i?',
      'How do you choose the range boundaries without reading all 100 TB first? Think sampling and quantiles.',
      'Do the I/O math: each byte is read, shuffled over the network, written, read, and written again. Which resource is the bottleneck?',
      'What if one key appears in 5% of records, or one machine is 3x slower? Think splitting hot ranges by secondary key and speculative execution; and persist map output so failed reducers can re-fetch.',
    ],
    sections: sections(
      `
- **Input:** 100 TB of 100-byte records (10 B key) in a DFS, 256 MB blocks → ~400k blocks.
- **Output:** R range-partitioned files, each internally sorted, globally ordered by file index.
- **Single machine version:** external merge sort with bounded memory.
- **Cluster version:** sample → range partition → shuffle → local sort → write.
- **Must handle:** skew, stragglers, worker failure, validation of output.
- **Out of scope:** streaming sort, SQL ORDER BY planner.
`,
      `
**Single machine, 1 TB, 64 GB RAM:**

~~~
Run generation: read 1 TB, sort 48 GB chunks in memory (leave room for buffers) → ~21 runs, write 1 TB
Merge: 21-way merge in one pass (21 × 64 MB read buffers ≈ 1.3 GB) → read 1 TB, write 1 TB
Total I/O ≈ 4 TB. Disks: 12 × 150 MB/s = 1.8 GB/s → 4 TB / 1.8 GB/s ≈ 37 minutes
~~~

A single merge pass suffices as long as runs ≤ memory / buffer size; with 64 GB and 64 MB buffers we can merge ~1,000 runs → one machine can sort up to ~48 TB in two passes (but it would take ~2 days of disk time).

**Cluster, 100 TB on 1,000 nodes:**

~~~
Per node data          = 100 GB
Records                = 100 TB / 100 B = 10^12 records
Disk I/O per node      = read 100 GB + write map spill 100 GB + read 100 GB + write output 100 GB (+ replicas)
                       ≈ 400-500 GB per node / 1.8 GB/s ≈ 4-5 minutes of pure disk time
Network shuffle        = ~99.9% of data crosses the network: 100 GB per node / 1.25 GB/s (10 Gbps) ≈ 80 s
~~~

Raw hardware time ≈ 10 minutes; real systems hit 30-60 min because of overlap limits, stragglers and replicated output writes (3x).
`,
      `
This is a batch system, so "traffic" is internal data movement rather than user QPS:

~~~
Aggregate read  = 100 TB / 3,600 s ≈ 28 GB/s  → 28 MB/s per node (easy)
Shuffle         = 100 TB all-to-all; each node sends 100 GB to 999 peers ≈ 100 MB per peer pair
Output writes   = 100 TB × 3 replicas = 300 TB → 83 GB/s aggregate, 83 MB/s per node, 250 MB/s on the network
~~~

**Control-plane traffic:** 400k map tasks + 1,000-4,000 reduce tasks; heartbeats from 1,000 workers every 3 s ≈ 330 RPC/s to the coordinator — trivial.

**Shuffle fetches:** 400k map outputs × 4,000 reducers = 1.6 billion small segments if naive → **combine map outputs per node** (one file per node with an index) so each reducer fetches ~1,000 segments instead of 400k.
`,
      `
Job submission API for the sort service:

~~~http
POST /v1/jobs
{
  "input": "dfs://logs/2026-12/*",
  "format": { "type": "fixed", "recordBytes": 100, "keyOffset": 0, "keyBytes": 10 },
  "comparator": "bytes-asc",          // or "udf:jar://..."
  "partitions": 4000,
  "output": "dfs://sorted/2026-12/",
  "samplePerBlock": 1000,
  "priority": "batch"
}
→ 202 { "jobId": "j-81f3", "status": "SAMPLING" }

GET  /v1/jobs/{jobId}           → { status, mapsDone, shuffleBytes, reducesDone, eta }
POST /v1/jobs/{jobId}/cancel
GET  /v1/jobs/{jobId}/partitions → [ { part: 17, minKey, maxKey, bytes, records, checksum } ]
~~~

**Internal RPCs:** coordinator ↔ worker: AssignTask(taskId, type, inputSplit | partitionRange, attempt), Heartbeat(progress), FetchMapOutput(mapId, partition) served by each worker's shuffle service.
`,
      `
| Data | Store | Why |
|---|---|---|
| Input and output records | **Distributed file system** (GFS/HDFS/Colossus) or object store (S3/GCS) | Huge sequential files, replicated, locality info for scheduling |
| Intermediate map spill files | **Local disks** of workers | Fast, no replication cost; re-computable if lost |
| Job and task state | **Coordinator in-memory + Postgres/etcd** checkpoint | Small, needs durability for coordinator failover |
| Partition boundaries | Small file in DFS (R-1 keys) broadcast to all mappers | 4,000 × 10 B = 40 KB |

No database holds records: sorting 10^12 rows through a database index would be orders of magnitude slower than streaming sequential files.
`,
      `
**Job/task state (Postgres or etcd):**

~~~sql
jobs(job_id PK, owner, input, output, partitions, status, created_at, boundaries_path)
tasks(job_id, task_id, type 'SAMPLE'|'MAP'|'REDUCE', input_split, partition_range,
      status, attempt, worker_id, started_at, finished_at, output_location,
      PRIMARY KEY (job_id, task_id))
~~~

**Map output file on worker local disk:**

~~~
map-<task>.data    records grouped by partition, each group sorted by key
map-<task>.index   partition → (offset, length, checksum)
~~~

**Output:** dfs://sorted/part-00000 … part-03999, each with a footer (minKey, maxKey, count, CRC). A manifest file lists all parts and is written last (atomic commit marker).
`,
      `
**Phase 0 – Sampling:** the coordinator launches sampling tasks reading ~1,000 random records from each of a subset of blocks (e.g. 100k samples per 10k blocks = 10M keys). Sort samples, pick **R-1 quantile keys** as boundaries → R ranges of roughly equal size.

**Phase 1 – Map (partition + partial sort):** each map task reads one 256 MB block (scheduled on a node holding a replica → data locality), assigns each record to a partition by **binary search over the boundaries** (or a trie on key prefixes), buffers in memory, sorts each partition's buffer, spills to local disk.

**Phase 2 – Shuffle:** reducer r fetches its partition segment from every map output over the network (pipelined, several parallel fetches), merging as data arrives.

**Phase 3 – Reduce (merge + write):** k-way merge of the sorted segments using a **min-heap** (or loser tree), stream the result to dfs://…/part-r. If segments exceed memory, spill and multi-pass merge locally (external merge sort again).

**Coordinator:** schedules tasks, tracks heartbeats, retries failures, launches speculative backups for stragglers, commits the output manifest.

Real systems: Hadoop MapReduce TeraSort, Spark sortByKey (RangePartitioner), Google's Sawzall/Flume over Colossus.
`,
      `
Caching in the request/response sense is minimal; memory is used as **buffers**:

- **Map-side sort buffer** (e.g. 1 GB per task): records collected and sorted in memory before each spill; sort an array of (key prefix, pointer) for cache efficiency, not the full 100-byte records.
- **Key prefix trick:** compare the first 8 bytes as a uint64 in the sort array; fall back to full key only on ties → far fewer cache misses.
- **Reduce-side merge buffers:** one read buffer per incoming segment (e.g. 4-16 MB) to keep disk reads sequential.
- **OS page cache** absorbs the freshly written map output, so many shuffle fetches never touch disk.
- **Boundaries** cached in each mapper's memory (40 KB).
`,
      `
- **Balancing data, not requests:** good partition boundaries from sampling give each reducer ~25 GB (100 TB / 4,000).
- **More partitions than nodes** (4,000 reducers for 1,000 nodes → 4 waves): finer granularity smooths imbalance and makes retries cheaper.
- **Locality-aware scheduling:** map tasks run where a replica of their block lives (node-local, then rack-local).
- **Dynamic task assignment:** workers pull the next task when idle, so faster machines naturally do more.
- **Speculative execution:** when a job is ~90% done, duplicate the slowest tasks on idle workers and take whichever finishes first — eliminates long tails from slow disks.
- **Skew handling:** if sampling shows one key accounts for more than 1/R of data, split that key's range across several reducers by secondary ordering (e.g. by payload hash or original position) since equal keys can be in any order (or by original index for stable sort).
`,
      `
A message queue is not needed in the data path: the shuffle is a pull-based, point-to-point transfer between workers, and intermediate data lives in files.

Where queue-like components appear:
- **Job queue:** submitted jobs wait in a priority/fair-share queue (per team quotas) before the scheduler gives them workers.
- **Task queue inside the coordinator:** pending map/reduce tasks; workers pull from it on heartbeat.
- **Event notifications:** job state changes (SUCCEEDED, FAILED) published to **Kafka** or Pub/Sub so downstream pipelines start automatically.
- **Push-based shuffle** (e.g. Magnet in Spark) merges map outputs into per-reducer files on remote shuffle services, a queue-like optimization for many small segments.
`,
      `
**Range partitioning** is the key idea:
- Hash partitioning spreads load but destroys global order; range partitioning keeps order across output files.
- Boundaries come from **sampling quantiles** (TeraSort uses a trie built from samples for fast lookup).
- **Sample size:** to keep each partition within ±10% with high probability, ~100 samples per partition → 4,000 × 100 = 400k samples minimum; we take 10M for safety.
- **Skewed data:** detect heavy keys during sampling; give them dedicated partitions or split them with a tie-breaker.
- **Recursive refinement:** if a reducer receives far more than expected, it can sub-partition its data into k sub-ranges and sort them independently (adaptive).
- Input is already sharded by the DFS (256 MB blocks), which gives map parallelism for free.
`,
      `
- **Input/output replication** is the file system's job: 3 replicas (or erasure coding 1.5x) across racks.
- **Output replication cost:** writing 100 TB × 3 is the largest network cost → write output with **erasure coding** or 2 replicas for intermediate pipelines, or write 1 replica when the output is temporary and re-creatable.
- **Map outputs are not replicated** — they are cheaper to recompute than to replicate. If a worker dies, its completed map outputs are lost and those map tasks are rerun.
- **Coordinator state** replicated via a standby coordinator with checkpoints in etcd/Postgres, so a coordinator crash resumes the job instead of restarting.
`,
      `
Not applicable: a CDN accelerates delivery of static content to end users, while sorting is an internal batch job over a data-center network.

Related considerations:
- If the sorted output feeds a user-facing product (e.g. a ranked catalogue or static index files), the final artifacts can be published to object storage behind a **CDN**.
- If input data is spread across regions, move **compute to the data** (run the sort in the region holding most of the input) rather than pulling 100 TB across a WAN.
- Compression of shuffle data (LZ4/Snappy) plays the bandwidth-saving role here.
`,
      `
- **Output correctness = global order + completeness.** Each reducer writes to a temp path and **atomically renames** on success; the coordinator only marks a partition done once, so duplicate speculative attempts cannot produce two outputs.
- **Job commit:** the manifest is written last; readers consider the output valid only when the manifest exists (all-or-nothing).
- **Determinism:** fixed sampling seed and a deterministic tie-breaker (e.g. input file + offset) make output reproducible and enable **stable sort**.
- **Validation job:** a cheap parallel pass checks each part is sorted, each part's maxKey ≤ next part's minKey, and total record count + checksum (order-independent sum of CRCs) matches input.
`,
      `
- Batch service, so availability means **job completion despite failures**, not 99.99% request uptime.
- **Coordinator HA:** active/standby with state checkpointed in etcd; on failover, running tasks keep going and re-register via heartbeats.
- **Worker pool** is elastic: losing 5% of machines slows the job, does not fail it.
- **Multi-tenant scheduling:** quotas and preemption so one 100 TB job cannot starve every other team.
- Submission API is stateless behind a load balancer; job metadata in Postgres.
`,
      `
| Failure | Handling |
|---|---|
| Map task fails | Re-run on another node (input is in the replicated DFS) |
| Worker dies after maps completed | Its local map outputs are lost → coordinator re-runs those map tasks; reducers re-fetch |
| Reduce task fails | Re-run; refetch segments from map outputs (still on disk) |
| Straggler (slow disk) | **Speculative execution**: backup attempt, first one to finish wins |
| Corrupt block / bad record | Checksums on every block and segment; configurable skip-bad-records mode |
| Coordinator crash | Standby takes over from checkpointed task table |
| Disk full on reducer | Pre-check partition size from map indexes; split partition adaptively |

Retries are idempotent because every task writes to an attempt-scoped temp path and commits by rename.
`,
      `
- **Data scale:** add machines → more map/reduce parallelism; time ≈ data / (aggregate disk and network bandwidth).
- **Number of partitions** grows with data so each reducer's input fits in a few merge passes (~10-50 GB each).
- **Shuffle at PB scale:** remote shuffle services (Google's Dataflow shuffle, Spark ESS/Magnet) decouple shuffle storage from compute so workers can be preempted.
- **Single-machine path:** for < 1 TB, skip the cluster: one external merge sort is cheaper than cluster scheduling overhead.
- **Compression** (LZ4) on spill and shuffle trades CPU for 2-3x less I/O — a win when disk/network bound.
`,
      `
- **Network shuffle** is all-to-all: needs full bisection bandwidth; oversubscribed racks become the bottleneck → rack-aware placement, compression.
- **Disk seeks** from many small shuffle segments → merge map outputs per node, larger fetch sizes, SSDs for shuffle.
- **Skew** → one reducer gets 10x data → better sampling, heavy-key splitting.
- **Stragglers** dominate tail time → speculative execution, more, smaller tasks.
- **Output replication** triples write traffic → erasure coding.
- **CPU for comparisons** of 10^12 records: n log n ≈ 4 × 10^13 comparisons → key-prefix sort arrays, radix sort on fixed keys.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Partitioning | Hash (balanced, unordered) | **Range from sampling** | Range: required for global order |
| Single vs cluster | One box external sort | **Distributed sort** | Cluster above ~1 TB or when deadline matters |
| Intermediate data | Replicated in DFS | **Local disk, recompute on loss** | Cheaper; failures are rare |
| Merge | Many passes, small memory | **One pass with big fan-in** | Fan-in ≈ memory / buffer size |
| Shuffle | Pull from mappers | Push to shuffle service | Pull for simplicity; push at PB scale |
| Sort algorithm | Comparison sort | Radix sort on fixed keys | Radix when keys are fixed-width binary |
| Stragglers | Wait | **Speculative execution** | Small extra cost, big tail win |
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'Job submitter (CLI / pipeline)', kind: 'client' },
        { id: 'api', label: 'Sort Job API', kind: 'apigateway' },
        { id: 'coord', label: 'Job Coordinator (scheduler, retries)', kind: 'appserver' },
        { id: 'meta', label: 'Job/task state (Postgres)', kind: 'postgres' },
        { id: 'dfsin', label: 'Distributed file system (input blocks)', kind: 'filestorage' },
        { id: 'sampler', label: 'Sampler tasks (quantile boundaries)', kind: 'worker' },
        { id: 'mapper', label: 'Map workers (partition + sort + spill)', kind: 'worker' },
        { id: 'shuffle', label: 'Shuffle service (local disk map output)', kind: 'microservice' },
        { id: 'reducer', label: 'Reduce workers (k-way merge)', kind: 'worker' },
        { id: 'dfsout', label: 'Sorted output parts + manifest (object storage)', kind: 'objectstorage' },
        { id: 'events', label: 'Job events (Kafka)', kind: 'kafka' },
      ],
      edges: [
        { from: 'client', to: 'api', label: 'POST /jobs' },
        { from: 'api', to: 'coord', label: 'enqueue job' },
        { from: 'coord', to: 'meta', label: 'checkpoint tasks' },
        { from: 'coord', to: 'sampler', label: 'sample' },
        { from: 'sampler', to: 'dfsin', label: 'read samples' },
        { from: 'coord', to: 'mapper', label: 'assign map tasks' },
        { from: 'mapper', to: 'dfsin', label: 'read block (locality)' },
        { from: 'mapper', to: 'shuffle', label: 'spill partitions' },
        { from: 'reducer', to: 'shuffle', label: 'fetch partition segments' },
        { from: 'reducer', to: 'dfsout', label: 'write part-r' },
        { from: 'coord', to: 'events', label: 'job finished' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['globally sorted', 'partition', 'output', 'validation', 'skew', '100 tb'] },
      { dimension: 'API design', keywords: ['post /v1/jobs', 'comparator', 'partitions', 'status', 'cancel', 'manifest'] },
      { dimension: 'Database design', keywords: ['distributed file system', 'local disk', 'tasks', 'index', 'checkpoint', 'block'] },
      { dimension: 'Scalability', keywords: ['external merge sort', 'k-way merge', 'min-heap', 'sampling', 'range partition', 'shuffle'] },
      { dimension: 'Fault tolerance', keywords: ['retry', 'speculative execution', 'straggler', 're-run', 'atomic', 'rename'] },
      { dimension: 'Trade-offs', keywords: ['hash', 'range', 'recompute', 'radix', 'compression', 'erasure coding'] },
    ],
    followUps: [
      'How many merge passes does a single machine with 16 GB RAM need to sort 10 TB? Show the math.',
      'Half of all records have the same key. Walk through what happens and how you fix it.',
      'How large must the sample be so every partition is within 10% of the average size?',
      'A worker dies after finishing 300 map tasks but before reducers fetched its output. What exactly is re-run?',
      'How would you make the sort stable?',
      'How does Spark sortByKey or MapReduce TeraSort implement this?',
      'Records are variable length (1 B to 1 MB). What changes in the map-side sort buffer?',
    ],
    whatIf: [
      'The input is 10 PB instead of 100 TB, on the same 1,000 machines.',
      'The network is 4:1 oversubscribed between racks.',
      'Workers are preemptible spot VMs and 10% disappear every hour.',
      'The key is a UTF-8 string with a locale-aware comparator.',
      'The deadline drops from 1 hour to 10 minutes.',
    ],
    next: ['distributed-job-scheduler', 'cloud-data-migration'],
  },
  // ───────────────────────────────────────────── Job Scheduler
  {
    slug: 'distributed-job-scheduler',
    kind: 'HLD',
    title: 'Design a Job Scheduler',
    difficulty: 'Medium',
    tags: ['scheduling', 'message-queues', 'fault-tolerance', 'concurrency', 'scalability'],
    companies: ['Google', 'Amazon', 'Microsoft', 'DoorDash', 'Netflix', 'Atlassian'],
    summary: 'Design a distributed cron + one-off job scheduler that runs 10M jobs/day on time, exactly once logically, with retries and DAG dependencies.',
    statement: `## Design a Distributed Job Scheduler

Build an internal platform (think **cron at scale, Airflow, AWS EventBridge Scheduler, Netflix Maestro**) where teams register jobs that run either **once at a given time** ("send this reminder at 09:00 tomorrow") or **on a recurring schedule** (cron expression, e.g. every 5 minutes). Jobs execute as containers or HTTP callbacks on a worker fleet.

**Scale to design for**
- **50M registered schedules**, **10M executions/day** on average
- Bursty: **top-of-the-hour spikes** where 500k jobs are due in the same minute
- Jobs last from 1 second to 6 hours
- A job should start within **2 seconds** of its scheduled time (p99)

**Features**
- Create / update / pause / delete jobs; cron and one-off triggers with time zones
- Retries with exponential backoff, timeouts, max attempts, alerting on failure
- **At-most-one concurrent run per job** (no double execution of a schedule tick)
- Optional **DAG dependencies** (job B runs after A succeeds)
- Execution history and logs per run

**Focus on:** how you find due jobs efficiently without scanning 50M rows, how you avoid running a job twice when scheduler nodes fail, how you handle the top-of-hour thundering herd, and how workers report status.

**Out of scope:** the container runtime itself (assume Kubernetes or a worker agent), building a full data-pipeline UI.`,
    functional: [
      'Register a job: payload (container image + args or HTTP target), trigger (one-off time or cron + time zone), retry policy, timeout',
      'Update, pause, resume and delete jobs; trigger a run manually',
      'Execute each scheduled occurrence on a worker within 2 s of its due time',
      'Retry failed runs with exponential backoff up to max attempts; mark FAILED and alert after that',
      'Guarantee at most one active run per (job, scheduled time); optional concurrency policy (skip / queue / replace)',
      'Support DAG dependencies between jobs',
      'Store run history (status, attempts, start/end, worker, exit code, log link) queryable per job',
    ],
    nonFunctional: [
      '10M executions/day (≈ 115/s avg), 500k due in one minute at peak (≈ 8.3k/s)',
      'p99 start delay < 2 s after the scheduled time',
      'No lost schedules: an accepted job definition is durable (RPO 0)',
      'Effectively-once execution per occurrence (at-least-once dispatch + idempotent run ids)',
      'Scheduler availability 99.99%; tolerate node and AZ failure',
      'Scale to 500M schedules without redesign',
    ],
    clarifyingQuestions: [
      { q: 'Exactly-once execution, or is at-least-once acceptable?', a: 'Jobs must not run twice for the same occurrence in normal operation; we provide a stable run id so job code can dedupe in rare failure cases (at-least-once dispatch + idempotency).' },
      { q: 'What is the timing precision?', a: 'Second-level precision; start within 2 s p99. Sub-second precision is not needed.' },
      { q: 'What happens to missed runs if the system was down?', a: 'Configurable misfire policy: run once immediately (default), run all missed, or skip.' },
      { q: 'Who executes the job?', a: 'A worker fleet (Kubernetes pods or agents) pulls work; the scheduler only decides when and dispatches.' },
      { q: 'Do jobs depend on each other?', a: 'Some do (DAGs up to ~100 nodes). Most are independent.' },
      { q: 'Multi-tenant?', a: 'Yes, many teams; per-team quotas on concurrent runs so one team cannot starve others.' },
    ],
    hints: [
      'Separate "what to run" (job definitions) from "when to run" (the next fire time) from "running it" (workers). What does each store?',
      'Scanning 50M rows every second is too slow. How can you index jobs by next_run_time and only look at the next few seconds?',
      'Multiple scheduler nodes for availability: how do you make sure only one of them dispatches a given job occurrence? Think partition ownership with leases, or a conditional update.',
      'Do not let the scheduler call workers directly: put due runs onto a queue partitioned by tenant, and let workers pull with visibility timeouts.',
      'Top of the hour: 500k jobs due at 09:00:00. Pre-load jobs due in the next minute into memory (or a time-bucketed queue) and spread dispatch; add jitter for jobs that allow it.',
      'Failure cases: scheduler dies after enqueuing but before marking dispatched; worker dies mid-run. Use a run id = hash(jobId, scheduledTime), heartbeats, and timeouts to recover safely.',
    ],
    sections: sections(
      `
- **Job definition CRUD:** one-off and cron triggers, time zone, payload, retry/timeout policy, concurrency policy.
- **Triggering:** compute next fire time, dispatch on time (≤ 2 s), misfire handling.
- **Execution:** workers pull runs, heartbeat, report status; retries with backoff; timeouts.
- **Dependencies:** DAG runs triggered when upstream succeeds.
- **History & observability:** runs table, logs, alerts.
- **Out of scope:** container runtime internals, workflow UI.
`,
      `
~~~
Job definitions: 50M × 2 KB (payload, policy, metadata) ≈ 100 GB
Runs/day:        10M × 500 B ≈ 5 GB/day → 1.8 TB/year (keep 90 days hot ≈ 450 GB, rest archived to S3)
Logs:            10M runs × avg 50 KB = 500 GB/day → object storage, not the DB
~~~

**Due-time index:** 50M entries × (job_id 16 B + next_run 8 B + shard 4 B) ≈ 1.4 GB — small enough for an indexed table or Redis sorted sets.

**Workers:** average run 2 minutes → concurrency = 115 runs/s × 120 s ≈ **14k concurrent runs**, peak maybe 100k → worker fleet sized by teams' quotas and autoscaled.
`,
      `
~~~
Executions avg    = 10M / 86,400 ≈ 115/s
Top-of-hour spike = 500k due at hh:00 → if dispatched within 60 s ≈ 8.3k/s; within 2 s would be 250k/s (unrealistic)
API writes        = job create/update ~ 1M/day ≈ 12/s
Status updates    = 3 per run (started, heartbeat(s), finished) ≈ 350/s avg, 25k/s peak
~~~

The spike drives the design: **dispatch capacity ~10-20k/s** with pre-fetching, plus allowing jobs to declare **jitter** ("anytime in the first 5 min of the hour") which spreads 500k jobs to ~1.7k/s.

API read traffic (UI, history) is small: ~100 QPS.
`,
      `
~~~http
POST /v1/jobs
{
  "name": "daily-invoice-export",
  "trigger": { "type": "cron", "expr": "0 9 * * MON-FRI", "timezone": "Europe/London", "jitterSec": 300 },
  "target": { "type": "container", "image": "registry/invoices:1.4", "args": ["--date={{scheduled_date}}"] },
  "retry": { "maxAttempts": 5, "backoff": "exponential", "initialSec": 30, "maxSec": 3600 },
  "timeoutSec": 3600,
  "concurrency": "forbid",           // forbid | allow | replace
  "misfire": "run_once",             // run_once | run_all | skip
  "dependsOn": []
}
Idempotency-Key: <uuid>
→ 201 { "jobId": "job_7Qx", "nextRunAt": "2026-12-28T09:03:12Z" }

PATCH  /v1/jobs/{id}            (change trigger/payload; recomputes next_run_at)
POST   /v1/jobs/{id}:pause | :resume | :run-now
DELETE /v1/jobs/{id}
GET    /v1/jobs/{id}/runs?status=FAILED&cursor=...
GET    /v1/runs/{runId}         → { status, attempt, startedAt, worker, exitCode, logUrl }
~~~

**Worker protocol:** POST /v1/runs:lease {workerId, capacity} → runs[]; POST /v1/runs/{runId}:heartbeat; POST /v1/runs/{runId}:complete {status, exitCode}.
`,
      `
| Data | Store | Why |
|---|---|---|
| Job definitions | **Postgres** (sharded by job_id, or CockroachDB/Spanner) | Transactions for create/update + next_run_at, rich queries for UI |
| Due-time index | **next_run_at index in the same DB**, partitioned into shards; optionally mirrored in **Redis sorted sets** per shard | Range query "due in next N seconds" is O(log n + k) |
| Ready-to-run queue | **Kafka or SQS** partitioned by tenant | Buffer spikes, decouple dispatch from execution, retries |
| Run history | **Cassandra/DynamoDB** (time-series by job) or partitioned Postgres | High write rate, query by job_id + time |
| Logs | **S3** | Large, cheap, write-once |
| Locks / shard leases | **etcd / ZooKeeper** | Strongly consistent leases with TTL |
`,
      `
~~~sql
jobs (
  job_id        UUID PRIMARY KEY,
  tenant_id     BIGINT,
  name          TEXT,
  trigger_type  TEXT,            -- 'cron' | 'once'
  cron_expr     TEXT, timezone TEXT, jitter_sec INT,
  target        JSONB, retry_policy JSONB, timeout_sec INT,
  concurrency   TEXT, misfire TEXT,
  status        TEXT,            -- ACTIVE | PAUSED | DELETED
  next_run_at   TIMESTAMPTZ,     -- NULL when paused/finished
  shard_id      INT,             -- hash(job_id) % 1024
  version       BIGINT           -- optimistic concurrency
);
CREATE INDEX jobs_due ON jobs (shard_id, next_run_at) WHERE status = 'ACTIVE';

runs (
  run_id        TEXT PRIMARY KEY,  -- hash(job_id || scheduled_at): deterministic, dedupes double dispatch
  job_id        UUID, scheduled_at TIMESTAMPTZ,
  attempt       INT, status TEXT,  -- QUEUED | RUNNING | SUCCEEDED | FAILED | TIMED_OUT
  worker_id     TEXT, lease_until TIMESTAMPTZ,
  started_at    TIMESTAMPTZ, finished_at TIMESTAMPTZ, exit_code INT, log_url TEXT
);
-- UNIQUE (job_id, scheduled_at) guarantees one run per occurrence

dag_edges (parent_job_id, child_job_id)
~~~
`,
      `
**Components**
1. **Job API service** (stateless): validates cron, writes jobs + computes next_run_at in one transaction.
2. **Scheduler nodes:** the 1,024 shards are divided among scheduler nodes via **leases in etcd** (each shard owned by exactly one node). Each node, every second, queries its shards: due within the next 30 s → loads them into an in-memory **timing wheel / min-heap**.
3. When an entry fires: in one DB transaction **INSERT run (run_id unique)** and **UPDATE jobs SET next_run_at = next cron time WHERE job_id = ? AND version = ?**; then publish the run to the **ready queue** (outbox pattern so publish and DB commit cannot diverge).
4. **Ready queue** (Kafka/SQS) partitioned by tenant/priority.
5. **Executor / dispatcher** consumes ready runs, enforces per-tenant concurrency quotas, places them on **workers** (Kubernetes Jobs or agent pull).
6. **Workers** heartbeat every 10 s; on completion report status → **run status service** updates runs and triggers retries or DAG children.
7. **Reaper:** finds RUNNING runs whose lease_until passed → mark TIMED_OUT/lost and retry.
8. **Notifications** on failure (Slack/PagerDuty), metrics on start delay.
`,
      `
- **In-memory timing wheel** per scheduler node holding jobs due in the next 30-60 s → firing is O(1) and does not hit the DB at the exact second.
- **Redis sorted set per shard** (score = next_run_at) as an optional faster due-index: ZRANGEBYSCORE shard:17 -inf now+30 LIMIT 1000.
- **Parsed cron cache:** cron expressions are parsed once per job update, not on every tick.
- **Job definition cache** in dispatchers (payload/target), invalidated on update via a change event.
- **Do not cache run state** for correctness decisions — uniqueness of run_id lives in the DB.
`,
      `
- **Shard-based work partitioning** instead of a request load balancer: 1,024 logical shards spread across scheduler nodes by lease; adding a node causes a rebalance of shard leases (consistent hashing or a coordinator assignment).
- **API tier** behind an L7 load balancer (round-robin, stateless).
- **Workers pull** from the ready queue → natural load balancing: idle workers take more work.
- **Fairness:** per-tenant queues or weighted fair queuing in the dispatcher so one team's 200k jobs at 09:00 do not delay everyone else.
- **Jitter** for jobs that allow it spreads the top-of-hour herd.
`,
      `
- **Ready queue** decouples "it is time" from "a worker is free": schedulers can enqueue 500k runs in a minute while workers drain at their own pace.
- **Kafka** (partitioned by tenant) for throughput and replay, or **SQS** for per-message visibility timeouts; both work — SQS-style per-message ack maps naturally to runs.
- **Outbox pattern:** the scheduler writes the run row and an outbox row in the same DB transaction; a relay publishes the outbox to the queue → no run is lost or created without a message.
- **Retry queue / delayed messages:** failed runs re-enqueued with visible_at = now + backoff.
- **Status events** (RUN_STARTED, RUN_SUCCEEDED, RUN_FAILED) on an event bus → DAG engine, alerting, analytics consume them.
- **DLQ** for runs that exhaust retries, so operators can inspect and redrive.
`,
      `
- **jobs table sharded by shard_id = hash(job_id) % 1024** (logical shards mapped to a few physical DB clusters).
- Each logical shard is owned by one scheduler node at a time → no two nodes scan the same rows.
- **Due index per shard:** (shard_id, next_run_at) → each node's query only touches its shards.
- **Runs table** partitioned by job_id (Cassandra) or by time range (Postgres partitions per day) so old runs are dropped by detaching partitions.
- Hot tenants do not create hot shards because shard = hash(job_id), not tenant.
- Rebalancing logical shards between nodes is just moving a lease; moving between DB clusters uses online migration.
`,
      `
- **Postgres** primary + synchronous replica in another AZ (RPO 0 for job definitions) + async replicas for UI reads.
- **etcd** 3/5 nodes for shard leases.
- **Kafka** RF=3, acks=all for the ready queue.
- **Run history** in Cassandra with RF=3.
- Multi-region: active-passive — standby region replicates jobs; on failover scheduler nodes in the standby region acquire shard leases and use the misfire policy for occurrences missed during the switch.
`,
      `
Not applicable to scheduling: jobs and their state are internal, and no user-facing static content is in the hot path.

Minor uses:
- The **web console** (job list, run history UI) static assets are served from a CDN.
- **Container images** for jobs are pulled from a registry with regional mirrors / pull-through caches — an internal CDN-like layer that matters a lot at the top of the hour when thousands of pods start at once (pre-pull popular images onto nodes).
- **Logs** are served from S3 via pre-signed URLs.
`,
      `
- **One run per occurrence:** run_id = hash(job_id, scheduled_at) with a **UNIQUE** constraint → even if two scheduler nodes fire the same occurrence (e.g. during a lease handover), the second INSERT fails and nothing is enqueued twice.
- **Shard leases with fencing tokens:** a scheduler whose lease expired (GC pause) has an old token; DB updates include WHERE lease_token = current → stale owner cannot advance next_run_at.
- **Optimistic concurrency** on jobs.version so a concurrent PATCH and a firing do not clobber each other.
- **Worker side:** at-least-once dispatch means a run can be delivered twice (queue redelivery) → the worker claims the run with UPDATE runs SET status='RUNNING', worker_id=? WHERE run_id=? AND status='QUEUED'; the loser exits.
- **Job code** gets the run_id as an idempotency key for its side effects.
- History/UI reads may be slightly stale (replica reads).
`,
      `
- Stateless API and dispatchers; scheduler nodes hold only leases + in-memory timing wheels rebuilt from the DB in seconds.
- **Lease TTL 10 s:** if a scheduler node dies, its shards are re-acquired by others within ~10 s; due runs from that window fire late (misfire policy) — start-delay SLO allows this rare blip.
- Multi-AZ DB, queue and etcd.
- **Degradation:** if the ready queue is down, schedulers keep advancing in the DB only via the outbox (runs are not lost, just delayed).
- Per-tenant isolation: a tenant flooding the system hits its quota rather than taking down the scheduler.
`,
      `
| Failure | Handling |
|---|---|
| Scheduler node crash | Shard leases expire → other nodes take over; unique run_id prevents double fire |
| Crash after DB commit, before publish | Outbox relay publishes later |
| Worker crash mid-run | Heartbeats stop → reaper marks lost after lease_until → retry with attempt+1 |
| Job hangs | timeoutSec enforced by worker agent + reaper; killed and retried |
| Downstream dependency outage | Exponential backoff with jitter, max attempts, then DLQ + alert |
| Clock skew between nodes | Use DB/NTP time; fire based on server time with ±1 s tolerance; never rely on client clocks |
| DST change | Store time zone; compute next fire in that zone (02:30 on a spring-forward day: run at 03:00 or skip per policy) |
| Region outage | Failover region, misfire policy decides missed runs |
`,
      `
- **More schedules:** add logical shards' physical capacity and scheduler nodes; each node handles ~50k schedules per second of lookahead.
- **More executions:** scale the ready queue partitions and the worker fleet; dispatcher autoscaled on queue lag.
- **Top-of-hour:** lookahead pre-loading (enqueue runs a few seconds early with a not-before timestamp), jitter, and pre-warmed workers/images.
- **DAGs:** a separate DAG engine tracks run state per DAG instance and enqueues children when parents finish — scales independently.
- At 500M schedules: 4,096 logical shards across more DB clusters; the design is unchanged.
`,
      `
- **DB scan for due jobs** → partial index on next_run_at per shard + in-memory timing wheel; never full scans.
- **Thundering herd at :00** → jitter, early enqueue, fair queuing, worker pre-warming.
- **Status update writes** at peak 25k/s → batch heartbeats, write run history to Cassandra, keep only current state in the hot DB.
- **Single tenant hogging workers** → per-tenant concurrency limits.
- **Container start latency** (image pull 10-60 s) can dwarf the 2 s SLO → define SLO as "dispatched within 2 s", warm pools for latency-sensitive jobs.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Finding due jobs | Poll DB every second | **Time-indexed shards + in-memory timing wheel** | Both: DB is source of truth, wheel for precision |
| Coordination | Single leader scheduler | **Sharded with leases** | Shards: scale + fast failover |
| Exactly-once | Distributed transaction with worker | **Unique run_id + idempotent jobs** | Simpler, robust |
| Dispatch | Scheduler calls workers (push) | **Queue + workers pull** | Absorbs spikes, natural load balancing |
| Queue | Kafka (throughput) | SQS/RabbitMQ (per-message ack) | Either; per-message ack fits runs |
| Misfires | Run all missed | **Run once** default | Avoid storms after an outage |
| Store | Postgres | Cassandra | Postgres for definitions, Cassandra for history |
`,
    ),
    reference: {
      nodes: [
        { id: 'client', label: 'Team services / console', kind: 'client' },
        { id: 'lb', label: 'Load Balancer', kind: 'loadbalancer' },
        { id: 'api', label: 'Job API service', kind: 'microservice' },
        { id: 'db', label: 'Jobs DB (Postgres, next_run_at index)', kind: 'postgres' },
        { id: 'etcd', label: 'Shard lease store (etcd)', kind: 'microservice' },
        { id: 'sched', label: 'Scheduler nodes (timing wheel per shard)', kind: 'appserver' },
        { id: 'queue', label: 'Ready queue (Kafka, per tenant)', kind: 'kafka' },
        { id: 'dispatch', label: 'Dispatcher (quotas, placement)', kind: 'microservice' },
        { id: 'workers', label: 'Worker fleet (Kubernetes jobs)', kind: 'worker' },
        { id: 'runs', label: 'Run history (Cassandra)', kind: 'cassandra' },
        { id: 'logs', label: 'Run logs (S3)', kind: 's3' },
        { id: 'notify', label: 'Failure alerts', kind: 'notification' },
      ],
      edges: [
        { from: 'client', to: 'lb', label: 'HTTPS' },
        { from: 'lb', to: 'api', label: 'create/update job' },
        { from: 'api', to: 'db', label: 'write job + next_run_at' },
        { from: 'sched', to: 'etcd', label: 'acquire shard leases' },
        { from: 'sched', to: 'db', label: 'query due, insert run' },
        { from: 'sched', to: 'queue', label: 'enqueue run (outbox)' },
        { from: 'queue', to: 'dispatch', label: 'consume' },
        { from: 'dispatch', to: 'workers', label: 'start run' },
        { from: 'workers', to: 'runs', label: 'heartbeat / status' },
        { from: 'workers', to: 'logs', label: 'upload logs' },
        { from: 'runs', to: 'notify', label: 'on failure' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['cron', 'one-off', 'retry', 'timeout', 'dag', 'misfire', 'time zone'] },
      { dimension: 'API design', keywords: ['post /v1/jobs', 'idempotency', 'pause', 'run-now', 'heartbeat', 'lease'] },
      { dimension: 'Database design', keywords: ['next_run_at', 'run_id', 'unique', 'shard_id', 'postgres', 'cassandra'] },
      { dimension: 'Scalability', keywords: ['shard', 'timing wheel', 'jitter', 'top-of-hour', 'ready queue', 'workers pull'] },
      { dimension: 'Fault tolerance', keywords: ['lease', 'reaper', 'outbox', 'backoff', 'dlq', 'failover'] },
      { dimension: 'Concurrency', keywords: ['fencing', 'optimistic', 'version', 'double', 'idempotent', 'at-least-once'] },
      { dimension: 'Trade-offs', keywords: ['single leader', 'push', 'pull', 'exactly-once', 'kafka', 'sqs'] },
    ],
    followUps: [
      'Two scheduler nodes both believe they own shard 17 for 5 seconds. What prevents a double run?',
      '500k jobs are due at 09:00:00 exactly. Walk me through the next 60 seconds.',
      'How do you compute the next fire time for "0 2 * * *" in a time zone that springs forward at 02:00?',
      'A worker is network-partitioned but still running the job while the reaper retries it elsewhere. What happens?',
      'How would you implement DAG dependencies with fan-in (C runs after both A and B)?',
      'How do you migrate 50M schedules to a new database with no missed or doubled runs?',
      'How would you guarantee a job never runs concurrently with itself if it takes longer than its interval?',
    ],
    whatIf: [
      'The scheduler cluster is down for 30 minutes and comes back.',
      'A team registers 5M jobs all with "* * * * *" (every minute).',
      'The ready queue is healthy but the worker fleet has 0 free capacity for 10 minutes.',
      'A bad deploy computes next_run_at one hour late for all jobs in one time zone.',
      'Product wants second-level cron (every 10 seconds) for 1M jobs.',
    ],
    next: ['distributed-queue-rabbitmq', 'hld-notification-service'],
  },
  // ───────────────────────────────────────────── Data migration to cloud
  {
    slug: 'cloud-data-migration',
    kind: 'HLD',
    title: 'Create a System to Migrate Large Data to Google Cloud',
    difficulty: 'Hard',
    tags: ['data-transfer', 'fault-tolerance', 'consistency', 'batch-processing', 'storage'],
    companies: ['Google', 'OCI'],
    summary: 'Design a resumable, verifiable service that moves 10 PB of files and live databases from on-prem into Google Cloud with minimal downtime.',
    statement: `## Design a System to Migrate Large Data to Google Cloud

A large enterprise customer is moving from its own data centers to **Google Cloud**. Design the managed migration service (think **Storage Transfer Service, Transfer Appliance, Database Migration Service**) that moves:

- **10 PB of files / objects** (2 billion files, from 1 KB to 5 TB each) from on-prem NFS/HDFS and S3-compatible stores into **Google Cloud Storage (GCS)**
- **50 TB of live OLTP databases** (MySQL/Postgres) into **Cloud SQL / Spanner** with **< 5 minutes of write downtime** at cutover

**Constraints**
- The customer has a **10 Gbps** dedicated interconnect, of which migration may use **at most 7 Gbps** during business hours
- Data keeps changing during migration (files added/modified, DB writes continue)
- Every byte must be **verified** (checksums) and the migration must be **resumable** after any failure
- Data is sensitive: encrypted in transit and at rest; customer-managed keys

**What the interviewer wants to see**
- Back-of-envelope: is online transfer even feasible for 10 PB, and when do you ship physical appliances?
- Architecture: control plane (job planning, scheduling) vs data plane (transfer agents near the source)
- Chunking, parallelism, bandwidth throttling, retries, checksum verification, incremental re-sync
- Database migration: snapshot + **change data capture (CDC)** replay, cutover, rollback

**Out of scope:** application refactoring, compute migration (VMs), schema redesign.`,
    functional: [
      'Create a migration job: source (NFS, HDFS, S3-compatible, database), destination (GCS bucket / Cloud SQL / Spanner), filters, schedule',
      'Discover and inventory the source: list files with size, mtime and checksum; estimate time and cost',
      'Transfer data in parallel with resumable chunked uploads; throttle to a bandwidth limit per time window',
      'Verify every object with CRC32C/MD5 end to end; report and retry mismatches',
      'Incremental sync: re-run to copy only new/changed files until cutover',
      'Database migration: initial snapshot + continuous CDC replication + cutover with minimal downtime',
      'Offline path: ship Transfer Appliances for bulk data and reconcile with online deltas',
      'Progress dashboard, per-file error report, audit log of what was copied when',
    ],
    nonFunctional: [
      'Sustain ≥ 6 Gbps (≈ 750 MB/s) over the 10 Gbps link, respecting a configurable cap',
      'Zero silent corruption: 100% of objects checksum-verified',
      'Resumable: any agent or network failure resumes from the last completed chunk, not from scratch',
      'DB cutover write downtime < 5 minutes; replication lag < 10 s before cutover',
      'Encryption in transit (TLS 1.3) and at rest (CMEK); least-privilege service accounts',
      'Handle 2B files without a single-machine metadata bottleneck',
    ],
    clarifyingQuestions: [
      { q: 'How much bandwidth do we really have and for how long?', a: '10 Gbps link, 7 Gbps allowed in business hours and the full 10 Gbps at night/weekends. Target finishing within ~4 months.' },
      { q: 'Does the source keep changing during migration?', a: 'Yes. Roughly 1% of files change per day and the databases take continuous writes. We need incremental sync and a cutover window.' },
      { q: 'What is the file size distribution?', a: 'Long tail: 2B files; 90% are under 1 MB (small-file overhead matters), a few thousand are over 1 TB.' },
      { q: 'Can we ship physical devices?', a: 'Yes, Transfer Appliances (~300 TB usable each) can be shipped; round-trip ~2-3 weeks.' },
      { q: 'What downtime is acceptable for databases?', a: 'Under 5 minutes of write unavailability at cutover, with a rollback path for 24 hours.' },
      { q: 'Do we need to preserve metadata?', a: 'Yes: POSIX mtime, permissions and owners mapped to object metadata; directory structure preserved in object names.' },
    ],
    hints: [
      'Do the math first: how many days does 10 PB take at 7 Gbps? Does that change your plan?',
      'Split the problem: a cloud-side control plane that plans and tracks work, and agents running next to the source that move bytes. Why must the agents be near the source?',
      'Break the work into units: listing shards, files, and for large files chunks. Where do you keep the state for 2B work items so you can resume?',
      'How do you prove the copy is correct? Think per-chunk and whole-object checksums (CRC32C) compared end to end, and a final reconciliation listing.',
      'The source keeps changing. How do you do repeated incremental passes and a final short delta before cutover?',
      'For databases: dump a consistent snapshot at a known log position (binlog/LSN), load it, then replay CDC from that position until lag is near zero; then freeze writes, drain, switch traffic.',
    ],
    sections: sections(
      `
- **Sources:** on-prem NFS/HDFS, S3-compatible stores, MySQL/Postgres.
- **Destinations:** GCS buckets, Cloud SQL / Spanner.
- **Core flows:** inventory → plan → bulk copy (online and/or appliance) → verify → incremental re-sync → cutover → rollback window.
- **Must have:** resumability, checksum verification, bandwidth throttling, encryption, audit and progress reporting.
- **Out of scope:** VM/compute migration, app changes, schema redesign.
`,
      `
**Is online transfer feasible?**

~~~
10 PB = 10 × 10^15 B = 8 × 10^16 bits
At 7 Gbps effective      : 8 × 10^16 / 7 × 10^9 ≈ 11.4M s ≈ 132 days
At 10 Gbps nights/weekends: blended ~8.5 Gbps ≈ 109 days
~~~

~4 months with a perfectly saturated link and zero retries → **too tight**. Plan a **hybrid**:
- Ship **Transfer Appliances** for the cold bulk: 8 PB / 300 TB ≈ **27 appliances** (in 3 waves of ~9), ~3 weeks per wave.
- Online path handles the remaining 2 PB (~26 days at 7 Gbps) plus deltas.

**Deltas:** if 1% of *bytes* changed daily that would be 100 TB/day, more than the link carries (7 Gbps ≈ 75 TB/day). The clarification says 1% of **files** change, and they are mostly small → ~5 TB/day of changed bytes, which fits in ~7% of the link.

**Metadata:** 2B files × ~300 B (path, size, mtime, checksum, state) ≈ **600 GB** of manifest — needs a distributed store, not a single SQLite file.

**Database:** 50 TB snapshot over a dedicated slice of 2 Gbps ≈ 2.3 days; CDC at, say, 20 MB/s of binlog is small.
`,
      `
~~~
Target throughput     = 750 MB/s (6 Gbps)
Small files (90% count, ~10% bytes): 1.8B files × avg 100 KB
  → to move 75 MB/s of small files we need 750 files/s
  → per-file overhead (open, stat, HTTP request, checksum) ~50 ms → ≥ 40 concurrent streams just for small files
Large files: chunk into 64 MB parts → 675 MB/s / 64 MB ≈ 10 parts/s
~~~

**Agents:** one agent VM with 2 × 10 GbE and a fast NFS client handles ~300-500 MB/s → **4-6 agents** for the online path (more for redundancy).

**Control-plane traffic:** 2B work items → agents lease in **batches of 1,000 files** → 2M lease calls total; at 750 files/s ≈ 1 lease call/s. Status updates batched the same way.

**Listing:** listing 2B files over NFS at ~20k entries/s per lister → 28 hours with 1 lister, ~1.5 hours with 20 parallel listers (shard by directory).
`,
      `
~~~http
POST /v1/transferJobs
{
  "source": { "type": "posix", "rootPath": "/mnt/nfs/finance", "agentPool": "dc1-pool" },
  "sink":   { "type": "gcs", "bucket": "acme-finance-archive", "prefix": "nfs/finance/" },
  "options": {
    "overwrite": "if-different",          // compare size+mtime+crc32c
    "deleteFromSink": false,
    "preserveMetadata": ["mtime", "mode", "uid", "gid"],
    "includePrefixes": [], "excludePrefixes": ["tmp/"]
  },
  "bandwidth": [ { "days": "MON-FRI", "hours": "08-20", "limitMbps": 7000 },
                 { "default": true, "limitMbps": 10000 } ],
  "schedule": { "repeatEvery": "24h" }    // incremental passes
}
→ 201 { "jobId": "tj-42", "status": "PLANNING" }

GET  /v1/transferJobs/{id}/operations/{opId}  → { bytesCopied, filesCopied, filesFailed, etaHours, throughputMBps }
GET  /v1/transferJobs/{id}/operations/{opId}/errors?cursor=
POST /v1/transferJobs/{id}:pause | :resume | :cancel

POST /v1/dbMigrations { source: {engine:"mysql", host, binlog:true}, target: {type:"cloudsql", instance}, mode:"continuous" }
POST /v1/dbMigrations/{id}:promote      (cutover)
~~~

**Agent ↔ control plane (gRPC, mTLS):** LeaseWork(agentId, capacity) → WorkBatch; ReportProgress(batchId, results[{path, bytes, crc32c, status}]); Heartbeat.
`,
      `
| Data | Store | Why |
|---|---|---|
| Destination objects | **Google Cloud Storage** | Durable (11 nines), supports resumable/composite uploads and CRC32C |
| Manifest / work items (2B rows) | **Cloud Spanner** or **Bigtable** | Horizontally scalable, strongly consistent row updates for leases; Spanner if we want SQL + transactions |
| Job definitions, operations | **Spanner / Cloud SQL** | Small relational data |
| Agent coordination events | **Pub/Sub** | Fan-out of work notifications, decoupling |
| Audit log | **Cloud Logging → BigQuery** | Immutable, queryable compliance trail |
| DB target | **Cloud SQL** (lift-and-shift MySQL/Postgres) or **Spanner** (if they need global scale) | Matches the source engine to keep CDC simple |

A single Postgres for 2B work items would become the bottleneck for lease updates (~10k updates/s at peak with retries), so the manifest goes into a horizontally scalable store.
`,
      `
**Manifest (Spanner, interleaved by job):**

~~~sql
TransferJobs(job_id STRING PK, tenant_id, source JSON, sink JSON, options JSON, status, created_at)
Operations(job_id, op_id, pass_no INT64, started_at, status, bytes_copied, files_copied) PRIMARY KEY (job_id, op_id)
WorkItems(
  job_id, op_id, item_id STRING,        -- item_id = hash(path) to spread writes
  path STRING, size INT64, src_mtime TIMESTAMP, src_crc32c STRING,
  state STRING,                          -- PENDING | LEASED | COPIED | VERIFIED | FAILED | SKIPPED
  lease_owner STRING, lease_until TIMESTAMP, attempts INT64,
  dst_generation INT64, dst_crc32c STRING, error STRING
) PRIMARY KEY (job_id, op_id, item_id), INTERLEAVE IN PARENT Operations
Chunks(job_id, op_id, item_id, chunk_no, offset, length, crc32c, state)   -- only for files > 64 MB
~~~

**Object metadata in GCS:** x-goog-meta-mtime, -mode, -uid, -gid, -src-crc32c.

**DB migration state:** dbMigrations(id, source_position (binlog file:pos / LSN), replication_lag_s, phase: SNAPSHOT | CDC | CUTOVER | DONE).
`,
      `
**Control plane (in Google Cloud):** Transfer API → **Planner** (shards the namespace into listing tasks, builds work items) → **Work scheduler** (leases batches to agents, enforces bandwidth schedule, tracks progress) → **Verifier/Reconciler** → dashboard, alerts.

**Data plane (on-prem, near the source):** a pool of **transfer agents** (containers on VMs with access to the NFS/HDFS mounts). Agents:
1. Lease a batch of work items.
2. Read files, compute **CRC32C while streaming**, upload to GCS over the interconnect via **resumable uploads** (large files split into 64 MB parallel parts, then **compose**).
3. Compare GCS's server-computed CRC32C with the source CRC; mark VERIFIED or FAILED.
4. Report results in batches; heartbeat their leases.

**Offline path:** **Transfer Appliances** loaded on-prem by the same agent software (it writes encrypted data + a manifest), shipped to Google, ingested into the same bucket; the manifest marks those items COPIED and the online pass verifies and then copies only deltas.

**Database path:** **DB Migration Service**: consistent snapshot dump (mysqldump --single-transaction / pg_dump with exported snapshot) at log position P → parallel load into Cloud SQL → CDC reader streams binlog/WAL from P → apply to target → lag monitoring → cutover.

Everything is reported to **Cloud Monitoring** and an audit trail in **BigQuery**.
`,
      `
- **Source stat cache:** agents cache directory listings (path → size, mtime) for the current pass to avoid re-stat storms on NFS.
- **Previous-pass manifest** acts as a cache for incremental sync: a file whose (size, mtime) matches the last VERIFIED row is skipped without reading it; only changed files are re-read and re-checksummed.
- **Destination listing cache:** list the GCS prefix once per pass (or use the manifest) rather than HEAD per object.
- **Credential and token caching** in agents (short-lived OAuth tokens refreshed before expiry).
- No read cache in front of GCS is needed for the migration itself.
`,
      `
- **Agents pull work** (lease batches) → faster agents take more work; adding an agent increases throughput without reconfiguration.
- **Bandwidth governor:** the scheduler gives each agent a token-bucket budget (e.g. 7 Gbps / 6 agents) and adjusts every 10 s based on observed throughput and the time-of-day schedule.
- **Mixed batches:** each agent works on a mix of large-file chunks (throughput) and small files (latency-bound) to keep the pipe full.
- **Multiple interconnect links / VLAN attachments** with ECMP, and multiple GCS upload endpoints; parallel TCP streams to overcome per-stream latency limits (BDP: 10 Gbps × 20 ms RTT = 25 MB in flight needed).
- Control plane APIs behind Google's load balancers, stateless.
`,
      `
- **Pub/Sub topics** notify agents that new work batches exist (otherwise they long-poll the scheduler).
- **Change notifications from the source:** where available (HDFS inotify, S3 event notifications, NFS change journals), stream changed paths into a **Pub/Sub** topic → incremental work items immediately, reducing the final delta.
- **CDC stream for databases:** binlog/WAL events flow through a durable queue (Pub/Sub or Kafka via Datastream) so the target apply can lag, restart, and replay from a checkpoint.
- **Result events** (item verified/failed) published for the dashboard and BigQuery audit sink.
- Retries for failed items are re-enqueued with backoff.
`,
      `
- **Namespace sharding for listing:** split the source tree by top-level directories (and recursively for huge directories) into ~10k listing shards processed in parallel.
- **Work items keyed by hash(path)** in Spanner → writes spread evenly, no hotspot on lexicographic paths.
- **Large files** sharded into 64 MB chunks uploaded in parallel (GCS parallel composite uploads / XML multipart), then composed into one object.
- **Small files** batched 1,000 per lease to amortize control-plane overhead; optionally packed into tar archives when the customer agrees (objects then need unpacking).
- **Databases:** split the snapshot load by table and by primary-key range for parallel load; CDC applied per table with ordering preserved per primary key.
`,
      `
- **GCS** stores objects redundantly (multi-zone or dual-region buckets, as the customer chooses) — no extra replication needed by us.
- **Manifest in Spanner:** synchronous multi-zone replication; regional or multi-regional instance.
- **Agents are stateless:** all progress is in the manifest; a lost agent loses only its leased batch, which is re-leased after the lease expires.
- **Database:** CDC is itself replication: source → target continuous replication until cutover; after cutover optionally run **reverse replication** (target → source) for the rollback window.
- **Appliances:** data encrypted on device; the source data remains on-prem until the bucket copy is verified, so a lost appliance is a re-copy, not data loss.
`,
      `
A CDN is the wrong tool for ingest: CDNs cache content **outbound** to users. Migration is a one-way, bulk **inbound** flow to storage.

What fills the "network edge" role instead:
- **Dedicated / Partner Interconnect** (private 10-100 Gbps links into Google's network edge) instead of the public internet.
- Uploading to the **nearest GCS region** to the interconnect point and, if needed, transferring between regions inside Google's backbone later.
- **Transfer Appliances** — the physical sneakernet path, the highest-bandwidth link for bulk data.
- After migration, the customer may serve public objects through **Cloud CDN** in front of the bucket, but that is post-migration.
`,
      `
- **Object-level correctness:** a file is VERIFIED only when GCS's CRC32C equals the CRC computed while reading the source. If the source file changed during the copy (mtime/size differ before vs after read), the item is marked dirty and recopied.
- **Point-in-time vs eventual:** file migration is **eventually consistent** with the source; the final cutover pass (after source is frozen or read-only) gives an exact copy.
- **Idempotent writes:** uploads use ifGenerationMatch preconditions; re-running an item cannot clobber a newer object accidentally.
- **Database consistency:** the snapshot is consistent at log position P (single transaction / exported snapshot); CDC replays every change after P in commit order → target converges to source. At cutover: block writes, wait for lag = 0, verify row counts / checksums per table (e.g. pt-table-checksum style), switch traffic.
- **Reconciliation pass:** list source and destination, diff by (path, size, crc32c) → zero differences before sign-off.
`,
      `
- Control plane is regional and stateless except Spanner → 99.99%.
- **Agents:** N+2 redundancy; any agent can pick up any batch.
- **Network outage:** agents pause, back off and resume; resumable uploads continue from the last committed offset.
- **Pause/resume** controls let the customer free bandwidth during incidents.
- **Database cutover availability:** writes paused < 5 minutes; reads can continue from the source during the switch; rollback via reverse replication if the target misbehaves within 24 h.
`,
      `
| Failure | Handling |
|---|---|
| Agent crash | Lease expires (5 min) → batch re-leased; resumable upload sessions resumed by the new agent |
| Network blip mid-upload | Resumable upload: query committed offset, continue from there |
| Checksum mismatch | Mark FAILED, retry up to 5 times; persistent mismatch → report (likely bad disk/source corruption) |
| File changes during read | Detect via size/mtime before/after → requeue |
| Permission denied / unreadable file | Mark SKIPPED with reason in error report; never block the job |
| Appliance lost or damaged in transit | Data encrypted with customer key; recopy those items online or ship a new appliance |
| CDC reader falls behind / binlog purged | Alert on lag; keep binlog retention ≥ 3 days; if purged, re-snapshot affected tables |
| Bad cutover | Reverse replication allows switching back to the source |
`,
      `
- **Throughput scales with agents** until the link saturates; beyond that only more links or appliances help.
- **Control plane** scales horizontally: Spanner splits for 2B+ work items, stateless schedulers.
- **Many customers:** each job isolated; per-tenant quotas on agent count and API calls.
- **Petabyte scale beyond 10 PB:** appliance waves in parallel; Google-side ingest stations parallelize by appliance.
- **Small-file storms:** increase concurrency per agent (hundreds of parallel uploads), batch metadata updates, consider packing.
`,
      `
- **The network link** (7-10 Gbps) is the hard ceiling → appliances, compression for compressible data (logs, CSV), dedupe identical files by checksum.
- **Source storage read throughput** (old NAS can deliver less than the link) → spread reads across NAS heads, throttle to protect production workloads.
- **Small-file overhead** (stat + request per file) → high concurrency, batching, packing.
- **Listing 2B files** → parallel sharded listing, change journals for incremental passes.
- **Per-stream TCP throughput on high-RTT links** → many parallel streams, tuned windows.
- **DB snapshot of 50 TB** → parallel table/range dumps, or storage-level snapshot restore.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Bulk transfer | Online only (simple) | **Hybrid: appliances + online deltas** | Online alone is ~4 months at 100% link use |
| Where agents run | Cloud-side pulling | **On-prem near the source** | Source protocols (NFS/HDFS) are local; push over interconnect |
| Verification | Size + mtime | **CRC32C end to end** | Only checksums catch corruption |
| Manifest | Single Postgres | **Spanner / Bigtable** | 2B rows with heavy lease updates |
| DB migration | Dump and restore with downtime | **Snapshot + CDC + short cutover** | Meets < 5 min downtime |
| Small files | Copy individually (preserves layout) | Pack into archives | Individually by default; pack only if customer accepts |
| Throttling | Fixed cap | **Time-of-day bandwidth schedule** | Use more link at night |
`,
    ),
    reference: {
      nodes: [
        { id: 'src', label: 'On-prem source (NFS / HDFS / MySQL)', kind: 'filestorage' },
        { id: 'agents', label: 'Transfer agents (on-prem pool)', kind: 'worker' },
        { id: 'api', label: 'Transfer API', kind: 'apigateway' },
        { id: 'planner', label: 'Planner + work scheduler', kind: 'microservice' },
        { id: 'manifest', label: 'Manifest / work items (Spanner)', kind: 'postgres' },
        { id: 'pubsub', label: 'Pub/Sub (work + change notifications)', kind: 'eventbus' },
        { id: 'gcs', label: 'Google Cloud Storage bucket', kind: 'cloudstorage' },
        { id: 'verify', label: 'Verifier / reconciler', kind: 'worker' },
        { id: 'cdc', label: 'DB Migration Service (snapshot + CDC)', kind: 'microservice' },
        { id: 'cloudsql', label: 'Cloud SQL target', kind: 'mysql' },
        { id: 'mon', label: 'Monitoring + audit (BigQuery)', kind: 'monitoring' },
        { id: 'auth', label: 'IAM / service accounts (mTLS)', kind: 'auth' },
      ],
      edges: [
        { from: 'api', to: 'planner', label: 'create job' },
        { from: 'planner', to: 'manifest', label: 'write work items' },
        { from: 'planner', to: 'pubsub', label: 'publish batches' },
        { from: 'agents', to: 'pubsub', label: 'subscribe' },
        { from: 'agents', to: 'planner', label: 'lease work / report' },
        { from: 'agents', to: 'src', label: 'read files' },
        { from: 'agents', to: 'gcs', label: 'resumable upload + crc32c' },
        { from: 'agents', to: 'auth', label: 'mTLS + tokens' },
        { from: 'verify', to: 'gcs', label: 'list + compare checksums' },
        { from: 'verify', to: 'manifest', label: 'mark verified' },
        { from: 'cdc', to: 'src', label: 'snapshot + binlog' },
        { from: 'cdc', to: 'cloudsql', label: 'apply changes' },
        { from: 'planner', to: 'mon', label: 'progress + audit' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['10 pb', 'incremental', 'cutover', 'resumable', 'checksum', 'bandwidth'] },
      { dimension: 'API design', keywords: ['transferjobs', 'bandwidth', 'pause', 'resume', 'leasework', 'promote'] },
      { dimension: 'Database design', keywords: ['manifest', 'work items', 'spanner', 'state', 'lease_until', 'crc32c'] },
      { dimension: 'Scalability', keywords: ['agents', 'parallel', 'chunk', 'appliance', 'shard', 'small files'] },
      { dimension: 'Fault tolerance', keywords: ['retry', 'resumable upload', 'lease expires', 'reverse replication', 'rollback', 'verify'] },
      { dimension: 'Fault tolerance', keywords: ['cdc', 'snapshot', 'binlog', 'reconciliation', 'replication lag', 'ifgenerationmatch'] },
      { dimension: 'Trade-offs', keywords: ['online', 'offline', 'hybrid', 'throttl', 'compression', 'downtime'] },
    ],
    followUps: [
      'Show the math: how long does 10 PB take over 7 Gbps, and how many appliances would you ship?',
      'A 3 TB file is 80% uploaded when the agent dies. What exactly happens next?',
      'How do you migrate a 50 TB MySQL database with under 5 minutes of downtime? Walk through cutover minute by minute.',
      'How do you prove to the customer that nothing was lost or corrupted?',
      'The NAS can only deliver 300 MB/s without hurting production. How does your plan change?',
      'How would you handle files that are renamed or deleted during migration?',
      'How do you secure the agent fleet and the data in transit and at rest?',
    ],
    whatIf: [
      'The interconnect is down for 3 days in the middle of the migration.',
      'An appliance arrives with 2 failed drives.',
      'The source MySQL purges binlogs older than 6 hours and CDC is 8 hours behind.',
      'The customer adds 3 PB of new data halfway through.',
      'Regulators require that a specific folder never leaves the EU.',
    ],
    next: ['external-sort-large-datasets', 'file-storage'],
  },
  // ───────────────────────────────────────────── P2P file transfer (BitTorrent)
  {
    slug: 'p2p-file-transfer-bittorrent',
    kind: 'HLD',
    title: 'Create a Distributed File Transfer System like Bittorrent',
    difficulty: 'Hard',
    tags: ['peer-to-peer', 'networking', 'fault-tolerance', 'scalability', 'data-integrity'],
    companies: ['Google', 'Atlassian', 'Twitch'],
    summary: 'Design a BitTorrent-style P2P system that distributes a 10 GB file to 100k machines fast by having peers exchange verified pieces.',
    statement: `## Design a Distributed File Transfer System like BitTorrent

A company needs to push **large files to many machines at once**: a 10 GB game patch to millions of players, or a 5 GB container image / ML model to **100,000 servers** in its own data centers (this is how Twitter's Murder, Facebook's internal BitTorrent and Uber's Kraken work). A central file server cannot serve 100k × 10 GB = **1 PB** quickly, so peers must share pieces with each other.

**Scale to design for**
- One file of **10 GB** distributed to **100,000 peers**, target completion **< 15 minutes** for 95% of peers
- Seed (origin) bandwidth limited to **10 Gbps**; each peer has 1-10 Gbps
- Thousands of different files (torrents) active at once in the public case
- Peers join and leave at any time (churn), some peers are behind NAT

**What the interviewer wants to see**
- File splitting into **pieces** with per-piece **SHA-256** hashes in a signed metadata file (.torrent / manifest), so any peer's data can be verified
- **Peer discovery:** central tracker vs trackerless **DHT (Kademlia)**, and peer exchange (PEX)
- **Piece selection** (rarest-first, random first piece, endgame mode) and **choking / tit-for-tat** incentives
- Why the swarm's total bandwidth grows with peers (each download is also an upload)
- Failure handling: corrupt pieces, malicious peers, seed going away, tracker outage

**Out of scope:** legal/copyright concerns, video streaming playback; implementing TCP congestion control.`,
    functional: [
      'Publish a file: split into fixed-size pieces, hash each piece, produce a signed manifest (name, size, piece size, piece hashes, trackers)',
      'Peers obtain the manifest (URL or magnet link with infohash) and discover other peers via tracker, DHT or PEX',
      'Peers exchange pieces with each other; every received piece is verified against its hash before being shared',
      'Resume a partial download after restart using the on-disk piece bitfield',
      'Seeding: peers that finish keep uploading for a while (or a configured ratio)',
      'Monitoring: per-swarm completion %, number of seeds/leechers, origin bandwidth used',
      'Data-center mode: rack/zone-aware peer selection and admission control so a rollout does not saturate links',
    ],
    nonFunctional: [
      '10 GB to 100k peers with 95% complete in < 15 minutes while origin uses ≤ 10 Gbps',
      'Integrity: zero corrupted files accepted (every piece hash-verified)',
      'Tracker handles 100k peers announcing every 30-60 s (~3k req/s per swarm)',
      'Resilient to 30% peer churn and to tracker outage (DHT fallback)',
      'Throughput per peer close to its link capacity; fairness so free-riders get lower priority',
    ],
    clarifyingQuestions: [
      { q: 'Public internet swarm or our own data center fleet?', a: 'Design the general protocol, then optimize for our data-center case (trusted peers, known topology, 100k servers).' },
      { q: 'Is the file immutable?', a: 'Yes. A new version is a new manifest with a new infohash. Updates can reuse unchanged pieces (content-addressed).' },
      { q: 'How fast must it complete?', a: '95% of peers within 15 minutes; stragglers within 30 minutes.' },
      { q: 'Do peers trust each other?', a: 'No for data integrity (always verify hashes). In data-center mode peers are authenticated with mTLS but can still have bad disks.' },
      { q: 'Are there NAT/firewall constraints?', a: 'On the public internet yes (use uTP/hole punching/relays); in the data center no.' },
      { q: 'What piece size?', a: '4 MB pieces for a 10 GB file → 2,560 pieces; transmitted in 16 KB blocks.' },
    ],
    hints: [
      'Why is a single server too slow? Compute how long 1 PB takes over 10 Gbps.',
      'If every downloader also uploads what it already has, how does total available bandwidth change as the swarm grows?',
      'Split the file into pieces and publish a manifest with a hash per piece. Why per piece and not only for the whole file?',
      'How does a new peer find others? Compare a central tracker with a DHT. What does a tracker actually store?',
      'Which piece should a peer request next? Think about what happens if everyone downloads piece 0 first (rarest-first, endgame mode).',
      'Why would peers upload at all? Choking/unchoking with tit-for-tat plus optimistic unchoke. In the data center replace incentives with topology-aware peer selection and bandwidth limits.',
    ],
    sections: sections(
      `
- **Publish:** split into pieces, hash, sign manifest, seed from origin.
- **Discover:** tracker announce, Kademlia DHT, peer exchange.
- **Transfer:** piece selection, block requests, choking, verification, resume.
- **Operate:** swarm metrics, rate limits, data-center topology awareness.
- **Out of scope:** streaming playback, copyright enforcement.
- **Key NFRs:** 10 GB × 100k peers in < 15 min, origin ≤ 10 Gbps, zero corrupt files.
`,
      `
~~~
Total data delivered = 10 GB × 100,000 = 1 PB
Central server @ 10 Gbps (1.25 GB/s) → 1 PB / 1.25 GB/s = 800,000 s ≈ 9.3 days
~~~

**With P2P:** each peer uploads as it downloads. With 100k peers at 1 Gbps upload each, swarm capacity ≈ **100 Tbps**. Ideal time ≈ file size / per-peer download rate ≈ 10 GB / 125 MB/s ≈ **80 s** plus ramp-up (log-scale spreading: pieces double their holders each round).

**Manifest size:** 10 GB / 4 MB = 2,560 pieces × 32-byte SHA-256 = **80 KB** (+ header) — tiny.

**Per peer state:** bitfield 2,560 bits = 320 B; connections to ~50 peers.

**Tracker state:** 100k peers × (peer id 20 B + ip:port 18 B + bitfield summary + timestamps) ≈ 100k × 100 B = **10 MB per swarm** — fits in memory/Redis easily.
`,
      `
~~~
Tracker announces: 100k peers / 30 s interval ≈ 3.3k req/s per swarm (start: burst of 100k in a minute ≈ 1.7k/s)
Each announce response: 50 peers × 6-18 B ≈ 1 KB → 3.3 MB/s, trivial
Peer wire traffic: up to 100k × 1 Gbps = 100 Tbps aggregate (stays inside racks if topology-aware)
Origin seeds: 10 Gbps → each piece needs only ~1 copy from origin in the best case = 10 GB, i.e. 8 s of origin time
~~~

In practice the origin uploads each piece a few times (to bootstrap distinct sub-swarms per zone) → ~50-100 GB from origin, ≈ 1-2 minutes of its bandwidth.

**Messages between peers:** HAVE messages: every peer announces each completed piece to ~50 neighbours → 2,560 × 50 × 100k = 12.8B small messages over the rollout; batch/bitfield-compress them.
`,
      `
**Manifest (.torrent / JSON, signed by the publisher):**

~~~json
{
  "infohash": "sha256(info)",
  "info": { "name": "patch-4.2.bin", "length": 10737418240, "pieceLength": 4194304,
            "pieces": ["9f86d0...", "..."] },
  "trackers": ["https://tracker.internal/announce"],
  "signature": "ed25519:..."
}
~~~

**Tracker HTTP API:**

~~~http
GET /announce?infohash=...&peer_id=...&ip=...&port=6881&uploaded=..&downloaded=..&left=..&event=started|completed|stopped&zone=us-east1-b
→ 200 { "interval": 30, "peers": [ {"id","ip","port","zone"} ... 50 ], "seeders": 812, "leechers": 99110 }
GET /scrape?infohash=...  → { complete, incomplete, downloaded }
~~~

**Peer wire protocol (TCP or QUIC, length-prefixed):** handshake(infohash, peer_id) → bitfield(bits) → interested / not_interested → choke / unchoke → request(pieceIndex, begin, length=16 KB) → piece(pieceIndex, begin, data) → have(pieceIndex) → cancel(...).

**DHT (Kademlia) RPCs:** PING, FIND_NODE(target), GET_PEERS(infohash), ANNOUNCE_PEER(infohash, port, token).
`,
      `
| Data | Store | Why |
|---|---|---|
| File pieces on peers | **Local disk** (sparse file + piece bitfield) | Peers serve directly from disk/page cache |
| Original files / origin seed | **Object storage (S3/GCS)** behind origin seeders | Durable source of truth, also an HTTP fallback (web seed) |
| Manifests | Object storage / registry, served by a CDN | Small, immutable, cacheable |
| Swarm membership (tracker) | **In-memory or Redis** with TTL per peer | Highly volatile, rebuilt by announces; no need for durability |
| Peer routing (trackerless) | **Kademlia DHT** spread across peers | No central dependency |
| Metrics | Prometheus / time-series DB | Completion and bandwidth dashboards |

Tracker state is soft state: losing it costs one announce interval, so a durable database would be wasted effort.
`,
      `
**Tracker (Redis):**

~~~
swarm:{infohash}:peers         ZSET  member = peer_id, score = last_announce_ts   (expire stale > 2 × interval)
peer:{infohash}:{peer_id}      HASH  ip, port, zone, rack, left, uploaded, downloaded, is_seed
swarm:{infohash}:zone:{zone}   SET   peer_ids in that zone (topology-aware responses)
swarm:{infohash}:stats         HASH  seeders, leechers, completed
~~~

**Peer local state:**

~~~
<download_dir>/patch-4.2.bin           sparse file, pieces written at offset = index × pieceLength
<state_dir>/<infohash>.resume          bitfield (verified pieces), uploaded/downloaded counters, peer cache
~~~

**Manifest registry:** manifests(infohash PK, name, size, piece_length, publisher, signature, created_at).
`,
      `
**Publish:** publisher uploads the file to **object storage**, a **manifest builder** hashes pieces and signs the manifest, registers it, and tells **origin seeders** (a few beefy servers reading from object storage) to seed.

**Download flow:**
1. Peer fetches the manifest (from CDN/registry) and verifies the signature.
2. Announces to the **tracker** → receives ~50 peers, preferring the same rack/zone; also queries the **DHT** and learns more via PEX.
3. Opens connections (target ~30-80), exchanges bitfields, sends interested.
4. **Piece picker:** first piece random (to get something to trade quickly), then **rarest-first** (fewest holders among neighbours), pipelining 5-10 outstanding 16 KB block requests per connection.
5. On piece complete → **verify SHA-256**; if OK write, mark bitfield, broadcast HAVE; if bad, discard and penalize the sender.
6. **Choking algorithm:** every 10 s unchoke the 4 peers that upload fastest to us (tit-for-tat) + 1 random **optimistic unchoke** every 30 s.
7. **Endgame mode:** when only a few blocks remain, request them from all peers that have them and cancel duplicates.
8. Peer becomes a **seed** and keeps uploading (in the data center: until rollout completes).

**Data-center mode (Kraken-like):** tracker returns peers in a tree-ish, topology-aware pattern; per-host upload/download limits; origin cluster with consistent-hashed blob ownership.
`,
      `
- **Peer page cache:** recently received pieces are hot in RAM and served to neighbours without disk reads; rarest-first means each piece is requested by many peers soon after arrival.
- **Manifest caching:** manifests are immutable → cached forever by the CDN and by peers (keyed by infohash).
- **Origin seeders cache** the blob locally (SSD) after first read from object storage, so seeding does not re-read S3 for each piece.
- **Tracker response cache:** for very large swarms, cache a random sample of peers per zone for 1-2 s instead of computing per request.
- **Content-addressed pieces across versions:** if version 4.3 reuses pieces from 4.2 (same hash), peers already have them — a delta update for free.
`,
      `
- **The swarm is the load balancer:** rarest-first + random peer selection spreads requests across all holders; no single peer is overloaded.
- **Tracker tier:** stateless HTTP servers behind an L4/L7 load balancer, sharded by infohash (consistent hashing) so a swarm's state lives in one Redis shard.
- **Origin seeders:** several seeders per file; each seeds different pieces first (super-seeding) so the swarm gets one copy of every piece fast rather than many copies of the first pieces.
- **Topology awareness:** prefer peers in the same rack, then same zone, then cross-zone → keeps 100 Tbps of traffic off the spine and WAN.
- **Admission control:** in the data center, limit concurrent downloaders per rack (e.g. 50%) to protect production traffic.
`,
      `
P2P transfer itself uses direct peer connections, not a broker. Queue/event components appear in the control plane:

- **Publish pipeline:** "new file uploaded" event (Kafka/SQS) → manifest builder worker (hashing 10 GB takes ~20 s at 500 MB/s) → "manifest ready" event → origin seeders start seeding and deployment systems notify target hosts.
- **Rollout orchestration:** a deployment controller publishes "fetch infohash X" commands to host agents in waves.
- **Telemetry:** peers push completion and error events to a metrics pipeline (Kafka → time-series DB) for dashboards and stuck-swarm alerts.
`,
      `
- **Files are sharded into pieces** (4 MB) and blocks (16 KB): the unit of exchange and verification. Piece size trade-off: smaller = more parallelism and earlier sharing but a bigger manifest and more HAVE messages; ~1,000-3,000 pieces per file is the sweet spot.
- **Tracker sharded by infohash** across tracker nodes/Redis shards.
- **DHT:** Kademlia's XOR-distance keyspace partitions infohash → peer lists across all DHT nodes; lookups take O(log n) hops (~20 for millions of nodes).
- **Origin storage:** blobs stored by content hash in object storage; origin seeders own blobs via consistent hashing.
- **Swarm partitioning by zone:** effectively one sub-swarm per zone/rack with a few cross-links, so each zone pulls each piece from outside only a few times.
`,
      `
- **Replication is the point of the system:** each piece is copied to all peers; after the first minutes there are thousands of replicas of every piece.
- **Rarest-first** maximizes the minimum replica count, so the swarm survives the origin leaving once every piece has at least one copy.
- **Durable copy** lives in object storage (S3/GCS, multi-zone) — the origin can always be re-seeded.
- **Tracker:** replicated Redis (primary + replica) or simply multiple trackers in the manifest; losing tracker state is recovered by the next announce.
- **DHT:** each key stored on the k=8 closest nodes, republished every hour.
`,
      `
- **Manifests** (small, immutable) are served through a **CDN** with infinite TTL keyed by infohash.
- **CDN as a web seed:** for the public case, clients can fetch pieces via HTTP range requests from a CDN when the swarm is thin (BEP 19 web seeds) — a hybrid used by game launchers (P2P + CDN).
- **Trade-off:** a CDN alone could deliver a game patch to millions, but costs egress per byte; P2P shifts most bytes to users' upload bandwidth, while the CDN guarantees a floor for speed and availability.
- In the data center the origin cluster plays the CDN role; no external CDN needed.
`,
      `
- **Immutable content + hashes** = strong integrity without coordination: a piece either matches its SHA-256 or is discarded. The infohash identifies exactly one version.
- **Manifest signature** (ed25519 by the publisher) prevents a tampered manifest pointing to malicious pieces.
- **Swarm membership** is eventually consistent: tracker lists and DHT entries may include departed peers; clients handle connection failures and expire stale entries.
- **Statistics** (seeders/leechers) are approximate.
- **Versioning:** a new version = new infohash; clients never mix pieces of two versions because hashes differ.
`,
      `
- **No single point of failure for data:** once every piece exists in the swarm, the origin can go away.
- **Tracker outage:** clients fall back to **DHT** and **PEX**; multiple tracker URLs in the manifest.
- **Origin failure:** multiple origin seeders behind object storage; any can be restarted and reseed.
- **Churn:** peers maintain extra connections and keep finding new peers via announces/PEX; rarest-first prevents pieces from disappearing when peers leave.
- **Web seed / CDN fallback** keeps downloads progressing in thin swarms.
`,
      `
| Failure | Handling |
|---|---|
| Corrupt piece (bad disk, bit flip, malicious peer) | SHA-256 mismatch → discard, re-request from another peer, ban peers that send repeated bad data |
| Peer disconnects mid-piece | Re-request outstanding blocks from other peers; partial blocks discarded |
| Client restarts | Read resume bitfield, optionally re-verify pieces, continue |
| Origin seed dies early | Other origins / object storage web seed; super-seeding ensured at least one copy of each piece went out first |
| Tracker overloaded | Increase announce interval in responses; DHT/PEX fallback |
| Stuck swarm (a piece nobody has) | Monitoring detects pieces with 0 holders → origin reseeds those pieces |
| Slow peer (straggler) | Endgame mode requests last blocks from multiple peers |

In the data center: a bad host can be blacklisted by the tracker based on reported hash failures.
`,
      `
- **Swarm bandwidth scales with peers**: N peers bring N × upload capacity, so completion time grows roughly with **log N** (piece spreading rounds) rather than linearly.
- **Tracker scale:** 100k peers × 1 announce / 30 s per swarm; shard by infohash; raise interval for huge swarms; for millions of peers rely mostly on DHT and PEX.
- **Many files at once:** independent swarms; origin capacity spread across files; prioritize urgent rollouts.
- **Global fleet:** per-region origin clusters and per-region trackers; cross-region links only seed each region a few times.
- **10x peers (1M):** same design; tracker returns zone-local peers; PEX does most discovery.
`,
      `
- **Initial ramp-up:** at t=0 only the origin has data → super-seeding, multiple origins, and random-first-piece selection speed up the first minute.
- **Cross-zone / WAN bandwidth** → topology-aware peer selection.
- **Tracker hot spot** at rollout start when 100k peers announce at once → jittered start, horizontal tracker shards.
- **Disk I/O on peers** (random writes of 16 KB blocks) → write whole pieces, sparse preallocation, rely on page cache.
- **Too many HAVE messages** → batch them, or only announce to interested peers.
- **NAT traversal** (public case) → uTP, hole punching, relays for unreachable peers.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Distribution | Central servers / CDN only | **P2P swarm (+ CDN/web seed fallback)** | P2P: bandwidth scales with peers |
| Discovery | **Tracker** (simple, observable) | DHT (no SPOF) | Tracker in the data center; tracker + DHT on the internet |
| Piece selection | Sequential (streamable) | **Rarest-first** | Rarest-first maximizes availability; sequential only for streaming |
| Piece size | Small (1 MB) | Large (16 MB) | ~4 MB for a 10 GB file |
| Incentives | None (trusted fleet) | **Tit-for-tat choking** | Choking on the internet; topology + rate limits in the data center |
| Integrity | Whole-file hash | **Per-piece hash** | Per piece: verify and share incrementally |
| Transport | TCP | uTP / QUIC | QUIC/uTP to be friendly to other traffic |
`,
    ),
    reference: {
      nodes: [
        { id: 'publisher', label: 'Publisher / build system', kind: 'client' },
        { id: 'blob', label: 'Blob store (S3 / GCS)', kind: 's3' },
        { id: 'builder', label: 'Manifest builder (piece hashing + signing)', kind: 'worker' },
        { id: 'cdn', label: 'CDN (manifests, web seed)', kind: 'cdn' },
        { id: 'origin', label: 'Origin seeders', kind: 'appserver' },
        { id: 'lb', label: 'Tracker load balancer', kind: 'loadbalancer' },
        { id: 'tracker', label: 'Tracker service (announce / scrape)', kind: 'microservice' },
        { id: 'redis', label: 'Swarm membership (Redis, TTL)', kind: 'redis' },
        { id: 'peers', label: 'Peers (download + upload pieces)', kind: 'client' },
        { id: 'dht', label: 'Kademlia DHT (trackerless discovery)', kind: 'microservice' },
        { id: 'mon', label: 'Swarm metrics', kind: 'monitoring' },
      ],
      edges: [
        { from: 'publisher', to: 'blob', label: 'upload file' },
        { from: 'blob', to: 'builder', label: 'new file event' },
        { from: 'builder', to: 'cdn', label: 'publish manifest' },
        { from: 'origin', to: 'blob', label: 'read blob' },
        { from: 'peers', to: 'cdn', label: 'get manifest' },
        { from: 'peers', to: 'lb', label: 'announce' },
        { from: 'lb', to: 'tracker', label: 'route by infohash' },
        { from: 'tracker', to: 'redis', label: 'peer lists' },
        { from: 'peers', to: 'origin', label: 'request pieces' },
        { from: 'peers', to: 'peers', label: 'exchange pieces' },
        { from: 'peers', to: 'dht', label: 'get_peers' },
        { from: 'peers', to: 'mon', label: 'progress' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['piece', 'manifest', 'seed', 'resume', 'verify', '100k peers'] },
      { dimension: 'API design', keywords: ['announce', 'infohash', 'bitfield', 'request', 'have', 'get_peers'] },
      { dimension: 'Database design', keywords: ['tracker', 'redis', 'ttl', 'sparse file', 'object storage', 'zset'] },
      { dimension: 'Scalability', keywords: ['swarm', 'rarest-first', 'log n', 'topology', 'super-seeding', 'dht'] },
      { dimension: 'Fault tolerance', keywords: ['sha-256', 'hash mismatch', 'churn', 'endgame', 'web seed', 'fallback'] },
      { dimension: 'Trade-offs', keywords: ['tit-for-tat', 'choking', 'cdn', 'piece size', 'kademlia', 'sequential'] },
    ],
    followUps: [
      'Show why the swarm can deliver 1 PB in minutes while a 10 Gbps server needs 9 days.',
      'What is rarest-first, and what goes wrong if every peer downloads pieces in order?',
      'How does Kademlia find peers for an infohash in O(log n) hops?',
      'A peer keeps sending corrupt pieces. How do you detect and isolate it?',
      'How would you adapt this for rolling out container images to 100k servers without saturating the data-center spine?',
      'Explain choking and optimistic unchoking. Do you need them inside a trusted data center?',
      'How do you ship version 4.3 of the file when 95% of it is identical to 4.2?',
    ],
    whatIf: [
      'The origin seeder crashes after uploading only 60% of the pieces once.',
      'The tracker cluster is down at the moment 100k peers start the download.',
      'One availability zone has a 1 Gbps link to the rest while hosting 30k peers.',
      'A malicious peer advertises all pieces but sends garbage.',
      'The file must be available for streaming playback before it finishes downloading.',
    ],
    next: ['fleet-command-control', 'video-streaming'],
  },
  // ───────────────────────────────────────────── Fleet command & control
  {
    slug: 'fleet-command-control',
    kind: 'HLD',
    title: 'Design a Distributed Botnet (Fleet Command & Control)',
    difficulty: 'Hard',
    tags: ['fleet-management', 'security', 'fan-out', 'fault-tolerance', 'scalability'],
    companies: ['Facebook', 'Lyft'],
    summary: 'Design a secure command-and-control plane that enrolls 1M company-owned agents, fans out signed tasks, collects results and can halt everything instantly.',
    statement: `## Design a Distributed "Botnet" — Fleet Command & Control for Company-Owned Agents

Interviewers use this name for a legitimate problem: **controlling a very large fleet of machines that the company owns and operates**. Examples: a fleet of **load-testing agents** that generate synthetic traffic against our own services, **web crawlers**, **canary/probe agents** that measure latency from many locations, or host agents that run maintenance tasks on our servers.

**Agents run only on company-owned infrastructure** (our data centers, our cloud accounts, our test devices), are installed by our provisioning systems, and run with the consent of the infrastructure owners. Every action is authorized and audited.

**Scale to design for**
- **1,000,000 agents** across 50 regions; up to 20% may be offline at any time
- Operators issue a command (e.g. "run load test profile X against staging at 50k RPS total", "collect diagnostics") and it must reach **all targeted online agents within 30 seconds**
- Results: each agent returns up to 100 KB per task; **10k tasks/day**, some targeting the whole fleet
- **Kill switch:** stop all running tasks fleet-wide within **5 seconds**

**What the interviewer wants to see**
- Agent enrollment and identity (**mutual TLS**, short-lived certificates), and **signed commands** so a compromised server cannot command the fleet
- Connection model: long-lived connections vs polling, heartbeats, presence tracking for 1M agents
- **Task fan-out** with targeting (by region, label, percentage), result collection and aggregation
- Safety: **rate limits so the fleet can never overload a target**, target allow-lists, **kill switch**, **authorization** (who may issue which commands), **audit logs**
- **Versioned agent rollout** (canary → waves → full) with automatic rollback

**Out of scope:** anything that runs on machines the company does not own; the internals of the load-generation tool itself.`,
    functional: [
      'Enroll agents: provisioning system issues a bootstrap token; agent obtains a short-lived mTLS client certificate tied to its host identity',
      'Agents keep a persistent connection (or long-poll) and send heartbeats with version, labels, health and capacity',
      'Operators create tasks with a target selector (region, labels, % of fleet, specific ids), payload, schedule and limits',
      'Commands are signed by the control plane signing service; agents verify signature, expiry and target before executing',
      'Fan out tasks to matching online agents; queue for agents that reconnect within a TTL',
      'Collect per-agent results and stream aggregated progress (success/failure counts, metrics) to the operator',
      'Fleet-wide and per-task kill switch that stops execution within 5 seconds',
      'Versioned agent rollout: canary, staged waves, health gates and automatic rollback',
      'RBAC/approval for who may issue which command types, and an immutable audit log of every command and result',
    ],
    nonFunctional: [
      '1M concurrently connected agents; heartbeats every 30 s ≈ 33k msgs/s',
      'Command delivery to 99% of targeted online agents within 30 s',
      'Kill switch effective fleet-wide within 5 s',
      'Control plane availability 99.95%; agents fail safe (stop tasks) if they lose contact beyond a lease',
      'Security: mTLS everywhere, signed commands with expiry, least privilege, no unsigned code execution',
      'Global rate limits enforced so aggregate traffic to any target never exceeds its approved budget',
    ],
    clarifyingQuestions: [
      { q: 'Who owns the machines the agents run on?', a: 'Only the company: our servers, cloud accounts and test devices, installed by our provisioning pipeline. The design must make it impossible to add an agent outside that inventory.' },
      { q: 'What kinds of commands do agents run?', a: 'A fixed catalogue of vetted task types (run load profile, run crawler job, collect diagnostics, run probe). No arbitrary shell commands.' },
      { q: 'What happens if an agent loses connection mid-task?', a: 'Every task carries a lease; if the agent cannot renew it with the control plane, it stops the task (fail safe).' },
      { q: 'What targets can load tests hit?', a: 'Only endpoints on an approved allow-list owned by the requesting team, each with an approved maximum RPS budget.' },
      { q: 'How fast must a kill take effect?', a: 'Within 5 seconds for all online agents; offline agents must not resume a killed task when they reconnect.' },
      { q: 'Do we need approvals?', a: 'Yes. Fleet-wide or high-impact tasks need a second approver; all actions are audited.' },
    ],
    hints: [
      'Start with identity: how does the control plane know a connection is a genuine company agent, and how does an agent know a command is genuine?',
      '1M agents behind NAT/firewalls: should the server connect to agents, or agents to the server? Compare persistent connections (gRPC streams / WebSockets) with long polling.',
      'You cannot keep 1M connections on one box. Introduce a gateway tier and a presence registry mapping agent → gateway.',
      'Fan-out: resolve the target selector into agents, then push via the gateways that hold their connections. How do you handle agents that are offline right now?',
      'Safety first: per-target global rate budget split across agents, task leases, and a kill switch that does not depend on the normal task path.',
      'Rolling out a new agent version to 1M machines: canary 0.1% → 1% → 10% → 100% with health gates and automatic rollback; agents verify signed binaries.',
    ],
    sections: sections(
      `
- **Fleet:** 1M company-owned agents, enrolled by provisioning, mTLS identity.
- **Control:** create tasks with selectors, fan out, collect results, cancel / kill.
- **Safety:** signed commands with expiry, catalogue of allowed task types, target allow-lists with rate budgets, approvals, audit log.
- **Lifecycle:** heartbeats, presence, versioned agent rollout and rollback, decommission/revoke.
- **Out of scope:** machines we do not own; internals of the load generator or crawler.
- **Key NFRs:** 30 s delivery, 5 s kill, 99.95% control plane, fail-safe agents.
`,
      `
~~~
Agents                = 1,000,000 (800k online typical)
Presence record       = agent_id, gateway, version, labels, last_seen ≈ 500 B → 500 MB in Redis
Heartbeat history     = 33k/s × 200 B ≈ 6.6 MB/s ≈ 570 GB/day (keep aggregated metrics, sample raw)
Tasks                 = 10k/day; fleet-wide tasks fan out to 800k assignments
Assignments/day       ≈ assume 100M per day × 300 B ≈ 30 GB/day
Results               = 100M × avg 5 KB ≈ 500 GB/day (large results → S3, only summaries in DB)
Audit log             = every command + approval + kill: small (<1 GB/day) but retained 7 years
~~~

**Gateways:** a tuned gateway holds ~100k TLS connections (memory ~10-20 KB each ≈ 2 GB) → 1M / 100k = **10 gateways minimum**; plan **~30** across regions for headroom and AZ failure (≈ 33k per gateway).
`,
      `
~~~
Heartbeats        = 1M / 30 s ≈ 33k msgs/s (tiny payloads, over existing streams)
Fan-out burst     = one fleet-wide task → 800k pushes in < 30 s ≈ 27k pushes/s (per gateway ≈ 900/s)
Kill switch       = 800k cancel messages in < 5 s ≈ 160k msgs/s (pre-computed: broadcast to gateways, they fan out locally)
Results           = 800k results over minutes; at 5 KB each = 4 GB per fleet-wide task
Operator API      = ~10-50 QPS (create task, status, approvals)
~~~

**Bandwidth:** heartbeats 33k × 200 B ≈ 7 MB/s; result upload bursts of a few GB/s spread over regions → agents upload large results directly to regional object storage via pre-signed URLs.

**Load tests themselves:** the per-target budget (e.g. 50k RPS) is divided by the number of participating agents (e.g. 500 agents × 100 RPS) — the fleet's collective traffic is bounded by design, not by hope.
`,
      `
**Operator API (behind SSO + RBAC):**

~~~http
POST /v1/tasks
{
  "type": "load_test.run_profile",            // from the vetted task catalogue
  "params": { "profile": "checkout-v3", "durationSec": 600 },
  "target": { "endpoint": "https://checkout.staging.internal", "maxTotalRps": 50000 },  // must be on allow-list
  "selector": { "regions": ["us-east", "eu-west"], "labels": {"pool": "loadgen"}, "percent": 25 },
  "rollout": { "waves": [1, 10, 100], "abortIf": "error_rate > 5%" },
  "expiresAt": "2026-12-24T12:30:00Z"
}
→ 202 { "taskId": "t-9f2", "status": "PENDING_APPROVAL", "matchedAgents": 512 }

POST /v1/tasks/{id}:approve       (second person, different from creator)
POST /v1/tasks/{id}:cancel
POST /v1/kill                     { "scope": "fleet" | "task" | "selector", "reason": "..." }   (break-glass, audited)
GET  /v1/tasks/{id}/progress      → { delivered, running, succeeded, failed, p50Latency, observedRps }
GET  /v1/agents?selector=...      → presence, versions
POST /v1/agent-releases           { version, artifactSha256, waves, healthGates }
~~~

**Agent ↔ gateway (gRPC bidirectional stream over mTLS):**
Agent → server: Hello(agentId, version, labels), Heartbeat(health, capacity, runningTasks), TaskAck, TaskResult(summary, resultUrl), LeaseRenew.
Server → agent: SignedCommand{taskId, type, params, targetAgentSelectorHash, notBefore, expiresAt, leaseSec, signature}, Cancel(taskId), KillAll(epoch).
`,
      `
| Data | Store | Why |
|---|---|---|
| Agent inventory (who is allowed to exist) | **Postgres** (from the CMDB / provisioning system) | Source of truth for enrollment; relational queries |
| Live presence (agent → gateway, last_seen) | **Redis Cluster** with TTL | 33k updates/s, ephemeral, fast selector lookups by label sets |
| Tasks, approvals, assignments state | **Postgres** (tasks) + **Cassandra/DynamoDB** (per-agent assignments) | Tasks are few and relational; assignments are high volume, keyed by task |
| Command / event stream | **Kafka** | Fan-out to gateways per region, replay for reconnecting agents, results pipeline |
| Results payloads | **S3** (pre-signed uploads) | Large blobs, cheap |
| Aggregated metrics | Prometheus / time-series DB | Live progress dashboards, abort gates |
| Audit log | Append-only, **write-once (S3 Object Lock / WORM) + Elasticsearch** for search | Tamper-evident, 7-year retention |
`,
      `
~~~sql
agents(agent_id PK, host_id UNIQUE, owner_team, environment, region, labels JSONB,
       cert_serial, enrolled_at, status 'ACTIVE'|'REVOKED'|'DECOMMISSIONED', current_version)

tasks(task_id PK, type, params JSONB, target_endpoint, max_total_rps, selector JSONB,
      created_by, approved_by, status, created_at, expires_at, kill_epoch)

target_allowlist(endpoint PK, owner_team, max_rps, environments, approved_by, expires_at)

assignments(task_id, agent_id, status 'QUEUED'|'DELIVERED'|'RUNNING'|'SUCCEEDED'|'FAILED'|'CANCELLED',
            rps_share, delivered_at, finished_at, result_url, PRIMARY KEY (task_id, agent_id))   -- Cassandra

releases(version PK, artifact_sha256, signature, wave, status, created_by)

audit_log(event_id, ts, actor, action, object, before, after, request_ip, signature)  -- append-only
~~~

**Redis presence:** agent:{id} → HASH{gateway, version, region, last_seen} EX 90; label index sets: idx:region:us-east, idx:pool:loadgen (SINTER for selectors); gw:{gateway}:agents SET.
`,
      `
**Control plane**
- **Operator API** (SSO + RBAC + approvals) → validates task type against the catalogue and target against the allow-list with RPS budget.
- **Signing service** (keys in an **HSM/KMS**): signs each command envelope; only it holds the private key, and it refuses to sign anything not approved in the tasks DB.
- **Task orchestrator:** resolves the selector against presence (Redis), creates assignments, splits the RPS budget (maxTotalRps / agents), publishes per-region commands to **Kafka**, drives waves and abort gates.
- **Kill switch service:** separate, minimal path that bumps a global **kill_epoch** and broadcasts KillAll to all gateways.

**Data plane**
- **Regional gateways** terminate mTLS gRPC streams from agents, register presence, subscribe to their region's Kafka command topic and deliver to locally connected agents.
- **Agents:** verify mTLS server cert and command signature, check expiry/target, enforce local rate limit (token bucket at rps_share) and their own hard ceiling, run the task, renew lease every 10 s, report results.

**Results pipeline:** agents upload large results to **S3** via pre-signed URLs and send summaries → Kafka → aggregator → metrics DB → progress API; abort gates evaluate live (e.g. target error rate > 5% → orchestrator auto-cancels).

**Enrollment / PKI:** provisioning (which already knows the host) gives a one-time bootstrap token → **enrollment service** checks the inventory and issues a 24-hour client certificate (SPIFFE-style identity); revocation by removing from inventory and refusing renewal.
`,
      `
- **Presence in Redis** (TTL 90 s) is the cache of "who is online where"; selectors are resolved against label index sets instead of scanning 1M records.
- **Gateways keep local agent maps** (agent_id → stream) and a local label index, so a region-wide broadcast does not need Redis per agent.
- **Command dedup cache on agents:** recently executed taskIds (and the latest kill_epoch) cached on disk so replays after reconnect are idempotent and killed tasks never restart.
- **Allow-list and catalogue** cached in the orchestrator and API with short TTL (≤ 30 s); revocations push an invalidation event.
- **Signing public keys** pinned in the agent binary, with rotation via signed key-set updates.
`,
      `
- **Agents connect to gateways** via a regional **L4 load balancer** (TLS passthrough so mTLS terminates at the gateway) using least-connections; connections are long-lived, so new connections balance over time.
- **Rebalancing:** gateways advertise load; an overloaded gateway asks a fraction of agents to reconnect elsewhere (GOAWAY with jittered backoff) to avoid thundering herds.
- **Reconnect storms** after a gateway or region failure: agents use exponential backoff with full jitter (1-60 s) so 100k agents do not reconnect in the same second.
- **Operator API** behind a standard L7 load balancer.
- **Load-test traffic balancing:** the orchestrator assigns each agent an rps_share; agents send traffic through the target's normal load balancer, never bypassing it.
`,
      `
- **Kafka topics per region** (commands.us-east, …): orchestrator publishes once per region; each gateway consumes and delivers only to its connected agents that match → fan-out of 800k happens at the edge, not centrally.
- **Retention (e.g. 1 hour) enables catch-up:** a reconnecting agent tells the gateway its last seen command offset/taskIds; the gateway replays still-valid commands for it (expiry checked).
- **Results topic** consumed by the aggregator and the audit pipeline.
- **Kill switch does not rely on Kafka:** it is a direct broadcast RPC from the kill service to all gateways plus a kill_epoch in a replicated config store; gateways push KillAll on every open stream and include the epoch in every heartbeat response.
- **Rollout events** (release wave started, health gate failed) on an event bus for alerting and audit.
`,
      `
- **Agents sharded by region → gateway**; presence records keyed by agent_id across Redis Cluster slots.
- **Assignments table partitioned by task_id** (Cassandra) so a fleet-wide task's 800k rows spread across nodes; secondary access by agent_id via a small per-agent "active tasks" set in Redis.
- **Kafka partitions** per regional topic keyed by gateway id → each gateway consumes its own partition(s).
- **Selector resolution** parallelized per region; each region's orchestrator worker handles its own agents.
- **Results in S3** keyed by taskId/region/agentId for parallel aggregation.
`,
      `
- **Postgres** (tasks, inventory, allow-list): primary + synchronous standby in another AZ; read replicas for dashboards.
- **Redis** presence: replicas with failover; it is soft state, rebuilt within one heartbeat interval if lost.
- **Kafka** RF=3 per region.
- **Signing service:** multiple instances, keys in HSM/KMS replicated across AZs.
- **Kill switch state** (kill_epoch) stored in a strongly consistent store (etcd/Spanner) replicated across regions, so every region sees the kill even if the global control plane is impaired.
- **Audit log** replicated to WORM storage in two regions.
`,
      `
A CDN is useful for one important part: **distributing agent binaries and task artifacts** (load profiles, crawler configs).

- New agent versions (say 50 MB) to 1M agents = 50 TB → served from a CDN / internal artifact mirror (or P2P, see the BitTorrent problem) rather than from the control plane.
- Artifacts are **signed** (sha256 + signature in the release record); agents verify before installing, so a compromised CDN cannot push malicious code.
- Commands, presence and results do **not** go through a CDN: they are small, private, authenticated and real-time.
`,
      `
- **Task definitions and approvals:** strongly consistent in Postgres; the signing service only signs commands whose DB state is APPROVED, and the signature covers taskId, type, params, selector hash and expiry.
- **Delivery semantics:** at-least-once delivery to agents (replays after reconnect); agents dedupe by taskId → effectively-once execution.
- **Expiry + notBefore** prevent stale or replayed commands from running later.
- **Kill wins over everything:** the kill_epoch is monotonic; an agent refuses any command issued under an older epoch and stops all tasks when it sees a higher one.
- **Presence** is eventually consistent (≤ 90 s stale); progress counters are approximate in real time, exact after the task finishes.
- **Rate budget:** split statically per agent at assignment time; if agents drop out, the orchestrator does not automatically increase others' share beyond the approved ceiling.
`,
      `
- **Regional independence:** each region has gateways, Kafka and presence; a region outage affects only its agents.
- **Agents fail safe:** if a task lease cannot be renewed for 30 s (control plane unreachable), the agent stops the task. A disconnected fleet goes quiet rather than running unsupervised.
- **Kill switch path** is minimal and separately deployed (no dependency on the orchestrator or Kafka), tested regularly (game days).
- **Control plane** 99.95% with multi-AZ deployment; agents retry connections with backoff and buffer small results locally.
- **Read-only degraded mode:** if Postgres is down, no new tasks can be created, but kills and lease expiry still work.
`,
      `
| Failure | Handling |
|---|---|
| Gateway crash | Agents reconnect (jittered) to other gateways; presence updated; in-flight tasks continue until lease renewal fails over to the new gateway |
| Agent crash mid-task | Lease expires → assignment marked FAILED/LOST; orchestrator does not reassign its RPS share above the approved ceiling |
| Control plane unreachable | Agents stop tasks after lease expiry (fail safe) |
| Bad agent release | Canary wave health gates (crash rate, heartbeat loss, CPU) fail → automatic rollback to the previous signed version |
| Signing key compromise suspected | Rotate via HSM, push signed key-set update, revoke old key; agents reject commands signed by revoked keys |
| Agent identity compromised | Revoke cert (inventory status REVOKED), short cert lifetime (24 h) limits exposure |
| Target overloaded | Abort gate (target error rate / latency) auto-cancels; kill switch as last resort |
| Reconnect storm | Exponential backoff with jitter, gateway admission control |
`,
      `
- **More agents:** add gateways (≈ 33k-100k connections each) and Redis shards; fan-out happens in gateways so the central orchestrator does O(regions) work per task, not O(agents).
- **More tasks:** orchestrator workers are stateless and partitioned by taskId.
- **Results volume:** direct-to-S3 uploads + streaming aggregation; only summaries in the DB.
- **Rollouts at 1M:** waves (0.1% → 1% → 10% → 50% → 100%) with binaries from CDN; 1M agents × 50 MB at 10 Gbps per region stays manageable when waves spread over hours.
- **10x (10M agents):** hierarchical fan-out (regional → zonal gateways), sampled heartbeats, aggregate results at gateways.
`,
      `
- **Connection memory** on gateways → tuned TLS stacks, many gateways.
- **Selector resolution** for fleet-wide tasks → label indexes and per-region resolution at the gateways.
- **Thundering herd** on reconnect or result upload → jitter, backoff, pre-signed uploads spread over time.
- **Kill latency** if it shared the task pipeline → separate broadcast path.
- **Approval latency** for urgent operational tasks → pre-approved low-risk task types (read-only diagnostics) with narrower scopes.
- **Audit log volume** → summarize per-agent events, log every operator action in full.
`,
      `
| Decision | Option A | Option B | Pick |
|---|---|---|---|
| Connection model | Agents poll every N s (simple, firewall-friendly) | **Persistent gRPC streams** | Streams: 30 s delivery and 5 s kill; polling as fallback |
| Trust | Trust the server connection (mTLS only) | **mTLS + signed commands from an HSM-backed signer** | Defense in depth: a compromised gateway cannot command agents |
| Commands | Arbitrary scripts | **Vetted task catalogue** | Catalogue: reviewable, safe |
| Lost contact | Keep running | **Fail safe: stop on lease expiry** | Safety beats task completion |
| Fan-out | Central per-agent sends | **Regional Kafka + gateway fan-out** | Scales with gateways |
| Rate limiting | Trust each agent's config | **Global budget split per agent + agent hard ceiling + abort gates** | Fleet can never exceed the target's approved RPS |
| Rollout | All at once | **Canary + waves + auto rollback** | Limits blast radius |
`,
    ),
    reference: {
      nodes: [
        { id: 'operator', label: 'Operator console / CLI', kind: 'client' },
        { id: 'auth', label: 'SSO + RBAC + approvals', kind: 'auth' },
        { id: 'api', label: 'Operator API', kind: 'apigateway' },
        { id: 'orch', label: 'Task orchestrator (selectors, waves, RPS budget)', kind: 'microservice' },
        { id: 'signer', label: 'Command signing service (HSM/KMS)', kind: 'microservice' },
        { id: 'db', label: 'Tasks, inventory, allow-list (Postgres)', kind: 'postgres' },
        { id: 'kafka', label: 'Regional command + result topics (Kafka)', kind: 'kafka' },
        { id: 'lb', label: 'Regional L4 load balancer (mTLS passthrough)', kind: 'loadbalancer' },
        { id: 'gw', label: 'Agent gateways (gRPC streams)', kind: 'webserver' },
        { id: 'presence', label: 'Presence registry (Redis)', kind: 'redis' },
        { id: 'agents', label: 'Company-owned agents (load-gen, crawlers, probes)', kind: 'worker' },
        { id: 'kill', label: 'Kill switch service', kind: 'microservice' },
        { id: 'ratelimiter', label: 'Target rate budget enforcer', kind: 'ratelimiter' },
        { id: 's3', label: 'Results + agent releases (S3 / CDN)', kind: 's3' },
        { id: 'audit', label: 'Audit log (WORM + search)', kind: 'logging' },
        { id: 'mon', label: 'Progress metrics + abort gates', kind: 'monitoring' },
      ],
      edges: [
        { from: 'operator', to: 'api', label: 'create task / kill' },
        { from: 'api', to: 'auth', label: 'authorize + approve' },
        { from: 'api', to: 'db', label: 'store task' },
        { from: 'api', to: 'audit', label: 'audit every action' },
        { from: 'orch', to: 'db', label: 'approved tasks, allow-list' },
        { from: 'orch', to: 'ratelimiter', label: 'split RPS budget' },
        { from: 'orch', to: 'presence', label: 'resolve selector' },
        { from: 'orch', to: 'signer', label: 'sign command' },
        { from: 'orch', to: 'kafka', label: 'publish per region' },
        { from: 'kafka', to: 'gw', label: 'consume commands' },
        { from: 'agents', to: 'lb', label: 'mTLS connect' },
        { from: 'lb', to: 'gw', label: 'stream' },
        { from: 'gw', to: 'presence', label: 'heartbeats' },
        { from: 'gw', to: 'agents', label: 'signed commands' },
        { from: 'kill', to: 'gw', label: 'KillAll broadcast' },
        { from: 'agents', to: 's3', label: 'upload results / fetch release' },
        { from: 'gw', to: 'kafka', label: 'result summaries' },
        { from: 'kafka', to: 'mon', label: 'aggregate' },
      ],
    },
    rubric: [
      { dimension: 'Requirement coverage', keywords: ['enroll', 'heartbeat', 'selector', 'results', 'kill switch', 'rollout', 'company-owned'] },
      { dimension: 'API design', keywords: ['post /v1/tasks', 'approve', 'signedcommand', 'cancel', 'killall', 'leaserenew'] },
      { dimension: 'Database design', keywords: ['inventory', 'presence', 'assignments', 'allow-list', 'audit log', 'redis'] },
      { dimension: 'Scalability', keywords: ['gateway', 'fan-out', 'regional', 'kafka', 'waves', 'jitter'] },
      { dimension: 'Fault tolerance', keywords: ['lease', 'fail safe', 'rollback', 'reconnect', 'backoff', 'revoke'] },
      { dimension: 'Trade-offs', keywords: ['mtls', 'signed', 'hsm', 'polling', 'persistent', 'catalogue'] },
      { dimension: 'Concurrency', keywords: ['kill_epoch', 'dedupe', 'idempotent', 'expiry', 'rps_share', 'at-least-once'] },
    ],
    followUps: [
      'A gateway is compromised. What can the attacker do, and what stops them from commanding the fleet?',
      'How do you guarantee that 500 load-test agents together never exceed 50k RPS against the target, even if some misbehave?',
      'Walk through the kill switch: what path does it take and how do offline agents learn about it?',
      'How do you roll out a new agent version to 1M machines and roll back automatically if crash rates rise?',
      'How do you prevent an agent from being installed on a machine that is not in our inventory?',
      'An operator needs to run an urgent diagnostic fleet-wide at 3 AM. How do approvals work without slowing incidents down?',
      'How would you scale to 10M agents?',
    ],
    whatIf: [
      'The control plane is unreachable for 10 minutes while a fleet-wide load test is running.',
      'A new agent version crashes on 3% of hosts in the 1% canary wave.',
      'A whole region\'s gateways restart and 200k agents reconnect at once.',
      'The signing key must be rotated immediately after a suspected leak.',
      'A load test target starts returning 50% errors two minutes into the test.',
    ],
    next: ['distributed-job-scheduler', 'distributed-rate-limiter', 'p2p-file-transfer-bittorrent'],
  },
];
