# DesignDojo

Practice low-level and high-level system design the way interviews actually run: draw on a whiteboard, write and test code, get grilled by an interviewer, get scored, compare with a reference, and track your weak spots over time.

## What's inside

- **Whiteboard**: Excalidraw with every drawing tool, plus a component library that changes with the canvas mode (HLD architecture, UML class, sequence, ER, DFD, flowchart, freehand). Custom components go in Settings. Boards autosave, keep a replayable history, export to PNG/SVG/PDF, and can be shared read-only or for live collaboration.
- **73 problems**: 18 LLD (parking lot, Splitwise, BookMyShow, elevator, chess, rate limiter, DI framework, file downloader, …) and 55 HLD (URL shortener, WhatsApp, Kafka, key-value store, distributed tracing, Google Calendar, surge pricing, wire transfers, …). Each lists the companies known to ask it (filterable) and has a detailed statement, clarifying questions, hints, a rubric, follow-ups and a full model answer on the **Answer** tab: reference diagram, section-by-section walkthrough and, for LLD, reference code.
- **Your own questions**: add questions from real interviews with the companies that asked them and your own answer, then practise them like the built-in ones.
- **Three practice modes**: guided (hints and reference available), independent, and a timed interview (30/45/60/90 min) with an interviewer and auto-submit.
- **Coding playground (LLD)**: Monaco editor for Python, Java and C++, with test suites, UML→code generation, and a warning when code drifts from the diagram.
- **Evaluation**: scores across requirements, API, data model, scalability, fault tolerance, trade-offs, OOP/SOLID, patterns, concurrency, code quality and communication; lists strengths, weaknesses and missing components; compares your design and code against the reference.
- **Extras**: what-if scenarios, "fix the architecture" challenges, design-pattern playground, learning paths with quizzes, a daily challenge with streaks, a weakness tracker, your own questions, and a community gallery with comments.

## Run it

Needs Node 20+.

```bash
npm install
npm run dev
```

Open http://localhost:5173 and create an account. The API runs on port 3001 (`API_PORT` changes it), and data lives in `data/app.db` (SQLite).

Production: `npm run build && npm start`, which serves the built app and the API from one port.

Checks: `npm run check` (types), `npm test` (graph extraction, UML→code, scoring, content integrity, and sandbox checks when Docker is running).

### Code execution

- **Python** runs in your browser through Pyodide (WebAssembly). No setup needed.
- **Java and C++** run on the server in throwaway Docker containers with no network, a read-only root, capped memory/CPU/processes, no capabilities, an unprivileged user and a 20 s kill. Start Docker, then pull the images once:

  ```bash
  docker pull eclipse-temurin:21-jdk
  docker pull gcc:14
  ```

  User code never runs in the app process itself.

### AI interviewer and evaluator

Without credentials, the app uses a built-in rubric evaluator and a scripted interviewer that reads your board. To use Claude instead, sign in before starting the server:

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

Settings shows which evaluator is active; each result also says how it was graded.

## Layout

```
shared/   types, problem/learning content, scene→graph extraction, UML parsing and code generation
server/   Express API, SQLite schema, auth, AI evaluator, Docker runner, WebSocket collaboration, selftest
src/      React app: pages, the whiteboard wrapper, diagram/library builders, Pyodide runner
```
