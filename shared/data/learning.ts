import type { LearningPath } from '../types';

// Markdown code fence, kept out of the template literals so they need no escaping.
const F = '```';

export const learningPaths: LearningPath[] = [
  {
    slug: 'oop',
    title: 'Object-Oriented Programming',
    description: 'Encapsulation, inheritance, composition, polymorphism and abstraction: the vocabulary every LLD interview assumes.',
    lessons: [
      {
        title: 'Classes, objects and encapsulation',
        body: `## Classes and objects

A **class** is a blueprint: it declares the state (fields) and behaviour (methods) that every instance will have. An **object** is one concrete instance of that blueprint, with its own copy of the state. In an LLD interview, nouns in the requirements ("parking lot", "ticket", "vehicle") are candidate classes, and verbs ("park", "pay", "issue") are candidate methods.

## Encapsulation

Encapsulation means an object owns its state and exposes only the operations that keep that state valid. Callers do not reach in and mutate fields; they ask the object to do something, and the object enforces its own rules (its **invariants**).

Consider a bank account. A naive design exposes a public balance field:

${F}python
class Account:
    def __init__(self):
        self.balance = 0   # anyone can set this to -1000
${F}

Any caller can now write a negative balance, and the rule "balance never goes below zero" lives nowhere. The encapsulated version hides the field and validates every change:

${F}python
class Account:
    def __init__(self):
        self._balance = 0

    def deposit(self, amount: int) -> None:
        if amount <= 0:
            raise ValueError("amount must be positive")
        self._balance += amount

    def withdraw(self, amount: int) -> None:
        if amount > self._balance:
            raise ValueError("insufficient funds")
        self._balance -= amount

    @property
    def balance(self) -> int:
        return self._balance
${F}

Now the invariant is enforced in exactly one place. If the rule changes (say, overdraft up to 500 for premium accounts), you edit one method instead of hunting through every caller.

## Tell, don't ask

A useful heuristic is **tell, don't ask**. Instead of:

${F}
if account.balance >= price:
    account.balance -= price
${F}

write account.withdraw(price). The first version leaks the decision into the caller, which means the logic is duplicated wherever a withdrawal happens, and it is also racy under concurrency. The second keeps the decision inside the object that owns the data.

## Access modifiers

Java and C++ have private, protected and public. Python relies on convention: a leading underscore means "internal". In UML, these appear as - (private), # (protected) and + (public) in front of each member. Interviewers notice when every field is public; it signals that you have not thought about invariants.

## Getters and setters are not encapsulation

Generating a getter and setter for every field is only cosmetic encapsulation. A setBalance(int) method is just as dangerous as a public field. Expose behaviour (deposit, withdraw, close) rather than raw setters, and keep fields immutable where possible: final in Java, frozen dataclasses in Python.

**Interview tip:** when you sketch a class, say out loud which invariant each public method protects ("park() checks a compatible spot is free before assigning it"). It shows you are designing behaviour, not just listing fields.`,
        quiz: [
          { q: "What is the main goal of encapsulation?", options: ["Making code run faster", "Letting an object protect its own invariants by controlling how its state changes", "Reducing the number of classes", "Allowing multiple inheritance"], answer: 1, explain: "Encapsulation keeps state private and exposes operations that keep that state valid, so invariants are enforced in one place." },
          { q: "Which change best improves encapsulation of an Account with a public balance field?", options: ["Add getBalance() and setBalance()", "Make balance static", "Make balance private and expose deposit() and withdraw() that validate input", "Move balance into a global dictionary"], answer: 2, explain: "A plain setter is as unsafe as a public field. Behavioural methods let the object validate every change." },
          { q: "In UML, what does a leading '-' before a member mean?", options: ["Public", "Private", "Protected", "Static"], answer: 1, explain: "UML visibility: + public, - private, # protected, ~ package." },
        ],
      },
      {
        title: 'Inheritance versus composition',
        body: `## Inheritance

Inheritance models an **is-a** relationship: a Car is a Vehicle. The subclass reuses the parent's code and can override behaviour. It is powerful but couples the child tightly to the parent's implementation: change the parent and every child may break. This is the **fragile base class** problem.

## Composition

Composition models a **has-a** relationship: a Car has an Engine. The outer object holds a reference to a collaborator and delegates work to it. Collaborators can be swapped at runtime and tested in isolation.

The classic guideline is **favour composition over inheritance**. Use inheritance when the subtype truly is a specialisation that honours the parent's contract, and composition everywhere else.

## A concrete example

Suppose a notification system supports email and SMS, and some notifications must also be logged and retried. An inheritance-first design explodes:

${F}
Notifier
 |-- EmailNotifier
 |     |-- LoggedEmailNotifier
 |     |-- RetryingEmailNotifier
 |     |-- LoggedRetryingEmailNotifier
 |-- SmsNotifier
       |-- LoggedSmsNotifier
       |-- ... (and so on)
${F}

Every new channel or feature multiplies the classes. With composition, each concern is one small class:

${F}python
class EmailChannel:
    def send(self, to, msg): print(f"email {to}: {msg}")

class Retrying:
    def __init__(self, inner, attempts=3):
        self.inner, self.attempts = inner, attempts
    def send(self, to, msg):
        for i in range(self.attempts):
            try:
                return self.inner.send(to, msg)
            except IOError:
                if i == self.attempts - 1:
                    raise

notifier = Retrying(EmailChannel())
notifier.send("a@b.com", "hello")
${F}

Two channels plus two features is four classes instead of eight, and they combine freely. This is the Decorator pattern, which is built on composition.

## When inheritance is right

- The subtype is substitutable everywhere the parent is used (see Liskov Substitution).
- You are sharing a stable template, like an abstract base with a template method.
- The hierarchy is shallow (one or two levels) and unlikely to grow sideways.

## Warning signs

- A subclass overrides a method only to throw "not supported".
- You inherit just to reuse a helper method, not because the types are related.
- The hierarchy is three or more levels deep.
- You need a class that is "a bit of A and a bit of B".

In the parking lot problem, Vehicle -> Car / Bike / Truck is reasonable inheritance because the subtypes share a contract (size, plate). But pricing should be a composed strategy object, not PeakHourCarVehicle.

**Interview tip:** when you introduce a hierarchy, justify it with an is-a sentence and mention you considered composition. If a feature varies independently of the type (pricing, notification channel, storage), compose it.`,
        quiz: [
          { q: "Which relationship does composition model?", options: ["is-a", "has-a", "depends-on-at-compile-time", "extends"], answer: 1, explain: "Composition means an object holds collaborators (has-a) and delegates to them." },
          { q: "What is the 'fragile base class' problem?", options: ["Base classes cannot have constructors", "Changes in a parent class can unexpectedly break subclasses that depend on its implementation", "Base classes are slower", "Subclasses cannot override methods"], answer: 1, explain: "Inheritance couples children to the parent's internals, so edits to the parent ripple into every subclass." },
          { q: "Pricing rules for a parking lot vary independently of vehicle type. Best design?", options: ["Subclasses like PeakHourCar", "A Pricing strategy object composed into the lot or ticket", "A giant if/else in Vehicle", "Static methods on each Vehicle subclass"], answer: 1, explain: "Behaviour that varies independently should be composed so it can change without multiplying subclasses." },
        ],
      },
      {
        title: 'Polymorphism and abstraction',
        body: `## Abstraction

Abstraction means exposing *what* something does while hiding *how*. An interface or abstract class defines a contract; callers program against the contract and never see the concrete implementation. A PaymentProcessor interface with a charge(amount) method is an abstraction; StripeProcessor and PaypalProcessor are details.

## Polymorphism

Polymorphism (many forms) lets one call site work with many concrete types. The call processor.charge(100) runs different code depending on the runtime object. There are two common flavours:

- **Subtype (runtime) polymorphism**: method overriding through interfaces or base classes. This is what LLD interviews care about most.
- **Ad-hoc / compile-time polymorphism**: method overloading, operator overloading, generics.

## Replacing conditionals with polymorphism

The clearest sign that polymorphism is missing is a type switch:

${F}java
double area(Shape s) {
    if (s.type.equals("circle")) return Math.PI * s.r * s.r;
    if (s.type.equals("square")) return s.side * s.side;
    throw new IllegalArgumentException();
}
${F}

Every new shape means editing this function and every other function that switches on type. The polymorphic version moves the behaviour into each type:

${F}java
interface Shape { double area(); }

class Circle implements Shape {
    private final double r;
    Circle(double r) { this.r = r; }
    public double area() { return Math.PI * r * r; }
}

class Square implements Shape {
    private final double side;
    Square(double side) { this.side = side; }
    public double area() { return side * side; }
}

double total(List<Shape> shapes) {
    double sum = 0;
    for (Shape s : shapes) sum += s.area();
    return sum;
}
${F}

Adding a Triangle now means adding one class; total() never changes. That is the Open/Closed Principle in action.

## Interface versus abstract class

| | Interface | Abstract class |
|---|---|---|
| State | none (constants only) | can hold fields |
| Multiple | a class can implement many | single inheritance |
| Use for | capabilities ("Payable", "Comparable") | shared skeleton with partial implementation |

A good rule: start with an interface. Introduce an abstract base only when several implementations genuinely share code.

## Dynamic dispatch, briefly

At runtime, the JVM or Python interpreter looks up the method on the actual object's class, not on the declared type. That lookup is what makes polymorphism work, and it is cheap enough that you should never avoid it for performance reasons in an interview.

**Interview tip:** whenever you are about to write "if type == X", pause and say "this varies by type, so I will put it behind an interface". Interviewers reward spotting that moment more than any specific pattern name.`,
        quiz: [
          { q: "What does a chain of 'if type == ...' checks usually indicate?", options: ["Good performance", "A missing polymorphic abstraction", "Correct use of encapsulation", "Need for multiple inheritance"], answer: 1, explain: "Type switches spread one concept across many places. Moving the behaviour into each type via an interface removes them." },
          { q: "Which is true of interfaces versus abstract classes in Java?", options: ["Interfaces can hold instance fields", "A class can implement many interfaces but extend only one class", "Abstract classes cannot have concrete methods", "Interfaces are slower"], answer: 1, explain: "Java has single class inheritance but multiple interface implementation." },
          { q: "Method overriding resolved at runtime is called:", options: ["Static binding", "Dynamic dispatch", "Overloading", "Reflection"], answer: 1, explain: "Dynamic dispatch picks the implementation based on the actual runtime type of the object." },
        ],
      },
    ],
  },
  {
    slug: 'solid',
    title: 'SOLID Principles',
    description: 'Five principles that keep class designs flexible: SRP, OCP, LSP, ISP and DIP, with the violations interviewers look for.',
    lessons: [
      {
        title: 'Single Responsibility and Open/Closed',
        body: `## Single Responsibility Principle (SRP)

"A class should have one reason to change." Responsibility here means a single **actor** or concern that might request changes. A class that formats invoices, computes tax and saves to the database has three reasons to change: the finance team changes tax rules, the design team changes the layout, the platform team changes the database.

${F}python
# Violates SRP
class Invoice:
    def total(self): ...
    def to_pdf(self): ...
    def save_to_db(self): ...
${F}

Split by reason to change:

${F}python
class Invoice:              # domain rules
    def total(self): ...

class InvoicePdfRenderer:   # presentation
    def render(self, invoice): ...

class InvoiceRepository:    # persistence
    def save(self, invoice): ...
${F}

Each class is now small, testable alone, and changes for exactly one kind of request. SRP does **not** mean "one method per class"; it means cohesion around one concern.

## Open/Closed Principle (OCP)

"Software entities should be open for extension but closed for modification." You should be able to add new behaviour by adding code, not by editing tested code.

Consider a discount calculator:

${F}python
def discount(customer_type, amount):
    if customer_type == "regular": return 0
    if customer_type == "gold":    return amount * 0.1
    if customer_type == "vip":     return amount * 0.2
${F}

Adding "employee" requires editing this function, re-testing every branch, and risking regressions. With OCP, each rule is an extension point:

${F}python
class DiscountPolicy:
    def apply(self, amount): raise NotImplementedError

class Gold(DiscountPolicy):
    def apply(self, amount): return amount * 0.1

class Employee(DiscountPolicy):
    def apply(self, amount): return amount * 0.3

def checkout(amount, policy: DiscountPolicy):
    return amount - policy.apply(amount)
${F}

New policies are new classes; checkout() is closed for modification. Strategy, Decorator and Observer are all ways of achieving OCP.

## Do not over-apply

OCP is about the axes of change you **expect**. Wrapping everything in interfaces "just in case" creates indirection with no benefit. In an interview, apply OCP where the problem statement hints at variation: "multiple payment methods", "different pricing", "support more vehicle types later".

## How they work together

SRP tells you where to cut a class apart; OCP tells you how to connect the pieces so new variants can be added. Together they produce small classes wired through interfaces.

**Interview tip:** when asked "how would you add X later?", answer with "add a new class implementing Y; no existing class changes". That sentence is the Open/Closed Principle and interviewers listen for it.`,
        quiz: [
          { q: "According to SRP, what counts as a 'responsibility'?", options: ["A single method", "A single reason to change, usually tied to one actor or concern", "A single field", "A single file"], answer: 1, explain: "SRP is about cohesion around one concern; a class may have many methods as long as they change for the same reason." },
          { q: "Which change follows the Open/Closed Principle when adding a new discount type?", options: ["Add another elif branch", "Add a new DiscountPolicy implementation", "Copy the function and modify it", "Add a boolean flag parameter"], answer: 1, explain: "OCP means extending behaviour by adding code (a new policy class) rather than editing existing tested code." },
          { q: "When is applying OCP everywhere harmful?", options: ["Never", "When it adds abstractions for variation that is not expected, creating needless indirection", "When using Python", "When classes are immutable"], answer: 1, explain: "Speculative interfaces add complexity. Apply OCP along the axes of change the requirements suggest." },
        ],
      },
      {
        title: 'Liskov Substitution Principle',
        body: `## The principle

"Objects of a subtype must be usable wherever the supertype is expected, without breaking the program." Formally: a subtype may not strengthen preconditions, may not weaken postconditions, and must preserve the invariants of the parent.

Inheritance in code is easy; LSP asks whether the inheritance is **behaviourally** correct.

## The classic violation: Square extends Rectangle

${F}java
class Rectangle {
    protected int w, h;
    void setWidth(int w)  { this.w = w; }
    void setHeight(int h) { this.h = h; }
    int area() { return w * h; }
}

class Square extends Rectangle {
    void setWidth(int w)  { this.w = w; this.h = w; }
    void setHeight(int h) { this.w = h; this.h = h; }
}

void resize(Rectangle r) {
    r.setWidth(5);
    r.setHeight(4);
    assert r.area() == 20;   // fails for Square: area is 16
}
${F}

Mathematically a square is a rectangle, but behaviourally it is not: callers of Rectangle rely on width and height being independent. The fix is to stop pretending they share a mutable contract, for example a common Shape interface with area(), and immutable value objects.

## A realistic interview example

${F}
       Bird
     + fly()
     /      |
 Sparrow   Penguin
           fly() -> throws UnsupportedOperationException
${F}

Any code that iterates birds and calls fly() now crashes on penguins. The base class promised something not all subtypes can deliver. Split the capability:

${F}
     Bird            Flyable (interface)
    /    |              + fly()
Penguin  Sparrow ----------^
${F}

Only flying birds implement Flyable, and code that needs flight asks for a Flyable.

## Smells that signal LSP trouble

- Overrides that throw "not supported" or do nothing.
- Callers checking instanceof before calling a method.
- Subclasses that require extra setup the parent did not.
- Subclasses returning null where the parent never did.

## Why interviewers care

LSP violations make polymorphism unsafe. If you cannot trust that every Vehicle can park() or every PaymentMethod can refund(), callers start adding type checks, and the design degrades back into if/else chains. In a parking lot, if ElectricCar requires a charger spot, model that as a spot-compatibility rule, not as a park() override that throws for normal spots.

## Design by contract

Think of each method as a contract: what must be true before (preconditions), what is guaranteed after (postconditions). A subtype can accept **more** inputs and promise **more** results, never less. That simple rule prevents almost every LSP bug.

**Interview tip:** before drawing an inheritance arrow, ask aloud "can every caller of the parent use this child without knowing?". If the answer needs a caveat, use a separate interface or composition instead.`,
        quiz: [
          { q: "Why does Square extends Rectangle violate LSP?", options: ["Squares have no area", "Callers expect width and height to change independently, which Square breaks", "Java forbids it", "Square has fewer fields"], answer: 1, explain: "Square changes the behavioural contract of setWidth/setHeight, so code written for Rectangle gives wrong results." },
          { q: "Which override is an LSP smell?", options: ["An override that logs then calls super", "An override that throws UnsupportedOperationException", "An override that returns a more specific type", "An override that accepts a wider input type"], answer: 1, explain: "Throwing 'not supported' means the subtype cannot honour the parent's promise." },
          { q: "Under design by contract, a subtype may:", options: ["Strengthen preconditions", "Weaken postconditions", "Weaken preconditions and strengthen postconditions", "Remove invariants"], answer: 2, explain: "Subtypes may accept more and promise more, never require more or deliver less." },
        ],
      },
      {
        title: 'Interface Segregation and Dependency Inversion',
        body: `## Interface Segregation Principle (ISP)

"Clients should not be forced to depend on methods they do not use." Fat interfaces create coupling: every implementer must stub irrelevant methods, and every client recompiles or retests when an unrelated method changes.

${F}java
interface Machine {
    void print(Doc d);
    void scan(Doc d);
    void fax(Doc d);
}

class BasicPrinter implements Machine {
    public void print(Doc d) { ... }
    public void scan(Doc d) { throw new UnsupportedOperationException(); }
    public void fax(Doc d)  { throw new UnsupportedOperationException(); }
}
${F}

Split by role:

${F}java
interface Printer { void print(Doc d); }
interface Scanner { void scan(Doc d); }
interface Fax     { void fax(Doc d); }

class BasicPrinter implements Printer { ... }
class OfficeMachine implements Printer, Scanner, Fax { ... }
${F}

Notice the ISP fix also removes an LSP smell (the throwing stubs). The principles reinforce each other.

## Dependency Inversion Principle (DIP)

"High-level modules should not depend on low-level modules; both should depend on abstractions." Business logic should not import MySQL drivers or Twilio SDKs directly.

${F}
Without DIP                     With DIP

OrderService                    OrderService
     |                               |
     v                               v
MySqlOrderDao                   OrderRepository (interface)
                                     ^            ^
                                     |            |
                              MySqlOrderRepo  InMemoryOrderRepo
${F}

${F}python
class OrderRepository:
    def save(self, order): raise NotImplementedError

class OrderService:
    def __init__(self, repo: OrderRepository):
        self.repo = repo          # injected, not constructed here
    def place(self, order):
        order.validate()
        self.repo.save(order)
${F}

The arrow of source-code dependency now points from the low-level detail **up** to the abstraction owned by the high-level module. That is the "inversion".

## Dependency injection

DIP is the principle; **dependency injection** is the technique: pass collaborators in through the constructor instead of creating them inside. Benefits:

- Tests pass an in-memory fake instead of a real database.
- Swapping MySQL for DynamoDB touches one wiring file.
- Dependencies are visible in the constructor signature.

Frameworks like Spring or FastAPI's Depends automate wiring, but plain constructor parameters are enough in an interview.

## Who owns the interface?

Under DIP the interface belongs to the **client** (the high-level policy), and is shaped by what the client needs. OrderRepository exposes save and findById, not every SQL feature. That ties back to ISP: interfaces are small and client-specific.

**Interview tip:** in any LLD answer, inject storage, clock, payment gateway and notifier through constructors and name the interface. It makes your design testable and shows DIP without a lecture.`,
        quiz: [
          { q: "A class implements an interface and throws 'not supported' for two of its five methods. Which principle is most directly violated?", options: ["Single Responsibility", "Interface Segregation", "Open/Closed", "DRY"], answer: 1, explain: "The interface is too fat for this client; split it into role interfaces." },
          { q: "In DIP, who should own the abstraction (interface)?", options: ["The low-level database module", "The high-level policy module that uses it", "A third-party library", "Nobody; use concrete classes"], answer: 1, explain: "The high-level module defines the interface it needs; details implement it, so dependencies point toward policy." },
          { q: "What is the main practical benefit of constructor dependency injection?", options: ["Fewer classes", "Collaborators can be replaced, for example with fakes in tests", "Faster runtime", "No need for interfaces"], answer: 1, explain: "Injected dependencies can be swapped without editing the class, which makes testing and migration easy." },
        ],
      },
    ],
  },
  {
    slug: 'design-patterns',
    title: 'Design Patterns',
    description: 'The Gang of Four patterns that appear repeatedly in LLD rounds, grouped by intent with when-to-use guidance.',
    lessons: [
      {
        title: 'Creational patterns',
        body: `## Why patterns at all

A design pattern is a named, reusable solution to a recurring design problem. Names matter in interviews: saying "I will use a Factory here" communicates a whole structure in four words. But patterns are tools, not goals. Use one when the problem has the force the pattern resolves.

Creational patterns control **how objects are created**, decoupling clients from concrete classes.

## Factory Method / Simple Factory

Use when the client knows *what kind* of thing it wants but should not know the concrete class.

${F}python
class VehicleFactory:
    @staticmethod
    def create(kind: str):
        kinds = {"car": Car, "bike": Bike, "truck": Truck}
        if kind not in kinds:
            raise ValueError(kind)
        return kinds[kind]()
${F}

Adding a vehicle type touches one registry. Clients depend on Vehicle, not on Car.

## Abstract Factory

Creates **families** of related objects that must match: a DarkTheme factory produces DarkButton and DarkCheckbox; a LightTheme factory produces the light versions. The client gets one factory and can never mix families.

## Builder

Use when an object has many optional parameters or must be assembled step by step:

${F}java
Pizza p = new Pizza.Builder("large")
    .cheese()
    .topping("mushroom")
    .topping("olive")
    .build();
${F}

It avoids telescoping constructors (Pizza(size, cheese, null, null, true, ...)) and lets build() validate the final object, which can then be immutable.

## Singleton

Ensures exactly one instance with a global access point: a configuration object, a connection pool. It is the most over-used pattern. Problems:

- Hidden global state makes tests order-dependent.
- Thread-safe lazy creation needs care (double-checked locking or an enum in Java).
- It hides dependencies that should be injected.

A good interview answer: "ParkingLot could be a Singleton because there is one lot, but I will inject it so tests can create their own instance."

## Prototype

Create new objects by cloning an existing configured instance. Useful when construction is expensive or when you need many slightly varied copies (game entities, document templates).

## Choosing quickly

| Problem | Pattern |
|---|---|
| Hide which concrete class is created | Factory |
| Create matching families | Abstract Factory |
| Many optional parameters, immutable result | Builder |
| Exactly one shared instance | Singleton (prefer DI) |
| Copy a configured object | Prototype |

**Interview tip:** never open with a pattern name. Describe the problem first ("vehicle types will grow and callers should not care which class"), then name the pattern as the solution. It proves you understand why, not just what.`,
        quiz: [
          { q: "An object has 10 optional configuration fields and should be immutable once created. Which pattern fits best?", options: ["Singleton", "Builder", "Observer", "Adapter"], answer: 1, explain: "Builder assembles an object step by step and validates in build(), avoiding telescoping constructors." },
          { q: "What is the key difference between Factory Method and Abstract Factory?", options: ["Abstract Factory creates families of related objects that must be used together", "Factory Method is only for singletons", "Abstract Factory cannot use interfaces", "There is no difference"], answer: 0, explain: "Abstract Factory guarantees consistent families (for example all dark-theme widgets)." },
          { q: "What is a common criticism of Singleton?", options: ["It uses too much memory", "It introduces hidden global state that makes testing hard", "It cannot have methods", "It requires inheritance"], answer: 1, explain: "Global state couples callers invisibly and makes tests order-dependent; dependency injection is usually better." },
        ],
      },
      {
        title: 'Structural patterns',
        body: `## What structural patterns do

Structural patterns describe how classes and objects are **composed** into larger structures while keeping them flexible. Most of them wrap one object in another.

## Adapter

Converts one interface into another that clients expect. You use it when integrating a third-party or legacy API that does not match your abstraction.

${F}python
class PaymentGateway:                 # our interface
    def pay(self, amount_cents: int): ...

class LegacyBankApi:                  # third party, cannot change
    def make_transfer(self, rupees: float, currency: str): ...

class LegacyBankAdapter(PaymentGateway):
    def __init__(self, api: LegacyBankApi):
        self.api = api
    def pay(self, amount_cents):
        self.api.make_transfer(amount_cents / 100, "INR")
${F}

The rest of the system only knows PaymentGateway.

## Decorator

Adds behaviour to an object **without changing its class**, by wrapping it in another object with the same interface. Decorators stack:

${F}
client -> Logging( Retry( Timeout( HttpClient ) ) )
${F}

Each layer does one thing and delegates. This is how Java I/O streams (BufferedInputStream wrapping FileInputStream) and HTTP middleware work.

## Proxy

Same interface as the real object, but controls access to it: lazy loading, caching, access control, remote calls. Structurally like Decorator; the difference is intent. A Decorator adds features; a Proxy controls access.

## Facade

Provides one simple interface over a complex subsystem. A CheckoutFacade.placeOrder() might call inventory, pricing, payment and shipping. Clients get one call; the subsystem stays flexible behind it.

## Composite

Treats individual objects and groups uniformly via a tree. A file system where File and Folder both implement size(); a Folder's size is the sum of its children. Also common for org charts, UI trees and menu structures.

## Bridge

Separates an abstraction from its implementation so the two vary independently: Shape (circle, square) times Renderer (vector, raster) becomes 2 + 2 classes instead of 4.

## Quick comparison

| Pattern | Same interface as wrapped? | Purpose |
|---|---|---|
| Adapter | No, converts it | compatibility |
| Decorator | Yes | add behaviour |
| Proxy | Yes | control access |
| Facade | New, simpler | hide complexity |
| Composite | Yes, part and whole | tree structures |

**Interview tip:** if the prompt says "without modifying the existing class", reach for Decorator (add behaviour) or Adapter (change interface). Say which and why in one sentence.`,
        quiz: [
          { q: "You must integrate a vendor SDK whose method signatures do not match your PaymentGateway interface. Which pattern?", options: ["Decorator", "Adapter", "Composite", "Singleton"], answer: 1, explain: "Adapter converts one interface into the one clients expect." },
          { q: "What distinguishes Decorator from Proxy?", options: ["Decorator changes the interface", "Intent: Decorator adds behaviour, Proxy controls access", "Proxy cannot wrap objects", "Decorator only works with inheritance"], answer: 1, explain: "They are structurally similar; Decorator layers features, Proxy guards or defers access." },
          { q: "A file system where files and folders both support size() is an example of:", options: ["Facade", "Composite", "Bridge", "Adapter"], answer: 1, explain: "Composite lets clients treat leaves and containers uniformly in a tree." },
        ],
      },
      {
        title: 'Behavioral patterns',
        body: `## What behavioural patterns do

Behavioural patterns are about **how objects collaborate and distribute responsibility**. They are the most common in LLD rounds because problems like vending machines, elevators and notification systems are full of changing behaviour.

## Strategy

Encapsulate interchangeable algorithms behind one interface and choose at runtime.

${F}python
class FeeStrategy:
    def fee(self, hours): raise NotImplementedError

class Hourly(FeeStrategy):
    def fee(self, hours): return 20 * hours

class FlatDaily(FeeStrategy):
    def fee(self, hours): return 150

class Ticket:
    def __init__(self, strategy: FeeStrategy):
        self.strategy = strategy
    def amount(self, hours):
        return self.strategy.fee(hours)
${F}

Parking fees, elevator scheduling, ride matching and rate limiting algorithms are all Strategy.

## Observer

One subject notifies many subscribers of changes, without knowing their concrete types. A stock ticker notifies charts and alerts; an order notifies email, SMS and analytics. It is the in-process version of pub/sub.

## State

An object's behaviour depends on its state, and the state changes over time. Instead of switch statements on a status field, each state is a class:

${F}
 VendingMachine --has--> State
                          ^   ^   ^
                 Idle  HasMoney  Dispensing
${F}

insertCoin() in Idle moves to HasMoney; in Dispensing it is rejected. Each state class handles only its own transitions. Vending machines, ATMs, elevators and order lifecycles are State machines.

## Command

Encapsulate a request as an object: execute() and often undo(). It enables queues of operations, undo/redo stacks, macro recording and retries. A text editor stores Command objects on a history stack.

## Chain of Responsibility

Pass a request along a chain of handlers until one handles it: ATM dispensers (2000 note handler, 500 handler, 100 handler), logging levels, request middleware, approval workflows.

## Template Method

A base class defines the skeleton of an algorithm and subclasses fill in steps. Good for fixed workflows with varying details, such as a data import that always does read, validate, transform, write.

## Strategy versus State

Both look like "an object holding an interface". The difference: with **Strategy** the client picks the algorithm and it rarely changes; with **State** the object transitions itself between states as events occur.

**Interview tip:** for any problem with a lifecycle (vending machine, elevator, booking), draw the state diagram first on the whiteboard. Interviewers love it, and it maps directly to the State pattern classes.`,
        quiz: [
          { q: "A vending machine behaves differently in Idle, HasMoney and Dispensing modes, switching as events happen. Which pattern?", options: ["Strategy", "State", "Facade", "Prototype"], answer: 1, explain: "State models behaviour that changes as the object transitions between states." },
          { q: "Which pattern makes undo/redo straightforward?", options: ["Command", "Singleton", "Adapter", "Composite"], answer: 0, explain: "Command objects encapsulate execute() and undo() and can be kept on a history stack." },
          { q: "What is the main difference between Strategy and State?", options: ["Strategy uses interfaces, State does not", "With Strategy the client chooses the algorithm; with State the object transitions itself", "State is creational", "There is none"], answer: 1, explain: "Structure is similar; intent differs in who drives the change and how often." },
        ],
      },
    ],
  },
  {
    slug: 'uml',
    title: 'UML for Interviews',
    description: 'Class diagrams, relationship arrows, multiplicity and sequence diagrams: just enough UML to communicate an LLD clearly.',
    lessons: [
      {
        title: 'Class diagrams',
        body: `## The class box

A UML class is drawn as a box with three compartments: name, attributes, operations.

${F}
+---------------------------------+
|          ParkingLot             |
+---------------------------------+
| - id: String                    |
| - floors: List<Floor>           |
+---------------------------------+
| + park(v: Vehicle): Ticket      |
| + unpark(t: Ticket): Receipt    |
| - findSpot(v: Vehicle): Spot    |
+---------------------------------+
${F}

- Visibility prefixes: + public, - private, # protected, ~ package.
- Attributes are written name: Type.
- Operations are written name(param: Type): ReturnType.
- Static members are underlined; abstract members are in italics, or marked with {abstract}.

## Interfaces and abstract classes

Mark an interface with the stereotype <<interface>> above its name. An abstract class has its name in italics or {abstract}. Enums use <<enumeration>> and list their values:

${F}
+------------------+      +------------------+
|  <<interface>>   |      | <<enumeration>>  |
|  PaymentMethod   |      |  SpotSize        |
+------------------+      +------------------+
| + pay(amt): bool |      | SMALL            |
+------------------+      | MEDIUM           |
                          | LARGE            |
                          +------------------+
${F}

## How much detail in an interview

You are not writing a specification. In a 45-minute round:

1. Draw the core entities first with only their most important fields.
2. Add the key public methods: the ones that implement the functional requirements.
3. Add relationships (next lesson).
4. Leave out getters, setters and trivial constructors.

A class diagram with six well-chosen classes and clear relationships beats twenty classes nobody can follow.

## Finding classes

Read the requirements and underline nouns: lot, floor, spot, vehicle, ticket, payment, gate, display. Filter out:

- Attributes in disguise (licence plate is a field of Vehicle, not a class).
- Synonyms (slot and spot are the same).
- Things outside the system boundary (the driver usually is not a class).

Verbs become methods on the class that owns the data needed: park() lives on ParkingLot because it knows the floors; computeFee() lives on a pricing strategy.

## Example: minimal library system

${F}
Library 1 --- * Book
Book    1 --- * BookCopy
Member  1 --- * Loan
Loan    * --- 1 BookCopy
${F}

Four classes and four relationships already answer "who has what" and support borrow and return flows.

**Interview tip:** draw boxes on the whiteboard first, talk through each one in a sentence, then add arrows. Narrating while drawing keeps the interviewer aligned and gives them a chance to redirect you early.`,
        quiz: [
          { q: "What does the prefix '#' mean on a UML class member?", options: ["Public", "Private", "Protected", "Static"], answer: 2, explain: "UML visibility: + public, - private, # protected, ~ package." },
          { q: "How is an interface marked in a UML class diagram?", options: ["With an underline", "With the <<interface>> stereotype", "With a dashed border only", "With a star"], answer: 1, explain: "The <<interface>> stereotype above the name marks interfaces." },
          { q: "While extracting classes from requirements, 'licence plate' should usually be:", options: ["Its own class", "An attribute of Vehicle", "An interface", "Ignored entirely"], answer: 1, explain: "Simple values without behaviour are attributes, not classes." },
        ],
      },
      {
        title: 'Relationships and multiplicity',
        body: `## The six arrows

${F}
Association      A ----------> B     A knows / uses B over time
Dependency       A - - - - - > B     A uses B briefly (parameter, local)
Aggregation      A <>--------- B     A has B, B can live without A
Composition      A <#>-------- B     A owns B, B dies with A (filled diamond)
Generalisation   A ----------|> B    A extends B (hollow triangle)
Realisation      A - - - - - |> B    A implements interface B (dashed)
${F}

The diamond sits on the **whole** (container) side. The triangle points to the **parent** or interface.

## Composition versus aggregation

- **Composition**: a ParkingFloor owns its ParkingSpots. Delete the floor and the spots are gone; a spot belongs to exactly one floor.
- **Aggregation**: a Team has Players, but players exist independently and can move teams.

If you are unsure, use plain association; interviewers care more that you show the link and multiplicity than which diamond you pick. But getting composition right on lifecycle-owned parts is a nice signal.

## Multiplicity

Numbers at each end of a line say how many instances participate:

| Notation | Meaning |
|---|---|
| 1 | exactly one |
| 0..1 | optional |
| * or 0..* | any number |
| 1..* | at least one |

Read it as a sentence from each side: "a ParkingLot has 1..* floors; a floor belongs to exactly 1 lot".

${F}
ParkingLot 1 <#>------ 1..* ParkingFloor 1 <#>------ * ParkingSpot
                                                         |
                                            0..1 -------- 0..1
                                                         |
                                                      Vehicle
${F}

A spot holds at most one vehicle; a vehicle occupies at most one spot.

## Dependency versus association

If class A only receives B as a method parameter (Ticket computeFee(PricingStrategy s)), that is a **dependency**. If A stores B as a field, it is an **association**. This distinction maps to code: fields versus parameters.

## Navigability

An arrowhead on an association shows which side holds the reference. Ticket -> Vehicle means a ticket knows its vehicle but a vehicle does not know its tickets. Choose direction deliberately: bidirectional links are harder to keep consistent.

## Mapping to code

${F}java
class ParkingFloor {
    private final List<ParkingSpot> spots = new ArrayList<>(); // composition: created here
}
class Team {
    private final List<Player> players;                        // aggregation: passed in
    Team(List<Player> players) { this.players = players; }
}
${F}

**Interview tip:** label every relationship with a multiplicity. "1 to many" on the board answers half of the follow-up questions about data modelling before they are asked.`,
        quiz: [
          { q: "A ParkingFloor creates and owns its ParkingSpots; spots cannot exist without the floor. Which relationship?", options: ["Aggregation", "Composition", "Dependency", "Realisation"], answer: 1, explain: "Composition (filled diamond) means the whole owns the part's lifecycle." },
          { q: "A class only receives another class as a method parameter. Which UML relationship?", options: ["Composition", "Association", "Dependency", "Generalisation"], answer: 2, explain: "A short-lived use through a parameter or local variable is a dependency (dashed arrow)." },
          { q: "What does multiplicity 0..1 mean?", options: ["Exactly one", "Zero or one (optional)", "Many", "At least one"], answer: 1, explain: "0..1 indicates an optional single instance." },
        ],
      },
      {
        title: 'Sequence diagrams',
        body: `## What a sequence diagram shows

A class diagram shows structure; a sequence diagram shows **behaviour over time** for one scenario. Participants are laid out horizontally, time flows downward, and arrows are messages.

${F}
 Driver       EntryGate      ParkingLot      SpotFinder     Ticket
   |              |               |               |            |
   |--arrive(v)-->|               |               |            |
   |              |---park(v)---->|               |            |
   |              |               |--find(v)----->|            |
   |              |               |<----spot------|            |
   |              |               |--new(v, spot)------------->|
   |              |<---ticket-----|               |            |
   |<--ticket-----|               |               |            |
${F}

## Notation

- **Lifeline**: the vertical dashed line under each participant.
- **Activation bar**: a thin rectangle on the lifeline while the participant is processing.
- **Synchronous message**: solid line with a filled arrowhead; the caller waits.
- **Asynchronous message**: solid line with an open arrowhead; the caller continues.
- **Return**: dashed line back to the caller (often omitted for brevity).
- **Self-call**: an arrow that loops back to the same lifeline.

## Combined fragments

Boxes around a group of messages express control flow:

- **alt**: if/else branches separated by a dashed line, each with a guard like [spot found] / [lot full].
- **opt**: an optional block executed only if the guard holds.
- **loop**: repeated messages, for example [for each floor].
- **par**: messages that happen in parallel.

${F}
alt [spot available]
    ParkingLot -> Ticket: create
else [lot full]
    ParkingLot -> EntryGate: reject("FULL")
end
${F}

## When to draw one in an interview

Use a sequence diagram for the one or two flows that carry the most logic or risk:

- LLD: park and unpark, place order, elevator request, payment with retries.
- HLD: the write path (client -> gateway -> service -> queue -> worker -> DB) and the read path.

It exposes questions a class diagram hides: who creates the ticket? Where does validation happen? What happens if payment times out? If your sequence diagram shows the ParkingLot reaching into Spot internals, your encapsulation needs work.

## Sequence diagrams for distributed flows

In HLD, mark which hops are synchronous (HTTP, gRPC) and which are asynchronous (Kafka publish). Draw the failure path in an alt fragment: [payment timeout] -> mark order PENDING, retry via queue. Interviewers specifically look for whether you thought about the unhappy path.

**Interview tip:** after drawing the class diagram, say "let me walk one request through it" and sketch the sequence. It validates your classes and often reveals a missing method or responsibility before the interviewer does.`,
        quiz: [
          { q: "In a sequence diagram, which direction does time flow?", options: ["Left to right", "Right to left", "Top to bottom", "Bottom to top"], answer: 2, explain: "Participants are arranged horizontally and time flows downward along lifelines." },
          { q: "Which combined fragment models an if/else branch?", options: ["loop", "alt", "par", "ref"], answer: 1, explain: "alt contains alternative operands separated by guards, one of which executes." },
          { q: "What does an open arrowhead on a message typically indicate?", options: ["A return value", "An asynchronous message where the caller does not wait", "A self-call", "Object destruction"], answer: 1, explain: "Synchronous messages use a filled arrowhead; asynchronous messages use an open one." },
        ],
      },
    ],
  },
  {
    slug: 'database-design',
    title: 'Database Design',
    description: 'Schema modelling, normalisation, indexes, transactions and isolation levels, and choosing SQL versus NoSQL.',
    lessons: [
      {
        title: 'Modelling and normalisation',
        body: `## From entities to tables

Start with the entities from your class diagram and the access patterns from your requirements. Each entity becomes a table; each one-to-many relationship becomes a foreign key on the "many" side; each many-to-many becomes a join table.

${F}sql
CREATE TABLE users (
  id         BIGSERIAL PRIMARY KEY,
  email      TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE orders (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id),
  status     TEXT NOT NULL CHECK (status IN ('PENDING','PAID','SHIPPED')),
  total_cents BIGINT NOT NULL
);

CREATE TABLE order_items (
  order_id   BIGINT REFERENCES orders(id),
  product_id BIGINT REFERENCES products(id),
  qty        INT NOT NULL CHECK (qty > 0),
  PRIMARY KEY (order_id, product_id)
);
${F}

Store money as integer cents, never floats. Use constraints (NOT NULL, CHECK, UNIQUE, foreign keys) so the database enforces invariants even if application code has a bug.

## Normal forms in one paragraph each

- **1NF**: every column holds a single atomic value; no comma-separated lists of tags in one column.
- **2NF**: no column depends on only part of a composite key. In order_items, product_name depends only on product_id, so it belongs in products.
- **3NF**: no column depends on another non-key column. If orders stores both zip_code and city, city depends on zip, not on the order id.

The practical summary: **each fact is stored in exactly one place**. Then updates cannot leave the data inconsistent.

## When to denormalise

Normalisation optimises for correct writes; reads may need joins. At scale, you may deliberately duplicate data to serve hot reads:

- Store order.total_cents even though it is derivable from items, because every order list page needs it.
- Keep a like_count column on posts, updated with the like, instead of COUNT(*) on every read.
- In NoSQL stores like DynamoDB or Cassandra, design one table per query pattern and duplicate freely.

Denormalisation is a trade-off: faster reads, more complex writes, and a risk of drift. Say how you keep copies consistent (same transaction, or async event with reconciliation).

## SQL or NoSQL?

| Choose relational when | Choose NoSQL when |
|---|---|
| Data is relational with joins | Access is by key with few patterns |
| You need multi-row transactions | You need massive write throughput |
| Schema is well understood | Schema varies or evolves rapidly |
| Strong consistency matters (payments) | Horizontal scale beyond one node is the priority |

Many real systems use both: PostgreSQL for orders and payments, Cassandra for activity feeds, Redis for sessions.

**Interview tip:** list your two or three main queries before choosing a database. "We read a user's last 20 orders by user_id" immediately tells you the index or partition key, and it justifies the choice of store.`,
        quiz: [
          { q: "Why store money as integer cents instead of floating point?", options: ["Integers are smaller", "Floating point cannot represent many decimal values exactly, causing rounding errors", "SQL does not support floats", "Cents are required by law"], answer: 1, explain: "Binary floating point introduces rounding errors; integer minor units are exact." },
          { q: "What is the practical essence of normalisation?", options: ["Every table has one column", "Each fact is stored in exactly one place", "Never use foreign keys", "Always use NoSQL"], answer: 1, explain: "Storing each fact once prevents update anomalies and inconsistency." },
          { q: "Which is a valid reason to denormalise?", options: ["To avoid writing constraints", "To serve a hot read path without expensive joins or aggregations", "Because normal forms are outdated", "To reduce storage"], answer: 1, explain: "Denormalisation trades write complexity for faster reads on known hot paths." },
        ],
      },
      {
        title: 'Indexes',
        body: `## What an index is

An index is a separate data structure that lets the database find rows without scanning the whole table. Most relational databases use a **B+ tree**: a balanced tree whose leaves hold sorted keys with pointers to rows, giving O(log n) lookups and efficient range scans.

${F}
                [ 50 ]
              /        |
        [ 20 | 35 ]   [ 70 | 90 ]
        /    |    |    ...
 leaves: 10,15 -> 20,28 -> 35,41 -> 50,63 -> ...   (linked for range scans)
${F}

Without an index on orders.user_id, the query below scans every order. With it, the database walks the tree straight to that user's rows.

${F}sql
SELECT * FROM orders WHERE user_id = 42 ORDER BY created_at DESC LIMIT 20;

CREATE INDEX idx_orders_user_created ON orders (user_id, created_at DESC);
${F}

## Composite indexes and the leftmost prefix rule

A composite index on (user_id, created_at) is sorted by user_id first, then created_at within each user. It can serve:

- WHERE user_id = ?
- WHERE user_id = ? AND created_at > ?
- WHERE user_id = ? ORDER BY created_at

It **cannot** efficiently serve WHERE created_at > ? alone, because created_at is not the leftmost column. Put equality columns first and the range or sort column last.

## Covering indexes

If an index contains every column the query needs, the database answers from the index alone without touching the table (an "index-only scan"). Adding status to the index above would cover SELECT status, created_at ... WHERE user_id = ?.

## Other index types

- **Hash index**: O(1) equality lookups, no range scans.
- **GIN / inverted index**: full-text search, JSON containment, arrays.
- **Geospatial (R-tree, geohash)**: "drivers within 2 km".
- **LSM trees** (Cassandra, RocksDB): write-optimised; writes go to memory then flush sorted files, trading read amplification for fast writes.

## The cost of indexes

Indexes are not free:

- Every INSERT, UPDATE and DELETE must update every index on the table. Ten indexes means roughly ten extra writes.
- They consume memory and disk; an index that does not fit in RAM is slow.
- Low-selectivity columns (a boolean is_active) rarely benefit; the planner may ignore them.

## Reading a query plan

Use EXPLAIN ANALYZE. Look for "Seq Scan" on large tables in hot queries, and check that the estimated rows are close to the actual rows. A mismatch means stale statistics.

**Interview tip:** when you write a table on the whiteboard, write its indexes under it, each tied to a query: "index (user_id, created_at) for the order history page". It shows you design schemas around access patterns.`,
        quiz: [
          { q: "Given an index on (user_id, created_at), which query cannot use it efficiently?", options: ["WHERE user_id = 5", "WHERE user_id = 5 AND created_at > '2024-01-01'", "WHERE created_at > '2024-01-01'", "WHERE user_id = 5 ORDER BY created_at"], answer: 2, explain: "Leftmost prefix rule: without user_id the index ordering does not help." },
          { q: "What is the main cost of adding many indexes to a table?", options: ["Slower reads", "Slower writes and more storage, since each index must be maintained", "Loss of transactions", "Tables become read-only"], answer: 1, explain: "Every write must update every index, increasing write latency and storage." },
          { q: "What is a covering index?", options: ["An index on every column", "An index containing all columns a query needs, allowing an index-only scan", "A hash index", "A primary key"], answer: 1, explain: "If the index has everything the query reads, the table rows need not be fetched." },
        ],
      },
      {
        title: 'Transactions and isolation levels',
        body: `## ACID

- **Atomicity**: all statements in a transaction commit, or none do.
- **Consistency**: constraints hold before and after.
- **Isolation**: concurrent transactions do not see each other's partial work (to a configurable degree).
- **Durability**: once committed, data survives crashes (write-ahead log plus fsync).

## The anomalies

| Anomaly | What happens |
|---|---|
| Dirty read | T1 reads T2's uncommitted change, then T2 rolls back |
| Non-repeatable read | T1 reads a row twice and gets different values because T2 committed in between |
| Phantom read | T1 runs the same range query twice and new rows appear |
| Lost update | T1 and T2 both read 10, both write 11; one increment is lost |
| Write skew | Two transactions read overlapping data and write disjoint rows, jointly breaking a rule |

## Isolation levels

| Level | Prevents |
|---|---|
| Read Uncommitted | nothing |
| Read Committed (Postgres default) | dirty reads |
| Repeatable Read / Snapshot (MySQL default) | dirty and non-repeatable reads, most phantoms |
| Serializable | all anomalies, as if transactions ran one at a time |

Higher isolation costs throughput: more locking or more aborted transactions to retry.

## Example: booking the last seat

Two users try to book seat 12A at the same moment:

${F}sql
-- both transactions, Read Committed
SELECT status FROM seats WHERE id = '12A';   -- both see AVAILABLE
UPDATE seats SET status = 'BOOKED', user_id = ? WHERE id = '12A';
COMMIT;                                      -- both succeed: double booking
${F}

Fixes, in order of preference:

1. **Conditional update** (optimistic, no explicit lock):

${F}sql
UPDATE seats SET status = 'BOOKED', user_id = ?
WHERE id = '12A' AND status = 'AVAILABLE';
-- check affected rows: 1 = you won, 0 = someone else did
${F}

2. **Pessimistic lock**: SELECT ... FOR UPDATE locks the row until commit; the second transaction waits, then sees BOOKED.
3. **Version column**: UPDATE ... SET version = version + 1 WHERE id = ? AND version = ?; retry on conflict.
4. **Serializable isolation**: the database aborts one transaction; the application retries.

## Optimistic versus pessimistic

Optimistic concurrency assumes conflicts are rare and detects them at write time; it scales well for low contention. Pessimistic locking assumes conflicts are likely and blocks early; it is simpler for very hot rows but risks deadlocks and lock waits.

**Interview tip:** whenever two users can claim the same thing (seat, parking spot, coupon, inventory unit), say explicitly how you prevent the race. A conditional UPDATE with a row-count check is short, correct and impressive.`,
        quiz: [
          { q: "Two transactions both read a counter of 10 and both write 11. Which anomaly is this?", options: ["Dirty read", "Phantom read", "Lost update", "Deadlock"], answer: 2, explain: "One increment overwrites the other, losing an update." },
          { q: "What is the default isolation level in PostgreSQL?", options: ["Read Uncommitted", "Read Committed", "Repeatable Read", "Serializable"], answer: 1, explain: "Postgres defaults to Read Committed; MySQL InnoDB defaults to Repeatable Read." },
          { q: "Which single statement safely prevents double-booking a seat without explicit locks?", options: ["SELECT then UPDATE", "UPDATE seats SET status='BOOKED' WHERE id=? AND status='AVAILABLE' and check the affected row count", "DELETE the seat", "INSERT a duplicate row"], answer: 1, explain: "The conditional update is atomic; only one transaction can match the AVAILABLE condition." },
        ],
      },
    ],
  },
  {
    slug: 'networking',
    title: 'Networking Essentials',
    description: 'TCP versus UDP, HTTP versions, DNS, L4 versus L7 load balancing, and real-time options like WebSockets and SSE.',
    lessons: [
      {
        title: 'TCP, UDP and HTTP',
        body: `## The layers that matter

For system design you need three layers: **IP** moves packets between hosts, **TCP/UDP** move data between processes, and **HTTP** (or gRPC, WebSocket) defines application messages.

## TCP

TCP gives a reliable, ordered byte stream:

- **Three-way handshake** (SYN, SYN-ACK, ACK) before data flows, costing one round trip.
- Retransmission of lost packets, in-order delivery, flow control and congestion control.
- Head-of-line blocking: one lost packet stalls everything behind it on that connection.

Use TCP for anything that must arrive intact: APIs, database connections, file transfer.

## UDP

UDP sends independent datagrams with no handshake, no ordering and no retransmission. It is used when late data is useless or when the application handles reliability itself:

- Video calls and game state (a dropped frame is better than a late one).
- DNS queries (small, retried by the client).
- QUIC, which implements reliability and streams on top of UDP.

## HTTP versions

| Version | Key idea | Pain point solved |
|---|---|---|
| HTTP/1.1 | keep-alive connections, text protocol | connection setup per request |
| HTTP/2 | multiplexed streams over one TCP connection, header compression | many parallel connections per browser |
| HTTP/3 | HTTP/2 semantics over QUIC (UDP) | TCP head-of-line blocking, faster handshakes |

## Anatomy of a request

${F}
Client                         Server
  | -- DNS lookup ------------> resolver
  | -- TCP handshake (1 RTT) --> |
  | -- TLS handshake (1 RTT) --> |
  | -- GET /orders/42 ---------> |
  | <------- 200 OK + JSON ----- |
${F}

On a 100 ms round-trip network, a cold HTTPS request costs about 300 ms before the first byte. That is why connection reuse, CDNs (shorter RTT) and TLS session resumption matter.

## HTTP semantics you should know

- **Methods**: GET (safe, idempotent), PUT and DELETE (idempotent), POST (not idempotent), PATCH.
- **Status codes**: 200, 201 Created, 204, 301/302 redirects, 304 Not Modified, 400, 401 (not authenticated), 403 (not allowed), 404, 409 Conflict, 429 Too Many Requests, 500, 502, 503, 504.
- **Caching headers**: Cache-Control, ETag with If-None-Match.

## gRPC

gRPC uses HTTP/2 with Protocol Buffers: compact binary messages, generated typed clients, and streaming. It is a common choice for service-to-service calls inside a data centre, while REST/JSON remains common for public APIs.

**Interview tip:** when you draw an arrow between components, label the protocol (HTTPS, gRPC, WebSocket, Kafka). It costs two seconds and shows you think about latency, connection handling and failure modes per hop.`,
        quiz: [
          { q: "Why do real-time video calls typically use UDP?", options: ["UDP is encrypted by default", "Late packets are useless, so retransmission and ordering add latency without value", "TCP cannot carry video", "UDP guarantees delivery"], answer: 1, explain: "For live media, freshness beats completeness; UDP avoids retransmission stalls." },
          { q: "What major problem does HTTP/3 solve over HTTP/2?", options: ["Lack of headers", "TCP-level head-of-line blocking, by running over QUIC on UDP", "No encryption", "No multiplexing"], answer: 1, explain: "HTTP/2 multiplexes over one TCP connection, so one lost packet stalls all streams; QUIC streams are independent." },
          { q: "Which HTTP status code should a rate limiter return?", options: ["403", "404", "429", "500"], answer: 2, explain: "429 Too Many Requests, ideally with a Retry-After header." },
        ],
      },
      {
        title: 'DNS and load balancing',
        body: `## DNS

DNS maps names to addresses. A lookup for api.example.com goes: browser cache -> OS cache -> recursive resolver -> root -> .com TLD -> example.com authoritative server. Results are cached according to the record's **TTL**.

Records you will mention:

- **A / AAAA**: name to IPv4 / IPv6.
- **CNAME**: alias to another name (often used to point at a CDN or load balancer).
- **NS**: which servers are authoritative.

DNS-based routing (GeoDNS, latency-based routing) sends users to the nearest region. Because resolvers cache answers, failover via DNS takes at least the TTL to propagate; keep TTLs short (30-60 s) on records you may need to fail over.

## Load balancers

A load balancer spreads traffic across a pool of servers and removes unhealthy ones using **health checks**.

${F}
                +---------------+
 clients -----> | Load Balancer |
                +---------------+
                 /      |      |
             app-1   app-2   app-3     (health check: GET /healthz every 5 s)
${F}

## L4 versus L7

| | L4 (transport) | L7 (application) |
|---|---|---|
| Sees | IP and port | HTTP path, headers, cookies |
| Can do | forward TCP/UDP connections | route /api to one pool and /static to another, TLS termination, auth, retries |
| Speed | very fast, less CPU | more CPU, more features |
| Examples | AWS NLB, LVS | AWS ALB, Nginx, Envoy |

## Balancing algorithms

- **Round robin**: simple rotation; fine when requests are uniform.
- **Weighted round robin**: bigger servers get more traffic.
- **Least connections**: good for long-lived or uneven requests.
- **Consistent hashing on a key**: send the same user or cache key to the same server for locality.
- **Power of two choices**: pick two random servers and send to the less loaded; nearly optimal with little coordination.

## Sticky sessions

Pinning a user to one server (via cookie) lets you keep session state in memory, but it breaks even distribution and loses sessions when that server dies. Prefer **stateless** app servers with session state in Redis or a signed token.

## Avoiding the balancer as a SPOF

A single load balancer is a single point of failure. Real deployments run an active-passive pair sharing a virtual IP, or use a managed cloud balancer that is itself distributed across zones, plus DNS pointing at balancers in multiple regions.

**Interview tip:** whenever you add a load balancer, immediately say "it health-checks the app servers, which are stateless, and the balancer itself is redundant across zones". That one sentence closes three follow-up questions.`,
        quiz: [
          { q: "Why does DNS-based failover take time to take effect?", options: ["DNS uses TCP", "Resolvers and clients cache records until the TTL expires", "DNS servers are slow", "Only A records can change"], answer: 1, explain: "Cached answers persist for the TTL, so changes propagate gradually." },
          { q: "Which capability requires an L7 load balancer?", options: ["Forwarding TCP connections", "Routing based on URL path or HTTP headers", "Balancing UDP traffic", "Using IP addresses"], answer: 1, explain: "Only an L7 balancer parses HTTP and can route on path, host or headers." },
          { q: "What is the main drawback of sticky sessions?", options: ["They are slower than DNS", "Uneven load and lost session state when the pinned server fails", "They require UDP", "They prevent TLS"], answer: 1, explain: "Pinning ties users to a server; stateless servers with external session storage are more resilient." },
        ],
      },
      {
        title: 'Real-time communication',
        body: `## The problem

HTTP is request/response: the client asks, the server answers. Chat, live scores, ride tracking and collaborative editing need the **server to push** updates. There are four common options.

## Short polling

The client asks every few seconds: "anything new?".

- Simple, works everywhere, easy to cache and load balance.
- Wasteful: most responses are empty, and latency is up to the poll interval.
- Fine for dashboards that refresh every 30 seconds.

## Long polling

The client sends a request; the server holds it open until there is data or a timeout (say 30 s), then the client immediately reconnects.

- Near real-time with plain HTTP.
- Each waiting client holds a connection; reconnect storms after deploys.

## Server-Sent Events (SSE)

A single long-lived HTTP response streaming text events from server to client.

${F}
GET /events  ->  Content-Type: text/event-stream

data: {"type":"score","home":2,"away":1}

data: {"type":"score","home":3,"away":1}
${F}

- One direction only (server to client), automatic reconnection built into browsers.
- Works through most proxies because it is plain HTTP.
- Great for notifications, live feeds and progress updates.

## WebSockets

An HTTP request upgrades to a persistent, full-duplex TCP connection; both sides send frames any time.

- Lowest latency, bidirectional: chat, multiplayer games, collaborative whiteboards.
- Stateful connections complicate scaling: you need to know which server holds which user's socket.

## Scaling WebSockets

${F}
 users --> LB (L4 or sticky) --> WS gateway 1 ---+
                             --> WS gateway 2 ---+--> Redis pub/sub or Kafka
                             --> WS gateway 3 ---+         ^
                                                           |
                                               chat service publishes
${F}

1. Gateways keep connections and a map user_id -> socket locally.
2. A presence store (Redis) maps user_id -> gateway id.
3. To deliver, services publish to a channel; the gateway holding the user forwards it.
4. On gateway crash, clients reconnect (with jittered backoff) and fetch missed messages using a last-seen sequence number.

A single gateway server can hold tens of thousands to a few hundred thousand idle connections; memory per connection, not CPU, is usually the limit.

## Choosing

| Need | Choose |
|---|---|
| Updates every 30 s or more | short polling |
| Server to client stream | SSE |
| Bidirectional, low latency | WebSocket |
| Mobile app in background | push notifications (APNs / FCM) |

**Interview tip:** do not default to WebSockets. Say why the use case needs bidirectional traffic, and if it only needs server push, propose SSE as simpler. Then explain how messages reach the right gateway.`,
        quiz: [
          { q: "A live sports score page only needs server-to-client updates. What is the simplest good fit?", options: ["WebSockets", "Server-Sent Events", "UDP multicast", "FTP"], answer: 1, explain: "SSE is a one-way server push over plain HTTP with built-in reconnection." },
          { q: "When scaling WebSockets across many servers, how does a message reach the right user?", options: ["Broadcast to every client", "Track which gateway holds each user and route via pub/sub to that gateway", "Store messages in cookies", "Use DNS"], answer: 1, explain: "A presence map plus pub/sub routes messages to the gateway that holds the user's socket." },
          { q: "What is the main downside of short polling?", options: ["Requires WebSocket support", "Wasted requests and latency up to the poll interval", "Cannot use HTTPS", "Bidirectional only"], answer: 1, explain: "Most polls return nothing, and new data waits until the next poll." },
        ],
      },
    ],
  },
  {
    slug: 'distributed-systems',
    title: 'Distributed Systems',
    description: 'CAP and PACELC, replication, consensus, partitioning and consistent hashing: the theory behind every HLD trade-off.',
    lessons: [
      {
        title: 'CAP, PACELC and consistency models',
        body: `## CAP

In the presence of a network **P**artition, a distributed data store must choose between **C**onsistency (every read sees the latest write or errors) and **A**vailability (every request gets a non-error response, possibly stale).

Partitions are not optional in real networks, so the real choice is **CP or AP during a partition**:

- **CP**: refuse writes or reads on the minority side to stay correct. Examples: ZooKeeper, etcd, HBase, a single-leader SQL database with synchronous replicas.
- **AP**: keep serving on both sides and reconcile later. Examples: Cassandra, DynamoDB (default settings), DNS.

## PACELC

CAP only describes partitions. PACELC adds: **E**lse (normal operation), choose between **L**atency and **C**onsistency. Even without failures, waiting for replicas to confirm a write costs latency.

| System | If partition | Else |
|---|---|---|
| Cassandra / DynamoDB | A | L |
| Spanner, etcd | C | C |
| MongoDB (majority) | C | C (tunable) |

## Consistency models, strongest to weakest

- **Linearizable**: behaves like a single copy; once a write completes, every later read sees it.
- **Sequential**: all nodes see operations in the same order, not necessarily real-time order.
- **Causal**: operations that are causally related are seen in order (a reply never appears before its question).
- **Read-your-writes**: a user always sees their own updates.
- **Eventual**: if writes stop, all replicas converge eventually.

## Example: choosing per feature

${F}
Feature              Model                  Why
------------------   --------------------   ----------------------------
Bank balance         linearizable / CP      double spend is unacceptable
Inventory decrement  strong on the row      overselling costs money
Like counts          eventual / AP          off-by-a-few is fine
Profile edits        read-your-writes       user must see own change
Chat messages        causal per thread      replies after questions
${F}

Real systems mix models: a payments table in PostgreSQL with synchronous replication, and a feed in Cassandra with eventual consistency.

## Quorums

With N replicas, writing to W and reading from R nodes such that **R + W > N** guarantees the read set overlaps the latest write. With N = 3, W = 2, R = 2 you tolerate one node down for both reads and writes. Lowering to W = 1, R = 1 is faster and more available but may return stale data.

**Interview tip:** never say "I will make it consistent and available". Pick per data type and say what the user experiences during a partition: "likes may be briefly stale, but payments return an error rather than double charge".`,
        quiz: [
          { q: "During a network partition, CAP says a system must choose between:", options: ["Latency and throughput", "Consistency and availability", "SQL and NoSQL", "Durability and isolation"], answer: 1, explain: "Partition tolerance is required in practice; the choice is consistency or availability during the partition." },
          { q: "With N=3 replicas, which quorum setting guarantees reads see the latest write?", options: ["W=1, R=1", "W=1, R=2", "W=2, R=2", "W=0, R=3"], answer: 2, explain: "R + W > N (2 + 2 > 3) ensures read and write sets overlap." },
          { q: "What does the 'ELC' part of PACELC add?", options: ["Encryption, logging, caching", "Else, choose Latency or Consistency during normal operation", "Eventual, linear, causal", "Elastic load control"], answer: 1, explain: "Even without partitions, stronger consistency costs latency." },
        ],
      },
      {
        title: 'Replication and consensus',
        body: `## Why replicate

Replication keeps copies of data on multiple nodes for **availability** (survive failures), **read scaling** (spread reads) and **latency** (copies near users).

## Single-leader (primary/replica)

${F}
            writes
 clients ----------> Leader ----replication log----> Replica 1
    |                                       |------> Replica 2
    +------ reads (may be stale) ----------> replicas
${F}

- All writes go to the leader, which streams its log to followers.
- **Synchronous** replication waits for a follower to confirm: no data loss on failover, higher latency.
- **Asynchronous** replication returns immediately: fast, but recent writes can be lost if the leader dies.
- Common compromise: one synchronous follower, the rest asynchronous (semi-synchronous).

**Replication lag** causes read-after-write surprises: a user updates their profile, the next read hits a lagging replica and shows old data. Fixes: read your own recent writes from the leader, or route by a "last write timestamp".

## Failover

When the leader dies, a follower is promoted. Hard parts:

- Detecting death reliably (timeouts can be wrong under load).
- **Split brain**: two nodes both believe they are leader and accept writes. Prevent with fencing tokens or a consensus system choosing the leader.
- Lost writes if the new leader was behind.

## Multi-leader and leaderless

- **Multi-leader**: each region has a leader accepting writes; conflicts must be resolved (last-write-wins, merge functions, CRDTs). Good for multi-region writes and offline clients.
- **Leaderless** (Dynamo-style, Cassandra): clients write to several replicas directly with quorums; read repair and anti-entropy fix divergence.

## Consensus

Consensus lets a group of nodes agree on a value (who is leader, the order of log entries) even when some fail. **Raft** and **Paxos** are the standard algorithms.

Raft in brief:

1. Nodes are followers, candidates or the leader; terms number each election.
2. A follower that hears no heartbeat becomes a candidate and requests votes; a majority makes it leader.
3. The leader appends entries to its log and replicates them; an entry is **committed** once a majority stores it.
4. A cluster of 2f + 1 nodes tolerates f failures: 3 nodes tolerate 1, 5 tolerate 2.

You rarely implement consensus; you use etcd, ZooKeeper or Consul for leader election, distributed locks, configuration and service discovery.

**Interview tip:** when you add read replicas, mention replication lag and how you handle read-your-writes. When you mention failover, mention split brain and that a consensus service or fencing token prevents it.`,
        quiz: [
          { q: "What is the main risk of asynchronous replication?", options: ["Writes are slower", "Recently acknowledged writes can be lost if the leader fails before replicating", "Reads are impossible", "It requires consensus"], answer: 1, explain: "The leader acknowledges before followers confirm, so a crash can lose those writes." },
          { q: "How many node failures can a 5-node Raft cluster tolerate while staying available?", options: ["1", "2", "3", "4"], answer: 1, explain: "Majority of 5 is 3, so up to 2 nodes can fail." },
          { q: "What is 'split brain'?", options: ["A cache split across regions", "Two nodes simultaneously acting as leader and accepting conflicting writes", "Sharding by user id", "A read replica falling behind"], answer: 1, explain: "Split brain causes divergent data; fencing tokens or consensus prevent it." },
        ],
      },
      {
        title: 'Partitioning and consistent hashing',
        body: `## Why partition

When data or write traffic exceeds one machine, split it into **partitions** (shards), each owned by a node. The key question is how to map a key to a partition.

## Range partitioning

Keys are split into contiguous ranges: A-F on node 1, G-M on node 2. Range scans are efficient, but sequential keys (timestamps, auto-increment ids) create **hot spots**: every new write lands on the last partition.

## Hash partitioning

partition = hash(key) mod N spreads keys evenly. Problem: when N changes from 4 to 5, almost every key moves to a different node, causing a massive reshuffle and cache miss storm.

## Consistent hashing

Place both nodes and keys on a ring of hash values. A key belongs to the first node clockwise from it.

${F}
                 0
           N1 *     * k1
         *               *
   k3  *                   * N2
        *                 *
          *     N3     * k2
                 *
   k1 -> N2,  k2 -> N3,  k3 -> N1
${F}

Adding a node only takes the keys between it and its predecessor: about 1/N of keys move instead of nearly all. Removing a node hands its keys to the next node clockwise.

## Virtual nodes

With few physical nodes the ring is uneven. Each physical node is placed at many points (say 100-200 virtual nodes). This evens out load, and when a node leaves its load spreads across many others rather than dumping on one neighbour. Heterogeneous hardware gets proportionally more virtual nodes.

${F}python
import bisect, hashlib

class Ring:
    def __init__(self, nodes, vnodes=100):
        self.ring = sorted(
            (self._h(f"{n}#{i}"), n) for n in nodes for i in range(vnodes))
        self.keys = [h for h, _ in self.ring]

    def _h(self, s):
        return int(hashlib.md5(s.encode()).hexdigest(), 16)

    def node_for(self, key):
        i = bisect.bisect(self.keys, self._h(key)) % len(self.keys)
        return self.ring[i][1]
${F}

Used by Cassandra, DynamoDB, Memcached client libraries and many load balancers.

## Choosing a partition key

- High cardinality and even distribution (user_id, not country).
- Matches the main query so it touches one partition ("all messages in chat 42" -> partition by chat_id).
- Watch for **celebrity keys**: one huge user can overload a partition. Mitigate by splitting the key (chat_id + bucket) or special-casing hot entities.

Cross-partition queries and transactions are expensive; design so the common path stays on one shard.

**Interview tip:** when you shard, state the partition key, why it spreads load, which query it serves, and what happens with a hot key. Then mention consistent hashing with virtual nodes for rebalancing.`,
        quiz: [
          { q: "Why is hash(key) mod N problematic when adding a node?", options: ["Hashing is slow", "Most keys map to a different node, causing massive data movement", "It only works for strings", "It requires consensus"], answer: 1, explain: "Changing N changes almost every key's modulo result." },
          { q: "What problem do virtual nodes solve in consistent hashing?", options: ["Encryption", "Uneven load distribution and uneven redistribution when nodes join or leave", "Network partitions", "Replication lag"], answer: 1, explain: "Many points per physical node smooth the distribution of key ranges." },
          { q: "Which is a poor partition key for a global user table?", options: ["user_id", "hash(email)", "country", "uuid"], answer: 2, explain: "Country has low cardinality and skew; a few countries would create hot partitions." },
        ],
      },
    ],
  },
  {
    slug: 'caching',
    title: 'Caching',
    description: 'Cache-aside, write-through and write-back, eviction and TTLs, invalidation, stampedes and CDNs.',
    lessons: [
      {
        title: 'Caching strategies',
        body: `## Why cache

A cache stores the results of expensive work (database queries, rendered pages, API calls) in fast storage, usually memory. Redis answers in well under a millisecond; a complex SQL query might take 50 ms. If 90 percent of requests hit the cache, the database sees a tenth of the load.

## Where caches live

${F}
Browser cache -> CDN edge -> API gateway cache -> app in-process cache -> Redis -> DB buffer pool
${F}

Each layer is closer to the user and cheaper per request, but harder to invalidate.

## Cache-aside (lazy loading)

The application manages the cache explicitly. This is the most common pattern.

${F}python
def get_user(user_id):
    key = f"user:{user_id}"
    cached = redis.get(key)
    if cached:
        return json.loads(cached)          # hit
    user = db.query_user(user_id)          # miss
    redis.set(key, json.dumps(user), ex=300)
    return user

def update_user(user_id, fields):
    db.update_user(user_id, fields)
    redis.delete(f"user:{user_id}")        # invalidate, do not update
${F}

- Only requested data is cached.
- A cache outage degrades to database reads instead of failing.
- First request after expiry is slow (cold miss).
- Delete on write rather than set: setting can race with a concurrent reader and leave stale data.

## Read-through

The cache library itself loads from the database on a miss. Same behaviour as cache-aside, but the logic lives in the cache layer.

## Write-through

Every write goes to the cache and the database synchronously. Reads are always warm and consistent, but writes are slower and you cache data that may never be read.

## Write-back (write-behind)

Writes go to the cache and are flushed to the database asynchronously in batches. Very fast writes and fewer DB operations, but data is lost if the cache node dies before flushing. Suitable for counters, view counts and metrics, not for orders or payments.

## Write-around

Writes go straight to the database; the cache is populated only on reads. Good when written data is rarely read soon after (logs, bulk imports).

## Summary

| Strategy | Read latency | Write latency | Risk |
|---|---|---|---|
| Cache-aside | miss on first read | normal | stale until TTL or delete |
| Write-through | always warm | slower | caches unused data |
| Write-back | warm | fastest | data loss on cache failure |
| Write-around | miss after write | normal | cold reads |

**Interview tip:** state what you cache, the key format, the TTL, and how writes invalidate it. "Cache-aside in Redis, key user:id, TTL 5 minutes, delete on update" is a complete answer in one breath.`,
        quiz: [
          { q: "In cache-aside, why delete the cache key on update instead of setting the new value?", options: ["Deleting is faster", "Setting can race with concurrent readers and leave stale data; delete forces a fresh load", "Redis cannot overwrite keys", "It saves memory"], answer: 1, explain: "Invalidate-on-write avoids ordering races between concurrent writes and cache fills." },
          { q: "Which strategy risks losing data if the cache node crashes?", options: ["Cache-aside", "Write-through", "Write-back", "Write-around"], answer: 2, explain: "Write-back acknowledges writes before they are persisted to the database." },
          { q: "A key benefit of cache-aside when the cache goes down:", options: ["All writes fail", "The application falls back to reading the database", "Data is lost", "Clients must retry forever"], answer: 1, explain: "The cache is optional in the read path; the app degrades to database reads." },
        ],
      },
      {
        title: 'Eviction, TTL and sizing',
        body: `## Memory is finite

A cache holds a fraction of the data. When it is full, something must be evicted. Pick a policy that keeps the items most likely to be requested again.

## Eviction policies

- **LRU (least recently used)**: evict the item not accessed for the longest time. A good default for most workloads. Implemented with a hash map plus a doubly linked list for O(1) get and put.
- **LFU (least frequently used)**: evict the item with the fewest accesses. Better when popularity is stable (top products), worse when popularity shifts quickly.
- **FIFO**: evict oldest inserted; simple but ignores usage.
- **Random**: surprisingly decent and cheap; Redis offers allkeys-random.

Redis implements approximate LRU and LFU by sampling, configured with maxmemory-policy (allkeys-lru, volatile-lru, allkeys-lfu and others).

## LRU in code

${F}python
from collections import OrderedDict

class LRUCache:
    def __init__(self, capacity):
        self.cap, self.data = capacity, OrderedDict()

    def get(self, key):
        if key not in self.data:
            return None
        self.data.move_to_end(key)
        return self.data[key]

    def put(self, key, value):
        self.data[key] = value
        self.data.move_to_end(key)
        if len(self.data) > self.cap:
            self.data.popitem(last=False)   # evict least recently used
${F}

This is a frequent LLD question in its own right; mention the hash map plus doubly linked list if asked to implement it without library help.

## TTL

A **time to live** expires an entry after a fixed time regardless of memory pressure. TTL bounds staleness: with a 60-second TTL, data is at most 60 seconds out of date even if an invalidation is missed.

Choosing a TTL:

| Data | Typical TTL |
|---|---|
| Static assets with hashed filenames | a year (immutable) |
| Product catalogue | minutes to hours |
| User session | sliding, 30 minutes |
| Stock price / inventory count | seconds, or do not cache |

Add **jitter** (TTL = 300 s plus or minus a random 30 s) so keys written together do not all expire together.

## Sizing with the working set

You do not need to cache everything, only the **hot working set**. Request popularity usually follows a power law: the top 20 percent of keys serve 80 percent of traffic.

Example: 10 million products at 2 KB each is 20 GB. Caching the hottest 20 percent is 4 GB, which fits on one Redis node, with replicas for availability.

## Hit ratio

Track hit ratio = hits / (hits + misses). A drop signals a too-small cache, poor keys, or a TTL that is too short. Also watch eviction rate and memory fragmentation.

**Interview tip:** back up your cache with a quick sizing estimate ("hot 20 percent of 20 GB is 4 GB, one node plus a replica"). Numbers make the design credible and show the cache will actually fit.`,
        quiz: [
          { q: "Which data structures give an O(1) LRU cache?", options: ["Array and binary search", "Hash map plus doubly linked list", "Heap only", "Two stacks"], answer: 1, explain: "The map finds nodes in O(1); the linked list reorders and evicts in O(1)." },
          { q: "Why add random jitter to TTLs?", options: ["To use less memory", "To avoid many keys expiring at the same instant and overloading the database", "Because Redis requires it", "To improve hit ratio to 100%"], answer: 1, explain: "Synchronized expiry causes a burst of misses; jitter spreads expirations out." },
          { q: "When is LFU better than LRU?", options: ["When popularity changes every minute", "When item popularity is stable over time", "When the cache is empty", "Never"], answer: 1, explain: "LFU keeps consistently popular items; LRU adapts better to shifting popularity." },
        ],
      },
      {
        title: 'Invalidation, stampedes and CDNs',
        body: `## The hard part

"There are only two hard things in computer science: cache invalidation and naming things." Once data is copied into a cache, every write to the source must eventually reach or evict the copy.

## Invalidation approaches

- **TTL only**: simplest; accept staleness up to the TTL.
- **Delete on write**: the writer deletes the cache key after committing the database write.
- **Event-driven**: the database change stream (CDC, for example Debezium on the Postgres WAL) publishes events, and a consumer evicts keys. Decouples writers from cache knowledge and catches writes from every service.
- **Versioned keys**: include a version in the key (product:42:v7); a write bumps the version and old entries simply age out.

A subtle race: reader misses, reads old value from DB, writer updates DB and deletes key, reader then sets the old value into the cache. Short TTLs bound the damage; some systems use a brief "do not fill" marker after delete.

## Cache stampede (thundering herd)

A very hot key expires; thousands of concurrent requests miss at once and all hit the database to recompute the same value.

${F}
t=0  key "home:feed" expires
t=1  3000 requests miss -> 3000 identical DB queries -> DB CPU 100% -> timeouts
${F}

Mitigations:

1. **Request coalescing / single flight**: only one request recomputes; others wait for its result.
2. **Lock with SETNX**: the first miss acquires lock:key in Redis with a short expiry and recomputes; others briefly serve stale or retry.
3. **Stale-while-revalidate**: keep serving the old value past its soft TTL while one background job refreshes it.
4. **Probabilistic early refresh**: each request has a small chance of refreshing before expiry, increasing as expiry approaches.
5. **TTL jitter** so related keys do not expire together.

## Other failure modes

- **Hot key**: one key gets so much traffic that one cache shard saturates. Replicate the key across shards (key#1..key#N) or add a small in-process cache in front.
- **Cache penetration**: requests for keys that do not exist always miss. Cache negative results briefly, or use a Bloom filter.
- **Cold start**: after a cache restart the database gets the full load. Warm critical keys before taking traffic.

## CDNs

A CDN caches content at edge locations close to users. Static assets (JS, CSS, images, video segments) are the obvious fit; with careful headers, public API responses can be cached too.

- Use content-hashed filenames (app.3f9a1c.js) with Cache-Control: max-age=31536000, immutable; deploying new code changes the name, so no invalidation is needed.
- For HTML or API responses use short max-age plus stale-while-revalidate.
- Never cache personalised responses publicly; use Cache-Control: private.

**Interview tip:** whenever you put a cache in front of a database, proactively say how you prevent a stampede on hot keys. It is one of the most common follow-up questions and answering it before it is asked scores well.`,
        quiz: [
          { q: "What is a cache stampede?", options: ["A cache with too many keys", "Many concurrent misses on a just-expired hot key all recomputing it against the database", "A CDN outage", "Writing to cache before the database"], answer: 1, explain: "Simultaneous misses on a hot key flood the backend with identical work." },
          { q: "Which technique prevents a stampede?", options: ["Increase TTL to zero", "Single-flight recomputation with a lock while others wait or serve stale", "Disable the cache", "Use FIFO eviction"], answer: 1, explain: "Only one request recomputes; others wait or get the stale value." },
          { q: "How are static JS bundles typically cached on a CDN without invalidation?", options: ["Short TTLs", "Content-hashed filenames with long immutable max-age", "Cache-Control: no-store", "Cookies"], answer: 1, explain: "A new build produces a new filename, so old cached files are simply never requested." },
        ],
      },
    ],
  },
  {
    slug: 'message-queues',
    title: 'Message Queues and Streaming',
    description: 'Queues versus pub/sub, delivery guarantees, idempotent consumers, Kafka partitions, ordering, back-pressure and dead-letter queues.',
    lessons: [
      {
        title: 'Queues versus pub/sub',
        body: `## Why put a queue in the middle

A message broker decouples producers from consumers in **time** (consumer can be down), **rate** (producer bursts are absorbed) and **knowledge** (producer does not know who consumes). It turns a synchronous call chain into asynchronous work.

${F}
Without queue:  API --sync--> EmailService (slow, flaky) --> user waits 2 s or gets 500

With queue:     API --publish--> [ queue ] --> Email workers (scale independently)
                 |
                 +--> 202 Accepted in 20 ms
${F}

## Point-to-point queue

Each message is delivered to **one** consumer in a group of competing workers. Adding workers increases throughput. Used for job processing: send email, resize image, generate invoice. Examples: RabbitMQ queues, AWS SQS.

## Publish/subscribe

Each message is delivered to **every subscriber**. An OrderPlaced event goes to inventory, email, analytics and fraud services, each with its own copy. Producers do not change when a new subscriber is added. Examples: Kafka topics with multiple consumer groups, SNS, Google Pub/Sub.

## Kafka's model combines both

A Kafka **topic** is split into **partitions**, each an append-only log. Each **consumer group** gets every message (pub/sub between groups), and within a group each partition is read by exactly one consumer (queue semantics within a group).

${F}
Topic "orders" (3 partitions)

 P0: [m0 m3 m6 ...]  --> group "email":     consumer A
 P1: [m1 m4 m7 ...]  --> group "email":     consumer B
 P2: [m2 m5 m8 ...]  --> group "email":     consumer B
                     --> group "analytics": consumer X reads all three
${F}

Messages are retained for a configured period (days) regardless of consumption, so consumers can **replay** from an earlier offset. RabbitMQ, by contrast, deletes messages once acknowledged.

## Kafka versus RabbitMQ

| | Kafka | RabbitMQ |
|---|---|---|
| Model | distributed log | broker with queues and exchanges |
| Throughput | very high (millions/s) | high (tens of thousands/s per node) |
| Ordering | per partition | per queue |
| Replay | yes, by offset | no, once acked it is gone |
| Routing | by topic and key | rich (direct, topic, fanout, headers) |
| Best for | event streams, CDC, analytics | task queues, complex routing, RPC |

## When not to use a queue

If the user needs the result immediately (search results, login), a queue adds latency and complexity. Queues are for work that can be done **after** responding, or for fan-out to many independent consumers.

**Interview tip:** when you add a queue, say what the API returns immediately (202 plus a job id), how the client learns the result (poll, webhook or push), and what happens to messages the consumer cannot process.`,
        quiz: [
          { q: "An OrderPlaced event must reach inventory, email and analytics services independently. Which model?", options: ["Point-to-point queue", "Publish/subscribe", "Synchronous RPC", "Shared database table"], answer: 1, explain: "Pub/sub delivers each event to every subscriber." },
          { q: "Within one Kafka consumer group, how many consumers read a given partition?", options: ["All of them", "Exactly one", "None", "Two for redundancy"], answer: 1, explain: "Each partition is assigned to one consumer in a group, giving queue semantics and per-partition order." },
          { q: "Which feature does Kafka have that classic RabbitMQ queues do not?", options: ["Acknowledgements", "Replaying messages from an earlier offset because the log is retained", "Routing keys", "Persistent messages"], answer: 1, explain: "Kafka retains the log for a period independent of consumption, enabling replay." },
        ],
      },
      {
        title: 'Delivery guarantees and idempotency',
        body: `## The three guarantees

- **At most once**: the message may be lost but is never redelivered. Ack before processing. Acceptable for metrics where a lost sample is fine.
- **At least once**: the message is never lost but may be processed more than once. Ack after processing; if the consumer crashes before acking, it is redelivered. This is the practical default.
- **Exactly once**: processed exactly one time. True end-to-end exactly-once is very hard; in practice it is **at-least-once delivery plus idempotent processing**.

## Why duplicates happen

${F}
consumer: receive msg 17
consumer: charge card  (success)
consumer: crash before ack
broker:   redeliver msg 17 to another consumer
consumer: charge card again   <-- double charge
${F}

Network timeouts on publish cause the same thing on the producer side: the producer retries, and the broker stores the message twice.

## Idempotent consumers

An operation is **idempotent** if applying it twice has the same effect as once. Make consumers idempotent:

1. **Idempotency key**: each message carries a unique id (event_id or a client-generated key). The consumer records processed ids and skips repeats.

${F}sql
-- in the same transaction as the side effect
INSERT INTO processed_events (event_id) VALUES ('evt-17');
-- unique constraint violation => already processed, skip
UPDATE accounts SET balance = balance - 500 WHERE id = 9;
COMMIT;
${F}

2. **Natural idempotency**: write absolute values rather than deltas (SET status = 'SHIPPED' instead of increment), or use upserts.
3. **Conditional writes**: UPDATE ... WHERE version = 7.

For external side effects (payment provider), pass the idempotency key to the provider; Stripe and most payment APIs accept one and return the original result on retries.

## Transactional outbox

How do you update the database **and** publish an event atomically? Writing to the DB and then publishing can fail in between, losing the event; publishing first can emit an event for a rolled-back write.

${F}
BEGIN;
  INSERT INTO orders (...);
  INSERT INTO outbox (event_type, payload) VALUES ('OrderPlaced', ...);
COMMIT;

relay process: read outbox rows -> publish to Kafka -> mark sent
${F}

The outbox row commits atomically with the business data; a relay (or CDC on the WAL) publishes it with at-least-once semantics, and consumers deduplicate.

## Kafka specifics

Kafka offers idempotent producers (deduplicate retries per partition) and transactions for read-process-write pipelines within Kafka. Once a side effect leaves Kafka (a database, an email), you still need idempotent consumers.

**Interview tip:** say "at-least-once with idempotent consumers keyed by event id" rather than claiming exactly-once. Interviewers know exactly-once end-to-end is a trap and reward the precise answer.`,
        quiz: [
          { q: "What is the practical way to achieve effectively exactly-once processing?", options: ["At-most-once delivery", "At-least-once delivery with idempotent consumers", "Disable retries", "Use UDP"], answer: 1, explain: "Redelivery is unavoidable; deduplication makes it harmless." },
          { q: "What problem does the transactional outbox pattern solve?", options: ["Slow queries", "Atomically committing a database change and the event announcing it", "Message ordering across partitions", "Consumer scaling"], answer: 1, explain: "The event is written in the same DB transaction, then relayed, so neither can happen without the other." },
          { q: "Which operation is naturally idempotent?", options: ["balance = balance - 100", "INSERT without a unique key", "SET status = 'SHIPPED' WHERE id = 7", "Sending an email"], answer: 2, explain: "Setting an absolute value has the same effect no matter how many times it runs." },
        ],
      },
      {
        title: 'Ordering, back-pressure and dead letters',
        body: `## Ordering

Global ordering across a high-throughput system is expensive and usually unnecessary. What you typically need is ordering **per entity**: all events for order 42 are processed in sequence.

In Kafka, messages with the same **key** go to the same partition, and a partition is consumed in order by one consumer:

${F}
producer.send("orders", key="order-42", value="Created")
producer.send("orders", key="order-42", value="Paid")
producer.send("orders", key="order-42", value="Shipped")
# all land in the same partition, consumed in order
${F}

Ordering breaks if you retry a failed message by re-publishing it to the end of the topic, or process a partition with a parallel thread pool without per-key sequencing. The number of partitions caps consumer parallelism within a group; choose enough partitions up front (repartitioning changes key placement).

## Back-pressure

Back-pressure is a mechanism for a slow consumer to signal producers to slow down, rather than being overwhelmed.

- With a durable queue, the queue itself absorbs bursts. The signal is **consumer lag**: how far behind the head of the log the consumer is.
- Bounded in-memory queues block or reject when full, pushing pressure upstream.
- At the edge, return 429 or 503 with Retry-After so clients back off.
- Autoscale consumers on lag (KEDA scales Kubernetes workers on Kafka lag or SQS depth).

${F}
lag = latest offset - committed offset

lag stable near 0    -> healthy
lag growing steadily -> consumers too slow: scale out, optimise, or shed load
${F}

## Retries

Transient failures (timeouts, 503) should be retried with **exponential backoff and jitter**: wait 1 s, 2 s, 4 s plus random noise, to avoid synchronised retry storms. Cap the attempts.

Do not block a partition forever on one bad message. Common approach: retry a few times inline, then move the message to a delayed **retry topic** (orders.retry.1m, orders.retry.10m), and finally to a DLQ.

## Dead-letter queues

A **poison message** fails every time: malformed payload, a bug, a reference to deleted data. Without a DLQ it blocks the partition or loops forever.

- After N attempts, publish it to a dead-letter queue with the error and attempt count.
- Alert on DLQ depth.
- Provide a tool to inspect, fix and replay DLQ messages once the bug is fixed.

## Putting it together

${F}
producer --key=orderId--> orders (12 partitions)
                              |
                      consumer group (<= 12 workers, autoscaled on lag)
                              |-- transient failure --> orders.retry (backoff)
                              |-- poison after 5 tries --> orders.dlq --> alert
${F}

**Interview tip:** for any queue in your design, cover three things in one sentence each: what the ordering key is, what metric triggers scaling (lag), and where poison messages go (DLQ with alerting).`,
        quiz: [
          { q: "How do you guarantee all events for one order are processed in order in Kafka?", options: ["Use one topic per order", "Use the order id as the message key so they land in the same partition", "Use a global lock", "Use many consumer groups"], answer: 1, explain: "Same key, same partition; a partition is consumed in order." },
          { q: "What is the clearest signal that consumers cannot keep up?", options: ["Producer CPU", "Steadily growing consumer lag", "Number of topics", "Broker disk is empty"], answer: 1, explain: "Lag is the gap between the latest offset and the committed offset." },
          { q: "What should happen to a message that fails processing every time?", options: ["Retry forever", "Drop silently", "Move it to a dead-letter queue after N attempts and alert", "Restart the broker"], answer: 2, explain: "A DLQ isolates poison messages so the rest of the stream continues." },
        ],
      },
    ],
  },
  {
    slug: 'microservices',
    title: 'Microservices',
    description: 'Service boundaries, sync versus async communication, sagas, API gateways and resilience patterns.',
    lessons: [
      {
        title: 'Service boundaries',
        body: `## Monolith first is not a dirty word

A monolith is one deployable unit. It is simpler to build, test, deploy and debug. Microservices buy **independent deployment and scaling per team** at the cost of distributed-systems complexity: network failures, partial outages, eventual consistency, observability. Move to services when team size and deployment friction justify it.

## Drawing boundaries

Good boundaries follow **business capabilities** (bounded contexts in Domain-Driven Design), not technical layers.

${F}
Bad (technical layers)          Good (business capabilities)
-----------------------         ----------------------------
UI service                      Catalog service
Business-logic service          Ordering service
Database service                Payments service
                                Shipping service
                                Notification service
${F}

Signs of a good boundary:

- The service can be changed and deployed without coordinating with other teams.
- Most requests are served using its own data.
- Its API is small and stable relative to its internals.

## Database per service

Each service owns its data; others access it only through the service's API or events. A **shared database** across services is the most common anti-pattern:

- A schema change in one team breaks another's queries.
- You cannot scale or choose storage per service.
- Hidden coupling defeats independent deployment.

When a service needs another's data, it either calls its API, or subscribes to its events and keeps a local read-only projection (for example Shipping keeps a copy of the delivery address from OrderPlaced).

## The distributed monolith

If every request synchronously calls five services in a chain, and deploying one requires deploying the others, you have the costs of microservices with none of the benefits. Symptoms:

- Chatty synchronous call graphs.
- Shared libraries containing domain models that must be upgraded in lockstep.
- One team cannot release without others.

## Sizing

"Micro" is about scope, not lines of code. A service should be owned by one team (Amazon's "two-pizza team"). Too fine-grained services (a service per table) create network calls where function calls would do.

## Supporting infrastructure

- **API gateway**: one entry point for clients: routing, authentication, rate limiting, request aggregation.
- **Service discovery**: services find each other (Consul, Kubernetes DNS).
- **Observability**: distributed tracing (trace id propagated across calls), centralised logs, per-service metrics.
- **CI/CD per service**, with contract tests between consumers and providers.

**Interview tip:** when you split a system into services, justify each boundary with the data it owns and the team that owns it, and explicitly state that services do not share databases.`,
        quiz: [
          { q: "Which is the strongest basis for a microservice boundary?", options: ["Technical layer (UI, logic, DB)", "A business capability that owns its data", "One service per database table", "Programming language"], answer: 1, explain: "Capability-aligned services can change and deploy independently." },
          { q: "Why is a shared database across microservices an anti-pattern?", options: ["Databases are expensive", "It creates hidden coupling: schema changes break other services and prevents independent scaling", "It is always slower", "It prevents caching"], answer: 1, explain: "Shared schemas couple deployments and ownership." },
          { q: "What characterises a 'distributed monolith'?", options: ["One codebase", "Services that must be deployed together and call each other synchronously in long chains", "Use of Kafka", "Multiple regions"], answer: 1, explain: "It has microservice costs without independent deployability." },
        ],
      },
      {
        title: 'Communication and sagas',
        body: `## Synchronous calls

REST or gRPC: the caller waits for a response.

- Simple mental model, immediate results.
- **Temporal coupling**: if the callee is down or slow, the caller is too.
- Availability multiplies: five services each at 99.9 percent in a chain give about 99.5 percent overall.

Use sync calls for queries where the user needs the answer now (get price, check stock).

## Asynchronous events

The service publishes an event (OrderPlaced) and moves on; interested services react.

- Loose coupling: publishers do not know subscribers.
- Resilience: a consumer can be down and catch up later.
- Eventual consistency and harder debugging; you need correlation ids and tracing.

Use async for side effects and workflows that do not need to complete within the request: notifications, analytics, fulfilment.

## Distributed transactions: why not 2PC

Two-phase commit coordinates a transaction across databases, but it blocks if the coordinator fails, holds locks across network calls, and is poorly supported by modern stores and brokers. Microservices typically use **sagas** instead.

## Sagas

A saga is a sequence of local transactions, each in one service. If a step fails, previously completed steps are undone by **compensating actions**.

${F}
Order saga
 1. Order service:     create order (PENDING)
 2. Payment service:   charge card            -- fails? -> cancel order
 3. Inventory service: reserve items          -- fails? -> refund payment, cancel order
 4. Shipping service:  schedule shipment      -- fails? -> release items, refund, cancel
 5. Order service:     mark order CONFIRMED
${F}

Two styles:

- **Choreography**: each service listens for events and emits the next (PaymentCompleted triggers inventory). No central coordinator; can become hard to follow as steps grow.
- **Orchestration**: a saga orchestrator (or workflow engine like Temporal or AWS Step Functions) tells each service what to do and tracks state. Easier to reason about, monitor and change.

## Compensations are not rollbacks

A refund is a new business action, not an undo. The customer may have seen a charge; an email may have gone out. Design compensations explicitly, make every step and compensation idempotent, and make the saga state durable so it resumes after crashes.

## Semantic locks

Between steps, data is in an intermediate state (order PENDING, stock RESERVED). Other operations must respect it: do not ship a PENDING order, release reservations that expire.

**Interview tip:** whenever a flow spans services (book, pay, confirm), name the saga, list each step's compensation, and say whether you orchestrate or choreograph. Mention idempotency for every step.`,
        quiz: [
          { q: "Five services in a synchronous chain each have 99.9% availability. Approximate end-to-end availability?", options: ["99.9%", "99.5%", "95%", "99.99%"], answer: 1, explain: "0.999 to the fifth power is about 0.995." },
          { q: "In a saga, how is a completed step undone when a later step fails?", options: ["Database rollback across services", "A compensating action such as a refund", "Two-phase commit", "It cannot be undone"], answer: 1, explain: "Sagas use explicit compensating transactions instead of distributed rollback." },
          { q: "What is a key advantage of saga orchestration over choreography?", options: ["No central component", "Workflow state and logic live in one place, easier to monitor and change", "No need for idempotency", "Faster network calls"], answer: 1, explain: "An orchestrator centralises the sequence and status of the saga." },
        ],
      },
      {
        title: 'Resilience patterns',
        body: `## Failure is normal

In a system of dozens of services, something is always slow or failing. Resilience patterns stop one failing dependency from taking everything down (**cascading failure**).

## Timeouts

Every network call needs a timeout. Without one, a slow dependency ties up threads or connections until the caller itself runs out and fails. Set timeouts from the callee's latency profile (for example a little above its p99), and make sure the overall request budget is larger than the sum of downstream timeouts, or propagate a deadline.

## Retries with backoff and jitter

Retry only **idempotent** or idempotency-keyed operations, only on transient errors (timeouts, 503), with exponential backoff and random jitter, and a small cap. Unbounded retries amplify an outage: if every layer retries 3 times, a 4-layer chain can multiply load by 81.

Use a **retry budget**: retries may be at most, say, 10 percent of requests.

## Circuit breaker

${F}
        failures > threshold
 CLOSED --------------------> OPEN  (fail fast, no calls)
   ^                            |
   |  probe succeeds            | after cool-down
   +------ HALF-OPEN <----------+
            (allow a few trial calls)
${F}

When the error rate to a dependency crosses a threshold, the breaker opens and calls fail immediately (or use a fallback) instead of waiting for timeouts. After a cool-down, a few trial requests test recovery. This protects the caller's resources and gives the failing service room to recover.

## Bulkheads

Isolate resources per dependency so one cannot exhaust all of them: separate thread pools or connection pools for payments and recommendations. If recommendations hang, payments still have threads.

## Fallbacks and graceful degradation

Decide what the user sees when a dependency fails:

- Recommendations down: show bestsellers from a cache.
- Reviews down: hide the reviews section.
- Payments down: queue the order and confirm later, or show a clear error. Never fake success.

## Load shedding and rate limiting

When overloaded, reject excess work early (429 or 503) rather than accepting everything and timing out on all of it. Prioritise critical traffic (checkout over browsing).

## Health checks

- **Liveness**: is the process alive? Restart if not.
- **Readiness**: can it serve traffic now (connections warm, dependencies reachable)? Remove from the load balancer if not.

Do not make liveness depend on downstream services; a database blip would restart every pod at once.

**Interview tip:** for each synchronous dependency on your diagram, say its timeout, whether you retry, and what the fallback is. Adding "circuit breaker plus bulkhead on the payment client" shows production experience.`,
        quiz: [
          { q: "What does an open circuit breaker do?", options: ["Retries calls faster", "Fails calls immediately or uses a fallback without calling the failing dependency", "Opens more connections", "Disables logging"], answer: 1, explain: "Failing fast protects the caller's resources and lets the dependency recover." },
          { q: "Why can unbounded retries at every layer be dangerous?", options: ["They use too much disk", "They multiply load on an already failing service, deepening the outage", "They break TLS", "They reduce latency"], answer: 1, explain: "Retry amplification can turn a partial outage into a total one." },
          { q: "What does the bulkhead pattern isolate?", options: ["Database tables", "Resources such as thread or connection pools per dependency", "Log files", "Git branches"], answer: 1, explain: "Separate pools stop one slow dependency from exhausting resources used by others." },
        ],
      },
    ],
  },
  {
    slug: 'scalability',
    title: 'Scalability',
    description: 'Vertical versus horizontal scaling, stateless services, read replicas, sharding, and rate limiting.',
    lessons: [
      {
        title: 'Vertical, horizontal and stateless',
        body: `## Two ways to scale

- **Vertical scaling** (scale up): a bigger machine with more CPU, RAM and faster disks. No code changes and no distributed complexity, but there is a hardware ceiling, cost grows non-linearly, and it remains a single point of failure.
- **Horizontal scaling** (scale out): more machines behind a load balancer. Near-linear capacity and redundancy, but requires the application to be designed for it.

Start vertical where it is cheap (a single large Postgres instance goes a long way), and design the stateless tiers for horizontal scale from day one.

## Statelessness

A server is stateless if any instance can handle any request because no request depends on data held in a particular server's memory or disk.

${F}
Stateful (breaks on scale-out)      Stateless
------------------------------      ----------------------------------
session in server memory            session in Redis or a signed JWT
uploaded file on local disk         file in object storage (S3)
in-memory rate limit counters       counters in Redis
cron job on "server 1"              scheduler with leader election / queue
${F}

Stateless app servers can be added, removed and replaced freely; autoscaling and rolling deploys become trivial.

## Where state goes

State does not disappear; it moves into purpose-built systems that are designed to be replicated: databases, caches, object storage, queues. Your scaling problem then becomes scaling those stores, which the next lesson covers.

## Autoscaling

Scale the stateless tier on a metric that tracks load:

- CPU utilisation (target 50-70 percent leaves headroom for spikes).
- Request rate per instance or p95 latency.
- Queue depth or consumer lag for workers.

Account for warm-up time: new instances take time to boot and fill caches. Use scheduled scaling for predictable peaks (sales events) and keep a minimum fleet across availability zones.

## Identifying the bottleneck

Scaling is about removing the current bottleneck, then finding the next one.

${F}
1,000 rps    single server + database          -> fine
10,000 rps   app CPU saturates                 -> add LB + stateless app servers
50,000 rps   database read load saturates      -> cache + read replicas
200,000 rps  database writes saturate          -> shard, or async writes via queue
global       latency for distant users         -> CDN + multi-region
${F}

Amdahl's law applies: the part of the system you cannot parallelise (a single writer, a global lock) limits total speedup.

## Measure

Use percentiles, not averages: p50 shows the typical user, p99 shows the unlucky ones, and at scale the unlucky ones are many people. Load-test to find the knee of the latency curve before production does.

**Interview tip:** narrate scaling as a sequence of bottlenecks: "at 10x the app tier saturates, so stateless servers behind an LB; at 50x reads hit the DB, so cache and replicas". It shows you scale in response to load, not by reflex.`,
        quiz: [
          { q: "Why must app servers be stateless to scale horizontally?", options: ["Stateless code is faster", "Any instance can serve any request, so instances can be added, removed or replaced freely", "Stateless servers need no database", "Load balancers require it by law"], answer: 1, explain: "Without local state, routing and autoscaling do not need affinity." },
          { q: "Where should user-uploaded files live in a horizontally scaled web tier?", options: ["Local disk of the receiving server", "Object storage such as S3", "In the load balancer", "In environment variables"], answer: 1, explain: "Shared object storage is accessible from every instance and durable." },
          { q: "Why use p99 latency rather than average?", options: ["Averages are hard to compute", "Averages hide tail latency that many users experience at scale", "p99 is always lower", "Monitoring tools only show p99"], answer: 1, explain: "Tail latency matters because at high volume a 1% slow path affects many requests." },
        ],
      },
      {
        title: 'Scaling the database',
        body: `## Order of operations

Databases are usually the hardest part to scale. Apply cheaper techniques first:

1. **Optimise**: indexes, fix N+1 queries, connection pooling (PgBouncer).
2. **Cache** hot reads (Redis, CDN).
3. **Read replicas** for read-heavy load.
4. **Vertical scaling** of the primary.
5. **Partition / shard** when writes or data size exceed one node.

## Read replicas

${F}
             writes
 app ------------------> primary
  |                         | async replication
  |  reads                  v
  +--------------> replica-1, replica-2, replica-3
${F}

Most applications read far more than they write (often 10:1 or more), so replicas multiply read capacity. Trade-offs:

- Replication lag: reads may be slightly stale. Route read-after-write reads to the primary, or use session consistency.
- Writes do not scale; every replica replays every write.
- Failover: promote a replica if the primary dies; use synchronous or semi-synchronous replication if losing recent writes is unacceptable.

## Connection limits

Each Postgres connection is a process using memory; a few hundred is typical. With 200 app pods each holding 20 connections you have 4000, far beyond what the database handles. Use a pooler in transaction mode between app and database.

## Sharding

Split the data across multiple primaries by a **shard key**.

${F}
shard = hash(user_id) mod 16   (better: consistent hashing or a lookup directory)

user 42  -> shard 10 -> db-10
user 99  -> shard 3  -> db-3
${F}

Strategies:

- **Hash-based**: even distribution, range queries need scatter-gather.
- **Range-based**: good for time-series or alphabetical scans, risks hot spots.
- **Directory-based**: a lookup service maps keys to shards; flexible rebalancing at the cost of an extra component.
- **Geo-based**: shard by region for data residency and latency.

## What sharding costs

- Cross-shard joins and transactions become application problems; design so the common path stays on one shard.
- Global unique ids need a generator (Snowflake-style: timestamp + machine id + sequence) instead of auto-increment.
- Rebalancing when adding shards must move data online.
- Operational overhead: backups, schema migrations and monitoring for every shard.

Managed distributed SQL (Spanner, CockroachDB, Vitess for MySQL, Citus for Postgres) automates much of this.

## CQRS

Command Query Responsibility Segregation separates the write model from read models. Writes go to a normalised primary; events update denormalised read stores optimised per query (Elasticsearch for search, Redis for leaderboards). Reads scale independently and can use the best store for each view.

**Interview tip:** before proposing sharding, estimate the write rate and data size to show you need it. Then name the shard key, the query it serves, and how you generate ids. Unjustified sharding is a red flag.`,
        quiz: [
          { q: "Read replicas primarily help with:", options: ["Write throughput", "Read throughput", "Schema migrations", "Cross-shard joins"], answer: 1, explain: "Every replica applies all writes, so replicas only scale reads." },
          { q: "Why can't sharded systems simply use auto-increment ids?", options: ["Auto-increment is slow", "Each shard would generate colliding ids; a global id scheme like Snowflake is needed", "SQL forbids it", "Ids must be strings"], answer: 1, explain: "Independent shards would issue the same numbers without coordination." },
          { q: "What is the main purpose of a connection pooler like PgBouncer?", options: ["Encrypt traffic", "Multiplex many client connections onto a limited number of database connections", "Shard data", "Cache query results"], answer: 1, explain: "Databases support limited connections; poolers share them across many clients." },
        ],
      },
      {
        title: 'Rate limiting and back-pressure',
        body: `## Why rate limit

Rate limiting protects services from abuse, accidental client loops and traffic spikes, and enforces fair usage between tenants. It is usually applied at the API gateway, keyed by user id, API key or IP.

## Algorithms

**Fixed window**: count requests per key per minute window. Simple, but allows bursts at boundaries (100 at 12:00:59 plus 100 at 12:01:00).

**Sliding window log**: store each request timestamp and count those within the last 60 s. Exact but memory-heavy.

**Sliding window counter**: weight the previous window's count by overlap: estimate = current + previous * (1 - elapsed fraction). Accurate and cheap.

**Token bucket**: a bucket holds up to B tokens and refills at R tokens per second; each request takes one. Allows bursts up to B and sustained rate R. The most common choice.

**Leaky bucket**: requests enter a queue that drains at a fixed rate; smooths traffic into a constant output.

${F}python
import time

class TokenBucket:
    def __init__(self, rate, capacity):
        self.rate, self.capacity = rate, capacity
        self.tokens, self.last = capacity, time.monotonic()

    def allow(self):
        now = time.monotonic()
        self.tokens = min(self.capacity, self.tokens + (now - self.last) * self.rate)
        self.last = now
        if self.tokens >= 1:
            self.tokens -= 1
            return True
        return False
${F}

## Distributed rate limiting

With many gateway instances, counters must be shared. Store them in Redis and update atomically with a Lua script or INCR plus EXPIRE so two instances do not both allow the last token. For very high volume, keep approximate local counters and sync periodically, accepting slight overshoot.

${F}
client -> gateway-1 --+
client -> gateway-2 --+--> Redis (bucket:user:42)
client -> gateway-3 --+
${F}

Respond with **429 Too Many Requests** and headers like Retry-After and X-RateLimit-Remaining so well-behaved clients back off.

## Back-pressure

Rate limiting enforces a policy at the edge; back-pressure propagates "slow down" through the system when a downstream component is saturated:

- Bounded queues and thread pools that reject when full instead of growing without bound (an unbounded queue just converts overload into memory exhaustion and huge latency).
- Consumers pulling at their own pace (Kafka) instead of being pushed to.
- Load shedding by priority: drop analytics events before checkout requests.
- TCP flow control and HTTP/2 stream windows do this at the transport level.

## Fail open or closed

If Redis is down, should the limiter allow everything (fail open) or deny everything (fail closed)? For abuse protection on a public API, failing open with a local fallback limit is common; for expensive or costly operations (SMS sending, payments), fail closed.

**Interview tip:** name the algorithm (token bucket), the key (per user or API key), where counters live (Redis with atomic ops), the response (429 with Retry-After), and the failure mode if the store is down. That is a complete rate-limiter answer.`,
        quiz: [
          { q: "Which algorithm allows short bursts up to a capacity while enforcing an average rate?", options: ["Fixed window", "Token bucket", "Round robin", "FIFO queue"], answer: 1, explain: "Tokens accumulate up to capacity, permitting bursts, and refill at the steady rate." },
          { q: "What is the main flaw of a fixed-window counter?", options: ["Uses too much memory", "Allows up to double the limit in a burst around window boundaries", "Cannot be distributed", "Requires a database"], answer: 1, explain: "Requests at the end of one window and start of the next both count against separate windows." },
          { q: "Why prefer bounded queues for back-pressure?", options: ["They are faster", "An unbounded queue turns overload into unbounded latency and memory exhaustion", "Bounded queues never drop data", "They need no monitoring"], answer: 1, explain: "Rejecting early signals overload; unbounded queues hide it until the system collapses." },
        ],
      },
    ],
  },
  {
    slug: 'system-design-fundamentals',
    title: 'System Design Interview Fundamentals',
    description: 'A repeatable interview framework, back-of-the-envelope estimation, API design and how to discuss trade-offs.',
    lessons: [
      {
        title: 'A framework for the interview',
        body: `## Why a framework

A system design interview is 45-60 minutes on an open-ended prompt like "design a URL shortener". Without structure, candidates jump into databases and run out of time without covering requirements or scale. A consistent framework keeps you on track and makes your reasoning visible.

## The steps and a time budget

${F}
 1. Requirements        (5-8 min)   functional + non-functional, scope
 2. Estimation          (3-5 min)   QPS, storage, bandwidth
 3. API + data model    (5-8 min)   endpoints, entities, keys
 4. High-level design   (10-15 min) boxes and arrows for core flows
 5. Deep dives          (10-15 min) the 2-3 hardest parts
 6. Wrap-up             (3-5 min)   bottlenecks, failures, trade-offs
${F}

## 1. Requirements

Ask clarifying questions; do not assume.

- **Functional**: what must the system do? For a URL shortener: create short link, redirect, optional custom alias and expiry, maybe analytics.
- **Non-functional**: scale (100M new URLs per month?), latency (redirect under 50 ms), availability (99.99 percent), consistency needs, durability.
- **Out of scope**: say explicitly what you will not cover (user accounts, admin UI).

Write them on the board. You will refer back to them to justify every decision.

## 2. Estimation

Rough numbers determine the architecture: 10 writes per second and 10,000 writes per second are different systems. Next lesson covers this.

## 3. API and data model

Define the core endpoints and the main entities with their keys. This forces precision about what clients send and receive.

## 4. High-level design

Draw the request path end to end for the main use cases: client, CDN, load balancer, services, cache, database, queue, workers. Keep it simple first; make it work, then make it scale.

## 5. Deep dives

Pick the parts that are hardest or most interesting for this problem, or ask the interviewer which they prefer. For a URL shortener: id generation without collisions, the redirect read path and caching, hot links. For a chat app: message delivery and ordering, presence, offline sync.

## 6. Wrap-up

Identify bottlenecks and single points of failure, discuss monitoring and alerts, and mention what you would do with more time.

## Communication

- Think out loud; the interviewer grades your reasoning, not just the final diagram.
- Check in: "Does this level of detail work, or should I go deeper on storage?"
- When you make a choice, state the alternative and why you did not choose it.

**Interview tip:** write the functional and non-functional requirements in a corner of the whiteboard and keep them visible. At the end, walk back through the list and point to where each one is satisfied.`,
        quiz: [
          { q: "What should you do first in a system design interview?", options: ["Choose the database", "Clarify functional and non-functional requirements and scope", "Draw microservices", "Write code"], answer: 1, explain: "Requirements drive every later decision; skipping them leads to designing the wrong system." },
          { q: "Which is a non-functional requirement?", options: ["Users can create a short URL", "Redirects must complete in under 50 ms at p99", "Users can set a custom alias", "Links can expire"], answer: 1, explain: "Latency, availability, scale and durability are non-functional qualities." },
          { q: "How should you choose deep-dive topics?", options: ["Always the database", "The hardest or most problem-specific parts, ideally confirmed with the interviewer", "Whatever you know best regardless of problem", "Skip deep dives"], answer: 1, explain: "Deep dives should demonstrate depth where the problem is actually hard." },
        ],
      },
      {
        title: 'Back-of-the-envelope estimation',
        body: `## Why estimate

Estimates decide architecture: whether one database suffices, whether you need sharding, how big the cache must be, and how much bandwidth the CDN serves. You need order-of-magnitude accuracy, not precision.

## Numbers to memorise

${F}
Seconds per day        ~ 86,400  ~ 10^5 (round to 100k)
1 million / day        ~ 12 per second
1 billion / day        ~ 12,000 per second

L1 cache reference     ~ 1 ns
Main memory reference  ~ 100 ns
SSD random read        ~ 100 us
Round trip in a DC     ~ 0.5 ms
Disk seek (HDD)        ~ 10 ms
Cross-continent RTT    ~ 100-150 ms

1 KB = 10^3 B, 1 MB = 10^6, 1 GB = 10^9, 1 TB = 10^12, 1 PB = 10^15
${F}

Throughput rules of thumb: a single app server handles hundreds to a few thousand simple requests per second; a well-tuned Postgres node handles a few thousand to tens of thousands of simple queries per second; Redis handles around 100,000 operations per second per node.

## Worked example: URL shortener

Assumptions (state them out loud):

- 100 million new URLs per month.
- Read:write ratio 100:1.
- Keep links 5 years; each record is about 500 bytes.

Traffic:

${F}
writes/s = 100M / (30 * 86,400) ~ 100M / 2.6M ~ 40 per second
reads/s  = 40 * 100 = 4,000 per second    (peak maybe 2-3x: ~10,000/s)
${F}

Storage:

${F}
records = 100M * 12 * 5 = 6 billion
size    = 6B * 500 B = 3 TB
${F}

Cache: if 20 percent of URLs get 80 percent of traffic and we cache one day of hot reads, roughly 4,000/s * 86,400 * 0.2 * 500 B ~ 35 GB, which fits in a small Redis cluster.

Id space: with base62 characters, 7 characters give 62^7, about 3.5 trillion, far more than 6 billion. Six characters (about 57 billion) would also do.

Conclusions: writes are tiny (one primary handles them), reads are cacheable, storage fits a few nodes or a key-value store. The design should focus on fast cached redirects and collision-free id generation, not on write sharding.

## Tips

- Round aggressively: 86,400 becomes 100,000; 2.6M seconds per month becomes about 2.5M.
- Always compute **peak**, not just average (2-10x depending on the product).
- Keep units next to every number.
- Translate numbers into decisions; an estimate that does not change the design was not worth the time.

**Interview tip:** finish each estimate with a sentence beginning "which means...": "4,000 reads per second, which means a cache in front of the database is enough and we do not need to shard reads".`,
        quiz: [
          { q: "Roughly how many requests per second is 1 million requests per day?", options: ["~1", "~12", "~1,000", "~100,000"], answer: 1, explain: "1,000,000 / 86,400 is about 11.6." },
          { q: "Which is fastest?", options: ["SSD random read", "Main memory reference", "Round trip within a data centre", "HDD seek"], answer: 1, explain: "Memory is about 100 ns versus about 100 us for SSD and 0.5 ms for a DC round trip." },
          { q: "How many distinct 7-character base62 codes exist, approximately?", options: ["62 thousand", "3.5 million", "3.5 trillion", "62 billion"], answer: 2, explain: "62^7 is about 3.5 x 10^12." },
        ],
      },
      {
        title: 'API design and trade-offs',
        body: `## Designing the API

Define the API before the architecture: it pins down what the system does. For each endpoint give the method, path, key parameters and response.

${F}
POST   /v1/urls                 { longUrl, customAlias?, expiresAt? }  -> 201 { shortCode }
GET    /{shortCode}                                                    -> 301/302 Location: longUrl
GET    /v1/urls/{shortCode}/stats                                      -> 200 { clicks, byDay[] }
DELETE /v1/urls/{shortCode}                                            -> 204
${F}

## REST conventions that interviewers notice

- Nouns for resources, HTTP methods for actions: POST /orders, not POST /createOrder.
- Version the API (/v1) so you can evolve it.
- Use correct status codes: 201 on create, 404 when missing, 409 on conflict (alias taken), 429 when rate limited.
- **Pagination** for lists: cursor-based (?cursor=abc&limit=20) is stable under inserts and efficient on large tables; offset pagination gets slow and skips or duplicates items when data changes.
- **Idempotency keys** on POSTs that create side effects (payments, orders): the client sends Idempotency-Key, the server stores the result and returns it on retries.
- Authentication via a bearer token at the gateway; never put secrets in query strings.

## REST, GraphQL or gRPC

| | REST | GraphQL | gRPC |
|---|---|---|---|
| Best for | public APIs, caching | flexible client-driven queries | internal service calls |
| Caching | easy via HTTP | harder | custom |
| Payload | JSON | JSON, exactly the requested fields | binary protobuf |
| Streaming | SSE / WebSocket | subscriptions | native bidirectional |

## Discussing trade-offs

Every design choice has a cost. Strong candidates make the cost explicit:

${F}
Decision                         Gain                        Cost
-------------------------------  --------------------------  ------------------------------
301 permanent redirect           browsers cache, less load   lose per-click analytics
302 temporary redirect           every click is counted      more traffic to our servers
Pre-generated id ranges          no collisions, fast         id-range service to operate
Hash of long URL                 stateless, dedupes          collisions need handling
Eventual consistency on stats    high write throughput       dashboards lag a few seconds
${F}

A good trade-off statement has three parts: the choice, what it buys, what it costs, ideally tied back to a requirement. "I will use 302 because analytics is a stated requirement, accepting extra redirect traffic, which the cache absorbs."

## Common trade-off axes

- Consistency versus availability and latency.
- Latency versus throughput (batching).
- Read performance versus write performance (denormalisation, indexes).
- Simplicity versus flexibility (monolith versus services).
- Cost versus performance (bigger cache, more replicas).
- Build versus buy (managed service versus self-hosted).

**Interview tip:** never present a choice as free. For each major component, say one sentence on the alternative you rejected and why. Interviewers score trade-off discussion as heavily as the design itself.`,
        quiz: [
          { q: "Why is cursor-based pagination generally preferred over offset pagination for large, changing lists?", options: ["It needs no index", "It stays efficient and does not skip or duplicate items when rows are inserted", "It returns more rows", "Browsers require it"], answer: 1, explain: "Offsets scan and discard rows and shift when data changes; cursors seek directly." },
          { q: "What is the trade-off of using a 301 redirect in a URL shortener?", options: ["It cannot be cached", "Browsers cache it, so later clicks bypass the service and analytics are lost", "It is slower than 302", "It breaks HTTPS"], answer: 1, explain: "Permanent redirects are cached by clients, reducing load but hiding repeat clicks." },
          { q: "Which status code fits a request to create an alias that already exists?", options: ["200", "201", "409", "500"], answer: 2, explain: "409 Conflict indicates the request conflicts with current resource state." },
        ],
      },
    ],
  },
];
