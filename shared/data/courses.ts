import type { Chapter, ChapterSource, Course, CourseModule } from '../types';
import { learningPaths } from './learning';
import { lessonMeta } from './lessonMeta';
import { hldChaptersA } from './courseHldA';
import { hldChaptersB } from './courseHldB';
import { lldChapters } from './courseLld';
import { lldChapters2 } from './courseLld2';
import { hldChaptersC } from './courseHldC';
import { hldChaptersD } from './courseHldD';

// Existing learning-path lessons keep their quiz_results key, so progress made before courses existed still counts.
const lesson = (path: string, i: number): Chapter => {
  const l = learningPaths.find((p) => p.slug === path)?.lessons[i];
  const m = lessonMeta.find((x) => x.path === path && x.lesson === i);
  if (!l || !m) throw new Error(`courses: missing lesson ${path}#${i}`);
  return { slug: m.slug, title: l.title, subtitle: m.subtitle, level: m.level, body: l.body, quiz: l.quiz, diagram: m.diagram, practice: m.practice, progressKey: [path, i] };
};
const path = (slug: string) => (learningPaths.find((p) => p.slug === slug)?.lessons ?? []).map((_, i) => lesson(slug, i));
const fresh = [...hldChaptersA, ...hldChaptersB, ...hldChaptersC, ...hldChaptersD, ...lldChapters, ...lldChapters2];
const chapter = (slug: string): Chapter => {
  const c: ChapterSource | undefined = fresh.find((x) => x.slug === slug);
  if (!c) throw new Error(`courses: missing chapter ${slug}`);
  return { ...c, progressKey: [`chapter:${slug}`, 0] };
};
const mod = (title: string, summary: string, chapters: Chapter[], problems?: string[]): CourseModule => ({ title, summary, chapters, problems });

export const courses: Course[] = [
  {
    slug: 'hld', title: 'High-Level Design',
    description: 'From the interview framework and estimation to data, caching, distributed systems, messaging, reliability and security, then full case studies.',
    modules: [
      mod('Foundations', 'How a design round runs, how to scope it and how to size it.', [lesson('system-design-fundamentals', 0), chapter('requirements-and-nfrs'), lesson('system-design-fundamentals', 1), lesson('system-design-fundamentals', 2)]),
      mod('Networking', 'How clients and services talk: protocols, DNS, load balancing and real-time connections.', path('networking')),
      mod('Data and storage', 'Modelling data, indexing it, and picking the right store for each access pattern.', [...path('database-design'), chapter('choosing-a-database'), chapter('search-and-inverted-indexes'), chapter('storage-engines')]),
      mod('Caching', 'Where to cache, what to evict and how to keep caches honest.', path('caching')),
      mod('Distributed systems', 'Consistency, replication, partitioning and the trouble with time.', [...path('distributed-systems'), chapter('consensus-and-raft'), chapter('time-clocks-and-ordering')]),
      mod('Messaging and streaming', 'Queues, pub/sub, delivery guarantees and back-pressure.', [...path('message-queues'), chapter('stream-processing')]),
      mod('Scalability', 'Scaling out the stateless tier, the database and the edges.', path('scalability')),
      mod('Microservices', 'Service boundaries, communication and resilience patterns.', path('microservices')),
      mod('Reliability and operations', 'Setting targets, seeing what production does and surviving failure.', [chapter('slis-slos-error-budgets'), chapter('observability'), chapter('failure-and-disaster-recovery'), chapter('multi-region-architecture')]),
      mod('Security', 'Proving who a caller is and deciding what they may do.', [chapter('authn-and-authz-at-scale')]),
      mod('Case studies', 'Minute-by-minute walkthroughs of four classic rounds, then more problems to run yourself, each with a full model answer.', ['walkthrough-url-shortener', 'walkthrough-news-feed', 'walkthrough-chat-system', 'walkthrough-rate-limiter'].map(chapter),
        ['url-shortener', 'news-feed', 'whatsapp', 'youtube', 'uber', 'distributed-rate-limiter', 'hld-payment-system', 'google-calendar', 'distributed-key-value-store', 'top-k-rankings']),
    ],
  },
  {
    slug: 'lld', title: 'Low-Level Design',
    description: 'OOP and SOLID, UML, design patterns and the craft of a machine-coding round, then case studies with runnable tests.',
    modules: [
      mod('Object-oriented programming', 'Encapsulation, composition, polymorphism and abstraction.', path('oop')),
      mod('SOLID principles', 'Five rules that keep classes small and changes local.', path('solid')),
      mod('UML for interviews', 'Class and sequence diagrams that say exactly what you mean.', path('uml')),
      mod('Design patterns', 'The patterns interviewers expect, and when not to use them. Full catalogue under Design patterns.', path('design-patterns')),
      mod('Machine coding', 'Running the round: scope, concurrency, clean code, tests and state machines.', ['machine-coding-approach', 'concurrency-for-lld', 'clean-code-and-testing', 'state-machines-and-workflows', 'thread-pools-and-futures', 'plugin-architectures'].map(chapter)),
      mod('Case studies', 'Two full machine-coding walkthroughs, then classic LLD problems with starter code and tests in Python, Java and C++.', ['walkthrough-parking-lot', 'walkthrough-splitwise'].map(chapter),
        ['parking-lot', 'elevator', 'splitwise', 'bookmyshow', 'rate-limiter', 'logging-framework', 'atm', 'file-downloader']),
    ],
  },
];

export const readMinutes = (c: Chapter) => Math.max(3, Math.round(c.body.split(/\s+/).length / 200));
export const courseChapters = (c: Course) => c.modules.flatMap((m) => m.chapters);
