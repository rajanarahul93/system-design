import type { Incident } from '../types';

export const incidentsA: Incident[] = [
  {
    slug: 'expired-tls-certificate',
    title: 'Mobile API error rate 25% — TLS handshake failures',
    difficulty: 'Easy',
    summary:
      'Right after midnight UTC, roughly a quarter of mobile app requests started failing with connection errors while the web app looked healthy. One of four edge load balancer pools was still presenting last year\'s certificate because an automated renewal only updated three pools.',
    services: ['edge-lb', 'api-gateway', 'cert-manager', 'mobile-app', 'dns'],
    page: {
      alert: '[CRITICAL] api.mobile success rate < 80% for 5m (current 75.4%)',
      impact: 'About 1 in 4 mobile users see "Cannot connect to server" on every action; web traffic is unaffected.',
    },
    failingPerMin: 1800,
    sources: [
      {
        id: 'dash-success',
        kind: 'dashboard',
        title: 'Mobile API — request success rate',
        cost: 1,
        series: [
          {
            name: 'mobile success rate',
            unit: '%',
            points: [99.9, 99.9, 99.8, 99.9, 99.9, 99.9, 99.8, 99.9, 99.9, 99.9, 99.9, 76.2, 75.8, 75.4, 75.9, 75.1, 75.6, 75.3, 75.8, 75.0, 75.4, 75.7, 75.2, 75.5, 75.1, 75.9, 75.3, 75.6, 75.2, 75.4],
            markAt: 11,
            markLabel: '00:00 UTC',
          },
          {
            name: 'web success rate',
            unit: '%',
            points: [99.9, 99.9, 99.9, 99.8, 99.9, 99.9, 99.9, 99.9, 99.8, 99.9, 99.9, 99.9, 99.8, 99.9, 99.9, 99.9, 99.9, 99.8, 99.9, 99.9, 99.9, 99.9, 99.8, 99.9, 99.9, 99.9, 99.9, 99.9, 99.8, 99.9],
          },
        ],
      },
      {
        id: 'dash-tls',
        kind: 'dashboard',
        title: 'Edge LB — TLS handshake failures per pool',
        cost: 2,
        series: [
          { name: 'pool-a', unit: 'fails/min', points: [2, 1, 3, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 1, 2, 3, 2, 2, 1, 2, 3, 2, 1, 2, 2, 3, 2, 1, 2, 2] },
          { name: 'pool-b', unit: 'fails/min', points: [1, 2, 2, 1, 3, 2, 1, 2, 2, 1, 2, 1, 2, 3, 2, 1, 2, 2, 1, 3, 2, 2, 1, 2, 1, 2, 3, 2, 1, 2] },
          {
            name: 'pool-c',
            unit: 'fails/min',
            points: [2, 1, 2, 2, 3, 1, 2, 2, 1, 2, 2, 1790, 1832, 1811, 1795, 1846, 1803, 1820, 1788, 1839, 1815, 1801, 1827, 1794, 1842, 1809, 1818, 1797, 1830, 1812],
            markAt: 11,
            markLabel: 'spike',
          },
        ],
      },
      {
        id: 'logs-mobile',
        kind: 'logs',
        title: 'Mobile client error reports (sampled)',
        cost: 2,
        lines: [
          '00:00:41Z ERROR ios/5.12.0 NSURLErrorServerCertificateUntrusted host=api.mobile peer=10.4.3.17',
          '00:00:43Z ERROR android/5.12.0 javax.net.ssl.SSLHandshakeException: certificate expired peer=10.4.3.22',
          '00:00:44Z ERROR ios/5.11.2 NSURLErrorServerCertificateUntrusted host=api.mobile peer=10.4.3.19',
          '00:00:47Z INFO  android/5.12.0 request ok host=api.mobile peer=10.4.1.11',
          '00:00:52Z ERROR android/5.11.2 CertPathValidatorException: NotAfter 2026-12-24T00:00:00Z peer=10.4.3.17',
          '00:01:03Z INFO  ios/5.12.0 request ok host=api.mobile peer=10.4.2.08',
          '00:01:10Z ERROR ios/5.12.0 NSURLErrorServerCertificateUntrusted host=api.mobile peer=10.4.3.22',
          '00:01:14Z WARN  android/5.12.0 retry 3/3 exhausted, showing offline banner',
          '00:01:20Z INFO  web/chrome request ok host=www peer=10.4.1.14',
        ],
      },
      {
        id: 'config-certs',
        kind: 'config',
        title: 'cert-manager — certificates attached per LB pool',
        cost: 3,
        lines: [
          'pool    listener        cert_serial    not_after             last_synced',
          'pool-a  api.mobile:443  7f:3a:91:0c    2027-12-23T23:59:59Z  2026-12-20T03:12Z',
          'pool-b  api.mobile:443  7f:3a:91:0c    2027-12-23T23:59:59Z  2026-12-20T03:12Z',
          'pool-c  api.mobile:443  41:be:07:d2    2026-12-24T00:00:00Z  2025-12-21T02:58Z  <-- EXPIRED',
          'pool-d  www:443         7f:3a:91:0c    2027-12-23T23:59:59Z  2026-12-20T03:13Z',
          '',
          'renewal job 2026-12-20T03:10Z: issued 7f:3a:91:0c, push targets [pool-a, pool-b, pool-d]',
          'note: pool-c added 2026-03-04 via manual terraform apply, not registered in cert-manager targets',
        ],
      },
      {
        id: 'deploys',
        kind: 'deploys',
        title: 'Recent deploys (last 48h)',
        cost: 1,
        lines: [
          '2026-12-23 16:05Z  mobile-app      ios 5.12.0 phased release 20% -> 50%',
          '2026-12-23 18:40Z  api-gateway     v3.48.1  raise per-user rate limit 100 -> 120 rps',
          '2026-12-23 21:15Z  search-svc      v2.9.0   synonyms update',
          '2026-12-23 23:30Z  log-archiver    v1.4.2   compression level tweak',
          'no deploys to edge-lb or cert-manager in the last 72h',
        ],
      },
      {
        id: 'dash-disk',
        kind: 'dashboard',
        title: 'log-archiver — disk usage (noisy alert)',
        cost: 1,
        series: [
          {
            name: 'disk used',
            unit: '%',
            points: [84, 84, 85, 85, 85, 86, 86, 86, 87, 87, 87, 88, 88, 88, 88, 89, 89, 89, 89, 90, 90, 90, 90, 91, 91, 91, 91, 91, 92, 92],
            markAt: 19,
            markLabel: 'warn 90%',
          },
        ],
      },
      {
        id: 'traces-gw',
        kind: 'traces',
        title: 'api-gateway traces (sampled successful requests)',
        cost: 2,
        lines: [
          'trace 9a1c  POST /v2/cart      edge pool-a -> gateway 12ms -> cart-svc 38ms   200',
          'trace 9a1d  GET  /v2/feed      edge pool-b -> gateway 10ms -> feed-svc 61ms   200',
          'trace 9a1e  GET  /v2/profile   edge pool-a -> gateway 11ms -> user-svc 22ms   200',
          'trace 9a1f  GET  /v2/feed      edge pool-d -> gateway 9ms  -> feed-svc 58ms   200',
          'no traces from edge pool-c since 00:00:00Z (requests never reach the gateway)',
          'gateway p99 latency 74ms, unchanged from baseline',
        ],
      },
      {
        id: 'runbook-tls',
        kind: 'runbook',
        title: 'Runbook — certificate problems at the edge',
        cost: 1,
        lines: [
          '1. Confirm which pool serves the bad cert: openssl s_client -connect <pool-ip>:443 -servername api.mobile',
          '2. Fastest mitigation: remove the affected pool from the api.mobile DNS record (TTL 60s).',
          '3. Real fix: attach the current certificate to the pool listener via cert-manager push.',
          '4. Do NOT restart LB nodes: they reload the same cert from local disk.',
          '5. Clients pin the issuing CA, not the leaf; any valid leaf from our CA is accepted.',
          '6. After the fix, re-add the pool to DNS and watch handshake failures for 10 min.',
        ],
      },
    ],
    severity: {
      answer: 'SEV2',
      explain:
        'A quarter of mobile traffic fails hard, which is major customer impact, but web works and three quarters of mobile users are fine, so it is not a full outage (SEV1). It needs immediate response, which rules out SEV3.',
    },
    actions: [
      {
        id: 'push-cert',
        label: 'Push the current certificate to pool-c via cert-manager',
        cost: 4,
        effect: 'mitigates',
        result: 'pool-c listener now serves serial 7f:3a:91:0c (valid to 2027-12-23). Handshake failures on pool-c drop to baseline within a minute.',
      },
      {
        id: 'drain-dns',
        label: 'Remove pool-c from the api.mobile DNS record',
        cost: 3,
        effect: 'mitigates',
        result: 'DNS updated, TTL 60s. Traffic shifts to pools a/b/d over the next few minutes and mobile success rate climbs back to 99.8%.',
      },
      {
        id: 'restart-lb',
        label: 'Rolling restart of pool-c load balancer nodes',
        cost: 6,
        effect: 'worsens',
        result: 'Nodes came back serving the same expired certificate from local disk. During the restart the remaining connections were dropped and errors briefly rose.',
      },
      {
        id: 'rollback-ios',
        label: 'Halt the iOS 5.12.0 phased release',
        cost: 3,
        effect: 'none',
        result: 'Phased release paused at 50%. Error rate unchanged: Android and iOS 5.11 users on pool-c still fail.',
      },
      {
        id: 'rollback-gw',
        label: 'Roll back api-gateway to v3.48.0',
        cost: 5,
        effect: 'none',
        result: 'Rollback complete. No change in error rate; failing requests never reached the gateway.',
      },
      {
        id: 'client-retry',
        label: 'Enable server-driven extra retries in the mobile config',
        cost: 2,
        effect: 'partial',
        result: 'Clients now retry up to 6 times with a new connection. Some retries land on healthy pools and success rate rises to about 88%, but latency doubles.',
      },
    ],
    rootCause: {
      options: [
        'The iOS 5.12.0 release introduced a networking bug',
        'The api-gateway rate limit change rejected mobile traffic',
        'Load balancer pool-c still served an expired certificate because the renewal job did not include it',
        'The certificate authority revoked our intermediate certificate',
      ],
      answer: 2,
      evidence: ['dash-tls', 'config-certs', 'logs-mobile'],
      explain:
        'Handshake failures are confined to pool-c and started exactly at the old certificate\'s NotAfter time. The cert-manager config shows pool-c was never a push target, and client logs show "certificate expired" across iOS and Android versions, ruling out the app release.',
    },
    postmortem: {
      keyPoints: [
        'expired certificate',
        'pool-c not in renewal targets',
        'certificate expiry monitoring',
        'manual terraform drift',
        'removed pool from dns',
        'quarter of mobile traffic',
      ],
      model: `## Summary
At 00:00 UTC the TLS certificate on edge load balancer pool-c expired. Mobile clients routed to that pool failed the TLS handshake, so about 25% of mobile API requests failed for 38 minutes. The certificate had been renewed four days earlier, but the renewal was only pushed to pools a, b and d.

## Impact
- ~25% of mobile API requests failed between 00:00 and 00:38 UTC.
- Roughly 68,000 failed user actions; affected users saw a "Cannot connect" banner.
- Web traffic (pool-d) was unaffected.

## Timeline
- 2026-03-04: pool-c created with a manual terraform apply; never registered in cert-manager.
- 2026-12-20 03:10: renewal job issues a new cert, pushes to pools a, b, d.
- 00:00: old certificate on pool-c expires; handshake failures spike.
- 00:05: success-rate alert pages on-call.
- 00:14: on-call identifies pool-c from the per-pool handshake dashboard.
- 00:19: pool-c removed from api.mobile DNS; success rate recovers by 00:24.
- 00:38: current cert pushed to pool-c, verified with openssl, pool re-added to DNS.

## Root cause
pool-c was added outside the normal provisioning flow, so cert-manager did not know about it. The renewal succeeded and reported green, but it had no way to update a listener it did not track. Nothing checked the certificate actually served by each listener.

## What went well
- Per-pool handshake metrics pointed straight at pool-c.
- The runbook had a fast, low-risk mitigation (DNS drain).
- Client error logs included the cert expiry timestamp.

## What went wrong
- Time was lost investigating the iOS phased release, which happened to be ramping that day.
- No alert on certificate expiry as seen from the outside.
- Infrastructure drift from a manual change went unnoticed for nine months.

## Action items
- **Edge team:** add an external probe that checks the served certificate on every listener and alerts 21 days before expiry.
- **Edge team:** make cert-manager discover listeners from the LB API instead of a static target list.
- **Infra team:** import pool-c into terraform state and block manual applies to edge resources.
- **Mobile team:** include the server IP and pool name in client error reports.
- **On-call lead:** add "check certificate per pool" as step one of the connectivity-errors runbook.`,
    },
  },

  {
    slug: 'bad-feature-flag-rollout',
    title: 'Search returning zero results for ~30% of queries',
    difficulty: 'Easy',
    summary:
      'Minutes after a percentage rollout of a new ranking backend behind a feature flag, about 30% of users started getting empty search result pages. The new backend was pointed at an index alias that had not been populated, so it returned nothing without raising errors.',
    services: ['search-api', 'ranker-v2', 'ranker-v1', 'flag-service', 'search-index', 'web-frontend'],
    page: {
      alert: '[WARNING] search zero-result rate 31% (baseline 4%) for 10m',
      impact: 'Roughly 30% of shoppers see "No results found" for normal queries; HTTP status is 200 so error-rate alerts are quiet.',
    },
    failingPerMin: 2400,
    sources: [
      {
        id: 'dash-zero',
        kind: 'dashboard',
        title: 'Search — zero-result rate and request volume',
        cost: 1,
        series: [
          {
            name: 'zero-result rate',
            unit: '%',
            points: [4.1, 3.9, 4.2, 4.0, 3.8, 4.1, 4.0, 4.2, 3.9, 4.1, 4.0, 4.1, 33.2, 32.8, 33.5, 32.9, 33.1, 33.4, 32.7, 33.0, 33.3, 32.9, 33.2, 33.1, 32.8, 33.4, 33.0, 32.9, 33.2, 33.1],
            markAt: 12,
            markLabel: 'flag ranker_v2 -> 30%',
          },
          {
            name: 'http 5xx rate',
            unit: '%',
            points: [0.2, 0.1, 0.2, 0.2, 0.1, 0.2, 0.2, 0.1, 0.2, 0.2, 0.1, 0.2, 0.2, 0.1, 0.2, 0.2, 0.2, 0.1, 0.2, 0.2, 0.1, 0.2, 0.2, 0.2, 0.1, 0.2, 0.2, 0.1, 0.2, 0.2],
          },
        ],
      },
      {
        id: 'dash-backend',
        kind: 'dashboard',
        title: 'Search — results returned per backend',
        cost: 2,
        series: [
          { name: 'ranker-v1 avg hits', unit: 'hits/query', points: [48, 47, 49, 48, 48, 47, 49, 48, 47, 48, 49, 48, 48, 47, 49, 48, 48, 47, 48, 49, 48, 47, 48, 48, 49, 47, 48, 48, 47, 48] },
          {
            name: 'ranker-v2 avg hits',
            unit: 'hits/query',
            points: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
          },
          {
            name: 'ranker-v2 share of traffic',
            unit: '%',
            points: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
            markAt: 12,
            markLabel: '1% -> 30%',
          },
        ],
      },
      {
        id: 'logs-flags',
        kind: 'logs',
        title: 'flag-service audit log',
        cost: 1,
        lines: [
          '2026-12-24T09:02:11Z INFO  flag=checkout_new_button  rollout 50% -> 100%  by=release-bot',
          '2026-12-24T09:40:05Z INFO  flag=ranker_v2            rollout 0% -> 1%     by=search-team (internal users only)',
          '2026-12-24T10:12:48Z INFO  flag=ranker_v2            rollout 1% -> 30%    by=search-team audience=all',
          '2026-12-24T10:12:48Z INFO  flag=ranker_v2            evaluation: hash(user_id) % 100 < 30',
          '2026-12-24T10:13:02Z INFO  propagated to 412/412 search-api pods',
          '2026-12-24T10:20:30Z INFO  flag=promo_banner_xmas    rollout 100% (scheduled)',
        ],
      },
      {
        id: 'logs-ranker2',
        kind: 'logs',
        title: 'ranker-v2 service logs',
        cost: 2,
        lines: [
          '10:12:51Z INFO  ranker-v2-7f9c query="running shoes" index=products_v2 hits=0 took=8ms',
          '10:12:52Z INFO  ranker-v2-7f9c query="usb c cable" index=products_v2 hits=0 took=6ms',
          '10:12:52Z WARN  ranker-v2-a12d index alias products_v2 -> products_v2_20261223 doc_count=0',
          '10:12:53Z INFO  ranker-v2-a12d query="winter jacket" index=products_v2 hits=0 took=7ms',
          '10:12:55Z INFO  ranker-v2-7f9c query="lego" index=products_v2 hits=0 took=5ms',
          '10:13:10Z WARN  ranker-v2-a12d index alias products_v2 -> products_v2_20261223 doc_count=0',
          '10:13:12Z INFO  ranker-v2-c3e0 health check ok (latency 4ms)',
        ],
      },
      {
        id: 'config-index',
        kind: 'config',
        title: 'search-index — aliases and indices',
        cost: 3,
        lines: [
          'alias        index                     docs        status',
          'products_v1  products_v1_20261224      4,812,330   green',
          'products_v2  products_v2_20261223      0           green',
          '',
          'reindex job products_v2_20261223: state=FAILED at 2026-12-23T23:41Z (mapping conflict on field "price.amount")',
          'reindex job products_v2_20261224: state=NOT_STARTED (blocked on previous job)',
          'ranker-v2 readiness check: verifies cluster reachable, does not check doc_count',
        ],
      },
      {
        id: 'deploys',
        kind: 'deploys',
        title: 'Recent deploys (today)',
        cost: 1,
        lines: [
          '08:30Z  web-frontend  v812  holiday header art',
          '09:15Z  search-api    v4.21.0  log sampling 1% -> 0.5%',
          '09:38Z  ranker-v2     v0.9.3  initial production deploy (dark, flag-gated)',
          '10:05Z  cdn-config    purge /static/promo/*',
        ],
      },
      {
        id: 'dash-cpu',
        kind: 'dashboard',
        title: 'search-index cluster — CPU (noisy alert)',
        cost: 1,
        series: [
          {
            name: 'cluster cpu',
            unit: '%',
            points: [71, 74, 76, 73, 75, 78, 80, 77, 79, 82, 80, 81, 83, 82, 84, 81, 80, 83, 85, 82, 84, 86, 83, 85, 84, 82, 85, 86, 84, 85],
            markAt: 18,
            markLabel: 'cpu > 85% warn',
          },
        ],
      },
      {
        id: 'traces-search',
        kind: 'traces',
        title: 'search-api traces (two sampled requests)',
        cost: 2,
        lines: [
          'trace 55b0 user=u_88213 GET /search?q=headphones',
          '  flag ranker_v2=false -> ranker-v1 32ms (48 hits) -> render 14ms  200',
          'trace 55b1 user=u_10457 GET /search?q=headphones',
          '  flag ranker_v2=true  -> ranker-v2 6ms (0 hits)   -> render 9ms   200 "No results found"',
          'note: ranker-v2 responses are 5x faster because no documents are scored',
        ],
      },
    ],
    severity: {
      answer: 'SEV2',
      explain:
        'Search is a core revenue path and about 30% of users cannot find products, which is significant customer impact. The site is up, checkout works and 70% of searches are fine, so it is SEV2 rather than SEV1.',
    },
    actions: [
      {
        id: 'flag-off',
        label: 'Set ranker_v2 flag rollout to 0%',
        cost: 2,
        effect: 'mitigates',
        result: 'flag-service propagated 0% to 412/412 pods in 14s. Zero-result rate returns to 4% within a minute.',
      },
      {
        id: 'flag-1',
        label: 'Reduce ranker_v2 rollout to 1%',
        cost: 2,
        effect: 'partial',
        result: 'Rollout reduced to 1% for all users. Zero-result rate drops to about 5%, but 1% of real users still get empty pages.',
      },
      {
        id: 'scale-index',
        label: 'Add 6 nodes to the search-index cluster to relieve CPU',
        cost: 8,
        effect: 'none',
        result: 'New nodes joined and shards are rebalancing. CPU dips slightly; zero-result rate unchanged at 33%.',
      },
      {
        id: 'rollback-api',
        label: 'Roll back search-api to v4.20.x',
        cost: 6,
        effect: 'none',
        result: 'Rollback complete. The flag is still evaluated the same way and ranker-v2 still returns zero hits.',
      },
      {
        id: 'repoint-alias',
        label: 'Point the products_v2 alias at products_v1_20261224',
        cost: 5,
        effect: 'worsens',
        result: 'ranker-v2 now queries an index with an incompatible mapping. It starts returning HTTP 500 for its 30% of traffic, and the frontend shows an error page instead of empty results.',
      },
      {
        id: 'purge-cdn',
        label: 'Purge the CDN cache for /search',
        cost: 3,
        effect: 'none',
        result: 'Purge completed. Search pages are not cached at the CDN, so nothing changes.',
      },
    ],
    rootCause: {
      options: [
        'The search-index cluster is CPU-saturated and dropping queries',
        'ranker-v2 was rolled out to 30% of users while its index alias pointed at an empty index from a failed reindex',
        'The search-api v4.21.0 deploy broke query parsing',
        'A CDN purge served stale empty result pages',
      ],
      answer: 1,
      evidence: ['logs-flags', 'logs-ranker2', 'config-index'],
      explain:
        'The zero-result jump lines up exactly with the 1% to 30% flag change, and only ranker-v2 requests return zero hits. ranker-v2 logs and the index config show products_v2 has 0 documents because the overnight reindex failed, and its readiness check never looked at document count.',
    },
    postmortem: {
      keyPoints: [
        'feature flag rollout',
        'empty index',
        'failed reindex',
        'flag turned off',
        'zero-result rate alert',
        'readiness check doc count',
        'internal users only at 1%',
      ],
      model: `## Summary
At 10:12 UTC the ranker_v2 feature flag was raised from 1% (internal users) to 30% of all users. ranker-v2 queried the products_v2 index alias, which pointed at an empty index left by a failed overnight reindex. Affected users received empty result pages with HTTP 200 for 17 minutes until the flag was set to 0%.

## Impact
- ~30% of searches returned "No results found" from 10:12 to 10:29 UTC.
- An estimated 40,000 searches affected; search-driven add-to-cart fell 27% in that window.
- No errors were raised, so the 5xx alerts stayed quiet; detection came from the zero-result-rate alert.

## Timeline
- 23:41 (prev day): reindex into products_v2_20261223 fails on a mapping conflict; the alias still points at the empty index.
- 09:40: ranker_v2 enabled for 1% internal users; nobody notices the empty results.
- 10:12: rollout raised to 30% of all users.
- 10:22: zero-result alert pages on-call.
- 10:26: on-call correlates the flag audit log with the dashboard step.
- 10:29: flag set to 0%; zero-result rate back to 4% by 10:30.

## Root cause
ranker-v2's readiness check only verified that the cluster was reachable, not that its index contained documents. The reindex failure was logged but not alerted, and the 1% internal stage had no success criteria, so the empty index was not caught before ramping to 30%.

## What went well
- The flag made rollback a two-minute, zero-deploy action.
- Flag audit logs made the change easy to correlate.
- Per-backend dashboards made the split obvious.

## What went wrong
- A 1% to 30% jump skipped intermediate stages.
- The search-index CPU warning distracted the first responder for several minutes.
- An empty response with HTTP 200 is invisible to error-rate alerting.

## Action items
- **Search team:** make ranker-v2 readiness fail when the index doc count is below a threshold.
- **Search team:** alert on reindex job failures.
- **Search team:** require a zero-result-rate comparison between v1 and v2 before each rollout stage.
- **Platform team:** add guard rails in flag-service that auto-revert a flag when its cohort's key metric regresses.
- **On-call lead:** add "check recent flag changes" to the first page of the search runbook.`,
    },
  },

  {
    slug: 'cache-stampede-after-restart',
    title: 'Product pages timing out — p99 > 10s, Postgres CPU 100%',
    difficulty: 'Medium',
    summary:
      'After a planned Redis cluster restart during a maintenance window, the product cache came back empty and every product page request fell through to Postgres. The thundering herd pinned database CPU at 100% and saturated the connection pool, so most product pages timed out.',
    services: ['product-svc', 'redis-cache', 'postgres-primary', 'pgbouncer', 'web-frontend', 'recs-svc'],
    page: {
      alert: '[CRITICAL] product-svc p99 latency 11.8s, error rate 62% for 5m',
      impact: 'Most product detail pages show a timeout error; browsing and checkout from cart are degraded.',
    },
    failingPerMin: 4200,
    sources: [
      {
        id: 'dash-cache',
        kind: 'dashboard',
        title: 'redis-cache — hit rate and keys',
        cost: 1,
        series: [
          {
            name: 'cache hit rate',
            unit: '%',
            points: [96, 97, 96, 96, 97, 96, 97, 96, 0, 2, 4, 5, 6, 7, 7, 8, 9, 9, 10, 10, 11, 11, 12, 12, 12, 13, 13, 14, 14, 14],
            markAt: 8,
            markLabel: 'redis restart',
          },
          {
            name: 'keys (millions)',
            unit: 'M keys',
            points: [8.4, 8.4, 8.4, 8.4, 8.4, 8.4, 8.4, 8.4, 0, 0.1, 0.2, 0.2, 0.3, 0.3, 0.4, 0.4, 0.5, 0.5, 0.5, 0.6, 0.6, 0.6, 0.7, 0.7, 0.7, 0.8, 0.8, 0.8, 0.9, 0.9],
          },
        ],
      },
      {
        id: 'dash-db',
        kind: 'dashboard',
        title: 'postgres-primary — CPU and connections',
        cost: 2,
        series: [
          {
            name: 'cpu',
            unit: '%',
            points: [22, 21, 23, 22, 22, 21, 23, 22, 78, 99, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100],
            markAt: 8,
            markLabel: 'redis restart',
          },
          {
            name: 'active connections',
            unit: 'conns',
            points: [64, 60, 66, 62, 63, 61, 65, 62, 410, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500],
          },
          {
            name: 'pgbouncer clients waiting',
            unit: 'clients',
            points: [0, 0, 0, 0, 0, 0, 0, 0, 220, 1310, 2480, 3105, 3390, 3520, 3610, 3655, 3700, 3720, 3741, 3760, 3755, 3770, 3780, 3772, 3790, 3801, 3795, 3810, 3808, 3815],
          },
        ],
      },
      {
        id: 'dash-latency',
        kind: 'dashboard',
        title: 'product-svc — latency and errors',
        cost: 1,
        series: [
          {
            name: 'p99 latency',
            unit: 'ms',
            points: [180, 175, 190, 182, 178, 185, 181, 179, 4200, 9800, 11600, 11800, 11900, 11800, 11850, 11900, 11800, 11750, 11900, 11850, 11800, 11900, 11850, 11800, 11900, 11850, 11800, 11900, 11850, 11800],
          },
          {
            name: 'error rate',
            unit: '%',
            points: [0.3, 0.2, 0.3, 0.3, 0.2, 0.3, 0.3, 0.2, 18, 47, 58, 61, 62, 63, 62, 62, 63, 62, 61, 62, 63, 62, 62, 61, 63, 62, 62, 63, 62, 62],
          },
        ],
      },
      {
        id: 'logs-product',
        kind: 'logs',
        title: 'product-svc logs',
        cost: 2,
        lines: [
          '02:08:01Z WARN  product-svc-4b2 cache MISS product:88231 -> loading from db',
          '02:08:01Z WARN  product-svc-9c7 cache MISS product:88231 -> loading from db',
          '02:08:01Z WARN  product-svc-1a0 cache MISS product:88231 -> loading from db',
          '02:08:02Z WARN  product-svc-4b2 cache MISS product:10442 -> loading from db',
          '02:08:09Z ERROR product-svc-9c7 db query timeout after 10000ms (SELECT ... FROM products JOIN inventory ...)',
          '02:08:11Z ERROR product-svc-1a0 pgbouncer: no more connections allowed (max_client_conn)',
          '02:08:12Z ERROR product-svc-4b2 cache SET skipped: db load failed for product:88231',
          '02:08:15Z WARN  product-svc-7d3 request coalescing disabled (config: singleflight.enabled=false)',
          '02:08:20Z ERROR product-svc-9c7 upstream timeout GET /p/88231 504',
        ],
      },
      {
        id: 'logs-maint',
        kind: 'logs',
        title: 'Maintenance change log',
        cost: 1,
        lines: [
          'CHG-7741 02:00Z  redis-cache   rolling restart for kernel patch (planned, approved)',
          'CHG-7741 02:07Z  redis-cache   restart executed as full-cluster restart (rolling script failed preflight, operator used --all)',
          'CHG-7741 02:07Z  redis-cache   persistence: disabled (cache-only cluster), all keys lost on restart',
          'CHG-7742 02:15Z  recs-svc      model refresh (planned)',
          'CHG-7743 03:00Z  backup        nightly postgres base backup (scheduled)',
        ],
      },
      {
        id: 'deploys',
        kind: 'deploys',
        title: 'Recent deploys (last 24h)',
        cost: 1,
        lines: [
          '2026-12-23 17:20Z  product-svc   v7.3.0  add size-chart field to product payload',
          '2026-12-23 22:45Z  recs-svc      v12.1   new embedding model',
          '2026-12-24 01:30Z  web-frontend  v813    holiday banner',
          'product-svc v7.3.0 has served traffic for 9h with normal latency before the incident',
        ],
      },
      {
        id: 'dash-recs',
        kind: 'dashboard',
        title: 'recs-svc — error rate (noisy alert)',
        cost: 1,
        series: [
          {
            name: 'recs error rate',
            unit: '%',
            points: [1.2, 1.4, 1.1, 1.3, 1.5, 1.2, 1.4, 1.3, 1.6, 1.4, 1.8, 2.1, 2.4, 2.6, 2.3, 2.5, 2.8, 2.4, 2.2, 2.6, 2.5, 2.3, 2.7, 2.4, 2.6, 2.5, 2.3, 2.4, 2.6, 2.5],
            markAt: 15,
            markLabel: 'model refresh',
          },
        ],
      },
      {
        id: 'config-product',
        kind: 'config',
        title: 'product-svc runtime config',
        cost: 3,
        lines: [
          'replicas: 60 (autoscaler max 120)',
          'db.pool_per_replica: 8       # 60 x 8 = 480 of pgbouncer default_pool_size 500',
          'cache.ttl: 6h',
          'cache.singleflight.enabled: false   # request coalescing; disabled in 2025 during a debugging session',
          'cache.warmup.on_start: false',
          'ratelimit.product_page.per_ip: off',
          'feature.stale_while_revalidate: false',
        ],
      },
      {
        id: 'runbook-cache',
        kind: 'runbook',
        title: 'Runbook — cold cache / database overload',
        cost: 1,
        lines: [
          '1. Do NOT scale product-svc out: every new replica opens more db connections.',
          '2. Shed load first: enable the edge rate limit for /p/* (ratelimit.product_page) or serve a static fallback.',
          '3. Turn on request coalescing (cache.singleflight.enabled=true) so one miss per key hits the db.',
          '4. Run the cache warmer for the top 50k products (job: cache-warm-top-products, ~6 min).',
          '5. Raise the rate limit gradually as hit rate passes 80%.',
          '6. Kill long-running product queries in Postgres only after load is shed, or they come straight back.',
        ],
      },
    ],
    severity: {
      answer: 'SEV1',
      explain:
        'More than 60% of product page requests fail, which blocks the core shopping path for most customers. This is a site-wide outage of a revenue-critical flow, so it is SEV1.',
    },
    actions: [
      {
        id: 'shed-warm',
        label: 'Enable edge rate limit on /p/*, turn on request coalescing, and run the cache warmer',
        cost: 8,
        effect: 'mitigates',
        result: 'Rate limit sheds 40% of product traffic with a friendly retry page. Coalescing cuts db queries per key to one, and the warmer loads 50k products; hit rate reaches 88% and Postgres CPU drops to 45% within 7 minutes.',
      },
      {
        id: 'coalesce-only',
        label: 'Turn on request coalescing (singleflight) only',
        cost: 3,
        effect: 'partial',
        result: 'Duplicate db queries for the same product collapse to one. Postgres CPU falls to 92% and errors drop to about 35%, but the backlog of distinct cold keys still overloads the pool.',
      },
      {
        id: 'scale-app',
        label: 'Scale product-svc from 60 to 120 replicas',
        cost: 4,
        effect: 'worsens',
        result: 'New replicas each open 8 db connections; pgbouncer queue doubles and Postgres spends more CPU on connection churn. Error rate rises to 74%.',
      },
      {
        id: 'restart-redis',
        label: 'Restart the Redis cluster again',
        cost: 6,
        effect: 'worsens',
        result: 'The few keys that had been re-cached are wiped. Hit rate drops back to 0% and the herd on Postgres grows.',
      },
      {
        id: 'kill-queries',
        label: 'Terminate long-running product queries in Postgres',
        cost: 2,
        effect: 'none',
        result: 'Killed 480 queries. Within 20 seconds the same number of new cache-miss queries take their place; CPU stays at 100%.',
      },
      {
        id: 'rollback-product',
        label: 'Roll back product-svc to v7.2.x',
        cost: 7,
        effect: 'none',
        result: 'Rollback complete. New pods start with cold in-process state and hit the same empty Redis; no improvement.',
      },
      {
        id: 'rollback-recs',
        label: 'Roll back recs-svc model',
        cost: 5,
        effect: 'none',
        result: 'recs-svc error rate returns to 1.3%. Product page timeouts continue unchanged.',
      },
    ],
    rootCause: {
      options: [
        'product-svc v7.3.0 added an expensive query to the product payload',
        'The recs-svc model refresh overloaded shared infrastructure',
        'The nightly Postgres backup locked the products table',
        'A full Redis restart emptied the cache and the uncoalesced cache misses stampeded Postgres, saturating CPU and the connection pool',
      ],
      answer: 3,
      evidence: ['dash-cache', 'dash-db', 'logs-maint'],
      explain:
        'Cache hit rate fell from 96% to 0% at the same minute Postgres CPU hit 100% and connections maxed out. The change log shows the planned rolling restart became a full-cluster restart with no persistence, and product-svc logs show many replicas missing the same key at once because request coalescing was disabled.',
    },
    postmortem: {
      keyPoints: [
        'cache stampede',
        'full cluster restart',
        'request coalescing disabled',
        'connection pool saturated',
        'rate limit',
        'cache warming',
        'scaling app servers made it worse',
      ],
      model: `## Summary
During planned kernel maintenance at 02:07 UTC the Redis cache cluster was restarted all at once instead of node by node. With persistence disabled, the cache came back empty. Every product page request missed the cache and queried Postgres directly, pinning CPU at 100% and exhausting the pgbouncer pool. Product pages failed for 41 minutes.

## Impact
- 60-65% of product page requests failed or timed out from 02:07 to 02:48 UTC.
- An estimated 170,000 failed page views; conversion during the window fell by about half.
- Checkout from an existing cart kept working but was slow.

## Timeline
- 02:00: CHG-7741 starts; the rolling-restart script fails preflight.
- 02:07: operator re-runs with --all; all Redis nodes restart together and the cache is empty.
- 02:08: Postgres CPU 100%, connections at 500, pgbouncer queue climbing.
- 02:12: latency/error alert pages on-call.
- 02:20: autoscaler adds replicas, which makes the queue worse; on-call pins replicas at 60.
- 02:31: edge rate limit enabled for product pages; request coalescing turned on.
- 02:34: cache warmer started for the top 50k products.
- 02:41: hit rate passes 80%; Postgres CPU 45%.
- 02:48: rate limit fully lifted; error rate at baseline.

## Root cause
The product service depends on a warm cache: Postgres can serve roughly 10% of peak product traffic. A full cache flush plus disabled request coalescing meant thousands of identical misses reached the database at once. Long queries held connections, so cache refills also failed and the system could not recover by itself.

## What went well
- The runbook had the right order of operations once someone opened it.
- Rate limiting at the edge gave a fast lever with clear user messaging.
- The cache warmer job existed and worked.

## What went wrong
- The maintenance procedure allowed a full restart without a second approval.
- The autoscaler reacted to latency by adding replicas and DB connections.
- Request coalescing had been disabled for over a year without anyone noticing.
- The recs-svc alert from an unrelated model refresh pulled attention early on.

## Action items
- **Platform team:** block --all restarts on cache clusters without incident-commander sign-off; keep rolling restarts the only default.
- **Product team:** re-enable request coalescing and add stale-while-revalidate for product keys.
- **Product team:** run the cache warmer automatically after any cache cluster restart.
- **Platform team:** cap product-svc autoscaling by total database connection budget, not latency alone.
- **Database team:** set statement timeouts and a per-service connection limit in pgbouncer.
- **On-call lead:** add a load-test that drops the cache and verifies graceful degradation each quarter.`,
    },
  },
];
