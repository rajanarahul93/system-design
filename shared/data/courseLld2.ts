import type { ChapterSource } from '../types';

// Markdown code fence, kept out of the template literals so they need no escaping.
const F = '```';

export const lldChapters2: ChapterSource[] = [
  {
    slug: 'walkthrough-parking-lot',
    title: 'Walkthrough: Parking Lot',
    subtitle: 'A full 60-minute machine-coding run, from first question to the last-spot race.',
    level: 'L2',
    body: `## The prompt

"Design and code a parking lot. Multiple floors, different spot sizes, vehicles pay on exit." That is all you get. What follows is how a strong candidate spends the next sixty minutes, with the reasoning spoken out loud at each step.

## Minutes 0 to 8: clarifying questions

Ask only questions whose answer changes the code:

- **Which vehicles and spots?** Motorcycle, car, truck; small, compact, large. A motorcycle fits anywhere, a car needs compact or large, a truck needs large.
- **Which spot do we pick?** The smallest spot that fits, lowest floor first. This rule is a policy, so it will sit behind an interface.
- **How is the fee computed?** Per started hour, minimum one hour, rate by vehicle type. Pricing will change, so it is also a policy.
- **How many gates?** Several, at the same time. That single answer means allocation must be thread-safe.
- **What is out of scope?** Payment hardware, persistence, reservations. State lives in memory.

Write the answers as a comment at the top of the file. It is your checklist for the rest of the hour.

## Minutes 8 to 18: entities and the class diagram

Nouns with state become classes: ParkingLot, ParkingSpot, Vehicle, Ticket. Nouns that are just labels become enums: VehicleType, SpotType. Verbs go to the owner of the data they change: park and unpark belong to the lot because it owns the set of active tickets.

Two verbs have several plausible implementations: "choose a spot" and "compute a fee". Each gets an interface, SpotAllocationStrategy and PricingStrategy, injected into the lot. Say this explicitly: "The lot orchestrates; it does not know how spots are chosen or how money is computed." That sentence is what the interviewer is listening for.

A floor is just a number on the spot in this version. Resist a Floor class until a requirement needs one (per-floor display boards are a fine reason later).

## Minutes 18 to 25: interfaces first

Write signatures with no bodies and read them back to the interviewer:

- ParkingLot.park(vehicle, now) returns a Ticket or raises LotFullError
- ParkingLot.unpark(ticket_id, now) returns the fee in cents
- SpotAllocationStrategy.acquire(vehicle_type) returns a spot or None, and release(spot)
- PricingStrategy.fee_cents(ticket, exit_time)

Time is passed in as minutes rather than read from the system clock, so tests are deterministic. Money is integer cents, never floats.

## Minutes 25 to 45: the implementation

The allocation strategy keeps one min-heap of free spots per spot type, ordered by (floor, id). Acquire walks the fit list for the vehicle type, smallest first, and pops the first non-empty heap: O(log n) instead of scanning every spot. Release pushes the spot back.

${F}python
import heapq
import itertools
import math
import threading
from abc import ABC, abstractmethod
from dataclasses import dataclass
from enum import Enum


class VehicleType(Enum):
    MOTORCYCLE = 1
    CAR = 2
    TRUCK = 3


class SpotType(Enum):
    SMALL = 1
    COMPACT = 2
    LARGE = 3


FITS = {  # smallest fitting spot first
    VehicleType.MOTORCYCLE: [SpotType.SMALL, SpotType.COMPACT, SpotType.LARGE],
    VehicleType.CAR: [SpotType.COMPACT, SpotType.LARGE],
    VehicleType.TRUCK: [SpotType.LARGE],
}


class LotFullError(Exception):
    pass


@dataclass(frozen=True)
class Vehicle:
    plate: str
    type: VehicleType


@dataclass(frozen=True)
class ParkingSpot:
    id: str
    floor: int
    type: SpotType


@dataclass
class Ticket:
    id: int
    plate: str
    vehicle_type: VehicleType
    spot: ParkingSpot
    entry_min: int
    fee_cents: int | None = None


class PricingStrategy(ABC):
    @abstractmethod
    def fee_cents(self, ticket: Ticket, exit_min: int) -> int: ...


class HourlyPricing(PricingStrategy):
    def __init__(self, rates: dict[VehicleType, int]):
        self.rates = rates

    def fee_cents(self, ticket, exit_min):
        hours = max(1, math.ceil((exit_min - ticket.entry_min) / 60))
        return hours * self.rates[ticket.vehicle_type]


class SpotAllocationStrategy(ABC):
    @abstractmethod
    def acquire(self, vtype: VehicleType) -> ParkingSpot | None: ...

    @abstractmethod
    def release(self, spot: ParkingSpot) -> None: ...

    @abstractmethod
    def available(self) -> dict[SpotType, int]: ...


class SmallestFitStrategy(SpotAllocationStrategy):
    def __init__(self, spots: list[ParkingSpot]):
        self.free = {t: [] for t in SpotType}
        for s in spots:
            self.release(s)

    def acquire(self, vtype):
        for stype in FITS[vtype]:
            if self.free[stype]:
                return heapq.heappop(self.free[stype])[2]
        return None

    def release(self, spot):
        heapq.heappush(self.free[spot.type], (spot.floor, spot.id, spot))

    def available(self):
        return {t: len(h) for t, h in self.free.items()}


class ParkingLot:
    def __init__(self, allocator: SpotAllocationStrategy, pricing: PricingStrategy):
        self.allocator, self.pricing = allocator, pricing
        self.active: dict[int, Ticket] = {}
        self.by_plate: dict[str, int] = {}
        self._ids = itertools.count(1)
        self._lock = threading.Lock()

    def park(self, vehicle: Vehicle, now_min: int) -> Ticket:
        with self._lock:  # find-free-spot and mark-occupied must be one step
            if vehicle.plate in self.by_plate:
                raise ValueError(f"{vehicle.plate} is already parked")
            spot = self.allocator.acquire(vehicle.type)
            if spot is None:
                raise LotFullError(f"no spot for {vehicle.type.name}")
            t = Ticket(next(self._ids), vehicle.plate, vehicle.type, spot, now_min)
            self.active[t.id] = t
            self.by_plate[vehicle.plate] = t.id
            return t

    def unpark(self, ticket_id: int, now_min: int) -> int:
        with self._lock:
            t = self.active.get(ticket_id)
            if t is None:
                raise KeyError(f"unknown ticket {ticket_id}")
            if now_min < t.entry_min:
                raise ValueError("exit before entry")
            t.fee_cents = self.pricing.fee_cents(t, now_min)
            del self.active[ticket_id], self.by_plate[t.plate]
            self.allocator.release(t.spot)
            return t.fee_cents

    def available(self) -> dict[SpotType, int]:
        with self._lock:
            return self.allocator.available()


def make_lot(spots):
    rates = {VehicleType.MOTORCYCLE: 100, VehicleType.CAR: 300, VehicleType.TRUCK: 800}
    return ParkingLot(SmallestFitStrategy(spots), HourlyPricing(rates))


# tests
spots = [ParkingSpot("1-C1", 1, SpotType.COMPACT), ParkingSpot("0-L1", 0, SpotType.LARGE),
         ParkingSpot("0-C1", 0, SpotType.COMPACT)]
lot = make_lot(spots)
car = lot.park(Vehicle("KA01", VehicleType.CAR), now_min=0)
assert car.spot.id == "0-C1"                      # smallest fit, lowest floor
truck = lot.park(Vehicle("KA02", VehicleType.TRUCK), now_min=0)
assert truck.spot.type is SpotType.LARGE
try:
    lot.park(Vehicle("KA01", VehicleType.CAR), 5)
    raise AssertionError("duplicate plate accepted")
except ValueError:
    pass
assert lot.unpark(car.id, now_min=61) == 600      # 61 minutes = 2 started hours
assert lot.available()[SpotType.COMPACT] == 2

# the last-spot race: 20 gates, 1 spot, exactly one winner
race = make_lot([ParkingSpot("0-L1", 0, SpotType.LARGE)])
wins, errors = [], []
def gate(i):
    try:
        wins.append(race.park(Vehicle(f"T{i}", VehicleType.TRUCK), 0))
    except LotFullError:
        errors.append(i)
threads = [threading.Thread(target=gate, args=(i,)) for i in range(20)]
for th in threads:
    th.start()
for th in threads:
    th.join()
assert len(wins) == 1 and len(errors) == 19
print("parking lot ok")
${F}

## Minutes 45 to 52: concurrency on the last spot

Explain the race before you show the fix. Two gates call acquire at the same instant; both see one free large spot; both mark it taken; two trucks share one spot. The bug is a check-then-act sequence. The fix is to make "check the heap, pop it, record the ticket" a single critical section. One lock on the lot is the honest first answer: parking takes microseconds, so even a busy lot with a few dozen gates will not contend meaningfully.

If asked to go further, name the upgrade path: one lock per spot type (a car and a truck never compete for the same heap), or a lock-free queue per type where the pop itself is the atomic claim. In a database-backed version the same idea becomes a conditional update: "set occupied = true where id = ? and occupied = false", checking that one row changed.

The threaded test in the code above is the proof. Without the lock it fails intermittently; with it, exactly one of twenty gates wins.

## Minutes 52 to 60: the extensions interviewers ask for

**"Add weekend pricing."** Write a new PricingStrategy and inject it. Nothing in ParkingLot changes:

${F}python
class WeekendPricing:
    """Wraps another pricing strategy and applies a multiplier on weekend days."""

    def __init__(self, base, multiplier_pct: int, is_weekend):
        self.base, self.multiplier_pct, self.is_weekend = base, multiplier_pct, is_weekend

    def fee_cents(self, ticket, exit_min):
        fee = self.base.fee_cents(ticket, exit_min)
        return fee * self.multiplier_pct // 100 if self.is_weekend(exit_min) else fee


class Flat:
    def fee_cents(self, ticket, exit_min):
        return 500


p = WeekendPricing(Flat(), 150, is_weekend=lambda m: m >= 5 * 24 * 60)
assert p.fee_cents(None, 60) == 500
assert p.fee_cents(None, 6 * 24 * 60) == 750
print("weekend pricing ok")
${F}

**"Add an electric spot."** Add SpotType.ELECTRIC and a fit rule. Because free spots live in one heap per type, a new type is a new key, not new code paths.

**"Show free spots per floor on a display board."** Now a Floor concept earns its place: keep counters per (floor, type), updated inside the same lock as acquire and release, so the board never disagrees with reality.

**"Lost ticket."** Look up the active ticket by plate (that is why by_plate exists) and charge a fixed penalty strategy.

## Common mistakes

- **Pricing inside ParkingLot.** An if-chain on vehicle type inside unpark means every pricing change edits the core class.
- **Scanning every spot on entry.** Fine for ten spots, wrong for ten thousand. Per-type heaps are just as short to write.
- **Locking only the write.** Holding the lock while marking the spot but not while finding it still lets two gates pick the same spot.
- **Floats for money.** Use integer cents and round only once, at the point of display.
- **Reading the real clock inside the fee logic.** It makes the "61 minutes costs two hours" test impossible to write cleanly.
- **A Floor, Gate, Level and Building class before anything runs.** Model what the requirements use.

## In the interview

Open with the questions, then say the design in one breath: "The lot owns tickets and orchestrates; spot choice and pricing are injected strategies; one lock makes allocation atomic." Get park and unpark running by the half-hour mark and run the tests aloud. When the interviewer adds a requirement, point to the interface where it lands before you type anything. That habit, more than any single class, is what separates a pass from a strong hire.`,
    quiz: [
      { q: "Two gates both see one free large spot and both issue tickets for it. What is the root cause?", options: ["The heap is ordered by floor", "Find-a-spot and mark-occupied run as separate, unguarded steps", "Tickets use integer ids", "Pricing runs inside unpark"], answer: 1, explain: "It is a check-then-act race. Making the lookup, the pop and the ticket write one critical section removes it." },
      { q: "The business wants a weekend surcharge. Where should the change go?", options: ["A new PricingStrategy injected into the lot", "An if statement in ParkingLot.unpark", "A new field on ParkingSpot", "A subclass of Vehicle"], answer: 0, explain: "Pricing is already a seam. A new strategy (or a decorator around the existing one) adds behaviour without editing the lot." },
      { q: "Why keep one min-heap of free spots per spot type?", options: ["Heaps use less memory than lists", "Python requires it for thread safety", "It removes the need for a lock", "Allocation is O(log n) and a new spot type is just a new key"], answer: 3, explain: "Popping the smallest (floor, id) from the right heap avoids a full scan, and the structure extends to new spot types without new branches." },
    ],
    diagram: {
      nodes: [
        { id: 'lot', label: 'ParkingLot\n- active: dict\n+ park(v, now): Ticket\n+ unpark(id, now): int', kind: 'class' },
        { id: 'alloc', label: 'SpotAllocationStrategy\n+ acquire(type): Spot\n+ release(spot)', kind: 'interface' },
        { id: 'smallest', label: 'SmallestFitStrategy\n- free: heap per type', kind: 'class' },
        { id: 'pricing', label: 'PricingStrategy\n+ fee_cents(t, exit): int', kind: 'interface' },
        { id: 'hourly', label: 'HourlyPricing\n- rates: dict', kind: 'class' },
        { id: 'ticket', label: 'Ticket\n- id: int\n- entry_min: int\n- fee_cents: int', kind: 'class' },
        { id: 'spot', label: 'ParkingSpot\n- id: str\n- floor: int\n- type: SpotType', kind: 'class' },
        { id: 'vtype', label: 'VehicleType\nMOTORCYCLE\nCAR\nTRUCK', kind: 'enum' },
      ],
      edges: [
        { from: 'lot', to: 'alloc', label: 'uses' },
        { from: 'lot', to: 'pricing', label: 'uses' },
        { from: 'smallest', to: 'alloc', label: 'implements' },
        { from: 'hourly', to: 'pricing', label: 'implements' },
        { from: 'lot', to: 'ticket', label: 'has 0..*' },
        { from: 'ticket', to: 'spot', label: 'has 1' },
        { from: 'ticket', to: 'vtype', label: 'uses' },
      ],
    },
    practice: ['parking-lot'],
  },
  {
    slug: 'walkthrough-splitwise',
    title: 'Walkthrough: Splitwise',
    subtitle: 'Split strategies, an exact-cents ledger and debt simplification in one sitting.',
    level: 'L2',
    body: `## The prompt

"Build an expense-sharing app. People add expenses, split them equally, by exact amounts or by percentage, and see who owes whom. Bonus: simplify debts in a group." The traps here are not object modelling. They are money arithmetic and keeping derived balances consistent with the expense history.

## Minutes 0 to 8: clarifying questions

- **Currency and precision?** One currency, amounts in integer cents. Say "no floats" out loud; it is a scored point.
- **Must the payer be a participant?** No. Someone can pay a dinner they did not eat.
- **Leftover cents on an equal split?** Ten dollars across three people is 333, 333, 334 cents. Agree a deterministic rule: extra cents go to participants in the order given.
- **Pairwise balances or groups?** Balances are pairwise; groups scope which expenses get simplified together.
- **Does simplification need the true minimum number of transfers?** No. The exact minimum is NP-hard; a greedy match is accepted.
- **Edits and deletes?** Follow-up. They will be reversing entries, not mutations.

## Minutes 8 to 18: entities

- **User**: an id is enough for the round.
- **Expense**: payer, total, and the computed shares per user. Immutable once recorded.
- **SplitStrategy** (interface): EqualSplit, ExactSplit, PercentSplit. Each turns (total, participants, values) into shares that sum exactly to the total.
- **BalanceSheet**: derived state. owed[a][b] is how much a owes b, kept antisymmetric so owed[b][a] is its negation.
- **ExpenseService**: the facade. It validates, records to the ledger, and applies balance deltas.

The key sentence for the interviewer: "The ledger of expenses is the source of truth; balances are a cache I can rebuild from it." That framing makes edits, audits and bug recovery easy to discuss later.

## Minutes 18 to 26: rounding to cents, once

Every split type ends in the same problem: turning exact fractions of a total into whole cents that add up. Solve it in one helper and reuse it. Compute each share as an exact Fraction, floor it, then hand the leftover cents one at a time to participants in order. Because each floor loses less than one cent, the leftover is always smaller than the number of participants.

Percentages are parsed with Fraction from their string form, so 33.33 is exactly 3333/100 and the "sums to 100" check is exact rather than approximately true.

## Minutes 26 to 45: the implementation

${F}python
import heapq
import itertools
import threading
from abc import ABC, abstractmethod
from collections import defaultdict
from dataclasses import dataclass
from fractions import Fraction


def spread(total: int, weights: list[Fraction]) -> list[int]:
    """Split total cents by weights summing to 1; leftover cents go to the first entries."""
    shares = [int(total * w) for w in weights]  # floor, since everything is non-negative
    for i in range(total - sum(shares)):
        shares[i] += 1
    return shares


class SplitStrategy(ABC):
    @abstractmethod
    def split(self, total: int, users: list[str], values: list | None) -> dict[str, int]: ...


class EqualSplit(SplitStrategy):
    def split(self, total, users, values):
        return dict(zip(users, spread(total, [Fraction(1, len(users))] * len(users))))


class ExactSplit(SplitStrategy):
    def split(self, total, users, values):
        if len(values) != len(users) or sum(values) != total or min(values) < 0:
            raise ValueError("exact shares must be non-negative and sum to the total")
        return dict(zip(users, values))


class PercentSplit(SplitStrategy):
    def split(self, total, users, values):
        pcts = [Fraction(str(v)) for v in values]
        if len(pcts) != len(users) or sum(pcts) != 100 or min(pcts) < 0:
            raise ValueError("percentages must be non-negative and sum to 100")
        return dict(zip(users, spread(total, [p / 100 for p in pcts])))


SPLITS = {"EQUAL": EqualSplit(), "EXACT": ExactSplit(), "PERCENT": PercentSplit()}


@dataclass(frozen=True)
class Expense:
    id: int
    payer: str
    total: int
    shares: dict


class BalanceSheet:
    def __init__(self):
        self.owed = defaultdict(lambda: defaultdict(int))  # owed[a][b]: a owes b

    def add(self, debtor: str, creditor: str, cents: int):
        self.owed[debtor][creditor] += cents
        self.owed[creditor][debtor] -= cents

    def owes(self, a: str, b: str) -> int:
        return self.owed[a][b]

    def net(self, user: str) -> int:
        """Positive: the group owes this user."""
        return -sum(self.owed[user].values())


class ExpenseService:
    def __init__(self):
        self.ledger: list[Expense] = []
        self.balances = BalanceSheet()
        self._ids = itertools.count(1)
        self._lock = threading.Lock()

    def add_expense(self, payer, total, users, split_type, values=None) -> Expense:
        if total <= 0 or not users or len(set(users)) != len(users):
            raise ValueError("need a positive total and distinct participants")
        shares = SPLITS[split_type].split(total, users, values)  # validate before mutating
        with self._lock:  # all deltas of one expense apply together
            e = Expense(next(self._ids), payer, total, shares)
            self.ledger.append(e)
            for user, cents in shares.items():
                if user != payer:
                    self.balances.add(user, payer, cents)
            return e

    def settle(self, frm: str, to: str, cents: int):
        with self._lock:
            self.balances.add(to, frm, cents)  # paying back reduces what frm owes

    def simplify(self, users: list[str]) -> list[tuple[str, str, int]]:
        creditors = [(-self.balances.net(u), u) for u in users if self.balances.net(u) > 0]
        debtors = [(self.balances.net(u), u) for u in users if self.balances.net(u) < 0]
        heapq.heapify(creditors)
        heapq.heapify(debtors)
        transfers = []
        while creditors and debtors:
            c_amt, c = heapq.heappop(creditors)
            d_amt, d = heapq.heappop(debtors)
            x = min(-c_amt, -d_amt)
            transfers.append((d, c, x))
            if -c_amt > x:
                heapq.heappush(creditors, (c_amt + x, c))
            if -d_amt > x:
                heapq.heappush(debtors, (d_amt + x, d))
        return transfers


# tests
assert spread(1000, [Fraction(1, 3)] * 3) == [334, 333, 333]
s = ExpenseService()
e = s.add_expense("ana", 1000, ["ana", "ben", "cy"], "EQUAL")
assert sum(e.shares.values()) == 1000
assert s.balances.owes("ben", "ana") == 333 and s.balances.owes("ana", "ben") == -333
p = s.add_expense("ben", 1000, ["ana", "ben", "cy"], "PERCENT", [33.33, 33.33, 33.34])
assert sum(p.shares.values()) == 1000
try:
    s.add_expense("ana", 1000, ["ben", "cy"], "EXACT", [500, 400])
    raise AssertionError("bad exact split accepted")
except ValueError:
    pass
assert len(s.ledger) == 2                          # failed expense left no trace

chain = ExpenseService()                           # ben owes ana, cy owes ben
chain.add_expense("ana", 300, ["ben"], "EXACT", [300])
chain.add_expense("ben", 300, ["cy"], "EXACT", [300])
assert chain.simplify(["ana", "ben", "cy"]) == [("cy", "ana", 300)]
chain.settle("cy", "ana", 300)
assert all(chain.balances.net(u) == 0 for u in ["ana", "ben", "cy"])
print("splitwise ok")
${F}

## Minutes 45 to 52: the simplify-debts algorithm

Explain it in three steps. First, collapse every pairwise balance into one net number per user: positive means the group owes them, negative means they owe the group. Nets always sum to zero, which is a good invariant to assert. Second, put creditors and debtors in two max-heaps. Third, repeatedly match the largest creditor with the largest debtor, transfer the smaller of the two amounts, and push back whoever still has a remainder. Each step settles at least one person, so there are at most n minus 1 transfers and the run time is O(n log n).

Be clear about what greedy does not promise. If one subset of users already nets to zero, the true optimum settles it separately and can beat greedy by one transfer per such subset. Finding those subsets is exponential, which is why "greedy, at most n minus 1 transfers" is the accepted answer.

## Minutes 52 to 60: extensions

**"Add split by shares (2 shares for Ana, 1 for Ben)."** A new SplitStrategy that turns shares into fractions and calls spread. Register it in SPLITS; ExpenseService is untouched.

**"Let users edit an expense."** Append a reversing expense that subtracts the old shares, then append the new one. The ledger stays append-only and auditable.

**"Multiple currencies."** Store the currency on each expense and keep one BalanceSheet per currency. Convert only when the user asks for a combined view, and record the rate used.

## Common mistakes

- **Floats for money.** Summing 0.1 three times is not 0.3, and the error surfaces as a cent nobody can explain.
- **Rounding each share separately with round().** Three shares of 333.33 round to 999, and a cent vanishes.
- **Validating after mutating.** If the percentages are wrong, the ledger must be unchanged; compute shares first.
- **Storing balances in two places without antisymmetry.** owed[a][b] and owed[b][a] drift apart unless one update writes both.
- **Claiming greedy simplification is optimal.** Say it is a bounded heuristic and why.
- **A switch on split type inside add_expense.** That is the exact spot a strategy registry exists to replace.

## In the interview

State the money rules first (integer cents, one rounding helper, deterministic leftover), then the ledger-versus-balances split. Get add_expense with an equal split running early, prove the 1000-over-three case, then add the other strategies as one-class increments. Close by drawing the two heaps for simplification and naming its bound.`,
    quiz: [
      { q: "1000 cents split equally between three people under the agreed rule gives:", options: ["333, 333, 333 and one cent dropped", "333.33 each, stored as floats", "334, 333, 333", "Rejected because it does not divide evenly"], answer: 2, explain: "Shares are floored, then leftover cents go to participants in order, so the shares always sum exactly to the total." },
      { q: "What does the greedy simplify-debts algorithm guarantee?", options: ["At most n minus 1 transfers with the same net effect", "The true minimum number of transfers", "Every user pays exactly once", "No transfers if any balance is zero"], answer: 0, explain: "Each match settles at least one person, bounding transfers at n minus 1. The exact minimum is NP-hard, so greedy is a bounded heuristic." },
      { q: "Why compute the shares before taking the lock and touching the ledger?", options: ["It is faster to compute outside a lock", "Python locks cannot be held during arithmetic", "Strategies are not thread-safe", "An invalid split raises before anything is recorded, so the ledger never holds half an expense"], answer: 3, explain: "Validation before mutation keeps expense creation atomic: either every balance delta applies or none does." },
    ],
    diagram: {
      nodes: [
        { id: 'svc', label: 'ExpenseService\n- ledger: list[Expense]\n+ add_expense(...)\n+ simplify(users)', kind: 'class' },
        { id: 'split', label: 'SplitStrategy\n+ split(total, users, v)', kind: 'interface' },
        { id: 'equal', label: 'EqualSplit', kind: 'class' },
        { id: 'exact', label: 'ExactSplit', kind: 'class' },
        { id: 'pct', label: 'PercentSplit', kind: 'class' },
        { id: 'expense', label: 'Expense\n- payer: str\n- total: int\n- shares: dict', kind: 'class' },
        { id: 'sheet', label: 'BalanceSheet\n- owed[a][b]: int\n+ add(debtor, creditor)\n+ net(user): int', kind: 'class' },
      ],
      edges: [
        { from: 'svc', to: 'split', label: 'uses' },
        { from: 'equal', to: 'split', label: 'implements' },
        { from: 'exact', to: 'split', label: 'implements' },
        { from: 'pct', to: 'split', label: 'implements' },
        { from: 'svc', to: 'expense', label: 'has 0..*' },
        { from: 'svc', to: 'sheet', label: 'has 1' },
      ],
    },
    practice: ['splitwise'],
  },
  {
    slug: 'thread-pools-and-futures',
    title: 'Thread Pools, Futures and Async Work',
    subtitle: 'Size pools with numbers, bound the queue, cancel cleanly and log without blocking.',
    level: 'L3',
    body: `## Why a pool at all

Starting a thread per task works until the day it does not: ten thousand downloads become ten thousand threads, each with its own stack, and the machine spends its time context-switching. A thread pool separates two decisions that a naive design glues together: how much work has been submitted, and how much work runs at once. The first is a queue. The second is a fixed set of workers. Every pool question in an interview is about the size of one of those two things and what happens when it fills up.

## Sizing: CPU-bound versus IO-bound

### CPU-bound work
If a task never waits (hashing, image resizing, parsing), more threads than cores only adds switching. Use roughly one worker per core. In CPython, the global interpreter lock means CPU-bound Python code needs a ProcessPoolExecutor rather than threads to use more than one core.

### IO-bound work
If a task mostly waits on the network or disk, a core sits idle during the wait, so you can run more tasks than cores. A useful estimate is workers = cores x (1 + wait time / compute time). With 8 cores and a download that spends 50 ms waiting and 5 ms processing, that is 8 x (1 + 10) = 88 workers.

### Cross-check with Little's law
Concurrency needed = arrival rate x time per task. If the downloader must sustain 400 files per second and each takes 55 ms end to end, you need about 400 x 0.055 = 22 tasks in flight. Take the smaller of the two numbers: 22 workers meet the target, and the extra 66 would only add memory and pressure on the remote server. The remote side often sets the real limit: a site that allows 10 connections per client caps you at 10, whatever the formula says.

${F}python
import math


def io_pool_size(cores: int, wait_ms: float, compute_ms: float) -> int:
    return math.ceil(cores * (1 + wait_ms / compute_ms))


def littles_law(rate_per_s: float, latency_s: float) -> int:
    return math.ceil(rate_per_s * latency_s)


assert io_pool_size(8, 50, 5) == 88
assert littles_law(400, 0.055) == 22
print("workers:", min(io_pool_size(8, 50, 5), littles_law(400, 0.055)))
${F}

## Futures: a handle to a result that does not exist yet

Submitting a task returns a Future. It lets the caller wait for the result, attach a callback, read the exception the task raised, or cancel it if it has not started. The important habit: an exception inside a task does not crash anything. It is stored on the future and re-raised when you call result(). If nobody calls result(), the error is silently lost.

The example below is a file downloader with a fake network call so it runs anywhere. It shows submit, as_completed, per-task errors, a deadline, and cooperative cancellation.

${F}python
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed, wait

stop = threading.Event()


def download(url: str) -> int:
    for _ in range(5):                 # pretend to read 5 chunks
        if stop.is_set():
            raise RuntimeError(f"cancelled {url}")
        time.sleep(0.01)
    if "bad" in url:
        raise IOError(f"404 {url}")
    return len(url)


urls = [f"https://files.example/{i}" for i in range(8)] + ["https://files.example/bad"]
ok, failed = {}, {}
with ThreadPoolExecutor(max_workers=4, thread_name_prefix="dl") as pool:
    futures = {pool.submit(download, u): u for u in urls}
    for fut in as_completed(futures, timeout=5):
        url = futures[fut]
        try:
            ok[url] = fut.result()
        except IOError as e:
            failed[url] = str(e)

assert len(ok) == 8 and list(failed) == ["https://files.example/bad"]

# cancellation: cancel() only stops tasks that have not started;
# running ones must check a flag themselves
pool = ThreadPoolExecutor(max_workers=2)
futs = [pool.submit(download, f"https://files.example/big{i}") for i in range(6)]
time.sleep(0.015)                                # two are running, four are queued
pool.shutdown(wait=False, cancel_futures=True)   # drops the four queued tasks
stop.set()                                       # asks the two running ones to stop
wait(futs, timeout=2)
assert sum(f.cancelled() for f in futs) == 4
assert all(isinstance(f.exception(), RuntimeError) for f in futs if not f.cancelled())
print("downloader ok:", len(ok), "files,", len(failed), "failure")
${F}

Two details matter. future.cancel() returns False for a task that is already running; it cannot interrupt a thread. Real cancellation is cooperative: the task checks a flag or a deadline between chunks. And shutdown(cancel_futures=True) drops queued work, which is what you want on Ctrl-C.

## Bounded queues and rejection policies

Python's ThreadPoolExecutor has an unbounded queue. Submit a million tasks and it accepts a million, holding every argument in memory. Production pools need a bound and a policy for when it is reached:

- **Block the caller.** The producer waits until a slot frees. This is natural back-pressure: a crawler that cannot download faster than its pool simply discovers links more slowly.
- **Reject.** Raise immediately so the caller can return "busy, retry later". Right for request handlers where waiting would only grow latency.
- **Caller runs.** The submitting thread runs the task itself, which slows the producer down without dropping work.
- **Drop oldest or newest.** Acceptable only for work that is safe to lose, such as metrics samples.

A semaphore around submit adds a bound in a few lines:

${F}python
import threading
import time
from concurrent.futures import ThreadPoolExecutor


class Rejected(Exception):
    pass


class BoundedExecutor:
    """At most max_workers running plus queue_size waiting; beyond that, block or reject."""

    def __init__(self, max_workers: int, queue_size: int, block: bool):
        self.pool = ThreadPoolExecutor(max_workers)
        self.slots = threading.BoundedSemaphore(max_workers + queue_size)
        self.block = block

    def submit(self, fn, *args):
        if not self.slots.acquire(blocking=self.block):
            raise Rejected("pool saturated")
        fut = self.pool.submit(fn, *args)
        fut.add_done_callback(lambda _: self.slots.release())
        return fut

    def shutdown(self):
        self.pool.shutdown(wait=True)


ex = BoundedExecutor(max_workers=2, queue_size=2, block=False)
accepted, rejected = 0, 0
for _ in range(10):
    try:
        ex.submit(time.sleep, 0.05)
        accepted += 1
    except Rejected:
        rejected += 1
ex.shutdown()
assert accepted == 4 and rejected == 6
print("bounded ok:", accepted, "accepted,", rejected, "rejected")
${F}

The Java standard library exposes all of this directly, which is why interviewers often ask about it:

${F}java
ExecutorService pool = new ThreadPoolExecutor(
    8, 8,                                   // core and max threads
    0L, TimeUnit.MILLISECONDS,
    new ArrayBlockingQueue<>(1000),         // bounded queue
    new ThreadPoolExecutor.CallerRunsPolicy()); // back-pressure on the submitter

Future<Integer> f = pool.submit(() -> download(url));
try {
    int size = f.get(2, TimeUnit.SECONDS);
} catch (TimeoutException e) {
    f.cancel(true);                         // interrupts the worker thread
}
pool.shutdown();
${F}

Note that Executors.newFixedThreadPool uses an unbounded LinkedBlockingQueue, the same trap as Python's default.

## Async logging

Logging is a classic place where a slow sink (a network collector, a full disk) stalls the request path. The fix is a producer-consumer split: request threads put records on a bounded queue and return; one background thread writes them. The standard library already ships both halves as QueueHandler and QueueListener. What you must decide is the overflow policy. For logs, dropping debug lines and counting the drops is usually better than blocking a payment request.

${F}python
import logging
import logging.handlers
import queue


class DroppingQueueHandler(logging.handlers.QueueHandler):
    dropped = 0

    def enqueue(self, record):
        try:
            self.queue.put_nowait(record)
        except queue.Full:
            DroppingQueueHandler.dropped += 1   # never block the caller


class ListSink(logging.Handler):
    def __init__(self):
        super().__init__()
        self.lines = []

    def emit(self, record):
        self.lines.append(record.getMessage())


q = queue.Queue(maxsize=100)
sink = ListSink()
listener = logging.handlers.QueueListener(q, sink)
log = logging.getLogger("app")
log.setLevel(logging.INFO)
log.propagate = False
log.addHandler(DroppingQueueHandler(q))

for i in range(150):            # listener not started yet, so the queue fills up
    log.info("event %d", i)
listener.start()
q.join()                        # wait until the listener has written every queued record
listener.stop()
assert len(sink.lines) == 100 and DroppingQueueHandler.dropped == 50
print("async logging ok, dropped", DroppingQueueHandler.dropped)
${F}

Flush on shutdown (q.join, then listener.stop), and emit the drop counter as a metric so silent loss becomes visible loss.

## Common mistakes

- **Never reading the future.** Exceptions stay inside it; failed downloads look like successes.
- **Unbounded queues.** Memory grows until the process dies, usually at peak traffic.
- **Assuming cancel() stops a running task.** In Python it does not; in Java cancel(true) only sets the interrupt flag.
- **One shared pool for CPU and IO work.** Slow IO tasks occupy every worker and starve quick CPU tasks. Use separate pools.
- **Blocking inside a pool task on another task in the same pool.** With every worker waiting on queued work, the pool deadlocks.
- **Synchronous logging to a remote sink on the request path.**

## In the interview

Give sizing as a calculation, not a guess: name the core count, the wait-to-compute ratio, the target rate and the latency, and show both formulas agree. Then ask yourself out loud "what happens when the queue is full?" before the interviewer does, and pick a policy that fits the workload. Mention cooperative cancellation and the fact that exceptions live in futures. That combination shows you have run pools in production, not only read about them.`,
    quiz: [
      { q: "8 cores, each IO-bound task waits 90 ms and computes 10 ms. What does cores x (1 + wait/compute) suggest?", options: ["8", "80", "18", "800"], answer: 1, explain: "8 x (1 + 90/10) = 80. Then cross-check against Little's law and any limit the remote service imposes." },
      { q: "A request handler submits work to a saturated pool. Which policy keeps latency predictable for its callers?", options: ["Reject immediately so the client can retry later", "An unbounded queue", "Drop the oldest queued request silently", "Spawn a new thread per request"], answer: 0, explain: "Waiting only grows latency for a request path. Rejecting fast lets callers back off or retry elsewhere." },
      { q: "In Python, what does future.cancel() do to a task that is already running?", options: ["Interrupts the thread immediately", "Raises CancelledError inside the task", "Kills the worker and starts a new one", "Nothing; it returns False, so the task must check a flag to stop"], answer: 3, explain: "cancel() only removes tasks that have not started. Running work must stop cooperatively, for example by checking an Event between chunks." },
    ],
    diagram: {
      nodes: [
        { id: 'exec', label: 'Executor\n+ submit(fn, *args): Future\n+ shutdown()', kind: 'interface' },
        { id: 'pool', label: 'ThreadPoolExecutor\n- max_workers: int\n- queue: Queue', kind: 'class' },
        { id: 'bounded', label: 'BoundedExecutor\n- slots: Semaphore\n- block: bool', kind: 'class' },
        { id: 'future', label: 'Future\n+ result(timeout)\n+ cancel(): bool\n+ add_done_callback(fn)', kind: 'class' },
        { id: 'policy', label: 'RejectionPolicy\nBLOCK\nREJECT\nCALLER_RUNS\nDROP', kind: 'enum' },
        { id: 'qh', label: 'DroppingQueueHandler\n+ enqueue(record)', kind: 'class' },
        { id: 'listener', label: 'QueueListener\n+ start()\n+ stop()', kind: 'class' },
      ],
      edges: [
        { from: 'pool', to: 'exec', label: 'implements' },
        { from: 'bounded', to: 'pool', label: 'has 1' },
        { from: 'bounded', to: 'policy', label: 'uses' },
        { from: 'exec', to: 'future', label: 'creates' },
        { from: 'qh', to: 'listener', label: 'feeds' },
      ],
    },
    practice: ['file-downloader', 'logging-framework'],
  },
  {
    slug: 'plugin-architectures',
    title: 'Plugin Architectures and Extensibility',
    subtitle: 'Registries, versioned interfaces and failure isolation so new features never touch core.',
    level: 'L3',
    body: `## The goal

A plugin architecture lets someone add a feature by adding code, without editing, re-testing or redeploying the core. Interviewers probe it with prompts like "add WhatsApp to the notification system" or "let teams register their own validators". The answer is never a bigger if-chain. It is four cooperating ideas: a stable interface, a registry, a way to construct plugins with their dependencies, and a boundary that stops one broken plugin from taking down the rest.

## The building blocks

### A stable interface
The core depends only on an abstract contract, for example Channel with a send method. This is the open/closed principle made concrete: the core is closed for modification because it only ever talks to the contract, and open for extension because anyone can implement it.

### A registry
A dictionary from name to implementation. Plugins add themselves to it, and the core looks them up by the name found in configuration. A decorator makes registration one line and keeps it next to the class it registers.

### Discovery
How plugin code gets imported in the first place. Inside one codebase, importing a plugins package is enough. Across separately installed packages, Python uses entry points: each package declares "my class lives here" in its metadata, and the host reads that list at start-up with importlib.metadata. Java has ServiceLoader; many frameworks scan a directory. The mechanism differs, the idea is the same: the core never names a concrete plugin.

### Strategy, factory and DI together
Each plugin is a Strategy (interchangeable behaviour behind one interface). The registry plus a build function is a Factory (turn a name into an object). Dependency injection supplies what each plugin needs, such as an HTTP client, a clock or credentials, so plugins never reach for globals and tests can pass fakes.

## Versioned plugin interfaces

The day you change the Channel contract, every third-party plugin breaks. Make the version explicit. The host declares an API version; each plugin declares which version it was written against. The registry accepts plugins with the same major version and rejects others at load time with a clear message, instead of failing mysteriously on the first notification. Add new capabilities as optional methods with defaults (a minor version bump), and reserve major bumps for real breaking changes.

## Isolating failures

A plugin is code you did not write. Assume it will raise, hang or slow down. The host should:

- **Catch per plugin.** One channel raising must not stop delivery on the others.
- **Time-box.** Run plugin calls with a deadline (a thread pool future with a timeout, or a subprocess for untrusted code).
- **Trip a breaker.** After N consecutive failures, disable the plugin for a cool-down period and report it, instead of paying its timeout on every message.
- **Report, do not swallow.** Return per-channel results so the caller and the metrics see exactly what failed.

Real sandboxing (separate processes, containers, restricted permissions) is for untrusted third-party code. For first-party plugins, exception and timeout isolation is usually enough, and you should say which you are choosing.

## Worked example: a pluggable notification system

Requirements: send a message to a user over the channels listed in config; adding a channel must not edit NotificationService; a failing channel must not block the others; plugins written for an incompatible API version are refused.

${F}python
import inspect
from abc import ABC, abstractmethod
from dataclasses import dataclass

API_VERSION = (2, 0)


class Channel(ABC):
    api_version = (2, 0)

    @abstractmethod
    def send(self, user: str, text: str) -> None: ...

    def health(self) -> bool:  # added in 2.0 minor, so it has a default
        return True


REGISTRY: dict[str, type[Channel]] = {}


def channel(name: str):
    """Class decorator: register a Channel under a config name."""
    def register(cls):
        if not issubclass(cls, Channel):
            raise TypeError(f"{cls.__name__} is not a Channel")
        if cls.api_version[0] != API_VERSION[0]:
            raise TypeError(f"{name} targets API {cls.api_version}, host is {API_VERSION}")
        if name in REGISTRY:
            raise ValueError(f"duplicate channel {name}")
        REGISTRY[name] = cls
        return cls
    return register


def build(names: list[str], deps: dict) -> dict[str, Channel]:
    """Factory plus DI: each plugin receives only the dependencies its constructor names."""
    out = {}
    for n in names:
        cls = REGISTRY[n]
        wanted = inspect.signature(cls).parameters
        out[n] = cls(**{k: deps[k] for k in wanted})
    return out


@dataclass
class Breaker:
    limit: int = 3
    failures: int = 0

    @property
    def open(self) -> bool:
        return self.failures >= self.limit


class NotificationService:
    def __init__(self, channels: dict[str, Channel]):
        self.channels = channels
        self.breakers = {n: Breaker() for n in channels}

    def notify(self, user: str, text: str) -> dict[str, str]:
        results = {}
        for name, ch in self.channels.items():
            b = self.breakers[name]
            if b.open:
                results[name] = "skipped: breaker open"
                continue
            try:
                ch.send(user, text)
                b.failures = 0
                results[name] = "sent"
            except Exception as e:      # one bad plugin must not stop the others
                b.failures += 1
                results[name] = f"failed: {e}"
        return results


# ---- plugins: each lives in its own module in a real codebase ----
@channel("email")
class EmailChannel(Channel):
    def __init__(self, outbox):
        self.outbox = outbox

    def send(self, user, text):
        self.outbox.append(("email", user, text))


@channel("sms")
class SmsChannel(Channel):
    def __init__(self, outbox, sms_gateway_up):
        self.outbox, self.up = outbox, sms_gateway_up

    def send(self, user, text):
        if not self.up:
            raise ConnectionError("gateway down")
        self.outbox.append(("sms", user, text))


# a new channel: added later, zero edits above this line
@channel("push")
class PushChannel(Channel):
    def __init__(self, outbox):
        self.outbox = outbox

    def send(self, user, text):
        self.outbox.append(("push", user, text[:40]))


# tests
outbox = []
svc = NotificationService(build(["email", "sms", "push"],
                                {"outbox": outbox, "sms_gateway_up": False}))
r = svc.notify("ana", "Your order shipped")
assert r["email"] == "sent" and r["push"] == "sent" and r["sms"].startswith("failed")
for _ in range(2):
    svc.notify("ana", "again")
assert svc.notify("ana", "x")["sms"] == "skipped: breaker open"

try:
    @channel("fax")
    class FaxChannel(Channel):
        api_version = (1, 4)
        def send(self, user, text): ...
    raise AssertionError("old plugin accepted")
except TypeError as e:
    assert "targets API" in str(e)
print("plugins ok:", sorted(REGISTRY))
${F}

Walk through what happened when push was added: one new class, one decorator line, one config entry. NotificationService, the registry and the other channels were not opened. The failing SMS gateway produced a "failed" result, then tripped its breaker, while email and push kept working. The fax plugin, written for API 1.x, was refused at registration rather than at three in the morning.

## Discovery across packages

When channels ship as separate installable packages, each one declares an entry point in its packaging metadata under a group such as "notify.channels". The host loads them at start-up:

${F}python
from importlib.metadata import entry_points


def load_installed(group: str = "notify.channels") -> list[str]:
    loaded = []
    for ep in entry_points(group=group):
        try:
            ep.load()                  # importing the module runs its @channel decorator
            loaded.append(ep.name)
        except Exception as e:         # a broken package must not stop start-up
            print(f"skipping plugin {ep.name}: {e}")
    return loaded


print("installed plugins:", load_installed())
${F}

Load failures are caught per plugin for the same reason send failures are: one bad package should cost one feature, not the whole service.

## Common mistakes

- **A registry that the core still imports concretely.** If NotificationService imports EmailChannel, nothing is pluggable.
- **Plugins reading globals or environment variables directly.** Inject dependencies so they can be tested and configured per deployment.
- **No version on the contract.** The first interface change breaks every plugin at runtime instead of at load time.
- **A bare try/except that hides failures.** Isolation means catching and reporting, with per-plugin results and metrics.
- **Plugin infrastructure for one implementation.** If there will only ever be one channel, a plain class is better. Build the seam when the second variant is real or clearly coming.
- **Letting plugins mutate shared core state.** Give them inputs and collect outputs; keep invariants in the core.

## In the interview

Name the four parts up front: contract, registry, construction with injected dependencies, and failure isolation. Then demonstrate the payoff live: "Adding push is this one class", and show that the core file did not change. Volunteer versioning and the breaker before you are asked; they are what turn a textbook Strategy answer into a design someone could run for years.`,
    quiz: [
      { q: "A third-party channel plugin was written for API 1.x and the host is on 2.0. Where should this be caught?", options: ["When the first notification fails", "At registration, by comparing major versions", "Never; plugins should adapt themselves", "In a code review of the core"], answer: 1, explain: "Checking the declared major version at load time turns a mysterious runtime failure into a clear, early rejection." },
      { q: "The SMS gateway is down and every send raises. What should NotificationService do?", options: ["Stop sending on all channels until SMS recovers", "Retry SMS forever before trying other channels", "Report SMS as failed, keep sending on other channels, and trip a breaker after repeated failures", "Swallow the exception and report success"], answer: 2, explain: "Per-plugin isolation keeps healthy channels working, and the breaker stops paying for a known-bad plugin on every message." },
      { q: "What is the role of dependency injection in a plugin system?", options: ["Plugins receive collaborators like clients and clocks from the host, so they avoid globals and can be tested with fakes", "It discovers installed plugin packages", "It replaces the registry", "It versions the plugin interface"], answer: 0, explain: "DI handles construction: the host supplies what each plugin needs. Discovery, registration and versioning are separate concerns." },
    ],
    diagram: {
      nodes: [
        { id: 'svc', label: 'NotificationService\n- breakers: dict\n+ notify(user, text)', kind: 'class' },
        { id: 'channel', label: 'Channel\n- api_version: tuple\n+ send(user, text)\n+ health(): bool', kind: 'interface' },
        { id: 'registry', label: 'ChannelRegistry\n- REGISTRY: dict\n+ channel(name)\n+ build(names, deps)', kind: 'class' },
        { id: 'email', label: 'EmailChannel\n- outbox', kind: 'class' },
        { id: 'sms', label: 'SmsChannel\n- gateway', kind: 'class' },
        { id: 'push', label: 'PushChannel\n- outbox', kind: 'class' },
        { id: 'breaker', label: 'Breaker\n- limit: int\n- failures: int\n+ open: bool', kind: 'class' },
      ],
      edges: [
        { from: 'svc', to: 'channel', label: 'uses 1..*' },
        { from: 'svc', to: 'breaker', label: 'has 1..*' },
        { from: 'registry', to: 'channel', label: 'creates' },
        { from: 'email', to: 'channel', label: 'implements' },
        { from: 'sms', to: 'channel', label: 'implements' },
        { from: 'push', to: 'channel', label: 'implements' },
      ],
    },
    practice: ['dependency-injection-framework', 'notification-system'],
  },
];
