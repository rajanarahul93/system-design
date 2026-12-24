// Shared content schema used by server (evaluation) and web (rendering).
export type Kind = 'LLD' | 'HLD';
export type Difficulty = 'Easy' | 'Medium' | 'Hard';

/** A diagram as a graph. Rendered to an Excalidraw scene by src/lib/diagram.ts. */
export interface Graph {
  /** label: for LLD a UML class box text ("ParkingLot\n- floors: List<Floor>\n+ park(v): Ticket"),
   *  for HLD a component name. kind: a key of COMPONENTS (HLD) or 'class' | 'interface' | 'enum' (LLD). */
  nodes: { id: string; label: string; kind?: string }[];
  /** label: relationship ("has-a", "implements", "1..*", "HTTP", "publishes"...). */
  edges: { from: string; to: string; label?: string }[];
}

export interface Section { title: string; body: string } // body = markdown

export interface RubricItem {
  /** One of the evaluation dimensions in DIMENSIONS. */
  dimension: string;
  /** Lower-case terms; the offline evaluator checks the user's board text + notes + code for them. Synonyms welcome. */
  keywords: string[];
}

export interface Problem {
  slug: string;
  kind: Kind;
  title: string;
  difficulty: Difficulty;
  tags: string[];          // topic tags used by the weakness tracker, e.g. "concurrency", "caching", "strategy-pattern"
  companies: string[];
  summary: string;         // one line
  statement: string;       // markdown, the interview prompt
  functional: string[];
  nonFunctional: string[];
  clarifyingQuestions: { q: string; a: string }[];
  hints: string[];         // 5-7 progressive hints for Guided mode, vague -> specific
  sections: Section[];     // the deep-dive content
  reference: Graph;        // reference class diagram (LLD) or architecture (HLD)
  rubric: RubricItem[];
  followUps: string[];     // interviewer probes
  whatIf?: string[];       // problem-specific what-if scenarios (HLD)
  code?: {                 // LLD only
    python: { starter: string; solution: string; tests: string };
    java: string;          // starter with a main()
    cpp: string;           // starter with a main()
  };
  next: string[];          // suggested next problem slugs
}

export const DIMENSIONS = [
  'Requirement coverage', 'Class design', 'SOLID principles', 'Design patterns', 'Database design',
  'API design', 'Scalability', 'Fault tolerance', 'Concurrency', 'Trade-offs', 'Communication',
] as const;

export interface Quiz { q: string; options: string[]; answer: number; explain: string }
export interface Lesson { title: string; body: string; quiz: Quiz[] }
export interface LearningPath { slug: string; title: string; description: string; lessons: Lesson[] }

export interface Pattern {
  slug: string; name: string; category: 'Creational' | 'Structural' | 'Behavioral' | 'Architectural';
  intent: string; whenToUse: string[]; pitfalls: string[];
  structure: Graph;                         // class diagram of the pattern
  code: { python: string; java: string };  // short runnable example
  identify: { scenario: string; options: string[]; answer: number; explain: string }[];
}

export interface FlawedArchitecture {
  slug: string; title: string; difficulty: Difficulty; description: string;
  graph: Graph;                             // the flawed design, loaded onto the board
  issues: { type: 'SPOF' | 'Bottleneck' | 'Security' | 'Scalability' | 'Service boundaries'; description: string; keywords: string[] }[];
  improved: Graph;                          // a fixed version, shown after submission
}

export interface WhatIfScenario { id: string; title: string; prompt: string; keywords: string[] }

export type Level = 'L1' | 'L2' | 'L3'; // L1 foundation, L2 core, L3 advanced
/** A course chapter. Either new content (body + quiz) or a reference to an existing learning-path lesson. */
export interface Chapter {
  slug: string; title: string; subtitle: string; level: Level;
  body: string;            // markdown, '##' headings (they feed the "On this page" list)
  quiz: Quiz[];
  diagram?: Graph;         // drawn above the body
  practice?: string[];     // problem slugs to try after reading
  progressKey: [string, number]; // [pathSlug, lesson] row in quiz_results
}
export interface CourseModule { title: string; summary: string; chapters: Chapter[]; problems?: string[] }
export interface Course { slug: 'hld' | 'lld'; title: string; description: string; modules: CourseModule[] }
/** What a content file supplies for a new chapter; progressKey is derived from slug. */
export type ChapterSource = Omit<Chapter, 'progressKey'>;
/** Extra data for an existing learning-path lesson used as a chapter. */
export interface LessonMeta { path: string; lesson: number; slug: string; subtitle: string; level: Level; diagram?: Graph; practice?: string[] }

/** A simulated production incident for the Incident lab. Simulated minutes pass with every query and action. */
export interface IncidentSource {
  id: string; kind: 'dashboard' | 'logs' | 'deploys' | 'traces' | 'config' | 'runbook'; title: string;
  cost: number; // simulated minutes to look at it
  series?: { name: string; unit?: string; points: number[]; markAt?: number; markLabel?: string }[]; // dashboards: 30 points = last 30 min
  lines?: string[]; // logs/deploys/traces/config/runbook text, one entry per line
}
export interface IncidentAction { id: string; label: string; cost: number; effect: 'mitigates' | 'partial' | 'none' | 'worsens'; result: string }
export interface Incident {
  slug: string; title: string; difficulty: 'Easy' | 'Medium' | 'Hard'; summary: string; services: string[];
  page: { alert: string; impact: string };        // what the pager says at T+0
  failingPerMin: number;                          // customers failing per simulated minute until mitigated
  sources: IncidentSource[];
  severity: { answer: 'SEV1' | 'SEV2' | 'SEV3'; explain: string };
  actions: IncidentAction[];
  rootCause: { options: string[]; answer: number; evidence: string[]; explain: string }; // evidence = source ids
  postmortem: { keyPoints: string[]; model: string }; // keyPoints: short phrases a good postmortem mentions; model: markdown
}
