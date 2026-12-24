import type { ChapterSource } from '../types';

// Markdown code fence, kept out of the template literals so they need no escaping.
const F = '```';

export const hldChaptersB: ChapterSource[] = [
  // ───────────────────────────────────────────── SLIs, SLOs and error budgets
  {
    slug: 'slis-slos-error-budgets',
    title: 'SLIs, SLOs and Error Budgets',
    subtitle: 'Turn "it should be reliable" into numbers you can measure, alert on and trade.',
    level: 'L2',
    body: `## Why reliability needs numbers

"The system should be highly available" is not a requirement; it is a wish. Nobody can tell whether it has been met, and nobody can decide whether a risky deploy is acceptable. Reliability engineering replaces the wish with three linked ideas:

- **SLI (service level indicator)**: a measured ratio, such as "the fraction of HTTP requests that returned a non-5xx response in under 300 ms".
- **SLO (service level objective)**: a target for that SLI over a window, such as "99.9% over a rolling 28 days".
- **Error budget**: the amount of failure the SLO allows, here 0.1% of requests. It is something you spend, not something you hoard.

An **SLA** is different again: it is a contract with customers, usually looser than the internal SLO, with money attached when it is missed. You set the SLO tighter than the SLA so you notice trouble before it costs you.

## Availability math: what the nines cost

Each extra nine cuts allowed downtime by ten. Memorise the rough figures; interviewers love to ask.

| Availability | Downtime per 30-day month | Downtime per year |
|---|---|---|
| 99% | 7.2 hours | 3.65 days |
| 99.9% | 43.2 minutes | 8.76 hours |
| 99.95% | 21.6 minutes | 4.38 hours |
| 99.99% | 4.3 minutes | 52.6 minutes |
| 99.999% | 26 seconds | 5.3 minutes |

The calculation is simple: a 30-day month has 43,200 minutes, so 99.9% leaves 0.001 × 43,200 = 43.2 minutes. The lesson is practical: at four nines a single human-driven rollback that takes ten minutes blows more than two months of budget. Four nines and above require automated detection and automated rollback, because people are too slow.

## Choosing good SLIs

A good SLI measures what the user experiences, as close to the user as you can measure it. Typical shapes:

- **Availability**: good requests / valid requests. Decide up front whether 4xx counts (usually not: a 404 for a missing item is the system working).
- **Latency**: the fraction of requests faster than a threshold, for example "95% under 200 ms and 99% under 800 ms".
- **Freshness** for pipelines: the fraction of time the newest data is less than N minutes old.
- **Correctness** for batch jobs: the fraction of output records that pass validation.

Measure at the load balancer or from synthetic probes, not only inside the app. A crashed process reports no errors at all, which looks perfect from its own metrics.

### Percentiles, not averages

Averages hide the tail. If 98 requests take 50 ms and 2 take 5 seconds, the mean is about 150 ms and looks fine, while one user in fifty waits five seconds. Use p50 for the typical experience and p99 for the tail. Remember **tail amplification**: a page that fans out to 20 backends, each with a 1% chance of being slow, is slow about 1 − 0.99^20 ≈ 18% of the time. The p99 of a backend becomes the p82 of the page.

Percentiles cannot be averaged across hosts. Aggregate histograms (bucket counts) and compute the percentile from the merged histogram.

## Error budgets and burn-rate alerts

The error budget turns reliability into a shared currency between product and operations. If the budget is healthy, ship faster and run experiments. If it is exhausted, freeze risky launches and spend engineering time on reliability. This replaces arguments with a rule both teams agreed in advance.

Alerting on the raw SLI ("page if errors > 0.1%") is noisy: a two-minute blip pages someone at 3 a.m. for a problem that consumed a sliver of budget. Instead alert on **burn rate**: how fast you are spending the budget relative to the steady pace that would exactly exhaust it at the end of the window.

### Worked example

SLO: 99.9% over 30 days, so the budget is 0.1% of requests. Traffic is 1,000 requests per second, about 2.59 billion per month, giving a budget of 2.59 million failed requests.

- An incident pushes the error rate to 1.44%. Burn rate = 1.44 / 0.1 = **14.4×**. At that pace the whole month's budget is gone in 30 / 14.4 ≈ 2.1 days, and one hour consumes 14.4 / 720 = 2% of the budget. That deserves a page.
- A slow leak at 0.3% errors is a 3× burn: the budget lasts 10 days. That deserves a ticket, not a page.

A common scheme uses two windows per alert so it fires fast and resets fast:

${F}
page   if burn_rate(1h)  > 14.4 and burn_rate(5m)  > 14.4   # 2% budget in 1h
page   if burn_rate(6h)  > 6    and burn_rate(30m) > 6      # 5% budget in 6h
ticket if burn_rate(3d)  > 1    and burn_rate(6h)  > 1      # on track to miss
${F}

The short window stops the alert from firing long after the incident has been fixed.

## Composite availability

Your service is only as available as the things it depends on.

**Serial dependencies multiply.** If a request needs the API (99.95%), the database (99.95%) and an auth service (99.9%), the best case is 0.9995 × 0.9995 × 0.999 ≈ 99.8%. Every hard dependency lowers your ceiling, so you can never promise more than your weakest chain allows.

**Parallel redundancy multiplies the failure probabilities.** Two independent replicas at 99% each, where either can serve, give 1 − (0.01 × 0.01) = 99.99%. Three give 99.9999%. The catch is the word *independent*: two replicas in the same rack, behind the same config push, fail together, and the math collapses.

Practical rules that follow:

- Make dependencies soft where possible. If recommendations fail, show the page without them; that dependency then drops out of the serial product.
- Cache results of critical lookups so a brief outage of the source does not fail requests.
- Budget availability downward: if the product promises 99.9%, each of the five services on the path needs roughly 99.98%.

## Common mistakes

- **Too many SLOs.** Three to five per service, tied to user journeys, beat forty that nobody reads.
- **100% as a target.** It is unachievable, freezes all change, and ignores that users' own networks are less reliable than 99.99%.
- **Measuring only server-side.** Crashes, DNS failures and load balancer errors never reach your app's metrics.
- **Averaging percentiles** across hosts or time windows instead of merging histograms.
- **Ignoring the budget policy.** An error budget with no agreed consequence when it runs out is a dashboard, not a tool.
- **Forgetting dependency math.** Promising 99.99% on top of a database rated at 99.95% is a promise you cannot keep.

## In the interview

When the interviewer says "highly available", turn it into a number: "Let's target 99.9% for reads and 99.95% for checkout, measured at the load balancer over 28 days. That is about 43 minutes of downtime a month for reads." Then show you know what it implies: "At that level we need automated health checks and rollback; a human-paced rollback alone would eat most of the budget."

Name the SLIs per user journey (availability and p99 latency for the read API, freshness for the feed pipeline). When you draw dependencies, call out the serial chain and say how you would make some of them soft. If asked about alerting, mention multi-window burn-rate alerts and explain why they page less often than threshold alerts while still catching fast burns. Finish with the budget policy: when the budget is spent, launches pause and reliability work takes priority.`,
    quiz: [
      {
        q: 'Roughly how much downtime does a 99.9% monthly availability SLO allow in a 30-day month?',
        options: ['4.3 minutes', '43 minutes', '7.2 hours', '26 seconds'],
        answer: 1,
        explain: '30 days is 43,200 minutes; 0.1% of that is 43.2 minutes. 4.3 minutes is four nines, 7.2 hours is two nines.',
      },
      {
        q: 'A request must pass through three services, each 99.9% available, all required. What is the best-case availability of the request?',
        options: ['99.9%', '99.99%', 'About 99.7%', 'About 97%'],
        answer: 2,
        explain: 'Serial dependencies multiply: 0.999^3 ≈ 0.997. Each hard dependency lowers the ceiling.',
      },
      {
        q: 'Why alert on error-budget burn rate rather than on "error rate above the SLO threshold"?',
        options: [
          'Burn-rate alerts need no metrics',
          'Burn rate is cheaper to store',
          'Threshold alerts cannot detect outages',
          'Burn rate pages only when budget is being spent fast enough to matter, cutting noise from brief blips',
        ],
        answer: 3,
        explain: 'A raw threshold fires on every short spike. Burn rate ties the alert to how much budget is at risk, and multi-window checks make it fire fast and reset fast.',
      },
    ],
    diagram: {
      nodes: [
        { id: 'users', label: 'Users', kind: 'client' },
        { id: 'probe', label: 'Synthetic\nprobes', kind: 'external' },
        { id: 'lb', label: 'Load balancer\n(SLI measured)', kind: 'loadbalancer' },
        { id: 'app', label: 'API service', kind: 'appserver' },
        { id: 'db', label: 'Database', kind: 'postgres' },
        { id: 'tsdb', label: 'SLI time series', kind: 'timeseries' },
        { id: 'slo', label: 'SLO + burn-rate\nevaluator', kind: 'monitoring' },
        { id: 'pager', label: 'Pager / ticket', kind: 'notification' },
      ],
      edges: [
        { from: 'users', to: 'lb', label: 'requests' },
        { from: 'probe', to: 'lb', label: 'checks' },
        { from: 'lb', to: 'app', label: 'HTTP' },
        { from: 'app', to: 'db', label: 'SQL' },
        { from: 'lb', to: 'tsdb', label: 'good/total' },
        { from: 'tsdb', to: 'slo', label: 'ratios' },
        { from: 'slo', to: 'pager', label: 'fast burn' },
      ],
    },
    practice: ['server-performance-metrics', 'cluster-health-monitoring', 'oncall-escalation'],
  },

  // ───────────────────────────────────────────── Observability
  {
    slug: 'observability',
    title: 'Observability: Metrics, Logs and Traces',
    subtitle: 'Three signals that let you ask new questions about a running system without redeploying.',
    level: 'L2',
    body: `## Monitoring versus observability

Monitoring answers questions you thought of in advance: is CPU high, is the error rate above 1%. Observability is the ability to answer questions you did not think of, such as "why are checkout requests from Android users in Brazil slow since 14:05?", using data the system already emits. You get there with three complementary signals, each cheap where the others are expensive.

| Signal | What it is | Strength | Weakness |
|---|---|---|---|
| Metrics | Numeric time series with tags | Cheap, fast to query, ideal for alerts | Lose per-request detail |
| Logs | Timestamped event records | Full detail and context | Expensive at volume, slow to aggregate |
| Traces | Tree of timed spans for one request | Show where time goes across services | Usually sampled, need propagation |

The usual workflow moves from cheap to detailed: a metric alert fires, a dashboard narrows it to one service and region, a trace shows which downstream call is slow, and logs for that trace explain why.

## Metrics

Metrics come in a few types: **counters** (only go up: requests served), **gauges** (current value: queue depth), and **histograms** (bucketed distributions: latency). Store latency as histograms so you can compute any percentile later and merge across hosts.

### RED and USE

Two checklists keep dashboards focused:

- **RED** for request-driven services: **R**ate (requests per second), **E**rrors (failed requests per second), **D**uration (latency distribution). Every service gets these three, the same way, so on-call engineers can read any dashboard.
- **USE** for resources such as CPU, disks, connection pools and queues: **U**tilisation (how busy), **S**aturation (how much work is waiting), **E**rrors. Saturation is the one people forget; a pool at 100% utilisation with 500 waiters is the real story.

### Cardinality

Each unique combination of metric name and tag values is a separate time series. Tags multiply:

${F}
http_requests_total{service, endpoint, status, region}
  20 endpoints × 8 statuses × 6 regions = 960 series per service
add user_id with 2M users  → 1.9 billion series
${F}

That second line will take down most metrics backends. Keep tag values bounded (status code class, region, endpoint template like \`/users/:id\` rather than the raw path). High-cardinality fields such as user ID, order ID or trace ID belong in logs and traces, not metric tags.

## Logs

Write **structured logs**: one JSON object per event with consistent field names, not free text. A line such as

${F}json
{"ts":"2026-03-02T14:05:11Z","level":"error","service":"checkout",
 "trace_id":"4bf92f35","user_tier":"gold","msg":"payment timeout","dep":"psp","ms":3001}
${F}

can be filtered and grouped by any field. Rules worth stating:

- Always include \`trace_id\` so logs join with traces.
- Never log secrets, tokens, full card numbers or passwords; redact at the library level.
- Control volume: sample or drop debug logs in production, keep all errors, and set retention by tier (hot searchable storage for 7 days, object storage for months).

## Distributed tracing

A **trace** represents one request's journey. It is a tree of **spans**; each span records a service, operation, start time, duration and attributes, plus its parent span ID. The trace view shows at a glance that 900 ms of a 1,100 ms request was spent waiting on one database call.

### Context propagation

Tracing works only if every hop forwards the trace context. The standard W3C \`traceparent\` header carries the trace ID and parent span ID over HTTP; for queues, the producer puts the same fields in message headers and the consumer continues the trace. One service that drops the header breaks the tree into fragments, which is why tracing is usually built into shared client libraries rather than left to each team.

### Sampling

Recording every span at high traffic is expensive. Two strategies:

- **Head-based sampling** decides at the first service (keep 1%) and propagates the decision. Cheap and simple, but it throws away most of the interesting slow or failed requests.
- **Tail-based sampling** buffers all spans of a trace in a collector, then keeps the trace if it was slow, errored, or randomly selected. Better data, but the collector needs memory to hold traces until they finish.

### Worked example

A service handles 20,000 requests per second; each trace has 15 spans of about 500 bytes. Keeping everything is 20,000 × 15 × 500 B = 150 MB/s, roughly 13 TB per day. With tail sampling that keeps all errors (0.5%), all requests over 1 s (1%) and 1% of the rest, you keep about 2.5% of traces: around 325 GB per day, and you keep every trace that matters during an incident.

## Dashboards and alerting

Build a small number of dashboards in layers: a service overview showing RED and the SLO, then drill-down per dependency and per resource with USE. Put deploy markers on graphs; a large share of incidents start with a change.

For alerts, follow one principle: **page a human only when user-facing harm is happening or imminent and a human must act.** That means:

- Page on symptoms (SLO burn, error rate, latency) rather than causes (CPU at 85%). High CPU with happy users is not an emergency.
- Send cause-level signals (disk filling in 3 days, certificate expiring in 14) to tickets.
- Every page links to a runbook and a dashboard.
- Review pages weekly; delete or fix any alert that fired without needing action.

## Common mistakes

- Putting user IDs or raw URLs in metric tags and exploding cardinality.
- Unstructured logs that can only be searched with regular expressions.
- Tracing only some services, so the critical hop is a gap in every trace.
- Head sampling at 0.1% and then finding no trace of the failure you are debugging.
- Alerting on every cause metric, training on-call engineers to ignore pages.
- Running the monitoring stack on the same cluster it monitors, so it dies with the outage.

## In the interview

Bring observability up during deep-dives rather than waiting to be asked. A short, structured answer works: "Each service emits RED metrics as histograms with bounded tags; logs are structured JSON with trace IDs, shipped through Kafka to a search store; traces use W3C context propagation in our shared HTTP and queue clients, with tail-based sampling that keeps all errors and slow requests. Alerts page on SLO burn; resource warnings go to tickets." Then mention one scale concern, usually cardinality or log volume, with a number. If you are designing a monitoring system itself, add that it must be isolated from what it monitors and should degrade gracefully, dropping debug data before error data.`,
    quiz: [
      {
        q: 'Which field is the worst choice for a metric tag?',
        options: ['HTTP status class (2xx, 5xx)', 'region', 'user_id', 'endpoint template like /orders/:id'],
        answer: 2,
        explain: 'user_id has millions of values, so it multiplies the series count and can overwhelm the metrics store. Put it in logs or trace attributes instead.',
      },
      {
        q: 'What is the main advantage of tail-based sampling over head-based sampling?',
        options: [
          'It keeps traces based on their outcome, so slow and failed requests are retained',
          'It needs no collector',
          'It requires no context propagation',
          'It uses less memory than head-based sampling',
        ],
        answer: 0,
        explain: 'Tail sampling decides after the trace completes, so it can keep every error and slow request. The cost is buffering spans in a collector.',
      },
      {
        q: 'Which alert should page an on-call engineer at night?',
        options: [
          'CPU above 80% on one host',
          'Disk will be full in 5 days',
          'A dependency logged a single warning',
          'Checkout error budget burning at 14× for the last hour',
        ],
        answer: 3,
        explain: 'Page on user-facing symptoms that need action now. The others are cause-level signals that belong in tickets or dashboards.',
      },
    ],
    diagram: {
      nodes: [
        { id: 'svc', label: 'Services +\nshared SDK', kind: 'microservice' },
        { id: 'agent', label: 'Collector agent', kind: 'worker' },
        { id: 'bus', label: 'Telemetry\npipeline', kind: 'kafka' },
        { id: 'tsdb', label: 'Metrics store', kind: 'timeseries' },
        { id: 'logs', label: 'Log index', kind: 'elasticsearch' },
        { id: 'traces', label: 'Trace store\n(tail sampled)', kind: 'cassandra' },
        { id: 'alert', label: 'Dashboards\n+ alerting', kind: 'monitoring' },
        { id: 'oncall', label: 'On-call', kind: 'notification' },
      ],
      edges: [
        { from: 'svc', to: 'agent', label: 'metrics/logs/spans' },
        { from: 'agent', to: 'bus', label: 'batched' },
        { from: 'bus', to: 'tsdb', label: 'metrics' },
        { from: 'bus', to: 'logs', label: 'logs' },
        { from: 'bus', to: 'traces', label: 'spans' },
        { from: 'tsdb', to: 'alert', label: 'queries' },
        { from: 'alert', to: 'oncall', label: 'page on SLO' },
      ],
    },
    practice: ['metrics-logging-aggregation', 'distributed-tracing', 'cluster-health-monitoring'],
  },

  // ───────────────────────────────────────────── Failure and disaster recovery
  {
    slug: 'failure-and-disaster-recovery',
    title: 'Failure Modes and Disaster Recovery',
    subtitle: 'How systems break, how to contain the damage, and how to come back from losing a region.',
    level: 'L3',
    body: `## Everything fails, differently

At scale, failure is not an event but a steady background rate. With 10,000 disks and a 2% annual failure rate, you lose a disk every other day. Designing for resilience starts with knowing the shapes failure takes, because each needs a different defence.

| Failure | What it looks like | Why it is dangerous |
|---|---|---|
| Crash | Process or host stops | Easiest: health checks catch it quickly |
| Slow | Responds, but 10× slower | Callers hang, threads pile up, failure spreads |
| Partial | Some requests or shards fail | Averages look fine; a subset of users is broken |
| Gray | Health checks pass, real traffic fails | Automation keeps sending traffic to it |
| Cascading | One failure overloads the next | Turns a small fault into a full outage |

Slow is worse than dead. A dead dependency fails fast; a slow one holds connections and threads until the caller also stops responding. Gray failures are the hardest: a node whose disk is failing may answer the shallow \`/health\` check while every real write times out. Defend with health checks that exercise real dependencies, and with outlier detection that ejects hosts whose error rate is much worse than their peers.

## Timeouts and retries

Every network call needs a **timeout**, set from the dependency's measured latency (for example slightly above its p99.9), and shorter than the caller's own deadline. Better still, propagate a **deadline** so a downstream service does not keep working on a request the user has already abandoned.

**Retries** fix transient faults but can multiply load. If each of three layers retries three times, one user request can become 27 calls to the bottom service just when it is struggling. Rules:

- Retry only idempotent operations, or make operations idempotent with an idempotency key.
- Retry at one layer, usually the one closest to the user.
- Use **exponential backoff with jitter** so clients do not retry in synchronised waves.
- Cap retries with a **retry budget**, for example retries may not exceed 10% of normal requests.

${F}python
def call_with_retry(fn, attempts=3, base=0.1, cap=2.0):
    for i in range(attempts):
        try:
            return fn()
        except TransientError:
            if i == attempts - 1:
                raise
            time.sleep(random.uniform(0, min(cap, base * 2 ** i)))  # full jitter
${F}

## Circuit breakers, bulkheads and load shedding

A **circuit breaker** wraps calls to a dependency and tracks failures. When failures cross a threshold it **opens** and fails calls immediately, with a fallback such as cached data, instead of waiting on timeouts. After a cool-down it goes **half-open** and lets a few trial calls through; success closes it again. The breaker protects both sides: the caller stops wasting threads and the dependency gets room to recover.

A **bulkhead** isolates resources so one failing area cannot sink the rest, like compartments in a ship. Give each dependency its own connection pool or thread pool: if the recommendations service hangs, it exhausts only its 20 threads, and checkout's pool is untouched. The same idea applies to tenants (per-customer quotas) and to cells (independent copies of the stack serving a slice of users).

**Load shedding** rejects work early when a server is past capacity, returning 503 quickly rather than accepting everything and timing out on all of it. Shed by priority: drop prefetch and analytics calls before checkout. A server that serves 80% of requests well is better than one that serves 100% of them badly.

## RPO and RTO

Disaster recovery planning starts with two numbers per system:

- **RPO (recovery point objective)**: how much data you can afford to lose, measured in time. Nightly backups mean an RPO of up to 24 hours.
- **RTO (recovery time objective)**: how long the system may be down before it is restored.

Both cost money as they shrink. A payments ledger may need an RPO near zero (synchronous replication) and an RTO of minutes. An internal analytics warehouse may accept an RPO of a day and an RTO of a day.

### Backups

Replication is not a backup: a bad migration or a \`DELETE\` without a \`WHERE\` replicates to every copy within seconds. Keep point-in-time recovery (periodic snapshots plus a continuous write-ahead log archive), store copies in another region and account, make them immutable for a retention period, and **test restores regularly**. An untested backup is a hope.

## Multi-AZ and multi-region

**Multi-AZ** (several data centres within one region, a few milliseconds apart) handles the most common large failures: a power or network loss in one building. Synchronous replication is affordable at that latency, so RPO can be zero. This should be the default for anything important.

**Multi-region** protects against losing an entire region or a region-wide bad deploy, at much higher cost and complexity.

| Pattern | How it works | RPO / RTO | Cost and complexity |
|---|---|---|---|
| Backup and restore | Restore backups in another region | Hours / hours | Low |
| Active-passive (warm standby) | Async replica in region B, scaled-down stack, fail over by DNS | Seconds to minutes / minutes | Medium |
| Active-active | Both regions take writes; data partitioned by user or merged | Near zero / near zero | High: conflicts, routing, double capacity |

### Worked example

An order service runs in us-east with an async replica in us-west. Replication lag averages 2 seconds at 3,000 writes per second. If us-east is lost, up to about 6,000 recent orders may be missing: that is the effective RPO. Failover needs promotion of the replica (1 minute), scaling the standby from 20% to full capacity (8 minutes) and a DNS change with a 60-second TTL: an RTO of roughly 10 minutes. If the business wants zero lost orders, options are synchronous cross-region writes (adds about 60 ms to every order) or routing each user's writes to a home region so only that region's in-flight data is at risk.

## Game days and chaos engineering

Failover that has never been exercised usually fails when needed: credentials missing in the standby region, capacity quotas too low, a hard-coded endpoint. Run **game days**: planned exercises where you kill an AZ, fail over a database or inject latency into a dependency, with people watching dashboards and a rollback plan. Start in staging, then move to production at low-traffic hours with a small blast radius. Record what broke and fix it; that list is the real output.

## Common mistakes

- No timeouts, or timeouts longer than the caller's own deadline.
- Retries at every layer without jitter or budget, creating retry storms.
- Treating replicas as backups.
- Claiming multi-region resilience while the control plane, DNS or secrets live in one region.
- Standby regions sized at 10% with no tested way to scale before traffic arrives.
- Shallow health checks that mark gray-failing hosts healthy.

## In the interview

Walk through failure deliberately: "What happens if this dependency is slow, not dead?" Then name the defence: timeouts with deadlines, one retry layer with jittered backoff, a circuit breaker with a cached fallback, and bulkheaded pools. For data, ask for RPO and RTO before choosing a pattern; quote the numbers your design achieves, as in the worked example. Default to multi-AZ with synchronous replication, and present multi-region active-passive or active-active as an explicit cost trade-off. Close by saying you would prove it with game days, because an untested recovery plan is not a plan.`,
    quiz: [
      {
        q: 'Why is a slow dependency often more dangerous than a crashed one?',
        options: [
          'Slow dependencies corrupt data',
          'Callers hold threads and connections waiting, so the failure spreads upstream',
          'Load balancers cannot route to slow hosts',
          'Slow dependencies always trigger retries at every layer',
        ],
        answer: 1,
        explain: 'A crash fails fast. A slow dependency ties up caller resources until the caller also stops responding, which is how cascades start. Timeouts and circuit breakers contain it.',
      },
      {
        q: 'A database replicates synchronously across three AZs. A bad migration drops a column. What protects you?',
        options: [
          'The replicas, since they hold copies',
          'Multi-AZ failover',
          'A circuit breaker on the database',
          'Point-in-time backups restored from before the migration',
        ],
        answer: 3,
        explain: 'Replication copies the mistake to every replica in seconds. Only backups with point-in-time recovery let you go back to before the bad change.',
      },
      {
        q: 'Which multi-region pattern typically gives near-zero RPO and RTO but needs conflict handling and double capacity?',
        options: ['Backup and restore', 'Active-passive warm standby', 'Active-active', 'Single region, multi-AZ'],
        answer: 2,
        explain: 'Active-active serves and writes in both regions, so losing one costs almost nothing, but concurrent writes must be partitioned or merged and each region must absorb all traffic.',
      },
    ],
    diagram: {
      nodes: [
        { id: 'users', label: 'Users', kind: 'client' },
        { id: 'dns', label: 'Global DNS /\nhealth routing', kind: 'loadbalancer' },
        { id: 'appA', label: 'Region A app\n(active)', kind: 'appserver' },
        { id: 'appB', label: 'Region B app\n(warm standby)', kind: 'appserver' },
        { id: 'dbA', label: 'Primary DB\n(multi-AZ)', kind: 'postgres' },
        { id: 'dbB', label: 'Replica DB', kind: 'postgres' },
        { id: 'backup', label: 'Immutable\nbackups', kind: 'objectstorage' },
      ],
      edges: [
        { from: 'users', to: 'dns', label: 'HTTPS' },
        { from: 'dns', to: 'appA', label: 'normal' },
        { from: 'dns', to: 'appB', label: 'failover' },
        { from: 'appA', to: 'dbA', label: 'writes' },
        { from: 'appB', to: 'dbB', label: 'reads' },
        { from: 'dbA', to: 'dbB', label: 'async repl' },
        { from: 'dbA', to: 'backup', label: 'WAL + snaps' },
      ],
    },
    practice: ['database-control-plane', 'cloud-data-migration', 'hld-payment-system'],
  },

  // ───────────────────────────────────────────── Authentication and authorization
  {
    slug: 'authn-and-authz-at-scale',
    title: 'Authentication and Authorization at Scale',
    subtitle: 'Who is calling, what they may do, and how to check both on every request cheaply.',
    level: 'L2',
    body: `## Two different questions

**Authentication (authn)** asks who the caller is. **Authorization (authz)** asks whether that caller may perform this action on this resource. They are often blurred together, but they scale differently: authentication happens once per login and is then represented by a credential, while authorization happens on every request and depends on the resource being touched.

## Sessions versus tokens

After a user logs in, the server needs a way to recognise later requests.

**Server-side sessions**: the server creates a random session ID, stores \`session_id → user, expiry\` in a shared store such as Redis, and sends the ID in an \`HttpOnly\`, \`Secure\`, \`SameSite\` cookie. Every request does one lookup.

**Self-contained tokens (JWT)**: the server signs a token containing claims such as user ID, roles and expiry. Any service with the public key can verify it locally with no lookup.

| | Session ID | JWT access token |
|---|---|---|
| Per-request cost | One cache lookup | Signature check, no network |
| Revocation | Delete the row: instant | Hard: valid until it expires |
| Size | ~32 bytes | Often 500 B to 1 KB+ |
| Best for | Browser apps, one backend | Many services, APIs, mobile |

Neither is universally better. A common design uses both: a session cookie at the edge for the browser, and a short-lived JWT minted by the gateway for internal service-to-service calls.

## Access tokens, refresh tokens and revocation

The revocation weakness of JWTs is handled by making them short-lived. Issue an **access token** valid for 5 to 15 minutes and a **refresh token** valid for days or weeks. The refresh token is stored by the auth service (so it can be revoked), sent only to the token endpoint, and **rotated** on each use: every refresh returns a new refresh token and invalidates the old one. If an old refresh token is ever presented again, someone stole it; revoke the whole token family and force re-login.

For immediate revocation of access tokens (a fired employee, a compromised account), keep a small **deny list** of revoked token IDs or a per-user "tokens issued before T are invalid" timestamp, pushed to gateways. Because access tokens are short-lived, the list only needs entries for the last 15 minutes.

### Worked example

A platform has 50 million daily users and 200,000 requests per second. With sessions in Redis, that is 200,000 lookups per second: manageable with a cluster of a few nodes, at about 0.5 ms each. With 10-minute JWTs, verification is local, and the auth service handles only refreshes: at most 50M users × 6 refreshes per active hour, but realistically each user is active about one hour a day, so about 300 million refreshes a day, or roughly 3,500 per second. The deny list holds only tokens revoked in the last 10 minutes, usually a few thousand entries, small enough to keep in every gateway's memory.

## OAuth 2.0 and OpenID Connect

**OAuth 2.0** is a delegation protocol: it lets an application get limited access to a user's resources on another service without seeing the user's password. **OpenID Connect (OIDC)** adds an identity layer on top, returning an **ID token** that says who the user is. "Sign in with Google" is OIDC.

The flow to know is **authorization code with PKCE**:

${F}
1. App generates code_verifier, sends code_challenge = SHA256(verifier)
2. Browser → /authorize?client_id&redirect_uri&scope&code_challenge
3. User logs in at the identity provider and consents
4. IdP redirects back with a short-lived authorization code
5. App backend → /token with code + code_verifier
6. IdP returns access token (+ refresh token, + ID token for OIDC)
${F}

PKCE stops an attacker who intercepts the code from redeeming it. Tokens never pass through the browser's URL bar. For machine-to-machine calls with no user, use the **client credentials** flow. Avoid the old implicit flow and the password grant.

## API keys

API keys identify a calling application, not a user, and suit server-to-server integrations. Treat them like passwords: generate long random keys, show the full key once, store only a hash, and keep a short visible prefix (\`sk_live_ab12…\`) so users can tell keys apart. Support multiple active keys per account so customers can rotate without downtime, attach scopes to each key, and log usage per key.

## Authorization models

**RBAC (role-based access control)** assigns permissions to roles and roles to users: an "editor" may update documents. It is simple to audit but struggles with rules like "editors may edit only documents in their own department during business hours", which leads to role explosion.

**ABAC (attribute-based access control)** evaluates a policy over attributes of the user, resource, action and environment. It handles fine-grained rules, at the cost of being harder to reason about. Many systems also use **relationship-based** checks ("is this user a member of the folder that contains this document?"), the model behind document-sharing systems.

### Centralised policy service

With dozens of services, scattering \`if user.role == 'admin'\` checks everywhere leads to drift and gaps. A common pattern is a central **policy decision point**: services ask \`can(user, action, resource)\` and get allow or deny. Policies are written once, versioned and audited. To avoid a network hop on every request, push policies to a sidecar or library that evaluates locally and cache decisions briefly. Coarse checks (is the token valid, does it have the scope) happen at the gateway; fine-grained resource checks happen in the service that owns the resource.

## Protecting login

Login endpoints are attacked constantly. Defences:

- **Rate limit** by account and by IP: for example 5 failed attempts per account per 15 minutes, then exponential delay or a challenge, and per-IP limits to slow credential stuffing across many accounts.
- Return the same error for "unknown user" and "wrong password" to avoid revealing which accounts exist.
- Offer multi-factor authentication and check new passwords against lists of known breached passwords.

### Password storage

Never store passwords or reversible encryptions of them. Store a hash from a deliberately slow, salted algorithm: **Argon2id**, **bcrypt** or **scrypt**, tuned so one hash takes around 100 ms on your servers. A unique random salt per user defeats precomputed tables; the slowness makes offline guessing expensive after a breach. Fast hashes such as SHA-256 are wrong here because attackers can try billions per second.

## Common mistakes

- Long-lived JWTs with no revocation path.
- Storing tokens in \`localStorage\`, where any injected script can read them; prefer \`HttpOnly\` cookies for browsers.
- Trusting claims from a JWT without verifying the signature, or accepting \`alg: none\`.
- Doing authorization only at the gateway, so internal calls bypass resource checks.
- Storing API keys in plain text, or allowing only one key per account.
- Hashing passwords with a fast unsalted hash.

## In the interview

Separate the two questions out loud: "Authentication happens at login and yields a token; authorization happens per request, close to the resource." State your token choice with its trade-off: short-lived JWT access tokens verified at the gateway, rotating refresh tokens held by the auth service, and a small deny list for urgent revocation. If third-party login comes up, name the authorization code flow with PKCE. Pick RBAC for simple products and mention ABAC or a policy service when rules get fine-grained. Close with abuse protection: rate limits on login, Argon2id or bcrypt for passwords, and hashed API keys. That covers what most interviewers want in a few minutes.`,
    quiz: [
      {
        q: 'What is the main drawback of long-lived JWT access tokens compared with server-side sessions?',
        options: [
          'They cannot carry user roles',
          'They require a database lookup per request',
          'They are hard to revoke before they expire',
          'They only work over HTTP/2',
        ],
        answer: 2,
        explain: 'A JWT is verified locally, so the server cannot simply forget it. Keep access tokens short-lived and use refresh tokens plus a deny list for revocation.',
      },
      {
        q: 'Why does the authorization code flow use PKCE?',
        options: [
          'So an intercepted authorization code cannot be exchanged for tokens without the code verifier',
          'To encrypt the access token',
          'To remove the need for HTTPS',
          "To let the app read the user's password",
        ],
        answer: 0,
        explain: 'Only the app that created the code_verifier can redeem the code, so stealing the code from a redirect is useless to an attacker.',
      },
      {
        q: 'Which is the right way to store user passwords?',
        options: [
          'AES encryption with a key in the config file',
          'SHA-256 of the password',
          'Plain text in a restricted table',
          'A per-user salted Argon2id or bcrypt hash',
        ],
        answer: 3,
        explain: 'Slow, salted hashes make offline guessing expensive after a breach. Encryption is reversible and fast hashes can be brute-forced at billions per second.',
      },
    ],
    diagram: {
      nodes: [
        { id: 'client', label: 'Browser / app', kind: 'client' },
        { id: 'rl', label: 'Login rate\nlimiter', kind: 'ratelimiter' },
        { id: 'auth', label: 'Auth service\n(OIDC, tokens)', kind: 'auth' },
        { id: 'users', label: 'Users + hashed\npasswords', kind: 'postgres' },
        { id: 'gw', label: 'API gateway\n(verify JWT)', kind: 'apigateway' },
        { id: 'policy', label: 'Policy service', kind: 'microservice' },
        { id: 'svc', label: 'Resource\nservice', kind: 'appserver' },
        { id: 'deny', label: 'Revocation\nlist', kind: 'redis' },
      ],
      edges: [
        { from: 'client', to: 'rl', label: 'login' },
        { from: 'rl', to: 'auth', label: 'allowed' },
        { from: 'auth', to: 'users', label: 'verify hash' },
        { from: 'client', to: 'gw', label: 'Bearer token' },
        { from: 'gw', to: 'deny', label: 'revoked?' },
        { from: 'gw', to: 'svc', label: 'claims' },
        { from: 'svc', to: 'policy', label: 'can(user, act)' },
      ],
    },
    practice: ['user-authentication-system', 'distributed-rate-limiter', 'wire-transfer-api'],
  },
];
