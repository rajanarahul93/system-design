import type { Problem } from '../types';

// Generated content: LLD problems (IoC container, file downloader library).
export const lldC: Problem[] = [
  {
    slug: "dependency-injection-framework",
    title: "IoC / Dependency Injection Framework",
    kind: 'LLD',
    difficulty: "Hard",
    tags: ["oop", "dependency-injection", "reflection", "concurrency", "solid", "extensibility"],
    companies: ["ADP", "Some FAANG"],
    summary: "An IoC container with singleton/scoped/transient lifetimes, constructor injection, factories, cycle detection and disposal.",
    statement: `Design and implement a small **Inversion of Control (IoC) container**, the core of frameworks like Spring, Guice, Dagger or .NET's \`IServiceCollection\`. Application code should ask the container for a service (\`container.resolve(UserService)\`) and receive a fully built object graph, without ever calling \`new\` on its dependencies.

The container must support:

- **Registration** of a token (usually an abstract type/interface, but plain string tokens such as \`"db_url"\` too) bound to a concrete class, a factory function, or a pre-built instance.
- **Lifetimes**: \`SINGLETON\` (one per container), \`SCOPED\` (one per scope, e.g. one per HTTP request) and \`TRANSIENT\` (a new object every time).
- **Constructor injection**: dependencies are discovered from constructor parameter types (type hints / reflection) and resolved recursively. Parameters with defaults may be left unresolved.
- **Circular dependency detection** with a clear error that names the full cycle, e.g. \`Circular dependency: A -> B -> C -> A\`, instead of a stack overflow.
- **Scopes** created from the root container, and **disposal**: when a scope or the container is disposed, every disposable object it created is closed in reverse creation order.

Scope for the interview: a single-process, in-memory container. Focus on the object model, the resolution algorithm, lifetime rules (including the "captive dependency" problem), thread-safe singleton creation and clean error messages. Annotation scanning, AOP/proxies, configuration files and compile-time code generation are out of scope but your design should not block them.`,
    functional: [
      "Register a token to a concrete class, a factory function, or an existing instance",
      "Support SINGLETON, SCOPED and TRANSIENT lifetimes with correct sharing semantics",
      "Resolve by type or by string token, building the whole graph through constructor injection",
      "Allow explicit per-parameter overrides (inject mapping) for primitives and string tokens",
      "Detect circular dependencies and report the full cycle path in the error",
      "Report a missing registration with the service that required it",
      "Create child scopes; reject resolving a SCOPED service from the root (prevents captive dependencies)",
      "Dispose owned instances (dispose()/close()) in reverse creation order; disposal is idempotent and further resolves fail",
    ],
    nonFunctional: [
      "Thread-safe: concurrent first resolves of a singleton must create exactly one instance",
      "Resolution cost proportional to graph size; cached lifetimes resolve in O(1)",
      "Clear, actionable error messages (cycle path, missing token, required-by chain)",
      "Open for extension: new lifetimes, providers or interceptors without rewriting resolve()",
      "No global state: many independent containers can coexist (important for tests)",
    ],
    clarifyingQuestions: [
      { q: "How are dependencies discovered: annotations, type hints, or explicit configuration?", a: "Constructor parameter type hints (reflection in Java) by default, with an explicit inject mapping for primitives or string tokens. No field or setter injection needed." },
      { q: "What is a token? Only classes, or arbitrary keys?", a: "Any hashable key: usually an abstract class/interface, but string tokens like 'config' must work too." },
      { q: "What should happen if a singleton depends on a scoped service?", a: "That is a captive dependency (the singleton would keep a request-scoped object alive forever). Fail with a clear ResolutionError." },
      { q: "Who owns and disposes instances?", a: "The container owns singletons it created; a scope owns scoped and transient instances it created. Pre-registered instances belong to the caller and are not disposed." },
      { q: "Must it be thread-safe?", a: "Yes for resolve. Registration happens at startup and may be assumed single-threaded, but should not corrupt state if it is not." },
      { q: "If a token is registered twice, which wins?", a: "Last registration wins. This makes test overrides easy; mention multi-binding (resolve_all) as an extension." },
      { q: "Should cycles be detected at registration time or resolve time?", a: "Resolve time is enough here; a validate() that walks every registration at startup is a nice extension." },
    ],
    hints: [
      "Separate three concerns: what is registered (a registration table), how an instance is produced (class, factory, instance), and how long it lives (lifetime cache).",
      "Model a Registration as {token, lifetime, impl or factory, inject overrides}. The Container is a map token -> Registration plus a singleton cache.",
      "resolve(token) is a depth-first walk: look up the registration, inspect the constructor, resolve each parameter's type recursively, then call the constructor.",
      "Carry the current resolution path (a tuple of tokens) down the recursion. If a token is already on the path you have a cycle, and path[index:] + [token] is exactly the message you need.",
      "A Scope is a second cache plus a list of disposables, pointing back to the root for registrations and singletons. Build singletons with no scope so they can never capture a scoped service.",
      "Thread safety: double-checked locking per container for singletons (RLock because creation recurses), a lock per scope for scoped instances, and always lock scope before container to avoid deadlock. Dispose owned objects in reverse creation order.",
    ],
    sections: [
      { title: "Requirements and scope", body: `Clarify before designing:

- **In scope**: register (class / factory / instance), three lifetimes, constructor injection from type hints, string tokens with an inject mapping, cycle detection with the full path, scopes, disposal, thread-safe resolve.
- **Out of scope**: annotation/classpath scanning, property or field injection, AOP proxies, config files, compile-time generation (Dagger style).
- **Assumptions**: registrations happen at startup; resolves happen from many threads; last registration wins; the caller owns pre-built instances; a scope is short-lived (one request or one job).

State the core rule up front: *an object may only depend on objects that live at least as long as it does*. Singleton > scoped > transient. Every lifetime check in the design follows from that one sentence.` },
      { title: "Entities and classes", body: `- \`Container\` - root: registration table, singleton cache, owned disposables, lock. \`register\`, \`register_factory\`, \`register_instance\`, \`resolve\`, \`create_scope\`, \`dispose\`
- \`Scope\` - child resolution context: scoped-instance cache, owned disposables, its own lock, back-reference to the container. \`resolve\`, \`dispose\`, context manager
- \`Registration\` - token, \`Lifetime\`, \`impl\` (class) or \`factory\` (callable taking a resolve function), \`inject\` overrides (parameter name -> token)
- \`Lifetime\` (enum) - \`SINGLETON\`, \`SCOPED\`, \`TRANSIENT\`
- \`ResolutionError\` - missing registration, scoped-from-root, unresolvable parameter, disposed container
- \`CircularDependencyError(ResolutionError)\` - carries \`path\`, e.g. \`[A, B, C, A]\`
- Provider kinds (class / factory / instance) are a small closed set today; they become a \`Provider\` interface when a fourth kind (lazy, proxy, multi-binding) appears` },
      { title: "Class relationships", body: `- \`Container\` **has 0..*** \`Registration\` (map keyed by token)
- \`Container\` **creates 0..*** \`Scope\`; each \`Scope\` **references** its \`Container\`
- \`Registration\` **uses** \`Lifetime\`
- \`CircularDependencyError\` **extends** \`ResolutionError\`
- Ownership: \`Container\` owns singletons it built; \`Scope\` owns scoped + transient objects it built

\`\`\`
              +-------------+  1   0..* +--------------+
              |  Container  |-----------| Registration |--> Lifetime
              +-------------+           +--------------+
                 | creates
                 v 0..*
              +-------------+
              |    Scope    |  (cache + disposables, resolves via container)
              +-------------+
\`\`\`` },
      { title: "Resolution algorithm (walkthrough)", body: `\`_resolve(token, scope, path)\`:

1. Fail if the container or scope is disposed.
2. **Cycle check**: if \`token in path\` raise \`CircularDependencyError(path[path.index(token):] + (token,))\`.
3. Look up the \`Registration\`; if missing raise \`ResolutionError("No registration for X (required by Y)")\` where Y is \`path[-1]\`.
4. Push the token: \`path = path + (token,)\` (an immutable tuple, so sibling branches never see each other's frames).
5. By lifetime:
   - **SINGLETON**: return the cached instance, else lock, double-check, build it **with scope=None**, cache it, record it as owned.
   - **SCOPED**: if \`scope is None\` raise (scoped from root / captive). Else return the scope's cached instance or build, cache and track it.
   - **TRANSIENT**: build a new instance; if a scope is active, track it for disposal.
6. **Build**: a factory is called with a \`resolve\` function bound to the same scope and path. A class is inspected: for each constructor parameter take \`inject[name]\` or the type hint; if it is unregistered and has a default, use the default; otherwise resolve it recursively. Then call the constructor with keyword arguments.

Example: \`UserService(repo: UserRepo, notifier: Notifier, clock: Clock)\` with \`Notifier -> EmailNotifier\` singleton. Resolving \`UserService\` walks \`UserRepo -> Database\`, then \`Notifier\` (cached after first time), then \`Clock\`, and calls \`UserService(repo=..., notifier=..., clock=...)\`.` },
      { title: "Lifetimes, scopes and captive dependencies", body: `| Lifetime | Cached where | Disposed by | Typical use |
|---|---|---|---|
| SINGLETON | container | container.dispose() | connection pool, config, clock |
| SCOPED | scope | scope.dispose() | DB transaction / unit of work, request context, current user |
| TRANSIENT | nowhere | the scope that built it (root: caller) | lightweight stateless helpers, builders |

**Captive dependency**: a singleton that holds a scoped object would keep request #1's transaction alive for every later request. The design prevents it structurally: singletons are always built with \`scope=None\`, so any scoped dependency underneath raises \`ResolutionError("Scoped service RequestContext cannot be resolved from the root container (required by Cache)")\`. No special graph analysis is needed.

Transients resolved from the root are not tracked: tracking them would leak memory in a long-lived container (a known .NET pitfall), so the caller owns them.` },
      { title: "Circular dependency detection", body: `- Keep the current resolution path as a tuple. Checking \`token in path\` is O(depth), and depth is small (usually < 20), so it is cheaper than a set plus a list.
- The error includes the cycle only, from its first occurrence: \`Circular dependency: CycleA -> CycleB -> CycleC -> CycleA\`, and exposes \`error.path\` for tooling.
- Detection happens before the singleton lock does anything harmful: the lock is reentrant (\`RLock\`), the cycle check runs first on every frame, so a cycle through singletons raises instead of deadlocking.
- Not every cycle is a bug: a factory that resolves lazily (\`Provider<T>\` / \`Lazy<T>\`) breaks the cycle at construction time. Offer that as the fix in the error message.
- Optional startup \`validate()\`: DFS over every registration's declared dependencies with white/grey/black colouring to find cycles and missing registrations before the first request.` },
      { title: "Design patterns", body: `- **Inversion of Control / Dependency Injection** - classes declare what they need; the container decides what they get
- **Service Locator (contained)** - \`resolve\` is a locator, but only the composition root calls it; business classes receive dependencies through constructors
- **Factory / Factory Method** - \`register_factory(token, fn)\` for objects that need custom construction (config values, third-party clients)
- **Singleton (scoped to the container)** - one instance per container, not a global static, so tests can build many containers
- **Strategy** - lifetime handling is a strategy per registration; a new lifetime (per-thread, pooled) is a new strategy
- **Composite / Chain** - a \`Scope\` delegates to its parent \`Container\` for registrations and singletons
- **Template / Dispose pattern** - deterministic cleanup via \`dispose()\`/\`close()\` and context managers (\`with container.create_scope() as scope:\`)` },
      { title: "SOLID principles", body: `- **S**: \`Container\` maps tokens and lifetimes; construction details live in \`_create\`; cleanup in the dispose helper; errors are their own types
- **O**: adding a lifetime or provider kind adds a branch/strategy, not edits to every caller; application classes never change when an implementation is swapped
- **L**: any registered implementation of \`Notifier\` can be resolved where \`Notifier\` is requested
- **I**: application code sees only \`resolve\`; registration API is used only by the composition root
- **D**: the whole point - high-level \`UserService\` depends on the \`Notifier\` abstraction; the binding \`Notifier -> EmailNotifier\` lives in one place (dependency inversion via dependency injection)` },
      { title: "Concurrency considerations", body: `- **Race**: two threads resolve a singleton for the first time and both construct it. Fix with **double-checked locking**: lock-free read of the cache, then lock, check again, create, publish.
- The container lock is an \`RLock\` because building a singleton recursively resolves other singletons on the same thread.
- A per-scope \`RLock\` protects the scoped cache; requests normally use one scope per thread, so it is uncontended.
- **Lock ordering** prevents deadlock: scope lock -> container lock only. Singleton creation runs with scope=None and never takes a scope lock.
- Trade-off: one container lock serialises *first* creation of all singletons. Finer-grained option: a lock (or future) per registration so slow singletons do not block each other.
- Registration mutates the table under the lock; for heavy read traffic freeze the table after startup (copy-on-write map) so resolve never contends.
- In Java use \`ConcurrentHashMap.computeIfAbsent\` carefully: it must not be re-entered recursively for the same map, so explicit locks are safer for recursive builds.` },
      { title: "Disposal", body: `- Owned instances are recorded **in creation order**. Dependencies are always created before their dependents, so disposing in **reverse** order closes \`UserRepo\` before the \`Database\` it uses.
- Disposal is **idempotent** (second call is a no-op) and afterwards \`resolve\` raises \`ResolutionError\`.
- A disposable is anything with \`dispose()\` or \`close()\` (\`AutoCloseable\` in Java, RAII/\`shared_ptr\` deleters in C++).
- Disposing a scope never touches singletons; disposing the container does not dispose instances passed to \`register_instance\` because the caller owns them.
- Production hardening: catch and aggregate exceptions from individual \`dispose()\` calls so one failing resource does not leak the rest.` },
      { title: "Extensibility", body: `- **Multi-binding**: \`register(Plugin, A)\`, \`register(Plugin, B)\` and \`resolve_all(Plugin)\` - store a list per token
- **Named / qualified bindings**: token = \`(Notifier, "sms")\` works today because tokens are any hashable
- **Lazy / Provider injection**: inject \`Provider[T]\` (a callable) to break cycles and defer expensive creation
- **Decorators / interceptors**: \`decorate(Notifier, LoggingNotifier)\` wraps the resolved instance (logging, metrics, retries)
- **Open generics**: \`Repository[T] -> SqlRepository[T]\`
- **Validation at startup**: build the dependency graph from type hints and fail fast on cycles and missing tokens
- **Child containers**: per-module overrides that fall back to a parent` },
      { title: "Edge cases", body: `- Constructor parameter with no type hint and no default -> clear error naming the parameter and class
- Parameter whose type is not registered but has a default -> use the default
- String/forward-reference annotations (\`"CycleB"\`) -> resolve with \`typing.get_type_hints\`
- Class with no \`__init__\` -> construct with no arguments
- Re-registering a token after a singleton was cached -> drop the stale cached instance
- Resolving after \`dispose()\`, or from a disposed scope -> \`ResolutionError\`
- Self-dependency \`A(a: A)\` -> cycle \`A -> A\`
- Exceptions thrown by a factory propagate unchanged; nothing half-built is cached` },
      { title: "Trade-offs", body: `- **Reflection at resolve time vs compile-time generation**: reflection (Spring, Guice, this design) is flexible and simple; code generation (Dagger) gives zero runtime cost and compile-time errors but needs a build step.
- **Resolve-time vs startup validation**: resolve-time detection is simple and lazy; a startup \`validate()\` costs a graph walk but fails fast in CI.
- **Tuple path vs set**: tuple is O(depth) per check but keeps order for the error message and needs no cleanup on exceptions.
- **One container lock vs per-registration locks**: simpler and correct vs better throughput when singletons are slow to build.
- **Tracking transients**: tracking at root leaks memory; tracking only in scopes is safe but means root transients are caller-owned.
- **Service locator use**: convenient but hides dependencies; restrict \`resolve\` to the composition root.` },
      { title: "API usage example", body: `\`\`\`python
c = Container()
c.register(Database, lifetime=Lifetime.SINGLETON)
c.register(UserRepo, lifetime=Lifetime.SCOPED)
c.register(Notifier, EmailNotifier, Lifetime.SINGLETON)
c.register_factory("config", lambda r: {"url": "postgres://..."}, Lifetime.SINGLETON)
c.register(Clock)

with c.create_scope() as request:
    svc = request.resolve(UserService)   # whole graph built by constructor injection
# scope exit: scoped/transient disposables closed in reverse order
c.dispose()                              # singletons closed, further resolve() fails
\`\`\`` },
    ],
    reference: {
      nodes: [
        { id: "container", kind: "class", label: "Container\n- registrations: Map<Token, Registration>\n- singletons: Map<Token, Object>\n- owned: List<Object>\n- lock: RLock\n+ register(token, impl, lifetime): Container\n+ register_factory(token, factory, lifetime): Container\n+ register_instance(token, obj): Container\n+ resolve(token): Object\n+ create_scope(): Scope\n+ dispose(): void" },
        { id: "scope", kind: "class", label: "Scope\n- container: Container\n- instances: Map<Token, Object>\n- owned: List<Object>\n+ resolve(token): Object\n+ dispose(): void" },
        { id: "reg", kind: "class", label: "Registration\n- token: Token\n- lifetime: Lifetime\n- impl: Class\n- factory: Callable\n- inject: Map<str, Token>" },
        { id: "lifetime", kind: "enum", label: "Lifetime\nSINGLETON\nSCOPED\nTRANSIENT" },
        { id: "resolver", kind: "interface", label: "Resolver\n+ resolve(token): Object" },
        { id: "rerr", kind: "class", label: "ResolutionError\n- message: str" },
        { id: "cerr", kind: "class", label: "CircularDependencyError\n- path: List<Token>" },
        { id: "disp", kind: "interface", label: "Disposable\n+ dispose(): void" },
      ],
      edges: [
        { from: "container", to: "reg", label: "has 0..*" },
        { from: "container", to: "scope", label: "creates" },
        { from: "scope", to: "container", label: "delegates to" },
        { from: "reg", to: "lifetime", label: "uses" },
        { from: "container", to: "resolver", label: "implements" },
        { from: "scope", to: "resolver", label: "implements" },
        { from: "cerr", to: "rerr", label: "extends" },
        { from: "container", to: "rerr", label: "throws" },
        { from: "container", to: "disp", label: "owns 0..*" },
        { from: "scope", to: "disp", label: "owns 0..*" },
      ],
    },
    rubric: [
      { dimension: "Requirement coverage", keywords: ["register", "resolve", "singleton", "scoped", "transient", "factory", "dispose", "cycle"] },
      { dimension: "Class design", keywords: ["container", "scope", "registration", "lifetime", "enum", "resolutionerror", "circulardependencyerror"] },
      { dimension: "SOLID principles", keywords: ["dependency inversion", "single responsibility", "open/closed", "abstraction", "interface", "solid"] },
      { dimension: "Design patterns", keywords: ["inversion of control", "dependency injection", "service locator", "factory", "strategy", "dispose pattern"] },
      { dimension: "Concurrency", keywords: ["double-checked locking", "lock", "rlock", "thread", "race", "deadlock", "lock ordering"] },
      { dimension: "Trade-offs", keywords: ["trade-off", "reflection", "code generation", "captive dependency", "startup validation", "memory"] },
      { dimension: "Communication", keywords: ["clarify", "assumption", "in scope", "out of scope", "walkthrough", "example"] },
    ],
    followUps: [
      "A singleton cache depends on a scoped request context. What exactly goes wrong at runtime, and how does your container stop it?",
      "Two threads resolve the same singleton for the first time at the same instant. Walk through your locking.",
      "Your container reports A -> B -> A. The team says both really need each other. How would you support it without a stack overflow?",
      "How would you add multi-binding so resolve_all(Plugin) returns every registered plugin in registration order?",
      "How would you detect missing registrations and cycles at application startup instead of on the first request?",
      "Resolution is reflective and slow in a hot path. How would you make it fast? Compare caching constructor plans with Dagger-style code generation.",
      "How would you add interceptors (logging, metrics, retries) around every method of a resolved service?",
      "One dispose() call throws. How do you make sure the remaining resources are still closed and the error is reported?",
    ],
    code: {
      python: {
        starter: `import threading
from enum import Enum


class Lifetime(Enum):
    SINGLETON = "singleton"   # one instance per container, shared by every scope
    SCOPED = "scoped"         # one instance per scope (e.g. per request)
    TRANSIENT = "transient"   # a new instance on every resolve


class ResolutionError(Exception):
    """Missing registration, scoped service resolved from the root, unresolvable parameter, or disposed."""


class CircularDependencyError(ResolutionError):
    def __init__(self, path):
        self.path = list(path)
        super().__init__("Circular dependency: " + " -> ".join(token_name(t) for t in self.path))


def token_name(token):
    return getattr(token, "__name__", repr(token))


class Container:
    """Tokens are any hashable key: usually a class, or a string like "config".
    Constructor injection uses parameter type hints; inject={"param": token} overrides a parameter.
    Parameters that are unregistered but have a default keep their default."""

    def register(self, token, impl=None, lifetime=Lifetime.TRANSIENT, inject=None):
        """Bind token to class impl (defaults to token itself). Returns self."""
        raise NotImplementedError

    def register_factory(self, token, factory, lifetime=Lifetime.TRANSIENT):
        """factory(resolve) -> instance, where resolve(token) resolves another dependency. Returns self."""
        raise NotImplementedError

    def register_instance(self, token, instance):
        """Pre-built singleton owned by the caller (never disposed by the container). Returns self."""
        raise NotImplementedError

    def resolve(self, token):
        """Build or return the instance. Raise CircularDependencyError with the cycle path
        (e.g. [A, B, C, A]), ResolutionError for a missing token or a SCOPED token outside a scope."""
        raise NotImplementedError

    def create_scope(self):
        raise NotImplementedError

    def dispose(self):
        """Call dispose()/close() on owned singletons in reverse creation order. Idempotent;
        resolve() afterwards raises ResolutionError."""
        raise NotImplementedError


class Scope:
    """Caches SCOPED instances and owns scoped + transient disposables it created.
    Usable as a context manager."""

    def resolve(self, token):
        raise NotImplementedError

    def dispose(self):
        raise NotImplementedError

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.dispose()
`,
        solution: `import inspect
import threading
import typing
from enum import Enum


class Lifetime(Enum):
    SINGLETON = "singleton"   # one instance per container, shared by every scope
    SCOPED = "scoped"         # one instance per scope (e.g. per request)
    TRANSIENT = "transient"   # a new instance on every resolve


class ResolutionError(Exception):
    """Missing registration, scoped service resolved from the root, unresolvable parameter, or disposed."""


class CircularDependencyError(ResolutionError):
    def __init__(self, path):
        self.path = list(path)
        super().__init__("Circular dependency: " + " -> ".join(token_name(t) for t in self.path))


def token_name(token):
    return getattr(token, "__name__", repr(token))


class Registration:
    def __init__(self, token, lifetime, impl=None, factory=None, inject=None):
        if not isinstance(lifetime, Lifetime):
            raise TypeError("lifetime must be a Lifetime")
        self.token = token
        self.lifetime = lifetime
        self.impl = impl
        self.factory = factory
        self.inject = inject or {}


def _disposer(obj):
    for name in ("dispose", "close"):
        fn = getattr(obj, name, None)
        if callable(fn):
            return fn
    return None


def _dispose_all(owned):
    # Dependencies are created before their dependents, so reverse order closes users first.
    while owned:
        _disposer(owned.pop())()


class Container:
    def __init__(self):
        self._registrations = {}
        self._singletons = {}
        self._owned = []
        self._lock = threading.RLock()   # reentrant: building a singleton resolves other singletons
        self._disposed = False

    def register(self, token, impl=None, lifetime=Lifetime.TRANSIENT, inject=None):
        impl = token if impl is None else impl
        if not inspect.isclass(impl):
            raise TypeError(f"{token_name(impl)} is not a class; use register_factory")
        return self._add(Registration(token, lifetime, impl=impl, inject=inject))

    def register_factory(self, token, factory, lifetime=Lifetime.TRANSIENT):
        if not callable(factory):
            raise TypeError("factory must be callable")
        return self._add(Registration(token, lifetime, factory=factory))

    def register_instance(self, token, instance):
        with self._lock:
            self._add(Registration(token, Lifetime.SINGLETON, factory=lambda resolve: instance))
            self._singletons[token] = instance   # not in _owned: the caller owns it
        return self

    def _add(self, reg):
        with self._lock:
            self._registrations[reg.token] = reg   # last registration wins
            self._singletons.pop(reg.token, None)  # drop a stale cached instance
        return self

    def resolve(self, token):
        return self._resolve(token, None, ())

    def create_scope(self):
        if self._disposed:
            raise ResolutionError("container is disposed")
        return Scope(self)

    def dispose(self):
        with self._lock:
            if self._disposed:
                return
            self._disposed = True
            self._singletons.clear()
            _dispose_all(self._owned)

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.dispose()

    def _resolve(self, token, scope, path):
        if self._disposed or (scope is not None and scope._disposed):
            raise ResolutionError("container or scope is disposed")
        if token in path:
            raise CircularDependencyError(path[path.index(token):] + (token,))
        reg = self._registrations.get(token)
        where = f" (required by {token_name(path[-1])})" if path else ""
        if reg is None:
            raise ResolutionError(f"No registration for {token_name(token)}{where}")
        path = path + (token,)

        if reg.lifetime is Lifetime.SINGLETON:
            if token in self._singletons:          # fast path without the lock
                return self._singletons[token]
            with self._lock:                       # double-checked locking
                if token not in self._singletons:
                    # Built with no scope, so a singleton can never capture a scoped service.
                    obj = self._create(reg, None, path)
                    self._singletons[token] = obj
                    if _disposer(obj):
                        self._owned.append(obj)
                return self._singletons[token]

        if reg.lifetime is Lifetime.SCOPED:
            if scope is None:
                raise ResolutionError(f"Scoped service {token_name(token)} cannot be resolved from the root container{where}")
            with scope._lock:                      # lock order: scope -> container, never the reverse
                if token not in scope._instances:
                    obj = self._create(reg, scope, path)
                    scope._instances[token] = obj
                    scope._track(obj)
                return scope._instances[token]

        obj = self._create(reg, scope, path)       # TRANSIENT
        if scope is not None:
            scope._track(obj)                      # root transients are caller-owned (tracking would leak)
        return obj

    def _create(self, reg, scope, path):
        def resolve(dep):
            return self._resolve(dep, scope, path)

        if reg.factory is not None:
            return reg.factory(resolve)
        cls = reg.impl
        if cls.__init__ is object.__init__:
            return cls()
        hints = typing.get_type_hints(cls.__init__)
        kwargs = {}
        for name, p in inspect.signature(cls).parameters.items():
            if p.kind in (p.VAR_POSITIONAL, p.VAR_KEYWORD):
                continue
            dep = reg.inject.get(name, hints.get(name))
            has_default = p.default is not p.empty
            if dep is None or (has_default and dep not in self._registrations):
                if not has_default:
                    raise ResolutionError(f"Cannot resolve parameter '{name}' of {token_name(cls)}: add a type hint or an inject mapping")
                continue
            kwargs[name] = resolve(dep)
        return cls(**kwargs)


class Scope:
    def __init__(self, container):
        self._container = container
        self._instances = {}
        self._owned = []
        self._lock = threading.RLock()
        self._disposed = False

    def resolve(self, token):
        return self._container._resolve(token, self, ())

    def _track(self, obj):
        if _disposer(obj):
            with self._lock:
                self._owned.append(obj)

    def dispose(self):
        with self._lock:
            if self._disposed:
                return
            self._disposed = True
            self._instances.clear()
            _dispose_all(self._owned)

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.dispose()
`,
        tests: `class Clock:
    def now(self):
        return 42


class Database:
    def __init__(self):
        self.closed = False

    def close(self):
        self.closed = True


class UserRepo:
    def __init__(self, db: Database):
        self.db = db


class Notifier:
    def send(self, msg):
        raise NotImplementedError


class EmailNotifier(Notifier):
    def send(self, msg):
        return "email:" + msg


class UserService:
    def __init__(self, repo: UserRepo, notifier: Notifier, clock: Clock, retries: int = 3):
        self.repo, self.notifier, self.clock, self.retries = repo, notifier, clock, retries


class CycleA:
    def __init__(self, b: "CycleB"):
        self.b = b


class CycleB:
    def __init__(self, c: "CycleC"):
        self.c = c


class CycleC:
    def __init__(self, a: "CycleA"):
        self.a = a


class RequestContext:
    pass


class Cache:
    def __init__(self, ctx: RequestContext):
        self.ctx = ctx


class Res:
    def __init__(self, name, log):
        self.name, self.log = name, log

    def dispose(self):
        self.log.append(self.name)


def test_transient_gives_new_instance_each_time():
    c = Container()
    c.register(Clock)
    assert c.resolve(Clock) is not c.resolve(Clock)


def test_singleton_shared_across_root_and_scopes():
    c = Container()
    c.register(Database, lifetime=Lifetime.SINGLETON)
    s1, s2 = c.create_scope(), c.create_scope()
    assert c.resolve(Database) is s1.resolve(Database) is s2.resolve(Database)


def test_scoped_same_within_scope_different_across_scopes():
    c = Container()
    c.register(Database, lifetime=Lifetime.SCOPED)
    s1, s2 = c.create_scope(), c.create_scope()
    assert s1.resolve(Database) is s1.resolve(Database)
    assert s1.resolve(Database) is not s2.resolve(Database)


def test_constructor_injection_builds_graph_with_interface_binding():
    c = Container()
    c.register(Database, lifetime=Lifetime.SINGLETON)
    c.register(UserRepo)
    c.register(Notifier, EmailNotifier, Lifetime.SINGLETON)
    c.register(Clock)
    c.register(UserService)
    svc = c.resolve(UserService)
    assert isinstance(svc.notifier, EmailNotifier) and svc.notifier.send("hi") == "email:hi"
    assert svc.repo.db is c.resolve(Database)
    assert svc.clock.now() == 42
    assert svc.retries == 3  # unregistered int keeps its default


def test_factory_and_string_token_with_inject_mapping():
    c = Container()
    c.register_factory("retries", lambda resolve: 7, Lifetime.SINGLETON)
    c.register_factory(UserRepo, lambda resolve: UserRepo(resolve(Database)))
    c.register(Database, lifetime=Lifetime.SINGLETON)
    c.register(Notifier, EmailNotifier)
    c.register(Clock)
    c.register(UserService, inject={"retries": "retries"})
    svc = c.resolve(UserService)
    assert svc.retries == 7
    assert svc.repo.db is c.resolve(Database)


def test_circular_dependency_reports_full_path():
    c = Container()
    for cls in (CycleA, CycleB, CycleC):
        c.register(cls, lifetime=Lifetime.SINGLETON)
    try:
        c.resolve(CycleA)
        assert False, "cycle must raise"
    except CircularDependencyError as e:
        assert e.path == [CycleA, CycleB, CycleC, CycleA]
        assert "CycleA -> CycleB -> CycleC -> CycleA" in str(e)


def test_missing_registration_names_the_requirer():
    c = Container()
    c.register(UserRepo)
    try:
        c.resolve(UserRepo)
        assert False, "missing dependency must raise"
    except ResolutionError as e:
        assert not isinstance(e, CircularDependencyError)
        assert "Database" in str(e) and "UserRepo" in str(e)


def test_scoped_from_root_and_captive_dependency_rejected():
    c = Container()
    c.register(RequestContext, lifetime=Lifetime.SCOPED)
    c.register(Cache, lifetime=Lifetime.SINGLETON)
    try:
        c.resolve(RequestContext)
        assert False, "scoped from root must raise"
    except ResolutionError:
        pass
    try:
        c.create_scope().resolve(Cache)   # singleton would capture a scoped object
        assert False, "captive dependency must raise"
    except ResolutionError as e:
        assert "RequestContext" in str(e)


def test_container_disposes_in_reverse_order_and_is_idempotent():
    log = []
    c = Container()
    c.register_factory("a", lambda r: Res("a", log), Lifetime.SINGLETON)
    c.register_factory("b", lambda r: (r("a"), Res("b", log))[1], Lifetime.SINGLETON)
    c.resolve("b")
    c.dispose()
    c.dispose()
    assert log == ["b", "a"]
    try:
        c.resolve("a")
        assert False, "resolve after dispose must raise"
    except ResolutionError:
        pass


def test_scope_disposes_its_objects_but_not_singletons_or_instances():
    c = Container()
    c.register(Database, lifetime=Lifetime.SCOPED)
    c.register_instance(Clock, Clock())
    shared = Database()
    c.register_instance("shared_db", shared)
    with c.create_scope() as scope:
        db = scope.resolve(Database)
        assert scope.resolve(Clock) is c.resolve(Clock)
    assert db.closed
    c.dispose()
    assert not shared.closed  # caller-owned instance is never disposed
`,
      },
      java: `import java.lang.reflect.Constructor;
import java.util.*;
import java.util.function.Function;

public class Main {
    enum Lifetime { SINGLETON, SCOPED, TRANSIENT }

    static class ResolutionException extends RuntimeException {
        ResolutionException(String msg) { super(msg); }
    }

    static class CircularDependencyException extends ResolutionException {
        final List<Class<?>> path;
        CircularDependencyException(List<Class<?>> path) {
            super("Circular dependency: " + String.join(" -> ", path.stream().map(Class::getSimpleName).toList()));
            this.path = path;
        }
    }

    interface Resolver { <T> T resolve(Class<T> type); }

    record Registration<T>(Class<T> token, Lifetime lifetime, Class<? extends T> impl, Function<Resolver, T> factory) {}

    static class Container implements Resolver, AutoCloseable {
        private final Map<Class<?>, Registration<?>> registrations = new HashMap<>();
        private final Map<Class<?>, Object> singletons = new HashMap<>();
        private final Deque<AutoCloseable> owned = new ArrayDeque<>();

        synchronized <T> Container register(Class<T> token, Class<? extends T> impl, Lifetime lifetime) {
            registrations.put(token, new Registration<>(token, lifetime, impl, null));
            return this;
        }

        synchronized <T> Container registerFactory(Class<T> token, Function<Resolver, T> factory, Lifetime lifetime) {
            registrations.put(token, new Registration<>(token, lifetime, null, factory));
            return this;
        }

        public <T> T resolve(Class<T> type) {
            // TODO: resolve(type, scope = null, path = new ArrayList<>())
            //  1. if path contains type -> throw new CircularDependencyException(cycle)
            //  2. look up registration or throw ResolutionException("No registration for ... (required by ...)")
            //  3. SINGLETON: double-checked locking on singletons; SCOPED: require a scope; TRANSIENT: build
            //  4. build: factory.apply(resolver) or pick the public constructor and resolve each parameter type
            throw new UnsupportedOperationException("TODO");
        }

        Scope createScope() { return new Scope(this); }

        @Override public void close() {
            // TODO: close owned singletons in reverse creation order, idempotently
        }
    }

    static class Scope implements Resolver, AutoCloseable {
        private final Container root;
        private final Map<Class<?>, Object> instances = new HashMap<>();
        Scope(Container root) { this.root = root; }
        public <T> T resolve(Class<T> type) { throw new UnsupportedOperationException("TODO"); }
        @Override public void close() { /* TODO: close scoped + transient disposables in reverse order */ }
    }

    // Sample services to wire up
    static class Database {}
    static class UserRepo { final Database db; public UserRepo(Database db) { this.db = db; } }
    interface Notifier { String send(String msg); }
    static class EmailNotifier implements Notifier { public String send(String m) { return "email:" + m; } }

    public static void main(String[] args) {
        Container c = new Container()
            .register(Database.class, Database.class, Lifetime.SINGLETON)
            .register(UserRepo.class, UserRepo.class, Lifetime.SCOPED)
            .register(Notifier.class, EmailNotifier.class, Lifetime.SINGLETON);
        c.close();
        System.out.println("DI container skeleton ready: implement resolve, scopes and disposal");
    }
}
`,
      cpp: `#include <functional>
#include <iostream>
#include <memory>
#include <mutex>
#include <stdexcept>
#include <string>
#include <typeindex>
#include <unordered_map>
#include <vector>

enum class Lifetime { Singleton, Scoped, Transient };

struct ResolutionError : std::runtime_error {
    using std::runtime_error::runtime_error;
};

inline std::string joinPath(const std::vector<std::string>& path) {
    std::string out;
    for (size_t i = 0; i < path.size(); ++i) out += (i ? " -> " : "") + path[i];
    return out;
}

struct CircularDependencyError : ResolutionError {
    std::vector<std::string> path;
    explicit CircularDependencyError(std::vector<std::string> p)
        : ResolutionError("Circular dependency: " + joinPath(p)), path(std::move(p)) {}
};

class Container;
using Factory = std::function<std::shared_ptr<void>(Container&)>;

struct Registration {
    Lifetime lifetime;
    Factory factory;  // C++ has no runtime reflection: constructor injection is expressed in the factory
};

class Container {
    std::unordered_map<std::type_index, Registration> regs_;
    std::unordered_map<std::type_index, std::shared_ptr<void>> singletons_;
    std::vector<std::type_index> path_;  // current resolution path for cycle detection
    std::recursive_mutex mu_;

public:
    template <class T>
    Container& registerFactory(std::function<std::shared_ptr<T>(Container&)> f, Lifetime lt) {
        std::lock_guard<std::recursive_mutex> g(mu_);
        regs_[std::type_index(typeid(T))] = Registration{lt, [f](Container& c) { return std::static_pointer_cast<void>(f(c)); }};
        return *this;
    }

    template <class T>
    std::shared_ptr<T> resolve() {
        // TODO: cycle check against path_, lifetime caching (double-checked for singletons),
        //       scoped requires a Scope, reverse-order disposal via shared_ptr ownership lists
        throw ResolutionError("TODO: resolve " + std::string(typeid(T).name()));
    }
};

struct Database {};
struct UserRepo { std::shared_ptr<Database> db; };

int main() {
    Container c;
    c.registerFactory<Database>([](Container&) { return std::make_shared<Database>(); }, Lifetime::Singleton);
    c.registerFactory<UserRepo>([](Container& r) { return std::make_shared<UserRepo>(UserRepo{r.resolve<Database>()}); }, Lifetime::Transient);
    std::cout << "DI container skeleton ready: implement resolve, scopes and disposal" << std::endl;
}
`,
    },
    next: ["logging-framework", "notification-system"],
  },
  {
    slug: "file-downloader",
    title: "File Downloader Library",
    kind: 'LLD',
    difficulty: "Hard",
    tags: ["oop", "concurrency", "retry", "strategy-pattern", "state-machine", "networking"],
    companies: ["Facebook"],
    summary: "A library that downloads files in parallel chunks with HTTP range requests, retries with backoff, pause/resume, progress, checksums and cancellation.",
    statement: `Design a **file downloader library** that application teams embed in their apps (think of the download manager inside a mobile app, a browser, or a CLI like \`aria2\`). Callers hand it a URL and get back a download task they can observe and control.

The library must:

- Query the file's size and whether the server supports **HTTP range requests** (\`HEAD\`, \`Accept-Ranges: bytes\`), split the file into **chunks**, and fetch chunks **concurrently** with \`Range: bytes=start-end\` requests, up to a configurable **parallelism**. Servers without range support fall back to a single request.
- **Retry** transient failures (timeouts, connection resets, 5xx, 429, short reads) per chunk with **exponential backoff** and a cap; fail fast on permanent errors (404, 403).
- Support **pause / resume** (resume re-fetches only the chunks that are missing) and **cancellation** (stop, discard partial data).
- Report **progress** through callbacks (bytes done / total) that are safe to call from worker threads.
- Verify an optional **checksum** (SHA-256) of the completed file and fail the task on mismatch.

Design the public API, the classes, the download state machine, and how concurrency is handled. The network must sit behind an interface so the library is testable without real HTTP; time (sleep) and the thread pool must be injectable too. Out of scope: TLS details, authentication, a UI, peer-to-peer, and multi-machine coordination.`,
    functional: [
      "Probe size and range support, plan fixed-size chunks, and fetch each with an HTTP Range request",
      "Fetch chunks concurrently with configurable parallelism; fall back to one request when ranges are unsupported",
      "Retry transient errors per chunk with exponential backoff (base, factor, max delay, optional jitter) up to max attempts",
      "Fail fast without retry on permanent errors; treat a short read as retryable",
      "Pause and resume a task; resume fetches only missing chunks (also after a failure)",
      "Cancel a task: stop scheduling chunks and discard partial data",
      "Invoke progress callbacks with (downloaded_bytes, total_bytes) after each chunk",
      "Verify an optional SHA-256 checksum and fail with a clear error on mismatch",
    ],
    nonFunctional: [
      "Thread-safe task state and progress accounting under concurrent chunk workers",
      "Deterministic and testable: network, executor and sleep are injected (no real network in tests)",
      "Bounded memory: chunks are written at their offset into a sink, not concatenated in lists",
      "Resilient: a failed chunk does not lose the bytes of completed chunks",
      "Polite to servers: capped parallelism and backoff so retries do not create a thundering herd",
    ],
    clarifyingQuestions: [
      { q: "Is this a library or a service?", a: "A client-side library embedded in an app. One process, many concurrent downloads, each with many chunks." },
      { q: "What if the server does not support range requests?", a: "Fall back to a single request for the whole file. Pause then means restarting that request; mention it as a limitation." },
      { q: "Which errors are retryable?", a: "Timeouts, connection resets, 5xx, 429 and short reads are transient; 4xx like 404/403 are permanent and fail immediately." },
      { q: "Should resume survive an app restart?", a: "Design for it (persist chunk bitmap plus ETag), but the in-memory version is enough for the code." },
      { q: "How big are files and what chunk size?", a: "From kilobytes to many gigabytes. Default 1-8 MB chunks, configurable." },
      { q: "On which thread are progress callbacks invoked?", a: "On a worker thread; document it. A UI layer can marshal to its own thread." },
      { q: "What happens if the file changes on the server mid-download?", a: "Pin the version with ETag / If-Range; if it changes, restart. The checksum is the final guard." },
    ],
    hints: [
      "Split responsibilities: who talks to the network, who plans chunks, who schedules them, who retries, and who tracks task state.",
      "Put the network behind a RangeSource interface with head(url) -> (size, supports_ranges) and fetch(url, start, end) -> bytes. An HTTP implementation and an in-memory fake both implement it.",
      "A DownloadTask owns a list of Chunk(start, end, done) and a state machine: PENDING -> DOWNLOADING -> COMPLETED / PAUSED / FAILED / CANCELLED.",
      "Make retry a policy object: delay(attempt) = min(max_delay, base * factor ** (attempt - 1)). Inject sleep so tests can record delays instead of waiting.",
      "Inject the executor: a thread pool in production, a sequential executor in tests (and in environments without threads). Workers check pause/cancel flags before each chunk.",
      "Guard downloaded bytes, chunk flags and the buffer with one lock, but call progress callbacks outside the lock so a callback can call pause() or cancel() without deadlocking.",
    ],
    sections: [
      { title: "Requirements and scope", body: `Clarify first:

- **In scope**: range-based chunked download, parallelism, per-chunk retries with exponential backoff, pause/resume, cancel, progress callbacks, SHA-256 checksum, fallback when ranges are unsupported.
- **Out of scope**: auth, TLS, proxies, UI, bandwidth scheduling across apps, peer-to-peer.
- **Assumptions**: one process; the caller may run many tasks; callbacks run on worker threads; the server is HTTP/1.1 or HTTP/2 and honours \`Range\`; retries are bounded.

Key insight to say out loud: a download is **many small idempotent units** (byte ranges). Retry, resume and parallelism all become easy once the unit of work is a chunk whose result is written at a fixed offset.` },
      { title: "Entities and classes", body: `- \`Downloader\` - facade and factory: holds config (parallelism, chunk size, retry policy, executor, sleep) and creates tasks: \`download(url, sha256, on_progress) -> DownloadTask\`, \`fetch(url) -> bytes\`
- \`DownloadTask\` - one file: state, total, downloaded, chunks, buffer/sink, pause and cancel flags, lock. \`start()\` (also resumes), \`pause()\`, \`cancel()\`, \`result()\`
- \`Chunk\` - index, start, end (inclusive), done flag
- \`RangeSource\` (interface) - \`head(url) -> (size, supports_ranges)\`, \`fetch(url, start, end) -> bytes\`; \`HttpRangeSource\` in production, an in-memory fake in tests
- \`RetryPolicy\` - max attempts, base delay, factor, max delay, jitter; \`delay(attempt)\`
- \`Executor\` (interface) - \`map(fn, items)\`; \`ThreadExecutor(workers)\` and \`SequentialExecutor\`
- \`DownloadState\` (enum) - PENDING, DOWNLOADING, PAUSED, COMPLETED, FAILED, CANCELLED
- Errors: \`TransientError\` (retryable), \`PermanentError\`, \`DownloadError\`, \`ChecksumMismatchError(DownloadError)\`` },
      { title: "Class relationships", body: `- \`Downloader\` **creates 0..*** \`DownloadTask\` and injects its collaborators
- \`DownloadTask\` **has 0..*** \`Chunk\` (composition)
- \`DownloadTask\` **uses** \`RangeSource\`, \`RetryPolicy\`, \`Executor\`
- \`HttpRangeSource\` / fake **implement** \`RangeSource\`; \`ThreadExecutor\` / \`SequentialExecutor\` **implement** \`Executor\`
- \`DownloadTask\` **uses** \`DownloadState\`
- \`ChecksumMismatchError\` **extends** \`DownloadError\`

\`\`\`
Downloader --creates--> DownloadTask --has--> Chunk*
                          |  uses
         +----------------+----------------+
         v                v                v
    RangeSource      RetryPolicy        Executor
     ^      ^                          ^        ^
 HttpRange  FakeSource          ThreadExecutor  SequentialExecutor
\`\`\`` },
      { title: "State machine", body: `\`\`\`
PENDING --start--> DOWNLOADING --all chunks + checksum ok--> COMPLETED
                      |   ^
               pause  |   | start (resume)
                      v   |
                     PAUSED
DOWNLOADING --retries exhausted / permanent / checksum--> FAILED --start--> DOWNLOADING (missing chunks only)
any non-terminal --cancel--> CANCELLED (terminal, buffer discarded)
\`\`\`

- \`start()\` is the only entry point and doubles as resume; it returns the final state (COMPLETED, PAUSED, CANCELLED) or raises \`DownloadError\`.
- \`pause()\` only sets a flag; workers finish the chunk they are on and stop picking new ones. This gives clean chunk boundaries without killing sockets mid-write.
- On checksum mismatch every chunk is marked not done, because we cannot tell which chunk was corrupt.` },
      { title: "Download walkthrough", body: `\`download("https://cdn/x.bin", sha256=H)\` with 10 bytes, chunk size 4, parallelism 4:

1. \`head\` (through the retry wrapper) returns \`(10, True)\`; allocate a 10-byte buffer and plan chunks \`[0-3] [4-7] [8-9]\`.
2. The executor maps \`_run_chunk\` over the missing chunks.
3. Each worker: check pause/cancel flags -> \`fetch(url, start, end)\` -> validate length (short read = transient) -> under the lock copy bytes to \`buffer[start:end+1]\`, mark done, add to \`downloaded\` -> outside the lock call \`on_progress(downloaded, total)\`.
4. Chunk [4-7] times out twice: sleeps \`0.5\`, then \`1.0\`, succeeds on attempt 3. A 404 would have failed immediately.
5. After the map: cancelled -> CANCELLED; some chunks missing -> PAUSED; else compute SHA-256, compare with H -> COMPLETED or \`ChecksumMismatchError\`.

Real HTTP mapping: \`HEAD\` gives \`Content-Length\`, \`Accept-Ranges\`, \`ETag\`; chunks use \`Range: bytes=4-7\` and expect \`206 Partial Content\`; a \`200\` means the server ignored the range; send \`If-Range: <etag>\` so a changed file restarts instead of corrupting.` },
      { title: "Design patterns", body: `- **Facade** - \`Downloader\` hides planning, retries and threading behind \`download\`/\`fetch\`
- **Strategy** - \`RetryPolicy\` (exponential, constant, none), \`Executor\` (thread pool, sequential, async), \`RangeSource\` (HTTP, S3, file, fake)
- **Adapter** - \`HttpRangeSource\` adapts an HTTP client to the \`RangeSource\` interface
- **State** - explicit \`DownloadState\` machine governs which operations are legal
- **Observer** - progress callbacks (\`on_progress\`); extend to listeners for state changes
- **Command / Work unit** - each \`Chunk\` is an idempotent unit of work that can be retried or rescheduled
- **Factory** - \`Downloader.download\` builds a configured \`DownloadTask\`
- **Template method** - the retry wrapper is shared by \`head\` and chunk fetches` },
      { title: "SOLID principles", body: `- **S**: \`RangeSource\` does I/O, \`RetryPolicy\` computes delays, \`Executor\` schedules, \`DownloadTask\` coordinates state; checksum verification is one isolated step
- **O**: a new transport (S3, FTP) or a new backoff (decorrelated jitter) is a new class, no edits to \`DownloadTask\`
- **L**: the in-memory fake and the HTTP source are interchangeable; tests prove behaviour against the abstraction
- **I**: callers see only \`start/pause/cancel/result\` and a callback; transport authors implement two methods
- **D**: \`DownloadTask\` depends on abstractions (\`RangeSource\`, \`Executor\`, a \`sleep\` callable) injected via constructor, which is what makes it deterministic to test` },
      { title: "Retries and exponential backoff", body: `- \`delay(attempt) = min(max_delay, base * factor ** (attempt - 1))\`: with base 0.5 and factor 2 -> 0.5, 1, 2, 4, ... capped at \`max_delay\`.
- **Jitter** (\`delay + uniform(0, delay * jitter)\`, or "full jitter" \`uniform(0, delay)\`) prevents thousands of clients retrying in lockstep after an outage.
- Retries are **per chunk**, so one flaky range does not restart the whole file.
- Classify errors: transient (timeout, reset, 5xx, 429 - honour \`Retry-After\`) vs permanent (404, 403, 416). A **short read** is transient.
- Bound total work: max attempts per chunk; optionally a global retry budget or a circuit breaker per host so a dead server fails fast.
- Inject \`sleep\` so tests assert the exact delays (\`[0.1, 0.2]\`) without waiting.` },
      { title: "Concurrency considerations", body: `- Workers run on a **thread pool** of size = parallelism (I/O bound, so threads are fine; asyncio is the alternative).
- Shared mutable state: \`downloaded\`, chunk \`done\` flags, the buffer, \`state\`, flags. One \`Lock\` per task guards them; chunks write to **disjoint byte ranges** so contention is tiny.
- **Progress callbacks run outside the lock** - a callback that calls \`pause()\` would otherwise deadlock on a non-reentrant lock, and slow user code would serialize all workers.
- **Pause/cancel are cooperative flags** checked before each fetch; a cancelled task also ignores late results (checked under the lock before writing).
- A race between cancel and a finishing chunk is resolved under the lock: cancel wins, buffer is dropped, the late write is skipped.
- Tests and thread-less runtimes (e.g. Pyodide) inject \`SequentialExecutor\`, so the same code paths run deterministically.
- Many tasks at once: share one global executor or a semaphore per host to cap total connections (HTTP/2 multiplexing changes the math).` },
      { title: "Persistence and resume across restarts", body: `- Write chunks directly to a pre-allocated \`file.part\` at their offsets (\`pwrite\` / \`RandomAccessFile.seek\`), not to memory.
- Persist a small sidecar \`file.part.json\`: url, ETag, size, chunk size, done bitmap. Update it after each chunk (fsync for durability, or batch).
- On restart: re-\`HEAD\`, compare ETag/size; if equal, resume missing chunks; if not, restart.
- On completion: verify checksum, then **atomic rename** \`file.part -> file\` so readers never see a half file.
- Memory stays bounded at roughly parallelism x chunk size.` },
      { title: "Edge cases", body: `- Server ignores \`Range\` and returns 200 with the whole body -> detect, fall back to single stream
- Content length unknown (chunked transfer encoding) -> single stream, progress total unknown
- Zero-byte file -> complete immediately with empty content
- Last chunk shorter than chunk size; file size smaller than one chunk
- Short read / connection drops mid-chunk -> retry that chunk only
- File changes on server mid-download -> ETag/If-Range mismatch -> restart
- Pause during the final chunk, cancel after completion (no-op), start after cancel (error)
- Disk full while writing -> permanent failure, keep \`.part\` for later resume
- Checksum mismatch -> FAILED, all chunks reset` },
      { title: "Trade-offs", body: `- **Chunk size**: small chunks = finer resume and better load balancing but more requests and overhead; large chunks = fewer requests but costly retries. 1-8 MB is typical, or adapt to throughput.
- **Parallelism**: more connections speed up high-latency links but hurt fair sharing and may be throttled by servers or CDNs.
- **Threads vs asyncio**: threads are simple and fine for tens of connections; async scales to thousands of concurrent downloads with less memory.
- **In-memory buffer vs file sink**: memory is simplest and used here for tests; files are required for large downloads and restart-resume.
- **Whole-file checksum vs per-chunk hashes**: whole-file is what servers usually publish but forces a full re-download on mismatch; per-chunk hashes (like BitTorrent pieces) pinpoint the bad chunk.
- **Cooperative pause vs aborting sockets**: cooperative is simple and safe but may take up to one chunk duration to stop.` },
      { title: "API usage example", body: `\`\`\`python
dl = Downloader(HttpRangeSource(), parallelism=8, chunk_size=4 << 20,
                retry=RetryPolicy(max_attempts=5, base_delay=0.5, factor=2, max_delay=30, jitter=0.2))
task = dl.download(url, sha256=expected, on_progress=lambda done, total: print(done, total))
state = task.start()          # COMPLETED, PAUSED or CANCELLED; raises DownloadError on failure
task.pause(); task.start()    # resume: only missing chunks are fetched
data = task.result()
\`\`\`` },
    ],
    reference: {
      nodes: [
        { id: "downloader", kind: "class", label: "Downloader\n- source: RangeSource\n- parallelism: int\n- chunkSize: int\n- retry: RetryPolicy\n- executor: Executor\n+ download(url, sha256, onProgress): DownloadTask\n+ fetch(url): bytes" },
        { id: "task", kind: "class", label: "DownloadTask\n- state: DownloadState\n- total: int\n- downloaded: int\n- chunks: List<Chunk>\n- lock: Lock\n+ start(): DownloadState\n+ pause(): void\n+ cancel(): void\n+ result(): bytes" },
        { id: "chunk", kind: "class", label: "Chunk\n- index: int\n- start: int\n- end: int\n- done: bool" },
        { id: "source", kind: "interface", label: "RangeSource\n+ head(url): (size, supportsRanges)\n+ fetch(url, start, end): bytes" },
        { id: "http", kind: "class", label: "HttpRangeSource\n+ head(url): (size, supportsRanges)\n+ fetch(url, start, end): bytes" },
        { id: "retry", kind: "class", label: "RetryPolicy\n- maxAttempts: int\n- baseDelay: float\n- factor: float\n- maxDelay: float\n+ delay(attempt): float" },
        { id: "executor", kind: "interface", label: "Executor\n+ map(fn, items): List" },
        { id: "pool", kind: "class", label: "ThreadExecutor\n- workers: int\n+ map(fn, items): List" },
        { id: "seq", kind: "class", label: "SequentialExecutor\n+ map(fn, items): List" },
        { id: "state", kind: "enum", label: "DownloadState\nPENDING\nDOWNLOADING\nPAUSED\nCOMPLETED\nFAILED\nCANCELLED" },
      ],
      edges: [
        { from: "downloader", to: "task", label: "creates" },
        { from: "task", to: "chunk", label: "has 0..*" },
        { from: "task", to: "source", label: "uses" },
        { from: "task", to: "retry", label: "uses" },
        { from: "task", to: "executor", label: "uses" },
        { from: "task", to: "state", label: "uses" },
        { from: "http", to: "source", label: "implements" },
        { from: "pool", to: "executor", label: "implements" },
        { from: "seq", to: "executor", label: "implements" },
      ],
    },
    rubric: [
      { dimension: "Requirement coverage", keywords: ["range", "chunk", "parallelism", "retry", "pause", "resume", "progress", "checksum", "cancel"] },
      { dimension: "Class design", keywords: ["downloader", "downloadtask", "rangesource", "retrypolicy", "executor", "downloadstate", "enum"] },
      { dimension: "SOLID principles", keywords: ["single responsibility", "open/closed", "dependency inversion", "interface", "injected", "solid"] },
      { dimension: "Design patterns", keywords: ["strategy", "facade", "observer", "adapter", "state machine", "factory"] },
      { dimension: "Concurrency", keywords: ["thread pool", "lock", "race", "outside the lock", "deadlock", "cooperative", "thread"] },
      { dimension: "Trade-offs", keywords: ["trade-off", "chunk size", "exponential backoff", "jitter", "asyncio", "per-chunk"] },
      { dimension: "Communication", keywords: ["clarify", "assumption", "in scope", "out of scope", "walkthrough", "example"] },
    ],
    followUps: [
      "The server returns 200 with the full body instead of 206 for a range request. How does your library detect and handle it?",
      "The app is killed at 70%. Walk me through resuming after restart, including how you know the remote file did not change.",
      "Ten thousand clients retry at the same moment after a CDN outage. What in your retry policy prevents a thundering herd?",
      "Downloads are slow on a high-latency link but fast on Wi-Fi. How would you adapt chunk size and parallelism at runtime?",
      "A progress callback calls pause(). Why can this deadlock in a naive implementation, and how did you avoid it?",
      "How would you cap total connections across 50 concurrent tasks, and per host?",
      "The checksum fails. How would you avoid re-downloading the whole 5 GB file?",
      "How would you test pause, cancel and retry deterministically without a network or real threads?",
    ],
    code: {
      python: {
        starter: `from enum import Enum


class DownloadState(Enum):
    PENDING = "pending"
    DOWNLOADING = "downloading"
    PAUSED = "paused"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


class TransientError(Exception):
    """Retryable: timeout, connection reset, 5xx/429, short read."""


class PermanentError(Exception):
    """Not retryable: 404, 403, bad URL."""


class DownloadError(Exception):
    pass


class ChecksumMismatchError(DownloadError):
    pass


class RangeSource:
    """Network abstraction. HTTP: HEAD for metadata, GET with 'Range: bytes=start-end' for chunks."""

    def head(self, url):
        """Return (size_in_bytes, supports_ranges)."""
        raise NotImplementedError

    def fetch(self, url, start, end):
        """Return the bytes start..end inclusive."""
        raise NotImplementedError


class RetryPolicy:
    def __init__(self, max_attempts=3, base_delay=0.5, factor=2.0, max_delay=30.0, jitter=0.0):
        raise NotImplementedError

    def delay(self, attempt):
        """Delay after failed attempt number 'attempt' (1-based): min(max_delay, base * factor ** (attempt - 1))."""
        raise NotImplementedError


class SequentialExecutor:
    """Runs jobs inline: deterministic, and works where threads are unavailable."""

    def map(self, fn, items):
        raise NotImplementedError


class ThreadExecutor:
    def __init__(self, workers):
        raise NotImplementedError

    def map(self, fn, items):
        raise NotImplementedError


class DownloadTask:
    """state, total, downloaded and chunks are readable attributes."""

    def start(self):
        """Fetch every missing chunk. Return COMPLETED, PAUSED or CANCELLED; raise DownloadError
        (ChecksumMismatchError on bad sha256) and set FAILED on failure. Calling again resumes.
        Retries TransientError (and short reads) with RetryPolicy delays passed to sleep;
        PermanentError is not retried. Starting a cancelled task raises DownloadError."""
        raise NotImplementedError

    def pause(self):
        raise NotImplementedError

    def cancel(self):
        raise NotImplementedError

    def result(self):
        """Downloaded bytes; DownloadError unless COMPLETED."""
        raise NotImplementedError


class Downloader:
    def __init__(self, source, parallelism=4, chunk_size=1 << 20, retry=None, executor=None, sleep=None):
        """ValueError if parallelism or chunk_size < 1. executor defaults to ThreadExecutor(parallelism)."""
        raise NotImplementedError

    def download(self, url, sha256=None, on_progress=None):
        """Return a not-yet-started DownloadTask. on_progress(downloaded, total) after each chunk.
        Chunks are [0, chunk_size - 1], [chunk_size, ...]; one chunk if ranges are unsupported."""
        raise NotImplementedError

    def fetch(self, url, sha256=None):
        raise NotImplementedError
`,
        solution: `import hashlib
import random
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from enum import Enum


class DownloadState(Enum):
    PENDING = "pending"
    DOWNLOADING = "downloading"
    PAUSED = "paused"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


class TransientError(Exception):
    """Retryable: timeout, connection reset, 5xx/429, short read."""


class PermanentError(Exception):
    """Not retryable: 404, 403, bad URL."""


class DownloadError(Exception):
    pass


class ChecksumMismatchError(DownloadError):
    pass


class RangeSource:
    """Network abstraction. HTTP: HEAD for metadata, GET with 'Range: bytes=start-end' for chunks."""

    def head(self, url):
        raise NotImplementedError

    def fetch(self, url, start, end):
        raise NotImplementedError


class RetryPolicy:
    def __init__(self, max_attempts=3, base_delay=0.5, factor=2.0, max_delay=30.0, jitter=0.0):
        if max_attempts < 1:
            raise ValueError("max_attempts must be >= 1")
        self.max_attempts = max_attempts
        self.base_delay = base_delay
        self.factor = factor
        self.max_delay = max_delay
        self.jitter = jitter

    def delay(self, attempt):
        d = min(self.max_delay, self.base_delay * self.factor ** (attempt - 1))
        return d + random.uniform(0, d * self.jitter) if self.jitter else d


class SequentialExecutor:
    def map(self, fn, items):
        return [fn(x) for x in items]


class ThreadExecutor:
    def __init__(self, workers):
        self.workers = workers

    def map(self, fn, items):
        with ThreadPoolExecutor(max_workers=self.workers) as pool:
            return list(pool.map(fn, items))


class Chunk:
    def __init__(self, index, start, end):
        self.index, self.start, self.end = index, start, end   # end is inclusive, like HTTP Range
        self.done = False

    @property
    def length(self):
        return self.end - self.start + 1


class DownloadTask:
    def __init__(self, url, source, chunk_size, executor, retry, sleep, on_progress=None, sha256=None):
        self.url = url
        self.source = source
        self.chunk_size = chunk_size
        self.executor = executor
        self.retry = retry
        self.sleep = sleep
        self.on_progress = on_progress
        self.sha256 = sha256.lower() if sha256 else None
        self.state = DownloadState.PENDING
        self.total = None
        self.downloaded = 0
        self.chunks = []
        self._buffer = None
        self._paused = False
        self._cancelled = False
        self._lock = threading.Lock()

    def start(self):
        with self._lock:
            if self.state is DownloadState.CANCELLED:
                raise DownloadError("download was cancelled")
            if self.state is DownloadState.COMPLETED:
                return self.state
            self._paused = False
            self.state = DownloadState.DOWNLOADING
        try:
            if self.total is None:
                self._plan()
            self.executor.map(self._run_chunk, [c for c in self.chunks if not c.done])
        except DownloadError:
            with self._lock:
                if not self._cancelled:
                    self.state = DownloadState.FAILED
            raise
        with self._lock:
            if self._cancelled:
                return self.state
            if not all(c.done for c in self.chunks):
                self.state = DownloadState.PAUSED
                return self.state
            if self.sha256 and hashlib.sha256(self._buffer).hexdigest() != self.sha256:
                for c in self.chunks:      # cannot tell which chunk is bad: refetch all on next start
                    c.done = False
                self.downloaded = 0
                self.state = DownloadState.FAILED
                raise ChecksumMismatchError(f"sha256 mismatch for {self.url}")
            self.state = DownloadState.COMPLETED
            return self.state

    def pause(self):
        with self._lock:
            if self.state is DownloadState.DOWNLOADING:
                self._paused = True

    def cancel(self):
        with self._lock:
            if self.state is DownloadState.COMPLETED:
                return
            self._cancelled = True
            self.state = DownloadState.CANCELLED
            self._buffer = None
            self.downloaded = 0

    def result(self):
        with self._lock:
            if self.state is not DownloadState.COMPLETED:
                raise DownloadError(f"download is {self.state.value}")
            return bytes(self._buffer)

    def _plan(self):
        size, ranges = self._with_retry("HEAD", lambda: self.source.head(self.url))
        step = self.chunk_size if ranges else max(size, 1)
        with self._lock:
            self.total = size
            self._buffer = bytearray(size)
            self.chunks = [Chunk(i, s, min(s + step, size) - 1) for i, s in enumerate(range(0, size, step))]

    def _with_retry(self, what, fn):
        attempt = 0
        while True:
            attempt += 1
            try:
                return fn()
            except TransientError as e:
                if attempt >= self.retry.max_attempts:
                    raise DownloadError(f"{what} failed after {attempt} attempts: {e}") from e
                self.sleep(self.retry.delay(attempt))
            except PermanentError as e:
                raise DownloadError(f"{what} failed: {e}") from e

    def _run_chunk(self, c):
        if self._cancelled or self._paused:   # cooperative: stop at chunk boundaries
            return

        def get():
            data = self.source.fetch(self.url, c.start, c.end)
            if len(data) != c.length:
                raise TransientError(f"short read {len(data)}/{c.length}")
            return data

        data = self._with_retry(f"chunk {c.index} [{c.start}-{c.end}]", get)
        with self._lock:
            if self._cancelled:
                return
            self._buffer[c.start:c.end + 1] = data
            c.done = True
            self.downloaded += c.length
            done, total = self.downloaded, self.total
        if self.on_progress:   # outside the lock: the callback may call pause() or cancel()
            self.on_progress(done, total)


class Downloader:
    def __init__(self, source, parallelism=4, chunk_size=1 << 20, retry=None, executor=None, sleep=None):
        if parallelism < 1 or chunk_size < 1:
            raise ValueError("parallelism and chunk_size must be >= 1")
        self.source = source
        self.chunk_size = chunk_size
        self.retry = retry or RetryPolicy()
        self.executor = executor or ThreadExecutor(parallelism)
        self.sleep = sleep or time.sleep

    def download(self, url, sha256=None, on_progress=None):
        return DownloadTask(url, self.source, self.chunk_size, self.executor, self.retry, self.sleep, on_progress, sha256)

    def fetch(self, url, sha256=None):
        task = self.download(url, sha256)
        task.start()
        return task.result()
`,
        tests: `import hashlib


class FakeSource(RangeSource):
    """In-memory server. failures/short map a chunk start offset to how many times it misbehaves first."""

    def __init__(self, data, ranges=True, failures=None, short=None, permanent=False):
        self.data = data
        self.ranges = ranges
        self.failures = dict(failures or {})
        self.short = dict(short or {})
        self.permanent = permanent
        self.calls = []

    def head(self, url):
        return len(self.data), self.ranges

    def fetch(self, url, start, end):
        self.calls.append((start, end))
        if self.permanent:
            raise PermanentError("404 Not Found")
        if self.failures.get(start, 0) > 0:
            self.failures[start] -= 1
            raise TransientError("timeout")
        if self.short.get(start, 0) > 0:
            self.short[start] -= 1
            return self.data[start:end]   # one byte short
        return self.data[start:end + 1]


DATA = bytes(range(10))


def make(src, chunk_size=4, max_attempts=3):
    sleeps = []
    d = Downloader(src, parallelism=2, chunk_size=chunk_size, executor=SequentialExecutor(),
                   sleep=sleeps.append, retry=RetryPolicy(max_attempts=max_attempts, base_delay=0.1, factor=2))
    return d, sleeps


def test_chunked_range_requests():
    src = FakeSource(DATA)
    d, sleeps = make(src)
    assert d.fetch("u") == DATA
    assert src.calls == [(0, 3), (4, 7), (8, 9)]
    assert sleeps == []


def test_retries_with_exponential_backoff():
    src = FakeSource(DATA, failures={4: 2})
    d, sleeps = make(src)
    t = d.download("u")
    assert t.start() is DownloadState.COMPLETED
    assert t.result() == DATA
    assert sleeps == [0.1, 0.2]
    assert src.calls.count((4, 7)) == 3


def test_backoff_is_capped():
    p = RetryPolicy(max_attempts=5, base_delay=1, factor=2, max_delay=3)
    assert [p.delay(a) for a in (1, 2, 3, 4)] == [1, 2, 3, 3]


def test_gives_up_after_max_attempts_and_resume_refetches_only_missing():
    src = FakeSource(DATA, failures={4: 3})
    d, sleeps = make(src)
    t = d.download("u")
    try:
        t.start()
        assert False, "must fail after 3 attempts"
    except DownloadError:
        pass
    assert t.state is DownloadState.FAILED and len(sleeps) == 2
    src.calls.clear()
    assert t.start() is DownloadState.COMPLETED   # server recovered
    assert (0, 3) not in src.calls and t.result() == DATA


def test_permanent_error_not_retried():
    src = FakeSource(DATA, permanent=True)
    d, sleeps = make(src)
    try:
        d.fetch("u")
        assert False, "404 must fail"
    except DownloadError:
        pass
    assert sleeps == [] and len(src.calls) == 1


def test_short_read_is_retried():
    src = FakeSource(DATA, short={8: 1})
    d, sleeps = make(src)
    assert d.fetch("u") == DATA
    assert sleeps == [0.1]


def test_progress_reports_monotonic_bytes():
    seen = []
    d, _ = make(FakeSource(DATA))
    t = d.download("u", on_progress=lambda done, total: seen.append((done, total)))
    t.start()
    assert seen == [(4, 10), (8, 10), (10, 10)]


def test_pause_and_resume_fetch_only_missing_chunks():
    src = FakeSource(DATA)
    d, _ = make(src)
    box = {}

    def on_progress(done, total):
        if done == 4:
            box["t"].pause()

    t = d.download("u", on_progress=on_progress)
    box["t"] = t
    assert t.start() is DownloadState.PAUSED
    assert src.calls == [(0, 3)] and t.downloaded == 4
    assert t.start() is DownloadState.COMPLETED
    assert src.calls == [(0, 3), (4, 7), (8, 9)]
    assert t.result() == DATA


def test_cancel_stops_and_discards():
    src = FakeSource(DATA)
    d, _ = make(src)
    box = {}
    t = d.download("u", on_progress=lambda done, total: box["t"].cancel())
    box["t"] = t
    assert t.start() is DownloadState.CANCELLED
    assert src.calls == [(0, 3)] and t.downloaded == 0
    for op in (t.result, t.start):
        try:
            op()
            assert False, "cancelled task cannot be read or restarted"
        except DownloadError:
            pass


def test_checksum_verified():
    good = hashlib.sha256(DATA).hexdigest()
    d, _ = make(FakeSource(DATA))
    assert d.fetch("u", sha256=good.upper()) == DATA
    t = d.download("u", sha256="0" * 64)
    try:
        t.start()
        assert False, "bad checksum must fail"
    except ChecksumMismatchError:
        pass
    assert t.state is DownloadState.FAILED


def test_no_range_support_uses_single_request():
    src = FakeSource(DATA, ranges=False)
    d, _ = make(src)
    assert d.fetch("u") == DATA
    assert src.calls == [(0, 9)]


def test_empty_file_and_config_validation():
    src = FakeSource(b"")
    d, _ = make(src)
    assert d.fetch("u") == b"" and src.calls == []
    try:
        Downloader(src, parallelism=0, executor=SequentialExecutor())
        assert False, "parallelism 0 must be rejected"
    except ValueError:
        pass
`,
      },
      java: `import java.util.*;
import java.util.concurrent.*;
import java.util.function.BiConsumer;

public class Main {
    enum DownloadState { PENDING, DOWNLOADING, PAUSED, COMPLETED, FAILED, CANCELLED }

    static class TransientException extends Exception { TransientException(String m) { super(m); } }
    static class PermanentException extends Exception { PermanentException(String m) { super(m); } }
    static class DownloadException extends RuntimeException { DownloadException(String m) { super(m); } }

    record Head(long size, boolean supportsRanges) {}

    /** Network abstraction: HEAD for metadata, GET with "Range: bytes=start-end" for chunks. */
    interface RangeSource {
        Head head(String url) throws TransientException, PermanentException;
        byte[] fetch(String url, long start, long endInclusive) throws TransientException, PermanentException;
    }

    record RetryPolicy(int maxAttempts, double baseDelay, double factor, double maxDelay) {
        double delay(int attempt) { return Math.min(maxDelay, baseDelay * Math.pow(factor, attempt - 1)); }
    }

    static final class Chunk {
        final int index; final long start, end; volatile boolean done;
        Chunk(int index, long start, long end) { this.index = index; this.start = start; this.end = end; }
    }

    static class DownloadTask {
        private final Object lock = new Object();
        private volatile boolean paused, cancelled;
        private DownloadState state = DownloadState.PENDING;
        private final List<Chunk> chunks = new ArrayList<>();
        private long total = -1, downloaded = 0;

        DownloadState start() {
            // TODO: plan chunks via head(), submit missing chunks to the executor,
            //       retry TransientException with RetryPolicy.delay, verify SHA-256, set the final state
            throw new UnsupportedOperationException("TODO");
        }
        void pause() { paused = true; }
        void cancel() { cancelled = true; }
        DownloadState state() { synchronized (lock) { return state; } }
    }

    static class Downloader {
        private final RangeSource source;
        private final ExecutorService pool;
        private final int chunkSize;
        private final RetryPolicy retry;

        Downloader(RangeSource source, int parallelism, int chunkSize, RetryPolicy retry) {
            if (parallelism < 1 || chunkSize < 1) throw new IllegalArgumentException("parallelism and chunkSize must be >= 1");
            this.source = source; this.chunkSize = chunkSize; this.retry = retry;
            this.pool = Executors.newFixedThreadPool(parallelism);
        }

        DownloadTask download(String url, String sha256, BiConsumer<Long, Long> onProgress) {
            return new DownloadTask(); // TODO: wire url, source, pool, retry, callback
        }

        void shutdown() { pool.shutdown(); }
    }

    public static void main(String[] args) {
        byte[] data = new byte[10];
        RangeSource fake = new RangeSource() {
            public Head head(String url) { return new Head(data.length, true); }
            public byte[] fetch(String url, long s, long e) { return Arrays.copyOfRange(data, (int) s, (int) e + 1); }
        };
        RetryPolicy retry = new RetryPolicy(3, 0.1, 2, 5);
        Downloader d = new Downloader(fake, 4, 4, retry);
        DownloadTask t = d.download("mem://file", null, (done, total) -> System.out.println(done + "/" + total));
        System.out.println("backoff: " + retry.delay(1) + ", " + retry.delay(2) + ", " + retry.delay(3) + " state=" + t.state());
        d.shutdown();
        System.out.println("Downloader skeleton ready: implement DownloadTask.start with chunks, retries, pause/resume");
    }
}
`,
      cpp: `#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <functional>
#include <iostream>
#include <mutex>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

enum class DownloadState { Pending, Downloading, Paused, Completed, Failed, Cancelled };

struct TransientError : std::runtime_error { using std::runtime_error::runtime_error; };
struct PermanentError : std::runtime_error { using std::runtime_error::runtime_error; };
struct DownloadError : std::runtime_error { using std::runtime_error::runtime_error; };

// Network abstraction: HEAD for metadata, GET with "Range: bytes=start-end" for chunks.
class RangeSource {
public:
    virtual ~RangeSource() = default;
    virtual std::pair<int64_t, bool> head(const std::string& url) = 0;  // size, supportsRanges
    virtual std::vector<uint8_t> fetch(const std::string& url, int64_t start, int64_t endInclusive) = 0;
};

struct RetryPolicy {
    int maxAttempts = 3;
    double baseDelay = 0.5, factor = 2.0, maxDelay = 30.0;
    double delay(int attempt) const { return std::min(maxDelay, baseDelay * std::pow(factor, attempt - 1)); }
};

struct Chunk { int index; int64_t start, end; bool done = false; };

class DownloadTask {
    std::mutex mu_;
    std::atomic<bool> paused_{false}, cancelled_{false};
    DownloadState state_ = DownloadState::Pending;
    std::vector<Chunk> chunks_;
public:
    using Progress = std::function<void(int64_t, int64_t)>;
    DownloadState start() {
        // TODO: plan chunks from head(), run missing chunks on a thread pool of size parallelism,
        //       retry TransientError with RetryPolicy::delay, verify checksum, set final state
        throw DownloadError("TODO");
    }
    void pause() { paused_ = true; }
    void cancel() { cancelled_ = true; }
    DownloadState state() { std::lock_guard<std::mutex> g(mu_); return state_; }
};

class MemorySource : public RangeSource {
    std::vector<uint8_t> data_;
public:
    explicit MemorySource(std::vector<uint8_t> d) : data_(std::move(d)) {}
    std::pair<int64_t, bool> head(const std::string&) override { return {static_cast<int64_t>(data_.size()), true}; }
    std::vector<uint8_t> fetch(const std::string&, int64_t s, int64_t e) override {
        return std::vector<uint8_t>(data_.begin() + s, data_.begin() + e + 1);
    }
};

int main() {
    MemorySource src(std::vector<uint8_t>(10, 7));
    RetryPolicy retry{3, 0.1, 2.0, 5.0};
    DownloadTask task;
    std::cout << "size=" << src.head("mem://file").first << " backoff=" << retry.delay(1) << "," << retry.delay(2)
              << " pending=" << (task.state() == DownloadState::Pending) << std::endl;
    std::cout << "Downloader skeleton ready: implement DownloadTask::start" << std::endl;
}
`,
    },
    next: ["rate-limiter", "notification-system"],
  },
];
