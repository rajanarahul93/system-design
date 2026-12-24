import type { ChapterSource } from '../types';

// Markdown code fence, kept out of the template literals so they need no escaping.
const F = '```';

export const lldChapters: ChapterSource[] = [
  {
    slug: 'machine-coding-approach',
    title: 'How to Approach a Machine-Coding Round',
    subtitle: 'A minute-by-minute plan for turning a vague prompt into working, extensible code.',
    level: 'L1',
    body: `## What makes this round different

A machine-coding round gives you a problem statement ("build a parking lot", "build a rate limiter") and 60 to 90 minutes to produce code that compiles, runs and can be demonstrated. Unlike a whiteboard LLD discussion, nobody grades your diagram. They grade the code you leave behind: does it work, is it organised so that the next requirement slots in cleanly, and could a teammate read it without you in the room.

The biggest risk is not a hard algorithm. It is running out of time with half a design and nothing that runs. Everything below is about avoiding that.

## A 90-minute timeline

Treat the clock as a hard constraint and plan against it:

- **0 to 10 minutes: clarify.** Read the prompt twice, list the must-have features and agree on what is out of scope.
- **10 to 20 minutes: model.** Name the entities, write the interfaces and method signatures. No bodies yet.
- **20 to 55 minutes: happy path.** Implement the smallest end-to-end flow and run it from a main function or a tiny driver.
- **55 to 75 minutes: extensions.** Add the second and third features, edge cases and validation.
- **75 to 90 minutes: harden and demo.** A few tests, clean up names, and rehearse the walkthrough.

For a 60-minute round, compress each phase proportionally but never skip the clarify and model phases. Ten minutes spent there saves thirty later.

## Clarify scope quickly

Ask questions that change the design, not questions that only change constants. "How many floors?" rarely matters; "Can a large vehicle take two adjacent spots?" changes your spot model. Good scope questions are about:

- **Actors:** who calls the system (user, admin, another service)?
- **Core operations:** which three or four commands must work in the demo?
- **Rules:** pricing, limits, priorities, what happens when something is full.
- **Non-goals:** persistence, UI, networking, concurrency. Say explicitly "I will keep state in memory unless you want otherwise."

Write the agreed list at the top of your file as a comment. It becomes your checklist.

## Find entities from nouns and verbs

Underline nouns and verbs in the prompt. Nouns that carry state and rules become classes ("Spot", "Ticket", "Bucket"). Nouns that are just values become fields or enums ("vehicle type", "status"). Verbs become methods on the class that owns the data the verb changes: "park" belongs to the lot because the lot knows which spots are free.

Watch for verbs that have several interchangeable implementations ("charge", "pick a spot", "throttle"). Those are your extension points. Put an interface there now, even if you only write one implementation today.

## Interfaces before implementations

Write the public surface first:

${F}python
from abc import ABC, abstractmethod


class RateLimiter(ABC):
    @abstractmethod
    def allow(self, key: str) -> bool:
        """Return True if the request identified by key may proceed now."""
${F}

This forces you to decide names, inputs and return types while the whole problem is still in your head. It also gives the interviewer something concrete to react to before you invest forty minutes in an approach they would have steered away from.

## Happy path end to end, then extensions

Implement one complete vertical slice before broadening. For a parking lot that means: create a lot, park one car, get a ticket, unpark, get a fee. It is far better to have one flow working perfectly than five flows each eighty percent done. Once the slice runs, every later feature is an increment on working code, and you always have something to demo.

Add extensions in order of how much they exercise your design. A second pricing strategy is a great extension because it proves your seam works. Fancy logging is a poor one.

## What evaluators score

Most companies use a rubric close to this:

### Correctness
The demo runs, the agreed features behave as specified, and obvious edge cases (empty, full, unknown id) are handled with clear errors rather than crashes.

### Modularity
Each class has one reason to change. Business rules are not buried in the driver or in print statements.

### Extensibility
A new variant (another limiter algorithm, another vehicle type) is added by writing a new class, not by editing a chain of if statements.

### Readability
Intent-revealing names, short methods, consistent style. The interviewer should be able to navigate your code without asking.

### Tests
Not full coverage, but a handful of checks on the core rules. They show you verify your own work.

## Worked example: a tiny rate limiter

Prompt: "Limit each user to N requests per time window. Make it easy to add other algorithms."

Nouns: user (a key), request, window, limit. Verbs: allow. The algorithm varies, so RateLimiter is an interface. Time is an input we must control in tests, so the clock is injected.

${F}python
import time
from abc import ABC, abstractmethod


class Clock(ABC):
    @abstractmethod
    def now(self) -> float: ...


class SystemClock(Clock):
    def now(self) -> float:
        return time.monotonic()


class FakeClock(Clock):
    def __init__(self, t: float = 0.0):
        self.t = t

    def now(self) -> float:
        return self.t


class RateLimiter(ABC):
    @abstractmethod
    def allow(self, key: str) -> bool: ...


class FixedWindowLimiter(RateLimiter):
    def __init__(self, limit: int, window_s: float, clock: Clock):
        if limit <= 0 or window_s <= 0:
            raise ValueError("limit and window must be positive")
        self.limit, self.window_s, self.clock = limit, window_s, clock
        self._state: dict[str, tuple[int, int]] = {}  # key -> (window index, count)

    def allow(self, key: str) -> bool:
        window = int(self.clock.now() // self.window_s)
        current, count = self._state.get(key, (window, 0))
        if current != window:
            count = 0
        if count >= self.limit:
            return False
        self._state[key] = (window, count + 1)
        return True


class TokenBucketLimiter(RateLimiter):
    def __init__(self, capacity: int, refill_per_s: float, clock: Clock):
        self.capacity, self.rate, self.clock = capacity, refill_per_s, clock
        self._buckets: dict[str, tuple[float, float]] = {}  # key -> (tokens, last seen)

    def allow(self, key: str) -> bool:
        now = self.clock.now()
        tokens, last = self._buckets.get(key, (float(self.capacity), now))
        tokens = min(self.capacity, tokens + (now - last) * self.rate)
        allowed = tokens >= 1
        self._buckets[key] = (tokens - 1 if allowed else tokens, now)
        return allowed


LIMITERS = {"fixed": FixedWindowLimiter, "token": TokenBucketLimiter}


def make_limiter(kind: str, clock: Clock, **config) -> RateLimiter:
    if kind not in LIMITERS:
        raise ValueError(f"unknown limiter {kind}")
    return LIMITERS[kind](clock=clock, **config)


# Smallest useful checks
clock = FakeClock()
fixed = make_limiter("fixed", clock, limit=2, window_s=10)
assert [fixed.allow("u1") for _ in range(3)] == [True, True, False]
assert fixed.allow("u2")            # keys are independent
clock.t = 10
assert fixed.allow("u1")            # new window resets the count

clock = FakeClock()
bucket = make_limiter("token", clock, capacity=1, refill_per_s=0.5)
assert bucket.allow("u1") and not bucket.allow("u1")
clock.t = 2                         # 2 s * 0.5 tokens/s = 1 token back
assert bucket.allow("u1")
print("rate limiter checks passed")
${F}

Notice the order of work. The interface and the fixed-window version are the happy path. The token bucket is the extension, and it is added without touching FixedWindowLimiter or any caller: only the LIMITERS registry gains a line. That is exactly the story you want to tell the evaluator.

### Talking through extensions you did not build
If time runs out, describe the next step precisely: "For multiple threads I would put a lock per key around the read-modify-write in allow. For a distributed limiter I would move the state into Redis and use an atomic increment with expiry." Naming the seam where the change goes is worth almost as much as writing it.

## Common mistakes

- **Coding before clarifying.** You build the wrong thing beautifully.
- **Designing ten classes and implementing none.** Breadth without a running slice scores poorly on correctness.
- **God class.** One Manager class with every method and a dozen dictionaries. Split by ownership of data.
- **Hard-coded time, randomness or I/O.** Code that calls the real clock directly cannot be tested deterministically.
- **Long if/elif chains on a type field.** Each new variant means editing old code; use polymorphism or a registry.
- **Silent failure.** Returning None for "spot not found" without a clear error makes the demo confusing.
- **No driver.** If the interviewer cannot see it run, they assume it does not.

## In the interview

Narrate as you go: "I am writing the interface first so we agree on the shape." Keep a visible checklist of agreed features and tick them off. Run the code at every milestone, not only at the end. When you finish the happy path, say so explicitly and ask which extension they care about most; it shows prioritisation and lets them steer you toward what they are scoring. In the last five minutes, stop adding features and walk through the code top-down: entities, the main flow, the extension seams, and the tests that prove the core rules.`,
    quiz: [
      { q: "You have 90 minutes. When should you have a runnable end-to-end flow?", options: ["Only at the very end, after every feature is written", "Before writing any interfaces", "Roughly halfway through, before starting extensions", "It is optional if the design is good"], answer: 2, explain: "Build one complete vertical slice by about the midpoint. Every later feature is then an increment on working code, and you always have something to demo." },
      { q: "Which part of a rate limiter prompt most clearly deserves an interface?", options: ["The varying throttling algorithm", "The user id string", "The print statement in the driver", "The request count integer"], answer: 0, explain: "Verbs with several interchangeable implementations are extension points. The algorithm varies, so it sits behind RateLimiter." },
      { q: "Why inject a Clock instead of calling time.monotonic() inside allow()?", options: ["It makes the code run faster", "Python forbids calling time functions inside methods", "It removes the need for any tests", "Tests can control time and check window and refill behaviour deterministically"], answer: 3, explain: "With a FakeClock the test sets the time directly, so window resets and token refills are checked without sleeping or flakiness." },
    ],
    diagram: {
      nodes: [
        { id: 'factory', label: 'make_limiter\n+ make(kind, clock, cfg)', kind: 'class' },
        { id: 'limiter', label: 'RateLimiter\n+ allow(key): bool', kind: 'interface' },
        { id: 'fixed', label: 'FixedWindowLimiter\n- limit: int\n- window_s: float\n+ allow(key): bool', kind: 'class' },
        { id: 'bucket', label: 'TokenBucketLimiter\n- capacity: int\n- rate: float\n+ allow(key): bool', kind: 'class' },
        { id: 'clock', label: 'Clock\n+ now(): float', kind: 'interface' },
        { id: 'sys', label: 'SystemClock\n+ now(): float', kind: 'class' },
        { id: 'fake', label: 'FakeClock\n- t: float\n+ now(): float', kind: 'class' },
      ],
      edges: [
        { from: 'factory', to: 'limiter', label: 'creates' },
        { from: 'fixed', to: 'limiter', label: 'implements' },
        { from: 'bucket', to: 'limiter', label: 'implements' },
        { from: 'fixed', to: 'clock', label: 'uses' },
        { from: 'bucket', to: 'clock', label: 'uses' },
        { from: 'sys', to: 'clock', label: 'implements' },
        { from: 'fake', to: 'clock', label: 'implements' },
      ],
    },
    practice: ['rate-limiter', 'parking-lot', 'snake-ladder'],
  },
  {
    slug: 'concurrency-for-lld',
    title: 'Concurrency in LLD',
    subtitle: 'Protecting invariants when two requests race for the same spot, seat or balance.',
    level: 'L2',
    body: `## Why concurrency shows up in LLD

Almost every LLD problem has a scarce resource: the last parking spot, seat 14C, the final unit of stock, a wallet balance. The moment two requests can arrive at once, a design that is correct on a single thread can hand the same resource to two people. Interviewers ask "what happens if two users do this at the same time?" precisely to see whether you can find and protect the invariant.

## Races and invariants

An **invariant** is a rule that must always hold: "a seat has at most one holder", "free spots never goes below zero". A **race condition** happens when the outcome depends on the timing of threads. The classic shape is **check-then-act**: read some state, decide, then write. If another thread changes the state between the read and the write, the decision is stale.

Here are two cars arriving for the last spot:

${F}python
import threading
import time


class ParkingLot:
    def __init__(self, spots: int):
        self.free = spots
        self.tickets: list[str] = []
        self._lock = threading.Lock()

    def park_unsafe(self, car: str) -> bool:
        if self.free > 0:          # check
            time.sleep(0.01)       # widen the gap so the race is visible
            self.free -= 1         # act on a stale check
            self.tickets.append(car)
            return True
        return False

    def park(self, car: str) -> bool:
        with self._lock:           # check and act become one atomic step
            if self.free == 0:
                return False
            self.free -= 1
            self.tickets.append(car)
            return True


def race(method: str) -> ParkingLot:
    lot = ParkingLot(spots=1)
    cars = [threading.Thread(target=getattr(lot, method), args=(f"car-{i}",)) for i in range(2)]
    for t in cars:
        t.start()
    for t in cars:
        t.join()
    return lot


unsafe = race("park_unsafe")
print("unsafe:", unsafe.free, unsafe.tickets)   # typically -1 with two tickets
safe = race("park")
assert safe.free == 0 and len(safe.tickets) == 1
print("safe:", safe.free, safe.tickets)
${F}

The fix is not "add a lock somewhere". It is "make the check and the act happen under the same lock". A lock around only the decrement would still let both threads pass the check.

## Locks versus atomic operations

A **lock** (mutex) gives one thread exclusive access to a critical section. It is general but has costs: threads wait, and misuse causes deadlocks. An **atomic operation** performs a read-modify-write as one indivisible step in hardware or in the data store: an atomic counter increment, a ConcurrentHashMap putIfAbsent, a Redis SETNX, or a SQL UPDATE with a WHERE clause. When a single atomic primitive expresses your invariant, prefer it: there is nothing to forget to unlock.

## Lock granularity

One global lock is simple and correct, but it serialises everything: booking seat 1 blocks booking seat 900. Finer-grained locks (one per show, one per seat, one per account) allow more parallelism at the cost of more locks to reason about. In an interview, start coarse, say why it is correct, then explain where you would split it if throughput matters. A sensible middle ground is one lock per aggregate, such as per show or per parking floor.

## Deadlock and lock ordering

A deadlock needs threads that each hold one lock and wait for another held by someone else. Transferring money between two accounts is the textbook case: thread 1 locks A then waits for B, thread 2 locks B then waits for A. The standard cure is a **global lock order**: always acquire locks in a fixed order, for example by account id.

${F}python
import threading


class Account:
    def __init__(self, account_id: int, balance: int):
        self.id, self.balance = account_id, balance
        self.lock = threading.Lock()


def transfer(src: Account, dst: Account, amount: int) -> None:
    first, second = sorted((src, dst), key=lambda acc: acc.id)
    with first.lock, second.lock:   # same order for every caller, so no cycle
        if src.balance < amount:
            raise ValueError("insufficient funds")
        src.balance -= amount
        dst.balance += amount


a, b = Account(1, 1000), Account(2, 1000)
threads = [threading.Thread(target=transfer, args=(a, b, 1)) for _ in range(200)]
threads += [threading.Thread(target=transfer, args=(b, a, 1)) for _ in range(200)]
for t in threads:
    t.start()
for t in threads:
    t.join()
assert a.balance + b.balance == 2000 and a.balance == 1000
print("transfers done without deadlock")
${F}

Other tools: acquire with a timeout and retry, or avoid holding two locks at all by restructuring the operation.

## Optimistic concurrency and compare-and-set

Locks are **pessimistic**: they assume conflict and block. **Optimistic concurrency** assumes conflicts are rare. Each record carries a version number. You read the record and its version, compute the change, then write only if the version is still the one you read. If not, someone else won, and you retry or report failure. This is compare-and-set (CAS), and it maps directly to a database row:

${F}sql
UPDATE seats SET holder = :user, version = version + 1
WHERE seat_id = :seat AND version = :read_version;
-- 1 row updated: you won. 0 rows: someone else booked first.
${F}

A double-booking guard in Python, where the store plays the role of the database:

${F}python
import threading
from typing import Optional


class SeatStore:
    """Stands in for a table with a version column; each method is atomic like one SQL statement."""

    def __init__(self, seats: list[str]):
        self._rows = {s: (None, 0) for s in seats}   # seat -> (holder, version)
        self._lock = threading.Lock()

    def read(self, seat: str) -> tuple[Optional[str], int]:
        with self._lock:
            return self._rows[seat]

    def compare_and_set(self, seat: str, expected_version: int, holder: str) -> bool:
        with self._lock:
            _, version = self._rows[seat]
            if version != expected_version:
                return False
            self._rows[seat] = (holder, version + 1)
            return True


def book(store: SeatStore, seat: str, user: str) -> bool:
    holder, version = store.read(seat)
    if holder is not None:
        return False
    return store.compare_and_set(seat, version, user)


store = SeatStore(["14C"])
results: dict[str, bool] = {}
users = [f"user-{i}" for i in range(20)]
threads = [threading.Thread(target=lambda u=u: results.update({u: book(store, "14C", u)})) for u in users]
for t in threads:
    t.start()
for t in threads:
    t.join()
winners = [u for u, ok in results.items() if ok]
assert len(winners) == 1 and store.read("14C")[0] == winners[0]
print("14C booked by", winners[0])
${F}

The same idea in Java, using an atomic map operation instead of an explicit lock:

${F}java
import java.util.concurrent.ConcurrentHashMap;

public class SeatBooking {
    private final ConcurrentHashMap<String, String> holderBySeat = new ConcurrentHashMap<>();

    /** Atomic: exactly one caller sees null and wins the seat. */
    public boolean book(String seatId, String userId) {
        return holderBySeat.putIfAbsent(seatId, userId) == null;
    }
}
${F}

## Thread-safe singletons

If two threads construct a singleton at the same moment, you get two instances. In Java, the initialization-on-demand holder idiom relies on class loading being thread-safe; an enum singleton is even simpler. In Python, use a module-level instance, or guard lazy creation with a lock and re-check inside it:

${F}python
import threading


class IdGenerator:
    _instance = None
    _create_lock = threading.Lock()

    def __init__(self):
        self._next = 0
        self._lock = threading.Lock()

    @classmethod
    def get(cls) -> "IdGenerator":
        if cls._instance is None:
            with cls._create_lock:
                if cls._instance is None:      # re-check: another thread may have won
                    cls._instance = cls()
        return cls._instance

    def next_id(self) -> int:
        with self._lock:
            self._next += 1
            return self._next


assert IdGenerator.get() is IdGenerator.get()
${F}

Note that a thread-safe instance is not the same as thread-safe methods: next_id still needs its own lock.

## Producer-consumer with queues

When work arrives faster than it can be processed (notifications, file downloads, log lines), decouple producers from consumers with a thread-safe bounded queue. The queue handles locking and signalling, and its bound gives back-pressure so memory cannot grow without limit.

${F}python
import queue
import threading

jobs: "queue.Queue[object]" = queue.Queue(maxsize=10)
STOP = object()
done: list[int] = []
done_lock = threading.Lock()


def worker() -> None:
    while (job := jobs.get()) is not STOP:
        with done_lock:
            done.append(job * job)
    jobs.put(STOP)                 # pass the sentinel on so every worker stops


workers = [threading.Thread(target=worker) for _ in range(3)]
for w in workers:
    w.start()
for n in range(50):
    jobs.put(n)                    # blocks when the queue is full
jobs.put(STOP)
for w in workers:
    w.join()
assert sorted(done) == [n * n for n in range(50)]
${F}

## Common mistakes

- Locking the write but not the read that the decision depends on.
- One giant lock held while doing slow I/O, such as sending an email inside the booking lock.
- Acquiring two locks in different orders in different code paths.
- Assuming an in-process lock protects you when there are several app servers; use the database or a distributed primitive instead.
- Making the singleton creation safe but leaving its mutable state unprotected.
- Retrying optimistic writes forever with no limit.

## In the interview

Name the invariant first ("one holder per seat"), then name the race ("two users read the seat as free"). Offer the simplest correct fix, usually a lock per aggregate or an atomic conditional update, and then discuss granularity and the multi-server case. If you write code, keep the critical section tiny and move side effects such as notifications outside it. Mention how you would test it: spawn many threads at once and assert the invariant afterwards.`,
    quiz: [
      { q: "Two threads both see free == 1 and both decrement it. Which fix is correct?", options: ["Put a lock only around the decrement", "Hold one lock across both the check and the decrement", "Make free a float", "Sleep briefly before the check"], answer: 1, explain: "The race is check-then-act. Both steps must run under the same lock (or one atomic operation), otherwise both threads can still pass the check." },
      { q: "How does a global lock order prevent deadlock in transfer(a, b)?", options: ["It makes locks faster to acquire", "It removes the need for locks", "It lets threads hold unlimited locks", "Every thread acquires locks in the same sequence, so no circular wait can form"], answer: 3, explain: "Deadlock needs a cycle of threads each waiting on a lock another holds. Acquiring by a fixed key such as account id makes such a cycle impossible." },
      { q: "With optimistic concurrency, what does an UPDATE ... WHERE version = :read_version that affects 0 rows mean?", options: ["Another writer changed the row after you read it, so you lost and should retry or fail", "The database is down", "The row was locked and you must wait", "The update succeeded silently"], answer: 0, explain: "Compare-and-set only writes if the version is unchanged. Zero rows means the version moved: a concurrent writer won." },
    ],
    diagram: {
      nodes: [
        { id: 'svc', label: 'BookingService\n- store: SeatStore\n+ book(seat, user): bool', kind: 'class' },
        { id: 'store', label: 'SeatStore\n+ read(seat)\n+ compare_and_set(...)', kind: 'interface' },
        { id: 'mem', label: 'InMemorySeatStore\n- rows: dict\n- lock: Lock', kind: 'class' },
        { id: 'sql', label: 'SqlSeatStore\n+ UPDATE ... WHERE\n  version = ?', kind: 'class' },
        { id: 'seat', label: 'Seat\n- id: str\n- holder: str\n- version: int', kind: 'class' },
        { id: 'status', label: 'SeatStatus\nFREE\nHELD\nBOOKED', kind: 'enum' },
      ],
      edges: [
        { from: 'svc', to: 'store', label: 'uses' },
        { from: 'mem', to: 'store', label: 'implements' },
        { from: 'sql', to: 'store', label: 'implements' },
        { from: 'store', to: 'seat', label: 'has 1..*' },
        { from: 'seat', to: 'status', label: 'has' },
      ],
    },
    practice: ['bookmyshow', 'parking-lot', 'hotel-booking'],
  },
  {
    slug: 'clean-code-and-testing',
    title: 'Clean Code, Testing and Extensibility',
    subtitle: 'Write code that reads well, tests easily and grows by addition instead of edits.',
    level: 'L2',
    body: `## Why this matters in a timed round

Evaluators read your code after the round, often quickly. Clean code is how you make your design legible in that read. Testability is how you prove correctness without a long demo. Extensibility is what they probe with "now add X". All three come from the same handful of habits, and none of them takes extra time once they are reflexes.

## Naming

Names are the cheapest documentation you will write. A few rules that pay off immediately:

- Classes are nouns from the domain: ParkingSpot, Invoice, ReminderService. Avoid Manager, Helper and Util when a more specific word exists.
- Methods are verbs that say what happens: assign_spot, calculate_fee, is_quiet_hours. Boolean methods read as questions.
- Units belong in names when types do not carry them: timeout_s, amount_cents, window_ms.
- Replace magic numbers with named constants: QUIET_UNTIL_HOUR = 9 explains itself; a bare 9 does not.

## Small methods

A method should do one thing at one level of abstraction. If you find yourself writing a comment that labels a block ("now compute the discount"), that block wants to be a method named compute_discount. Small methods make the top-level flow read like the requirements, which is exactly what an evaluator scans for. A useful target in machine coding is that most methods fit on one screen and have at most two levels of nesting.

## Dependency injection for testability

Code that reaches out to the world directly (the system clock, a random generator, the network, the file system) is hard to test, because the test cannot control those inputs. **Dependency injection** means passing such collaborators in, usually through the constructor, instead of creating or calling them inside. You do not need a framework: a constructor parameter is enough.

Things worth injecting in almost every LLD problem:

- **Clock:** a function returning the current time. Tests pass a fixed time.
- **Randomness:** an id or code generator. Tests pass a deterministic one.
- **Network and storage:** a channel, gateway or repository interface. Tests pass an in-memory fake that records calls.

## Worked example: refactoring a reminder service

Here is code that works but fights you the moment you try to test or extend it:

${F}python
import random
from datetime import datetime


class ReminderService:
    def send(self, user: dict) -> None:
        if datetime.now().hour < 9:
            print("too early, skipping")
            return
        code = random.randint(1000, 9999)
        if user["prefers"] == "sms":
            print(f"SMS to {user['phone']}: reminder, code {code}")
        elif user["prefers"] == "email":
            print(f"EMAIL to {user['email']}: reminder, code {code}")
        else:
            print("unknown channel")


ReminderService().send({"prefers": "email", "email": "a@example.com"})
${F}

Problems: the result depends on the hour you run it, the code is random, delivery is a print you cannot assert on, an unknown channel fails silently, and adding push notifications means editing the if/elif chain. Each problem maps to one small change:

${F}python
from datetime import datetime
from typing import Callable, Protocol


class Channel(Protocol):
    def deliver(self, user: dict, text: str) -> None: ...


class EmailChannel:
    def __init__(self, outbox: list):
        self.outbox = outbox

    def deliver(self, user: dict, text: str) -> None:
        self.outbox.append(("email", user["email"], text))


class SmsChannel:
    def __init__(self, outbox: list):
        self.outbox = outbox

    def deliver(self, user: dict, text: str) -> None:
        self.outbox.append(("sms", user["phone"], text))


CHANNEL_TYPES: dict[str, Callable[[list], Channel]] = {"email": EmailChannel, "sms": SmsChannel}


def build_channels(outbox: list) -> dict[str, Channel]:
    return {name: make(outbox) for name, make in CHANNEL_TYPES.items()}


class ReminderService:
    QUIET_UNTIL_HOUR = 9

    def __init__(self, channels: dict[str, Channel],
                 now: Callable[[], datetime] = datetime.now,
                 make_code: Callable[[], int] = lambda: 1234):
        self.channels, self.now, self.make_code = channels, now, make_code

    def send(self, user: dict) -> bool:
        if self._is_quiet_hours():
            return False
        self._channel_for(user).deliver(user, self._message())
        return True

    def _is_quiet_hours(self) -> bool:
        return self.now().hour < self.QUIET_UNTIL_HOUR

    def _channel_for(self, user: dict) -> Channel:
        try:
            return self.channels[user["prefers"]]
        except KeyError:
            raise ValueError(f"unsupported channel: {user['prefers']}") from None

    def _message(self) -> str:
        return f"reminder, code {self.make_code()}"


# Smallest useful tests: fixed clock, fixed code, in-memory outbox.
morning, dawn = datetime(2026, 1, 5, 10), datetime(2026, 1, 5, 7)
outbox: list = []
svc = ReminderService(build_channels(outbox), now=lambda: morning, make_code=lambda: 42)
assert svc.send({"prefers": "email", "email": "a@example.com"})
assert outbox == [("email", "a@example.com", "reminder, code 42")]

quiet = ReminderService(build_channels(outbox), now=lambda: dawn)
assert not quiet.send({"prefers": "sms", "phone": "555"})

try:
    svc.send({"prefers": "pigeon"})
    raise AssertionError("expected ValueError")
except ValueError:
    pass


# Extension without editing ReminderService: register a new channel type.
class PushChannel:
    def __init__(self, outbox: list):
        self.outbox = outbox

    def deliver(self, user: dict, text: str) -> None:
        self.outbox.append(("push", user["device"], text))


CHANNEL_TYPES["push"] = PushChannel
outbox.clear()
svc = ReminderService(build_channels(outbox), now=lambda: morning, make_code=lambda: 7)
assert svc.send({"prefers": "push", "device": "d1"})
assert outbox == [("push", "d1", "reminder, code 7")]
print("reminder checks passed")
${F}

The default make_code returns a fixed value only to keep the example short; in production you would pass a secure generator such as one built on the secrets module.

## Writing the smallest useful tests

In a machine-coding round you will not write a test suite, and you should not try. Aim for three to five assertions that cover:

- the happy path of the core flow,
- one rule boundary (quiet hours, a full lot, a limit reached),
- one error case (unknown input raises a clear error).

Plain assert statements in a main block are fine. What matters is that they are deterministic, which is only possible because time, randomness and delivery are injected.

## Strategy and Factory as seams

The refactor used two patterns without ceremony. Channel is a **Strategy**: interchangeable delivery behaviours behind one method. CHANNEL_TYPES plus build_channels is a tiny **Factory** keyed by name. Together they create a seam: a place where behaviour can change by adding code rather than editing it. This is the open/closed principle in practice, and it is what lets you answer "add push notifications" in two minutes with zero risk to existing channels. The same seams appear everywhere: pricing strategies in a parking lot, matching strategies in ride sharing, split strategies in an expense sharer.

Do not add seams everywhere. Put them where the prompt or the interviewer hints at variation; elsewhere, a plain class is clearer.

## Refactoring under time pressure

You will write some messy code under the clock. That is fine if you clean it in small, safe steps:

1. Get it working and run the checks.
2. Extract the worst block into a well-named method. Run the checks.
3. Replace a type switch with a strategy only if a new variant is likely. Run the checks.
4. Rename anything that misled you while debugging.

Never start a large restructure in the last fifteen minutes. A working, slightly untidy solution beats a half-refactored broken one.

## Common mistakes

- Calling datetime.now(), random or a real API deep inside business logic.
- Tests that print output for a human to eyeball instead of asserting.
- Introducing interfaces for things that will never vary, which adds files without adding flexibility.
- Catching every exception and returning None, which hides bugs.
- Names like data, info, obj, process and handle that say nothing.
- Long parameter lists of primitives instead of a small value object.

## In the interview

Point out your seams explicitly: "Delivery is a strategy, so push is a new class plus one registry line." When you inject the clock, say why in one sentence. If asked how you tested, run your asserts live. When an extension request arrives, first say where it plugs in, then implement it; if you have to edit an existing class, acknowledge it and explain what seam would have avoided it.`,
    quiz: [
      { q: "Why is datetime.now() called directly inside send() a testability problem?", options: ["It is slower than a parameter", "Python caches the value", "It returns UTC only", "The test cannot control the time, so quiet-hours behaviour depends on when the test runs"], answer: 3, explain: "Hidden dependencies on the clock make results time-dependent. Injecting a now() function lets tests fix the time." },
      { q: "Which change lets you add a push channel without editing ReminderService?", options: ["Adding another elif branch in send()", "Registering a new Channel implementation in a factory map", "Making ReminderService a singleton", "Copying ReminderService into PushReminderService"], answer: 1, explain: "A Strategy interface plus a Factory registry is a seam: the new behaviour is a new class and one registry entry, with no change to existing code." },
      { q: "With 15 minutes left and messy but working code, what is the best move?", options: ["Restructure the whole design into packages", "Delete the tests to save time", "Make small extract-method and rename steps, re-running the checks after each", "Start a new extension feature"], answer: 2, explain: "Small, verified refactors keep the code working. Large restructures late in the round risk ending with nothing that runs." },
    ],
    diagram: {
      nodes: [
        { id: 'svc', label: 'ReminderService\n- channels: dict\n- now: () -> datetime\n+ send(user): bool', kind: 'class' },
        { id: 'chan', label: 'Channel\n+ deliver(user, text)', kind: 'interface' },
        { id: 'email', label: 'EmailChannel\n+ deliver(user, text)', kind: 'class' },
        { id: 'sms', label: 'SmsChannel\n+ deliver(user, text)', kind: 'class' },
        { id: 'push', label: 'PushChannel\n+ deliver(user, text)', kind: 'class' },
        { id: 'factory', label: 'ChannelFactory\n- CHANNEL_TYPES: dict\n+ build(outbox): dict', kind: 'class' },
      ],
      edges: [
        { from: 'factory', to: 'svc', label: 'injects into' },
        { from: 'factory', to: 'chan', label: 'creates' },
        { from: 'svc', to: 'chan', label: 'uses 1..*' },
        { from: 'email', to: 'chan', label: 'implements' },
        { from: 'sms', to: 'chan', label: 'implements' },
        { from: 'push', to: 'chan', label: 'implements' },
      ],
    },
    practice: ['notification-system', 'logging-framework', 'dependency-injection-framework'],
  },
  {
    slug: 'state-machines-and-workflows',
    title: 'Modelling State Machines and Workflows',
    subtitle: 'Explicit states and transitions that reject illegal moves and survive retries.',
    level: 'L2',
    body: `## Why state machines keep appearing

Orders, payments, elevators, vending machines, ride requests, library loans: a large share of LLD problems are really lifecycles. An entity moves through a fixed set of states, and only some moves are legal. If you model this as a handful of boolean flags (is_paid, is_shipped, is_cancelled), you get combinations that make no sense, such as shipped and cancelled at once, and the rules end up scattered across every method. An explicit state machine puts all of those rules in one visible place.

## States, events and transitions

Three ideas cover nearly every case:

- **States:** a closed set, best represented as an enum. An order is exactly one of PLACED, PAID, SHIPPED, DELIVERED, CANCELLED or REFUNDED.
- **Events:** things that happen to the entity: pay, ship, deliver, cancel, refund.
- **Transitions:** the legal (state, event) pairs and the state each one leads to. Anything not listed is illegal.

Draw the diagram first. It doubles as your spec and your test plan: every arrow is a test, and every missing arrow is a negative test.

## Transition tables versus the State pattern

There are two mainstream ways to encode the machine.

### Transition table
A dictionary keyed by (state, event) that maps to the next state. The whole lifecycle is visible at a glance, easy to review, easy to persist and easy to test exhaustively. Behaviour that differs per state lives in small hooks keyed by event or target state. This is the right default for most interview problems.

### State pattern
Each state is a class with methods for each event; the context object delegates to its current state object, which returns the next state. This shines when behaviour inside a state is rich and genuinely different (a vending machine that reacts to coin insertion differently in every state), because each state's logic stays together. The cost is more classes, and the overall transition map is spread across them.

A compact sketch of the State pattern for comparison:

${F}python
class State:
    def pay(self, order: "Order") -> "State":
        raise ValueError(f"cannot pay in {type(self).__name__}")


class Placed(State):
    def pay(self, order: "Order") -> "State":
        order.log.append("charged card")
        return Paid()


class Paid(State):
    pass


class Order:
    def __init__(self):
        self.state: State = Placed()
        self.log: list[str] = []

    def pay(self) -> None:
        self.state = self.state.pay(self)


o = Order()
o.pay()
assert isinstance(o.state, Paid) and o.log == ["charged card"]
${F}

A practical rule: if the interviewer would mostly ask "which moves are legal?", use a table. If they would mostly ask "what does the machine do while in this state?", consider the State pattern.

## Guarding illegal transitions

The machine must refuse illegal events loudly. Shipping an order that was never paid is a bug in the caller or a malicious request, and silently ignoring it hides the problem. Raise a specific error that names the current state and the event. Keep all guard logic in one method so no caller can bypass it by assigning the state field directly; make the field private and expose only the event methods.

Some transitions also need a business guard beyond the table: you can cancel a paid order only before it ships, a refund cannot exceed the amount charged. Put those checks next to the transition, not in the caller.

## Side effects on transitions

Real transitions do things: charge a card, reserve stock, email the customer, issue a refund. Two rules keep this sane:

- **Run the side effect as part of the transition, but only after the transition is known to be legal.** Validate first, then act, then commit the new state.
- **Decide what happens if the side effect fails.** If charging the card raises, the order must stay PLACED. Committing the state only after the effect succeeds gives you that for free in memory; in a real system you would use a transactional outbox so the state change and the "send email" message are written atomically.

## Persisting state

Persist the state as a plain string or small integer column, plus a version number for optimistic concurrency and an append-only history of transitions. The history is invaluable for debugging and support ("why was this refunded?") and costs almost nothing. When loading, rebuild the object from the stored state; do not replay side effects.

## Idempotent events

In distributed systems the same event often arrives twice: a payment webhook is retried, a user double-clicks, a queue redelivers. If "pay" is processed twice you might charge twice. Make event handling **idempotent**: give each event a unique id, record processed ids, and treat a repeat as a no-op that returns the same result. This is different from an illegal transition: a duplicate of an event already applied is expected and harmless, while a genuinely new pay on a shipped order is an error.

## Worked example: an order lifecycle

${F}python
from enum import Enum
from typing import Callable


class OrderState(Enum):
    PLACED = "PLACED"
    PAID = "PAID"
    SHIPPED = "SHIPPED"
    DELIVERED = "DELIVERED"
    CANCELLED = "CANCELLED"
    REFUNDED = "REFUNDED"


S = OrderState
TRANSITIONS: dict[tuple[OrderState, str], OrderState] = {
    (S.PLACED, "pay"): S.PAID,
    (S.PLACED, "cancel"): S.CANCELLED,
    (S.PAID, "ship"): S.SHIPPED,
    (S.PAID, "cancel"): S.REFUNDED,      # cancelling after payment refunds the customer
    (S.SHIPPED, "deliver"): S.DELIVERED,
    (S.DELIVERED, "refund"): S.REFUNDED,
}


class IllegalTransition(Exception):
    pass


class Order:
    def __init__(self, order_id: str, effects: dict[str, Callable[["Order"], None]],
                 state: OrderState = S.PLACED, version: int = 0):
        self.id = order_id
        self._state = state
        self.version = version
        self.history: list[tuple[str, str, str]] = []   # (event id, from, to)
        self._seen: set[str] = set()
        self._effects = effects

    @property
    def state(self) -> OrderState:
        return self._state

    def apply(self, event_id: str, event: str) -> OrderState:
        if event_id in self._seen:                 # duplicate delivery: no-op
            return self._state
        target = TRANSITIONS.get((self._state, event))
        if target is None:
            raise IllegalTransition(f"{event} not allowed in {self._state.value}")
        effect = self._effects.get(event)
        if effect:
            effect(self)                           # may raise; state is untouched if it does
        self.history.append((event_id, self._state.value, target.value))
        self._state = target
        self.version += 1
        self._seen.add(event_id)
        return target

    def to_row(self) -> dict:
        return {"id": self.id, "state": self._state.value, "version": self.version}

    @classmethod
    def from_row(cls, row: dict, effects: dict) -> "Order":
        return cls(row["id"], effects, OrderState(row["state"]), row["version"])


# Side effects are injected, so tests can record them instead of charging cards.
calls: list[str] = []
effects = {
    "pay": lambda o: calls.append(f"charge {o.id}"),
    "cancel": lambda o: calls.append(f"notify cancel {o.id}"),
    "refund": lambda o: calls.append(f"refund {o.id}"),
}

order = Order("o1", effects)
order.apply("e1", "pay")
order.apply("e1", "pay")                           # retried webhook: ignored
assert order.state is S.PAID and calls == ["charge o1"]

try:
    order.apply("e2", "deliver")                   # cannot skip shipping
    raise AssertionError("expected IllegalTransition")
except IllegalTransition as err:
    assert "PAID" in str(err)

order.apply("e3", "ship")
order.apply("e4", "deliver")
order.apply("e5", "refund")
assert order.state is S.REFUNDED and order.version == 4

# Failed side effect leaves the state unchanged.
def card_declined(o: Order) -> None:
    raise RuntimeError("card declined")

failing = Order("o2", {"pay": card_declined})
try:
    failing.apply("e6", "pay")
except RuntimeError:
    pass
assert failing.state is S.PLACED and failing.version == 0

# Persist and reload without replaying effects.
reloaded = Order.from_row(order.to_row(), effects)
assert reloaded.state is S.REFUNDED and reloaded.version == 4
print("order lifecycle checks passed")
${F}

Every rule of the lifecycle lives in the TRANSITIONS table. Adding a "return requested" state means adding an enum member and two rows, plus an effect if it needs one; nothing else changes.

In a real system the set of seen event ids would live in the database with a unique constraint, and the state write would be a conditional update on the version column so two workers cannot apply conflicting events at once.

## Common mistakes

- Several booleans instead of one state field, allowing impossible combinations.
- Allowing callers to assign the state directly, bypassing guards.
- Ignoring illegal events silently instead of raising.
- Running a side effect and then failing validation, leaving the world changed but the state not.
- Treating a duplicate event as an error, or worse, processing it twice.
- Replaying side effects when loading an entity from storage.

## In the interview

Start by drawing the state diagram and confirming it with the interviewer; it is the fastest way to surface missing requirements ("can a shipped order be cancelled?"). Say which encoding you are choosing and why. Point at the single method where all guards live. Then volunteer the two production concerns that separate strong candidates: idempotency for retried events, and atomicity between the state change and its side effects.`,
    quiz: [
      { q: "Why prefer one enum state field over flags like is_paid and is_shipped?", options: ["It rules out impossible combinations and keeps legal moves in one place", "Enums use less memory than booleans", "Booleans cannot be persisted", "Flags are not allowed in Python classes"], answer: 0, explain: "Independent flags can express nonsense states such as shipped and cancelled together. A single enum plus a transition table makes each legal move explicit." },
      { q: "A payment webhook for event e1 arrives twice. What should the order do with the second one?", options: ["Raise IllegalTransition", "Charge the card again", "Treat it as a no-op because e1 was already applied", "Reset the order to PLACED"], answer: 2, explain: "Duplicates are expected in distributed systems. Recording processed event ids makes handling idempotent: the repeat changes nothing." },
      { q: "When is the State pattern a better fit than a transition table?", options: ["When there are only two states", "When behaviour inside each state is rich and differs a lot per state", "When you need to persist the state as a string", "When the interviewer asks for an enum"], answer: 1, explain: "The State pattern keeps each state's behaviour together. A table is clearer when the main question is which transitions are legal." },
    ],
    diagram: {
      nodes: [
        { id: 'placed', label: 'PLACED', kind: 'enum' },
        { id: 'paid', label: 'PAID', kind: 'enum' },
        { id: 'shipped', label: 'SHIPPED', kind: 'enum' },
        { id: 'delivered', label: 'DELIVERED', kind: 'enum' },
        { id: 'cancelled', label: 'CANCELLED', kind: 'enum' },
        { id: 'refunded', label: 'REFUNDED', kind: 'enum' },
      ],
      edges: [
        { from: 'placed', to: 'paid', label: 'pay' },
        { from: 'placed', to: 'cancelled', label: 'cancel' },
        { from: 'paid', to: 'shipped', label: 'ship' },
        { from: 'paid', to: 'refunded', label: 'cancel' },
        { from: 'shipped', to: 'delivered', label: 'deliver' },
        { from: 'delivered', to: 'refunded', label: 'refund' },
      ],
    },
    practice: ['food-delivery', 'amazon-locker', 'payment-system'],
  },
];
