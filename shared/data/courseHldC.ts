import type { ChapterSource } from '../types';

// Markdown code fence, kept out of the template literals so they need no escaping.
const F = '```';

export const hldChaptersC: ChapterSource[] = [
  // ───────────────────────────────────────────── Consensus and Raft
  {
    slug: 'consensus-and-raft',
    title: 'Consensus and Raft in Practice',
    subtitle: 'How a handful of nodes agree on one ordered log, and when you should not bother.',
    level: 'L3',
    body: `## The problem consensus solves

Several machines need to agree on a sequence of decisions even though any of them can crash, restart or be cut off from the network at any moment. "Who is the primary for shard 7?", "Which configuration version is current?", "Did this lock get granted?" are all questions where two different answers on two different machines would corrupt data. Consensus protocols guarantee that once a value is decided, every correct node eventually learns the same value, and no node ever decides a different one.

Raft is the protocol most engineers meet today because it was designed to be understandable. It powers etcd (and therefore Kubernetes), Consul, CockroachDB ranges, TiKV regions and the KRaft mode of Kafka. ZooKeeper uses a close relative called Zab. If you can explain Raft clearly, you can reason about all of them.

## The replicated log

Raft does not agree on single values; it agrees on an append-only **log** of commands. Each node runs the same deterministic state machine and applies log entries in order. If every node applies the same entries in the same order, every node ends up in the same state. That is the whole trick: turn "keep replicas identical" into "keep logs identical".

Each log entry carries three things: the command, its **index** (position in the log) and the **term** in which the leader created it.

## Terms and leader election

Time is divided into **terms**, numbered 1, 2, 3 and so on. Each term begins with an election and has at most one leader. Terms act as a logical clock: any message carrying an older term is rejected, and any node that sees a newer term immediately steps down to follower.

Every node starts as a **follower**. Followers expect a heartbeat from the leader every so often. If a follower hears nothing for its **election timeout** (randomised, for example between 150 and 300 ms), it becomes a **candidate**, increments the term, votes for itself and asks the others for votes.

A node grants its vote only if it has not voted in this term already and the candidate's log is at least as up to date as its own (compare the term of the last entry, then the index). That second rule is what stops a node with a stale log from becoming leader and erasing committed data. The candidate that collects votes from a majority wins. Randomised timeouts make split votes rare, and when one happens the term simply ends and a new election starts.

## Log replication and the commit index

Clients send writes to the leader only. The leader appends the entry to its own log, then sends an AppendEntries message to every follower. Each message includes the index and term of the entry just before the new ones; a follower rejects the message if its log does not contain that entry. On rejection the leader backs up and retries, so a lagging or divergent follower is gradually overwritten to match the leader.

An entry is **committed** once it is stored on a majority of nodes in the leader's current term. The leader tracks the highest committed index and piggybacks it on the next heartbeat; followers then apply everything up to that index to their state machines. Only committed entries are acknowledged to clients. A leader never deletes or rewrites its own entries, and the election rule guarantees any future leader already holds every committed entry.

## Quorum math

A cluster of N nodes needs a quorum of floor(N/2) + 1 to elect a leader or commit an entry. Any two majorities overlap in at least one node, and that overlapping node carries the committed history forward.

| Nodes | Quorum | Failures tolerated |
|---|---|---|
| 3 | 2 | 1 |
| 4 | 3 | 1 |
| 5 | 3 | 2 |
| 7 | 4 | 3 |

Even cluster sizes buy nothing: 4 nodes tolerate the same single failure as 3 but need a larger quorum. Larger clusters also make every write slower, because the leader waits for the median-fastest follower.

### Worked example: write latency across zones

A five-node cluster spans three zones. Round-trip times from the leader in zone A: two followers in zone B at 2 ms, two followers in zone C at 8 ms. Each follower fsyncs to disk in about 1 ms.

${F}
Quorum = 3 (leader + 2 followers)
Fastest two followers: both in zone B -> 2 ms RTT + 1 ms fsync = 3 ms
Leader's own fsync runs in parallel: ~1 ms
Commit latency ≈ 3 ms (zone C replicas catch up later)
If zone B goes down: quorum needs both zone C followers -> ~9 ms
Throughput with batching of 100 entries per round: ~33,000 writes/s
${F}

The lesson: the quorum, not the slowest replica, sets latency, and a zone outage can silently triple it.

## Membership changes

Adding or removing nodes is dangerous because, during the switch, the old and new configurations might each form their own majority and elect two leaders. Raft avoids this in one of two ways. **Joint consensus** commits a transitional configuration that requires majorities from both the old and new sets before switching fully. The simpler and more common approach, used by etcd, is **single-server changes**: add or remove exactly one node at a time, since any majority of the old set and any majority of the new set must overlap. New members usually join first as non-voting **learners** until they have caught up, so a slow joiner does not stall commits.

## What etcd and ZooKeeper give you

You rarely implement Raft yourself. You use a coordination service built on it, and the useful primitives are:

- **Linearizable key-value reads and writes** with compare-and-swap on a revision number.
- **Leases** (etcd) or **ephemeral nodes** (ZooKeeper): keys that vanish when the owning client stops heartbeating. This is how leader election for your own services works.
- **Watches**: subscribe to changes on a key or prefix instead of polling. Service discovery and configuration push rely on this.
- **Fencing tokens**: a monotonically increasing number handed out with each lock grant. Storage systems reject writes carrying a token older than one they have already seen, so a paused ex-leader that wakes up after its lease expired cannot corrupt data.

Fencing is the part people forget. A lease only tells the lock holder it might still be leader; a long GC pause can outlast the lease. The fencing token is what makes the downstream system safe.

## When you need consensus, and when you do not

Use consensus for small, critical, low-volume metadata: who leads a shard, cluster membership, schema versions, distributed locks, job ownership. These are decisions where split brain is catastrophic.

Do not put your bulk data path through a single consensus group. A typical etcd cluster handles a few thousand to tens of thousands of writes per second and recommends keeping data in the low gigabytes. Systems that need consensus for user data, such as CockroachDB or TiKV, shard the keyspace into thousands of small Raft groups. Many workloads need no consensus at all: a cache, an analytics pipeline or a social feed can tolerate eventual consistency and should use cheaper leaderless replication or simple async primaries.

## Common mistakes

- **Even-sized clusters**, which add cost without adding fault tolerance.
- **Treating a lease as a guarantee** without fencing tokens on the storage side.
- **Stretching one cluster across distant regions** so every write pays a cross-continent round trip.
- **Storing large or hot data in etcd or ZooKeeper**, which turns the coordination layer into a bottleneck that takes everything else down with it.
- **Reading from followers and assuming linearizability.** Follower reads are stale unless the protocol uses read index or leader leases.

## In the interview

Bring consensus in only where the problem has a single-owner decision: "Each partition has one leader, elected through etcd leases, and writes carry the lease revision as a fencing token." State the cluster size and why ("five nodes across three zones, tolerates two failures"). Explain that commit requires a majority, so latency follows the second-fastest follower. Then say explicitly which parts of the design do not need consensus. Interviewers reward candidates who know the cost of strong agreement and spend it only where it buys correctness.`,
    quiz: [
      {
        q: 'A Raft cluster has 6 voting members. How many can fail while the cluster still commits writes?',
        options: ['3', '2', '1', '5'],
        answer: 1,
        explain: 'Quorum for 6 is floor(6/2) + 1 = 4, so only 2 can fail. That is the same tolerance as a 5-node cluster with a larger quorum, which is why even sizes are avoided.',
      },
      {
        q: 'Why does a follower refuse to vote for a candidate whose log is behind its own?',
        options: ['To reduce network traffic during elections', 'Because only the oldest node may lead', 'So a new leader always holds every committed entry', 'To make elections finish faster'],
        answer: 2,
        explain: 'A committed entry lives on a majority, and any winning candidate needs votes from a majority. The up-to-date check ensures the winner already has every committed entry and never overwrites one.',
      },
      {
        q: 'A service holds an etcd lease as leader, pauses for 30 s in GC, then resumes and writes to storage. What prevents corruption?',
        options: ['Storage rejects the write because its fencing token is older than one already seen', 'etcd blocks the paused process at the network level', 'The lease automatically extends during GC', 'Raft rolls back the write on the storage node'],
        answer: 0,
        explain: 'Leases expire on the coordinator, but the client may not notice. Only a fencing token checked by the storage system stops a stale leader from writing.',
      },
    ],
    diagram: {
      nodes: [
        { id: 'client', label: 'Client write', kind: 'client' },
        { id: 'leader', label: 'Leader\n(term 7)', kind: 'appserver' },
        { id: 'f1', label: 'Follower A', kind: 'worker' },
        { id: 'f2', label: 'Follower B', kind: 'worker' },
        { id: 'commit', label: 'Commit index\n(majority)', kind: 'monitoring' },
        { id: 'sm', label: 'State machine\napply', kind: 'postgres' },
      ],
      edges: [
        { from: 'client', to: 'leader', label: 'propose' },
        { from: 'leader', to: 'f1', label: 'AppendEntries' },
        { from: 'leader', to: 'f2', label: 'AppendEntries' },
        { from: 'f1', to: 'commit', label: 'ack' },
        { from: 'f2', to: 'commit', label: 'ack' },
        { from: 'commit', to: 'sm', label: 'apply in order' },
      ],
    },
    practice: ['distributed-key-value-store', 'distributed-job-scheduler', 'database-control-plane'],
  },

  // ───────────────────────────────────────────── Multi-region architecture
  {
    slug: 'multi-region-architecture',
    title: 'Multi-Region Architecture',
    subtitle: 'Serving users from several regions without losing data, sanity or budget.',
    level: 'L3',
    body: `## Why go multi-region at all

A single region with multiple availability zones already survives most hardware and data-centre failures. You add regions for three reasons: **latency** for users far from your primary region, **disaster tolerance** when an entire region or a cloud control plane fails, and **legal requirements** that some data must stay in a particular country. Each reason pushes the design in a different direction, so name which one you are solving before drawing anything. Multi-region is expensive and complex; "because it sounds resilient" is not a reason.

## Active-passive

In **active-passive**, one region serves all traffic and replicates data asynchronously to a standby region. On disaster you promote the standby and redirect traffic.

- **Simple**: one writer, so no write conflicts.
- **RPO** (data you can lose) equals the replication lag at the moment of failure, often seconds.
- **RTO** (time to recover) depends on how warm the standby is: minutes for a hot standby with running services, hours if you must provision compute first.
- Far-away users still pay the round trip to the primary.

A **pilot light** variant keeps only the databases replicating and scales up compute on failover, which is cheaper but slower.

## Active-active

In **active-active**, every region serves reads and writes for real users. Latency improves for everyone and a region failure only sheds its share of traffic. The price is that two regions can now accept conflicting writes to the same record during the replication window. You must choose how to prevent or resolve those conflicts, and that choice is the heart of the design.

## Conflict strategies

### Home-region ownership

Assign every entity a **home region**, typically where the user signed up or where most of their activity occurs. All writes for that entity go to its home; other regions hold read replicas. This gives active-active latency for most traffic with single-writer simplicity per record. Users who travel accept higher write latency, and moving a user's home is an explicit migration. This is the most common choice for user-centric products.

### Last-writer-wins

**LWW** attaches a timestamp to each write and keeps the newest. It is trivial to implement and quietly loses data: two concurrent edits mean one disappears, and clock skew can make an older write "win". It is acceptable for idempotent, low-value fields such as "last seen at" or a profile avatar, not for balances or carts.

### CRDTs

**Conflict-free replicated data types** are structures whose merge operation is commutative, associative and idempotent, so replicas converge no matter the order of updates. Counters (each region keeps its own tally, the total is the sum), add-wins sets and sequence CRDTs for collaborative text are the usual examples. They are excellent for likes, presence and shopping carts, but they constrain what operations you can express and they cannot enforce invariants like "balance never below zero".

### Global consensus

Systems like Spanner or CockroachDB run consensus across regions so every write is linearizable. Correctness is easy; every write now costs a cross-region quorum, often 50 to 150 ms. Use it for the small slice of data that genuinely needs global invariants.

## Data residency

Regulations may require that personal data of EU or Indian users is stored and processed in-region. Residency usually forces home-region ownership: the user record, its backups and its logs stay home, and other regions see only anonymised or aggregated data. Watch the side channels: logs, analytics events, search indexes and support tooling all copy data, and each copy must respect the same boundary.

## Global load balancing

Traffic reaches the right region through **GeoDNS** (resolve to the nearest region, subject to DNS caching delays of seconds to minutes) or **anycast** (one IP announced from many locations, routed by the network, failover in seconds). A global load balancer or edge layer then applies health checks and can route a user to their home region based on a cookie or token claim, rather than just geography.

## Failover drills

A failover plan that has never run does not work. Schedule regular game days: drain a region, promote replicas, verify that writes land, measure the real RTO and RPO, and fail back. Common discoveries include hard-coded regional endpoints, caches that stampede the database when warmed from cold, and quotas in the standby region that are too low for full traffic.

### Worked example: sizing and cost

An app serves 30,000 requests per second at peak, split 50/30/20 across US, EU and APAC. Each region today runs 40 app servers at 60% utilisation.

${F}
Active-active, 3 regions, tolerate 1 region loss:
  Worst case: US fails, its 15,000 rps shifts to EU and APAC
  EU must handle 9,000 + 7,500 = 16,500 rps (share by proximity)
  Each region must be sized for ~1.8x its normal load
Active-passive alternative:
  Primary sized for 30,000 rps, standby sized the same = 2x total
Cross-region replication: 2 KB per write, 3,000 writes/s
  = 6 MB/s per destination ≈ 15.5 TB/month per destination
  At $0.02/GB egress, 2 destinations: ~$620/month in transfer
${F}

The headline: surviving a region loss means carrying 50 to 100% spare capacity somewhere, and replication egress is a recurring line item worth estimating.

## Mixing strategies per data type

Real systems rarely pick one model for everything. A typical split looks like this: user profiles and settings use home-region ownership; counters such as views and likes use CRDTs and are merged everywhere; payments and inventory reservations go through one strongly consistent store, accepting the extra latency on a small fraction of requests; and static assets plus derived read models are cached at the edge and rebuilt from the change log. Draw these boundaries explicitly, because the most expensive bugs appear where one data type quietly depends on another that has weaker guarantees.

## Common mistakes

- **Choosing LWW for data that cannot be lost**, then discovering missing orders after a partition.
- **Ignoring replication lag in the UI**: a user writes in one region, the next read hits another, and their change seems to vanish. Pin sessions to the home region or use read-your-writes tokens.
- **Shared global dependencies**: an auth service or config store that lives in one region makes the whole system single-region in disguise.
- **Never testing failover** and learning the real RTO during an outage.
- **Forgetting the cost** of doubled capacity and cross-region data transfer.

## In the interview

Start by asking which goal drives multi-region: latency, disaster recovery or residency. Then pick a model and say why: "Active-active with home-region ownership. Each user's writes go to their home region; other regions serve stale reads with a lag under a second." Name the conflict strategy for each data type rather than one rule for everything: CRDT counters for likes, home-region for profiles, a strongly consistent store for payments. State RPO and RTO numbers, mention how traffic is steered, and close with the drill schedule. That shows you understand both the architecture and its operation.`,
    quiz: [
      {
        q: 'Two regions accept concurrent edits to the same shopping cart. Which approach merges them without losing either edit?',
        options: ['Last-writer-wins by timestamp', 'An add-wins set CRDT', 'Rejecting writes in the second region', 'Asynchronous active-passive replication'],
        answer: 1,
        explain: 'A set CRDT merges concurrent adds deterministically so both items remain. LWW drops one edit, and the other options avoid conflicts by not being active-active for that data.',
      },
      {
        q: 'In an active-passive setup with asynchronous replication, what determines the recovery point objective?',
        options: ['How fast DNS propagates', 'The number of app servers in the standby', 'The time to promote the standby database', 'Replication lag at the moment the primary fails'],
        answer: 3,
        explain: 'Writes not yet shipped to the standby when the primary fails are lost. RPO is about data loss; promotion time and DNS affect RTO instead.',
      },
      {
        q: 'Why does home-region ownership fit data residency rules well?',
        options: ['Each user record has one authoritative region where it is written and stored', 'It replicates every record to every region synchronously', 'It removes the need for backups', 'It uses anycast to hide user location'],
        answer: 0,
        explain: 'With a single home per entity, the authoritative copy and its backups can be kept inside the required jurisdiction, while other regions get only what they are allowed to hold.',
      },
    ],
    diagram: {
      nodes: [
        { id: 'user', label: 'Global users', kind: 'client' },
        { id: 'dns', label: 'GeoDNS /\nanycast edge', kind: 'loadbalancer' },
        { id: 'us', label: 'US region\napp tier', kind: 'appserver' },
        { id: 'eu', label: 'EU region\napp tier', kind: 'appserver' },
        { id: 'usdb', label: 'US home data', kind: 'postgres' },
        { id: 'eudb', label: 'EU home data', kind: 'postgres' },
        { id: 'repl', label: 'Async\nreplication', kind: 'kafka' },
      ],
      edges: [
        { from: 'user', to: 'dns', label: 'HTTPS' },
        { from: 'dns', to: 'us', label: 'nearest' },
        { from: 'dns', to: 'eu', label: 'nearest' },
        { from: 'us', to: 'usdb', label: 'home writes' },
        { from: 'eu', to: 'eudb', label: 'home writes' },
        { from: 'usdb', to: 'repl', label: 'change log' },
        { from: 'eudb', to: 'repl', label: 'change log' },
      ],
    },
    practice: ['collaborative-document-system', 'whatsapp', 'cloud-data-migration'],
  },

  // ───────────────────────────────────────────── Stream processing
  {
    slug: 'stream-processing',
    title: 'Stream Processing: Windows, Watermarks and State',
    subtitle: 'Computing correct answers over unbounded, out-of-order event streams.',
    level: 'L3',
    body: `## From batches to streams

Batch jobs read a bounded dataset, compute and finish. Stream processors run forever over an unbounded flow of events, emitting results continuously: clicks per minute, fraud scores per transaction, top products per hour. The hard parts are not throughput; they are time, ordering and state. Events arrive late and out of order, the job must remember things between events, and a crash must not double-count or lose anything. Flink, Kafka Streams, Spark Structured Streaming and Google Dataflow all solve these same problems with similar vocabulary.

## Event time versus processing time

**Event time** is when something actually happened, stamped by the producer. **Processing time** is when the stream processor sees it. The gap between them varies: a phone in a tunnel may upload an hour of events at once, and a backlog after a deploy delays everything by minutes.

Aggregating by processing time is simple but wrong whenever delays vary: a burst of delayed events lands in the wrong minute, and replaying yesterday's data produces different answers than the live run did. Aggregating by event time gives reproducible, meaningful results, but forces you to answer a question: how long do you wait before declaring a window complete?

## Windows

A window groups an infinite stream into finite chunks you can aggregate.

- **Tumbling windows** are fixed-size and non-overlapping: 00:00-00:01, 00:01-00:02. Each event belongs to exactly one window. Good for per-minute counts.
- **Sliding (hopping) windows** have a size and a slide: a 10-minute window every 1 minute. Each event lands in size/slide windows, here 10. Good for smoothed rolling metrics.
- **Session windows** are per key and close after a gap of inactivity, say 30 minutes without an event from that user. Their length varies. Good for user sessions and engagement.
- **Global windows** with custom triggers cover everything else, such as "emit every 100 events".

## Watermarks and late data

A **watermark** is the processor's assertion that no more events with event time earlier than T are expected. When the watermark passes the end of a window, the window fires. Watermarks are usually generated heuristically, for example "the maximum event time seen so far minus 5 seconds" for a source with bounded disorder.

The watermark is a trade-off dial. A tight watermark gives low latency but marks more events as late. A loose one waits longer and catches more stragglers. For events that arrive after the watermark, you choose a policy:

- **Drop** them and count them in a metric.
- **Allowed lateness**: keep window state around for an extra period and emit an updated result when a late event arrives. Downstream must handle updates.
- **Side output**: route late events to a separate stream for offline correction.

## Keyed state

Most useful operators are stateful: a running count, the last known location, a deduplication set. Processors partition the stream by key, and each parallel task owns the state for its slice of keys, held locally in memory or in an embedded store such as RocksDB. Local state makes reads and updates microsecond-fast compared with calling a remote database per event. Set a **TTL** on state for keys that go quiet, or it grows without bound.

## Checkpoints and recovery

Local state would be lost on a crash, so the processor periodically takes a **checkpoint**: a consistent snapshot of every operator's state plus the source offsets that state corresponds to. Flink does this by injecting barrier markers into the stream; when an operator has seen the barrier on all inputs, it snapshots its state to durable object storage. On failure, the job restores the last checkpoint and rewinds sources to the recorded offsets, so events after the checkpoint are reprocessed.

## Exactly-once, honestly

Reprocessing after recovery means internal state is exactly-once, but output may be emitted twice. End-to-end exactly-once needs one of two sink strategies:

- **Idempotent sinks**: writes keyed by a deterministic ID (window key plus window end) so a replayed write overwrites instead of duplicating. An upsert into a key-value store is the classic case.
- **Transactional sinks**: the job writes inside a transaction that commits only when the checkpoint completes, as with Kafka transactions and two-phase commit. Consumers read only committed data, at the cost of latency equal to the checkpoint interval.

"Exactly-once" in marketing almost always means "effectively once": at-least-once delivery plus idempotence or transactions.

### Worked example: sizing a clickstream job

Count page views per page per 1-minute tumbling window, with 10 s of allowed disorder.

${F}
Input: 200,000 events/s, 500 bytes each = 100 MB/s
Distinct pages active per minute: 2M keys
State per key: page id (16 B) + count (8 B) + overhead (~40 B) = ~64 B
Open windows: current + 1 waiting on the watermark = 2
State size: 2M * 2 * 64 B ≈ 256 MB (easily fits across 8 tasks)
Checkpoint every 30 s; replay on failure ≤ 30 s * 200k = 6M events
Output: 2M rows/min upserted on key (page_id, window_end)
${F}

Because the sink is keyed on page and window end, replaying 6 million events after a crash rewrites the same rows with the same counts. No transactional sink is needed.

## Lambda versus Kappa

The **Lambda architecture** runs a batch layer for accurate historical results and a speed layer for fresh approximate ones, merging them at query time. It works but means writing and maintaining every computation twice in two frameworks. The **Kappa architecture** keeps one streaming code path; to recompute history you replay the retained log through a new version of the job and swap outputs when it catches up. With durable logs and event-time semantics, Kappa is the default for new systems. Lambda survives where batch engines are far cheaper for very large historical scans.

## Common mistakes

- **Windowing by processing time** and getting different numbers on every replay.
- **Unbounded state**: session or dedup state without TTL that grows until the job falls over.
- **Hot keys**: one celebrity page or tenant lands on a single task; pre-aggregate with a salted key, then combine.
- **Claiming exactly-once** while writing to a non-idempotent sink such as an append-only log or an email sender.
- **Ignoring late data** silently instead of measuring how much is dropped.

## In the interview

Pin down event time early: "Events carry a client timestamp; I window on event time with a watermark of max-seen minus 10 seconds and one minute of allowed lateness." Choose the window type per metric, size the keyed state with numbers, and say where checkpoints go and how often. Explain exactly-once in terms of the sink: "Results are upserted keyed by key and window end, so replays are harmless." Finish by choosing Kappa and describing how you would backfill by replaying the log.`,
    quiz: [
      {
        q: 'A 15-minute sliding window advances every 5 minutes. How many windows does each event belong to?',
        options: ['1', '5', '15', '3'],
        answer: 3,
        explain: 'An event belongs to size / slide windows, here 15 / 5 = 3. Tumbling windows are the special case where size equals slide, giving exactly one.',
      },
      {
        q: 'What does a watermark at time T tell an operator?',
        options: ['No more events with event time before T are expected', 'All events up to processing time T are checkpointed', 'The sink has committed results up to T', 'Events after T will be dropped'],
        answer: 0,
        explain: 'A watermark is a statement about event-time completeness. When it passes a window end, the window can fire; anything older arriving later is considered late.',
      },
      {
        q: 'A job restores from a checkpoint and replays 30 seconds of events. Which sink keeps the output free of duplicates without transactions?',
        options: ['Appending each result to a log', 'Sending each result as an email', 'Upserting rows keyed by (key, window end)', 'Incrementing a remote counter per result'],
        answer: 2,
        explain: 'An upsert on a deterministic key is idempotent: the replayed write replaces the earlier identical row. Appends and increments double-count on replay.',
      },
    ],
    diagram: {
      nodes: [
        { id: 'src', label: 'Producers', kind: 'client' },
        { id: 'log', label: 'Event log\n(partitioned)', kind: 'kafka' },
        { id: 'win', label: 'Windowed operator\n+ watermark', kind: 'worker' },
        { id: 'state', label: 'Keyed state\n(RocksDB)', kind: 'cache' },
        { id: 'ckpt', label: 'Checkpoints', kind: 'objectstorage' },
        { id: 'sink', label: 'Idempotent sink', kind: 'olap' },
      ],
      edges: [
        { from: 'src', to: 'log', label: 'events' },
        { from: 'log', to: 'win', label: 'by key' },
        { from: 'win', to: 'state', label: 'read/update' },
        { from: 'state', to: 'ckpt', label: 'snapshot' },
        { from: 'win', to: 'sink', label: 'upsert results' },
      ],
    },
    practice: ['google-analytics', 'top-k-rankings', 'metrics-logging-aggregation'],
  },

  // ───────────────────────────────────────────── Storage engines
  {
    slug: 'storage-engines',
    title: 'Storage Engines: B-Trees and LSM Trees',
    subtitle: 'What happens under a database write, and why it decides read and write costs.',
    level: 'L3',
    body: `## Why the engine matters

Two databases can expose the same API and behave completely differently under load because of the structure that stores bytes on disk. The storage engine decides how many disk writes one logical write costs, how many disk reads a lookup needs and how much space the data takes. Interviewers ask about it when a design is write-heavy (metrics, logs, messaging) or when you claim one database will be fast. The two families that dominate are **B-trees**, which update data in place, and **LSM trees**, which append and merge later.

## Pages and the write-ahead log

Disks and SSDs read and write in blocks, so engines organise data into fixed-size **pages**, typically 4 to 16 KB. A page holds a header, a slot array pointing at records, and the records themselves, packed from the end of the page towards the slots. Rows are located by page and slot, and a buffer pool caches hot pages in memory.

Changing a page in place is not crash-safe: power can fail halfway through a 16 KB write. So every engine first appends a description of the change to a **write-ahead log (WAL)** and fsyncs it. Only after the WAL entry is durable is the change acknowledged. Dirty pages are flushed later, and on restart the engine replays the WAL from the last checkpoint. Appending to a log is sequential and cheap; that one fact is why both families exist.

## B-trees

A B-tree is a balanced tree of pages. Interior pages hold sorted keys and child pointers; leaf pages hold the keys and either the rows (clustered index, as in InnoDB) or pointers to them. With hundreds of keys per page, the tree is wide and shallow.

### Lookups and splits

A lookup walks from the root to a leaf, one page per level. When an insert targets a full leaf, the engine **splits** it: allocate a new page, move half the keys across, and insert a separator key into the parent. If the parent is full it splits too, and occasionally the root splits and the tree grows a level. Deletes can merge underfull pages, though many engines simply leave free space for reuse.

### Strengths and costs

B-trees give predictable reads: one path, a few pages, most of them cached. Range scans walk adjacent leaves. The cost is on writes: changing a 100-byte row dirties a whole 16 KB page, and random inserts scatter writes across the disk. Pages also run partly empty after splits, typically 60 to 70% full.

## LSM trees

A **log-structured merge tree** never updates data in place.

1. Writes go to the WAL and to an in-memory sorted structure called the **memtable**.
2. When the memtable reaches a threshold (say 64 MB), it is frozen and flushed as an immutable sorted file, an **SSTable**.
3. Background **compaction** merges SSTables, discarding overwritten values and deleted keys (marked with **tombstones**).

Reads check the memtable, then SSTables from newest to oldest, stopping at the first hit. To avoid opening every file, each SSTable carries a sparse index and a **bloom filter**: a compact bit array that answers "definitely not here" or "maybe here". At about 10 bits per key a bloom filter has roughly a 1% false-positive rate, so a point lookup for a missing key touches almost no files.

### Compaction strategies

- **Leveled** (RocksDB default, LevelDB): data is arranged in levels, each about 10 times larger than the last, and within a level files do not overlap. Reads touch at most one file per level. Compaction rewrites data often, so write cost is high but space overhead is low.
- **Size-tiered** (Cassandra default): similarly sized SSTables are merged together when enough accumulate. Writes are cheaper, but a key may live in many files, reads cost more, and temporary space during a large merge can double usage.
- **Time-window** compaction groups data by time and suits TTL-heavy time series, where whole files expire and are dropped without rewriting.

## Amplification, with numbers

Three ratios capture engine trade-offs:

- **Write amplification**: bytes written to disk per byte written by the application.
- **Read amplification**: disk reads per logical lookup.
- **Space amplification**: bytes on disk per byte of live data.

### Worked example

An application writes 100-byte rows at 50,000 writes/s, which is 5 MB/s of logical data.

${F}
B-tree (16 KB pages, random keys, no batching per page):
  WAL: 100 B + page write amortised by checkpointing
  Worst case ~1 page flush per write: 16 KB / 100 B = 160x
  Realistic with buffer pool coalescing: ~10-30x -> 50-150 MB/s
  Point read: 3-4 levels, top levels cached -> ~1 disk read
LSM, leveled, 5 levels, fanout 10:
  WAL 1x + flush 1x + each level rewrite ~10x/2 -> ~10-30x total
  Writes are sequential, so the same MB/s costs far less on SSDs
  Point read: memtable + 1 file per level, bloom filters skip most
  -> ~1-2 disk reads
  Space: ~1.1x with leveled, up to ~2x with size-tiered
${F}

The amplification factors overlap more than slogans suggest. LSM wins on writes mainly because its writes are large and sequential, and it compresses better because SSTables are immutable and densely packed. B-trees win on read latency consistency and range scans with no compaction debt.

## Which databases use which

| Engine | Structure |
|---|---|
| PostgreSQL, MySQL InnoDB, SQL Server, Oracle | B-tree (B+ tree) |
| SQLite, LMDB, BoltDB | B-tree |
| RocksDB, LevelDB, Pebble | LSM (leveled) |
| Cassandra, ScyllaDB | LSM (size-tiered by default) |
| HBase, Bigtable | LSM |
| CockroachDB, TiKV, Kafka Streams state | LSM via RocksDB or Pebble |
| MongoDB WiredTiger | B-tree by default |

## Common mistakes

- **"LSM is always faster."** It is faster for write-heavy workloads; reads of missing or old keys and range scans across many files can be slower, and compaction competes for disk I/O.
- **Forgetting compaction debt**: if writes outpace compaction, files pile up, reads slow and the engine eventually stalls writes.
- **Tombstone storms**: deleting many keys in an LSM leaves markers that every read must skip until compaction removes them. Queue-like delete patterns in Cassandra are a known trap.
- **Ignoring the WAL fsync** when quoting write latency; it is the floor for durable writes.
- **Random UUID primary keys in a B-tree**, which turn every insert into a random page write. Time-ordered IDs keep inserts at the right edge.

## In the interview

Tie the engine to the workload. "Metrics ingestion is append-heavy with recent reads and TTL expiry, so an LSM store with time-window compaction fits. User accounts need fast point reads and transactions, so Postgres on a B-tree." Quote amplification in rough numbers, mention bloom filters when you rely on fast negative lookups, and say what you would monitor: compaction backlog, pending bytes and read latency percentiles. That shows you understand not just which database to pick but why it behaves the way it does.`,
    quiz: [
      {
        q: 'What is the main purpose of a bloom filter on an SSTable?',
        options: ['To compress values', 'To quickly rule out files that cannot contain a key', 'To order keys within the file', 'To store tombstones for deleted keys'],
        answer: 1,
        explain: 'A bloom filter answers "definitely absent" or "maybe present". It lets point lookups skip most SSTables, which keeps LSM read amplification low.',
      },
      {
        q: 'Why do engines write to a WAL before changing pages?',
        options: ['To speed up range scans', 'To replicate data to followers', 'To make crash recovery possible by replaying durable changes', 'To keep pages 100% full'],
        answer: 2,
        explain: 'A torn or lost page write after a crash can be repaired by replaying the log from the last checkpoint. The sequential append is also cheap compared with random page writes.',
      },
      {
        q: 'A write-heavy time-series workload expires data after 7 days. Which choice fits best?',
        options: ['An LSM store with time-window compaction', 'A B-tree with random UUID keys', 'An LSM store with leveled compaction and no TTL', 'A B-tree with a large page size'],
        answer: 0,
        explain: 'Time-window compaction keeps each time range in its own files, so expired data is dropped by deleting whole files instead of rewriting them, and appends stay sequential.',
      },
    ],
    diagram: {
      nodes: [
        { id: 'w', label: 'Write', kind: 'client' },
        { id: 'wal', label: 'WAL (fsync)', kind: 'logging' },
        { id: 'mem', label: 'Memtable\n(sorted, RAM)', kind: 'cache' },
        { id: 'l0', label: 'SSTables L0\n+ bloom filters', kind: 'filestorage' },
        { id: 'comp', label: 'Compaction', kind: 'worker' },
        { id: 'ln', label: 'SSTables L1..Ln', kind: 'objectstorage' },
      ],
      edges: [
        { from: 'w', to: 'wal', label: 'append' },
        { from: 'w', to: 'mem', label: 'insert' },
        { from: 'mem', to: 'l0', label: 'flush at 64 MB' },
        { from: 'l0', to: 'comp', label: 'merge' },
        { from: 'comp', to: 'ln', label: 'rewrite sorted' },
      ],
    },
    practice: ['distributed-key-value-store', 'metrics-logging-aggregation', 'distributed-log-kafka'],
  },
];
