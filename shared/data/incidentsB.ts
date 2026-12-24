import type { Incident } from '../types';

export const incidentsB: Incident[] = [
  {
    slug: 'kafka-broker-disk-full',
    title: 'Order confirmations delayed 20+ min, consumer lag climbing',
    difficulty: 'Medium',
    summary:
      'Customers place orders successfully but confirmation emails and status updates arrive 20 or more minutes late. Lag on the order-events topic keeps growing and producers are logging retries.',
    services: ['order-service', 'kafka-cluster', 'confirm-consumer', 'notification-service', 'config-service'],
    page: {
      alert: 'CRITICAL: confirm-consumer lag on order-events > 50,000 messages for 10 min',
      impact: 'Order confirmations delayed 20+ minutes; checkout latency up; support tickets rising.',
    },
    failingPerMin: 140,
    sources: [
      {
        id: 'dash-lag',
        kind: 'dashboard',
        title: 'Consumer lag: order-events / confirm-consumer',
        cost: 1,
        series: [
          {
            name: 'lag (messages)',
            unit: 'msgs',
            points: [
              300, 280, 320, 310, 290, 300, 330, 310, 340, 900,
              3200, 6900, 11800, 17500, 23600, 29800, 35400, 41200, 46900, 52300,
              57800, 63100, 68700, 74000, 79600, 84900, 90200, 95800, 101300, 106700,
            ],
            markAt: 9,
            markLabel: 'lag starts climbing',
          },
          {
            name: 'confirmation delay p95',
            unit: 'min',
            points: [
              0, 0, 0, 0, 0, 0, 0, 0, 0, 1,
              2, 3, 5, 6, 8, 9, 11, 12, 13, 15,
              16, 17, 18, 19, 20, 21, 22, 23, 24, 25,
            ],
          },
        ],
      },
      {
        id: 'dash-disk',
        kind: 'dashboard',
        title: 'Kafka broker disk usage (data volume)',
        cost: 2,
        series: [
          {
            name: 'broker-1',
            unit: '%',
            points: [
              41, 41, 41, 41, 42, 42, 42, 42, 42, 42,
              42, 42, 42, 42, 42, 42, 42, 42, 42, 43,
              43, 43, 43, 43, 43, 43, 43, 43, 43, 43,
            ],
          },
          {
            name: 'broker-2',
            unit: '%',
            points: [
              96, 96, 97, 97, 97, 98, 98, 98, 99, 100,
              100, 100, 100, 100, 100, 100, 100, 100, 100, 100,
              100, 100, 100, 100, 100, 100, 100, 100, 100, 100,
            ],
            markAt: 9,
            markLabel: 'broker-2 data volume full',
          },
          {
            name: 'broker-3',
            unit: '%',
            points: [
              48, 48, 48, 48, 48, 48, 48, 49, 49, 49,
              49, 49, 49, 49, 49, 49, 49, 49, 49, 49,
              49, 49, 50, 50, 50, 50, 50, 50, 50, 50,
            ],
          },
        ],
      },
      {
        id: 'logs-producer',
        kind: 'logs',
        title: 'order-service producer logs',
        cost: 2,
        lines: [
          '14:09:02Z WARN  order-service-7f9c [kafka-producer] produce to order-events-3 timed out after 30000ms (leader=broker-2), retry 1/10',
          '14:09:02Z WARN  order-service-7f9c [kafka-producer] produce to order-events-7 timed out after 30000ms (leader=broker-2), retry 1/10',
          '14:09:33Z WARN  order-service-2b41 [kafka-producer] NOT_ENOUGH_REPLICAS for order-events-11 (leader=broker-2), retry 2/10',
          '14:10:05Z INFO  order-service-2b41 [kafka-producer] produce to order-events-0 ok (leader=broker-1) 4ms',
          '14:10:05Z INFO  order-service-7f9c [kafka-producer] produce to order-events-5 ok (leader=broker-3) 6ms',
          '14:10:41Z WARN  order-service-9d12 [kafka-producer] buffer.memory 82% used, 4,120 batches waiting on partitions [3,7,11]',
          '14:11:17Z ERROR order-service-9d12 [kafka-producer] order-events-7 exhausted retries, falling back to outbox table',
          '14:11:18Z INFO  order-service-9d12 [outbox] 1,204 events queued for redelivery',
          '14:12:00Z WARN  order-service-7f9c [http] POST /checkout p99 2.8s (target 800ms)',
        ],
      },
      {
        id: 'logs-broker',
        kind: 'logs',
        title: 'broker-2 server log',
        cost: 3,
        lines: [
          '14:08:51Z WARN  broker-2 [LogCleaner] no segments eligible for deletion on order-events (retention.ms=2592000000)',
          '14:09:00Z ERROR broker-2 [ReplicaManager] Error while appending records to order-events-3: java.io.IOException: No space left on device',
          '14:09:00Z ERROR broker-2 [LogDirFailureChannel] Disk error in log dir /var/kafka/data: No space left on device',
          '14:09:01Z WARN  broker-2 [ReplicaManager] Stopping serving replicas in dir /var/kafka/data',
          '14:09:01Z INFO  broker-2 [Partition] order-events-3, order-events-7, order-events-11: leader on offline log dir, not accepting writes',
          '14:09:12Z WARN  broker-2 [ReplicaFetcher] failed to fetch from broker-1 for order-events-4: log dir offline',
          '14:10:30Z INFO  broker-2 [KafkaServer] heartbeat to controller ok (broker still registered)',
          '14:11:44Z WARN  broker-2 [ISR] shrinking ISR for order-events-4 from [1,2,3] to [1,3]',
        ],
      },
      {
        id: 'logs-consumer',
        kind: 'logs',
        title: 'confirm-consumer logs',
        cost: 1,
        lines: [
          '14:08:40Z INFO  confirm-consumer-0 committed offsets for order-events-0,1,2 lag=12',
          '14:09:55Z WARN  confirm-consumer-1 GC pause 410ms (G1 Young)',
          '14:10:10Z INFO  confirm-consumer-1 poll returned 0 records from order-events-3,7,11 for 60s',
          '14:10:40Z INFO  confirm-consumer-2 processed 512 records from order-events-5 in 220ms',
          '14:11:02Z WARN  confirm-consumer-0 GC pause 380ms (G1 Young)',
          '14:11:30Z INFO  confirm-consumer-1 consumer group stable, 3 members, 12 partitions assigned',
          '14:12:05Z INFO  confirm-consumer-2 processed 498 records from order-events-9 in 205ms',
        ],
      },
      {
        id: 'deploys',
        kind: 'deploys',
        title: 'Recent deploys and config pushes',
        cost: 1,
        lines: [
          '13:35Z  notification-service v4.2.0 -> v4.2.1  "update email footer template"  status=healthy',
          '11:02Z  order-service v18.4.0 -> v18.4.1  "add gift-note field to checkout"  status=healthy',
          '2 days ago 09:14Z  config-service push #8812  topic order-events: retention.ms 86400000 -> 2592000000  "keep events longer for analytics backfill"',
          '3 days ago 16:20Z  kafka-cluster rolling restart for JVM patch  status=complete',
        ],
      },
      {
        id: 'config-topic',
        kind: 'config',
        title: 'kafka-topics --describe order-events',
        cost: 2,
        lines: [
          'Topic: order-events  PartitionCount: 12  ReplicationFactor: 3',
          'Configs: retention.ms=2592000000, segment.bytes=1073741824, min.insync.replicas=2, cleanup.policy=delete',
          'Partition 3   Leader: 2  Replicas: 2,1,3  Isr: 2,1,3',
          'Partition 7   Leader: 2  Replicas: 2,3,1  Isr: 2,3,1',
          'Partition 11  Leader: 2  Replicas: 2,1,3  Isr: 2,1,3',
          'Partition 0   Leader: 1  Replicas: 1,2,3  Isr: 1,3',
          'Partition 5   Leader: 3  Replicas: 3,2,1  Isr: 3,1',
          'Broker data volumes: 2 TB each; broker-2 also hosts 3 extra analytics partitions',
        ],
      },
      {
        id: 'traces-checkout',
        kind: 'traces',
        title: 'Trace: POST /checkout (slow sample)',
        cost: 2,
        lines: [
          'trace 9a1f02  POST /checkout  total=31.4s',
          '  order-service validate-cart        12ms',
          '  order-service db.insert(orders)    18ms',
          '  order-service kafka.produce(order-events-7)  31.2s  retries=1  error=TimeoutException leader=broker-2',
          '  order-service outbox.write         9ms',
          '  order-service http.response 202',
        ],
      },
      {
        id: 'runbook-disk',
        kind: 'runbook',
        title: 'Runbook: Kafka broker disk pressure',
        cost: 1,
        lines: [
          '1. Confirm which broker and log dir are full (disk dashboard, broker logs: "No space left on device").',
          '2. Check recent topic config pushes; a retention increase stops the cleaner from deleting segments.',
          '3. Revert retention.ms on the offending topic; the cleaner deletes expired segments within ~5 minutes.',
          '4. Once space is back, trigger preferred-leader election so leadership spreads evenly again.',
          '5. Do NOT restart consumers: a rebalance pauses all partitions and adds lag.',
          '6. Do NOT delete segment files by hand while the broker is running.',
        ],
      },
    ],
    severity: {
      answer: 'SEV2',
      explain:
        'Orders are still being taken and persisted (the outbox catches failed produces), but confirmations and downstream updates are badly delayed for a quarter of partitions. Significant customer impact without data loss or a full outage is SEV2.',
    },
    actions: [
      {
        id: 'revert-retention',
        label: 'Revert order-events retention.ms to 1 day and let the log cleaner purge old segments',
        cost: 6,
        effect: 'mitigates',
        result:
          'Cleaner deleted 1.3 TB of expired segments on broker-2; disk at 38%. Log dir back online, partitions 3/7/11 accepting writes and lag draining.',
      },
      {
        id: 'move-leaders',
        label: 'Move leadership of partitions 3, 7, 11 off broker-2',
        cost: 4,
        effect: 'partial',
        result:
          'New leaders elected on broker-1 and broker-3; writes resume on 2 of 3 partitions. Partition 11 still rejects acks=all writes because ISR dropped below min.insync.replicas=2.',
      },
      {
        id: 'expand-volume',
        label: 'Grow broker-2 data volume by 500 GB',
        cost: 8,
        effect: 'partial',
        result:
          'Volume resized at the cloud layer, but the log dir stays offline until the broker is restarted, and retention will fill the new space again within days.',
      },
      {
        id: 'restart-consumers',
        label: 'Restart all confirm-consumer pods',
        cost: 3,
        effect: 'worsens',
        result:
          'Consumer group rebalanced twice; all 12 partitions paused for 90s. Lag jumped by 18,000 messages and the stuck partitions are still empty.',
      },
      {
        id: 'rollback-notify',
        label: 'Roll back notification-service to v4.2.0',
        cost: 5,
        effect: 'none',
        result: 'Rollback complete. Email send rate unchanged; confirm-consumer lag keeps climbing.',
      },
      {
        id: 'scale-orders',
        label: 'Scale order-service from 12 to 20 pods',
        cost: 3,
        effect: 'none',
        result: 'New pods healthy. They hit the same produce timeouts on partitions 3, 7 and 11.',
      },
    ],
    rootCause: {
      options: [
        'The notification-service deploy broke the email template, so confirmations fail to send',
        'Consumer GC pauses slowed processing until lag snowballed',
        'A retention change from 1 day to 30 days filled broker-2’s disk, taking its partitions offline for writes',
        'The order-service deploy added a field that consumers cannot deserialize',
      ],
      answer: 2,
      evidence: ['dash-disk', 'logs-broker', 'deploys'],
      explain:
        'broker-2’s volume hit 100% at the same minute lag started climbing, its log says "No space left on device" and takes partitions 3/7/11 offline, and the deploy history shows retention on order-events raised to 30 days two days ago. Lag only grows on the partitions broker-2 leads; consumers are healthy and simply receive nothing.',
    },
    postmortem: {
      keyPoints: ['retention', 'disk full', 'broker-2', 'partition leadership', 'consumer lag', 'disk alert', 'config review'],
      model: `## Summary
Order confirmations were delayed by up to 25 minutes because Kafka broker-2 ran out of disk. Two days earlier a config push raised retention on the order-events topic from 1 day to 30 days, so the log cleaner stopped deleting segments and broker-2’s data volume filled. Its log dir went offline and the three partitions it led stopped accepting writes.

## Impact
- About 25% of order events (partitions 3, 7, 11) could not be written for ~40 minutes.
- Confirmation p95 delay reached 25 minutes; checkout p99 rose to 2.8s from produce retries.
- No orders were lost: failed produces fell back to the outbox table and were redelivered.

## Timeline
- D-2 09:14 config push #8812 sets order-events retention.ms to 30 days.
- 14:09 broker-2 volume reaches 100%; log dir marked offline.
- 14:10 consumer lag alert fires; on-call paged.
- 14:22 on-call finds "No space left on device" on broker-2 and links it to the retention push.
- 14:28 retention reverted; cleaner frees 1.3 TB.
- 14:35 partitions writable again; preferred-leader election run.
- 14:58 lag back to baseline.

## Root cause
A retention increase on a high-volume topic was pushed without a capacity check. broker-2 had less headroom than its peers because it also hosted analytics partitions, so it filled first. With min.insync.replicas=2 and a broker’s log dir offline, its partitions rejected writes while the broker itself stayed registered, so leadership did not move automatically.

## What went well
- The outbox pattern prevented any order loss.
- The runbook correctly warned against restarting consumers.

## What went wrong
- No alert on broker disk usage above 85%; the volume sat at 96% for hours.
- The retention change had no review or capacity estimate.
- The first lag alert pointed at consumers, which cost time looking at the wrong service.

## Action items
- Add broker disk alerts at 80% and 90% per log dir. Owner: platform on-call lead.
- Require a capacity estimate and review for retention changes in config-service. Owner: data platform team lead.
- Move analytics backfill to a separate topic with tiered storage. Owner: analytics engineering lead.
- Add a "partitions with offline leader" alert. Owner: SRE team.
- Rebalance partition placement so no broker carries extra load. Owner: platform on-call lead.`,
    },
  },
  {
    slug: 'hot-partition-noisy-tenant',
    title: '5xx spike across many tenants on the public API',
    difficulty: 'Hard',
    summary:
      'The multi-tenant API is returning 5xx errors for dozens of unrelated tenants at once. The key-value store is throttling, and nothing in the deploy history obviously lines up.',
    services: ['api-gateway', 'tenant-api', 'kv-store', 'import-worker', 'shared-retry-lib'],
    page: {
      alert: 'CRITICAL: api-gateway 5xx rate > 8% for 5 min (SLO burn 14x)',
      impact: 'Requests failing for 60+ tenants across all regions; customers reporting failed saves and dashboards not loading.',
    },
    failingPerMin: 900,
    sources: [
      {
        id: 'dash-5xx',
        kind: 'dashboard',
        title: 'API gateway: 5xx rate and affected tenants',
        cost: 1,
        series: [
          {
            name: '5xx rate',
            unit: '%',
            points: [
              0.2, 0.2, 0.3, 0.2, 0.2, 0.3, 0.2, 0.2, 0.3, 0.2,
              0.4, 1.1, 2.6, 4.3, 6.0, 7.4, 8.6, 9.3, 9.9, 10.4,
              10.8, 11.1, 11.5, 11.6, 11.9, 12.0, 12.2, 12.1, 12.3, 12.4,
            ],
            markAt: 10,
            markLabel: 'errors begin',
          },
          {
            name: 'tenants with errors',
            unit: 'tenants',
            points: [
              2, 3, 2, 2, 3, 2, 2, 3, 2, 2,
              4, 11, 22, 31, 40, 47, 53, 57, 60, 62,
              63, 64, 66, 65, 67, 68, 68, 69, 70, 71,
            ],
          },
        ],
      },
      {
        id: 'dash-kv',
        kind: 'dashboard',
        title: 'kv-store: throttling and partition heat',
        cost: 2,
        series: [
          {
            name: 'throttled requests',
            unit: 'req/s',
            points: [
              0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
              120, 640, 1900, 3800, 6100, 8200, 9900, 11300, 12400, 13200,
              13900, 14300, 14800, 15000, 15300, 15500, 15600, 15800, 15900, 16000,
            ],
          },
          {
            name: 'hottest partition (p-0417) capacity used',
            unit: '%',
            points: [
              22, 21, 23, 22, 22, 24, 23, 22, 23, 24,
              100, 100, 100, 100, 100, 100, 100, 100, 100, 100,
              100, 100, 100, 100, 100, 100, 100, 100, 100, 100,
            ],
            markAt: 10,
            markLabel: 'p-0417 saturates',
          },
          {
            name: 'table average partition capacity used',
            unit: '%',
            points: [
              24, 23, 24, 24, 23, 24, 24, 23, 24, 24,
              27, 30, 34, 37, 40, 42, 44, 45, 46, 47,
              47, 48, 48, 49, 49, 49, 50, 50, 50, 50,
            ],
          },
        ],
      },
      {
        id: 'dash-tenants',
        kind: 'dashboard',
        title: 'Requests by tenant (top 3)',
        cost: 2,
        series: [
          {
            name: 't-8812',
            unit: 'req/s',
            points: [
              310, 300, 320, 315, 305, 310, 300, 320, 310, 1800,
              9400, 9600, 9500, 9700, 9600, 9500, 9800, 9700, 9600, 9700,
              9800, 9600, 9700, 9900, 9800, 9700, 9800, 9900, 9800, 9900,
            ],
            markAt: 9,
            markLabel: 'bulk import job started',
          },
          {
            name: 't-1033',
            unit: 'req/s',
            points: [
              420, 410, 430, 425, 415, 420, 430, 410, 420, 425,
              440, 480, 560, 640, 720, 790, 840, 880, 910, 930,
              950, 960, 970, 980, 985, 990, 995, 1000, 1000, 1005,
            ],
          },
          {
            name: 't-2290',
            unit: 'req/s',
            points: [
              380, 375, 390, 385, 380, 390, 385, 380, 390, 385,
              400, 440, 510, 580, 650, 700, 740, 770, 790, 805,
              815, 820, 830, 835, 840, 845, 848, 850, 852, 855,
            ],
          },
        ],
      },
      {
        id: 'logs-api',
        kind: 'logs',
        title: 'tenant-api error logs',
        cost: 2,
        lines: [
          '09:41:07Z WARN  tenant-api-5c2 kv.put ThrottlingException partitionKey=tenant#t-8812 attempt=1/5 backoff=50ms',
          '09:41:07Z WARN  tenant-api-5c2 kv.get ThrottlingException partitionKey=shared#feature-flags attempt=2/5 backoff=50ms tenant=t-1033',
          '09:41:08Z WARN  tenant-api-a91 kv.get ThrottlingException partitionKey=shared#feature-flags attempt=3/5 backoff=50ms tenant=t-2290',
          '09:41:08Z ERROR tenant-api-a91 GET /v2/dashboards 503 after 5 attempts tenant=t-2290',
          '09:41:09Z ERROR tenant-api-3f0 PUT /v2/records 503 after 5 attempts tenant=t-4471',
          '09:41:09Z INFO  tenant-api-3f0 kv request fanout per API call: avg 3.8 (baseline 1.1)',
          '09:41:10Z WARN  tenant-api-7d4 log line truncated to 8KB (new log format)',
          '09:41:11Z ERROR tenant-api-7d4 GET /v2/me 503 after 5 attempts tenant=t-0912',
        ],
      },
      {
        id: 'logs-import',
        kind: 'logs',
        title: 'import-worker logs',
        cost: 2,
        lines: [
          '09:39:58Z INFO  import-worker-1 job imp-55120 started tenant=t-8812 rows=2,400,000 source=csv',
          '09:39:58Z INFO  import-worker-1 job imp-55120 write mode=parallel concurrency=256',
          '09:40:02Z INFO  import-worker-1 job imp-55120 key template "tenant#{tenantId}" sortKey "{rowId}"',
          '09:40:30Z WARN  import-worker-1 job imp-55120 throttled 4,212 writes in last 30s, retrying',
          '09:41:00Z WARN  import-worker-1 job imp-55120 throttled 9,870 writes in last 30s, retrying',
          '09:41:30Z INFO  import-worker-1 job imp-55120 progress 3.1% eta 6h12m',
        ],
      },
      {
        id: 'traces-req',
        kind: 'traces',
        title: 'Trace: GET /v2/dashboards (tenant t-2290)',
        cost: 3,
        lines: [
          'trace 4be771  GET /v2/dashboards  total=1.9s  status=503',
          '  api-gateway route                      2ms',
          '  tenant-api auth                        6ms',
          '  tenant-api kv.get shared#feature-flags attempt 1  ThrottlingException  8ms',
          '  tenant-api kv.get shared#feature-flags attempt 2  ThrottlingException  9ms  (waited 50ms)',
          '  tenant-api kv.get shared#feature-flags attempt 3  ThrottlingException  8ms  (waited 50ms)',
          '  tenant-api kv.get shared#feature-flags attempt 4  ThrottlingException  9ms  (waited 50ms)',
          '  tenant-api kv.get shared#feature-flags attempt 5  ThrottlingException  8ms  (waited 50ms)',
          '  note: shared#feature-flags and tenant#t-8812 both hash to partition p-0417',
        ],
      },
      {
        id: 'deploys',
        kind: 'deploys',
        title: 'Recent deploys',
        cost: 1,
        lines: [
          '08:52Z  tenant-api v7.3.0 -> v7.3.1  "switch to structured JSON logging"  status=healthy',
          '08:30Z  api-gateway TLS certificate rotation  status=complete',
          '07:15Z  import-worker v2.9.0 -> v2.10.0  "raise default concurrency 32 -> 256 for enterprise imports"  status=healthy',
          'yesterday 18:40Z  shared-retry-lib 1.4.0 rolled to all services  "unify retry policy"',
        ],
      },
      {
        id: 'config-retry',
        kind: 'config',
        title: 'Retry policy and gateway limits',
        cost: 2,
        lines: [
          '# shared-retry-lib default policy',
          'maxAttempts: 5',
          'backoff: fixed 50ms',
          'jitter: false',
          'retryOn: [Throttling, Timeout, 5xx]',
          '# api-gateway per-tenant limits',
          'tier.enterprise.rateLimit: unlimited',
          'tier.standard.rateLimit: 500 req/s',
          'tenant t-8812 tier: enterprise',
        ],
      },
      {
        id: 'runbook-kv',
        kind: 'runbook',
        title: 'Runbook: kv-store throttling',
        cost: 1,
        lines: [
          '1. Check whether throttling is table-wide or concentrated on one partition (partition heat panel).',
          '2. A single hot partition is not fixed by raising table capacity; per-partition limits stay the same.',
          '3. Find the dominant key or tenant and rate-limit it at the gateway (gw-ctl tenant-limit set <id> <rps>).',
          '4. Lower retry attempts and enable jitter to stop retries multiplying load.',
          '5. Pause offending background jobs with import-ctl pause <job>.',
        ],
      },
    ],
    severity: {
      answer: 'SEV1',
      explain:
        'More than 12% of requests fail for 70+ tenants in all regions, and the error rate is still rising. Broad, multi-customer impact on the core API is SEV1.',
    },
    actions: [
      {
        id: 'throttle-tenant',
        label: 'Rate-limit tenant t-8812 to 300 req/s at the gateway and pause import job imp-55120',
        cost: 4,
        effect: 'mitigates',
        result:
          'gw-ctl: limit applied, t-8812 traffic down to 300 req/s; import job paused. p-0417 capacity used falls to 31% and 5xx rate drops to 0.4% within 3 minutes.',
      },
      {
        id: 'cap-retries',
        label: 'Hot-patch shared-retry-lib: maxAttempts 2, exponential backoff with jitter',
        cost: 7,
        effect: 'partial',
        result:
          'Config rolled to tenant-api. kv request fanout falls from 3.8 to 1.6 per call and 5xx rate drops to 6%, but p-0417 is still saturated by the import.',
      },
      {
        id: 'add-capacity',
        label: 'Double kv-store table provisioned capacity',
        cost: 5,
        effect: 'partial',
        result:
          'Table capacity doubled; average utilisation falls to 25%. p-0417 stays at 100% because the per-partition limit did not change; 5xx rate dips only to 10%.',
      },
      {
        id: 'raise-retries',
        label: 'Raise client retry attempts from 5 to 10 to ride out throttling',
        cost: 3,
        effect: 'worsens',
        result:
          'Retry volume doubled; throttled requests jump to 27,000 req/s and gateway latency p99 hits 4.2s. 5xx rate climbs to 15%.',
      },
      {
        id: 'rollback-api',
        label: 'Roll back tenant-api to v7.3.0',
        cost: 6,
        effect: 'none',
        result: 'Rollback complete. Logs return to the old format; throttling and 5xx rate unchanged.',
      },
      {
        id: 'failover-region',
        label: 'Fail kv-store reads over to the secondary region',
        cost: 9,
        effect: 'none',
        result:
          'Reads shifted, but writes still go to the primary, and the import’s retry storm follows the shared feature-flag key to the replica. No improvement.',
      },
    ],
    rootCause: {
      options: [
        'A bulk import by tenant t-8812 saturated a single kv-store partition, and retries without jitter amplified throttling for every tenant sharing it',
        'The tenant-api v7.3.1 logging change slowed request handling and caused timeouts',
        'The kv-store table is under-provisioned for normal daily growth',
        'The TLS certificate rotation broke connections between the gateway and tenant-api',
      ],
      answer: 0,
      evidence: ['dash-kv', 'dash-tenants', 'traces-req'],
      explain:
        't-8812 jumped from ~300 to ~9,700 req/s at the moment partition p-0417 hit 100% while the table average stayed near 50%. The trace shows other tenants failing on the shared feature-flag key, which lives on the same partition, after five fixed 50ms retries. The import worker’s concurrency increase and the unlimited enterprise rate limit let one tenant do it.',
    },
    postmortem: {
      keyPoints: ['hot partition', 'noisy tenant', 'retry amplification', 'jitter', 'per-tenant rate limit', 'partition key', 'bulk import'],
      model: `## Summary
A bulk CSV import for enterprise tenant t-8812 wrote 2.4M rows using a single partition key, \`tenant#t-8812\`, at 256-way concurrency. That key and the shared feature-flag key both hash to kv-store partition p-0417, which hit its per-partition throughput limit. Every tenant reading feature flags got throttled, and the shared retry library (5 attempts, fixed 50ms, no jitter) multiplied the load until 12% of all API requests returned 5xx.

## Impact
- 5xx rate peaked at 12.4% for about 25 minutes.
- 71 tenants affected across all regions; failed saves and dashboard loads.
- SLO error budget for the month was 60% consumed.

## Timeline
- 07:15 import-worker v2.10.0 raises default concurrency from 32 to 256.
- 09:39 t-8812 starts import job imp-55120.
- 09:40 p-0417 saturates; throttling begins.
- 09:44 gateway 5xx alert fires; on-call paged and SEV1 declared.
- 09:52 tenant-api rollback tried; no effect.
- 10:01 partition heat panel shows p-0417 at 100%; t-8812 identified as dominant tenant.
- 10:04 t-8812 limited to 300 req/s, import paused; errors recover by 10:07.
- 10:20 retry policy changed to 2 attempts with jittered backoff.

## Root cause
One tenant’s write pattern concentrated on one partition key, and that partition was shared with a hot read key used by all tenants. Enterprise tenants had no gateway rate limit, and the retry library retried throttling errors quickly and in lockstep, turning a localised hotspot into a platform-wide outage.

## What went well
- The partition heat panel made the hotspot obvious once someone opened it.
- Gateway per-tenant limits could be applied in seconds.

## What went wrong
- The first 15 minutes were spent on an unrelated logging deploy.
- Doubling table capacity was attempted even though limits are per partition.
- No per-tenant isolation for background jobs.

## Action items
- Set a default per-tenant rate limit for every tier, including enterprise. Owner: API platform lead.
- Add jittered exponential backoff and a retry budget to shared-retry-lib. Owner: platform libraries team.
- Shard import writes with a suffix on the partition key. Owner: import team lead.
- Move feature flags to a cached, replicated store. Owner: API platform lead.
- Alert on single-partition capacity above 80%. Owner: SRE team.`,
    },
  },
  {
    slug: 'clock-skew-token-rejections',
    title: '~1 in 6 API calls returning 401 after login',
    difficulty: 'Hard',
    summary:
      'Users can log in, but roughly one in six API calls afterwards returns 401 Unauthorized, seemingly at random. Retrying the same call often works, and an auth deploy and a bot traffic spike both happened this morning.',
    services: ['auth-service', 'api-gateway', 'orders-api', 'profile-api', 'host-fleet'],
    page: {
      alert: 'HIGH: api-gateway 401 rate 16% (baseline 0.5%) for 10 min',
      impact: 'Signed-in users see random "session expired" errors and failed actions; mobile app forcing re-login loops.',
    },
    failingPerMin: 650,
    sources: [
      {
        id: 'dash-401',
        kind: 'dashboard',
        title: '401 rate by availability zone',
        cost: 1,
        series: [
          {
            name: 'az-a',
            unit: '%',
            points: [
              0.5, 0.4, 0.5, 0.5, 0.4, 0.5, 0.5, 0.4, 0.5, 0.5,
              0.4, 0.5, 0.5, 0.4, 0.5, 0.5, 0.4, 0.5, 0.5, 0.4,
              0.5, 0.5, 0.4, 0.5, 0.5, 0.4, 0.5, 0.5, 0.4, 0.5,
            ],
          },
          {
            name: 'az-b',
            unit: '%',
            points: [
              0.5, 0.5, 0.4, 0.5, 0.5, 0.4, 0.5, 0.5, 0.4, 0.5,
              0.5, 0.4, 0.5, 0.5, 0.4, 0.5, 0.5, 0.4, 0.5, 0.5,
              0.4, 0.5, 0.5, 0.4, 0.5, 0.5, 0.4, 0.5, 0.5, 0.4,
            ],
          },
          {
            name: 'az-c',
            unit: '%',
            points: [
              0.5, 0.5, 0.6, 0.5, 0.6, 0.7, 2.1, 6.4, 12.8, 19.5,
              25.3, 30.1, 34.0, 36.8, 39.2, 41.0, 42.5, 43.6, 44.4, 45.1,
              45.6, 46.0, 46.3, 46.5, 46.7, 46.8, 46.9, 47.0, 47.0, 47.1,
            ],
            markAt: 4,
            markLabel: 'auth-service v3.18.0 deployed',
          },
        ],
      },
      {
        id: 'dash-skew',
        kind: 'dashboard',
        title: 'Host clock offset vs reference (max per AZ)',
        cost: 3,
        series: [
          {
            name: 'az-a max offset',
            unit: 's',
            points: [
              0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
              0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
              0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
            ],
          },
          {
            name: 'az-c max offset',
            unit: 's',
            points: [
              24, 25, 27, 28, 29, 30, 32, 33, 35, 36,
              38, 39, 41, 42, 44, 45, 47, 48, 50, 51,
              53, 54, 56, 57, 59, 60, 62, 63, 65, 66,
            ],
            markAt: 5,
            markLabel: 'offset passes 30s JWT leeway',
          },
        ],
      },
      {
        id: 'dash-bots',
        kind: 'dashboard',
        title: 'Edge: WAF blocked requests (bot score)',
        cost: 1,
        series: [
          {
            name: 'blocked bot requests',
            unit: 'req/s',
            points: [
              40, 45, 42, 60, 180, 420, 610, 580, 540, 500,
              460, 400, 350, 300, 260, 210, 180, 150, 120, 100,
              90, 80, 70, 65, 60, 55, 50, 48, 45, 44,
            ],
            markAt: 5,
            markLabel: 'credential-stuffing burst',
          },
        ],
      },
      {
        id: 'logs-gateway',
        kind: 'logs',
        title: 'api-gateway 401 logs (sample)',
        cost: 2,
        lines: [
          '10:14:02Z WARN  gw-c-07 host=ip-10-3-41-12 az=c 401 orders-api reason="token not yet valid" nbf=10:14:01Z host_now=10:12:57Z',
          '10:14:02Z WARN  gw-c-03 host=ip-10-3-40-88 az=c 401 profile-api reason="token expired" exp=10:28:40Z host_now=10:29:46Z',
          '10:14:03Z INFO  gw-a-11 host=ip-10-1-12-5 az=a 200 orders-api user=u_8812a',
          '10:14:03Z WARN  gw-c-07 host=ip-10-3-41-12 az=c 401 orders-api reason="token not yet valid" nbf=10:14:02Z host_now=10:12:58Z',
          '10:14:04Z INFO  gw-b-02 host=ip-10-2-7-31 az=b 200 orders-api user=u_8812a (same token, retry)',
          '10:14:05Z WARN  gw-c-05 host=ip-10-3-42-17 az=c 401 profile-api reason="token not yet valid" nbf=10:14:04Z host_now=10:13:02Z',
          '10:14:06Z INFO  gw-c-01 host=ip-10-3-40-10 az=c 200 profile-api user=u_31f0c',
          '10:14:07Z WARN  gw-edge blocked 512 requests from ASN 64512 (bot score < 5)',
        ],
      },
      {
        id: 'logs-hosts',
        kind: 'logs',
        title: 'Fleet check: time daemon status (az-c)',
        cost: 3,
        lines: [
          'fleet-ctl exec --az c "timedatectl show -p NTPSynchronized; systemctl is-active chronyd; cat /etc/image-version"',
          'ip-10-3-40-10  NTPSynchronized=yes  chronyd=active    image=base-2026.12.1',
          'ip-10-3-40-88  NTPSynchronized=no   chronyd=inactive  image=base-2026.12.3',
          'ip-10-3-41-12  NTPSynchronized=no   chronyd=inactive  image=base-2026.12.3',
          'ip-10-3-41-30  NTPSynchronized=yes  chronyd=active    image=base-2026.12.1',
          'ip-10-3-42-17  NTPSynchronized=no   chronyd=inactive  image=base-2026.12.3',
          '... 16 hosts on base-2026.12.1: all synchronized',
          '... 8 hosts on base-2026.12.3: none synchronized, offsets -71s to +66s',
          'summary: 8 of 48 API hosts fleet-wide unsynchronized, all in az-c, all on base-2026.12.3',
        ],
      },
      {
        id: 'deploys',
        kind: 'deploys',
        title: 'Recent deploys and image rollouts',
        cost: 1,
        lines: [
          '09:58Z  auth-service v3.17.2 -> v3.18.0  "add device_id claim to audit log"  status=healthy',
          '08:40Z  profile-api v12.1.0 -> v12.1.1  "fix avatar cache header"  status=healthy',
          'yesterday 17:40Z  asg api-az-c: base image base-2026.12.1 -> base-2026.12.3 (8 instances replaced in scale-out)',
          'yesterday 15:05Z  base image base-2026.12.3 published  "hardening: disable unused system services"',
        ],
      },
      {
        id: 'config-jwt',
        kind: 'config',
        title: 'JWT validation config and base-image diff',
        cost: 2,
        lines: [
          '# api-gateway jwt validator',
          'issuer: auth-service',
          'accessTokenTTL: 15m',
          'clockLeeway: 30s',
          'validate: [signature, iss, aud, nbf, exp]',
          '# diff base-2026.12.1 -> base-2026.12.3 (systemd units)',
          '- enabled: chronyd.service',
          '+ disabled: chronyd.service   # flagged as "unused" by hardening script',
          '- enabled: cups.service',
          '+ disabled: cups.service',
        ],
      },
      {
        id: 'traces-401',
        kind: 'traces',
        title: 'Trace: GET /v1/orders returning 401',
        cost: 2,
        lines: [
          'trace c71e09  GET /v1/orders  total=14ms  status=401',
          '  auth-service issue-token (earlier)   iat=10:14:00Z nbf=10:14:00Z  host=ip-10-1-9-4 az=a',
          '  api-gateway route -> ip-10-3-41-12 az=c',
          '  api-gateway jwt.validate  FAIL nbf in future by 63s (leeway 30s)',
          '  note: token issued 2s before this request by wall clock in az-a',
        ],
      },
      {
        id: 'runbook-401',
        kind: 'runbook',
        title: 'Runbook: elevated 401s',
        cost: 1,
        lines: [
          '1. Split 401s by reason (expired, not yet valid, bad signature) and by AZ/host.',
          '2. "bad signature" points to key rotation or auth-service; "not yet valid"/"expired" on fresh tokens points to clock skew.',
          '3. Check host time sync: timedatectl, chronyd status, clock offset panel.',
          '4. Drain unsynchronized hosts from the load balancer: lb-ctl drain --host <id>.',
          '5. Re-enable time sync with a step correction: chronyc makestep.',
          '6. Do not widen JWT leeway beyond 60s without security sign-off.',
        ],
      },
    ],
    severity: {
      answer: 'SEV2',
      explain:
        'About one in six authenticated calls fail and users hit re-login loops, but logins work and retries often succeed. Large but partial impact across all customers is SEV2; it would be SEV1 if all AZs were affected.',
    },
    actions: [
      {
        id: 'drain-hosts',
        label: 'Drain the 8 unsynchronized az-c hosts from the load balancer',
        cost: 4,
        effect: 'mitigates',
        result:
          'lb-ctl: 8 hosts drained, traffic shifted to 40 healthy hosts. 401 rate in az-c falls to 0.5% within 2 minutes; CPU on remaining hosts 61%.',
      },
      {
        id: 'enable-ntp',
        label: 'Enable chronyd on base-2026.12.3 hosts and force a step sync',
        cost: 6,
        effect: 'mitigates',
        result:
          'chronyd active on 8 hosts; makestep corrected offsets of -71s to +66s. NTPSynchronized=yes everywhere and 401s back to baseline.',
      },
      {
        id: 'widen-leeway',
        label: 'Raise JWT clock leeway from 30s to 300s',
        cost: 3,
        effect: 'partial',
        result:
          'Most rejections stop, but tokens now stay valid up to 5 minutes past expiry and drift keeps growing; security on-call flags the change.',
      },
      {
        id: 'rollback-auth',
        label: 'Roll back auth-service to v3.17.2',
        cost: 5,
        effect: 'none',
        result: 'Rollback complete. Tokens look identical; 401 rate in az-c unchanged at 47%.',
      },
      {
        id: 'block-bots',
        label: 'Tighten WAF bot rules to block score < 30',
        cost: 3,
        effect: 'none',
        result: 'Blocked requests rise slightly; 401 rate for real users unchanged. Two partner integrations now get 403.',
      },
      {
        id: 'rotate-keys',
        label: 'Rotate JWT signing keys and invalidate all sessions',
        cost: 7,
        effect: 'worsens',
        result:
          'All users logged out at once; login traffic spikes 9x and auth-service p99 hits 3s. Skewed hosts still reject the new tokens.',
      },
    ],
    rootCause: {
      options: [
        'auth-service v3.18.0 issues tokens with malformed claims',
        'A credential-stuffing bot attack is exhausting auth capacity',
        'The JWT clock leeway of 30s is too strict for normal network latency',
        'A base-image change disabled the time daemon on 8 az-c hosts, so their clocks drifted and they reject valid tokens as not-yet-valid or expired',
      ],
      answer: 3,
      evidence: ['logs-hosts', 'dash-skew', 'config-jwt'],
      explain:
        'All 401s come from az-c, and only from hosts running base-2026.12.3, whose diff disables chronyd. The clock offset panel shows az-c drift crossing the 30s leeway exactly when 401s start, and the gateway logs give "not yet valid" for tokens issued seconds earlier. The auth deploy and bot burst are coincidental: retries of the same token succeed on other hosts.',
    },
    postmortem: {
      keyPoints: ['clock skew', 'ntp', 'chronyd', 'base image', 'az-c', 'leeway', 'drain hosts'],
      model: `## Summary
About 16% of authenticated API calls returned 401 for roughly 45 minutes. A hardening change in base image base-2026.12.3 disabled chronyd as an "unused" service. Eight new API hosts in az-c launched from that image the previous evening; with no time sync their clocks drifted by over a minute, and they rejected valid JWTs as not yet valid or expired once drift exceeded the 30s leeway.

## Impact
- 401 rate reached 47% in az-c and ~16% overall.
- Signed-in users on web and mobile saw random failures and re-login loops.
- No data loss and no security exposure; login itself kept working.

## Timeline
- D-1 15:05 base-2026.12.3 published with chronyd disabled.
- D-1 17:40 az-c scale-out launches 8 hosts on the new image.
- 09:58 auth-service v3.18.0 deployed (unrelated).
- 10:00 credential-stuffing burst hits the WAF (unrelated).
- 10:03 drift on the worst host passes 30s; 401s begin.
- 10:10 401 alert fires; auth rollback tried, no effect.
- 10:31 401 reasons split by host point to "not yet valid" on az-c only.
- 10:36 fleet check finds chronyd inactive on 8 hosts; hosts drained.
- 10:48 chronyd enabled and clocks stepped; hosts returned to service.

## Root cause
A base-image hardening script disabled chronyd without anyone knowing that token validation depends on accurate host clocks. There was no clock-offset alert, and the gradual drift took about 16 hours to cross the JWT leeway, so the problem surfaced far from the change that caused it.

## What went well
- Splitting 401s by reason and AZ quickly narrowed it to one zone.
- Draining hosts restored service without touching auth.

## What went wrong
- Time was lost rolling back the auth deploy and chasing bot traffic because they lined up with the onset.
- Image changes went to production without a smoke test of time sync.
- A suggestion to widen leeway to 5 minutes nearly weakened token security.

## Action items
- Alert on host clock offset above 5s and NTPSynchronized=no. Owner: SRE team.
- Add time-sync checks to the base-image validation pipeline. Owner: infrastructure image maintainers.
- Mark chronyd as required in the hardening script allowlist. Owner: security engineering lead.
- Include 401 reason and host in the default auth dashboard. Owner: API platform lead.
- Roll image changes one AZ at a time with a bake period. Owner: infrastructure team lead.`,
    },
  },
];
