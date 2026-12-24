import type { LessonMeta } from '../types';

// Course-chapter metadata for each learning-path lesson, matched by [path, lesson index].
export const lessonMeta: LessonMeta[] = [
  // ---------- oop ----------
  {
    path: 'oop', lesson: 0, slug: 'classes-and-encapsulation', level: 'L1',
    subtitle: 'How objects guard their own invariants instead of exposing raw fields.',
    diagram: {
      nodes: [
        { id: 'caller', label: 'CheckoutService\n+ pay(price)', kind: 'class' },
        { id: 'acct', label: 'Account\n- balance: int\n+ deposit(x)\n+ withdraw(x)\n+ balance(): int', kind: 'class' },
        { id: 'err', label: 'InsufficientFunds\n- needed: int', kind: 'class' },
        { id: 'premium', label: 'PremiumAccount\n- overdraft: int\n+ withdraw(x)', kind: 'class' },
      ],
      edges: [
        { from: 'caller', to: 'acct', label: 'tells withdraw()' },
        { from: 'acct', to: 'err', label: 'raises' },
        { from: 'premium', to: 'acct', label: 'extends' },
      ],
    },
    practice: ['atm', 'library-management'],
  },
  {
    path: 'oop', lesson: 1, slug: 'inheritance-vs-composition', level: 'L1',
    subtitle: 'Why has-a wrappers beat deep class trees when features combine freely.',
    diagram: {
      nodes: [
        { id: 'client', label: 'AlertService\n- notifier: Notifier\n+ alert(to, msg)', kind: 'class' },
        { id: 'notifier', label: 'Notifier\n+ send(to, msg)', kind: 'interface' },
        { id: 'retry', label: 'Retrying\n- inner: Notifier\n- attempts: int\n+ send(to, msg)', kind: 'class' },
        { id: 'logged', label: 'Logged\n- inner: Notifier\n+ send(to, msg)', kind: 'class' },
        { id: 'email', label: 'EmailChannel\n+ send(to, msg)', kind: 'class' },
        { id: 'sms', label: 'SmsChannel\n+ send(to, msg)', kind: 'class' },
      ],
      edges: [
        { from: 'client', to: 'notifier', label: 'has-a' },
        { from: 'retry', to: 'notifier', label: 'implements + wraps' },
        { from: 'logged', to: 'notifier', label: 'implements + wraps' },
        { from: 'email', to: 'notifier', label: 'implements' },
        { from: 'sms', to: 'notifier', label: 'implements' },
      ],
    },
    practice: ['notification-system', 'logging-framework'],
  },
  {
    path: 'oop', lesson: 2, slug: 'polymorphism-and-abstraction', level: 'L1',
    subtitle: 'Replace type switches with one interface and behaviour that lives in each type.',
    diagram: {
      nodes: [
        { id: 'calc', label: 'AreaCalculator\n+ total(shapes): double', kind: 'class' },
        { id: 'shape', label: 'Shape\n+ area(): double', kind: 'interface' },
        { id: 'circle', label: 'Circle\n- r: double\n+ area(): double', kind: 'class' },
        { id: 'square', label: 'Square\n- side: double\n+ area(): double', kind: 'class' },
        { id: 'tri', label: 'Triangle\n- base, height\n+ area(): double', kind: 'class' },
      ],
      edges: [
        { from: 'calc', to: 'shape', label: 'depends on' },
        { from: 'circle', to: 'shape', label: 'implements' },
        { from: 'square', to: 'shape', label: 'implements' },
        { from: 'tri', to: 'shape', label: 'implements (new)' },
      ],
    },
    practice: ['parking-lot', 'chess'],
  },

  // ---------- solid ----------
  {
    path: 'solid', lesson: 0, slug: 'srp-and-open-closed', level: 'L2',
    subtitle: 'Split classes by reason to change, then add variants without editing tested code.',
    diagram: {
      nodes: [
        { id: 'checkout', label: 'Checkout\n+ total(amt, policy)', kind: 'class' },
        { id: 'policy', label: 'DiscountPolicy\n+ apply(amount)', kind: 'interface' },
        { id: 'gold', label: 'Gold\n+ apply(amount)', kind: 'class' },
        { id: 'emp', label: 'Employee\n+ apply(amount)', kind: 'class' },
        { id: 'invoice', label: 'Invoice\n+ total()', kind: 'class' },
        { id: 'pdf', label: 'InvoicePdfRenderer\n+ render(invoice)', kind: 'class' },
        { id: 'repo', label: 'InvoiceRepository\n+ save(invoice)', kind: 'class' },
      ],
      edges: [
        { from: 'checkout', to: 'policy', label: 'uses' },
        { from: 'gold', to: 'policy', label: 'implements' },
        { from: 'emp', to: 'policy', label: 'implements' },
        { from: 'pdf', to: 'invoice', label: 'renders' },
        { from: 'repo', to: 'invoice', label: 'persists' },
      ],
    },
    practice: ['payment-system', 'parking-lot'],
  },
  {
    path: 'solid', lesson: 1, slug: 'liskov-substitution', level: 'L2',
    subtitle: 'Subtypes must keep every promise of their base type, or callers break.',
    diagram: {
      nodes: [
        { id: 'migr', label: 'MigrationService\n+ migrate(fs: List<Flyable>)', kind: 'class' },
        { id: 'flyable', label: 'Flyable\n+ fly()', kind: 'interface' },
        { id: 'bird', label: 'Bird\n+ eat()', kind: 'class' },
        { id: 'sparrow', label: 'Sparrow\n+ fly()', kind: 'class' },
        { id: 'penguin', label: 'Penguin\n+ swim()', kind: 'class' },
      ],
      edges: [
        { from: 'migr', to: 'flyable', label: 'depends on' },
        { from: 'sparrow', to: 'flyable', label: 'implements' },
        { from: 'sparrow', to: 'bird', label: 'extends' },
        { from: 'penguin', to: 'bird', label: 'extends' },
      ],
    },
    practice: ['parking-lot', 'chess'],
  },
  {
    path: 'solid', lesson: 2, slug: 'interface-segregation-and-dip', level: 'L2',
    subtitle: 'Small role interfaces and business logic that depends on abstractions it owns.',
    diagram: {
      nodes: [
        { id: 'svc', label: 'OrderService\n- repo: OrderRepository\n+ place(order)', kind: 'class' },
        { id: 'repo', label: 'OrderRepository\n+ save(order)', kind: 'interface' },
        { id: 'mysql', label: 'MySqlOrderRepo\n+ save(order)', kind: 'class' },
        { id: 'mem', label: 'InMemoryOrderRepo\n+ save(order)', kind: 'class' },
        { id: 'printer', label: 'Printer\n+ print(doc)', kind: 'interface' },
        { id: 'scanner', label: 'Scanner\n+ scan(doc)', kind: 'interface' },
        { id: 'basic', label: 'BasicPrinter\n+ print(doc)', kind: 'class' },
        { id: 'office', label: 'OfficeMachine\n+ print(doc)\n+ scan(doc)', kind: 'class' },
      ],
      edges: [
        { from: 'svc', to: 'repo', label: 'injected' },
        { from: 'mysql', to: 'repo', label: 'implements' },
        { from: 'mem', to: 'repo', label: 'implements' },
        { from: 'basic', to: 'printer', label: 'implements' },
        { from: 'office', to: 'printer', label: 'implements' },
        { from: 'office', to: 'scanner', label: 'implements' },
      ],
    },
    practice: ['dependency-injection-framework', 'logging-framework'],
  },

  // ---------- design-patterns ----------
  {
    path: 'design-patterns', lesson: 0, slug: 'creational-patterns', level: 'L2',
    subtitle: 'Factory, Builder, Singleton and friends: hiding how objects get made.',
    diagram: {
      nodes: [
        { id: 'client', label: 'ParkingLot\n+ admit(kind)', kind: 'class' },
        { id: 'factory', label: 'VehicleFactory\n+ create(kind): Vehicle', kind: 'class' },
        { id: 'vehicle', label: 'Vehicle\n+ size(): SpotSize', kind: 'interface' },
        { id: 'car', label: 'Car', kind: 'class' },
        { id: 'bike', label: 'Bike', kind: 'class' },
        { id: 'truck', label: 'Truck', kind: 'class' },
      ],
      edges: [
        { from: 'client', to: 'factory', label: 'asks' },
        { from: 'factory', to: 'vehicle', label: 'returns' },
        { from: 'car', to: 'vehicle', label: 'implements' },
        { from: 'bike', to: 'vehicle', label: 'implements' },
        { from: 'truck', to: 'vehicle', label: 'implements' },
      ],
    },
    practice: ['parking-lot', 'dependency-injection-framework', 'file-downloader'],
  },
  {
    path: 'design-patterns', lesson: 1, slug: 'structural-patterns', level: 'L2',
    subtitle: 'Adapter, Decorator, Proxy, Facade and more for wiring objects together.',
    diagram: {
      nodes: [
        { id: 'checkout', label: 'CheckoutFacade\n+ placeOrder(cart)', kind: 'class' },
        { id: 'gateway', label: 'PaymentGateway\n+ pay(amountCents)', kind: 'interface' },
        { id: 'adapter', label: 'LegacyBankAdapter\n- api: LegacyBankApi\n+ pay(amountCents)', kind: 'class' },
        { id: 'legacy', label: 'LegacyBankApi\n+ makeTransfer(rs, cur)', kind: 'class' },
        { id: 'inventory', label: 'InventoryService\n+ reserve(items)', kind: 'class' },
      ],
      edges: [
        { from: 'checkout', to: 'gateway', label: 'uses' },
        { from: 'checkout', to: 'inventory', label: 'uses' },
        { from: 'adapter', to: 'gateway', label: 'implements' },
        { from: 'adapter', to: 'legacy', label: 'converts calls' },
      ],
    },
    practice: ['payment-system', 'logging-framework', 'file-downloader'],
  },
  {
    path: 'design-patterns', lesson: 2, slug: 'behavioral-patterns', level: 'L2',
    subtitle: 'Strategy, Observer, State, Command and Chain for how objects collaborate.',
    diagram: {
      nodes: [
        { id: 'ticket', label: 'Ticket\n- strategy: FeeStrategy\n+ amount(hours)', kind: 'class' },
        { id: 'fee', label: 'FeeStrategy\n+ fee(hours)', kind: 'interface' },
        { id: 'hourly', label: 'Hourly\n+ fee(hours)', kind: 'class' },
        { id: 'flat', label: 'FlatDaily\n+ fee(hours)', kind: 'class' },
        { id: 'vm', label: 'VendingMachine\n- state: State\n+ insertCoin()', kind: 'class' },
        { id: 'state', label: 'State\n+ insertCoin(vm)', kind: 'interface' },
        { id: 'idle', label: 'Idle', kind: 'class' },
        { id: 'money', label: 'HasMoney', kind: 'class' },
      ],
      edges: [
        { from: 'ticket', to: 'fee', label: 'has-a' },
        { from: 'hourly', to: 'fee', label: 'implements' },
        { from: 'flat', to: 'fee', label: 'implements' },
        { from: 'vm', to: 'state', label: 'has-a' },
        { from: 'idle', to: 'state', label: 'implements' },
        { from: 'money', to: 'state', label: 'implements' },
      ],
    },
    practice: ['elevator', 'atm', 'snake-ladder'],
  },

  // ---------- uml ----------
  {
    path: 'uml', lesson: 0, slug: 'uml-class-diagrams', level: 'L1',
    subtitle: 'Drawing class boxes with visibility, and finding classes from requirement nouns.',
    diagram: {
      nodes: [
        { id: 'lib', label: 'Library\n- books: List<Book>\n+ search(title)', kind: 'class' },
        { id: 'book', label: 'Book\n- isbn: String\n- title: String', kind: 'class' },
        { id: 'copy', label: 'BookCopy\n- id: String\n- status: CopyStatus', kind: 'class' },
        { id: 'member', label: 'Member\n- name: String\n+ borrow(copy): Loan', kind: 'class' },
        { id: 'loan', label: 'Loan\n- due: Date\n+ close()', kind: 'class' },
        { id: 'status', label: 'CopyStatus\nAVAILABLE\nON_LOAN', kind: 'enum' },
      ],
      edges: [
        { from: 'lib', to: 'book', label: '1 .. *' },
        { from: 'book', to: 'copy', label: '1 .. *' },
        { from: 'member', to: 'loan', label: '1 .. *' },
        { from: 'loan', to: 'copy', label: '* .. 1' },
        { from: 'copy', to: 'status', label: 'uses' },
      ],
    },
    practice: ['library-management', 'parking-lot'],
  },
  {
    path: 'uml', lesson: 1, slug: 'uml-relationships-multiplicity', level: 'L2',
    subtitle: 'The six UML arrows, composition vs aggregation, and reading multiplicity.',
    diagram: {
      nodes: [
        { id: 'lot', label: 'ParkingLot\n- floors: List<Floor>', kind: 'class' },
        { id: 'floor', label: 'ParkingFloor\n- spots: List<Spot>', kind: 'class' },
        { id: 'spot', label: 'ParkingSpot\n- size: SpotSize', kind: 'class' },
        { id: 'vehicle', label: 'Vehicle\n- plate: String', kind: 'class' },
        { id: 'size', label: 'SpotSize\nSMALL\nMEDIUM\nLARGE', kind: 'enum' },
      ],
      edges: [
        { from: 'lot', to: 'floor', label: 'composes 1..*' },
        { from: 'floor', to: 'spot', label: 'composes *' },
        { from: 'spot', to: 'vehicle', label: '0..1 holds' },
        { from: 'spot', to: 'size', label: 'uses' },
      ],
    },
    practice: ['parking-lot', 'hotel-booking'],
  },
  {
    path: 'uml', lesson: 2, slug: 'uml-sequence-diagrams', level: 'L2',
    subtitle: 'Walk one scenario through lifelines, messages and alt/loop fragments.',
    diagram: {
      nodes: [
        { id: 'driver', label: 'Driver\n+ arrive(v)', kind: 'class' },
        { id: 'gate', label: 'EntryGate\n+ admit(v): Ticket', kind: 'class' },
        { id: 'lot', label: 'ParkingLot\n+ park(v): Ticket', kind: 'class' },
        { id: 'finder', label: 'SpotFinder\n+ find(v): Spot', kind: 'class' },
        { id: 'ticket', label: 'Ticket\n- spot: Spot\n- entry: Time', kind: 'class' },
      ],
      edges: [
        { from: 'driver', to: 'gate', label: '1: arrive(v)' },
        { from: 'gate', to: 'lot', label: '2: park(v)' },
        { from: 'lot', to: 'finder', label: '3: find(v)' },
        { from: 'lot', to: 'ticket', label: '4: new(v, spot)' },
      ],
    },
    practice: ['parking-lot', 'bookmyshow', 'elevator'],
  },

  // ---------- database-design ----------
  {
    path: 'database-design', lesson: 0, slug: 'modelling-and-normalisation', level: 'L1',
    subtitle: 'Turn entities into tables, normalise, and know when to denormalise or go NoSQL.',
    diagram: {
      nodes: [
        { id: 'app', label: 'Order service', kind: 'appserver' },
        { id: 'users', label: 'users\nid, email', kind: 'postgres' },
        { id: 'orders', label: 'orders\nuser_id FK, status', kind: 'postgres' },
        { id: 'items', label: 'order_items\n(order_id, product_id)', kind: 'postgres' },
        { id: 'products', label: 'products\nid, price_cents', kind: 'postgres' },
      ],
      edges: [
        { from: 'app', to: 'users', label: 'SQL' },
        { from: 'app', to: 'orders', label: 'SQL' },
        { from: 'orders', to: 'users', label: 'many-to-one' },
        { from: 'items', to: 'orders', label: 'join table' },
        { from: 'items', to: 'products', label: 'join table' },
      ],
    },
    practice: ['amazon', 'hld-hotel-booking'],
  },
  {
    path: 'database-design', lesson: 1, slug: 'database-indexes', level: 'L2',
    subtitle: 'B-tree, composite and covering indexes, their write cost, and reading plans.',
    diagram: {
      nodes: [
        { id: 'client', label: 'Client', kind: 'client' },
        { id: 'app', label: 'API server', kind: 'appserver' },
        { id: 'planner', label: 'Query planner\nEXPLAIN', kind: 'postgres' },
        { id: 'idx', label: 'B-tree index\n(user_id, created_at)', kind: 'postgres' },
        { id: 'heap', label: 'Table heap\nfull rows', kind: 'postgres' },
      ],
      edges: [
        { from: 'client', to: 'app', label: 'GET /orders' },
        { from: 'app', to: 'planner', label: 'SELECT' },
        { from: 'planner', to: 'idx', label: 'index scan' },
        { from: 'idx', to: 'heap', label: 'row lookup' },
      ],
    },
    practice: ['twitter', 'url-shortener'],
  },
  {
    path: 'database-design', lesson: 2, slug: 'transactions-and-isolation', level: 'L3',
    subtitle: 'ACID, read anomalies, isolation levels and locking for the last-seat race.',
    diagram: {
      nodes: [
        { id: 'u1', label: 'User A', kind: 'client' },
        { id: 'u2', label: 'User B', kind: 'client' },
        { id: 'svc', label: 'Booking service', kind: 'appserver' },
        { id: 'db', label: 'seats table\nSELECT FOR UPDATE', kind: 'postgres' },
      ],
      edges: [
        { from: 'u1', to: 'svc', label: 'book seat 12' },
        { from: 'u2', to: 'svc', label: 'book seat 12' },
        { from: 'svc', to: 'db', label: 'BEGIN; lock row' },
      ],
    },
    practice: ['bookmyshow', 'hld-hotel-booking', 'hld-payment-system'],
  },

  // ---------- networking ----------
  {
    path: 'networking', lesson: 0, slug: 'tcp-udp-and-http', level: 'L1',
    subtitle: 'Transport choices, HTTP versions, request anatomy and where gRPC fits.',
    diagram: {
      nodes: [
        { id: 'browser', label: 'Browser', kind: 'client' },
        { id: 'web', label: 'Web server\nHTTP/2 over TLS', kind: 'webserver' },
        { id: 'svc', label: 'Internal service\ngRPC', kind: 'microservice' },
        { id: 'game', label: 'Game client', kind: 'client' },
        { id: 'udp', label: 'Realtime server\nUDP', kind: 'appserver' },
      ],
      edges: [
        { from: 'browser', to: 'web', label: 'TCP + HTTP' },
        { from: 'web', to: 'svc', label: 'gRPC' },
        { from: 'game', to: 'udp', label: 'UDP packets' },
      ],
    },
    practice: ['url-shortener', 'video-streaming'],
  },
  {
    path: 'networking', lesson: 1, slug: 'dns-and-load-balancing', level: 'L1',
    subtitle: 'How a name resolves to an IP and how L4/L7 balancers spread the traffic.',
    diagram: {
      nodes: [
        { id: 'client', label: 'Client', kind: 'client' },
        { id: 'dns', label: 'DNS resolver', kind: 'external' },
        { id: 'lb', label: 'L7 load balancer\nleast connections', kind: 'loadbalancer' },
        { id: 'a1', label: 'App server 1', kind: 'appserver' },
        { id: 'a2', label: 'App server 2', kind: 'appserver' },
        { id: 'a3', label: 'App server 3', kind: 'appserver' },
      ],
      edges: [
        { from: 'client', to: 'dns', label: 'resolve name' },
        { from: 'client', to: 'lb', label: 'HTTPS' },
        { from: 'lb', to: 'a1' },
        { from: 'lb', to: 'a2' },
        { from: 'lb', to: 'a3', label: 'health checked' },
      ],
    },
    practice: ['url-shortener', 'instagram'],
  },
  {
    path: 'networking', lesson: 2, slug: 'real-time-communication', level: 'L2',
    subtitle: 'Polling, SSE and WebSockets, and scaling persistent connections.',
    diagram: {
      nodes: [
        { id: 'users', label: 'Users', kind: 'client' },
        { id: 'lb', label: 'L4 / sticky LB', kind: 'loadbalancer' },
        { id: 'gw1', label: 'WS gateway 1', kind: 'appserver' },
        { id: 'gw2', label: 'WS gateway 2', kind: 'appserver' },
        { id: 'bus', label: 'Redis pub/sub', kind: 'redis' },
        { id: 'presence', label: 'Presence store\nuser -> gateway', kind: 'redis' },
        { id: 'chat', label: 'Chat service', kind: 'microservice' },
      ],
      edges: [
        { from: 'users', to: 'lb', label: 'WebSocket' },
        { from: 'lb', to: 'gw1' },
        { from: 'lb', to: 'gw2' },
        { from: 'gw1', to: 'presence', label: 'register' },
        { from: 'chat', to: 'bus', label: 'publish' },
        { from: 'bus', to: 'gw1', label: 'deliver' },
        { from: 'bus', to: 'gw2', label: 'deliver' },
      ],
    },
    practice: ['chat-application', 'live-likes-updates', 'stock-price-viewer'],
  },

  // ---------- distributed-systems ----------
  {
    path: 'distributed-systems', lesson: 0, slug: 'cap-pacelc-consistency', level: 'L2',
    subtitle: 'Trading consistency for availability and latency, and quorum reads/writes.',
    diagram: {
      nodes: [
        { id: 'client', label: 'Client', kind: 'client' },
        { id: 'coord', label: 'Coordinator\nW=2, R=2, N=3', kind: 'appserver' },
        { id: 'r1', label: 'Replica 1', kind: 'cassandra' },
        { id: 'r2', label: 'Replica 2', kind: 'cassandra' },
        { id: 'r3', label: 'Replica 3\n(partitioned)', kind: 'cassandra' },
      ],
      edges: [
        { from: 'client', to: 'coord', label: 'write / read' },
        { from: 'coord', to: 'r1', label: 'ack' },
        { from: 'coord', to: 'r2', label: 'ack' },
        { from: 'coord', to: 'r3', label: 'timeout' },
      ],
    },
    practice: ['distributed-key-value-store', 'facebook-like-counter'],
  },
  {
    path: 'distributed-systems', lesson: 1, slug: 'replication-and-consensus', level: 'L3',
    subtitle: 'Leader-based and leaderless replication, failover, and Raft-style consensus.',
    diagram: {
      nodes: [
        { id: 'app', label: 'App server', kind: 'appserver' },
        { id: 'leader', label: 'Primary\n(leader)', kind: 'postgres' },
        { id: 'rep1', label: 'Replica 1', kind: 'postgres' },
        { id: 'rep2', label: 'Replica 2', kind: 'postgres' },
        { id: 'cons', label: 'Consensus group\nleader election', kind: 'external' },
      ],
      edges: [
        { from: 'app', to: 'leader', label: 'writes' },
        { from: 'app', to: 'rep1', label: 'reads' },
        { from: 'leader', to: 'rep1', label: 'WAL stream' },
        { from: 'leader', to: 'rep2', label: 'WAL stream' },
        { from: 'cons', to: 'leader', label: 'promotes on failover' },
      ],
    },
    practice: ['distributed-key-value-store', 'distributed-log-kafka'],
  },
  {
    path: 'distributed-systems', lesson: 2, slug: 'partitioning-consistent-hashing', level: 'L3',
    subtitle: 'Range vs hash partitioning, consistent hashing rings and choosing a key.',
    diagram: {
      nodes: [
        { id: 'client', label: 'Client', kind: 'client' },
        { id: 'router', label: 'Router\nhash ring + vnodes', kind: 'appserver' },
        { id: 'a', label: 'Node A\nvnodes 0, 4, 8', kind: 'dynamodb' },
        { id: 'b', label: 'Node B\nvnodes 1, 5, 9', kind: 'dynamodb' },
        { id: 'c', label: 'Node C\nvnodes 2, 6, 10', kind: 'dynamodb' },
      ],
      edges: [
        { from: 'client', to: 'router', label: 'get(key)' },
        { from: 'router', to: 'a', label: 'hash(key)' },
        { from: 'router', to: 'b' },
        { from: 'router', to: 'c' },
      ],
    },
    practice: ['distributed-key-value-store', 'url-shortener', 'whatsapp'],
  },

  // ---------- caching ----------
  {
    path: 'caching', lesson: 0, slug: 'caching-strategies', level: 'L1',
    subtitle: 'Cache-aside, read-through, write-through, write-back and write-around.',
    diagram: {
      nodes: [
        { id: 'client', label: 'Client', kind: 'client' },
        { id: 'app', label: 'App server', kind: 'appserver' },
        { id: 'cache', label: 'Redis cache', kind: 'redis' },
        { id: 'db', label: 'Database', kind: 'postgres' },
      ],
      edges: [
        { from: 'client', to: 'app', label: 'GET' },
        { from: 'app', to: 'cache', label: '1. lookup' },
        { from: 'app', to: 'db', label: '2. on miss' },
        { from: 'db', to: 'cache', label: '3. populate' },
      ],
    },
    practice: ['url-shortener', 'news-feed'],
  },
  {
    path: 'caching', lesson: 1, slug: 'eviction-ttl-and-sizing', level: 'L2',
    subtitle: 'LRU/LFU eviction, TTLs, working-set sizing and what a hit ratio tells you.',
    diagram: {
      nodes: [
        { id: 'app', label: 'App server', kind: 'appserver' },
        { id: 'cache', label: 'Cache\nLRU, maxmemory', kind: 'cache' },
        { id: 'db', label: 'Database', kind: 'postgres' },
        { id: 'mon', label: 'Hit ratio\nmetrics', kind: 'monitoring' },
      ],
      edges: [
        { from: 'app', to: 'cache', label: 'get / set TTL' },
        { from: 'cache', to: 'db', label: 'miss' },
        { from: 'cache', to: 'mon', label: 'hits, evictions' },
      ],
    },
    practice: ['top-k-rankings', 'instagram'],
  },
  {
    path: 'caching', lesson: 2, slug: 'invalidation-stampedes-cdns', level: 'L3',
    subtitle: 'Keeping caches fresh, stopping thundering herds, and edge caching with CDNs.',
    diagram: {
      nodes: [
        { id: 'client', label: 'Client', kind: 'client' },
        { id: 'cdn', label: 'CDN edge', kind: 'cdn' },
        { id: 'app', label: 'App server\nsingle-flight lock', kind: 'appserver' },
        { id: 'cache', label: 'Redis', kind: 'redis' },
        { id: 'db', label: 'Database', kind: 'postgres' },
        { id: 'cdc', label: 'Change events', kind: 'kafka' },
      ],
      edges: [
        { from: 'client', to: 'cdn', label: 'static + media' },
        { from: 'cdn', to: 'app', label: 'origin miss' },
        { from: 'app', to: 'cache', label: 'read' },
        { from: 'app', to: 'db', label: 'one rebuild' },
        { from: 'db', to: 'cdc', label: 'on write' },
        { from: 'cdc', to: 'cache', label: 'invalidate' },
      ],
    },
    practice: ['youtube', 'netflix', 'news-feed'],
  },

  // ---------- message-queues ----------
  {
    path: 'message-queues', lesson: 0, slug: 'queues-vs-pubsub', level: 'L1',
    subtitle: 'Point-to-point work queues, fan-out pub/sub, and how Kafka blends them.',
    diagram: {
      nodes: [
        { id: 'svc', label: 'Order service', kind: 'microservice' },
        { id: 'topic', label: 'orders topic', kind: 'kafka' },
        { id: 'email', label: 'Email group', kind: 'worker' },
        { id: 'analytics', label: 'Analytics group', kind: 'worker' },
        { id: 'jobs', label: 'Thumbnail queue', kind: 'rabbitmq' },
        { id: 'w', label: 'Thumbnail workers', kind: 'worker' },
      ],
      edges: [
        { from: 'svc', to: 'topic', label: 'publish' },
        { from: 'topic', to: 'email', label: 'fan-out' },
        { from: 'topic', to: 'analytics', label: 'fan-out' },
        { from: 'svc', to: 'jobs', label: 'enqueue' },
        { from: 'jobs', to: 'w', label: 'one consumer each' },
      ],
    },
    practice: ['distributed-queue-rabbitmq', 'distributed-log-kafka', 'hld-notification-service'],
  },
  {
    path: 'message-queues', lesson: 1, slug: 'delivery-guarantees-idempotency', level: 'L2',
    subtitle: 'At-most, at-least and effectively-once delivery with idempotent consumers.',
    diagram: {
      nodes: [
        { id: 'svc', label: 'Order service', kind: 'microservice' },
        { id: 'db', label: 'orders + outbox\none transaction', kind: 'postgres' },
        { id: 'relay', label: 'Outbox relay', kind: 'worker' },
        { id: 'kafka', label: 'Kafka', kind: 'kafka' },
        { id: 'consumer', label: 'Consumer\ndedupe by event id', kind: 'worker' },
        { id: 'seen', label: 'processed_ids', kind: 'redis' },
      ],
      edges: [
        { from: 'svc', to: 'db', label: 'COMMIT' },
        { from: 'relay', to: 'db', label: 'poll rows' },
        { from: 'relay', to: 'kafka', label: 'at-least-once' },
        { from: 'kafka', to: 'consumer', label: 'deliver' },
        { from: 'consumer', to: 'seen', label: 'check + set' },
      ],
    },
    practice: ['hld-payment-system', 'payment-system', 'distributed-log-kafka'],
  },
  {
    path: 'message-queues', lesson: 2, slug: 'ordering-backpressure-dlq', level: 'L3',
    subtitle: 'Per-key ordering, consumer back-pressure, retries and dead-letter queues.',
    diagram: {
      nodes: [
        { id: 'prod', label: 'Producer\nkey = order_id', kind: 'microservice' },
        { id: 'topic', label: 'Partitioned topic', kind: 'kafka' },
        { id: 'cons', label: 'Consumer\nbounded prefetch', kind: 'worker' },
        { id: 'retry', label: 'Retry queue\nbackoff', kind: 'queue' },
        { id: 'dlq', label: 'Dead-letter queue', kind: 'queue' },
        { id: 'alert', label: 'DLQ alerts', kind: 'monitoring' },
      ],
      edges: [
        { from: 'prod', to: 'topic', label: 'same key, same partition' },
        { from: 'topic', to: 'cons', label: 'pull' },
        { from: 'cons', to: 'retry', label: 'transient error' },
        { from: 'retry', to: 'dlq', label: 'max attempts' },
        { from: 'dlq', to: 'alert' },
      ],
    },
    practice: ['distributed-queue-rabbitmq', 'distributed-job-scheduler', 'hld-notification-service'],
  },

  // ---------- microservices ----------
  {
    path: 'microservices', lesson: 0, slug: 'service-boundaries', level: 'L2',
    subtitle: 'Cutting services by business capability, each owning its own database.',
    diagram: {
      nodes: [
        { id: 'client', label: 'Client', kind: 'client' },
        { id: 'gw', label: 'API gateway', kind: 'apigateway' },
        { id: 'orders', label: 'Orders service', kind: 'microservice' },
        { id: 'catalog', label: 'Catalog service', kind: 'microservice' },
        { id: 'users', label: 'Users service', kind: 'microservice' },
        { id: 'odb', label: 'Orders DB', kind: 'postgres' },
        { id: 'cdb', label: 'Catalog DB', kind: 'mongodb' },
        { id: 'udb', label: 'Users DB', kind: 'mysql' },
      ],
      edges: [
        { from: 'client', to: 'gw', label: 'HTTPS' },
        { from: 'gw', to: 'orders' },
        { from: 'gw', to: 'catalog' },
        { from: 'gw', to: 'users' },
        { from: 'orders', to: 'odb', label: 'owns' },
        { from: 'catalog', to: 'cdb', label: 'owns' },
        { from: 'users', to: 'udb', label: 'owns' },
      ],
    },
    practice: ['amazon', 'food-delivery'],
  },
  {
    path: 'microservices', lesson: 1, slug: 'communication-and-sagas', level: 'L3',
    subtitle: 'Sync calls vs events, and sagas with compensations instead of 2PC.',
    diagram: {
      nodes: [
        { id: 'client', label: 'Client', kind: 'client' },
        { id: 'orch', label: 'Saga orchestrator', kind: 'microservice' },
        { id: 'order', label: 'Order service\nPENDING', kind: 'microservice' },
        { id: 'pay', label: 'Payment service', kind: 'payment' },
        { id: 'inv', label: 'Inventory service', kind: 'microservice' },
        { id: 'ship', label: 'Shipping service', kind: 'microservice' },
      ],
      edges: [
        { from: 'client', to: 'orch', label: 'place order' },
        { from: 'orch', to: 'order', label: '1. create' },
        { from: 'orch', to: 'pay', label: '2. charge / refund' },
        { from: 'orch', to: 'inv', label: '3. reserve / release' },
        { from: 'orch', to: 'ship', label: '4. schedule' },
      ],
    },
    practice: ['hld-payment-system', 'amazon', 'hld-hotel-booking'],
  },
  {
    path: 'microservices', lesson: 2, slug: 'resilience-patterns', level: 'L3',
    subtitle: 'Timeouts, retries with jitter, circuit breakers, bulkheads and fallbacks.',
    diagram: {
      nodes: [
        { id: 'client', label: 'Client', kind: 'client' },
        { id: 'svc', label: 'Product service\ntimeout + retry', kind: 'microservice' },
        { id: 'cb', label: 'Circuit breaker\nclosed/open/half', kind: 'ratelimiter' },
        { id: 'rec', label: 'Recommendations', kind: 'microservice' },
        { id: 'fallback', label: 'Fallback\npopular items', kind: 'cache' },
      ],
      edges: [
        { from: 'client', to: 'svc', label: 'GET /product' },
        { from: 'svc', to: 'cb', label: 'call' },
        { from: 'cb', to: 'rec', label: 'when closed' },
        { from: 'cb', to: 'fallback', label: 'when open' },
      ],
    },
    practice: ['netflix', 'hld-payment-system', 'distributed-rate-limiter'],
  },

  // ---------- scalability ----------
  {
    path: 'scalability', lesson: 0, slug: 'horizontal-scaling-stateless', level: 'L1',
    subtitle: 'Scaling up vs out, keeping app servers stateless, and autoscaling on load.',
    diagram: {
      nodes: [
        { id: 'client', label: 'Clients', kind: 'client' },
        { id: 'lb', label: 'Load balancer', kind: 'loadbalancer' },
        { id: 'a1', label: 'Stateless app 1', kind: 'appserver' },
        { id: 'a2', label: 'Stateless app 2', kind: 'appserver' },
        { id: 'sess', label: 'Session store', kind: 'redis' },
        { id: 'files', label: 'Uploads', kind: 'objectstorage' },
        { id: 'mon', label: 'Autoscaler\nCPU / queue depth', kind: 'monitoring' },
      ],
      edges: [
        { from: 'client', to: 'lb' },
        { from: 'lb', to: 'a1' },
        { from: 'lb', to: 'a2' },
        { from: 'a1', to: 'sess', label: 'state' },
        { from: 'a2', to: 'files', label: 'blobs' },
        { from: 'mon', to: 'lb', label: 'add / remove nodes' },
      ],
    },
    practice: ['instagram', 'url-shortener'],
  },
  {
    path: 'scalability', lesson: 1, slug: 'scaling-the-database', level: 'L3',
    subtitle: 'Read replicas, connection pooling, sharding and CQRS, in the right order.',
    diagram: {
      nodes: [
        { id: 'app', label: 'App servers', kind: 'appserver' },
        { id: 'pool', label: 'Connection pooler', kind: 'reverseproxy' },
        { id: 'router', label: 'Shard router\nby user_id', kind: 'appserver' },
        { id: 's1', label: 'Shard 1 primary', kind: 'postgres' },
        { id: 's2', label: 'Shard 2 primary', kind: 'postgres' },
        { id: 'r1', label: 'Read replica', kind: 'postgres' },
        { id: 'read', label: 'Read model\n(CQRS)', kind: 'elasticsearch' },
      ],
      edges: [
        { from: 'app', to: 'pool' },
        { from: 'pool', to: 'router' },
        { from: 'router', to: 's1', label: 'writes' },
        { from: 'router', to: 's2', label: 'writes' },
        { from: 's1', to: 'r1', label: 'replicate' },
        { from: 's1', to: 'read', label: 'project events' },
      ],
    },
    practice: ['twitter', 'whatsapp', 'instagram'],
  },
  {
    path: 'scalability', lesson: 2, slug: 'rate-limiting-backpressure', level: 'L2',
    subtitle: 'Token bucket and window limiters, shared counters, 429s and fail-open choices.',
    diagram: {
      nodes: [
        { id: 'client', label: 'Clients', kind: 'client' },
        { id: 'g1', label: 'Gateway 1', kind: 'apigateway' },
        { id: 'g2', label: 'Gateway 2', kind: 'apigateway' },
        { id: 'redis', label: 'Redis\nbucket:user:42', kind: 'ratelimiter' },
        { id: 'api', label: 'Backend API', kind: 'appserver' },
      ],
      edges: [
        { from: 'client', to: 'g1' },
        { from: 'client', to: 'g2' },
        { from: 'g1', to: 'redis', label: 'atomic INCR' },
        { from: 'g2', to: 'redis', label: 'atomic INCR' },
        { from: 'g1', to: 'api', label: 'allowed' },
        { from: 'g2', to: 'api', label: 'allowed' },
      ],
    },
    practice: ['distributed-rate-limiter', 'rate-limiter'],
  },

  // ---------- system-design-fundamentals ----------
  {
    path: 'system-design-fundamentals', lesson: 0, slug: 'interview-framework', level: 'L1',
    subtitle: 'A timed six-step plan from requirements to deep dives and wrap-up.',
    diagram: {
      nodes: [
        { id: 'client', label: 'Client', kind: 'client' },
        { id: 'gw', label: 'API gateway', kind: 'apigateway' },
        { id: 'svc', label: 'Core service', kind: 'appserver' },
        { id: 'cache', label: 'Cache', kind: 'redis' },
        { id: 'db', label: 'Primary DB', kind: 'postgres' },
        { id: 'q', label: 'Async queue', kind: 'kafka' },
        { id: 'w', label: 'Workers', kind: 'worker' },
      ],
      edges: [
        { from: 'client', to: 'gw', label: 'API from step 3' },
        { from: 'gw', to: 'svc' },
        { from: 'svc', to: 'cache', label: 'read path' },
        { from: 'svc', to: 'db', label: 'write path' },
        { from: 'svc', to: 'q', label: 'deep dive' },
        { from: 'q', to: 'w' },
      ],
    },
    practice: ['url-shortener', 'twitter'],
  },
  {
    path: 'system-design-fundamentals', lesson: 1, slug: 'back-of-envelope-estimation', level: 'L1',
    subtitle: 'Latency and size numbers to memorise, and turning DAU into QPS and storage.',
    diagram: {
      nodes: [
        { id: 'users', label: 'DAU x actions/day', kind: 'client' },
        { id: 'lb', label: 'Peak QPS\n~2-3x average', kind: 'loadbalancer' },
        { id: 'app', label: 'Servers needed\nQPS / per-box', kind: 'appserver' },
        { id: 'cache', label: 'Cache size\nhot 20% of reads', kind: 'redis' },
        { id: 'db', label: 'Storage\nrows x bytes x years', kind: 'postgres' },
      ],
      edges: [
        { from: 'users', to: 'lb', label: '/ 86,400 s' },
        { from: 'lb', to: 'app' },
        { from: 'app', to: 'cache', label: 'reads' },
        { from: 'app', to: 'db', label: 'writes' },
      ],
    },
    practice: ['url-shortener', 'youtube'],
  },
  {
    path: 'system-design-fundamentals', lesson: 2, slug: 'api-design-and-tradeoffs', level: 'L2',
    subtitle: 'Defining endpoints first, REST vs GraphQL vs gRPC, and arguing trade-offs.',
    diagram: {
      nodes: [
        { id: 'client', label: 'Client', kind: 'client' },
        { id: 'gw', label: 'API gateway\n/v1, auth', kind: 'apigateway' },
        { id: 'auth', label: 'Auth', kind: 'auth' },
        { id: 'svc', label: 'URL service\nPOST /v1/urls', kind: 'appserver' },
        { id: 'redir', label: 'Redirect\nGET /{code} -> 302', kind: 'appserver' },
        { id: 'db', label: 'URL store', kind: 'dynamodb' },
      ],
      edges: [
        { from: 'client', to: 'gw', label: 'REST' },
        { from: 'gw', to: 'auth', label: 'verify token' },
        { from: 'gw', to: 'svc', label: 'create' },
        { from: 'gw', to: 'redir', label: 'resolve' },
        { from: 'svc', to: 'db', label: 'write' },
        { from: 'redir', to: 'db', label: 'read' },
      ],
    },
    practice: ['url-shortener', 'user-authentication-system'],
  },
];
