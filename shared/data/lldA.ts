import type { Problem } from '../types';

// Generated content: 8 core LLD problems.
export const lldA: Problem[] = [
  {
    slug: "parking-lot",
    title: "Parking Lot",
    kind: 'LLD',
    difficulty: "Medium",
    tags: ["oop", "strategy-pattern", "concurrency", "solid", "extensibility"],
    companies: ["Amazon", "Google", "Microsoft", "Uber", "Flipkart"],
    summary: "Multi-floor parking lot with typed spots, tickets, pluggable pricing and safe concurrent entry.",
    statement: `Design the software for a multi-floor parking lot. Each floor has spots of different sizes (small, compact, large). Vehicles (motorcycles, cars, trucks) enter through gates, receive a ticket bound to an allocated spot, and pay on exit based on how long they stayed.

Focus on the object model and the allocation/pricing logic, not hardware. Your design must stay correct when many gates issue tickets at the same instant, and must let the business add new vehicle types, spot types and pricing rules without rewriting the core.`,
    functional: [
      "Support multiple floors, each with a configurable number of small, compact and large spots",
      "Support vehicle types: motorcycle, car, truck, with a defined spot-fit rule",
      "On entry, allocate the best-fitting free spot (smallest fitting size, lowest floor first) and issue a ticket",
      "Reject entry when no fitting spot exists, and reject a vehicle that is already parked",
      "On exit, compute the fee from the ticket and exit time, free the spot and close the ticket",
      "Pricing is pluggable: hourly per vehicle type by default; flat, weekend or surge rules must be addable",
      "Report available spot counts per type and per floor (for display boards)",
      "Support multiple entry and exit gates operating concurrently",
    ],
    nonFunctional: [
      "No two vehicles may ever be allocated the same spot (strong consistency on allocation)",
      "Allocation must be O(1) or O(log n) per request, not a full scan of thousands of spots",
      "Open for extension: new vehicle, spot or pricing types without modifying ParkingLot",
      "Fee calculation must be deterministic and auditable (store entry time, rate used)",
      "Thread-safe under concurrent gates",
    ],
    clarifyingQuestions: [
      { q: "Can a smaller vehicle use a bigger spot?", a: "Yes. Motorcycle fits small/compact/large, car fits compact/large, truck only large. Prefer the smallest fitting spot." },
      { q: "How is the fee computed?", a: "Per started hour, minimum one hour, rate depends on vehicle type. Pricing must be swappable." },
      { q: "Is there one lot or many?", a: "One lot with several floors for this round; mention how it extends to many lots." },
      { q: "Do we need reservations or EV charging?", a: "Out of scope initially, but the design should not block them." },
      { q: "How do customers pay?", a: "Assume payment succeeds through an external payment service; model it behind an interface." },
      { q: "Do we track spots by floor for display boards?", a: "Yes, available counts per floor and type." },
    ],
    hints: [
      "Separate what the lot must do on entry and exit from how it is priced and how a spot is chosen. List the nouns in the problem.",
      "Core entities: ParkingLot, Floor, ParkingSpot, Vehicle, Ticket, plus enums VehicleType and SpotType.",
      "ParkingLot has many Floors; a Floor has many Spots; a Ticket references one Vehicle and one Spot. Keep active tickets in a map keyed by ticket id and by plate.",
      "Pricing varies independently of the lot: make PricingStrategy an interface. Spot selection is another strategy. A factory can create vehicles from a type.",
      "Two gates can pick the same free spot. Guard allocation with a lock (or per-type free queues with atomic poll), and make \"find + mark occupied\" a single critical section.",
      "Keep free spots in per-type queues/heaps ordered by (floor, spot) so allocation is O(log n), and so a new SpotType is just a new queue.",
    ],
    sections: [
      { title: "Entities and classes", body: `- \`ParkingLot\` - facade: \`park(vehicle, now)\`, \`unpark(ticket_id, now)\`, \`available(type)\`
- \`Floor\` - number and its \`ParkingSpot\`s
- \`ParkingSpot\` - id, floor, \`SpotType\`, occupied flag
- \`Vehicle\` - plate, \`VehicleType\`
- \`Ticket\` - id, plate, spot id, entry time (and later exit time, fee)
- \`PricingStrategy\` (interface) with \`HourlyPricing\`, \`FlatPricing\`, \`SurgePricing\`
- \`SpotAllocationStrategy\` (interface) - nearest / smallest-fit
- Enums: \`VehicleType {MOTORCYCLE, CAR, TRUCK}\`, \`SpotType {SMALL, COMPACT, LARGE}\`` },
      { title: "Class relationships", body: `- \`ParkingLot\` **has 1..*** \`Floor\` (composition); \`Floor\` **has 1..*** \`ParkingSpot\`
- \`ParkingLot\` **uses** \`PricingStrategy\` and \`SpotAllocationStrategy\` (injected, aggregation)
- \`ParkingLot\` **creates** \`Ticket\`; \`Ticket\` **references** one \`ParkingSpot\` and one \`Vehicle\`
- \`HourlyPricing\` **implements** \`PricingStrategy\`
- Fit rule lives in one table, not in vehicle subclasses:

\`\`\`
FITS = { MOTORCYCLE: [SMALL, COMPACT, LARGE],
         CAR:        [COMPACT, LARGE],
         TRUCK:      [LARGE] }
\`\`\`` },
      { title: "Design patterns", body: `- **Strategy** - pricing (\`HourlyPricing\`, \`WeekendPricing\`) and spot selection are swappable at runtime
- **Factory** - \`VehicleFactory.create(type, plate)\` hides construction when vehicles get subtype-specific data
- **Singleton (careful)** - one \`ParkingLot\` per process is common in answers; prefer dependency injection so tests can build many lots
- **Observer** - display boards and the payment/audit service subscribe to \`SpotFreed\` / \`SpotTaken\` events
- **Facade** - \`ParkingLot\` hides floors, queues and pricing from gates` },
      { title: "SOLID principles", body: `- **S**: \`ParkingLot\` orchestrates; pricing math is in \`PricingStrategy\`; allocation in its own class
- **O**: adding \`EVSpot\` or \`SurgePricing\` means a new class plus a table entry, no edits to \`park()\`
- **L**: any \`PricingStrategy\` can replace another; never \`isinstance\` checks inside the lot
- **I**: gates need \`park/unpark\`; display boards need only \`available()\` - separate read interface
- **D**: lot depends on the \`PricingStrategy\` abstraction, injected via constructor` },
      { title: "API design", body: `\`\`\`
POST /lots/{lotId}/entries        {plate, vehicleType, gateId}  -> 201 {ticketId, spotId, floor, entryTime}
                                                                  -> 409 already parked | 503 lot full
POST /lots/{lotId}/exits          {ticketId, gateId}            -> 200 {fee, durationMin}
POST /tickets/{ticketId}/payments {method}                      -> 200 {status}
GET  /lots/{lotId}/availability                                 -> {floor: {SMALL: n, COMPACT: n, LARGE: n}}
\`\`\`
Use an \`Idempotency-Key\` header on entry so a retried gate request does not allocate twice.` },
      { title: "Database schema", body: `\`\`\`sql
spots(id PK, lot_id, floor, type, status, version)        -- index (lot_id, type, status, floor)
tickets(id PK, lot_id, plate, spot_id FK, entry_at, exit_at, fee, status)
  -- partial unique index: one ACTIVE ticket per (lot_id, plate)
  -- partial unique index: one ACTIVE ticket per spot_id
payments(id PK, ticket_id FK, amount, method, status, created_at)
pricing_rules(id PK, lot_id, vehicle_type, rate_per_hour, valid_from, valid_to)
\`\`\`
The unique indexes are the last line of defence against double allocation even if application locking fails.` },
      { title: "Edge cases", body: `- Lot full for that vehicle type but free spots of a smaller type exist - reject, do not squeeze
- Same plate tries to enter twice (cloned plate / gate retry)
- Exit with unknown or already-closed ticket; lost ticket (charge daily max, look up by plate)
- Duration exactly on the hour boundary; stays across midnight or a rate change
- Spot under maintenance - must be excluded from free queues
- Clock skew between gates - use server time, not gate time` },
      { title: "Concurrency considerations", body: `- The race: two gates both see spot 12 free and both take it. "Find free spot" and "mark occupied" must be **atomic**.
- Single process: one lock around allocate/release (simple, correct; throughput is fine for a lot).
- Finer: one lock or \`ConcurrentLinkedQueue\` per \`SpotType\`; \`poll()\` is atomic so no global lock.
- Database: \`UPDATE spots SET status='OCCUPIED', version=version+1 WHERE id=? AND status='FREE'\` and check rows affected (optimistic locking), or \`SELECT ... FOR UPDATE SKIP LOCKED\` to grab the next free spot.
- Release must be idempotent - double exit events must not push a spot twice onto the free queue.` },
      { title: "Implementation challenges", body: `- Getting O(log n) allocation: per-type min-heaps keyed by \`(floor, spot_no)\` instead of scanning floors
- Keeping in-memory free queues consistent with the DB after a crash - rebuild from \`spots\` on startup
- Money: use integer cents/paise, never floats
- Time: inject a clock so pricing is testable
- Avoid the \`Vehicle\` subclass explosion - behaviour that varies only by data belongs in tables` },
    ],
    reference: {
      nodes: [
        { id: "lot", kind: "class", label: "ParkingLot\n- floors: List<Floor>\n- active: Map<id, Ticket>\n+ park(v, now): Ticket\n+ unpark(ticketId, now): int\n+ available(type): int" },
        { id: "floor", kind: "class", label: "Floor\n- number: int\n- spots: List<ParkingSpot>" },
        { id: "spot", kind: "class", label: "ParkingSpot\n- id: str\n- type: SpotType\n- free: bool\n+ canFit(v): bool" },
        { id: "vehicle", kind: "class", label: "Vehicle\n- plate: str\n- type: VehicleType" },
        { id: "ticket", kind: "class", label: "Ticket\n- id: str\n- spotId: str\n- entryTime: int\n- plate: str" },
        { id: "pricing", kind: "interface", label: "PricingStrategy\n+ fee(ticket, exitTime): int" },
        { id: "hourly", kind: "class", label: "HourlyPricing\n- rates: Map<VehicleType, int>\n+ fee(ticket, exitTime): int" },
        { id: "alloc", kind: "interface", label: "SpotAllocationStrategy\n+ select(v, freeSpots): ParkingSpot" },
        { id: "vtype", kind: "enum", label: "VehicleType\nMOTORCYCLE\nCAR\nTRUCK" },
        { id: "stype", kind: "enum", label: "SpotType\nSMALL\nCOMPACT\nLARGE" },
      ],
      edges: [
        { from: "lot", to: "floor", label: "has 1..*" },
        { from: "floor", to: "spot", label: "has 1..*" },
        { from: "lot", to: "ticket", label: "creates" },
        { from: "lot", to: "pricing", label: "uses" },
        { from: "lot", to: "alloc", label: "uses" },
        { from: "hourly", to: "pricing", label: "implements" },
        { from: "ticket", to: "spot", label: "references" },
        { from: "ticket", to: "vehicle", label: "for" },
        { from: "vehicle", to: "vtype", label: "uses" },
        { from: "spot", to: "stype", label: "uses" },
      ],
    },
    rubric: [
      { dimension: "Requirement coverage", keywords: ["floor", "spot", "ticket", "vehicle", "fee", "exit", "entry", "available"] },
      { dimension: "Class design", keywords: ["parkinglot", "parkingspot", "ticket", "vehicletype", "spottype", "enum", "floor"] },
      { dimension: "Design patterns", keywords: ["strategy", "pricingstrategy", "factory", "observer", "facade", "singleton"] },
      { dimension: "SOLID principles", keywords: ["open/closed", "open closed", "single responsibility", "dependency injection", "interface", "solid"] },
      { dimension: "Concurrency", keywords: ["lock", "mutex", "synchronized", "atomic", "optimistic", "race", "thread", "for update"] },
      { dimension: "Database design", keywords: ["index", "unique", "foreign key", "tickets", "spots", "status"] },
      { dimension: "API design", keywords: ["post", "get", "idempotency", "409", "entries", "exits"] },
      { dimension: "Trade-offs", keywords: ["trade-off", "tradeoff", "heap", "queue", "o(log", "scan", "in-memory"] },
    ],
    followUps: [
      "Add EV charging spots that cars may use only if they are electric. What changes?",
      "Two gates request the last compact spot at the same millisecond. Walk me through what happens in your code and in the database.",
      "Business wants weekend pricing and a daily cap. How do you add it without touching ParkingLot?",
      "How would you support reservations made an hour in advance?",
      "The lot has 50,000 spots across 10 floors. How does your allocation scale?",
      "A customer loses their ticket. How does exit work?",
      "How do you extend this to 500 lots managed by one backend?",
      "Should motorcycles be allowed to take large spots when the lot is nearly full of trucks? How would you make that policy configurable?",
    ],
    code: {
      python: {
        starter: `from enum import Enum


class VehicleType(Enum):
    MOTORCYCLE = 1
    CAR = 2
    TRUCK = 3


class SpotType(Enum):
    SMALL = 1
    COMPACT = 2
    LARGE = 3


class Vehicle:
    def __init__(self, plate: str, vtype: VehicleType):
        self.plate = plate
        self.vtype = vtype


class Ticket:
    def __init__(self, ticket_id: str, plate: str, vtype: VehicleType, spot_id: str, entry_time: int):
        self.ticket_id = ticket_id
        self.plate = plate
        self.vtype = vtype
        self.spot_id = spot_id
        self.entry_time = entry_time


class PricingStrategy:
    def fee(self, ticket: Ticket, exit_time: int) -> int:
        """Return the fee in whole currency units for a stay from ticket.entry_time to exit_time (seconds)."""
        raise NotImplementedError


class HourlyPricing(PricingStrategy):
    """Charge rate[vtype] per started hour, minimum one hour.
    Default rates: MOTORCYCLE 10, CAR 20, TRUCK 40."""

    def __init__(self, rates=None):
        raise NotImplementedError

    def fee(self, ticket: Ticket, exit_time: int) -> int:
        raise NotImplementedError


class ParkingLot:
    """Fit rule: MOTORCYCLE -> SMALL, COMPACT, LARGE; CAR -> COMPACT, LARGE; TRUCK -> LARGE.
    Allocate the smallest fitting spot type, then lowest floor, then lowest spot index.
    Spot ids are f"F{floor}-{type.name}-{i}" with i starting at 1. Must be thread-safe."""

    def __init__(self, pricing: PricingStrategy = None):
        raise NotImplementedError

    def add_floor(self, floor: int, counts: dict) -> None:
        """counts maps SpotType -> number of spots on this floor."""
        raise NotImplementedError

    def park(self, vehicle: Vehicle, now: int):
        """Return a Ticket, or None if no fitting spot. Raise ValueError if the plate is already parked."""
        raise NotImplementedError

    def unpark(self, ticket_id: str, now: int) -> int:
        """Free the spot and return the fee. Raise KeyError for unknown or closed tickets."""
        raise NotImplementedError

    def available(self, spot_type: SpotType) -> int:
        """Number of free spots of this type across all floors."""
        raise NotImplementedError
`,
        solution: `import heapq
import itertools
import math
import threading
from enum import Enum


class VehicleType(Enum):
    MOTORCYCLE = 1
    CAR = 2
    TRUCK = 3


class SpotType(Enum):
    SMALL = 1
    COMPACT = 2
    LARGE = 3


FITS = {
    VehicleType.MOTORCYCLE: [SpotType.SMALL, SpotType.COMPACT, SpotType.LARGE],
    VehicleType.CAR: [SpotType.COMPACT, SpotType.LARGE],
    VehicleType.TRUCK: [SpotType.LARGE],
}


class Vehicle:
    def __init__(self, plate: str, vtype: VehicleType):
        self.plate = plate
        self.vtype = vtype


class Ticket:
    def __init__(self, ticket_id: str, plate: str, vtype: VehicleType, spot_id: str, entry_time: int):
        self.ticket_id = ticket_id
        self.plate = plate
        self.vtype = vtype
        self.spot_id = spot_id
        self.entry_time = entry_time


class PricingStrategy:
    def fee(self, ticket: Ticket, exit_time: int) -> int:
        raise NotImplementedError


class HourlyPricing(PricingStrategy):
    def __init__(self, rates=None):
        self.rates = rates or {VehicleType.MOTORCYCLE: 10, VehicleType.CAR: 20, VehicleType.TRUCK: 40}

    def fee(self, ticket: Ticket, exit_time: int) -> int:
        hours = max(1, math.ceil((exit_time - ticket.entry_time) / 3600))
        return hours * self.rates[ticket.vtype]


class ParkingLot:
    def __init__(self, pricing: PricingStrategy = None):
        self.pricing = pricing or HourlyPricing()
        self.free = {t: [] for t in SpotType}      # SpotType -> heap of (floor, i, spot_id)
        self.spot_key = {}                          # spot_id -> heap entry, to push back on release
        self.active = {}                            # ticket_id -> Ticket
        self.parked = set()                         # plates currently inside
        self.ids = itertools.count(1)
        self.lock = threading.Lock()

    def add_floor(self, floor: int, counts: dict) -> None:
        with self.lock:
            for stype, n in counts.items():
                for i in range(1, n + 1):
                    entry = (floor, i, f"F{floor}-{stype.name}-{i}")
                    self.spot_key[entry[2]] = (stype, entry)
                    heapq.heappush(self.free[stype], entry)

    def park(self, vehicle: Vehicle, now: int):
        with self.lock:  # find + occupy must be one critical section
            if vehicle.plate in self.parked:
                raise ValueError(f"{vehicle.plate} already parked")
            for stype in FITS[vehicle.vtype]:
                if self.free[stype]:
                    _, _, spot_id = heapq.heappop(self.free[stype])
                    t = Ticket(f"T{next(self.ids)}", vehicle.plate, vehicle.vtype, spot_id, now)
                    self.active[t.ticket_id] = t
                    self.parked.add(vehicle.plate)
                    return t
            return None

    def unpark(self, ticket_id: str, now: int) -> int:
        with self.lock:
            t = self.active.pop(ticket_id)  # KeyError if unknown/closed
            self.parked.discard(t.plate)
            stype, entry = self.spot_key[t.spot_id]
            heapq.heappush(self.free[stype], entry)
        return self.pricing.fee(t, now)

    def available(self, spot_type: SpotType) -> int:
        with self.lock:
            return len(self.free[spot_type])
`,
        tests: `import threading


def _lot(small=1, compact=1, large=1, pricing=None):
    lot = ParkingLot(pricing)
    lot.add_floor(0, {SpotType.SMALL: small, SpotType.COMPACT: compact, SpotType.LARGE: large})
    return lot


def test_smallest_fitting_spot():
    lot = _lot()
    assert lot.park(Vehicle("M1", VehicleType.MOTORCYCLE), 0).spot_id == "F0-SMALL-1"
    assert lot.park(Vehicle("C1", VehicleType.CAR), 0).spot_id == "F0-COMPACT-1"
    assert lot.park(Vehicle("C2", VehicleType.CAR), 0).spot_id == "F0-LARGE-1"
    assert lot.park(Vehicle("T1", VehicleType.TRUCK), 0) is None


def test_lowest_floor_first():
    lot = ParkingLot()
    lot.add_floor(2, {SpotType.COMPACT: 1})
    lot.add_floor(1, {SpotType.COMPACT: 1})
    assert lot.park(Vehicle("C1", VehicleType.CAR), 0).spot_id == "F1-COMPACT-1"


def test_hourly_fee_rounds_up():
    lot = _lot()
    t = lot.park(Vehicle("C1", VehicleType.CAR), 0)
    assert lot.unpark(t.ticket_id, 90 * 60) == 40
    t2 = lot.park(Vehicle("T1", VehicleType.TRUCK), 0)
    assert lot.unpark(t2.ticket_id, 60) == 40


def test_unpark_frees_spot_and_closes_ticket():
    lot = _lot(small=0, compact=1, large=0)
    t = lot.park(Vehicle("C1", VehicleType.CAR), 0)
    assert lot.available(SpotType.COMPACT) == 0
    lot.unpark(t.ticket_id, 10)
    assert lot.available(SpotType.COMPACT) == 1
    try:
        lot.unpark(t.ticket_id, 20)
        assert False, "closed ticket must raise"
    except KeyError:
        pass


def test_duplicate_plate_rejected():
    lot = _lot(compact=2)
    lot.park(Vehicle("C1", VehicleType.CAR), 0)
    try:
        lot.park(Vehicle("C1", VehicleType.CAR), 5)
        assert False, "duplicate plate must raise"
    except ValueError:
        pass


def test_custom_pricing_strategy():
    class Flat(PricingStrategy):
        def fee(self, ticket, exit_time):
            return 99
    lot = _lot(pricing=Flat())
    t = lot.park(Vehicle("C1", VehicleType.CAR), 0)
    assert lot.unpark(t.ticket_id, 10 ** 6) == 99


def test_concurrent_parking_no_double_allocation():
    lot = _lot(small=0, compact=20, large=0)
    spots, errors = [], []

    def worker(i):
        try:
            t = lot.park(Vehicle(f"P{i}", VehicleType.CAR), 0)
            if t:
                spots.append(t.spot_id)
        except Exception as e:
            errors.append(e)

    threads = [threading.Thread(target=worker, args=(i,)) for i in range(50)]
    for th in threads:
        th.start()
    for th in threads:
        th.join()
    assert not errors
    assert len(spots) == 20 and len(set(spots)) == 20
`,
      },
      java: `import java.util.*;

public class Main {
    enum VehicleType { MOTORCYCLE, CAR, TRUCK }
    enum SpotType { SMALL, COMPACT, LARGE }

    record Vehicle(String plate, VehicleType type) {}
    record Ticket(String id, String plate, VehicleType type, String spotId, long entryTime) {}

    interface PricingStrategy { long fee(Ticket t, long exitTime); }

    static class HourlyPricing implements PricingStrategy {
        public long fee(Ticket t, long exitTime) { throw new UnsupportedOperationException("TODO"); }
    }

    static class ParkingLot {
        private final PricingStrategy pricing;
        ParkingLot(PricingStrategy pricing) { this.pricing = pricing; }
        void addFloor(int floor, Map<SpotType, Integer> counts) { throw new UnsupportedOperationException("TODO"); }
        /** Returns null when no fitting spot. Must be thread-safe. */
        synchronized Ticket park(Vehicle v, long now) { throw new UnsupportedOperationException("TODO"); }
        synchronized long unpark(String ticketId, long now) { throw new UnsupportedOperationException("TODO"); }
        int available(SpotType type) { throw new UnsupportedOperationException("TODO"); }
    }

    public static void main(String[] args) {
        ParkingLot lot = new ParkingLot(new HourlyPricing());
        System.out.println("Parking lot skeleton ready: implement addFloor, park, unpark, available");
    }
}
`,
      cpp: `#include <iostream>
#include <map>
#include <mutex>
#include <optional>
#include <stdexcept>
#include <string>

enum class VehicleType { MOTORCYCLE, CAR, TRUCK };
enum class SpotType { SMALL, COMPACT, LARGE };

struct Vehicle { std::string plate; VehicleType type; };
struct Ticket { std::string id, plate; VehicleType type; std::string spotId; long entryTime; };

class PricingStrategy {
public:
    virtual ~PricingStrategy() = default;
    virtual long fee(const Ticket& t, long exitTime) const = 0;
};

class HourlyPricing : public PricingStrategy {
public:
    long fee(const Ticket&, long) const override { throw std::logic_error("TODO"); }
};

class ParkingLot {
    const PricingStrategy& pricing;
    std::mutex mu;
public:
    explicit ParkingLot(const PricingStrategy& p) : pricing(p) {}
    void addFloor(int, const std::map<SpotType, int>&) { throw std::logic_error("TODO"); }
    std::optional<Ticket> park(const Vehicle&, long) { throw std::logic_error("TODO"); }
    long unpark(const std::string&, long) { throw std::logic_error("TODO"); }
    int available(SpotType) { throw std::logic_error("TODO"); }
};

int main() {
    HourlyPricing pricing;
    ParkingLot lot(pricing);
    std::cout << "Parking lot skeleton ready: implement addFloor, park, unpark, available\\n";
}
`,
    },
    next: ["elevator", "amazon-locker"],
  },
  {
    slug: "splitwise",
    title: "Splitwise",
    kind: 'LLD',
    difficulty: "Medium",
    tags: ["oop", "strategy-pattern", "design-patterns", "database-indexing", "extensibility"],
    companies: ["Amazon", "Flipkart", "Atlassian", "PhonePe", "Razorpay"],
    summary: "Expense sharing with equal, exact and percentage splits, pairwise balances and debt simplification.",
    statement: `Design an expense-sharing service like Splitwise. Users add expenses that one person paid and several people share. The share can be split equally, by exact amounts, or by percentages. The system maintains who owes whom and lets users settle up.

Interviewers expect a clean split-strategy model, exact money handling (no floating point drift), a balance representation that answers "what does A owe B?" in O(1), and a debt-simplification feature that minimises the number of transfers inside a group.`,
    functional: [
      "Register users and create groups of users",
      "Add an expense: payer, total amount, participants, split type (EQUAL, EXACT, PERCENT)",
      "Validate splits: exact shares must sum to the total, percentages must sum to 100",
      "Distribute rounding remainders deterministically so shares always sum to the total",
      "Show the net balance between any two users and a user's overall balance sheet",
      "Record a settlement payment between two users",
      "Simplify debts in a group to a small set of transfers with the same net effect",
      "Keep an expense history per user and per group",
    ],
    nonFunctional: [
      "Money is exact: integer minor units (paise/cents), never floats",
      "Balance lookups O(1); adding an expense O(participants)",
      "New split types (shares, adjustment) addable without editing the expense service",
      "Expense creation is atomic: either all balance updates apply or none",
      "Auditable: balances are derivable from the immutable expense ledger",
    ],
    clarifyingQuestions: [
      { q: "What currency and precision?", a: "Single currency, amounts as integer minor units (cents). Multi-currency is a follow-up." },
      { q: "Must the payer be a participant?", a: "Not necessarily; a payer may pay for others only." },
      { q: "How is the remainder of an equal split handled?", a: "Give the extra cent(s) to the first participants in order; shares must sum exactly to the total." },
      { q: "Do we need groups or just pairwise balances?", a: "Both: balances are pairwise, groups scope expenses and simplification." },
      { q: "Can expenses be edited or deleted?", a: "Yes, as a follow-up: model it as a reversing entry in the ledger." },
      { q: "Is debt simplification required to be optimal?", a: "Minimum transfers is NP-hard; a greedy max-creditor/max-debtor match is acceptable." },
    ],
    hints: [
      "Separate the ledger (expenses, settlements) from the derived state (who owes whom).",
      "Entities: User, Group, Expense, Split, Settlement, and a BalanceSheet. Splits are per-participant amounts.",
      "An Expense has one payer and many Splits. Balances can be a map balance[a][b] = amount b owes a, kept antisymmetric.",
      "Split computation differs by type: EqualSplit, ExactSplit, PercentSplit behind a SplitStrategy interface, selected by a factory.",
      "Two expenses touching the same pair must not lose updates: apply all balance deltas of one expense inside one transaction or lock.",
      "Simplification: compute each user's net, then repeatedly match the largest creditor with the largest debtor using two heaps.",
    ],
    sections: [
      { title: "Entities and classes", body: `- \`User\` - id, name, contact
- \`Group\` - id, members, expenses
- \`Expense\` - id, payer, amount (cents), split type, list of \`Split\`, created_at
- \`Split\` - user, amount owed for this expense
- \`SplitStrategy\` (interface) - \`EqualSplit\`, \`ExactSplit\`, \`PercentSplit\`
- \`BalanceSheet\` - \`net[a][b]\` (positive: b owes a)
- \`Settlement\` - payer, payee, amount
- \`ExpenseService\` / \`Splitwise\` - facade that validates, records and updates balances` },
      { title: "Class relationships", body: `- \`Expense\` **has 1..*** \`Split\`; \`Expense\` **paid by** one \`User\`
- \`Group\` **has 2..*** \`User\` and **has 0..*** \`Expense\`
- \`ExpenseService\` **uses** \`SplitStrategy\` (chosen by \`SplitStrategyFactory\`) and **updates** \`BalanceSheet\`
- \`EqualSplit\`, \`ExactSplit\`, \`PercentSplit\` **implement** \`SplitStrategy\`
- Update rule for an expense paid by P with shares s_u:

\`\`\`
for u, s in shares: if u != P: net[P][u] += s; net[u][P] -= s
\`\`\`` },
      { title: "Design patterns", body: `- **Strategy** - one class per split type, all returning \`Map<User, cents>\` that sums to the total
- **Factory** - \`SplitStrategyFactory.of(type)\` maps the request enum to a strategy
- **Observer** - notify participants when an expense is added or a settlement recorded
- **Command / Event sourcing (lite)** - expenses and settlements are immutable ledger entries; balances are a projection that can be rebuilt` },
      { title: "SOLID principles", body: `- **S**: split math in strategies, persistence in repositories, notification in a notifier
- **O**: a new \`ShareSplit\` (2:1:1 ratios) is a new class registered in the factory
- **L**: every strategy honours the contract "returns shares that sum to amount or raises"
- **I**: read APIs (balances, history) separate from write APIs (add expense, settle)
- **D**: \`ExpenseService\` depends on \`SplitStrategy\` and \`BalanceRepository\` abstractions` },
      { title: "API design", body: `\`\`\`
POST /groups                                {name, memberIds}
POST /expenses                              {groupId?, paidBy, amount, splitType, participants, values?}
     -> 201 {expenseId, shares: {userId: amount}}  | 400 invalid split
GET  /users/{id}/balances                   -> [{userId, amount}]   (+ they owe you, - you owe)
GET  /groups/{id}/simplified-debts          -> [{from, to, amount}]
POST /settlements                           {from, to, amount}
GET  /users/{id}/activity?cursor=           paginated ledger
\`\`\`` },
      { title: "Database schema", body: `\`\`\`sql
users(id PK, name, email UNIQUE)
groups(id PK, name) ; group_members(group_id, user_id, PK(group_id, user_id))
expenses(id PK, group_id, paid_by FK, amount BIGINT, split_type, created_at, deleted_at)
expense_splits(expense_id FK, user_id FK, amount BIGINT, PK(expense_id, user_id))
settlements(id PK, group_id, from_user, to_user, amount BIGINT, created_at)
balances(user_a, user_b, amount BIGINT, version, PK(user_a, user_b))  -- store only a < b
\`\`\`
Store each pair once (\`user_a < user_b\`, signed amount) so there is a single row to lock per pair. Index \`expense_splits(user_id)\` for activity feeds.` },
      { title: "Edge cases", body: `- 100 split three ways: 34/33/33 - remainder must go somewhere deterministic
- Exact amounts do not sum to the total; percentages sum to 99.99
- Payer not in participants; participant listed twice; zero or negative amount
- Settlement larger than the debt (flips direction - allowed or rejected?)
- User leaves a group with a non-zero balance
- Simplification must not create a transfer between users who were never in the group` },
      { title: "Concurrency considerations", body: `- Two expenses for the same pair at once can cause lost updates on \`balances\`. Apply all deltas of one expense in **one DB transaction**.
- Lock pair rows in a **consistent order** (sorted user ids) to avoid deadlocks between expenses touching (A,B) and (B,A).
- Optimistic alternative: \`version\` column, retry on conflict.
- Or skip stored balances entirely and compute from the ledger with a materialised view - no write contention, slower reads.
- Idempotency key on \`POST /expenses\` so a retried mobile request does not double-charge.` },
      { title: "Implementation challenges", body: `- Rounding: compute floor shares, then hand out the remaining cents one by one
- Percent splits: compute \`amount * pct // 100\` in integers (use basis points for 12.5%)
- Simplification is NP-hard for the true minimum; greedy gives at most n-1 transfers
- Keeping balances consistent after an expense is edited: reverse the old splits, apply the new
- Multi-currency would need per-currency balances, not conversion at write time` },
    ],
    reference: {
      nodes: [
        { id: "svc", kind: "class", label: "Splitwise\n- users: Map<id, User>\n- balances: BalanceSheet\n+ addExpense(payer, amt, users, type)\n+ settle(from, to, amt)\n+ simplify(): List<Transfer>" },
        { id: "user", kind: "class", label: "User\n- id: str\n- name: str" },
        { id: "group", kind: "class", label: "Group\n- id: str\n- members: List<User>" },
        { id: "expense", kind: "class", label: "Expense\n- id: str\n- paidBy: User\n- amount: long\n- splits: List<Split>" },
        { id: "split", kind: "class", label: "Split\n- user: User\n- amount: long" },
        { id: "strategy", kind: "interface", label: "SplitStrategy\n+ split(amount, users, values): Map<User, long>" },
        { id: "equal", kind: "class", label: "EqualSplit\n+ split(...)" },
        { id: "exact", kind: "class", label: "ExactSplit\n+ split(...)" },
        { id: "percent", kind: "class", label: "PercentSplit\n+ split(...)" },
        { id: "sheet", kind: "class", label: "BalanceSheet\n- net: Map<User, Map<User, long>>\n+ apply(payer, shares)\n+ between(a, b): long" },
        { id: "stype", kind: "enum", label: "SplitType\nEQUAL\nEXACT\nPERCENT" },
      ],
      edges: [
        { from: "svc", to: "user", label: "has 0..*" },
        { from: "svc", to: "sheet", label: "has 1" },
        { from: "svc", to: "strategy", label: "uses" },
        { from: "svc", to: "expense", label: "creates" },
        { from: "group", to: "user", label: "has 2..*" },
        { from: "expense", to: "split", label: "has 1..*" },
        { from: "split", to: "user", label: "owed by" },
        { from: "equal", to: "strategy", label: "implements" },
        { from: "exact", to: "strategy", label: "implements" },
        { from: "percent", to: "strategy", label: "implements" },
        { from: "expense", to: "stype", label: "uses" },
      ],
    },
    rubric: [
      { dimension: "Requirement coverage", keywords: ["equal", "exact", "percent", "balance", "settle", "simplify", "group"] },
      { dimension: "Class design", keywords: ["expense", "split", "user", "group", "balancesheet", "balance", "settlement"] },
      { dimension: "Design patterns", keywords: ["strategy", "splitstrategy", "factory", "observer", "ledger", "event sourcing"] },
      { dimension: "SOLID principles", keywords: ["open/closed", "open closed", "single responsibility", "interface", "dependency inversion"] },
      { dimension: "Database design", keywords: ["expense_splits", "balances", "index", "foreign key", "bigint", "transaction"] },
      { dimension: "Concurrency", keywords: ["transaction", "lock", "lost update", "optimistic", "version", "idempotency", "deadlock"] },
      { dimension: "Trade-offs", keywords: ["cents", "paise", "integer", "rounding", "remainder", "greedy", "np-hard", "heap"] },
      { dimension: "API design", keywords: ["post", "get", "expenses", "settlements", "balances", "idempotency"] },
    ],
    followUps: [
      "Why not store amounts as doubles? Show me a bug that would cause.",
      "Add a \"shares\" split type (2:1:1). Which classes change?",
      "An expense was entered wrongly and is edited a week later. How do balances stay correct?",
      "Two people add expenses involving each other at the same moment. How do you avoid a lost update?",
      "Explain your debt simplification algorithm. Is it optimal? What is its complexity?",
      "Support expenses in USD and INR in the same group.",
      "A group has 10,000 members (a hostel). What breaks in your balance storage?",
    ],
    code: {
      python: {
        starter: `class SplitStrategy:
    def split(self, amount: int, participants: list, values) -> dict:
        """Return {user_id: share_in_cents}; shares must sum to amount. Raise ValueError if invalid."""
        raise NotImplementedError


class EqualSplit(SplitStrategy):
    """Floor division; the remainder cents go one each to the first participants in order."""
    def split(self, amount, participants, values=None):
        raise NotImplementedError


class ExactSplit(SplitStrategy):
    """values: list of cents per participant, must sum to amount."""
    def split(self, amount, participants, values):
        raise NotImplementedError


class PercentSplit(SplitStrategy):
    """values: list of percentages (ints) summing to 100; remainder cents go to the first participants."""
    def split(self, amount, participants, values):
        raise NotImplementedError


class Splitwise:
    """Amounts are integer cents. split_type is 'EQUAL', 'EXACT' or 'PERCENT'."""

    def __init__(self):
        raise NotImplementedError

    def add_user(self, user_id: str, name: str) -> None:
        raise NotImplementedError

    def add_expense(self, paid_by: str, amount: int, participants: list, split_type: str = 'EQUAL', values=None) -> dict:
        """Record the expense and return the shares dict. Raise ValueError for unknown users, amount <= 0 or bad splits."""
        raise NotImplementedError

    def balance(self, a: str, b: str) -> int:
        """Positive: b owes a that many cents. Negative: a owes b."""
        raise NotImplementedError

    def settle(self, payer: str, payee: str, amount: int) -> None:
        """payer pays payee \`amount\` cents, reducing what payer owes payee."""
        raise NotImplementedError

    def simplify(self) -> list:
        """Return transfers [(debtor, creditor, cents)] that settle every net balance.
        Greedy: repeatedly match the largest debtor with the largest creditor."""
        raise NotImplementedError
`,
        solution: `import heapq
from collections import defaultdict


class SplitStrategy:
    def split(self, amount: int, participants: list, values) -> dict:
        raise NotImplementedError


def _distribute(base: list, amount: int, participants: list) -> dict:
    rem = amount - sum(base)
    shares = list(base)
    for i in range(rem):
        shares[i % len(shares)] += 1
    return dict(zip(participants, shares))


class EqualSplit(SplitStrategy):
    def split(self, amount, participants, values=None):
        return _distribute([amount // len(participants)] * len(participants), amount, participants)


class ExactSplit(SplitStrategy):
    def split(self, amount, participants, values):
        if not values or len(values) != len(participants) or sum(values) != amount or min(values) < 0:
            raise ValueError("exact shares must be non-negative and sum to the amount")
        return dict(zip(participants, values))


class PercentSplit(SplitStrategy):
    def split(self, amount, participants, values):
        if not values or len(values) != len(participants) or sum(values) != 100 or min(values) < 0:
            raise ValueError("percentages must sum to 100")
        return _distribute([amount * p // 100 for p in values], amount, participants)


STRATEGIES = {'EQUAL': EqualSplit(), 'EXACT': ExactSplit(), 'PERCENT': PercentSplit()}


class Splitwise:
    def __init__(self):
        self.users = {}
        self.net = defaultdict(lambda: defaultdict(int))  # net[a][b] > 0: b owes a
        self.expenses = []

    def add_user(self, user_id: str, name: str) -> None:
        self.users[user_id] = name

    def _move(self, creditor, debtor, cents):
        self.net[creditor][debtor] += cents
        self.net[debtor][creditor] -= cents

    def add_expense(self, paid_by, amount, participants, split_type='EQUAL', values=None):
        if amount <= 0 or not participants or len(set(participants)) != len(participants):
            raise ValueError("invalid amount or participants")
        if any(u not in self.users for u in [paid_by, *participants]):
            raise ValueError("unknown user")
        if split_type not in STRATEGIES:
            raise ValueError(f"unknown split type {split_type}")
        shares = STRATEGIES[split_type].split(amount, participants, values)  # validate before mutating
        for u, s in shares.items():
            if u != paid_by:
                self._move(paid_by, u, s)
        self.expenses.append((paid_by, amount, shares))
        return shares

    def balance(self, a, b):
        return self.net[a][b]

    def settle(self, payer, payee, amount):
        if amount <= 0:
            raise ValueError("amount must be positive")
        self._move(payer, payee, amount)

    def simplify(self):
        totals = {u: sum(self.net[u].values()) for u in self.users}
        creditors = [(-v, u) for u, v in totals.items() if v > 0]
        debtors = [(v, u) for u, v in totals.items() if v < 0]
        heapq.heapify(creditors)
        heapq.heapify(debtors)
        out = []
        while creditors and debtors:
            c, cu = heapq.heappop(creditors)
            d, du = heapq.heappop(debtors)
            pay = min(-c, -d)
            out.append((du, cu, pay))
            if -c > pay:
                heapq.heappush(creditors, (c + pay, cu))
            if -d > pay:
                heapq.heappush(debtors, (d + pay, du))
        return out
`,
        tests: `def _app(*users):
    s = Splitwise()
    for u in users:
        s.add_user(u, u.upper())
    return s


def test_equal_split_with_remainder():
    s = _app("a", "b", "c")
    shares = s.add_expense("a", 100, ["a", "b", "c"])
    assert shares == {"a": 34, "b": 33, "c": 33}
    assert s.balance("a", "b") == 33 and s.balance("b", "a") == -33


def test_exact_split_and_validation():
    s = _app("a", "b", "c")
    s.add_expense("a", 1000, ["b", "c"], "EXACT", [700, 300])
    assert s.balance("a", "b") == 700 and s.balance("a", "c") == 300
    try:
        s.add_expense("a", 1000, ["b", "c"], "EXACT", [700, 200])
        assert False, "bad exact split must raise"
    except ValueError:
        pass
    assert s.balance("a", "b") == 700  # failed expense did not mutate balances


def test_percent_split():
    s = _app("a", "b", "c")
    shares = s.add_expense("a", 1001, ["a", "b", "c"], "PERCENT", [50, 25, 25])
    assert sum(shares.values()) == 1001
    assert shares == {"a": 501, "b": 250, "c": 250}
    try:
        s.add_expense("a", 100, ["b", "c"], "PERCENT", [50, 40])
        assert False
    except ValueError:
        pass


def test_balances_net_out():
    s = _app("a", "b")
    s.add_expense("a", 200, ["a", "b"])
    s.add_expense("b", 300, ["a", "b"])
    assert s.balance("b", "a") == 50


def test_settle_clears_debt():
    s = _app("a", "b")
    s.add_expense("a", 200, ["b"])
    s.settle("b", "a", 200)
    assert s.balance("a", "b") == 0


def test_simplify_chain():
    s = _app("a", "b", "c")
    s.add_expense("b", 100, ["a"])   # a owes b 100
    s.add_expense("c", 100, ["b"])   # b owes c 100
    assert s.simplify() == [("a", "c", 100)]


def test_unknown_user_rejected():
    s = _app("a")
    try:
        s.add_expense("a", 100, ["a", "zed"])
        assert False
    except ValueError:
        pass
`,
      },
      java: `import java.util.*;

public class Main {
    enum SplitType { EQUAL, EXACT, PERCENT }

    interface SplitStrategy {
        /** Returns userId -> cents; must sum to amount or throw IllegalArgumentException. */
        Map<String, Long> split(long amount, List<String> users, List<Long> values);
    }

    static class EqualSplit implements SplitStrategy {
        public Map<String, Long> split(long amount, List<String> users, List<Long> values) { throw new UnsupportedOperationException("TODO"); }
    }
    static class ExactSplit implements SplitStrategy {
        public Map<String, Long> split(long amount, List<String> users, List<Long> values) { throw new UnsupportedOperationException("TODO"); }
    }
    static class PercentSplit implements SplitStrategy {
        public Map<String, Long> split(long amount, List<String> users, List<Long> values) { throw new UnsupportedOperationException("TODO"); }
    }

    record Transfer(String from, String to, long amount) {}

    static class Splitwise {
        private final Map<String, Map<String, Long>> net = new HashMap<>();
        void addUser(String id, String name) { throw new UnsupportedOperationException("TODO"); }
        Map<String, Long> addExpense(String paidBy, long amount, List<String> users, SplitType type, List<Long> values) { throw new UnsupportedOperationException("TODO"); }
        long balance(String a, String b) { throw new UnsupportedOperationException("TODO"); }
        void settle(String payer, String payee, long amount) { throw new UnsupportedOperationException("TODO"); }
        List<Transfer> simplify() { throw new UnsupportedOperationException("TODO"); }
    }

    public static void main(String[] args) {
        new Splitwise();
        System.out.println("Splitwise skeleton ready: implement split strategies and balances");
    }
}
`,
      cpp: `#include <iostream>
#include <map>
#include <stdexcept>
#include <string>
#include <tuple>
#include <vector>

enum class SplitType { EQUAL, EXACT, PERCENT };
using Shares = std::map<std::string, long long>;

class SplitStrategy {
public:
    virtual ~SplitStrategy() = default;
    // Returns shares summing to amount, or throws std::invalid_argument.
    virtual Shares split(long long amount, const std::vector<std::string>& users, const std::vector<long long>& values) const = 0;
};

class EqualSplit : public SplitStrategy {
public:
    Shares split(long long, const std::vector<std::string>&, const std::vector<long long>&) const override { throw std::logic_error("TODO"); }
};

class Splitwise {
    std::map<std::string, std::map<std::string, long long>> net;
public:
    void addUser(const std::string&, const std::string&) { throw std::logic_error("TODO"); }
    Shares addExpense(const std::string&, long long, const std::vector<std::string>&, SplitType, const std::vector<long long>& = {}) { throw std::logic_error("TODO"); }
    long long balance(const std::string&, const std::string&) { throw std::logic_error("TODO"); }
    void settle(const std::string&, const std::string&, long long) { throw std::logic_error("TODO"); }
    std::vector<std::tuple<std::string, std::string, long long>> simplify() { throw std::logic_error("TODO"); }
};

int main() {
    Splitwise app;
    std::cout << "Splitwise skeleton ready: implement split strategies and balances\\n";
}
`,
    },
    next: ["payment-system", "bookmyshow"],
  },
  {
    slug: "bookmyshow",
    title: "BookMyShow",
    kind: 'LLD',
    difficulty: "Hard",
    tags: ["concurrency", "oop", "state-pattern", "database-indexing", "api-design"],
    companies: ["BookMyShow", "Amazon", "Microsoft", "Swiggy", "Paytm"],
    summary: "Movie ticket booking with seat maps, time-boxed seat holds, payment confirmation and no double booking.",
    statement: `Design a movie ticket booking system like BookMyShow. Cities have theatres, theatres have screens, and each show is a movie playing on a screen at a time. Users browse shows, view the seat map, select seats, hold them while paying, and receive a booking on successful payment.

The core of this problem is the seat-locking flow: thousands of users open the same blockbuster show at release time, and no seat may ever be sold twice. Held seats must be released automatically if payment does not complete within the hold window.`,
    functional: [
      "Search movies and shows by city, date and theatre",
      "Show the seat map for a show with seat type (regular, premium) and status (available, held, booked)",
      "Hold one or more seats atomically for a user for a fixed window (e.g. 5 minutes): all or none",
      "Confirm a hold into a booking after successful payment; reject if the hold expired",
      "Release held seats automatically on expiry or payment failure",
      "Cancel a booking and free its seats (refund handled by payment service)",
      "Price can vary by seat type and show",
    ],
    nonFunctional: [
      "Zero double booking: strong consistency for seat state per show",
      "Seat map reads are high volume - cacheable, eventually consistent within seconds",
      "Hold and confirm must be low latency (< 200 ms p99) under release-day spikes",
      "Payment is external and may be slow or retried; booking must be idempotent",
      "Expired holds must not block seats for longer than the hold window plus a small grace",
    ],
    clarifyingQuestions: [
      { q: "How long can a user hold seats?", a: "Five minutes (configurable). After that the seats return to the pool." },
      { q: "Can a user book seats partially if some are taken?", a: "No. A hold is all-or-nothing for the selected seats." },
      { q: "Who handles payment?", a: "An external gateway. We get a success/failure callback with our booking reference." },
      { q: "Is there a max seats per booking?", a: "Yes, 10 per transaction." },
      { q: "Do we need dynamic pricing?", a: "Seat-type pricing is required; demand pricing is a follow-up." },
      { q: "Should we model theatres and cities?", a: "Yes for search, but the seat-locking flow is the focus." },
    ],
    hints: [
      "Walk the user journey: search -> pick show -> seat map -> select -> pay -> ticket. Where can two users collide?",
      "Entities: Movie, Theatre, Screen, Show, Seat, ShowSeat (seat state per show), SeatHold, Booking, Payment.",
      "A Show belongs to a Screen and a Movie. Seat state is per show, not per seat - a ShowSeat row per (show, seat).",
      "Model ShowSeat and Booking as state machines (AVAILABLE -> HELD -> BOOKED). A strategy can price seats; an observer notifies on booking.",
      "Hold must be atomic across all requested seats: lock seats in sorted order, or a single conditional UPDATE ... WHERE status=AVAILABLE and check the row count; roll back if short.",
      "Store hold expiry on the row. Treat an expired HELD seat as available at read time, and have a sweeper clean up. Payment confirm checks hold_id and expiry.",
    ],
    sections: [
      { title: "Entities and classes", body: `- \`Movie\`, \`City\`, \`Theatre\`, \`Screen\` - catalogue
- \`Seat\` - row, number, \`SeatType\` (physical seat on a screen)
- \`Show\` - movie, screen, start time, price per seat type
- \`ShowSeat\` - (show, seat), \`SeatStatus\`, hold id, hold expiry
- \`SeatHold\` - id, user, show, seats, expires_at
- \`Booking\` - id, user, show, seats, amount, \`BookingStatus\`
- \`BookingService\` - \`hold\`, \`confirm\`, \`cancel\`; \`PaymentGateway\` interface` },
      { title: "Class relationships", body: `- \`Theatre\` **has 1..*** \`Screen\`; \`Screen\` **has 1..*** \`Seat\`
- \`Show\` **is for** one \`Movie\` on one \`Screen\`; \`Show\` **has 1..*** \`ShowSeat\`
- \`SeatHold\` **references 1..10** \`ShowSeat\`; \`Booking\` **created from** one \`SeatHold\`
- \`BookingService\` **uses** \`PricingStrategy\`, \`PaymentGateway\`, \`SeatLockProvider\`
- State machine:

\`\`\`
ShowSeat: AVAILABLE --hold--> HELD --confirm--> BOOKED
                      ^          |expire/fail       |cancel
                      +----------+------------------+
\`\`\`` },
      { title: "Design patterns", body: `- **State** - \`ShowSeat\` / \`Booking\` transitions guarded in one place
- **Strategy** - pricing per seat type, weekday/weekend, demand
- **Observer** - booking confirmed -> notification, analytics, loyalty
- **Facade** - \`BookingService\` hides lock provider, payment and repositories
- **Repository** - storage behind interfaces so the lock implementation (DB vs Redis) can change` },
      { title: "SOLID principles", body: `- **S**: seat locking (\`SeatLockProvider\`) separate from booking orchestration and from pricing
- **O**: new seat type or pricing rule without touching \`BookingService\`
- **L**: \`RedisSeatLockProvider\` and \`DbSeatLockProvider\` are interchangeable
- **I**: catalogue read API separate from transactional booking API
- **D**: \`BookingService\` depends on \`PaymentGateway\` interface, not a vendor SDK` },
      { title: "API design", body: `\`\`\`
GET  /shows?city=&movieId=&date=          -> list of shows
GET  /shows/{id}/seats                    -> [{seatId, type, status, price}]   (cacheable 1-2s)
POST /shows/{id}/holds  {seatIds}         -> 201 {holdId, expiresAt, amount} | 409 {unavailable: [...]}
POST /holds/{holdId}/confirm {paymentRef} -> 200 {bookingId}  | 410 hold expired
POST /bookings/{id}/cancel                -> 200
\`\`\`
\`confirm\` is called by the payment callback and must be idempotent on \`paymentRef\`.` },
      { title: "Database schema", body: `\`\`\`sql
shows(id PK, movie_id, screen_id, starts_at)             -- index (city via screen, starts_at)
seats(id PK, screen_id, row, number, type)
show_seats(show_id, seat_id, status, hold_id, hold_expires_at, booking_id, version,
           PRIMARY KEY (show_id, seat_id))
holds(id PK, user_id, show_id, expires_at, status)
bookings(id PK, user_id, show_id, hold_id UNIQUE, amount, status, payment_ref UNIQUE)
\`\`\`
Atomic hold:
\`\`\`sql
UPDATE show_seats SET status='HELD', hold_id=:h, hold_expires_at=now()+interval '5 min'
WHERE show_id=:s AND seat_id IN (:ids)
  AND (status='AVAILABLE' OR (status='HELD' AND hold_expires_at < now()));
-- rows affected != len(ids)  ->  ROLLBACK, return 409
\`\`\`` },
      { title: "Edge cases", body: `- Payment succeeds after the hold expired and another user grabbed the seat - refund, do not book
- Duplicate payment callbacks - idempotent confirm on \`payment_ref\`
- User selects seats, closes the app - hold expires and seats return
- Partial overlap: 3 of 4 requested seats free - reject the whole hold
- Show cancelled by theatre - bulk cancel bookings, trigger refunds
- Leaving single-seat gaps (business rule some theatres enforce)` },
      { title: "Concurrency considerations", body: `- **Pessimistic**: \`SELECT ... FOR UPDATE\` on the requested \`show_seats\` rows, always in sorted seat order to avoid deadlocks.
- **Optimistic / conditional write**: single \`UPDATE ... WHERE status='AVAILABLE'\` and compare affected rows (shown above). Scales well; no long-held locks.
- **Distributed lock**: Redis \`SET seat:{show}:{seat} holdId NX PX 300000\` per seat; TTL gives free expiry. Must still persist the final booking with a DB constraint as the source of truth.
- Expiry is evaluated lazily (\`hold_expires_at < now()\`), so correctness never depends on the sweeper running on time.
- Hot shows: shard locks by show id; queue users in a virtual waiting room for extreme spikes.` },
      { title: "Implementation challenges", body: `- Keeping the cached seat map honest - accept stale reads, but the hold write is authoritative
- Clock: use the DB clock (\`now()\`) for expiry, not app servers
- Payment window vs hold window: hold slightly longer than the gateway timeout
- Releasing seats on payment failure and on expiry through the same code path
- Testing races deterministically: inject a clock, run concurrent holds in tests` },
    ],
    reference: {
      nodes: [
        { id: "svc", kind: "class", label: "BookingService\n+ hold(showId, user, seatIds): SeatHold\n+ confirm(holdId, paymentRef): Booking\n+ cancel(bookingId)" },
        { id: "show", kind: "class", label: "Show\n- id: str\n- movie: Movie\n- screen: Screen\n- startTime: datetime" },
        { id: "movie", kind: "class", label: "Movie\n- id: str\n- title: str\n- durationMin: int" },
        { id: "screen", kind: "class", label: "Screen\n- id: str\n- seats: List<Seat>" },
        { id: "showseat", kind: "class", label: "ShowSeat\n- seat: Seat\n- status: SeatStatus\n- holdId: str\n- holdExpiresAt: datetime" },
        { id: "hold", kind: "class", label: "SeatHold\n- id: str\n- userId: str\n- seats: List<ShowSeat>\n- expiresAt: datetime" },
        { id: "booking", kind: "class", label: "Booking\n- id: str\n- seats: List<ShowSeat>\n- amount: long\n- status: BookingStatus" },
        { id: "lock", kind: "interface", label: "SeatLockProvider\n+ lock(show, seats, ttl): bool\n+ unlock(show, seats)" },
        { id: "pay", kind: "interface", label: "PaymentGateway\n+ charge(ref, amount): bool" },
        { id: "status", kind: "enum", label: "SeatStatus\nAVAILABLE\nHELD\nBOOKED" },
      ],
      edges: [
        { from: "show", to: "movie", label: "for" },
        { from: "show", to: "screen", label: "on" },
        { from: "show", to: "showseat", label: "has 1..*" },
        { from: "svc", to: "hold", label: "creates" },
        { from: "svc", to: "booking", label: "creates" },
        { from: "svc", to: "lock", label: "uses" },
        { from: "svc", to: "pay", label: "uses" },
        { from: "hold", to: "showseat", label: "holds 1..10" },
        { from: "booking", to: "showseat", label: "books 1..*" },
        { from: "showseat", to: "status", label: "uses" },
      ],
    },
    rubric: [
      { dimension: "Requirement coverage", keywords: ["show", "seat", "hold", "booking", "payment", "expire", "cancel", "theatre"] },
      { dimension: "Class design", keywords: ["showseat", "show", "screen", "seathold", "booking", "movie", "seatstatus"] },
      { dimension: "Concurrency", keywords: ["lock", "for update", "optimistic", "atomic", "ttl", "redis", "race", "double booking"] },
      { dimension: "Design patterns", keywords: ["state", "strategy", "observer", "facade", "repository"] },
      { dimension: "Database design", keywords: ["show_seats", "primary key", "index", "unique", "version", "hold_expires_at"] },
      { dimension: "API design", keywords: ["post", "get", "holds", "confirm", "409", "idempotent", "idempotency"] },
      { dimension: "Trade-offs", keywords: ["pessimistic", "optimistic", "cache", "stale", "consistency", "trade-off", "tradeoff"] },
      { dimension: "SOLID principles", keywords: ["single responsibility", "open/closed", "interface", "dependency inversion", "solid"] },
    ],
    followUps: [
      "10,000 users hit \"hold\" on the same 50 seats within one second. What does your database see?",
      "Payment succeeded but the callback arrived after the hold expired and the seat was resold. What now?",
      "Would you use Redis locks or database row locks for seat holds? Defend the choice.",
      "How do you serve the seat map for a hot show without hammering the primary DB?",
      "Add dynamic pricing that increases as the show fills. Where does it live?",
      "Theatre cancels a show with 300 bookings. Walk through the flow.",
      "How would you prevent one user (or bot) from holding all seats repeatedly?",
    ],
    code: {
      python: {
        starter: `class SeatUnavailableError(Exception):
    pass


class HoldExpiredError(Exception):
    pass


class Booking:
    def __init__(self, booking_id: str, show_id: str, user_id: str, seats: list, amount: int):
        self.booking_id = booking_id
        self.show_id = show_id
        self.user_id = user_id
        self.seats = seats
        self.amount = amount


class BookingSystem:
    """Seat ids are row letter + number, e.g. 'A1'..'A{n}'. Times are integer seconds.
    A seat is AVAILABLE, HELD (until hold time + hold_ttl) or BOOKED. Must be thread-safe."""

    def __init__(self, hold_ttl: int = 300):
        raise NotImplementedError

    def add_show(self, show_id: str, movie: str, rows: int, seats_per_row: int, price: int) -> None:
        raise NotImplementedError

    def available_seats(self, show_id: str, now: int) -> list:
        """Sorted list of seat ids that are free at \`now\` (expired holds count as free)."""
        raise NotImplementedError

    def hold(self, show_id: str, user_id: str, seat_ids: list, now: int) -> str:
        """All-or-nothing hold. Return a hold id. Raise SeatUnavailableError if any seat is not free."""
        raise NotImplementedError

    def confirm(self, hold_id: str, now: int) -> Booking:
        """Turn a live hold into a Booking (amount = price * seats). Raise HoldExpiredError if expired.
        Confirming the same hold twice returns the same booking (idempotent)."""
        raise NotImplementedError

    def cancel(self, booking_id: str) -> None:
        """Cancel the booking and free its seats."""
        raise NotImplementedError
`,
        solution: `import itertools
import threading
import string


class SeatUnavailableError(Exception):
    pass


class HoldExpiredError(Exception):
    pass


class Booking:
    def __init__(self, booking_id, show_id, user_id, seats, amount):
        self.booking_id = booking_id
        self.show_id = show_id
        self.user_id = user_id
        self.seats = seats
        self.amount = amount


class _Show:
    def __init__(self, movie, seat_ids, price):
        self.movie = movie
        self.price = price
        self.state = {s: None for s in seat_ids}  # None | ('HELD', hold_id, expires) | ('BOOKED', booking_id)


class BookingSystem:
    def __init__(self, hold_ttl: int = 300):
        self.ttl = hold_ttl
        self.shows = {}
        self.holds = {}      # hold_id -> (show_id, user_id, seats, expires)
        self.bookings = {}   # booking_id -> Booking
        self.by_hold = {}    # hold_id -> booking_id (idempotent confirm)
        self.ids = itertools.count(1)
        self.lock = threading.Lock()  # shortcut: one lock for all shows; shard per show id at scale

    def add_show(self, show_id, movie, rows, seats_per_row, price):
        seats = [f"{string.ascii_uppercase[r]}{n}" for r in range(rows) for n in range(1, seats_per_row + 1)]
        with self.lock:
            self.shows[show_id] = _Show(movie, seats, price)

    @staticmethod
    def _free(st, now):
        return st is None or (st[0] == 'HELD' and st[2] <= now)

    def available_seats(self, show_id, now):
        with self.lock:
            show = self.shows[show_id]
            return sorted((s for s, st in show.state.items() if self._free(st, now)),
                          key=lambda s: (s[0], int(s[1:])))

    def hold(self, show_id, user_id, seat_ids, now):
        with self.lock:
            show = self.shows[show_id]
            bad = [s for s in seat_ids if s not in show.state or not self._free(show.state[s], now)]
            if bad or not seat_ids or len(set(seat_ids)) != len(seat_ids):
                raise SeatUnavailableError(bad or seat_ids)
            hold_id = f"H{next(self.ids)}"
            expires = now + self.ttl
            for s in seat_ids:
                show.state[s] = ('HELD', hold_id, expires)
            self.holds[hold_id] = (show_id, user_id, list(seat_ids), expires)
            return hold_id

    def confirm(self, hold_id, now):
        with self.lock:
            if hold_id in self.by_hold:
                return self.bookings[self.by_hold[hold_id]]
            show_id, user_id, seats, expires = self.holds[hold_id]
            show = self.shows[show_id]
            if now >= expires or any(show.state[s] != ('HELD', hold_id, expires) for s in seats):
                raise HoldExpiredError(hold_id)
            b = Booking(f"B{next(self.ids)}", show_id, user_id, seats, show.price * len(seats))
            for s in seats:
                show.state[s] = ('BOOKED', b.booking_id)
            self.bookings[b.booking_id] = b
            self.by_hold[hold_id] = b.booking_id
            del self.holds[hold_id]
            return b

    def cancel(self, booking_id):
        with self.lock:
            b = self.bookings.pop(booking_id)
            show = self.shows[b.show_id]
            for s in b.seats:
                show.state[s] = None
`,
        tests: `import threading


def _sys():
    s = BookingSystem(hold_ttl=300)
    s.add_show("S1", "Dune", rows=2, seats_per_row=3, price=250)
    return s


def test_seat_map_and_hold_confirm():
    s = _sys()
    assert s.available_seats("S1", 0) == ["A1", "A2", "A3", "B1", "B2", "B3"]
    h = s.hold("S1", "u1", ["A1", "A2"], 0)
    assert "A1" not in s.available_seats("S1", 10)
    b = s.confirm(h, 100)
    assert b.amount == 500 and sorted(b.seats) == ["A1", "A2"]


def test_conflicting_hold_rejected_all_or_nothing():
    s = _sys()
    s.hold("S1", "u1", ["A2"], 0)
    try:
        s.hold("S1", "u2", ["A1", "A2"], 1)
        assert False, "overlapping hold must fail"
    except SeatUnavailableError:
        pass
    assert "A1" in s.available_seats("S1", 2)  # A1 not left half-held


def test_expired_hold_releases_seats():
    s = _sys()
    h = s.hold("S1", "u1", ["B1"], 0)
    assert "B1" not in s.available_seats("S1", 299)
    assert "B1" in s.available_seats("S1", 300)
    s.hold("S1", "u2", ["B1"], 301)
    try:
        s.confirm(h, 302)
        assert False, "expired hold must not confirm"
    except HoldExpiredError:
        pass


def test_confirm_is_idempotent():
    s = _sys()
    h = s.hold("S1", "u1", ["A3"], 0)
    assert s.confirm(h, 5).booking_id == s.confirm(h, 6).booking_id


def test_cancel_frees_seats():
    s = _sys()
    b = s.confirm(s.hold("S1", "u1", ["B2", "B3"], 0), 1)
    s.cancel(b.booking_id)
    assert {"B2", "B3"} <= set(s.available_seats("S1", 2))


def test_concurrent_holds_single_winner():
    s = _sys()
    wins = []

    def attempt(u):
        try:
            s.hold("S1", u, ["A1", "A2"], 0)
            wins.append(u)
        except SeatUnavailableError:
            pass

    ts = [threading.Thread(target=attempt, args=(f"u{i}",)) for i in range(40)]
    for t in ts:
        t.start()
    for t in ts:
        t.join()
    assert len(wins) == 1
`,
      },
      java: `import java.util.*;

public class Main {
    enum SeatStatus { AVAILABLE, HELD, BOOKED }

    static class SeatUnavailableException extends RuntimeException { SeatUnavailableException(String m) { super(m); } }
    static class HoldExpiredException extends RuntimeException { HoldExpiredException(String m) { super(m); } }

    record Booking(String id, String showId, String userId, List<String> seats, long amount) {}

    interface SeatLockProvider {
        boolean lock(String showId, List<String> seatIds, String holdId, long expiresAt);
        void unlock(String showId, List<String> seatIds, String holdId);
    }

    static class BookingSystem {
        private final long holdTtl;
        BookingSystem(long holdTtl) { this.holdTtl = holdTtl; }
        void addShow(String showId, String movie, int rows, int seatsPerRow, long price) { throw new UnsupportedOperationException("TODO"); }
        List<String> availableSeats(String showId, long now) { throw new UnsupportedOperationException("TODO"); }
        /** All-or-nothing; throws SeatUnavailableException. */
        String hold(String showId, String userId, List<String> seatIds, long now) { throw new UnsupportedOperationException("TODO"); }
        /** Idempotent; throws HoldExpiredException. */
        Booking confirm(String holdId, long now) { throw new UnsupportedOperationException("TODO"); }
        void cancel(String bookingId) { throw new UnsupportedOperationException("TODO"); }
    }

    public static void main(String[] args) {
        new BookingSystem(300);
        System.out.println("BookMyShow skeleton ready: implement hold/confirm with atomic seat locking");
    }
}
`,
      cpp: `#include <iostream>
#include <mutex>
#include <stdexcept>
#include <string>
#include <vector>

enum class SeatStatus { AVAILABLE, HELD, BOOKED };

struct SeatUnavailable : std::runtime_error { using std::runtime_error::runtime_error; };
struct HoldExpired : std::runtime_error { using std::runtime_error::runtime_error; };

struct Booking { std::string id, showId, userId; std::vector<std::string> seats; long long amount; };

class BookingSystem {
    long holdTtl;
    std::mutex mu;
public:
    explicit BookingSystem(long ttl) : holdTtl(ttl) {}
    void addShow(const std::string&, const std::string&, int, int, long long) { throw std::logic_error("TODO"); }
    std::vector<std::string> availableSeats(const std::string&, long) { throw std::logic_error("TODO"); }
    std::string hold(const std::string&, const std::string&, const std::vector<std::string>&, long) { throw std::logic_error("TODO"); }
    Booking confirm(const std::string&, long) { throw std::logic_error("TODO"); }
    void cancel(const std::string&) { throw std::logic_error("TODO"); }
};

int main() {
    BookingSystem sys(300);
    std::cout << "BookMyShow skeleton ready: implement hold/confirm with atomic seat locking\\n";
}
`,
    },
    next: ["hotel-booking", "payment-system"],
  },
  {
    slug: "elevator",
    title: "Elevator System",
    kind: 'LLD',
    difficulty: "Hard",
    tags: ["state-pattern", "strategy-pattern", "concurrency", "oop", "extensibility"],
    companies: ["Google", "Amazon", "Microsoft", "Uber", "Adobe"],
    summary: "Multi-car elevator controller with hall/car requests, LOOK scheduling and a pluggable dispatcher.",
    statement: `Design the control software for a bank of N elevators serving M floors. Passengers press an up/down button on a floor (a hall call) and, once inside, press a destination floor (a car call). A central controller assigns each hall call to one car, and each car serves its stops efficiently.

Model the cars, their movement state and doors, the request types, and the dispatching algorithm. Simulate time as discrete steps so behaviour is deterministic and testable. The dispatch policy must be swappable (nearest car, least-loaded, zoning for peak hours).`,
    functional: [
      "Accept hall calls (floor + direction) from any floor and assign them to one elevator",
      "Accept car calls (destination floor) from inside a specific elevator",
      "Each elevator moves one floor per tick and stops at requested floors on its way",
      "Serve stops with LOOK: keep moving in the current direction while stops remain ahead, then reverse",
      "Become IDLE when no stops remain",
      "Validate floors; reject requests outside [0, M-1]",
      "Expose each elevator's current floor, direction and pending stops",
      "Support maintenance mode that removes a car from dispatching",
    ],
    nonFunctional: [
      "Minimise average wait time; never starve a request",
      "Dispatching policy pluggable without changing Elevator",
      "Thread-safe: button presses arrive concurrently with the control loop",
      "Deterministic simulation for testing (inject ticks, no wall clock)",
      "Safety rules (door open only when stopped, overload) enforced in one place",
    ],
    clarifyingQuestions: [
      { q: "How many elevators and floors?", a: "Configurable; think 4-8 cars and up to 100 floors." },
      { q: "Is there a central dispatcher or does each car decide?", a: "A central controller assigns hall calls; cars order their own stops." },
      { q: "What scheduling should a car use?", a: "LOOK (SCAN that reverses at the last request) is expected; mention FCFS and SSTF trade-offs." },
      { q: "Do we model capacity and weight?", a: "Mention it; skipping an assignment when a car is full is a follow-up." },
      { q: "How is time modelled?", a: "Discrete ticks: one floor per tick, stopping at a floor consumes that tick." },
      { q: "Emergency and maintenance?", a: "Maintenance removes a car from dispatch; fire mode returns all cars to the ground floor." },
    ],
    hints: [
      "Distinguish the two request kinds: hall call (floor + direction, unassigned) vs car call (belongs to a car).",
      "Entities: ElevatorController, Elevator, Request, Direction and ElevatorState enums, Door, Display.",
      "Controller has many Elevators and uses a DispatchStrategy. Each Elevator owns its set of pending stops.",
      "Elevator movement is a State machine (IDLE, MOVING_UP, MOVING_DOWN, DOORS_OPEN, MAINTENANCE). Dispatch is a Strategy.",
      "Button presses and the control loop race on the stop set: guard each elevator's stops with a lock, or funnel all events through one queue processed by the control thread.",
      "Cost function for dispatch: distance if idle or moving toward the call in the same direction, else distance plus a large penalty. Zoning or destination dispatch are just other strategies.",
    ],
    sections: [
      { title: "Entities and classes", body: `- \`ElevatorController\` - owns cars, receives hall calls, runs \`step()\`
- \`Elevator\` - id, current floor, \`Direction\`, \`ElevatorState\`, pending stops (sorted sets up/down)
- \`Request\` - \`HallCall(floor, direction)\` and \`CarCall(elevatorId, floor)\`
- \`DispatchStrategy\` (interface) - \`NearestCarStrategy\`, \`ZoningStrategy\`, \`LeastLoadedStrategy\`
- \`Door\`, \`Display\`, \`Button\` - hardware adapters (keep thin)
- Enums: \`Direction {UP, DOWN, IDLE}\`, \`ElevatorState {IDLE, MOVING, DOORS_OPEN, MAINTENANCE}\`` },
      { title: "Class relationships", body: `- \`ElevatorController\` **has 1..*** \`Elevator\` and **uses** \`DispatchStrategy\`
- \`Elevator\` **has 0..*** stops; **has 1** \`Door\`, \`Display\`
- \`NearestCarStrategy\` **implements** \`DispatchStrategy\`
- Hall buttons **send** \`HallCall\` to the controller; car buttons **send** \`CarCall\` straight to their car
- LOOK step for one car:

\`\`\`
if floor in stops: open doors, remove stop            (consumes tick)
elif any stop ahead in direction: move one floor
elif any stop behind: reverse, move one floor
else: direction = IDLE
\`\`\`` },
      { title: "Design patterns", body: `- **State** - each \`ElevatorState\` decides what \`step()\`, \`openDoor()\` and new requests mean (no door open while moving)
- **Strategy** - dispatching (nearest, zoning, destination dispatch) and per-car scheduling (LOOK vs FCFS)
- **Observer** - floor displays and hall lanterns subscribe to car position changes
- **Command** - requests as objects that can be queued, logged and replayed in simulation
- **Singleton (avoid)** - one controller per bank; inject it rather than global access` },
      { title: "SOLID principles", body: `- **S**: \`Elevator\` moves and serves stops; \`DispatchStrategy\` chooses cars; hardware adapters talk to motors
- **O**: peak-hour zoning is a new strategy class, no change to the controller
- **L**: any \`DispatchStrategy\` returns a valid car id for any call, or none if all are in maintenance
- **I**: hall-panel interface (\`requestPickup\`) separate from in-car panel (\`requestFloor\`) and admin (\`setMaintenance\`)
- **D**: controller depends on the strategy abstraction, injected at construction` },
      { title: "API design", body: `In-process API (embedded controller):
\`\`\`
controller.requestPickup(floor, Direction.UP)   -> elevatorId
controller.requestDestination(elevatorId, floor)
controller.step()                               -> list of (elevatorId, floor) stops served this tick
controller.status(elevatorId)                   -> {floor, direction, stops}
controller.setMaintenance(elevatorId, on)
\`\`\`
If exposed to a building-management dashboard: \`GET /banks/{id}/elevators\`, \`POST /banks/{id}/hall-calls\`, WebSocket stream of positions.` },
      { title: "Database schema", body: `Elevator control is in-memory and real-time; persistence is for audit and analytics only:
\`\`\`sql
elevators(id PK, bank_id, min_floor, max_floor, capacity_kg, status)
trips(id PK, elevator_id, from_floor, to_floor, requested_at, picked_at, dropped_at)
  -- index (elevator_id, requested_at) for wait-time reports
maintenance_log(id PK, elevator_id, started_at, ended_at, reason)
\`\`\`` },
      { title: "Edge cases", body: `- Hall call at the floor where an idle car already is - serve immediately, no movement
- Request for the current floor while moving past it - too late to stop; schedule on the return
- Both UP and DOWN pressed on the same floor - two separate hall calls
- All cars in maintenance - reject or queue the call
- Car full - should skip hall calls but still serve car calls
- Invalid floors (negative, above top); duplicate button presses (idempotent)` },
      { title: "Concurrency considerations", body: `- Producers: many buttons; consumer: the control loop. Simplest correct design is **one event queue** consumed by a single control thread - no shared mutable state.
- If requests mutate stops directly, guard each car's stop set with its own lock; dispatch reads car positions under those locks (or a snapshot).
- Dispatch decisions made on a slightly stale snapshot are acceptable; double-assigning a hall call is not - mark the call assigned atomically.
- Hardware callbacks (door sensor, overload) must preempt movement: treat them as high-priority events.` },
      { title: "Implementation challenges", body: `- Avoiding starvation: LOOK guarantees every stop is served within one sweep
- Choosing a cost function that is simple yet good; tie-breaking deterministically (lowest id)
- Separating simulation time from wall-clock time so tests are deterministic
- Keeping per-car stops as two sorted sets (above/below) for O(log n) next-stop lookup
- Modelling door dwell time and acceleration without polluting the scheduling logic` },
    ],
    reference: {
      nodes: [
        { id: "ctrl", kind: "class", label: "ElevatorController\n- elevators: List<Elevator>\n- strategy: DispatchStrategy\n+ requestPickup(floor, dir): int\n+ requestDestination(id, floor)\n+ step(): List<Stop>" },
        { id: "elev", kind: "class", label: "Elevator\n- id: int\n- floor: int\n- direction: Direction\n- stops: Set<int>\n+ step(): bool" },
        { id: "strategy", kind: "interface", label: "DispatchStrategy\n+ choose(elevators, floor, dir): Elevator" },
        { id: "nearest", kind: "class", label: "NearestCarStrategy\n+ choose(...): Elevator" },
        { id: "zoning", kind: "class", label: "ZoningStrategy\n- zones: Map<int, Range>\n+ choose(...): Elevator" },
        { id: "req", kind: "class", label: "Request\n- floor: int\n- direction: Direction" },
        { id: "state", kind: "enum", label: "ElevatorState\nIDLE\nMOVING\nDOORS_OPEN\nMAINTENANCE" },
        { id: "dir", kind: "enum", label: "Direction\nUP\nDOWN\nIDLE" },
        { id: "door", kind: "class", label: "Door\n- open: bool\n+ open()\n+ close()" },
      ],
      edges: [
        { from: "ctrl", to: "elev", label: "has 1..*" },
        { from: "ctrl", to: "strategy", label: "uses" },
        { from: "nearest", to: "strategy", label: "implements" },
        { from: "zoning", to: "strategy", label: "implements" },
        { from: "ctrl", to: "req", label: "receives" },
        { from: "elev", to: "state", label: "uses" },
        { from: "elev", to: "dir", label: "uses" },
        { from: "elev", to: "door", label: "has 1" },
        { from: "req", to: "dir", label: "uses" },
      ],
    },
    rubric: [
      { dimension: "Requirement coverage", keywords: ["hall call", "car call", "pickup", "destination", "direction", "idle", "maintenance"] },
      { dimension: "Class design", keywords: ["elevatorcontroller", "controller", "elevator", "request", "direction", "door", "enum"] },
      { dimension: "Design patterns", keywords: ["state", "strategy", "dispatchstrategy", "observer", "command"] },
      { dimension: "Trade-offs", keywords: ["look", "scan", "fcfs", "sstf", "starvation", "cost function", "wait time"] },
      { dimension: "Concurrency", keywords: ["lock", "queue", "thread", "event loop", "synchronized", "race", "snapshot"] },
      { dimension: "SOLID principles", keywords: ["open/closed", "open closed", "single responsibility", "interface segregation", "dependency injection"] },
      { dimension: "API design", keywords: ["requestpickup", "requestdestination", "step", "status", "websocket"] },
    ],
    followUps: [
      "Morning rush: everyone goes from lobby to upper floors. How would you change dispatching?",
      "How do you guarantee no request starves?",
      "A car is full. How does dispatch know, and what happens to its hall calls?",
      "Implement destination dispatch (passenger enters destination in the lobby). What changes in the model?",
      "Button presses arrive on many threads while the control loop runs. Show me your locking.",
      "How do you model door open/close time and passengers holding the door?",
      "Fire alarm: all cars must return to the ground floor and ignore calls. Where does that logic live?",
    ],
    code: {
      python: {
        starter: `from enum import Enum


class Direction(Enum):
    UP = 1
    DOWN = -1
    IDLE = 0


class Elevator:
    def __init__(self, elevator_id: int):
        self.id = elevator_id
        self.floor = 0
        self.direction = Direction.IDLE
        self.stops = set()

    def step(self) -> bool:
        """One tick of LOOK. If the current floor is a stop: remove it, return True (doors open, no move).
        Else move one floor toward the next stop in the current direction (reverse if none ahead);
        after moving, if the new floor is a stop remove it and return True. With no stops: IDLE, return False."""
        raise NotImplementedError


class ElevatorSystem:
    """All elevators start at floor 0, IDLE. Thread-safe."""

    def __init__(self, num_elevators: int, num_floors: int):
        raise NotImplementedError

    def request_pickup(self, floor: int, direction: Direction) -> int:
        """Assign a hall call and return the elevator id. Cost = distance if the car is IDLE or moving toward
        \`floor\` in \`direction\`; otherwise distance + 2 * num_floors. Lowest cost wins, ties -> lowest id.
        Raise ValueError for floors outside [0, num_floors - 1]."""
        raise NotImplementedError

    def request_destination(self, elevator_id: int, floor: int) -> None:
        """Add a car call. Raise ValueError for invalid floors."""
        raise NotImplementedError

    def step(self) -> list:
        """Advance every elevator one tick; return [(elevator_id, floor)] for stops served this tick."""
        raise NotImplementedError

    def status(self, elevator_id: int) -> tuple:
        """Return (floor, Direction)."""
        raise NotImplementedError
`,
        solution: `import threading
from enum import Enum


class Direction(Enum):
    UP = 1
    DOWN = -1
    IDLE = 0


class Elevator:
    def __init__(self, elevator_id: int):
        self.id = elevator_id
        self.floor = 0
        self.direction = Direction.IDLE
        self.stops = set()

    def _ahead(self, d):
        return any((s - self.floor) * d.value > 0 for s in self.stops)

    def step(self) -> bool:
        if self.floor in self.stops:
            self.stops.discard(self.floor)
            if not self.stops:
                self.direction = Direction.IDLE
            return True
        if not self.stops:
            self.direction = Direction.IDLE
            return False
        if self.direction == Direction.IDLE:
            nearest = min(self.stops, key=lambda s: (abs(s - self.floor), s))
            self.direction = Direction.UP if nearest > self.floor else Direction.DOWN
        elif not self._ahead(self.direction):
            self.direction = Direction.DOWN if self.direction == Direction.UP else Direction.UP
        self.floor += self.direction.value
        if self.floor in self.stops:
            self.stops.discard(self.floor)
            if not self.stops:
                self.direction = Direction.IDLE
            return True
        return False


class ElevatorSystem:
    def __init__(self, num_elevators: int, num_floors: int):
        self.n = num_floors
        self.cars = [Elevator(i) for i in range(num_elevators)]
        self.lock = threading.Lock()  # shortcut: one lock for the bank; an event queue scales better

    def _check(self, floor):
        if not 0 <= floor < self.n:
            raise ValueError(f"floor {floor} out of range")

    def _cost(self, car, floor, direction):
        dist = abs(car.floor - floor)
        if car.direction == Direction.IDLE:
            return dist
        toward = (floor - car.floor) * car.direction.value >= 0
        return dist if toward and car.direction == direction else dist + 2 * self.n

    def request_pickup(self, floor, direction):
        self._check(floor)
        with self.lock:
            car = min(self.cars, key=lambda c: (self._cost(c, floor, direction), c.id))
            car.stops.add(floor)
            return car.id

    def request_destination(self, elevator_id, floor):
        self._check(floor)
        with self.lock:
            self.cars[elevator_id].stops.add(floor)

    def step(self):
        with self.lock:
            return [(c.id, c.floor) for c in self.cars if c.step()]

    def status(self, elevator_id):
        with self.lock:
            c = self.cars[elevator_id]
            return c.floor, c.direction
`,
        tests: `def _run(sys_, ticks):
    served = []
    for _ in range(ticks):
        served += sys_.step()
    return served


def test_moves_to_pickup_and_goes_idle():
    s = ElevatorSystem(1, 10)
    assert s.request_pickup(3, Direction.UP) == 0
    assert _run(s, 3) == [(0, 3)]
    assert s.status(0) == (3, Direction.IDLE)


def test_look_order_serves_ahead_before_reversing():
    s = ElevatorSystem(1, 10)
    s.request_destination(0, 2)
    _run(s, 2)                       # now at 2, idle
    s.request_destination(0, 5)
    s.step()                         # moving up, at 3
    s.request_destination(0, 1)
    s.request_destination(0, 4)
    served = [f for _, f in _run(s, 10)]
    assert served == [4, 5, 1]


def test_dispatch_picks_nearest_idle_car():
    s = ElevatorSystem(2, 10)
    s.request_destination(1, 6)
    _run(s, 6)                       # car 1 idle at 6, car 0 idle at 0
    assert s.request_pickup(5, Direction.DOWN) == 1
    assert s.request_pickup(1, Direction.UP) == 0


def test_dispatch_prefers_car_moving_toward_call():
    s = ElevatorSystem(2, 20)
    s.request_destination(0, 10)
    s.step(); s.step()               # car 0 at 2 moving UP, car 1 idle at 0
    assert s.request_pickup(6, Direction.UP) == 0
    # car 0 is moving up and away from floor 1 -> idle car 1 is cheaper
    assert s.request_pickup(1, Direction.UP) == 1


def test_request_at_current_floor_served_without_moving():
    s = ElevatorSystem(1, 5)
    s.request_pickup(0, Direction.UP)
    assert s.step() == [(0, 0)]
    assert s.status(0) == (0, Direction.IDLE)


def test_invalid_floor_rejected():
    s = ElevatorSystem(1, 5)
    for bad in (-1, 5):
        try:
            s.request_pickup(bad, Direction.UP)
            assert False
        except ValueError:
            pass
`,
      },
      java: `import java.util.*;

public class Main {
    enum Direction { UP, DOWN, IDLE }
    enum ElevatorState { IDLE, MOVING, DOORS_OPEN, MAINTENANCE }

    record Stop(int elevatorId, int floor) {}

    static class Elevator {
        final int id;
        int floor = 0;
        Direction direction = Direction.IDLE;
        final TreeSet<Integer> stops = new TreeSet<>();
        Elevator(int id) { this.id = id; }
        /** One LOOK tick; returns true if a stop was served. */
        boolean step() { throw new UnsupportedOperationException("TODO"); }
    }

    interface DispatchStrategy { Elevator choose(List<Elevator> cars, int floor, Direction dir); }

    static class NearestCarStrategy implements DispatchStrategy {
        public Elevator choose(List<Elevator> cars, int floor, Direction dir) { throw new UnsupportedOperationException("TODO"); }
    }

    static class ElevatorController {
        private final List<Elevator> cars = new ArrayList<>();
        private final DispatchStrategy strategy;
        ElevatorController(int numCars, int numFloors, DispatchStrategy strategy) {
            this.strategy = strategy;
            for (int i = 0; i < numCars; i++) cars.add(new Elevator(i));
        }
        synchronized int requestPickup(int floor, Direction dir) { throw new UnsupportedOperationException("TODO"); }
        synchronized void requestDestination(int elevatorId, int floor) { throw new UnsupportedOperationException("TODO"); }
        synchronized List<Stop> step() { throw new UnsupportedOperationException("TODO"); }
    }

    public static void main(String[] args) {
        new ElevatorController(4, 20, new NearestCarStrategy());
        System.out.println("Elevator skeleton ready: implement LOOK step and dispatch");
    }
}
`,
      cpp: `#include <iostream>
#include <memory>
#include <mutex>
#include <set>
#include <stdexcept>
#include <utility>
#include <vector>

enum class Direction { UP, DOWN, IDLE };

class Elevator {
public:
    int id, floor = 0;
    Direction direction = Direction::IDLE;
    std::set<int> stops;
    explicit Elevator(int i) : id(i) {}
    bool step() { throw std::logic_error("TODO: one LOOK tick"); }
};

class DispatchStrategy {
public:
    virtual ~DispatchStrategy() = default;
    virtual Elevator& choose(std::vector<Elevator>& cars, int floor, Direction dir) = 0;
};

class NearestCarStrategy : public DispatchStrategy {
public:
    Elevator& choose(std::vector<Elevator>&, int, Direction) override { throw std::logic_error("TODO"); }
};

class ElevatorController {
    std::vector<Elevator> cars;
    std::unique_ptr<DispatchStrategy> strategy;
    std::mutex mu;
public:
    ElevatorController(int n, std::unique_ptr<DispatchStrategy> s) : strategy(std::move(s)) {
        for (int i = 0; i < n; ++i) cars.emplace_back(i);
    }
    int requestPickup(int, Direction) { throw std::logic_error("TODO"); }
    void requestDestination(int, int) { throw std::logic_error("TODO"); }
    std::vector<std::pair<int, int>> step() { throw std::logic_error("TODO"); }
};

int main() {
    ElevatorController ctrl(4, std::make_unique<NearestCarStrategy>());
    std::cout << "Elevator skeleton ready: implement LOOK step and dispatch\\n";
}
`,
    },
    next: ["parking-lot", "snake-ladder"],
  },
  {
    slug: "amazon-locker",
    title: "Amazon Locker",
    kind: 'LLD',
    difficulty: "Medium",
    tags: ["oop", "strategy-pattern", "concurrency", "database-indexing", "extensibility"],
    companies: ["Amazon", "Flipkart", "Walmart", "Meesho"],
    summary: "Self-service package lockers: size-fit slot assignment, one-time pickup codes and expiry returns.",
    statement: `Design the backend for self-service package lockers like Amazon Locker. Each locker location has a bank of slots of different sizes. When a delivery agent arrives with a package for a location, the system assigns the smallest free slot that fits, opens it, and sends the customer a one-time pickup code. The customer enters the code at the kiosk to open the slot.

Packages not collected within the pickup window (3 days) are flagged for return, freeing the slot. Your design must avoid assigning one slot to two packages, keep codes secure and single-use, and allow new slot sizes and assignment policies.`,
    functional: [
      "Register locker locations, each with slots of sizes SMALL, MEDIUM, LARGE",
      "Assign the smallest free slot that fits a package at the requested location",
      "Generate a unique, single-use pickup code per deposit and notify the customer",
      "Open a slot when the correct code is entered and free it after pickup",
      "Reject wrong, reused or expired codes, with attempt limiting",
      "Return packages not picked up within the window (3 days) and free their slots",
      "Report free slot counts per location and size",
    ],
    nonFunctional: [
      "A slot is never assigned to two packages simultaneously",
      "Pickup codes are unguessable (crypto-random, 6+ digits, rate-limited attempts) and stored hashed",
      "Kiosk interactions respond in under a second; kiosks may be briefly offline",
      "Assignment policy and slot sizes are extensible",
      "Every open/close is auditable",
    ],
    clarifyingQuestions: [
      { q: "Can a small package go into a large slot?", a: "Yes, but prefer the smallest fitting slot to save large slots." },
      { q: "What happens when the location is full?", a: "Reject the deposit; the order service can suggest a nearby location (follow-up)." },
      { q: "How long is the pickup window?", a: "Three days from deposit; then the package is marked for return to sender." },
      { q: "Is a code tied to a slot or a locker location?", a: "To a deposit at a specific location; the code is unique within that location." },
      { q: "Can a customer pick up multiple packages with one code?", a: "Not initially - one code per package." },
      { q: "Do we handle returns dropped by customers?", a: "Out of scope; the design should allow a reverse deposit flow." },
    ],
    hints: [
      "Think about the two actors at the kiosk: the delivery agent (deposit) and the customer (pickup). What does each need?",
      "Entities: LockerLocation, Slot, Package, Deposit/Assignment, PickupCode, with a Size enum.",
      "LockerLocation has many Slots; an Assignment links one Package to one Slot with a code and expiry.",
      "Slot selection is a Strategy (smallest-fit, nearest-to-kiosk). Code generation is behind an interface so tests can inject it. Notify customers via Observer.",
      "Two agents depositing at the same kiosk can race for the last medium slot: pick and mark the slot inside one lock or a conditional UPDATE on slot status.",
      "Keep codes in a map code -> assignment per location for O(1) pickup; delete on use so codes are single-use. Expiry is a scheduled sweep plus a lazy check at pickup.",
    ],
    sections: [
      { title: "Entities and classes", body: `- \`LockerSystem\` - facade: \`deposit\`, \`pickup\`, \`expire\`
- \`LockerLocation\` - id, address, slots
- \`Slot\` - id, \`Size\`, status (FREE, OCCUPIED, OUT_OF_SERVICE)
- \`Package\` - id, size, order id, customer
- \`Assignment\` - package, slot, code hash, deposited_at, expires_at, status
- \`SlotSelectionStrategy\` (interface) - \`SmallestFitStrategy\`
- \`CodeGenerator\` (interface) - \`SecureRandomCodeGenerator\`
- \`NotificationService\` - sends the code to the customer` },
      { title: "Class relationships", body: `- \`LockerSystem\` **has 1..*** \`LockerLocation\`; \`LockerLocation\` **has 1..*** \`Slot\`
- \`Assignment\` **links** one \`Package\` to one \`Slot\`
- \`LockerSystem\` **uses** \`SlotSelectionStrategy\`, \`CodeGenerator\`, \`NotificationService\`
- \`SmallestFitStrategy\` **implements** \`SlotSelectionStrategy\`
- Fit rule is ordinal: \`slot.size >= package.size\`, pick the minimum fitting size` },
      { title: "Design patterns", body: `- **Strategy** - slot selection; code generation (secure random in prod, deterministic in tests)
- **Observer** - deposit -> SMS/email/app push with code; expiry -> return-to-sender workflow
- **State** - \`Assignment\`: DEPOSITED -> PICKED_UP | EXPIRED -> RETURNED
- **Facade** - kiosk talks only to \`LockerSystem\`
- **Adapter** - hardware lock controller behind a \`SlotDoor\` interface` },
      { title: "SOLID principles", body: `- **S**: selection, code generation, notification and hardware control are separate classes
- **O**: adding \`XL\` size or a "near the kiosk first" policy needs no change to \`deposit()\`
- **L**: any \`CodeGenerator\` returns codes unique among live assignments at the location
- **I**: agent kiosk API vs customer kiosk API vs operations dashboard API
- **D**: \`LockerSystem\` depends on \`NotificationService\` interface, not an SMS vendor` },
      { title: "API design", body: `\`\`\`
POST /locations/{id}/deposits   {packageId, size}    -> 201 {slotId, expiresAt}  | 409 no slot
POST /locations/{id}/pickups    {code}               -> 200 {slotId}  | 401 wrong code | 410 expired
GET  /locations/{id}/availability                    -> {SMALL: n, MEDIUM: n, LARGE: n}
GET  /locations?near=lat,lng&size=MEDIUM             -> locations with a free slot
\`\`\`
The code is never returned to the agent - only sent to the customer. Rate-limit pickup attempts per kiosk.` },
      { title: "Database schema", body: `\`\`\`sql
locations(id PK, address, lat, lng)
slots(id PK, location_id FK, size, status, version)    -- index (location_id, size, status)
assignments(id PK, package_id UNIQUE, slot_id FK, code_hash, deposited_at, expires_at, status)
  -- partial unique index: one active assignment per slot_id
  -- partial unique index: (location_id, code_hash) where status='DEPOSITED'
  -- index (status, expires_at) for the expiry sweep
\`\`\`` },
      { title: "Edge cases", body: `- No slot of the right size but larger ones free - use them; none at all - 409
- Code collision with another live code at the same location - regenerate
- Customer enters the code after expiry but before the sweeper ran - reject (lazy check)
- Slot door jammed or fails to open - mark slot OUT_OF_SERVICE, reassign package
- Brute-force code guessing at a kiosk - lockout after N attempts
- Agent deposits but the door was not closed - hardware event, alert operations` },
      { title: "Concurrency considerations", body: `- Race: two agents at the same location both choose the last MEDIUM slot. Make select + mark OCCUPIED atomic:
\`\`\`sql
UPDATE slots SET status='OCCUPIED', version=version+1
WHERE id = (SELECT id FROM slots WHERE location_id=? AND size>=? AND status='FREE'
            ORDER BY size LIMIT 1 FOR UPDATE SKIP LOCKED)
RETURNING id;
\`\`\`
- Pickup and expiry may race on the same assignment: transition with \`UPDATE ... WHERE status='DEPOSITED'\` so only one wins.
- In memory: one lock per location is enough; locations are independent.` },
      { title: "Implementation challenges", body: `- Secure codes: \`secrets\`/\`SecureRandom\`, store a hash, compare in constant time
- Offline kiosks: cache live code hashes locally, sync events when back online
- Expiry at scale: indexed sweep by \`expires_at\` rather than timers per package
- Keeping free-slot counts cheap: per-size free lists or counters updated in the same transaction
- Physical failure modes (door sensors) mapped to software states` },
    ],
    reference: {
      nodes: [
        { id: "sys", kind: "class", label: "LockerSystem\n- locations: Map<id, LockerLocation>\n+ deposit(pkg, size, loc, now): Assignment\n+ pickup(loc, code, now): str\n+ expire(now): List<str>" },
        { id: "loc", kind: "class", label: "LockerLocation\n- id: str\n- slots: List<Slot>\n+ freeSlots(size): List<Slot>" },
        { id: "slot", kind: "class", label: "Slot\n- id: str\n- size: Size\n- status: SlotStatus" },
        { id: "pkg", kind: "class", label: "Package\n- id: str\n- size: Size\n- customerId: str" },
        { id: "asg", kind: "class", label: "Assignment\n- packageId: str\n- slot: Slot\n- codeHash: str\n- expiresAt: long" },
        { id: "sel", kind: "interface", label: "SlotSelectionStrategy\n+ select(loc, size): Slot" },
        { id: "smallest", kind: "class", label: "SmallestFitStrategy\n+ select(loc, size): Slot" },
        { id: "codegen", kind: "interface", label: "CodeGenerator\n+ next(): str" },
        { id: "notify", kind: "interface", label: "NotificationService\n+ sendCode(customer, code)" },
        { id: "size", kind: "enum", label: "Size\nSMALL\nMEDIUM\nLARGE" },
      ],
      edges: [
        { from: "sys", to: "loc", label: "has 1..*" },
        { from: "loc", to: "slot", label: "has 1..*" },
        { from: "sys", to: "asg", label: "creates" },
        { from: "asg", to: "slot", label: "occupies" },
        { from: "asg", to: "pkg", label: "for" },
        { from: "sys", to: "sel", label: "uses" },
        { from: "smallest", to: "sel", label: "implements" },
        { from: "sys", to: "codegen", label: "uses" },
        { from: "sys", to: "notify", label: "uses" },
        { from: "slot", to: "size", label: "uses" },
      ],
    },
    rubric: [
      { dimension: "Requirement coverage", keywords: ["deposit", "pickup", "code", "expire", "return", "slot", "size"] },
      { dimension: "Class design", keywords: ["locker", "slot", "package", "assignment", "size", "enum", "location"] },
      { dimension: "Design patterns", keywords: ["strategy", "observer", "state", "facade", "adapter", "codegenerator"] },
      { dimension: "Concurrency", keywords: ["lock", "atomic", "skip locked", "for update", "race", "optimistic", "version"] },
      { dimension: "Database design", keywords: ["index", "unique", "expires_at", "foreign key", "status", "partial"] },
      { dimension: "Trade-offs", keywords: ["smallest", "hash", "secure", "random", "rate limit", "lazy", "sweep"] },
      { dimension: "SOLID principles", keywords: ["single responsibility", "open/closed", "interface", "dependency inversion"] },
    ],
    followUps: [
      "The location is full for a LARGE package. What does the system do and who decides?",
      "How do you make pickup codes secure against brute force at the kiosk?",
      "Two agents deposit at the same kiosk at the same moment for the last slot. Walk through it.",
      "The kiosk loses connectivity for an hour. Can customers still pick up?",
      "Support customer returns dropped into lockers. What new states and flows?",
      "How would you pick a locker location for an order at checkout to maximise fill rate?",
      "A slot door jams after deposit. How does the system recover?",
    ],
    code: {
      python: {
        starter: `from enum import IntEnum


class Size(IntEnum):
    SMALL = 1
    MEDIUM = 2
    LARGE = 3


class PickupError(Exception):
    """Wrong or already-used code."""


class ExpiredError(Exception):
    """Code was valid but the pickup window has passed."""


class LockerSystem:
    """Times are integer seconds. A package must be collected within pickup_window seconds of deposit
    (default 3 days). code_gen is a zero-arg callable returning a code string; the default must be
    cryptographically random 6 digits. Codes must be unique among live packages at a location."""

    def __init__(self, pickup_window: int = 3 * 24 * 3600, code_gen=None):
        raise NotImplementedError

    def add_location(self, location_id: str, counts: dict) -> None:
        """counts maps Size -> number of slots. Slot ids are f"{location_id}-{size.name}-{i}", i from 1."""
        raise NotImplementedError

    def deposit(self, package_id: str, size: Size, location_id: str, now: int):
        """Assign the smallest free slot with slot.size >= size (lowest index first).
        Return (slot_id, code) or None if nothing fits."""
        raise NotImplementedError

    def pickup(self, location_id: str, code: str, now: int) -> str:
        """Return the package id and free its slot. Raise PickupError for unknown/used codes,
        ExpiredError if now >= deposit time + pickup_window."""
        raise NotImplementedError

    def expire(self, now: int) -> list:
        """Free slots of all packages past their window; return their package ids sorted."""
        raise NotImplementedError

    def free_count(self, location_id: str, size: Size) -> int:
        raise NotImplementedError
`,
        solution: `import secrets
import threading
from enum import IntEnum


class Size(IntEnum):
    SMALL = 1
    MEDIUM = 2
    LARGE = 3


class PickupError(Exception):
    pass


class ExpiredError(Exception):
    pass


class LockerSystem:
    def __init__(self, pickup_window: int = 3 * 24 * 3600, code_gen=None):
        self.window = pickup_window
        self.code_gen = code_gen or (lambda: f"{secrets.randbelow(10 ** 6):06d}")
        self.free = {}    # location -> {Size: [slot_id, ...]} kept sorted by index
        self.live = {}    # location -> {code: (package_id, slot_id, size, expires)}
        self.lock = threading.Lock()

    def add_location(self, location_id, counts):
        with self.lock:
            self.free[location_id] = {s: [f"{location_id}-{s.name}-{i}" for i in range(1, counts.get(s, 0) + 1)] for s in Size}
            self.live[location_id] = {}

    def deposit(self, package_id, size, location_id, now):
        with self.lock:
            free = self.free[location_id]
            for s in sorted(Size):
                if s >= size and free[s]:
                    slot = free[s].pop(0)
                    code = self.code_gen()
                    while code in self.live[location_id]:
                        code = self.code_gen()
                    self.live[location_id][code] = (package_id, slot, s, now + self.window)
                    return slot, code
            return None

    def _release(self, location_id, slot, size):
        lst = self.free[location_id][size]
        lst.append(slot)
        lst.sort(key=lambda x: int(x.rsplit('-', 1)[1]))

    def pickup(self, location_id, code, now):
        with self.lock:
            live = self.live[location_id]
            if code not in live:
                raise PickupError("invalid code")
            package_id, slot, size, expires = live[code]
            if now >= expires:
                raise ExpiredError(package_id)
            del live[code]  # single use
            self._release(location_id, slot, size)
            return package_id

    def expire(self, now):
        out = []
        with self.lock:
            for loc, live in self.live.items():
                for code, (pid, slot, size, expires) in list(live.items()):
                    if now >= expires:
                        del live[code]
                        self._release(loc, slot, size)
                        out.append(pid)
        return sorted(out)

    def free_count(self, location_id, size):
        with self.lock:
            return len(self.free[location_id][size])
`,
        tests: `import itertools


def _sys(small=1, medium=1, large=1):
    seq = itertools.count(100000)
    s = LockerSystem(pickup_window=100, code_gen=lambda: str(next(seq)))
    s.add_location("L1", {Size.SMALL: small, Size.MEDIUM: medium, Size.LARGE: large})
    return s


def test_smallest_fitting_slot():
    s = _sys()
    assert s.deposit("p1", Size.MEDIUM, "L1", 0)[0] == "L1-MEDIUM-1"
    assert s.deposit("p2", Size.SMALL, "L1", 0)[0] == "L1-SMALL-1"
    assert s.deposit("p3", Size.SMALL, "L1", 0)[0] == "L1-LARGE-1"
    assert s.deposit("p4", Size.SMALL, "L1", 0) is None


def test_pickup_with_code_frees_slot():
    s = _sys()
    slot, code = s.deposit("p1", Size.LARGE, "L1", 0)
    assert s.free_count("L1", Size.LARGE) == 0
    assert s.pickup("L1", code, 10) == "p1"
    assert s.free_count("L1", Size.LARGE) == 1


def test_wrong_and_reused_codes_rejected():
    s = _sys()
    _, code = s.deposit("p1", Size.SMALL, "L1", 0)
    try:
        s.pickup("L1", "000000", 1)
        assert False
    except PickupError:
        pass
    s.pickup("L1", code, 2)
    try:
        s.pickup("L1", code, 3)
        assert False, "code must be single use"
    except PickupError:
        pass


def test_expired_pickup_rejected():
    s = _sys()
    _, code = s.deposit("p1", Size.SMALL, "L1", 0)
    try:
        s.pickup("L1", code, 100)
        assert False
    except ExpiredError:
        pass


def test_expire_sweep_returns_packages():
    s = _sys(small=2)
    s.deposit("a", Size.SMALL, "L1", 0)
    s.deposit("b", Size.SMALL, "L1", 50)
    assert s.expire(120) == ["a"]
    assert s.free_count("L1", Size.SMALL) == 1


def test_codes_unique_even_if_generator_repeats():
    codes = iter(["111111", "111111", "222222"])
    s = LockerSystem(pickup_window=100, code_gen=lambda: next(codes))
    s.add_location("L1", {Size.SMALL: 2})
    c1 = s.deposit("a", Size.SMALL, "L1", 0)[1]
    c2 = s.deposit("b", Size.SMALL, "L1", 0)[1]
    assert c1 != c2


def test_default_codes_are_six_digits():
    s = LockerSystem()
    s.add_location("L1", {Size.SMALL: 1})
    code = s.deposit("a", Size.SMALL, "L1", 0)[1]
    assert len(code) == 6 and code.isdigit()
`,
      },
      java: `import java.util.*;

public class Main {
    enum Size { SMALL, MEDIUM, LARGE }

    static class PickupException extends RuntimeException { PickupException(String m) { super(m); } }
    static class ExpiredException extends RuntimeException { ExpiredException(String m) { super(m); } }

    record Deposit(String slotId, String code) {}

    interface CodeGenerator { String next(); }
    interface SlotSelectionStrategy { Optional<String> select(Map<Size, Deque<String>> free, Size size); }

    static class LockerSystem {
        private final long pickupWindow;
        private final CodeGenerator codes;
        LockerSystem(long pickupWindow, CodeGenerator codes) { this.pickupWindow = pickupWindow; this.codes = codes; }
        void addLocation(String id, Map<Size, Integer> counts) { throw new UnsupportedOperationException("TODO"); }
        /** Smallest fitting slot; empty when full. */
        synchronized Optional<Deposit> deposit(String packageId, Size size, String locationId, long now) { throw new UnsupportedOperationException("TODO"); }
        synchronized String pickup(String locationId, String code, long now) { throw new UnsupportedOperationException("TODO"); }
        synchronized List<String> expire(long now) { throw new UnsupportedOperationException("TODO"); }
    }

    public static void main(String[] args) {
        new LockerSystem(3L * 24 * 3600, () -> "123456");
        System.out.println("Locker skeleton ready: implement deposit, pickup, expire");
    }
}
`,
      cpp: `#include <functional>
#include <iostream>
#include <map>
#include <mutex>
#include <optional>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

enum class Size { SMALL = 1, MEDIUM = 2, LARGE = 3 };

struct PickupError : std::runtime_error { using std::runtime_error::runtime_error; };
struct ExpiredError : std::runtime_error { using std::runtime_error::runtime_error; };

class LockerSystem {
    long window;
    std::function<std::string()> codeGen;
    std::mutex mu;
public:
    LockerSystem(long w, std::function<std::string()> gen) : window(w), codeGen(std::move(gen)) {}
    void addLocation(const std::string&, const std::map<Size, int>&) { throw std::logic_error("TODO"); }
    std::optional<std::pair<std::string, std::string>> deposit(const std::string&, Size, const std::string&, long) { throw std::logic_error("TODO"); }
    std::string pickup(const std::string&, const std::string&, long) { throw std::logic_error("TODO"); }
    std::vector<std::string> expire(long) { throw std::logic_error("TODO"); }
};

int main() {
    LockerSystem sys(3 * 24 * 3600, [] { return std::string("123456"); });
    std::cout << "Locker skeleton ready: implement deposit, pickup, expire\\n";
}
`,
    },
    next: ["parking-lot", "notification-system"],
  },
  {
    slug: "food-delivery",
    title: "Food Delivery System",
    kind: 'LLD',
    difficulty: "Hard",
    tags: ["state-pattern", "observer-pattern", "strategy-pattern", "concurrency", "oop"],
    companies: ["Swiggy", "Zomato", "Uber", "DoorDash", "Amazon"],
    summary: "Restaurants, menus, an order state machine, nearest-agent assignment and status notifications.",
    statement: `Design the core of a food delivery app like Swiggy or Zomato. Customers browse restaurants and menus, place an order from a single restaurant, and track it. Restaurants accept and prepare orders; delivery agents are assigned, pick up and deliver.

The interviewer will look closely at the order lifecycle (a state machine with legal transitions only), how a delivery agent is chosen and reserved without being double-assigned, how price is computed from the menu at order time, and how customers, restaurants and agents are notified as the order progresses.`,
    functional: [
      "Register restaurants with a location and a menu of items (price, availability)",
      "Register delivery agents with a current location and availability",
      "Place an order of items from one restaurant; reject unavailable or unknown items",
      "Compute the order total from menu prices captured at order time",
      "Order lifecycle: PLACED -> ACCEPTED -> PREPARING -> READY -> PICKED_UP -> DELIVERED; CANCELLED only before pickup",
      "Assign the nearest free agent when the restaurant accepts; free the agent on delivery or cancellation",
      "Notify subscribers (customer, restaurant, agent apps) on every status change",
      "Search restaurants by name/cuisine and by distance",
    ],
    nonFunctional: [
      "An agent is never assigned to two active orders (unless batching is explicitly enabled)",
      "Illegal state transitions are impossible, regardless of which client calls",
      "Order placement is idempotent across client retries",
      "Agent matching is fast (geo index) and its strategy is replaceable",
      "Status updates reach clients within a few seconds",
    ],
    clarifyingQuestions: [
      { q: "Can one order contain items from multiple restaurants?", a: "No, one restaurant per order." },
      { q: "When is the agent assigned?", a: "When the restaurant accepts, so the agent can arrive as food is ready." },
      { q: "How is \"nearest\" measured?", a: "Straight-line distance for the interview; road ETA via a maps service in production." },
      { q: "Who can cancel and when?", a: "Customer or restaurant, only before the order is picked up." },
      { q: "What if no agent is free?", a: "Order stays ACCEPTED without an agent; retry assignment when one frees up." },
      { q: "Do we need payments and ratings?", a: "Payment is an external service; ratings are a follow-up." },
    ],
    hints: [
      "List the three actors (customer, restaurant, agent) and what each does to an order.",
      "Entities: Restaurant, MenuItem, Customer, DeliveryAgent, Order, OrderItem, and an OrderStatus enum.",
      "An Order belongs to one Restaurant and one Customer, has many OrderItems, and at most one DeliveryAgent.",
      "Lifecycle -> State pattern (or a transition table). Agent choice -> Strategy. Status fan-out -> Observer.",
      "Two orders accepted at once can pick the same nearest agent. Reserve the agent atomically (lock, or conditional update on agent status) before assigning.",
      "Copy the price into OrderItem at order time so menu edits do not change past orders. Keep free agents in a geo index (geohash/quadtree) for nearest search.",
    ],
    sections: [
      { title: "Entities and classes", body: `- \`Restaurant\` - id, name, location, menu (\`MenuItem\`s), open hours
- \`MenuItem\` - id, name, price (cents), available
- \`Customer\` - id, addresses
- \`DeliveryAgent\` - id, location, status (FREE, BUSY, OFFLINE)
- \`Order\` - id, customer, restaurant, \`OrderItem\`s, total, \`OrderStatus\`, agent
- \`OrderItem\` - item id, quantity, **price snapshot**
- \`AgentAssignmentStrategy\` (interface) - \`NearestAgentStrategy\`
- \`OrderObserver\` (interface) - customer push, restaurant tablet, agent app` },
      { title: "Class relationships", body: `- \`Restaurant\` **has 1..*** \`MenuItem\`
- \`Order\` **has 1..*** \`OrderItem\`; \`Order\` **placed at** one \`Restaurant\` **by** one \`Customer\`
- \`Order\` **assigned to 0..1** \`DeliveryAgent\`
- \`OrderService\` **uses** \`AgentAssignmentStrategy\` and **notifies** \`OrderObserver\`s
- Transition table:

\`\`\`
PLACED    -> ACCEPTED | CANCELLED
ACCEPTED  -> PREPARING | CANCELLED
PREPARING -> READY
READY     -> PICKED_UP
PICKED_UP -> DELIVERED
\`\`\`` },
      { title: "Design patterns", body: `- **State** - legal transitions in one table/state classes; \`order.transition(to)\` rejects anything else
- **Observer** - status changes published to customer, restaurant and agent subscribers (in production via an event bus)
- **Strategy** - agent assignment (nearest, least-recently-assigned, batching) and delivery fee rules
- **Factory** - builds \`Order\` from a cart, validating items and snapshotting prices
- **Facade** - \`FoodDeliveryService\` used by the API layer` },
      { title: "SOLID principles", body: `- **S**: \`OrderService\` orchestrates; pricing, assignment and notifications are separate
- **O**: new status (e.g. \`DRIVER_AT_RESTAURANT\`) is a table entry; new assignment rule is a new strategy
- **L**: every \`OrderObserver\` tolerates any status it receives
- **I**: restaurant API (accept, ready) vs agent API (pickup, deliver) vs customer API (place, cancel, track)
- **D**: services depend on \`AgentAssignmentStrategy\`, \`PaymentService\`, \`NotificationService\` interfaces` },
      { title: "API design", body: `\`\`\`
GET  /restaurants?lat=&lng=&q=              -> nearby restaurants
GET  /restaurants/{id}/menu
POST /orders  {restaurantId, items:[{itemId, qty}], addressId}   Idempotency-Key header
     -> 201 {orderId, total, status: PLACED}  | 422 item unavailable
POST /orders/{id}/status {status}           -> 200 | 409 illegal transition
GET  /orders/{id}                           -> {status, agent, eta}
WS   /orders/{id}/events                    -> live status and agent location
\`\`\`
Authorise transitions by role: only the restaurant may set PREPARING/READY, only the agent PICKED_UP/DELIVERED.` },
      { title: "Database schema", body: `\`\`\`sql
restaurants(id PK, name, cuisine, lat, lng, geohash)            -- index (geohash)
menu_items(id PK, restaurant_id FK, name, price BIGINT, available)
agents(id PK, status, lat, lng, geohash, current_order_id, version) -- index (status, geohash)
orders(id PK, customer_id, restaurant_id, agent_id NULL, status, total BIGINT, idempotency_key UNIQUE, created_at)
order_items(order_id FK, menu_item_id, qty, unit_price BIGINT, PK(order_id, menu_item_id))
order_events(id PK, order_id, from_status, to_status, actor, at)   -- audit trail
\`\`\`` },
      { title: "Edge cases", body: `- Item becomes unavailable between browsing and checkout - reject at placement with the item list
- Restaurant closes or rejects - cancel and refund
- No agent free - keep ACCEPTED, retry on agent-freed event, escalate after a timeout
- Agent goes offline mid-delivery - reassign; order keeps its state
- Duplicate status callbacks (agent taps "delivered" twice) - idempotent transitions
- Cancel after pickup - reject (food is on the way)` },
      { title: "Concurrency considerations", body: `- Agent double-assignment race: reserve with \`UPDATE agents SET status='BUSY', current_order_id=? WHERE id=? AND status='FREE'\`; if 0 rows, try the next candidate.
- Order transitions: \`UPDATE orders SET status=:to WHERE id=:id AND status=:from\` - compare-and-set prevents two actors racing (cancel vs accept).
- In memory: a lock per order for transitions plus a lock around the free-agent pool.
- Notifications are sent **after** commit (outbox pattern) so subscribers never see a rolled-back state.` },
      { title: "Implementation challenges", body: `- Nearest-agent search at scale: geohash prefix / quadtree, not a scan of all agents
- Keeping agent location fresh (every 5-10 s) without hammering the DB - keep it in Redis
- Price snapshot vs live menu; taxes and delivery fee as separate line items
- Retrying assignment fairly when agents free up (queue of waiting orders)
- Exactly-once notifications are impossible; make clients tolerate duplicates` },
    ],
    reference: {
      nodes: [
        { id: "svc", kind: "class", label: "FoodDeliveryService\n+ placeOrder(cust, rest, items): Order\n+ updateStatus(orderId, status)\n+ subscribe(observer)" },
        { id: "rest", kind: "class", label: "Restaurant\n- id: str\n- location: Point\n- menu: Map<id, MenuItem>" },
        { id: "item", kind: "class", label: "MenuItem\n- id: str\n- price: long\n- available: bool" },
        { id: "order", kind: "class", label: "Order\n- id: str\n- items: List<OrderItem>\n- total: long\n- status: OrderStatus\n- agentId: str" },
        { id: "oitem", kind: "class", label: "OrderItem\n- itemId: str\n- qty: int\n- unitPrice: long" },
        { id: "agent", kind: "class", label: "DeliveryAgent\n- id: str\n- location: Point\n- free: bool" },
        { id: "assign", kind: "interface", label: "AgentAssignmentStrategy\n+ pick(order, freeAgents): DeliveryAgent" },
        { id: "nearest", kind: "class", label: "NearestAgentStrategy\n+ pick(...): DeliveryAgent" },
        { id: "obs", kind: "interface", label: "OrderObserver\n+ onStatus(orderId, status)" },
        { id: "status", kind: "enum", label: "OrderStatus\nPLACED, ACCEPTED\nPREPARING, READY\nPICKED_UP, DELIVERED\nCANCELLED" },
      ],
      edges: [
        { from: "rest", to: "item", label: "has 1..*" },
        { from: "order", to: "oitem", label: "has 1..*" },
        { from: "order", to: "rest", label: "from" },
        { from: "order", to: "agent", label: "assigned 0..1" },
        { from: "svc", to: "order", label: "creates" },
        { from: "svc", to: "assign", label: "uses" },
        { from: "nearest", to: "assign", label: "implements" },
        { from: "svc", to: "obs", label: "notifies" },
        { from: "order", to: "status", label: "uses" },
      ],
    },
    rubric: [
      { dimension: "Requirement coverage", keywords: ["restaurant", "menu", "order", "agent", "deliver", "cancel", "notify", "total"] },
      { dimension: "Class design", keywords: ["order", "orderitem", "menuitem", "deliveryagent", "restaurant", "orderstatus", "enum"] },
      { dimension: "Design patterns", keywords: ["state", "observer", "strategy", "factory", "transition", "event"] },
      { dimension: "Concurrency", keywords: ["lock", "compare-and-set", "cas", "atomic", "race", "double assign", "optimistic", "outbox"] },
      { dimension: "Database design", keywords: ["orders", "order_items", "index", "geohash", "unit_price", "idempotency_key"] },
      { dimension: "API design", keywords: ["post", "get", "websocket", "409", "idempotency", "status"] },
      { dimension: "Trade-offs", keywords: ["nearest", "distance", "eta", "quadtree", "geohash", "snapshot", "trade-off", "tradeoff"] },
      { dimension: "SOLID principles", keywords: ["single responsibility", "open/closed", "interface segregation", "dependency inversion"] },
    ],
    followUps: [
      "Two restaurants accept orders at the same instant and the same agent is nearest to both. What happens?",
      "How would you batch two orders from the same restaurant onto one agent?",
      "A restaurant edits a price while an order is in progress. Which price does the customer pay?",
      "How do you find the nearest free agent among 200,000 online agents quickly?",
      "Agent's phone dies after pickup. How does the system detect and recover?",
      "Add scheduled orders (deliver at 8 pm). What changes in the state machine?",
      "Why send notifications via an outbox instead of directly inside the transaction?",
    ],
    code: {
      python: {
        starter: `from enum import Enum


class OrderStatus(Enum):
    PLACED = 1
    ACCEPTED = 2
    PREPARING = 3
    READY = 4
    PICKED_UP = 5
    DELIVERED = 6
    CANCELLED = 7


class InvalidTransition(Exception):
    pass


class Order:
    def __init__(self, order_id: str, customer_id: str, restaurant_id: str, items: dict, total: int):
        self.order_id = order_id
        self.customer_id = customer_id
        self.restaurant_id = restaurant_id
        self.items = items            # item_id -> (qty, unit_price)
        self.total = total
        self.status = OrderStatus.PLACED
        self.agent_id = None


class FoodDelivery:
    """Locations are (x, y); distance is Euclidean. Prices are integer cents.
    Legal transitions: PLACED->ACCEPTED|CANCELLED, ACCEPTED->PREPARING|CANCELLED, PREPARING->READY,
    READY->PICKED_UP, PICKED_UP->DELIVERED. On ACCEPTED assign the nearest free agent (ties: lowest id)
    if any. On DELIVERED or CANCELLED free the agent."""

    def __init__(self):
        raise NotImplementedError

    def add_restaurant(self, rid: str, name: str, location: tuple) -> None:
        raise NotImplementedError

    def add_menu_item(self, rid: str, item_id: str, name: str, price: int, available: bool = True) -> None:
        raise NotImplementedError

    def add_agent(self, agent_id: str, location: tuple) -> None:
        raise NotImplementedError

    def subscribe(self, callback) -> None:
        """callback(order_id, OrderStatus) is called after every status change, including PLACED."""
        raise NotImplementedError

    def place_order(self, customer_id: str, rid: str, items: dict) -> Order:
        """items: item_id -> qty (> 0). Raise ValueError for unknown/unavailable items or bad qty."""
        raise NotImplementedError

    def update_status(self, order_id: str, status: OrderStatus) -> Order:
        """Apply a legal transition or raise InvalidTransition."""
        raise NotImplementedError
`,
        solution: `import itertools
import math
import threading
from enum import Enum


class OrderStatus(Enum):
    PLACED = 1
    ACCEPTED = 2
    PREPARING = 3
    READY = 4
    PICKED_UP = 5
    DELIVERED = 6
    CANCELLED = 7


S = OrderStatus
TRANSITIONS = {
    S.PLACED: {S.ACCEPTED, S.CANCELLED},
    S.ACCEPTED: {S.PREPARING, S.CANCELLED},
    S.PREPARING: {S.READY},
    S.READY: {S.PICKED_UP},
    S.PICKED_UP: {S.DELIVERED},
}


class InvalidTransition(Exception):
    pass


class Order:
    def __init__(self, order_id, customer_id, restaurant_id, items, total):
        self.order_id = order_id
        self.customer_id = customer_id
        self.restaurant_id = restaurant_id
        self.items = items
        self.total = total
        self.status = OrderStatus.PLACED
        self.agent_id = None


class FoodDelivery:
    def __init__(self):
        self.restaurants = {}   # rid -> (name, location, {item_id: [name, price, available]})
        self.agents = {}        # agent_id -> location
        self.free_agents = set()
        self.orders = {}
        self.observers = []
        self.ids = itertools.count(1)
        self.lock = threading.RLock()

    def add_restaurant(self, rid, name, location):
        self.restaurants[rid] = (name, location, {})

    def add_menu_item(self, rid, item_id, name, price, available=True):
        self.restaurants[rid][2][item_id] = [name, price, available]

    def add_agent(self, agent_id, location):
        with self.lock:
            self.agents[agent_id] = location
            self.free_agents.add(agent_id)

    def subscribe(self, callback):
        self.observers.append(callback)

    def _notify(self, order):
        for cb in self.observers:
            cb(order.order_id, order.status)

    def place_order(self, customer_id, rid, items):
        menu = self.restaurants[rid][2]
        if not items:
            raise ValueError("empty order")
        snap = {}
        for item_id, qty in items.items():
            if item_id not in menu or not menu[item_id][2] or qty <= 0:
                raise ValueError(f"item {item_id} unavailable")
            snap[item_id] = (qty, menu[item_id][1])  # price snapshot
        with self.lock:
            o = Order(f"O{next(self.ids)}", customer_id, rid, snap, sum(q * p for q, p in snap.values()))
            self.orders[o.order_id] = o
        self._notify(o)
        return o

    def _assign(self, order):
        if not self.free_agents:
            return
        loc = self.restaurants[order.restaurant_id][1]
        agent = min(self.free_agents, key=lambda a: (math.dist(self.agents[a], loc), a))
        self.free_agents.discard(agent)
        order.agent_id = agent

    def update_status(self, order_id, status):
        with self.lock:  # transition + agent reservation is one critical section
            o = self.orders[order_id]
            if status not in TRANSITIONS.get(o.status, set()):
                raise InvalidTransition(f"{o.status.name} -> {status.name}")
            o.status = status
            if status == S.ACCEPTED:
                self._assign(o)
            elif status in (S.DELIVERED, S.CANCELLED) and o.agent_id:
                self.free_agents.add(o.agent_id)
        self._notify(o)
        return o
`,
        tests: `def _app():
    app = FoodDelivery()
    app.add_restaurant("r1", "Dosa Hut", (0, 0))
    app.add_menu_item("r1", "dosa", "Masala Dosa", 12000)
    app.add_menu_item("r1", "vada", "Vada", 5000)
    app.add_menu_item("r1", "lassi", "Lassi", 6000, available=False)
    app.add_agent("a_far", (10, 10))
    app.add_agent("a_near", (1, 1))
    return app


def test_total_from_menu_prices():
    app = _app()
    o = app.place_order("c1", "r1", {"dosa": 2, "vada": 1})
    assert o.total == 29000 and o.status == OrderStatus.PLACED


def test_price_snapshot_survives_menu_change():
    app = _app()
    o = app.place_order("c1", "r1", {"dosa": 1})
    app.add_menu_item("r1", "dosa", "Masala Dosa", 99999)
    assert o.total == 12000


def test_unavailable_item_rejected():
    app = _app()
    for bad in ({"lassi": 1}, {"pizza": 1}, {"dosa": 0}):
        try:
            app.place_order("c1", "r1", bad)
            assert False, bad
        except ValueError:
            pass


def test_nearest_agent_assigned_and_freed():
    app = _app()
    o1 = app.place_order("c1", "r1", {"dosa": 1})
    app.update_status(o1.order_id, OrderStatus.ACCEPTED)
    assert o1.agent_id == "a_near"
    o2 = app.place_order("c2", "r1", {"vada": 1})
    app.update_status(o2.order_id, OrderStatus.ACCEPTED)
    assert o2.agent_id == "a_far"
    for st in (OrderStatus.PREPARING, OrderStatus.READY, OrderStatus.PICKED_UP, OrderStatus.DELIVERED):
        app.update_status(o1.order_id, st)
    o3 = app.place_order("c3", "r1", {"vada": 1})
    app.update_status(o3.order_id, OrderStatus.ACCEPTED)
    assert o3.agent_id == "a_near"


def test_illegal_transitions_rejected():
    app = _app()
    o = app.place_order("c1", "r1", {"dosa": 1})
    try:
        app.update_status(o.order_id, OrderStatus.DELIVERED)
        assert False
    except InvalidTransition:
        pass
    for st in (OrderStatus.ACCEPTED, OrderStatus.PREPARING, OrderStatus.READY, OrderStatus.PICKED_UP):
        app.update_status(o.order_id, st)
    try:
        app.update_status(o.order_id, OrderStatus.CANCELLED)
        assert False, "cannot cancel after pickup"
    except InvalidTransition:
        pass


def test_cancel_frees_agent():
    app = _app()
    o = app.place_order("c1", "r1", {"dosa": 1})
    app.update_status(o.order_id, OrderStatus.ACCEPTED)
    app.update_status(o.order_id, OrderStatus.CANCELLED)
    o2 = app.place_order("c2", "r1", {"dosa": 1})
    app.update_status(o2.order_id, OrderStatus.ACCEPTED)
    assert o2.agent_id == "a_near"


def test_observers_notified_in_order():
    app = _app()
    seen = []
    app.subscribe(lambda oid, st: seen.append(st))
    o = app.place_order("c1", "r1", {"dosa": 1})
    app.update_status(o.order_id, OrderStatus.ACCEPTED)
    app.update_status(o.order_id, OrderStatus.CANCELLED)
    assert seen == [OrderStatus.PLACED, OrderStatus.ACCEPTED, OrderStatus.CANCELLED]
`,
      },
      java: `import java.util.*;
import java.util.function.BiConsumer;

public class Main {
    enum OrderStatus { PLACED, ACCEPTED, PREPARING, READY, PICKED_UP, DELIVERED, CANCELLED }

    static class InvalidTransitionException extends RuntimeException { InvalidTransitionException(String m) { super(m); } }

    record Point(double x, double y) {}
    record OrderItem(String itemId, int qty, long unitPrice) {}

    static class Order {
        final String id, customerId, restaurantId;
        final List<OrderItem> items;
        final long total;
        OrderStatus status = OrderStatus.PLACED;
        String agentId;
        Order(String id, String customerId, String restaurantId, List<OrderItem> items, long total) {
            this.id = id; this.customerId = customerId; this.restaurantId = restaurantId; this.items = items; this.total = total;
        }
    }

    interface AgentAssignmentStrategy { Optional<String> pick(Point restaurant, Map<String, Point> freeAgents); }

    static class FoodDelivery {
        void addRestaurant(String id, String name, Point location) { throw new UnsupportedOperationException("TODO"); }
        void addMenuItem(String restaurantId, String itemId, String name, long price, boolean available) { throw new UnsupportedOperationException("TODO"); }
        void addAgent(String agentId, Point location) { throw new UnsupportedOperationException("TODO"); }
        void subscribe(BiConsumer<String, OrderStatus> observer) { throw new UnsupportedOperationException("TODO"); }
        Order placeOrder(String customerId, String restaurantId, Map<String, Integer> items) { throw new UnsupportedOperationException("TODO"); }
        synchronized Order updateStatus(String orderId, OrderStatus to) { throw new UnsupportedOperationException("TODO"); }
    }

    public static void main(String[] args) {
        new FoodDelivery();
        System.out.println("Food delivery skeleton ready: implement order state machine and agent assignment");
    }
}
`,
      cpp: `#include <functional>
#include <iostream>
#include <map>
#include <mutex>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

enum class OrderStatus { PLACED, ACCEPTED, PREPARING, READY, PICKED_UP, DELIVERED, CANCELLED };

struct InvalidTransition : std::runtime_error { using std::runtime_error::runtime_error; };
struct Point { double x, y; };

struct Order {
    std::string id, customerId, restaurantId, agentId;
    std::map<std::string, std::pair<int, long long>> items;  // itemId -> (qty, unitPrice)
    long long total = 0;
    OrderStatus status = OrderStatus::PLACED;
};

class FoodDelivery {
    std::mutex mu;
    std::vector<std::function<void(const std::string&, OrderStatus)>> observers;
public:
    void addRestaurant(const std::string&, const std::string&, Point) { throw std::logic_error("TODO"); }
    void addMenuItem(const std::string&, const std::string&, const std::string&, long long, bool = true) { throw std::logic_error("TODO"); }
    void addAgent(const std::string&, Point) { throw std::logic_error("TODO"); }
    void subscribe(std::function<void(const std::string&, OrderStatus)> cb) { observers.push_back(std::move(cb)); }
    Order placeOrder(const std::string&, const std::string&, const std::map<std::string, int>&) { throw std::logic_error("TODO"); }
    Order updateStatus(const std::string&, OrderStatus) { throw std::logic_error("TODO"); }
};

int main() {
    FoodDelivery app;
    std::cout << "Food delivery skeleton ready: implement order state machine and agent assignment\\n";
}
`,
    },
    next: ["ride-sharing", "notification-system"],
  },
  {
    slug: "ride-sharing",
    title: "Ride Sharing Application",
    kind: 'LLD',
    difficulty: "Hard",
    tags: ["strategy-pattern", "state-pattern", "concurrency", "observer-pattern", "extensibility"],
    companies: ["Uber", "Ola", "Lyft", "Grab", "Rapido"],
    summary: "Rider-driver matching by vehicle type and distance, ride lifecycle, fare strategies with surge.",
    statement: `Design the core of a ride-hailing app like Uber or Ola. Drivers go online with a vehicle type (bike, auto, sedan, SUV) and continuously report their location. A rider requests a ride from a pickup to a drop location for a vehicle type; the system matches the nearest available driver of that type within a search radius, and the ride proceeds through its lifecycle until the fare is charged.

Expect deep questions on matching (how to find nearby drivers fast and never give one driver two rides), the ride state machine, fare calculation with surge pricing, and what happens on cancellations and driver no-shows.`,
    functional: [
      "Drivers register with a vehicle type, go online/offline, and update their location",
      "Riders request a ride with pickup, drop and vehicle type",
      "Match the nearest available driver of the requested type within a search radius",
      "Ride lifecycle: REQUESTED -> ACCEPTED -> IN_PROGRESS -> COMPLETED, CANCELLED before start",
      "A matched driver is unavailable until the ride completes or is cancelled",
      "Compute fare on completion: (base + per_km * distance) * surge, rate by vehicle type",
      "Fare estimate before booking using the same pricing strategy",
      "Ride history for riders and drivers; rating after completion",
    ],
    nonFunctional: [
      "A driver is never matched to two concurrent rides",
      "Matching latency under a second at city scale (geo index, not a full scan)",
      "Location updates are high write volume (every 4-5 s per driver) - keep them out of the main DB",
      "Pricing and matching strategies are replaceable per city",
      "Ride state transitions are consistent and auditable",
    ],
    clarifyingQuestions: [
      { q: "Does the driver accept or is assignment automatic?", a: "Automatic assignment for this round; accept/decline with timeout is a follow-up." },
      { q: "How is distance computed?", a: "Straight-line for matching and fare here; road distance from a maps service in production." },
      { q: "What is the search radius?", a: "Configurable, e.g. 5 km; no match within radius means \"no drivers available\"." },
      { q: "How does surge work?", a: "A multiplier per area set by a demand/supply job; apply it at request time and lock it into the ride." },
      { q: "Shared rides / pooling?", a: "Out of scope initially; mention how the model extends." },
      { q: "Payment?", a: "External payment service charges the fare on completion." },
    ],
    hints: [
      "Two very different write paths: frequent location updates and rare ride requests. Design them separately.",
      "Entities: Rider, Driver, Vehicle (type), Location, Ride, Fare; enums VehicleType, RideStatus, DriverStatus.",
      "A Ride links one Rider and one Driver, and holds pickup, drop, status and the surge locked at request time.",
      "Matching is a Strategy (nearest, highest-rated, least idle). Fare is a Strategy with a surge decorator. Ride lifecycle is a State machine.",
      "Many riders may grab the same nearest driver simultaneously. Make \"find candidate + mark driver BUSY\" atomic, or CAS the driver status and fall back to the next candidate.",
      "Index online drivers by geohash/quadtree cells per vehicle type, search the rider's cell plus neighbours, then sort the few candidates by distance.",
    ],
    sections: [
      { title: "Entities and classes", body: `- \`Rider\`, \`Driver\` - ids, profile, rating
- \`Vehicle\` - plate, \`VehicleType {BIKE, AUTO, SEDAN, SUV}\`
- \`Location\` - lat/lng (x, y in the interview)
- \`Ride\` - id, rider, driver, pickup, drop, \`RideStatus\`, surge, fare
- \`DriverMatchingStrategy\` (interface) - \`NearestDriverStrategy\`
- \`PricingStrategy\` (interface) - \`DistancePricing\`; surge as a multiplier/decorator
- \`LocationIndex\` - geo index of online free drivers per vehicle type
- \`RideService\` - facade: \`requestRide\`, \`startRide\`, \`completeRide\`, \`cancelRide\`` },
      { title: "Class relationships", body: `- \`Driver\` **has 1** \`Vehicle\`; \`Ride\` **has 1** \`Rider\` and **0..1** \`Driver\`
- \`RideService\` **uses** \`DriverMatchingStrategy\`, \`PricingStrategy\`, \`LocationIndex\`
- \`NearestDriverStrategy\` **implements** \`DriverMatchingStrategy\`; \`DistancePricing\` **implements** \`PricingStrategy\`
- \`SurgePricing\` **decorates** any \`PricingStrategy\`
- Ride state machine:

\`\`\`
REQUESTED -> ACCEPTED -> IN_PROGRESS -> COMPLETED
     \\-----------\\--> CANCELLED
\`\`\`` },
      { title: "Design patterns", body: `- **Strategy** - matching and pricing vary by city and product
- **Decorator** - \`SurgePricing(DistancePricing)\` layers the multiplier without changing base pricing
- **State** - ride transitions validated in one place
- **Observer** - rider app, driver app, payments and analytics react to ride events
- **Factory** - vehicle-type specific fare configs` },
      { title: "SOLID principles", body: `- **S**: location index, matching, pricing and ride lifecycle are separate classes
- **O**: new vehicle type = new rate row; new matching rule = new strategy
- **L**: decorated and plain pricing strategies are interchangeable
- **I**: driver app API (location, accept, start, end) vs rider app API (estimate, request, cancel)
- **D**: \`RideService\` depends on abstractions, wiring chosen per city at startup` },
      { title: "API design", body: `\`\`\`
PUT  /drivers/{id}/location {lat, lng}         (high volume, to location service / Redis)
POST /drivers/{id}/status   {ONLINE|OFFLINE}
POST /fare-estimates        {pickup, drop, vehicleType}          -> {fare, surge, estimateId}
POST /rides                 {riderId, pickup, drop, vehicleType, estimateId}   Idempotency-Key
     -> 201 {rideId, driver, eta} | 404 no drivers
POST /rides/{id}/start | /complete | /cancel   -> 200 | 409 illegal transition
WS   /rides/{id}/events      driver location + status
\`\`\`` },
      { title: "Database schema", body: `\`\`\`sql
drivers(id PK, name, vehicle_type, plate, rating, status, version)
riders(id PK, name, rating)
rides(id PK, rider_id, driver_id, vehicle_type, pickup_lat, pickup_lng, drop_lat, drop_lng,
      status, surge NUMERIC, fare BIGINT, requested_at, started_at, completed_at)
  -- index (driver_id, status), (rider_id, requested_at)
  -- partial unique index: one active ride per driver_id (status IN ACCEPTED, IN_PROGRESS)
-- live locations live in Redis GEO: GEOADD drivers:{city}:{type} lng lat driverId
\`\`\`` },
      { title: "Edge cases", body: `- No driver within radius - expand radius once, then fail with a clear message
- Driver goes offline or loses network after matching - timeout, rematch, compensate rider
- Rider cancels after driver arrived - cancellation fee rule
- Driver and rider request cancel at the same moment - CAS on status, one wins
- Surge changes between estimate and booking - honour the estimate for N minutes
- Completing a ride that never started; starting a cancelled ride` },
      { title: "Concurrency considerations", body: `- Race: two ride requests choose the same nearest driver. Reserve atomically:
  \`UPDATE drivers SET status='ON_TRIP', version=version+1 WHERE id=? AND status='AVAILABLE'\`; if 0 rows, take the next candidate.
- In Redis: remove the driver from the free GEO set with a Lua script that checks and removes in one step.
- Ride transitions use compare-and-set on \`status\` so cancel vs start cannot both succeed.
- Location updates are last-write-wins and need no locking; never block them behind ride transactions.
- Partition matching by city/geo cell so locks never span the whole fleet.` },
      { title: "Implementation challenges", body: `- Geo search: geohash precision vs cell size; search neighbouring cells to avoid edge misses
- Fairness: nearest-only can starve some drivers; mix in idle time
- Fare correctness: lock surge at request time, compute in integer minor units
- Handling stale locations (drivers who stopped reporting) - TTL on location entries
- Exactly-once charging on completion: idempotent payment with ride id as key` },
    ],
    reference: {
      nodes: [
        { id: "svc", kind: "class", label: "RideService\n+ requestRide(rider, pickup, drop, type): Ride\n+ startRide(rideId)\n+ completeRide(rideId): long\n+ cancelRide(rideId)" },
        { id: "driver", kind: "class", label: "Driver\n- id: str\n- vehicleType: VehicleType\n- location: Location\n- available: bool" },
        { id: "rider", kind: "class", label: "Rider\n- id: str\n- rating: float" },
        { id: "ride", kind: "class", label: "Ride\n- id: str\n- pickup, drop: Location\n- status: RideStatus\n- surge: float\n- fare: long" },
        { id: "match", kind: "interface", label: "DriverMatchingStrategy\n+ match(pickup, type, drivers): Driver" },
        { id: "nearest", kind: "class", label: "NearestDriverStrategy\n- radiusKm: float\n+ match(...): Driver" },
        { id: "pricing", kind: "interface", label: "PricingStrategy\n+ fare(ride, km): long" },
        { id: "surge", kind: "class", label: "SurgePricing\n- inner: PricingStrategy\n- multiplier: float\n+ fare(ride, km): long" },
        { id: "index", kind: "class", label: "LocationIndex\n+ update(driverId, loc)\n+ nearby(loc, type, radius): List<Driver>" },
        { id: "status", kind: "enum", label: "RideStatus\nREQUESTED, ACCEPTED\nIN_PROGRESS\nCOMPLETED\nCANCELLED" },
        { id: "vtype", kind: "enum", label: "VehicleType\nBIKE\nAUTO\nSEDAN\nSUV" },
      ],
      edges: [
        { from: "svc", to: "ride", label: "creates" },
        { from: "svc", to: "match", label: "uses" },
        { from: "svc", to: "pricing", label: "uses" },
        { from: "svc", to: "index", label: "uses" },
        { from: "nearest", to: "match", label: "implements" },
        { from: "surge", to: "pricing", label: "implements" },
        { from: "ride", to: "rider", label: "for" },
        { from: "ride", to: "driver", label: "assigned 0..1" },
        { from: "ride", to: "status", label: "uses" },
        { from: "driver", to: "vtype", label: "uses" },
      ],
    },
    rubric: [
      { dimension: "Requirement coverage", keywords: ["driver", "rider", "ride", "match", "fare", "surge", "cancel", "location"] },
      { dimension: "Class design", keywords: ["ride", "driver", "rider", "ridestatus", "vehicletype", "location", "enum"] },
      { dimension: "Design patterns", keywords: ["strategy", "decorator", "state", "observer", "factory", "matching"] },
      { dimension: "Concurrency", keywords: ["lock", "atomic", "compare-and-set", "cas", "race", "optimistic", "version", "lua"] },
      { dimension: "Database design", keywords: ["rides", "drivers", "index", "unique", "redis", "geo"] },
      { dimension: "Trade-offs", keywords: ["geohash", "quadtree", "radius", "nearest", "fairness", "trade-off", "tradeoff"] },
      { dimension: "API design", keywords: ["post", "put", "websocket", "idempotency", "estimate", "409"] },
      { dimension: "SOLID principles", keywords: ["open/closed", "single responsibility", "interface", "dependency inversion", "solid"] },
    ],
    followUps: [
      "Fifty riders at a stadium exit request at the same second, and there are 20 drivers nearby. Walk me through matching.",
      "How do you find drivers within 3 km among 500,000 online drivers in under 100 ms?",
      "Add driver accept/decline with a 15 second timeout. What changes in the state machine?",
      "Surge changes between the fare estimate and ride confirmation. Which value wins and why?",
      "Design ride pooling: two riders share one car. What new entities and constraints?",
      "A driver's app stops sending locations mid-trip. How do you detect it and compute the fare?",
      "How do you prevent a driver from being double-charged a cancellation fee on retried requests?",
    ],
    code: {
      python: {
        starter: `from enum import Enum


class VehicleType(Enum):
    BIKE = 1
    AUTO = 2
    SEDAN = 3


class RideStatus(Enum):
    ACCEPTED = 1
    IN_PROGRESS = 2
    COMPLETED = 3
    CANCELLED = 4


class NoDriverAvailable(Exception):
    pass


class InvalidRideState(Exception):
    pass


class RideService:
    """Locations are (x, y) in km; distance is Euclidean. Rates per km by type: BIKE 5, AUTO 8, SEDAN 12;
    base fare 30 for all. fare = round((30 + rate * trip_km) * surge) where surge is captured at request time.
    A matched driver is unavailable until the ride completes or is cancelled. Must be thread-safe."""

    def __init__(self, radius_km: float = 5.0):
        raise NotImplementedError

    def add_driver(self, driver_id: str, vtype: VehicleType, location: tuple) -> None:
        raise NotImplementedError

    def update_location(self, driver_id: str, location: tuple) -> None:
        raise NotImplementedError

    def set_surge(self, multiplier: float) -> None:
        raise NotImplementedError

    def request_ride(self, rider_id: str, pickup: tuple, drop: tuple, vtype: VehicleType) -> str:
        """Match the nearest available driver of vtype within radius (ties: lowest driver id).
        Return the ride id (status ACCEPTED). Raise NoDriverAvailable otherwise."""
        raise NotImplementedError

    def driver_of(self, ride_id: str) -> str:
        raise NotImplementedError

    def status(self, ride_id: str) -> RideStatus:
        raise NotImplementedError

    def start_ride(self, ride_id: str) -> None:
        """ACCEPTED -> IN_PROGRESS, else raise InvalidRideState."""
        raise NotImplementedError

    def complete_ride(self, ride_id: str) -> int:
        """IN_PROGRESS -> COMPLETED; free the driver at the drop location; return the fare."""
        raise NotImplementedError

    def cancel_ride(self, ride_id: str) -> None:
        """Only from ACCEPTED; frees the driver."""
        raise NotImplementedError
`,
        solution: `import itertools
import math
import threading
from enum import Enum


class VehicleType(Enum):
    BIKE = 1
    AUTO = 2
    SEDAN = 3


class RideStatus(Enum):
    ACCEPTED = 1
    IN_PROGRESS = 2
    COMPLETED = 3
    CANCELLED = 4


class NoDriverAvailable(Exception):
    pass


class InvalidRideState(Exception):
    pass


RATES = {VehicleType.BIKE: 5, VehicleType.AUTO: 8, VehicleType.SEDAN: 12}
BASE = 30


class DistancePricing:
    def fare(self, vtype, km, surge):
        return round((BASE + RATES[vtype] * km) * surge)


class _Ride:
    def __init__(self, rid, rider, driver, pickup, drop, vtype, surge):
        self.id, self.rider, self.driver = rid, rider, driver
        self.pickup, self.drop, self.vtype, self.surge = pickup, drop, vtype, surge
        self.status = RideStatus.ACCEPTED


class RideService:
    def __init__(self, radius_km: float = 5.0):
        self.radius = radius_km
        self.drivers = {}       # id -> [vtype, location]
        self.available = set()
        self.rides = {}
        self.surge = 1.0
        self.pricing = DistancePricing()
        self.ids = itertools.count(1)
        self.lock = threading.Lock()  # shortcut: global lock; partition by geo cell at city scale

    def add_driver(self, driver_id, vtype, location):
        with self.lock:
            self.drivers[driver_id] = [vtype, location]
            self.available.add(driver_id)

    def update_location(self, driver_id, location):
        with self.lock:
            self.drivers[driver_id][1] = location

    def set_surge(self, multiplier):
        if multiplier < 1:
            raise ValueError("surge must be >= 1")
        self.surge = multiplier

    def request_ride(self, rider_id, pickup, drop, vtype):
        with self.lock:  # candidate search + reservation is one critical section
            cands = [(math.dist(self.drivers[d][1], pickup), d) for d in self.available
                     if self.drivers[d][0] == vtype]
            cands = [c for c in cands if c[0] <= self.radius]
            if not cands:
                raise NoDriverAvailable(vtype.name)
            _, driver = min(cands)
            self.available.discard(driver)
            ride = _Ride(f"R{next(self.ids)}", rider_id, driver, pickup, drop, vtype, self.surge)
            self.rides[ride.id] = ride
            return ride.id

    def driver_of(self, ride_id):
        return self.rides[ride_id].driver

    def status(self, ride_id):
        return self.rides[ride_id].status

    def _transition(self, ride, frm, to):
        if ride.status != frm:
            raise InvalidRideState(f"{ride.status.name} -> {to.name}")
        ride.status = to

    def start_ride(self, ride_id):
        with self.lock:
            self._transition(self.rides[ride_id], RideStatus.ACCEPTED, RideStatus.IN_PROGRESS)

    def complete_ride(self, ride_id):
        with self.lock:
            r = self.rides[ride_id]
            self._transition(r, RideStatus.IN_PROGRESS, RideStatus.COMPLETED)
            self.drivers[r.driver][1] = r.drop
            self.available.add(r.driver)
            return self.pricing.fare(r.vtype, math.dist(r.pickup, r.drop), r.surge)

    def cancel_ride(self, ride_id):
        with self.lock:
            r = self.rides[ride_id]
            self._transition(r, RideStatus.ACCEPTED, RideStatus.CANCELLED)
            self.available.add(r.driver)
`,
        tests: `import threading


def _svc():
    s = RideService(radius_km=5)
    s.add_driver("d_sedan_far", VehicleType.SEDAN, (3, 4))   # 5 km
    s.add_driver("d_sedan_near", VehicleType.SEDAN, (1, 0))  # 1 km
    s.add_driver("d_auto", VehicleType.AUTO, (0, 0))
    return s


def test_matches_nearest_driver_of_type():
    s = _svc()
    r = s.request_ride("u1", (0, 0), (6, 8), VehicleType.SEDAN)
    assert s.driver_of(r) == "d_sedan_near" and s.status(r) == RideStatus.ACCEPTED


def test_busy_driver_not_rematched_and_radius_enforced():
    s = _svc()
    s.request_ride("u1", (0, 0), (1, 1), VehicleType.SEDAN)
    r2 = s.request_ride("u2", (0, 0), (1, 1), VehicleType.SEDAN)
    assert s.driver_of(r2) == "d_sedan_far"
    try:
        s.request_ride("u3", (0, 0), (1, 1), VehicleType.SEDAN)
        assert False
    except NoDriverAvailable:
        pass
    try:
        s.request_ride("u4", (100, 100), (1, 1), VehicleType.AUTO)
        assert False, "outside radius"
    except NoDriverAvailable:
        pass


def test_fare_with_surge_locked_at_request():
    s = _svc()
    s.set_surge(1.5)
    r = s.request_ride("u1", (0, 0), (6, 8), VehicleType.SEDAN)   # 10 km
    s.set_surge(3.0)
    s.start_ride(r)
    assert s.complete_ride(r) == round((30 + 12 * 10) * 1.5)


def test_state_machine_rejects_illegal_moves():
    s = _svc()
    r = s.request_ride("u1", (0, 0), (0, 3), VehicleType.AUTO)
    try:
        s.complete_ride(r)
        assert False, "cannot complete before start"
    except InvalidRideState:
        pass
    s.start_ride(r)
    try:
        s.cancel_ride(r)
        assert False, "cannot cancel in progress"
    except InvalidRideState:
        pass


def test_cancel_and_complete_free_driver():
    s = _svc()
    r = s.request_ride("u1", (0, 0), (0, 3), VehicleType.AUTO)
    s.cancel_ride(r)
    r2 = s.request_ride("u2", (0, 0), (0, 3), VehicleType.AUTO)
    s.start_ride(r2)
    assert s.complete_ride(r2) == 30 + 8 * 3
    # driver now at the drop point (0, 3)
    r3 = s.request_ride("u3", (0, 4), (0, 5), VehicleType.AUTO)
    assert s.driver_of(r3) == "d_auto"


def test_concurrent_requests_never_share_a_driver():
    s = RideService(radius_km=100)
    for i in range(3):
        s.add_driver(f"d{i}", VehicleType.BIKE, (i, 0))
    got, fails = [], []

    def req(u):
        try:
            got.append(s.driver_of(s.request_ride(u, (0, 0), (1, 1), VehicleType.BIKE)))
        except NoDriverAvailable:
            fails.append(u)

    ts = [threading.Thread(target=req, args=(f"u{i}",)) for i in range(12)]
    for t in ts:
        t.start()
    for t in ts:
        t.join()
    assert sorted(got) == ["d0", "d1", "d2"] and len(fails) == 9
`,
      },
      java: `import java.util.*;

public class Main {
    enum VehicleType { BIKE, AUTO, SEDAN }
    enum RideStatus { ACCEPTED, IN_PROGRESS, COMPLETED, CANCELLED }

    static class NoDriverAvailableException extends RuntimeException { NoDriverAvailableException(String m) { super(m); } }
    static class InvalidRideStateException extends RuntimeException { InvalidRideStateException(String m) { super(m); } }

    record Location(double x, double y) {}

    interface PricingStrategy { long fare(VehicleType type, double km); }

    static class SurgePricing implements PricingStrategy {
        private final PricingStrategy inner;
        private final double multiplier;
        SurgePricing(PricingStrategy inner, double multiplier) { this.inner = inner; this.multiplier = multiplier; }
        public long fare(VehicleType type, double km) { throw new UnsupportedOperationException("TODO"); }
    }

    interface DriverMatchingStrategy { Optional<String> match(Location pickup, VehicleType type, Map<String, Location> free); }

    static class RideService {
        private final double radiusKm;
        RideService(double radiusKm) { this.radiusKm = radiusKm; }
        void addDriver(String id, VehicleType type, Location loc) { throw new UnsupportedOperationException("TODO"); }
        void updateLocation(String id, Location loc) { throw new UnsupportedOperationException("TODO"); }
        synchronized String requestRide(String riderId, Location pickup, Location drop, VehicleType type) { throw new UnsupportedOperationException("TODO"); }
        synchronized void startRide(String rideId) { throw new UnsupportedOperationException("TODO"); }
        synchronized long completeRide(String rideId) { throw new UnsupportedOperationException("TODO"); }
        synchronized void cancelRide(String rideId) { throw new UnsupportedOperationException("TODO"); }
    }

    public static void main(String[] args) {
        new RideService(5.0);
        System.out.println("Ride sharing skeleton ready: implement matching, ride states and pricing");
    }
}
`,
      cpp: `#include <iostream>
#include <mutex>
#include <stdexcept>
#include <string>

enum class VehicleType { BIKE, AUTO, SEDAN };
enum class RideStatus { ACCEPTED, IN_PROGRESS, COMPLETED, CANCELLED };

struct NoDriverAvailable : std::runtime_error { using std::runtime_error::runtime_error; };
struct InvalidRideState : std::runtime_error { using std::runtime_error::runtime_error; };
struct Location { double x, y; };

class PricingStrategy {
public:
    virtual ~PricingStrategy() = default;
    virtual long long fare(VehicleType type, double km, double surge) const = 0;
};

class RideService {
    double radiusKm;
    std::mutex mu;
public:
    explicit RideService(double r) : radiusKm(r) {}
    void addDriver(const std::string&, VehicleType, Location) { throw std::logic_error("TODO"); }
    void updateLocation(const std::string&, Location) { throw std::logic_error("TODO"); }
    std::string requestRide(const std::string&, Location, Location, VehicleType) { throw std::logic_error("TODO"); }
    void startRide(const std::string&) { throw std::logic_error("TODO"); }
    long long completeRide(const std::string&) { throw std::logic_error("TODO"); }
    void cancelRide(const std::string&) { throw std::logic_error("TODO"); }
};

int main() {
    RideService svc(5.0);
    std::cout << "Ride sharing skeleton ready: implement matching, ride states and pricing\\n";
}
`,
    },
    next: ["food-delivery", "payment-system"],
  },
  {
    slug: "library-management",
    title: "Library Management System",
    kind: 'LLD',
    difficulty: "Easy",
    tags: ["oop", "solid", "observer-pattern", "database-indexing", "design-patterns"],
    companies: ["Amazon", "Microsoft", "Oracle", "Infosys", "Goldman Sachs"],
    summary: "Books vs physical copies, loans with limits and due dates, fines, and FIFO reservations.",
    statement: `Design a library management system. The library holds books (a title/ISBN) and multiple physical copies of each. Members search the catalogue, borrow copies for a fixed loan period, return them, and pay fines for late returns. When every copy of a book is out, members can reserve it and are served in order as copies come back.

This is a classic object-modelling question: the key insight is separating the catalogue entry (\`Book\`) from the physical item (\`BookCopy\`), and keeping loan rules (limits, due dates, fines, reservations) in policies rather than scattered across classes.`,
    functional: [
      "Add books (ISBN, title, author) and physical copies with barcodes",
      "Search the catalogue by title or author (case-insensitive substring)",
      "Register members; a member may hold at most N copies at once (default 3)",
      "Check out an available copy for a fixed period (default 14 days)",
      "Return a copy; charge a fine per overdue day",
      "Block checkout while a member has unpaid fines",
      "Reserve a book when no copy is available; returned copies are held for the first reserver (FIFO)",
      "Pay fines; list a member's current loans",
    ],
    nonFunctional: [
      "A copy can be on loan to only one member at a time",
      "Loan and fine rules configurable per member type (student, faculty) without code changes to the core",
      "Catalogue search fast for large collections (indexed)",
      "Full loan history retained for auditing",
    ],
    clarifyingQuestions: [
      { q: "Book vs copy - do we track individual copies?", a: "Yes. A Book is the catalogue entry; each BookCopy has its own barcode and status." },
      { q: "Loan limit and period?", a: "3 copies, 14 days for regular members; faculty may differ (policy)." },
      { q: "How are fines computed?", a: "Fixed amount per day late (10 units/day), charged on return." },
      { q: "What happens to a reserved returned copy?", a: "It is held for the first member in the reservation queue; others cannot borrow it." },
      { q: "Can members renew?", a: "Yes once, if nobody has reserved the book (follow-up)." },
      { q: "Time representation?", a: "Use day numbers (integers) so tests are deterministic." },
    ],
    hints: [
      "Start with the actors: member, librarian. What does each do to a book?",
      "Key split: Book (ISBN, title, author) vs BookCopy (barcode, status). Add Member, Loan, Reservation, Fine.",
      "A Book has many BookCopies; a Loan links one Member to one BookCopy with due date; Reservations queue Members per Book.",
      "Put limits, loan period and fine rate in a LoanPolicy (Strategy) per member type; notify reservers via Observer.",
      "Two librarians may check out the last copy at once: make \"pick available copy + mark loaned\" atomic (lock or conditional update).",
      "Reservation queue per ISBN (FIFO deque). On return, if the queue is non-empty, mark the copy RESERVED for the head member instead of AVAILABLE.",
    ],
    sections: [
      { title: "Entities and classes", body: `- \`Library\` - facade: \`checkout\`, \`return_copy\`, \`reserve\`, \`search\`
- \`Book\` - ISBN, title, author (catalogue entry)
- \`BookCopy\` - barcode, ISBN, \`CopyStatus {AVAILABLE, LOANED, RESERVED, LOST}\`
- \`Member\` - id, type, active loans, fine balance
- \`Loan\` - copy, member, issued day, due day, returned day
- \`Reservation\` - member, ISBN, created at (queued per ISBN)
- \`LoanPolicy\` (interface) - max loans, loan days, fine per day; \`StudentPolicy\`, \`FacultyPolicy\`
- \`Catalog\` - search indexes by title and author` },
      { title: "Class relationships", body: `- \`Library\` **has** a \`Catalog\`, **has 0..*** \`Member\`
- \`Book\` **has 1..*** \`BookCopy\`
- \`Loan\` **links** one \`Member\` and one \`BookCopy\`; \`Member\` **has 0..N** active \`Loan\`s
- \`Reservation\` **queues** a \`Member\` for a \`Book\` (not a copy)
- \`Library\` **uses** \`LoanPolicy\` per member type; \`StudentPolicy\` **implements** \`LoanPolicy\`
- \`NotificationService\` **observes** returns to alert the next reserver` },
      { title: "Design patterns", body: `- **Strategy** - \`LoanPolicy\` per member type (limits, period, fine rate)
- **Observer** - copy returned -> notify the first reserver; due soon -> reminder
- **State** - \`BookCopy\` status transitions (AVAILABLE -> LOANED -> AVAILABLE/RESERVED)
- **Facade** - \`Library\` exposes the use cases; **Repository** for persistence
- **Factory** - member creation by type picks the policy` },
      { title: "SOLID principles", body: `- **S**: \`Catalog\` searches, \`Library\` orchestrates loans, \`FineCalculator\`/policy computes fines
- **O**: new member type (\`Guest\`) = new policy class
- **L**: every \`LoanPolicy\` returns sane non-negative limits; the core never special-cases types
- **I**: member-facing API (search, reserve) vs librarian API (checkout, return, add copy)
- **D**: \`Library\` depends on \`LoanPolicy\` and \`NotificationService\` interfaces` },
      { title: "API design", body: `\`\`\`
GET  /books?title=&author=                     -> [{isbn, title, author, available}]
POST /books {isbn, title, author}  ; POST /books/{isbn}/copies {barcode}
POST /loans {memberId, isbn}                   -> 201 {loanId, barcode, dueDate}
     -> 409 no copy | 403 limit reached or unpaid fines
POST /loans/{id}/return                        -> 200 {fine}
POST /books/{isbn}/reservations {memberId}     -> 201 {position}
POST /members/{id}/payments {amount}
\`\`\`` },
      { title: "Database schema", body: `\`\`\`sql
books(isbn PK, title, author)            -- index lower(title), lower(author) or full-text index
copies(barcode PK, isbn FK, status, version)     -- index (isbn, status)
members(id PK, type, fine_balance BIGINT)
loans(id PK, barcode FK, member_id FK, issued_on, due_on, returned_on, fine BIGINT)
  -- partial unique index: one open loan per barcode (returned_on IS NULL)
  -- index (member_id) WHERE returned_on IS NULL  (count active loans)
reservations(id PK, isbn FK, member_id FK, created_at, status)  -- index (isbn, created_at)
\`\`\`` },
      { title: "Edge cases", body: `- Returned late: fine = days late x rate; returned early or on the due day: 0
- Member at the loan limit or with unpaid fines tries to borrow
- Member reserves a book they already hold, or reserves twice
- Copy returned while reservations exist - hold it; the reserver never collects - expire the hold and move to the next
- Lost or damaged copy - mark LOST, charge replacement cost
- Search with mixed case and partial words` },
      { title: "Concurrency considerations", body: `- Race on the last copy: two checkouts both see it AVAILABLE. Use
  \`UPDATE copies SET status='LOANED' WHERE barcode=? AND status='AVAILABLE'\` and check affected rows, or lock per ISBN in memory.
- Loan-limit check and loan insert must be in the same transaction, or a member could exceed the limit with parallel requests.
- Reservation queue updates on return and new reservations must be serialised per ISBN.
- Fine payment and checkout race: read the fine balance inside the checkout transaction.` },
      { title: "Implementation challenges", body: `- Modelling Book vs BookCopy correctly - the most common interview mistake
- Keeping reservation holds fair (FIFO) with expiry of uncollected holds
- Fines: integer amounts; inject "today" for testability
- Search at scale: inverted index / full-text search rather than LIKE '%x%'
- Policy changes should not retroactively change open loans' due dates` },
    ],
    reference: {
      nodes: [
        { id: "lib", kind: "class", label: "Library\n- catalog: Catalog\n- members: Map<id, Member>\n+ checkout(memberId, isbn, today): str\n+ returnCopy(barcode, today): int\n+ reserve(memberId, isbn)" },
        { id: "book", kind: "class", label: "Book\n- isbn: str\n- title: str\n- author: str" },
        { id: "copy", kind: "class", label: "BookCopy\n- barcode: str\n- isbn: str\n- status: CopyStatus" },
        { id: "member", kind: "class", label: "Member\n- id: str\n- loans: List<Loan>\n- fines: int" },
        { id: "loan", kind: "class", label: "Loan\n- copy: BookCopy\n- member: Member\n- dueDay: int" },
        { id: "res", kind: "class", label: "Reservation\n- memberId: str\n- isbn: str\n- createdAt: int" },
        { id: "policy", kind: "interface", label: "LoanPolicy\n+ maxLoans(): int\n+ loanDays(): int\n+ finePerDay(): int" },
        { id: "student", kind: "class", label: "StudentPolicy\n+ maxLoans(): int" },
        { id: "catalog", kind: "class", label: "Catalog\n+ search(title, author): List<Book>" },
        { id: "status", kind: "enum", label: "CopyStatus\nAVAILABLE\nLOANED\nRESERVED\nLOST" },
      ],
      edges: [
        { from: "lib", to: "catalog", label: "has 1" },
        { from: "catalog", to: "book", label: "indexes 0..*" },
        { from: "book", to: "copy", label: "has 1..*" },
        { from: "lib", to: "member", label: "has 0..*" },
        { from: "member", to: "loan", label: "has 0..N" },
        { from: "loan", to: "copy", label: "of" },
        { from: "res", to: "book", label: "for" },
        { from: "lib", to: "policy", label: "uses" },
        { from: "student", to: "policy", label: "implements" },
        { from: "copy", to: "status", label: "uses" },
      ],
    },
    rubric: [
      { dimension: "Requirement coverage", keywords: ["checkout", "return", "fine", "reserve", "search", "limit", "due"] },
      { dimension: "Class design", keywords: ["book", "bookcopy", "copy", "member", "loan", "reservation", "catalog"] },
      { dimension: "Design patterns", keywords: ["strategy", "loanpolicy", "observer", "state", "facade", "repository"] },
      { dimension: "SOLID principles", keywords: ["single responsibility", "open/closed", "open closed", "interface", "dependency inversion"] },
      { dimension: "Database design", keywords: ["isbn", "barcode", "loans", "index", "foreign key", "unique", "full-text"] },
      { dimension: "Concurrency", keywords: ["lock", "atomic", "transaction", "race", "optimistic", "version"] },
      { dimension: "API design", keywords: ["post", "get", "loans", "reservations", "409", "403"] },
    ],
    followUps: [
      "Why separate Book and BookCopy? What breaks if you merge them?",
      "Faculty can borrow 10 books for 60 days. How do you add that without if-else on member type?",
      "Two librarians check out the last copy at the same instant. What happens?",
      "A reserved copy is never collected. How do you handle hold expiry?",
      "Add renewals: allowed once, and only if nobody reserved the book.",
      "Search must handle 10 million titles with typo tolerance. What changes?",
      "Support multiple branches with inter-branch transfers.",
    ],
    code: {
      python: {
        starter: `class LibraryError(Exception):
    """Raised for any refused operation (no copy, limit reached, unpaid fines, unknown ids)."""


class Library:
    """Days are integers. A loan is due on issue_day + loan_days; fine = (return_day - due_day) * fine_per_day
    when positive. Fines are added to the member's balance; any unpaid fine blocks checkout.
    Reservations are FIFO per ISBN; a returned copy of a reserved book is held for the first reserver."""

    def __init__(self, max_loans: int = 3, loan_days: int = 14, fine_per_day: int = 10):
        raise NotImplementedError

    def add_book(self, isbn: str, title: str, author: str) -> None:
        raise NotImplementedError

    def add_copy(self, isbn: str, barcode: str) -> None:
        raise NotImplementedError

    def add_member(self, member_id: str) -> None:
        raise NotImplementedError

    def search(self, title: str = None, author: str = None) -> list:
        """Case-insensitive substring match on the given fields; return sorted ISBNs."""
        raise NotImplementedError

    def checkout(self, member_id: str, isbn: str, today: int) -> str:
        """Return the barcode of the copy issued (lowest available barcode, or the one held for this member).
        Raise LibraryError if no copy is available to this member, the limit is reached, or fines are unpaid."""
        raise NotImplementedError

    def return_copy(self, barcode: str, today: int) -> int:
        """Close the loan and return the fine charged for it."""
        raise NotImplementedError

    def reserve(self, member_id: str, isbn: str) -> int:
        """Join the FIFO queue; return 1-based position."""
        raise NotImplementedError

    def fines(self, member_id: str) -> int:
        raise NotImplementedError

    def pay_fine(self, member_id: str, amount: int) -> None:
        raise NotImplementedError
`,
        solution: `import threading
from collections import deque


class LibraryError(Exception):
    pass


class Library:
    def __init__(self, max_loans: int = 3, loan_days: int = 14, fine_per_day: int = 10):
        self.max_loans, self.loan_days, self.fine_per_day = max_loans, loan_days, fine_per_day
        self.books = {}        # isbn -> (title, author)
        self.copies = {}       # barcode -> isbn
        self.status = {}       # barcode -> 'AVAILABLE' | 'LOANED' | ('HELD', member_id)
        self.loans = {}        # barcode -> (member_id, due_day)
        self.members = {}      # member_id -> {'loans': set(), 'fines': int}
        self.queue = {}        # isbn -> deque of member ids
        self.lock = threading.Lock()

    def add_book(self, isbn, title, author):
        self.books[isbn] = (title, author)
        self.queue.setdefault(isbn, deque())

    def add_copy(self, isbn, barcode):
        if isbn not in self.books:
            raise LibraryError("unknown isbn")
        with self.lock:
            self.copies[barcode] = isbn
            self.status[barcode] = 'AVAILABLE'

    def add_member(self, member_id):
        self.members[member_id] = {'loans': set(), 'fines': 0}

    def search(self, title=None, author=None):
        t, a = (title or '').lower(), (author or '').lower()
        return sorted(i for i, (bt, ba) in self.books.items() if t in bt.lower() and a in ba.lower())

    def checkout(self, member_id, isbn, today):
        with self.lock:
            m = self.members.get(member_id)
            if m is None or isbn not in self.books:
                raise LibraryError("unknown member or book")
            if m['fines'] > 0:
                raise LibraryError("unpaid fines")
            if len(m['loans']) >= self.max_loans:
                raise LibraryError("loan limit reached")
            mine = [b for b, i in self.copies.items() if i == isbn and self.status[b] == ('HELD', member_id)]
            free = sorted(b for b, i in self.copies.items() if i == isbn and self.status[b] == 'AVAILABLE')
            if not mine and not free:
                raise LibraryError("no copy available")
            barcode = (mine or free)[0]
            self.status[barcode] = 'LOANED'
            self.loans[barcode] = (member_id, today + self.loan_days)
            m['loans'].add(barcode)
            return barcode

    def return_copy(self, barcode, today):
        with self.lock:
            if barcode not in self.loans:
                raise LibraryError("copy not on loan")
            member_id, due = self.loans.pop(barcode)
            m = self.members[member_id]
            m['loans'].discard(barcode)
            fine = max(0, today - due) * self.fine_per_day
            m['fines'] += fine
            q = self.queue[self.copies[barcode]]
            self.status[barcode] = ('HELD', q.popleft()) if q else 'AVAILABLE'
            return fine

    def reserve(self, member_id, isbn):
        with self.lock:
            if member_id not in self.members or isbn not in self.books:
                raise LibraryError("unknown member or book")
            q = self.queue[isbn]
            if member_id in q:
                raise LibraryError("already reserved")
            q.append(member_id)
            return len(q)

    def fines(self, member_id):
        return self.members[member_id]['fines']

    def pay_fine(self, member_id, amount):
        with self.lock:
            m = self.members[member_id]
            if amount <= 0 or amount > m['fines']:
                raise LibraryError("invalid amount")
            m['fines'] -= amount
`,
        tests: `def _lib():
    lib = Library(max_loans=2, loan_days=14, fine_per_day=10)
    lib.add_book("111", "Clean Code", "Robert Martin")
    lib.add_book("222", "Design Patterns", "Erich Gamma")
    lib.add_copy("111", "c1")
    lib.add_copy("111", "c2")
    lib.add_copy("222", "d1")
    for m in ("alice", "bob"):
        lib.add_member(m)
    return lib


def _refused(fn, *args):
    try:
        fn(*args)
        return False
    except LibraryError:
        return True


def test_search_case_insensitive():
    lib = _lib()
    assert lib.search(title="clean") == ["111"]
    assert lib.search(author="GAMMA") == ["222"]
    assert lib.search() == ["111", "222"]


def test_checkout_and_return_on_time():
    lib = _lib()
    assert lib.checkout("alice", "111", 0) == "c1"
    assert lib.checkout("bob", "111", 0) == "c2"
    assert _refused(lib.checkout, "bob", "111", 1)
    assert lib.return_copy("c1", 14) == 0
    assert lib.checkout("bob", "111", 15) == "c1"


def test_loan_limit():
    lib = _lib()
    lib.checkout("alice", "111", 0)
    lib.checkout("alice", "222", 0)
    assert _refused(lib.checkout, "alice", "111", 0)


def test_late_fine_blocks_until_paid():
    lib = _lib()
    lib.checkout("alice", "222", 0)
    assert lib.return_copy("d1", 17) == 30
    assert lib.fines("alice") == 30
    assert _refused(lib.checkout, "alice", "222", 18)
    lib.pay_fine("alice", 30)
    assert lib.checkout("alice", "222", 18) == "d1"


def test_reservation_holds_returned_copy_fifo():
    lib = _lib()
    lib.add_member("carol")
    lib.checkout("alice", "222", 0)
    assert lib.reserve("bob", "222") == 1
    assert lib.reserve("carol", "222") == 2
    lib.return_copy("d1", 5)
    assert _refused(lib.checkout, "carol", "222", 6)   # held for bob
    assert lib.checkout("bob", "222", 6) == "d1"
    lib.return_copy("d1", 7)
    assert lib.checkout("carol", "222", 8) == "d1"


def test_unknown_ids_and_double_reserve_refused():
    lib = _lib()
    assert _refused(lib.checkout, "zed", "111", 0)
    assert _refused(lib.return_copy, "c1", 0)
    lib.reserve("bob", "111")
    assert _refused(lib.reserve, "bob", "111")
`,
      },
      java: `import java.util.*;

public class Main {
    enum CopyStatus { AVAILABLE, LOANED, RESERVED, LOST }

    static class LibraryException extends RuntimeException { LibraryException(String m) { super(m); } }

    record Book(String isbn, String title, String author) {}

    static class BookCopy {
        final String barcode, isbn;
        CopyStatus status = CopyStatus.AVAILABLE;
        BookCopy(String barcode, String isbn) { this.barcode = barcode; this.isbn = isbn; }
    }

    interface LoanPolicy { int maxLoans(); int loanDays(); int finePerDay(); }

    static class StudentPolicy implements LoanPolicy {
        public int maxLoans() { return 3; }
        public int loanDays() { return 14; }
        public int finePerDay() { return 10; }
    }

    static class Library {
        private final LoanPolicy policy;
        Library(LoanPolicy policy) { this.policy = policy; }
        void addBook(String isbn, String title, String author) { throw new UnsupportedOperationException("TODO"); }
        void addCopy(String isbn, String barcode) { throw new UnsupportedOperationException("TODO"); }
        void addMember(String memberId) { throw new UnsupportedOperationException("TODO"); }
        List<String> search(String title, String author) { throw new UnsupportedOperationException("TODO"); }
        synchronized String checkout(String memberId, String isbn, int today) { throw new UnsupportedOperationException("TODO"); }
        synchronized int returnCopy(String barcode, int today) { throw new UnsupportedOperationException("TODO"); }
        synchronized int reserve(String memberId, String isbn) { throw new UnsupportedOperationException("TODO"); }
    }

    public static void main(String[] args) {
        new Library(new StudentPolicy());
        System.out.println("Library skeleton ready: implement loans, fines and reservations");
    }
}
`,
      cpp: `#include <iostream>
#include <mutex>
#include <stdexcept>
#include <string>
#include <vector>

enum class CopyStatus { AVAILABLE, LOANED, RESERVED, LOST };

struct LibraryError : std::runtime_error { using std::runtime_error::runtime_error; };

struct Book { std::string isbn, title, author; };
struct BookCopy { std::string barcode, isbn; CopyStatus status = CopyStatus::AVAILABLE; };

class LoanPolicy {
public:
    virtual ~LoanPolicy() = default;
    virtual int maxLoans() const { return 3; }
    virtual int loanDays() const { return 14; }
    virtual int finePerDay() const { return 10; }
};

class Library {
    const LoanPolicy& policy;
    std::mutex mu;
public:
    explicit Library(const LoanPolicy& p) : policy(p) {}
    void addBook(const std::string&, const std::string&, const std::string&) { throw std::logic_error("TODO"); }
    void addCopy(const std::string&, const std::string&) { throw std::logic_error("TODO"); }
    void addMember(const std::string&) { throw std::logic_error("TODO"); }
    std::vector<std::string> search(const std::string&, const std::string&) { throw std::logic_error("TODO"); }
    std::string checkout(const std::string&, const std::string&, int) { throw std::logic_error("TODO"); }
    int returnCopy(const std::string&, int) { throw std::logic_error("TODO"); }
    int reserve(const std::string&, const std::string&) { throw std::logic_error("TODO"); }
};

int main() {
    LoanPolicy policy;
    Library lib(policy);
    std::cout << "Library skeleton ready: implement loans, fines and reservations\\n";
}
`,
    },
    next: ["parking-lot", "hotel-booking"],
  },
];
