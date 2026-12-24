import type { Pattern } from '../types';

// Code samples use String.raw so backslashes survive; none contain backticks or ${.
export const patterns: Pattern[] = [
  {
    slug: 'singleton',
    name: 'Singleton',
    category: 'Creational',
    intent: 'Ensure a class has exactly one instance and provide a global access point to it.',
    whenToUse: [
      'Exactly one shared resource must exist (config registry, connection pool manager, ID generator).',
      'The instance is expensive to create and should be lazily initialised once.',
      'You need a single coordination point, e.g. a parking-lot-wide spot allocator.',
    ],
    pitfalls: [
      'Hidden global state makes unit testing hard; prefer dependency injection of a single instance.',
      'Naive lazy init is not thread-safe; use double-checked locking, a holder class, or an enum in Java.',
      'Becomes a dumping ground for unrelated responsibilities (violates SRP).',
    ],
    structure: {
      nodes: [
        { id: 'singleton', label: 'Singleton\n- instance: Singleton\n- Singleton()\n+ getInstance(): Singleton\n+ operation()', kind: 'class' },
        { id: 'client', label: 'Client\n+ run()', kind: 'class' },
      ],
      edges: [
        { from: 'client', to: 'singleton', label: 'uses' },
        { from: 'singleton', to: 'singleton', label: 'creates' },
      ],
    },
    code: {
      python: String.raw`import threading


class IdGenerator:
    _instance = None
    _lock = threading.Lock()

    def __new__(cls):
        if cls._instance is None:
            with cls._lock:
                if cls._instance is None:  # double-checked locking
                    cls._instance = super().__new__(cls)
                    cls._instance.counter = 0
        return cls._instance

    def next_id(self):
        with self._lock:
            self.counter += 1
            return self.counter


a = IdGenerator()
b = IdGenerator()
print("same instance:", a is b)
print("ids:", a.next_id(), b.next_id(), a.next_id())
`,
      java: String.raw`public class Main {
    static final class IdGenerator {
        private int counter = 0;
        private IdGenerator() {}
        // Holder idiom: lazy and thread-safe without explicit locking.
        private static class Holder { static final IdGenerator INSTANCE = new IdGenerator(); }
        static IdGenerator getInstance() { return Holder.INSTANCE; }
        synchronized int nextId() { return ++counter; }
    }

    public static void main(String[] args) {
        IdGenerator a = IdGenerator.getInstance();
        IdGenerator b = IdGenerator.getInstance();
        System.out.println("same instance: " + (a == b));
        System.out.println("ids: " + a.nextId() + " " + b.nextId() + " " + a.nextId());
    }
}
`,
    },
    identify: [
      { scenario: 'A logging subsystem must write through exactly one file handle shared by every module in the process.', options: ['Singleton', 'Factory Method', 'Observer', 'Decorator'], answer: 0, explain: 'One shared instance with a global access point is the Singleton intent.' },
      { scenario: 'The parking lot needs a single allocator that hands out spot IDs so two gates never assign the same spot.', options: ['Strategy', 'Singleton', 'Adapter', 'Builder'], answer: 1, explain: 'A single coordination object (made thread-safe) is a classic Singleton use.' },
      { scenario: 'Application configuration is loaded once from disk and read everywhere afterwards.', options: ['Command', 'State', 'Singleton', 'Repository'], answer: 2, explain: 'Load-once, read-everywhere shared state is Singleton (ideally injected rather than reached for globally).' },
    ],
  },
  {
    slug: 'factory',
    name: 'Factory Method',
    category: 'Creational',
    intent: 'Define a method for creating an object, letting callers or subclasses decide which concrete class to instantiate.',
    whenToUse: [
      'Callers should depend on an interface, not on concrete classes they would otherwise new up.',
      'The concrete type depends on input (vehicle type, payment method, file extension).',
      'You want one place to add a new variant without touching every caller (Open/Closed).',
    ],
    pitfalls: [
      'A giant switch inside the factory still has to change for every new type; a registry map can help.',
      'Overkill when there is only one implementation and no sign of more.',
      'Confusing Factory Method with Abstract Factory: one product vs a family of related products.',
    ],
    structure: {
      nodes: [
        { id: 'vehicle', label: 'Vehicle\n+ wheels(): int', kind: 'interface' },
        { id: 'car', label: 'Car\n+ wheels(): int', kind: 'class' },
        { id: 'bike', label: 'Bike\n+ wheels(): int', kind: 'class' },
        { id: 'factory', label: 'VehicleFactory\n+ create(type): Vehicle', kind: 'class' },
        { id: 'client', label: 'Client', kind: 'class' },
      ],
      edges: [
        { from: 'car', to: 'vehicle', label: 'implements' },
        { from: 'bike', to: 'vehicle', label: 'implements' },
        { from: 'factory', to: 'vehicle', label: 'creates' },
        { from: 'client', to: 'factory', label: 'uses' },
      ],
    },
    code: {
      python: String.raw`from abc import ABC, abstractmethod


class Vehicle(ABC):
    @abstractmethod
    def wheels(self) -> int: ...


class Car(Vehicle):
    def wheels(self):
        return 4


class Bike(Vehicle):
    def wheels(self):
        return 2


class VehicleFactory:
    _registry = {"car": Car, "bike": Bike}

    @classmethod
    def create(cls, kind: str) -> Vehicle:
        if kind not in cls._registry:
            raise ValueError("unknown vehicle: " + kind)
        return cls._registry[kind]()


for kind in ["car", "bike"]:
    v = VehicleFactory.create(kind)
    print(kind, "->", type(v).__name__, "with", v.wheels(), "wheels")
`,
      java: String.raw`import java.util.Map;
import java.util.function.Supplier;

public class Main {
    interface Vehicle { int wheels(); }
    static class Car implements Vehicle { public int wheels() { return 4; } }
    static class Bike implements Vehicle { public int wheels() { return 2; } }

    static class VehicleFactory {
        private static final Map<String, Supplier<Vehicle>> REGISTRY = Map.of("car", Car::new, "bike", Bike::new);
        static Vehicle create(String kind) {
            Supplier<Vehicle> s = REGISTRY.get(kind);
            if (s == null) throw new IllegalArgumentException("unknown vehicle: " + kind);
            return s.get();
        }
    }

    public static void main(String[] args) {
        for (String kind : new String[]{"car", "bike"}) {
            Vehicle v = VehicleFactory.create(kind);
            System.out.println(kind + " -> " + v.getClass().getSimpleName() + " with " + v.wheels() + " wheels");
        }
    }
}
`,
    },
    identify: [
      { scenario: 'A notification module must send via Email, SMS or Push depending on a user preference string.', options: ['Factory Method', 'Observer', 'Singleton', 'Adapter'], answer: 0, explain: 'Choosing which concrete class to instantiate from input is Factory Method.' },
      { scenario: 'A document importer picks a CsvParser, JsonParser or XmlParser based on the file extension.', options: ['Decorator', 'Command', 'Factory Method', 'State'], answer: 2, explain: 'The caller asks for a Parser; the factory decides the concrete type.' },
      { scenario: 'The parking lot must create the right Spot subclass (Compact, Large, EV) when floors are configured.', options: ['Builder', 'Factory Method', 'Strategy', 'Repository'], answer: 1, explain: 'Creating one product of a type chosen at runtime is a Factory Method.' },
    ],
  },
  {
    slug: 'abstract-factory',
    name: 'Abstract Factory',
    category: 'Creational',
    intent: 'Provide an interface for creating families of related objects without specifying their concrete classes.',
    whenToUse: [
      'Products come in families that must be used together (Light vs Dark UI widgets, AWS vs GCP clients).',
      'You want to swap an entire family at once via configuration.',
      'Mixing products from different families would be a bug.',
    ],
    pitfalls: [
      'Adding a new product type means changing the factory interface and every concrete factory.',
      'Many small classes; heavy for two products and one family.',
      'Often confused with Factory Method; Abstract Factory is usually implemented with several factory methods.',
    ],
    structure: {
      nodes: [
        { id: 'uifactory', label: 'UIFactory\n+ button(): Button\n+ checkbox(): Checkbox', kind: 'interface' },
        { id: 'light', label: 'LightFactory\n+ button()\n+ checkbox()', kind: 'class' },
        { id: 'dark', label: 'DarkFactory\n+ button()\n+ checkbox()', kind: 'class' },
        { id: 'button', label: 'Button\n+ render(): str', kind: 'interface' },
        { id: 'checkbox', label: 'Checkbox\n+ render(): str', kind: 'interface' },
        { id: 'app', label: 'Application\n- factory: UIFactory\n+ paint()', kind: 'class' },
      ],
      edges: [
        { from: 'light', to: 'uifactory', label: 'implements' },
        { from: 'dark', to: 'uifactory', label: 'implements' },
        { from: 'uifactory', to: 'button', label: 'creates' },
        { from: 'uifactory', to: 'checkbox', label: 'creates' },
        { from: 'app', to: 'uifactory', label: 'uses' },
      ],
    },
    code: {
      python: String.raw`from abc import ABC, abstractmethod


class Button(ABC):
    @abstractmethod
    def render(self) -> str: ...


class Checkbox(ABC):
    @abstractmethod
    def render(self) -> str: ...


class LightButton(Button):
    def render(self):
        return "[ light button ]"


class LightCheckbox(Checkbox):
    def render(self):
        return "[x] light checkbox"


class DarkButton(Button):
    def render(self):
        return "[ dark button ]"


class DarkCheckbox(Checkbox):
    def render(self):
        return "[x] dark checkbox"


class UIFactory(ABC):
    @abstractmethod
    def button(self) -> Button: ...

    @abstractmethod
    def checkbox(self) -> Checkbox: ...


class LightFactory(UIFactory):
    def button(self):
        return LightButton()

    def checkbox(self):
        return LightCheckbox()


class DarkFactory(UIFactory):
    def button(self):
        return DarkButton()

    def checkbox(self):
        return DarkCheckbox()


def paint(factory: UIFactory):
    print(factory.button().render(), "|", factory.checkbox().render())


paint(LightFactory())
paint(DarkFactory())
`,
      java: String.raw`public class Main {
    interface Button { String render(); }
    interface Checkbox { String render(); }
    interface UIFactory { Button button(); Checkbox checkbox(); }

    static class LightFactory implements UIFactory {
        public Button button() { return () -> "[ light button ]"; }
        public Checkbox checkbox() { return () -> "[x] light checkbox"; }
    }
    static class DarkFactory implements UIFactory {
        public Button button() { return () -> "[ dark button ]"; }
        public Checkbox checkbox() { return () -> "[x] dark checkbox"; }
    }

    static void paint(UIFactory f) {
        System.out.println(f.button().render() + " | " + f.checkbox().render());
    }

    public static void main(String[] args) {
        paint(new LightFactory());
        paint(new DarkFactory());
    }
}
`,
    },
    identify: [
      { scenario: 'Your app must run on AWS or GCP; each needs a matching BlobStore, Queue and SecretStore client, never mixed.', options: ['Abstract Factory', 'Adapter', 'Singleton', 'Observer'], answer: 0, explain: 'A family of related products chosen together is Abstract Factory.' },
      { scenario: 'A UI toolkit must render either a macOS or Windows set of buttons, menus and dialogs consistently.', options: ['Decorator', 'Abstract Factory', 'Command', 'Builder'], answer: 1, explain: 'Swapping a whole consistent widget family is the textbook Abstract Factory.' },
      { scenario: 'Tests need an in-memory UserRepo, OrderRepo and PaymentClient set, while production uses real ones.', options: ['State', 'Strategy', 'Abstract Factory', 'Singleton'], answer: 2, explain: 'One factory per environment producing a consistent set of dependencies.' },
    ],
  },
  {
    slug: 'strategy',
    name: 'Strategy',
    category: 'Behavioral',
    intent: 'Define a family of interchangeable algorithms, encapsulate each one, and select among them at runtime.',
    whenToUse: [
      'Several variants of an algorithm exist (pricing, spot allocation, rate limiting, sorting).',
      'You want to replace if/else chains on a "type" field with polymorphism.',
      'The algorithm should be swappable per request or via configuration.',
    ],
    pitfalls: [
      'Clients must know which strategy to pick; pair with a factory or config.',
      'Too many tiny strategies for logic that never varies.',
      'Strategies that need lots of context data lead to bloated interfaces.',
    ],
    structure: {
      nodes: [
        { id: 'ctx', label: 'FeeCalculator\n- strategy: PricingStrategy\n+ fee(hours): float', kind: 'class' },
        { id: 'strat', label: 'PricingStrategy\n+ price(hours): float', kind: 'interface' },
        { id: 'hourly', label: 'HourlyPricing\n+ price(hours)', kind: 'class' },
        { id: 'flat', label: 'FlatPricing\n+ price(hours)', kind: 'class' },
      ],
      edges: [
        { from: 'ctx', to: 'strat', label: 'uses' },
        { from: 'hourly', to: 'strat', label: 'implements' },
        { from: 'flat', to: 'strat', label: 'implements' },
      ],
    },
    code: {
      python: String.raw`from abc import ABC, abstractmethod


class PricingStrategy(ABC):
    @abstractmethod
    def price(self, hours: float) -> float: ...


class HourlyPricing(PricingStrategy):
    def __init__(self, rate):
        self.rate = rate

    def price(self, hours):
        return self.rate * hours


class FlatPricing(PricingStrategy):
    def __init__(self, amount):
        self.amount = amount

    def price(self, hours):
        return self.amount


class FeeCalculator:
    def __init__(self, strategy: PricingStrategy):
        self.strategy = strategy

    def fee(self, hours):
        return self.strategy.price(hours)


calc = FeeCalculator(HourlyPricing(20))
print("hourly 3h:", calc.fee(3))
calc.strategy = FlatPricing(50)
print("flat 3h:", calc.fee(3))
`,
      java: String.raw`public class Main {
    interface PricingStrategy { double price(double hours); }

    static class HourlyPricing implements PricingStrategy {
        private final double rate;
        HourlyPricing(double rate) { this.rate = rate; }
        public double price(double hours) { return rate * hours; }
    }
    static class FlatPricing implements PricingStrategy {
        private final double amount;
        FlatPricing(double amount) { this.amount = amount; }
        public double price(double hours) { return amount; }
    }
    static class FeeCalculator {
        private PricingStrategy strategy;
        FeeCalculator(PricingStrategy s) { strategy = s; }
        void setStrategy(PricingStrategy s) { strategy = s; }
        double fee(double hours) { return strategy.price(hours); }
    }

    public static void main(String[] args) {
        FeeCalculator calc = new FeeCalculator(new HourlyPricing(20));
        System.out.println("hourly 3h: " + calc.fee(3));
        calc.setStrategy(new FlatPricing(50));
        System.out.println("flat 3h: " + calc.fee(3));
    }
}
`,
    },
    identify: [
      { scenario: 'An elevator controller must switch between nearest-car, zone-based and energy-saving dispatch algorithms.', options: ['Strategy', 'State', 'Observer', 'Factory Method'], answer: 0, explain: 'Interchangeable algorithms selected at runtime are Strategy.' },
      { scenario: 'A rate limiter should support token bucket, sliding window or fixed window, chosen per API.', options: ['Decorator', 'Command', 'Strategy', 'Adapter'], answer: 2, explain: 'Each limiting algorithm is a strategy behind one interface.' },
      { scenario: 'Checkout must apply different discount rules (percentage, BOGO, none) depending on the campaign.', options: ['Singleton', 'Strategy', 'Builder', 'Repository'], answer: 1, explain: 'Discount rules are swappable algorithms: Strategy.' },
    ],
  },
  {
    slug: 'observer',
    name: 'Observer',
    category: 'Behavioral',
    intent: 'Define a one-to-many dependency so that when one object changes state, all its dependents are notified automatically.',
    whenToUse: [
      'Several components must react to an event without the source knowing them (display boards, notifications).',
      'You want to add new reactions without modifying the publisher.',
      'In-process precursor to pub/sub messaging in HLD.',
    ],
    pitfalls: [
      'Forgotten unsubscriptions cause memory leaks (lapsed listener problem).',
      'Notification order is usually undefined; do not rely on it.',
      'A slow or throwing observer can block or break the publisher; isolate failures or go async.',
    ],
    structure: {
      nodes: [
        { id: 'subject', label: 'Subject\n- observers: List<Observer>\n+ subscribe(o)\n+ unsubscribe(o)\n+ notify(event)', kind: 'class' },
        { id: 'observer', label: 'Observer\n+ update(event)', kind: 'interface' },
        { id: 'board', label: 'DisplayBoard\n+ update(event)', kind: 'class' },
        { id: 'sms', label: 'SmsNotifier\n+ update(event)', kind: 'class' },
      ],
      edges: [
        { from: 'subject', to: 'observer', label: 'uses' },
        { from: 'board', to: 'observer', label: 'implements' },
        { from: 'sms', to: 'observer', label: 'implements' },
      ],
    },
    code: {
      python: String.raw`class ParkingFloor:
    def __init__(self, name):
        self.name = name
        self.free = 10
        self._observers = []

    def subscribe(self, observer):
        self._observers.append(observer)

    def unsubscribe(self, observer):
        self._observers.remove(observer)

    def park(self):
        self.free -= 1
        for o in list(self._observers):
            o.update(self.name, self.free)


class DisplayBoard:
    def update(self, floor, free):
        print("[board]", floor, "free spots:", free)


class FullAlert:
    def update(self, floor, free):
        if free < 9:
            print("[alert]", floor, "is filling up")


floor = ParkingFloor("F1")
board, alert = DisplayBoard(), FullAlert()
floor.subscribe(board)
floor.subscribe(alert)
floor.park()
floor.park()
floor.unsubscribe(alert)
floor.park()
`,
      java: String.raw`import java.util.ArrayList;
import java.util.List;

public class Main {
    interface Observer { void update(String floor, int free); }

    static class ParkingFloor {
        private final String name;
        private int free = 10;
        private final List<Observer> observers = new ArrayList<>();
        ParkingFloor(String name) { this.name = name; }
        void subscribe(Observer o) { observers.add(o); }
        void unsubscribe(Observer o) { observers.remove(o); }
        void park() {
            free--;
            for (Observer o : new ArrayList<>(observers)) o.update(name, free);
        }
    }

    public static void main(String[] args) {
        ParkingFloor floor = new ParkingFloor("F1");
        Observer board = (f, n) -> System.out.println("[board] " + f + " free spots: " + n);
        Observer alert = (f, n) -> { if (n < 9) System.out.println("[alert] " + f + " is filling up"); };
        floor.subscribe(board);
        floor.subscribe(alert);
        floor.park();
        floor.park();
        floor.unsubscribe(alert);
        floor.park();
    }
}
`,
    },
    identify: [
      { scenario: 'When a stock price changes, the chart, the alert engine and the portfolio total must all refresh.', options: ['Observer', 'Strategy', 'Builder', 'Adapter'], answer: 0, explain: 'One change, many dependents notified automatically: Observer.' },
      { scenario: 'Every parking floor display board must update when a spot is taken or freed.', options: ['Command', 'Singleton', 'Observer', 'Decorator'], answer: 2, explain: 'Boards subscribe to spot-change events.' },
      { scenario: 'An auction must tell all bidders immediately when a new highest bid is placed.', options: ['Factory Method', 'Observer', 'State', 'Repository'], answer: 1, explain: 'Bidders are observers of the auction subject.' },
    ],
  },
  {
    slug: 'decorator',
    name: 'Decorator',
    category: 'Structural',
    intent: 'Attach additional responsibilities to an object dynamically by wrapping it in objects with the same interface.',
    whenToUse: [
      'Add cross-cutting behaviour (retry, logging, caching, metrics) without modifying the original class.',
      'Behaviours need to be combined in different orders or per instance.',
      'Subclassing every combination would explode the class count.',
    ],
    pitfalls: [
      'Long wrapper chains are hard to debug; stack traces get deep.',
      'Order matters (cache outside retry behaves differently from retry outside cache).',
      'Identity checks on the wrapped object fail because the decorator is a different object.',
    ],
    structure: {
      nodes: [
        { id: 'client', label: 'HttpClient\n+ get(url): str', kind: 'interface' },
        { id: 'real', label: 'RealHttpClient\n+ get(url)', kind: 'class' },
        { id: 'retry', label: 'RetryClient\n- inner: HttpClient\n+ get(url)', kind: 'class' },
        { id: 'log', label: 'LoggingClient\n- inner: HttpClient\n+ get(url)', kind: 'class' },
      ],
      edges: [
        { from: 'real', to: 'client', label: 'implements' },
        { from: 'retry', to: 'client', label: 'implements' },
        { from: 'log', to: 'client', label: 'implements' },
        { from: 'retry', to: 'client', label: 'wraps' },
        { from: 'log', to: 'client', label: 'wraps' },
      ],
    },
    code: {
      python: String.raw`class FlakyHttpClient:
    def __init__(self):
        self.calls = 0

    def get(self, url):
        self.calls += 1
        if self.calls < 3:
            raise ConnectionError("timeout")
        return "200 OK from " + url


class RetryClient:
    def __init__(self, inner, attempts=3):
        self.inner, self.attempts = inner, attempts

    def get(self, url):
        for i in range(self.attempts):
            try:
                return self.inner.get(url)
            except ConnectionError as e:
                print("  retry", i + 1, "after", e)
        raise ConnectionError("gave up")


class LoggingClient:
    def __init__(self, inner):
        self.inner = inner

    def get(self, url):
        print("GET", url)
        result = self.inner.get(url)
        print("->", result)
        return result


client = LoggingClient(RetryClient(FlakyHttpClient()))
client.get("https://api.example.com/spots")
`,
      java: String.raw`public class Main {
    interface HttpClient { String get(String url) throws Exception; }

    static class FlakyHttpClient implements HttpClient {
        int calls = 0;
        public String get(String url) throws Exception {
            if (++calls < 3) throw new Exception("timeout");
            return "200 OK from " + url;
        }
    }
    static class RetryClient implements HttpClient {
        private final HttpClient inner; private final int attempts;
        RetryClient(HttpClient inner, int attempts) { this.inner = inner; this.attempts = attempts; }
        public String get(String url) throws Exception {
            for (int i = 1; i <= attempts; i++) {
                try { return inner.get(url); }
                catch (Exception e) { System.out.println("  retry " + i + " after " + e.getMessage()); }
            }
            throw new Exception("gave up");
        }
    }
    static class LoggingClient implements HttpClient {
        private final HttpClient inner;
        LoggingClient(HttpClient inner) { this.inner = inner; }
        public String get(String url) throws Exception {
            System.out.println("GET " + url);
            String r = inner.get(url);
            System.out.println("-> " + r);
            return r;
        }
    }

    public static void main(String[] args) throws Exception {
        HttpClient client = new LoggingClient(new RetryClient(new FlakyHttpClient(), 3));
        client.get("https://api.example.com/spots");
    }
}
`,
    },
    identify: [
      { scenario: 'You need to add retry/logging around an existing HTTP client without changing it.', options: ['Adapter', 'Decorator', 'Strategy', 'Singleton'], answer: 1, explain: 'Same interface, wrapped to add behaviour: Decorator.' },
      { scenario: 'A coffee order can have any combination of milk, syrup and extra shot, each adding to the price.', options: ['Decorator', 'Builder', 'Factory Method', 'Observer'], answer: 0, explain: 'Each add-on wraps the beverage and adds cost: classic Decorator.' },
      { scenario: 'Add a read-through cache in front of a slow ProductService without editing the service.', options: ['Command', 'State', 'Decorator', 'Abstract Factory'], answer: 2, explain: 'A CachingProductService implementing the same interface and wrapping the real one.' },
    ],
  },
  {
    slug: 'adapter',
    name: 'Adapter',
    category: 'Structural',
    intent: 'Convert the interface of an existing class into the interface clients expect, so incompatible classes can work together.',
    whenToUse: [
      'Integrating a third-party SDK whose API does not match your domain interface (payment providers).',
      'Wrapping legacy code behind a new interface during a migration.',
      'Normalising several vendors behind one port (hexagonal architecture).',
    ],
    pitfalls: [
      'Adapters that also add behaviour are really decorators or facades; keep them thin.',
      'Leaky adapters expose vendor exceptions and types to callers.',
      'Unit conversions (cents vs dollars, ms vs s) are a common source of bugs inside adapters.',
    ],
    structure: {
      nodes: [
        { id: 'target', label: 'PaymentGateway\n+ pay(amount: float): bool', kind: 'interface' },
        { id: 'adapter', label: 'StripeAdapter\n- sdk: StripeSdk\n+ pay(amount)', kind: 'class' },
        { id: 'adaptee', label: 'StripeSdk\n+ create_charge(cents, currency): dict', kind: 'class' },
        { id: 'checkout', label: 'Checkout\n+ complete(total)', kind: 'class' },
      ],
      edges: [
        { from: 'adapter', to: 'target', label: 'implements' },
        { from: 'adapter', to: 'adaptee', label: 'wraps' },
        { from: 'checkout', to: 'target', label: 'uses' },
      ],
    },
    code: {
      python: String.raw`class StripeSdk:  # third-party, cannot change
    def create_charge(self, cents, currency):
        return {"status": "succeeded", "amount": cents, "currency": currency}


class PaymentGateway:
    def pay(self, amount: float) -> bool:
        raise NotImplementedError


class StripeAdapter(PaymentGateway):
    def __init__(self, sdk):
        self.sdk = sdk

    def pay(self, amount):
        resp = self.sdk.create_charge(round(amount * 100), "usd")  # dollars -> cents
        return resp["status"] == "succeeded"


class Checkout:
    def __init__(self, gateway: PaymentGateway):
        self.gateway = gateway

    def complete(self, total):
        print("charging", total, "->", "paid" if self.gateway.pay(total) else "failed")


Checkout(StripeAdapter(StripeSdk())).complete(12.5)
`,
      java: String.raw`import java.util.Map;

public class Main {
    static class StripeSdk { // third-party, cannot change
        Map<String, Object> createCharge(long cents, String currency) {
            return Map.of("status", "succeeded", "amount", cents, "currency", currency);
        }
    }
    interface PaymentGateway { boolean pay(double amount); }

    static class StripeAdapter implements PaymentGateway {
        private final StripeSdk sdk;
        StripeAdapter(StripeSdk sdk) { this.sdk = sdk; }
        public boolean pay(double amount) {
            Map<String, Object> resp = sdk.createCharge(Math.round(amount * 100), "usd");
            return "succeeded".equals(resp.get("status"));
        }
    }

    public static void main(String[] args) {
        PaymentGateway gateway = new StripeAdapter(new StripeSdk());
        double total = 12.5;
        System.out.println("charging " + total + " -> " + (gateway.pay(total) ? "paid" : "failed"));
    }
}
`,
    },
    identify: [
      { scenario: 'Your code expects a PaymentGateway.pay(amount) interface but the vendor SDK exposes createCharge(cents, currency).', options: ['Adapter', 'Decorator', 'Observer', 'Builder'], answer: 0, explain: 'Translating one interface into another is Adapter.' },
      { scenario: 'A new analytics service must consume data from a legacy XML-only reporting class via your JSON-based Reporter interface.', options: ['Strategy', 'Singleton', 'Adapter', 'Command'], answer: 2, explain: 'Wrap the legacy class so it satisfies the interface clients expect.' },
      { scenario: 'You support SendGrid and Mailgun; each has a different API but your app calls EmailSender.send(to, body).', options: ['State', 'Adapter', 'Repository', 'Abstract Factory'], answer: 1, explain: 'One adapter per vendor implementing your port.' },
    ],
  },
  {
    slug: 'builder',
    name: 'Builder',
    category: 'Creational',
    intent: 'Separate the construction of a complex object from its representation, building it step by step.',
    whenToUse: [
      'Objects with many optional parameters (telescoping constructors).',
      'You want immutable objects validated once at build time.',
      'Construction is multi-step (HTTP requests, SQL queries, pizza orders).',
    ],
    pitfalls: [
      'Boilerplate for small objects; Python keyword arguments or dataclasses often suffice.',
      'Forgetting to validate required fields in build().',
      'Mutable builders shared across threads.',
    ],
    structure: {
      nodes: [
        { id: 'builder', label: 'RequestBuilder\n- method: str\n- headers: dict\n+ url(u): RequestBuilder\n+ header(k, v): RequestBuilder\n+ build(): HttpRequest', kind: 'class' },
        { id: 'product', label: 'HttpRequest\n+ method: str\n+ url: str\n+ headers: dict', kind: 'class' },
        { id: 'client', label: 'Client', kind: 'class' },
      ],
      edges: [
        { from: 'builder', to: 'product', label: 'creates' },
        { from: 'client', to: 'builder', label: 'uses' },
      ],
    },
    code: {
      python: String.raw`from dataclasses import dataclass, field


@dataclass(frozen=True)
class HttpRequest:
    method: str
    url: str
    headers: dict = field(default_factory=dict)
    body: str = ""


class RequestBuilder:
    def __init__(self):
        self._method, self._url, self._headers, self._body = "GET", None, {}, ""

    def method(self, m):
        self._method = m
        return self

    def url(self, u):
        self._url = u
        return self

    def header(self, k, v):
        self._headers[k] = v
        return self

    def body(self, b):
        self._body = b
        return self

    def build(self):
        if not self._url:
            raise ValueError("url is required")
        return HttpRequest(self._method, self._url, dict(self._headers), self._body)


req = (RequestBuilder().method("POST").url("/tickets")
       .header("Content-Type", "application/json").body('{"plate": "KA01"}').build())
print(req)
`,
      java: String.raw`import java.util.HashMap;
import java.util.Map;

public class Main {
    static final class HttpRequest {
        final String method, url, body; final Map<String, String> headers;
        private HttpRequest(Builder b) { method = b.method; url = b.url; body = b.body; headers = Map.copyOf(b.headers); }
        public String toString() { return method + " " + url + " " + headers + " " + body; }

        static class Builder {
            private String method = "GET", url, body = "";
            private final Map<String, String> headers = new HashMap<>();
            Builder method(String m) { method = m; return this; }
            Builder url(String u) { url = u; return this; }
            Builder header(String k, String v) { headers.put(k, v); return this; }
            Builder body(String b) { body = b; return this; }
            HttpRequest build() {
                if (url == null) throw new IllegalStateException("url is required");
                return new HttpRequest(this);
            }
        }
    }

    public static void main(String[] args) {
        HttpRequest req = new HttpRequest.Builder().method("POST").url("/tickets")
            .header("Content-Type", "application/json").body("{\"plate\": \"KA01\"}").build();
        System.out.println(req);
    }
}
`,
    },
    identify: [
      { scenario: 'A Pizza has size, crust, and up to ten optional toppings; constructors with every combination are unreadable.', options: ['Builder', 'Factory Method', 'Decorator', 'Singleton'], answer: 0, explain: 'Step-by-step construction of an object with many optional parts.' },
      { scenario: 'You construct SQL queries fluently: select().from().where().orderBy().limit().', options: ['Command', 'Builder', 'Observer', 'Adapter'], answer: 1, explain: 'A fluent query builder assembles the product in steps.' },
      { scenario: 'An immutable Config object with 15 fields must be validated once when created.', options: ['State', 'Strategy', 'Builder', 'Repository'], answer: 2, explain: 'Builder collects fields then validates and creates the immutable object in build().' },
    ],
  },
  {
    slug: 'state',
    name: 'State',
    category: 'Behavioral',
    intent: 'Allow an object to change its behaviour when its internal state changes, as if it changed its class.',
    whenToUse: [
      'An object behaves very differently per state (vending machine, ATM, order lifecycle, elevator).',
      'Large switch statements on a status field appear in many methods.',
      'State transitions must be explicit and validated.',
    ],
    pitfalls: [
      'Many states with few behaviours: an enum plus a transition table can be simpler.',
      'Scattered transitions make the overall state machine hard to see; document the diagram.',
      'Concurrent events need synchronisation around transitions.',
    ],
    structure: {
      nodes: [
        { id: 'machine', label: 'VendingMachine\n- state: State\n+ insertCoin()\n+ select()\n+ setState(s)', kind: 'class' },
        { id: 'state', label: 'State\n+ insertCoin(m)\n+ select(m)', kind: 'interface' },
        { id: 'idle', label: 'IdleState', kind: 'class' },
        { id: 'hascoin', label: 'HasCoinState', kind: 'class' },
      ],
      edges: [
        { from: 'machine', to: 'state', label: 'uses' },
        { from: 'idle', to: 'state', label: 'implements' },
        { from: 'hascoin', to: 'state', label: 'implements' },
        { from: 'hascoin', to: 'idle', label: 'creates' },
      ],
    },
    code: {
      python: String.raw`class IdleState:
    def insert_coin(self, m):
        print("coin accepted")
        m.state = HasCoinState()

    def select(self, m):
        print("insert a coin first")


class HasCoinState:
    def insert_coin(self, m):
        print("already have a coin")

    def select(self, m):
        print("dispensing snack")
        m.state = IdleState()


class VendingMachine:
    def __init__(self):
        self.state = IdleState()

    def insert_coin(self):
        self.state.insert_coin(self)

    def select(self):
        self.state.select(self)


vm = VendingMachine()
vm.select()
vm.insert_coin()
vm.insert_coin()
vm.select()
print("final state:", type(vm.state).__name__)
`,
      java: String.raw`public class Main {
    interface State { void insertCoin(VendingMachine m); void select(VendingMachine m); }

    static class IdleState implements State {
        public void insertCoin(VendingMachine m) { System.out.println("coin accepted"); m.state = new HasCoinState(); }
        public void select(VendingMachine m) { System.out.println("insert a coin first"); }
    }
    static class HasCoinState implements State {
        public void insertCoin(VendingMachine m) { System.out.println("already have a coin"); }
        public void select(VendingMachine m) { System.out.println("dispensing snack"); m.state = new IdleState(); }
    }
    static class VendingMachine {
        State state = new IdleState();
        void insertCoin() { state.insertCoin(this); }
        void select() { state.select(this); }
    }

    public static void main(String[] args) {
        VendingMachine vm = new VendingMachine();
        vm.select();
        vm.insertCoin();
        vm.insertCoin();
        vm.select();
        System.out.println("final state: " + vm.state.getClass().getSimpleName());
    }
}
`,
    },
    identify: [
      { scenario: 'An ATM behaves differently when idle, card inserted, PIN verified, or out of cash.', options: ['State', 'Strategy', 'Observer', 'Builder'], answer: 0, explain: 'Behaviour changes with internal state, transitions driven by events: State.' },
      { scenario: 'An order moves Created -> Paid -> Shipped -> Delivered and cancel() is only legal in some stages.', options: ['Command', 'Decorator', 'State', 'Adapter'], answer: 2, explain: 'Each lifecycle stage is a state object deciding which operations are legal.' },
      { scenario: 'A traffic light cycles Green -> Yellow -> Red and each phase has a different timer and next phase.', options: ['Singleton', 'State', 'Factory Method', 'Repository'], answer: 1, explain: 'Each light phase encapsulates its own behaviour and next transition.' },
    ],
  },
  {
    slug: 'command',
    name: 'Command',
    category: 'Behavioral',
    intent: 'Encapsulate a request as an object so you can queue, log, undo or parameterise operations.',
    whenToUse: [
      'Undo/redo (text editors, whiteboards).',
      'Queuing or scheduling work to run later or on another thread (job queues).',
      'Macro recording, audit logs, and transactional rollback.',
    ],
    pitfalls: [
      'Undo requires each command to store enough state to reverse itself.',
      'Class explosion: one class per action; closures can be lighter.',
      'Commands executed remotely need to be serialisable and idempotent.',
    ],
    structure: {
      nodes: [
        { id: 'cmd', label: 'Command\n+ execute()\n+ undo()', kind: 'interface' },
        { id: 'add', label: 'AddTextCommand\n- doc: Document\n- text: str\n+ execute()\n+ undo()', kind: 'class' },
        { id: 'doc', label: 'Document\n- content: str\n+ append(t)\n+ truncate(n)', kind: 'class' },
        { id: 'invoker', label: 'Editor\n- history: Stack<Command>\n+ run(c)\n+ undo()', kind: 'class' },
      ],
      edges: [
        { from: 'add', to: 'cmd', label: 'implements' },
        { from: 'add', to: 'doc', label: 'uses' },
        { from: 'invoker', to: 'cmd', label: 'uses' },
      ],
    },
    code: {
      python: String.raw`class Document:
    def __init__(self):
        self.content = ""


class AddText:
    def __init__(self, doc, text):
        self.doc, self.text = doc, text

    def execute(self):
        self.doc.content += self.text

    def undo(self):
        self.doc.content = self.doc.content[: -len(self.text)]


class Editor:
    def __init__(self):
        self.history, self.redo_stack = [], []

    def run(self, cmd):
        cmd.execute()
        self.history.append(cmd)
        self.redo_stack.clear()

    def undo(self):
        if self.history:
            cmd = self.history.pop()
            cmd.undo()
            self.redo_stack.append(cmd)

    def redo(self):
        if self.redo_stack:
            self.run(self.redo_stack.pop())


doc, ed = Document(), Editor()
ed.run(AddText(doc, "Hello"))
ed.run(AddText(doc, " world"))
print(repr(doc.content))
ed.undo()
print("after undo:", repr(doc.content))
ed.redo()
print("after redo:", repr(doc.content))
`,
      java: String.raw`import java.util.ArrayDeque;
import java.util.Deque;

public class Main {
    interface Command { void execute(); void undo(); }
    static class Document { StringBuilder content = new StringBuilder(); }

    static class AddText implements Command {
        private final Document doc; private final String text;
        AddText(Document doc, String text) { this.doc = doc; this.text = text; }
        public void execute() { doc.content.append(text); }
        public void undo() { doc.content.setLength(doc.content.length() - text.length()); }
    }
    static class Editor {
        private final Deque<Command> history = new ArrayDeque<>();
        void run(Command c) { c.execute(); history.push(c); }
        void undo() { if (!history.isEmpty()) history.pop().undo(); }
    }

    public static void main(String[] args) {
        Document doc = new Document();
        Editor ed = new Editor();
        ed.run(new AddText(doc, "Hello"));
        ed.run(new AddText(doc, " world"));
        System.out.println("'" + doc.content + "'");
        ed.undo();
        System.out.println("after undo: '" + doc.content + "'");
    }
}
`,
    },
    identify: [
      { scenario: 'A whiteboard app must support undo and redo for every move, resize and delete action.', options: ['Command', 'Observer', 'Strategy', 'Adapter'], answer: 0, explain: 'Actions as objects with execute/undo kept on a history stack.' },
      { scenario: 'A smart-home remote has programmable buttons; each slot can be assigned "lights on", "fan off" etc.', options: ['State', 'Command', 'Builder', 'Singleton'], answer: 1, explain: 'Requests encapsulated as objects and bound to invokers.' },
      { scenario: 'Background jobs are serialised, put on a queue and executed later by workers, with an audit trail.', options: ['Decorator', 'Repository', 'Command', 'Factory Method'], answer: 2, explain: 'Queuing and logging requests as objects is the Command pattern.' },
    ],
  },
  {
    slug: 'repository',
    name: 'Repository',
    category: 'Architectural',
    intent: 'Mediate between the domain and data mapping layers with a collection-like interface for accessing domain objects.',
    whenToUse: [
      'Keep domain/service logic independent of SQL, ORMs or the storage engine.',
      'Swap storage (Postgres, in-memory for tests, DynamoDB) behind one interface.',
      'Centralise query logic for an aggregate (find_by_plate, find_active_tickets).',
    ],
    pitfalls: [
      'Generic repositories that just re-expose the ORM add a layer without value.',
      'Leaking query objects or ORM entities through the interface defeats the abstraction.',
      'Transactions spanning several repositories need a Unit of Work.',
    ],
    structure: {
      nodes: [
        { id: 'repo', label: 'TicketRepository\n+ save(t)\n+ find_by_id(id): Ticket\n+ find_active(): List<Ticket>', kind: 'interface' },
        { id: 'mem', label: 'InMemoryTicketRepository\n- rows: dict', kind: 'class' },
        { id: 'sql', label: 'SqlTicketRepository\n- conn: Connection', kind: 'class' },
        { id: 'service', label: 'ParkingService\n- repo: TicketRepository\n+ exit(id)', kind: 'class' },
        { id: 'ticket', label: 'Ticket\n+ id: str\n+ plate: str\n+ active: bool', kind: 'class' },
      ],
      edges: [
        { from: 'mem', to: 'repo', label: 'implements' },
        { from: 'sql', to: 'repo', label: 'implements' },
        { from: 'service', to: 'repo', label: 'uses' },
        { from: 'repo', to: 'ticket', label: 'uses' },
      ],
    },
    code: {
      python: String.raw`import sqlite3
from dataclasses import dataclass


@dataclass
class Ticket:
    id: str
    plate: str
    active: bool = True


class SqlTicketRepository:
    def __init__(self, conn):
        self.conn = conn
        conn.execute("CREATE TABLE IF NOT EXISTS tickets (id TEXT PRIMARY KEY, plate TEXT, active INTEGER)")

    def save(self, t):
        self.conn.execute("INSERT OR REPLACE INTO tickets VALUES (?, ?, ?)", (t.id, t.plate, int(t.active)))

    def find_by_id(self, tid):
        row = self.conn.execute("SELECT id, plate, active FROM tickets WHERE id = ?", (tid,)).fetchone()
        return Ticket(row[0], row[1], bool(row[2])) if row else None

    def find_active(self):
        rows = self.conn.execute("SELECT id, plate, active FROM tickets WHERE active = 1").fetchall()
        return [Ticket(r[0], r[1], True) for r in rows]


class ParkingService:
    def __init__(self, repo):
        self.repo = repo

    def exit(self, tid):
        t = self.repo.find_by_id(tid)
        t.active = False
        self.repo.save(t)


repo = SqlTicketRepository(sqlite3.connect(":memory:"))
svc = ParkingService(repo)
repo.save(Ticket("T1", "KA01"))
repo.save(Ticket("T2", "KA02"))
svc.exit("T1")
print("active tickets:", repo.find_active())
`,
      java: String.raw`import java.util.*;
import java.util.stream.Collectors;

public class Main {
    static class Ticket {
        final String id, plate; boolean active = true;
        Ticket(String id, String plate) { this.id = id; this.plate = plate; }
        public String toString() { return "Ticket(" + id + ", " + plate + ")"; }
    }
    interface TicketRepository {
        void save(Ticket t);
        Optional<Ticket> findById(String id);
        List<Ticket> findActive();
    }
    static class InMemoryTicketRepository implements TicketRepository {
        private final Map<String, Ticket> rows = new LinkedHashMap<>();
        public void save(Ticket t) { rows.put(t.id, t); }
        public Optional<Ticket> findById(String id) { return Optional.ofNullable(rows.get(id)); }
        public List<Ticket> findActive() { return rows.values().stream().filter(t -> t.active).collect(Collectors.toList()); }
    }
    static class ParkingService {
        private final TicketRepository repo;
        ParkingService(TicketRepository repo) { this.repo = repo; }
        void exit(String id) {
            Ticket t = repo.findById(id).orElseThrow();
            t.active = false;
            repo.save(t);
        }
    }

    public static void main(String[] args) {
        TicketRepository repo = new InMemoryTicketRepository();
        ParkingService svc = new ParkingService(repo);
        repo.save(new Ticket("T1", "KA01"));
        repo.save(new Ticket("T2", "KA02"));
        svc.exit("T1");
        System.out.println("active tickets: " + repo.findActive());
    }
}
`,
    },
    identify: [
      { scenario: 'Business logic must be unit-tested without a real database, but production uses PostgreSQL.', options: ['Repository', 'Singleton', 'Observer', 'Decorator'], answer: 0, explain: 'A repository interface with in-memory and SQL implementations.' },
      { scenario: 'Services sprinkle raw SQL for the Order table everywhere; you want one place for order queries.', options: ['Command', 'Adapter', 'Repository', 'State'], answer: 2, explain: 'Centralising data access for an aggregate behind a collection-like API.' },
      { scenario: 'You are migrating user storage from MySQL to DynamoDB and want the UserService untouched.', options: ['Builder', 'Repository', 'Strategy', 'Factory Method'], answer: 1, explain: 'Swap the repository implementation behind the same interface.' },
    ],
  },
];
