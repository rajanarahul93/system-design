import type { Problem } from '../types';

// LLD problems, batch B. Generated content; python tests are plain asserts run against code.python.solution.
export const lldB: Problem[] = [
  {
    slug: "atm",
    kind: 'LLD',
    title: "ATM Machine",
    difficulty: "Medium",
    tags: ["oop", "state-pattern", "design-patterns", "concurrency", "solid"],
    companies: ["Amazon", "Microsoft", "Goldman Sachs", "Flipkart", "Uber"],
    summary: "Model an ATM that authenticates cards, dispenses exact cash and never loses money between the machine and the bank.",
    statement: `Design the software for an **ATM**. A customer inserts a card, enters a PIN, and can check balance, withdraw cash or deposit cash. The ATM talks to the bank's core system for authentication and balances, and owns a cash dispenser loaded with notes of a few denominations.

The interesting parts are the **session state machine** (what is allowed when), **exact change** from a finite note inventory, and **atomicity**: the customer must never be debited for cash that was not dispensed, and the machine must never dispense cash that was not debited.`,
    functional: [
      "Insert a card; reject blocked or unknown cards.",
      "Enter a PIN; block the card after 3 consecutive wrong attempts and end the session.",
      "Check balance once authenticated.",
      "Withdraw an amount: verify funds, compute an exact note combination, debit, dispense.",
      "Reject withdrawals the dispenser cannot make exactly, without debiting the account.",
      "Deposit cash and credit the account.",
      "Eject the card / end the session at any point.",
      "Operations outside the correct state (e.g. withdraw before PIN) are rejected.",
    ],
    nonFunctional: [
      "Consistency: debit and dispense are all-or-nothing; failures are compensated.",
      "Security: PIN never stored or logged in plain text on the ATM; bank verifies it.",
      "Single-user machine, but the bank is shared across many ATMs, so bank operations must be thread-safe.",
      "Auditability: every transaction is recorded with an id for reconciliation.",
      "Extensibility: new transaction types (transfer, mini statement) without touching the state machine.",
    ],
    clarifyingQuestions: [
      { q: "Which denominations does the dispenser hold, and is the inventory finite?", a: "A few denominations (e.g. 100, 200, 500) with finite counts; the ATM must find an exact combination or refuse." },
      { q: "Who verifies the PIN, the ATM or the bank?", a: "The bank. The ATM only forwards it; lock-out after 3 failures is tracked at the bank so it holds across machines." },
      { q: "Is there a per-transaction or daily withdrawal limit?", a: "Out of scope for the core, but the design should allow plugging in limit checks." },
      { q: "Do we need multiple accounts per card (savings/current)?", a: "Assume one account per card; mention how account selection would be added." },
      { q: "What happens if the dispenser jams after the debit?", a: "The debit must be reversed (compensating credit) and the incident logged." },
      { q: "Can a session do several transactions?", a: "Yes, until the card is ejected." },
    ],
    hints: [
      "List the user-visible operations and, for each, what must already be true before it is allowed.",
      "Separate the physical machine (ATM, CashDispenser, CardReader) from the bank (Bank, Account, Card).",
      "The ATM holds a reference to the Bank and to a CashDispenser; it never mutates balances itself.",
      "Model the session as a state machine (Idle, CardInserted, Authenticated); the State pattern keeps each operation's rules in one place.",
      "Order withdraw as: plan notes, debit, dispense, and compensate with a credit if dispensing fails. Lock the account at the bank because other ATMs share it.",
      "Exact change is a bounded-knapsack search, not greedy (600 from {500x1, 200x3}). New transaction types plug in as Command objects.",
    ],
    sections: [
      { title: "Entities and classes", body: `- **ATM**: the session controller; holds current card and state, delegates to Bank and CashDispenser.
- **ATMState** (Idle, CardInserted, Authenticated): which operations are legal now.
- **Bank**: verifies PINs, tracks failed attempts, debits and credits accounts. In production this is a remote service.
- **Account**: number and balance (integer minor units, never floats).
- **Card**: card number, linked account, blocked flag.
- **CashDispenser**: note inventory by denomination; plans and dispenses exact amounts.
- **Transaction**: id, type, amount, status; written to an audit log.` },
      { title: "Class relationships", body: `- ATM *uses* Bank (association, injected) and *has* one CashDispenser (composition).
- ATM *has* exactly one ATMState at a time.
- Bank *has* many Accounts and many Cards; a Card *refers to* one Account.
- ATM *creates* Transactions; Bank persists them.` },
      { title: "Design patterns", body: `- **State**: each state class implements \`insert_card\`, \`enter_pin\`, \`withdraw\`... and rejects what is illegal, so there is no \`if state == ...\` scattered around.
- **Chain of Responsibility**: a classic way to split cash across denomination handlers (500 -> 200 -> 100). It is greedy, so it fails on inventories like {500x1, 200x3} for 600; a small backtracking search is correct.
- **Command**: \`Withdraw\`, \`Deposit\`, \`BalanceInquiry\` as command objects make new transaction types additive.
- **Facade**: \`Bank\` hides the core-banking network protocol from the ATM.` },
      { title: "SOLID principles", body: `- **SRP**: ATM orchestrates; CashDispenser only knows notes; Bank only knows money.
- **OCP**: new transactions are new Command classes; new states are new State classes.
- **LSP**: every \`ATMState\` honours the same contract (raise on illegal operation, never silently no-op).
- **ISP**: hardware interfaces (\`CardReader\`, \`CashDispenser\`, \`Printer\`) stay small and separate.
- **DIP**: ATM depends on a \`Bank\` abstraction, so tests inject an in-memory bank.` },
      { title: "API design", body: `\`\`\`python
atm = ATM(bank, CashDispenser({500: 10, 200: 20, 100: 50}))
atm.insert_card("4111-...")
atm.enter_pin("1234")        # -> bool, blocks card after 3 failures
atm.balance()                 # -> int
atm.withdraw(700)             # -> {500: 1, 200: 1}; raises ATMError
atm.deposit(300)
atm.eject_card()
\`\`\`
Bank-side (ATM network) calls: \`verify_pin(card, pin_block)\`, \`debit(account, amount, txn_id)\`, \`credit(...)\`, \`reverse(txn_id)\`. Every money call carries a **transaction id** so retries are idempotent.` },
      { title: "Database schema", body: `\`\`\`sql
accounts(account_no PK, balance BIGINT NOT NULL CHECK (balance >= 0), version INT)
cards(card_no PK, account_no FK, pin_hash, failed_attempts INT, blocked BOOL)
transactions(txn_id PK, account_no FK, atm_id, type, amount BIGINT,
             status ENUM('PENDING','COMMITTED','REVERSED'), created_at)
atm_inventory(atm_id, denomination, count, PRIMARY KEY(atm_id, denomination))
\`\`\`
Index \`transactions(account_no, created_at)\` for statements. \`version\` enables optimistic locking on balance updates.` },
      { title: "Edge cases", body: `- Amount not representable by available notes (e.g. 300 with only 500s): refuse before debiting.
- Greedy fails but a combination exists (600 from 500x1 + 200x3).
- Dispenser jam or partial dispense after debit: reverse the debit, log for reconciliation.
- Wrong PIN 3 times: block at the bank, retain/eject card, end session.
- Zero or negative amounts; amounts above balance; session timeout with card left in.
- Network failure between debit request and response: retry with the same txn id.` },
      { title: "Concurrency considerations", body: `- The ATM is single-user, but the **account is shared**: two ATMs (or an ATM and online banking) can debit simultaneously. Use a row lock (\`SELECT ... FOR UPDATE\`) or optimistic version check on \`accounts\`.
- Debit is a check-and-set: \`UPDATE accounts SET balance = balance - :amt WHERE account_no = :a AND balance >= :amt\`.
- Failed-PIN counters must be updated atomically at the bank, or attackers parallelise guesses across ATMs.
- Within the ATM, guard dispenser inventory with a lock if maintenance (refill) can run concurrently.` },
      { title: "Implementation challenges", body: `- Choosing the right order of debit and dispense and writing the compensation path.
- Exact change: bounded knapsack via backtracking over denominations, largest first.
- Keeping the state machine honest: illegal operations must raise, not silently succeed.
- Representing money as integers and never doing float arithmetic.` },
    ],
    reference: {
      nodes: [
        { id: "atm", label: "ATM\n- state: ATMState\n- card: Card\n+ insert_card(no)\n+ enter_pin(pin): bool\n+ withdraw(amt): Notes", kind: "class" },
        { id: "state", label: "ATMState\nIDLE\nCARD_INSERTED\nAUTHENTICATED", kind: "enum" },
        { id: "bank", label: "Bank\n- accounts: Map\n- cards: Map\n+ verify_pin(card, pin): bool\n+ debit(card, amt)\n+ credit(card, amt)", kind: "class" },
        { id: "acct", label: "Account\n- number: str\n- balance: int", kind: "class" },
        { id: "card", label: "Card\n- number: str\n- account_number: str\n- blocked: bool", kind: "class" },
        { id: "disp", label: "CashDispenser\n- notes: Map<int,int>\n+ can_dispense(amt): bool\n+ dispense(amt): Notes", kind: "class" },
        { id: "txn", label: "Transaction\n- id: str\n- type: TxnType\n- amount: int\n- status: TxnStatus", kind: "class" },
        { id: "cmd", label: "TransactionCommand\n+ execute(atm)", kind: "interface" },
        { id: "wd", label: "Withdrawal\n- amount: int\n+ execute(atm)", kind: "class" },
      ],
      edges: [
        { from: "atm", to: "state", label: "has 1" },
        { from: "atm", to: "bank", label: "uses" },
        { from: "atm", to: "disp", label: "has 1" },
        { from: "bank", to: "acct", label: "has 1..*" },
        { from: "bank", to: "card", label: "has 1..*" },
        { from: "card", to: "acct", label: "refers to" },
        { from: "atm", to: "txn", label: "creates" },
        { from: "wd", to: "cmd", label: "implements" },
        { from: "atm", to: "cmd", label: "uses" },
      ],
    },
    rubric: [
      { dimension: "Requirement coverage", keywords: ["withdraw", "deposit", "balance", "pin", "eject", "blocked"] },
      { dimension: "Class design", keywords: ["atm", "bank", "account", "card", "cashdispenser", "dispenser", "transaction"] },
      { dimension: "Design patterns", keywords: ["state", "atmstate", "chain of responsibility", "command", "facade"] },
      { dimension: "SOLID principles", keywords: ["single responsibility", "srp", "dependency inversion", "open/closed", "interface"] },
      { dimension: "Concurrency", keywords: ["lock", "atomic", "for update", "optimistic", "version", "race"] },
      { dimension: "Trade-offs", keywords: ["greedy", "backtracking", "compensate", "reversal", "rollback", "idempotent"] },
      { dimension: "Database design", keywords: ["accounts", "transactions", "txn_id", "balance", "index"] },
      { dimension: "API design", keywords: ["insert_card", "enter_pin", "withdraw", "transaction id", "atmerror"] },
    ],
    followUps: [
      "The dispenser jams after the bank confirmed the debit. Walk me through exactly what happens.",
      "The network times out on the debit call. Did the debit happen? How do you make retry safe?",
      "Why does greedy note selection fail, and what is the complexity of your exact-change search?",
      "Add a daily withdrawal limit. Where does that check live and why?",
      "Two ATMs withdraw from the same joint account at the same moment. Show the SQL that keeps the balance correct.",
      "How would you add fund transfer between accounts without editing the state classes?",
      "Where is the PIN verified, and how is it protected in transit?",
    ],
    code: {
      python: {
        starter: `from dataclasses import dataclass
from enum import Enum


class ATMError(Exception):
    """Raised for any rejected ATM operation (wrong state, blocked card, insufficient funds, no exact change)."""


class ATMState(Enum):
    IDLE = "IDLE"
    CARD_INSERTED = "CARD_INSERTED"
    AUTHENTICATED = "AUTHENTICATED"


@dataclass
class Account:
    number: str
    balance: int  # whole currency units, never floats


@dataclass
class Card:
    number: str
    account_number: str
    pin: str
    blocked: bool = False


class Bank:
    """The bank's core system. Owns balances and PIN verification."""
    MAX_PIN_ATTEMPTS = 3

    def __init__(self):
        raise NotImplementedError

    def add_account(self, account: Account) -> None:
        raise NotImplementedError

    def add_card(self, card: Card) -> None:
        raise NotImplementedError

    def is_blocked(self, card_number: str) -> bool:
        """Raise ATMError for unknown cards."""
        raise NotImplementedError

    def verify_pin(self, card_number: str, pin: str) -> bool:
        """True on match (resets failures). After MAX_PIN_ATTEMPTS consecutive failures the card is blocked."""
        raise NotImplementedError

    def balance(self, card_number: str) -> int:
        raise NotImplementedError

    def debit(self, card_number: str, amount: int) -> None:
        """Raise ATMError if funds are insufficient; balance unchanged in that case."""
        raise NotImplementedError

    def credit(self, card_number: str, amount: int) -> None:
        raise NotImplementedError


class CashDispenser:
    def __init__(self, notes: dict):
        """notes: {denomination: count}"""
        raise NotImplementedError

    def plan(self, amount: int):
        """Return {denomination: count} summing exactly to amount using available notes, or None. Not necessarily greedy."""
        raise NotImplementedError

    def dispense(self, amount: int) -> dict:
        """Remove notes for amount from inventory and return them. Raise ATMError if impossible."""
        raise NotImplementedError


class ATM:
    """Session controller. Public attribute \`state: ATMState\`."""

    def __init__(self, bank: Bank, dispenser: CashDispenser):
        raise NotImplementedError

    def insert_card(self, card_number: str) -> None:
        """Only in IDLE. Raise ATMError for blocked cards."""
        raise NotImplementedError

    def enter_pin(self, pin: str) -> bool:
        """Only in CARD_INSERTED. On success -> AUTHENTICATED. If the card becomes blocked, session ends (IDLE)."""
        raise NotImplementedError

    def balance(self) -> int:
        raise NotImplementedError

    def withdraw(self, amount: int) -> dict:
        """Only when AUTHENTICATED. Returns notes dispensed. Never debits if cash cannot be dispensed."""
        raise NotImplementedError

    def deposit(self, amount: int) -> None:
        raise NotImplementedError

    def eject_card(self) -> None:
        raise NotImplementedError
`,
        solution: `from dataclasses import dataclass
from enum import Enum
import threading


class ATMError(Exception):
    """Raised for any rejected ATM operation (wrong state, blocked card, insufficient funds, no exact change)."""


class ATMState(Enum):
    IDLE = "IDLE"
    CARD_INSERTED = "CARD_INSERTED"
    AUTHENTICATED = "AUTHENTICATED"


@dataclass
class Account:
    number: str
    balance: int


@dataclass
class Card:
    number: str
    account_number: str
    pin: str
    blocked: bool = False


class Bank:
    MAX_PIN_ATTEMPTS = 3

    def __init__(self):
        self._accounts = {}
        self._cards = {}
        self._failed = {}
        self._lock = threading.Lock()  # shared by every ATM in the network

    def add_account(self, account):
        self._accounts[account.number] = account

    def add_card(self, card):
        self._cards[card.number] = card

    def _card(self, card_number):
        card = self._cards.get(card_number)
        if card is None:
            raise ATMError("unknown card")
        return card

    def _account(self, card_number):
        return self._accounts[self._card(card_number).account_number]

    def is_blocked(self, card_number):
        return self._card(card_number).blocked

    def verify_pin(self, card_number, pin):
        with self._lock:
            card = self._card(card_number)
            if card.blocked:
                raise ATMError("card blocked")
            if card.pin == pin:
                self._failed[card_number] = 0
                return True
            self._failed[card_number] = self._failed.get(card_number, 0) + 1
            if self._failed[card_number] >= self.MAX_PIN_ATTEMPTS:
                card.blocked = True
            return False

    def balance(self, card_number):
        return self._account(card_number).balance

    def debit(self, card_number, amount):
        with self._lock:
            acct = self._account(card_number)
            if acct.balance < amount:
                raise ATMError("insufficient funds")
            acct.balance -= amount

    def credit(self, card_number, amount):
        with self._lock:
            self._account(card_number).balance += amount


class CashDispenser:
    def __init__(self, notes):
        self._notes = dict(notes)
        self._lock = threading.Lock()

    def plan(self, amount):
        denoms = sorted(self._notes, reverse=True)

        # shortcut: backtracking is exponential in #denominations; fine for the 3-5 an ATM holds.
        def go(i, left):
            if left == 0:
                return {}
            if i == len(denoms):
                return None
            d = denoms[i]
            for k in range(min(self._notes[d], left // d), -1, -1):
                rest = go(i + 1, left - k * d)
                if rest is not None:
                    if k:
                        rest[d] = k
                    return rest
            return None

        return go(0, amount) if amount > 0 else None

    def dispense(self, amount):
        with self._lock:
            notes = self.plan(amount)
            if notes is None:
                raise ATMError("cannot dispense exact amount")
            for d, k in notes.items():
                self._notes[d] -= k
            return notes


class ATM:
    def __init__(self, bank, dispenser):
        self._bank = bank
        self._dispenser = dispenser
        self._card = None
        self.state = ATMState.IDLE

    def _require(self, state):
        if self.state != state:
            raise ATMError(f"operation not allowed in {self.state.value}")

    def insert_card(self, card_number):
        self._require(ATMState.IDLE)
        if self._bank.is_blocked(card_number):
            raise ATMError("card blocked")
        self._card = card_number
        self.state = ATMState.CARD_INSERTED

    def enter_pin(self, pin):
        self._require(ATMState.CARD_INSERTED)
        if self._bank.verify_pin(self._card, pin):
            self.state = ATMState.AUTHENTICATED
            return True
        if self._bank.is_blocked(self._card):
            self.eject_card()
        return False

    def balance(self):
        self._require(ATMState.AUTHENTICATED)
        return self._bank.balance(self._card)

    def withdraw(self, amount):
        self._require(ATMState.AUTHENTICATED)
        if amount <= 0 or self._dispenser.plan(amount) is None:
            raise ATMError("cannot dispense exact amount")
        self._bank.debit(self._card, amount)
        try:
            return self._dispenser.dispense(amount)
        except Exception:
            self._bank.credit(self._card, amount)  # compensate: never debit without cash out
            raise

    def deposit(self, amount):
        self._require(ATMState.AUTHENTICATED)
        if amount <= 0:
            raise ATMError("invalid amount")
        self._bank.credit(self._card, amount)

    def eject_card(self):
        self._card = None
        self.state = ATMState.IDLE
`,
        tests: `def _setup(balance=1000, notes=None):
    bank = Bank()
    bank.add_account(Account("ACC1", balance))
    bank.add_card(Card("CARD1", "ACC1", "1234"))
    return ATM(bank, CashDispenser(notes or {500: 2, 200: 5, 100: 10}))


def _login(atm):
    atm.insert_card("CARD1")
    assert atm.enter_pin("1234")


def _raises(fn):
    try:
        fn()
    except ATMError:
        return
    raise AssertionError("expected ATMError")


def test_withdraw_dispenses_exact_notes_and_debits():
    atm = _setup()
    _login(atm)
    notes = atm.withdraw(700)
    assert sum(d * c for d, c in notes.items()) == 700
    assert atm.balance() == 300


def test_three_wrong_pins_block_card():
    atm = _setup()
    atm.insert_card("CARD1")
    for _ in range(3):
        assert atm.enter_pin("0000") is False
    assert atm.state == ATMState.IDLE
    _raises(lambda: atm.insert_card("CARD1"))


def test_correct_pin_resets_failed_attempts():
    atm = _setup()
    atm.insert_card("CARD1")
    assert not atm.enter_pin("0000")
    assert not atm.enter_pin("0000")
    assert atm.enter_pin("1234")
    atm.eject_card()
    atm.insert_card("CARD1")
    assert not atm.enter_pin("0000")
    assert atm.enter_pin("1234")


def test_insufficient_funds_rejected_balance_unchanged():
    atm = _setup(balance=300)
    _login(atm)
    _raises(lambda: atm.withdraw(500))
    assert atm.balance() == 300


def test_unmakeable_amount_rejected_without_debit():
    atm = _setup(notes={500: 1})
    _login(atm)
    _raises(lambda: atm.withdraw(300))
    assert atm.balance() == 1000


def test_exact_change_is_not_greedy():
    atm = _setup(notes={500: 1, 200: 3})
    _login(atm)
    assert atm.withdraw(600) == {200: 3}


def test_operations_require_authentication():
    atm = _setup()
    _raises(atm.balance)
    atm.insert_card("CARD1")
    _raises(lambda: atm.withdraw(100))
    _raises(lambda: atm.insert_card("CARD1"))


def test_deposit_then_eject_ends_session():
    atm = _setup()
    _login(atm)
    atm.deposit(250)
    assert atm.balance() == 1250
    atm.eject_card()
    assert atm.state == ATMState.IDLE
    _raises(atm.balance)
`,
      },
      java: `import java.util.*;

enum ATMState { IDLE, CARD_INSERTED, AUTHENTICATED }

class ATMException extends RuntimeException {
    ATMException(String msg) { super(msg); }
}

class Account {
    final String number; long balance;
    Account(String number, long balance) { this.number = number; this.balance = balance; }
}

class Card {
    final String number, accountNumber, pin; boolean blocked;
    Card(String number, String accountNumber, String pin) { this.number = number; this.accountNumber = accountNumber; this.pin = pin; }
}

class Bank {
    static final int MAX_PIN_ATTEMPTS = 3;
    void addAccount(Account a) { throw new UnsupportedOperationException("TODO"); }
    void addCard(Card c) { throw new UnsupportedOperationException("TODO"); }
    boolean verifyPin(String cardNo, String pin) { throw new UnsupportedOperationException("TODO"); }
    long balance(String cardNo) { throw new UnsupportedOperationException("TODO"); }
    void debit(String cardNo, long amount) { throw new UnsupportedOperationException("TODO"); }
    void credit(String cardNo, long amount) { throw new UnsupportedOperationException("TODO"); }
}

class CashDispenser {
    private final TreeMap<Integer, Integer> notes = new TreeMap<>(Comparator.reverseOrder());
    CashDispenser(Map<Integer, Integer> initial) { notes.putAll(initial); }
    Map<Integer, Integer> plan(long amount) { throw new UnsupportedOperationException("TODO"); }
    Map<Integer, Integer> dispense(long amount) { throw new UnsupportedOperationException("TODO"); }
}

class ATM {
    private final Bank bank; private final CashDispenser dispenser;
    ATMState state = ATMState.IDLE;
    ATM(Bank bank, CashDispenser dispenser) { this.bank = bank; this.dispenser = dispenser; }
    void insertCard(String cardNo) { throw new UnsupportedOperationException("TODO"); }
    boolean enterPin(String pin) { throw new UnsupportedOperationException("TODO"); }
    long balance() { throw new UnsupportedOperationException("TODO"); }
    Map<Integer, Integer> withdraw(long amount) { throw new UnsupportedOperationException("TODO"); }
    void deposit(long amount) { throw new UnsupportedOperationException("TODO"); }
    void ejectCard() { throw new UnsupportedOperationException("TODO"); }
}

public class Main {
    public static void main(String[] args) {
        ATM atm = new ATM(new Bank(), new CashDispenser(Map.of(500, 2, 200, 5)));
        System.out.println("ATM ready, state = " + atm.state);
    }
}
`,
      cpp: `#include <iostream>
#include <map>
#include <stdexcept>
#include <string>
#include <unordered_map>

enum class ATMState { IDLE, CARD_INSERTED, AUTHENTICATED };

struct ATMError : std::runtime_error { using std::runtime_error::runtime_error; };

struct Account { std::string number; long long balance; };
struct Card { std::string number, accountNumber, pin; bool blocked = false; };

class Bank {
public:
    static constexpr int MAX_PIN_ATTEMPTS = 3;
    void addAccount(const Account&) { throw std::logic_error("TODO"); }
    void addCard(const Card&) { throw std::logic_error("TODO"); }
    bool verifyPin(const std::string&, const std::string&) { throw std::logic_error("TODO"); }
    long long balance(const std::string&) { throw std::logic_error("TODO"); }
    void debit(const std::string&, long long) { throw std::logic_error("TODO"); }
    void credit(const std::string&, long long) { throw std::logic_error("TODO"); }
private:
    std::unordered_map<std::string, Account> accounts_;
    std::unordered_map<std::string, Card> cards_;
};

class CashDispenser {
public:
    explicit CashDispenser(std::map<int, int, std::greater<int>> notes) : notes_(std::move(notes)) {}
    std::map<int, int> plan(long long) { throw std::logic_error("TODO"); }
    std::map<int, int> dispense(long long) { throw std::logic_error("TODO"); }
private:
    std::map<int, int, std::greater<int>> notes_;
};

class ATM {
public:
    ATM(Bank& bank, CashDispenser& dispenser) : bank_(bank), dispenser_(dispenser) {}
    void insertCard(const std::string&) { throw std::logic_error("TODO"); }
    bool enterPin(const std::string&) { throw std::logic_error("TODO"); }
    long long balance() { throw std::logic_error("TODO"); }
    std::map<int, int> withdraw(long long) { throw std::logic_error("TODO"); }
    void deposit(long long) { throw std::logic_error("TODO"); }
    void ejectCard() { throw std::logic_error("TODO"); }
    ATMState state = ATMState::IDLE;
private:
    Bank& bank_;
    CashDispenser& dispenser_;
};

int main() {
    Bank bank;
    CashDispenser dispenser({{500, 2}, {200, 5}});
    ATM atm(bank, dispenser);
    std::cout << "ATM ready" << std::endl;
}
`,
    },
    next: ["elevator", "payment-system"],
  },
  {
    slug: "chess",
    kind: 'LLD',
    title: "Chess Game",
    difficulty: "Hard",
    tags: ["oop", "design-patterns", "factory-pattern", "solid", "extensibility"],
    companies: ["Amazon", "Microsoft", "Google", "Adobe", "Salesforce"],
    summary: "Model a two-player chess game with legal-move validation, check, checkmate and stalemate detection.",
    statement: `Design a **two-player chess game**. Players alternate moves on an 8x8 board; the system validates every move against the rules for each piece type, rejects moves that leave the mover's own king in check, and detects **check**, **checkmate** and **stalemate**.

The interviewer cares less about chess trivia and more about how you distribute behaviour: who knows how a knight moves, who knows whether a square is attacked, and how a move is validated without duplicating logic. Castling and en passant may be deferred, but your design must show where they would go.`,
    functional: [
      "Initialise the standard starting position; also support loading a custom position.",
      "Players alternate turns; moving out of turn is rejected.",
      "Each piece type validates its own movement (sliding pieces cannot jump; knights can).",
      "Captures remove the opponent piece; a player cannot capture their own piece.",
      "Reject any move that leaves the mover's king in check (pins, moving into check).",
      "Detect check, checkmate and stalemate after every move; no moves after game over.",
      "Pawn: single/double step, diagonal capture, promotion (to queen by default).",
      "Keep a move history (for undo, PGN export, threefold repetition later).",
    ],
    nonFunctional: [
      "Correctness first: move legality is the core invariant.",
      "Extensibility: add castling, en passant, chess variants or new piece types without rewriting Game.",
      "Testability: positions can be constructed directly, without replaying games.",
      "Performance: legal-move generation fast enough for an AI opponent to search thousands of positions.",
      "Separation of game engine from UI and transport (online play, clocks).",
    ],
    clarifyingQuestions: [
      { q: "Do we need castling, en passant and under-promotion?", a: "Deferred; show where they plug in. Promotion auto-queens." },
      { q: "Human vs human only, or an AI opponent?", a: "Human vs human; the Player abstraction should allow a bot later." },
      { q: "Do we need clocks / time control?", a: "Out of scope for the engine; a separate GameClock could wrap it." },
      { q: "Draw rules (50-move, threefold repetition, insufficient material)?", a: "Only stalemate is required; history makes the rest possible." },
      { q: "How are moves input?", a: "Coordinate notation: source and destination squares like \"e2\", \"e4\"." },
      { q: "Online multiplayer?", a: "Not now, but the engine should be a pure model the server can host." },
    ],
    hints: [
      "Write down the rules every move must pass, from cheapest to most expensive check.",
      "Core nouns: Game, Board, Piece (with one subclass per type), Player, Move, Color, GameStatus.",
      "Board owns squares; Game owns Board, players, turn and history; each Piece only knows its movement shape.",
      "Polymorphism over switch statements: Piece.candidate_moves(board, from). A Factory builds pieces from letters. Rook/Bishop/Queen share a SlidingPiece base.",
      "Legality = candidate move AND own king not attacked after making it on a copy of the board. Separate \"attacks\" from \"moves\" for pawns.",
      "Checkmate = in check and no legal move; stalemate = not in check and no legal move. Castling and en passant become special Move types that know how to apply themselves (Command pattern, which also gives you undo).",
    ],
    sections: [
      { title: "Entities and classes", body: `- **Game**: turn, status, history; entry point \`move(src, dst)\`.
- **Board**: 8x8 grid of squares; \`get\`, \`put\`, \`is_attacked(square, by_color)\`, \`king_position(color)\`, \`copy()\`.
- **Piece** (abstract): color, \`candidate_moves(board, pos)\`, \`attacks(board, pos)\`.
- **King, Queen, Rook, Bishop, Knight, Pawn**: concrete movement rules. Queen/Rook/Bishop extend **SlidingPiece** with direction vectors.
- **Move**: from, to, moved piece, captured piece, promotion; the unit of history and undo.
- **Player**: color and identity (human or bot).
- **Color**, **GameStatus** (ACTIVE, CHECK, CHECKMATE, STALEMATE): enums.` },
      { title: "Class relationships", body: `- Game *has* one Board, two Players and a list of Moves.
- Board *has* 0..32 Pieces positioned on squares.
- King, Knight, Pawn *extend* Piece; Rook, Bishop, Queen *extend* SlidingPiece which *extends* Piece.
- Game *uses* a PieceFactory to set up positions; Move *references* the Pieces it moved and captured.` },
      { title: "Design patterns", body: `- **Template Method / inheritance**: \`SlidingPiece\` implements ray-walking once; subclasses only supply directions.
- **Factory**: \`"N" -> Knight(WHITE)\` for FEN/setup parsing.
- **Command**: each \`Move\` can \`apply(board)\` and \`undo(board)\`; special moves (castling, en passant) are Move subclasses.
- **Strategy**: \`Player.choose_move(game)\` lets humans, bots and remote players share one interface.
- **Observer**: UI and clock subscribe to move events.` },
      { title: "SOLID principles", body: `- **SRP**: pieces know geometry; Board knows occupancy and attacks; Game knows turns and legality.
- **OCP**: a new piece (e.g. fairy chess Archbishop) is a new class plus a factory entry.
- **LSP**: every Piece returns pseudo-legal moves with the same contract; Game never type-checks pieces (except the King lookup).
- **DIP**: Game depends on Player abstraction, not on a console or socket.` },
      { title: "API design", body: `\`\`\`python
game = Game()                       # standard position
game = Game({"e1": "K", "e8": "k", "a1": "R"}, turn=Color.WHITE)
game.move("e2", "e4")               # raises InvalidMoveError
game.legal_moves("g1")              # ["f3", "h3"]
game.piece_at("e4")                 # "P" (upper = white)
game.status()                       # GameStatus.CHECK
\`\`\`
For online play: \`POST /games/{id}/moves {from, to, promotion}\` with the expected move number for optimistic concurrency; \`GET /games/{id}\` returns FEN + status.` },
      { title: "Database schema", body: `\`\`\`sql
games(id PK, white_player_id, black_player_id, status, current_fen, move_count, version, created_at)
moves(game_id FK, ply INT, from_sq CHAR(2), to_sq CHAR(2), promotion CHAR(1), san VARCHAR, created_at,
      PRIMARY KEY (game_id, ply))
players(id PK, name, rating)
\`\`\`
\`current_fen\` is a denormalised snapshot for fast load; \`moves\` is the source of truth for replay. Index \`games(white_player_id)\`, \`games(black_player_id)\` for history pages.` },
      { title: "Edge cases", body: `- Pinned piece moving off the pin line exposes the king.
- King moving into a square attacked by a pawn (pawn attacks differ from pawn moves).
- Double step through an occupied square; capturing straight ahead with a pawn.
- Stalemate vs checkmate: same "no legal moves", different check status.
- Discovered check after a capture; promotion that delivers check.
- Moves after the game ended; input like "z9" or the same source and destination.` },
      { title: "Concurrency considerations", body: `- A single game is mutated by one move at a time: serialise moves per game (actor per game, or a row lock / version check on \`games\`).
- Reject a move whose \`expected_ply\` does not match, which handles double-submits and races between two tabs.
- Board copies used for legality checks are private, so validation is lock-free and parallelisable for AI search.
- Clocks: a server-side timer per game; flagging and the last move can race, so decide the winner by server timestamp.` },
      { title: "Implementation challenges", body: `- Avoiding duplicate logic between "can this piece move here" and "is this square attacked".
- Validating "does not leave king in check" cheaply: simulate on a copy (simple) or make/unmake moves in place (fast).
- Keeping special moves out of the core loop: castling needs history (has the king moved?), en passant needs the last move.
- Representing the board: dict of squares (clear) vs 0x88 / bitboards (fast for engines).` },
    ],
    reference: {
      nodes: [
        { id: "game", label: "Game\n- board: Board\n- turn: Color\n- history: List<Move>\n+ move(src, dst)\n+ status(): GameStatus", kind: "class" },
        { id: "player", label: "Player\n- color: Color\n+ choose_move(game): Move", kind: "class" },
        { id: "board", label: "Board\n- grid: Map<Square, Piece>\n+ is_attacked(sq, by): bool\n+ king_position(c): Square\n+ copy(): Board", kind: "class" },
        { id: "move", label: "Move\n- src, dst: Square\n- captured: Piece\n+ apply(board)\n+ undo(board)", kind: "class" },
        { id: "piece", label: "Piece\n- color: Color\n+ candidate_moves(board, pos)\n+ attacks(board, pos)", kind: "class" },
        { id: "slide", label: "SlidingPiece\n- directions: List<Vec>", kind: "class" },
        { id: "king", label: "King", kind: "class" },
        { id: "knight", label: "Knight", kind: "class" },
        { id: "pawn", label: "Pawn\n+ attacks(board, pos)", kind: "class" },
        { id: "queen", label: "Queen / Rook / Bishop", kind: "class" },
        { id: "color", label: "Color\nWHITE\nBLACK", kind: "enum" },
        { id: "status", label: "GameStatus\nACTIVE\nCHECK\nCHECKMATE\nSTALEMATE", kind: "enum" },
      ],
      edges: [
        { from: "game", to: "board", label: "has 1" },
        { from: "game", to: "player", label: "has 2" },
        { from: "game", to: "move", label: "has 0..*" },
        { from: "board", to: "piece", label: "has 0..32" },
        { from: "slide", to: "piece", label: "extends" },
        { from: "king", to: "piece", label: "extends" },
        { from: "knight", to: "piece", label: "extends" },
        { from: "pawn", to: "piece", label: "extends" },
        { from: "queen", to: "slide", label: "extends" },
        { from: "piece", to: "color", label: "uses" },
        { from: "game", to: "status", label: "uses" },
      ],
    },
    rubric: [
      { dimension: "Requirement coverage", keywords: ["check", "checkmate", "stalemate", "turn", "promotion", "capture"] },
      { dimension: "Class design", keywords: ["game", "board", "piece", "king", "knight", "pawn", "move", "player"] },
      { dimension: "Design patterns", keywords: ["polymorphism", "factory", "command", "template method", "strategy", "slidingpiece"] },
      { dimension: "SOLID principles", keywords: ["open/closed", "single responsibility", "liskov", "srp", "abstract"] },
      { dimension: "Trade-offs", keywords: ["copy", "make/unmake", "bitboard", "pseudo-legal", "simulate", "undo"] },
      { dimension: "API design", keywords: ["move(", "legal_moves", "status", "invalidmove", "fen"] },
      { dimension: "Concurrency", keywords: ["version", "expected ply", "serialize", "lock", "optimistic"] },
      { dimension: "Database design", keywords: ["games", "moves", "ply", "fen", "index"] },
    ],
    followUps: [
      "Where does castling logic live? It needs history and attack information; show the class.",
      "How do you implement undo, and what must a Move remember to make undo exact?",
      "Your legality check copies the board for every candidate move. What does that cost and how would an engine avoid it?",
      "Add threefold repetition detection. What do you hash and where do you store it?",
      "How would you support Chess960 or a fairy piece without editing Game?",
      "Two clients submit a move for the same game at the same time. What happens?",
      "Why is Pawn.attacks different from Pawn.candidate_moves, and what bug appears if you merge them?",
    ],
    code: {
      python: {
        starter: `from enum import Enum


class Color(Enum):
    WHITE = "w"
    BLACK = "b"


class GameStatus(Enum):
    ACTIVE = "ACTIVE"
    CHECK = "CHECK"
    CHECKMATE = "CHECKMATE"
    STALEMATE = "STALEMATE"


class InvalidMoveError(Exception):
    pass


class Piece:
    """Abstract piece. Subclasses: King, Queen, Rook, Bishop, Knight, Pawn."""

    def __init__(self, color: Color):
        self.color = color

    def candidate_moves(self, board, pos):
        """Pseudo-legal destination squares as (file, rank) 0-based tuples; ignores own-king safety."""
        raise NotImplementedError

    def attacks(self, board, pos):
        """Squares this piece attacks (differs from candidate_moves only for pawns)."""
        return self.candidate_moves(board, pos)


class Board:
    def get(self, pos):
        """Piece at (file, rank) or None."""
        raise NotImplementedError

    def is_attacked(self, pos, by: Color) -> bool:
        raise NotImplementedError


class Game:
    """Squares use algebraic notation "a1".."h8". Pieces as letters: KQRBNP white, kqrbnp black.
    Castling and en passant are out of scope; pawns auto-promote to queen."""

    def __init__(self, setup: dict = None, turn: Color = Color.WHITE):
        """setup: {"e1": "K", ...}; None means the standard starting position. Public attribute \`turn\`."""
        raise NotImplementedError

    def piece_at(self, square: str):
        """Letter of the piece on square, or None."""
        raise NotImplementedError

    def legal_moves(self, square: str) -> list:
        """Sorted list of destination squares legal for the piece on square."""
        raise NotImplementedError

    def move(self, src: str, dst: str) -> None:
        """Apply a legal move and switch turns. Raise InvalidMoveError otherwise (incl. after game over)."""
        raise NotImplementedError

    def status(self) -> GameStatus:
        """Status for the side to move."""
        raise NotImplementedError
`,
        solution: `from enum import Enum


class Color(Enum):
    WHITE = "w"
    BLACK = "b"

    def other(self):
        return Color.BLACK if self is Color.WHITE else Color.WHITE


class GameStatus(Enum):
    ACTIVE = "ACTIVE"
    CHECK = "CHECK"
    CHECKMATE = "CHECKMATE"
    STALEMATE = "STALEMATE"


class InvalidMoveError(Exception):
    pass


def _inside(f, r):
    return 0 <= f < 8 and 0 <= r < 8


class Piece:
    letter = "?"

    def __init__(self, color):
        self.color = color

    def symbol(self):
        return self.letter if self.color is Color.WHITE else self.letter.lower()

    def candidate_moves(self, board, pos):
        raise NotImplementedError

    def attacks(self, board, pos):
        return self.candidate_moves(board, pos)

    def _can_land(self, board, sq):
        other = board.get(sq)
        return other is None or other.color is not self.color


class SlidingPiece(Piece):
    directions = ()

    def candidate_moves(self, board, pos):
        out = []
        for df, dr in self.directions:
            f, r = pos[0] + df, pos[1] + dr
            while _inside(f, r):
                if board.get((f, r)) is None:
                    out.append((f, r))
                else:
                    if self._can_land(board, (f, r)):
                        out.append((f, r))
                    break
                f, r = f + df, r + dr
        return out


class Rook(SlidingPiece):
    letter = "R"
    directions = ((1, 0), (-1, 0), (0, 1), (0, -1))


class Bishop(SlidingPiece):
    letter = "B"
    directions = ((1, 1), (1, -1), (-1, 1), (-1, -1))


class Queen(SlidingPiece):
    letter = "Q"
    directions = Rook.directions + Bishop.directions


class _StepPiece(Piece):
    steps = ()

    def candidate_moves(self, board, pos):
        out = []
        for df, dr in self.steps:
            sq = (pos[0] + df, pos[1] + dr)
            if _inside(*sq) and self._can_land(board, sq):
                out.append(sq)
        return out


class Knight(_StepPiece):
    letter = "N"
    steps = ((1, 2), (2, 1), (2, -1), (1, -2), (-1, -2), (-2, -1), (-2, 1), (-1, 2))


class King(_StepPiece):
    letter = "K"
    steps = Queen.directions


class Pawn(Piece):
    letter = "P"

    def _dir(self):
        return 1 if self.color is Color.WHITE else -1

    def attacks(self, board, pos):
        r = pos[1] + self._dir()
        return [(pos[0] + df, r) for df in (-1, 1) if _inside(pos[0] + df, r)]

    def candidate_moves(self, board, pos):
        d = self._dir()
        out = []
        one = (pos[0], pos[1] + d)
        if _inside(*one) and board.get(one) is None:
            out.append(one)
            two = (pos[0], pos[1] + 2 * d)
            start = 1 if self.color is Color.WHITE else 6
            if pos[1] == start and board.get(two) is None:
                out.append(two)
        for sq in self.attacks(board, pos):
            target = board.get(sq)
            if target is not None and target.color is not self.color:
                out.append(sq)
        return out


PIECES = {cls.letter: cls for cls in (King, Queen, Rook, Bishop, Knight, Pawn)}


def make_piece(letter):
    """Factory: 'N' -> white Knight, 'n' -> black Knight."""
    return PIECES[letter.upper()](Color.WHITE if letter.isupper() else Color.BLACK)


def parse_square(sq):
    if not isinstance(sq, str) or len(sq) != 2 or sq[0] not in "abcdefgh" or sq[1] not in "12345678":
        raise InvalidMoveError(f"bad square {sq!r}")
    return ord(sq[0]) - 97, int(sq[1]) - 1


def square_name(pos):
    return "abcdefgh"[pos[0]] + str(pos[1] + 1)


class Board:
    def __init__(self, grid=None):
        self._grid = dict(grid or {})

    @classmethod
    def standard(cls):
        setup = {}
        for i, letter in enumerate("RNBQKBNR"):
            f = "abcdefgh"[i]
            setup[f + "1"], setup[f + "2"] = letter, "P"
            setup[f + "8"], setup[f + "7"] = letter.lower(), "p"
        return cls.from_setup(setup)

    @classmethod
    def from_setup(cls, setup):
        return cls({parse_square(sq): make_piece(letter) for sq, letter in setup.items()})

    def get(self, pos):
        return self._grid.get(pos)

    def copy(self):
        return Board(self._grid)

    def pieces(self, color):
        return [(pos, p) for pos, p in self._grid.items() if p.color is color]

    def king_position(self, color):
        for pos, p in self.pieces(color):
            if isinstance(p, King):
                return pos
        return None

    def is_attacked(self, pos, by):
        return any(pos in p.attacks(self, at) for at, p in self.pieces(by))

    def apply(self, src, dst):
        piece = self._grid.pop(src)
        if isinstance(piece, Pawn) and dst[1] in (0, 7):
            piece = Queen(piece.color)
        self._grid[dst] = piece


class Game:
    def __init__(self, setup=None, turn=Color.WHITE):
        self.board = Board.from_setup(setup) if setup else Board.standard()
        self.turn = turn
        self.history = []

    def piece_at(self, square):
        p = self.board.get(parse_square(square))
        return p.symbol() if p else None

    def _safe_after(self, src, dst, color):
        trial = self.board.copy()
        trial.apply(src, dst)
        king = trial.king_position(color)
        return king is None or not trial.is_attacked(king, color.other())

    def _legal(self, src):
        piece = self.board.get(src)
        if piece is None:
            return []
        return [d for d in piece.candidate_moves(self.board, src) if self._safe_after(src, d, piece.color)]

    def legal_moves(self, square):
        return sorted(square_name(d) for d in self._legal(parse_square(square)))

    def _has_any_move(self, color):
        return any(self._legal(pos) for pos, _ in self.board.pieces(color))

    def status(self):
        king = self.board.king_position(self.turn)
        in_check = king is not None and self.board.is_attacked(king, self.turn.other())
        if self._has_any_move(self.turn):
            return GameStatus.CHECK if in_check else GameStatus.ACTIVE
        return GameStatus.CHECKMATE if in_check else GameStatus.STALEMATE

    def move(self, src, dst):
        if self.status() in (GameStatus.CHECKMATE, GameStatus.STALEMATE):
            raise InvalidMoveError("game over")
        s, d = parse_square(src), parse_square(dst)
        piece = self.board.get(s)
        if piece is None or piece.color is not self.turn:
            raise InvalidMoveError("no piece of the side to move on " + src)
        if d not in self._legal(s):
            raise InvalidMoveError(f"illegal move {src}{dst}")
        self.history.append((src, dst, self.board.get(d)))
        self.board.apply(s, d)
        self.turn = self.turn.other()
`,
        tests: `def _raises(fn):
    try:
        fn()
    except InvalidMoveError:
        return
    raise AssertionError("expected InvalidMoveError")


def test_opening_double_step_and_turns():
    g = Game()
    g.move("e2", "e4")
    assert g.piece_at("e4") == "P" and g.piece_at("e2") is None
    assert g.turn == Color.BLACK
    assert g.status() == GameStatus.ACTIVE


def test_wrong_turn_and_empty_square_rejected():
    g = Game()
    _raises(lambda: g.move("e7", "e5"))
    _raises(lambda: g.move("e4", "e5"))


def test_knight_moves_and_blocked_sliders():
    g = Game()
    assert g.legal_moves("g1") == ["f3", "h3"]
    _raises(lambda: g.move("g1", "g3"))
    _raises(lambda: g.move("a1", "a3"))
    _raises(lambda: g.move("f1", "c4"))
    g.move("g1", "f3")
    assert g.piece_at("f3") == "N"


def test_pawn_capture():
    g = Game()
    g.move("e2", "e4"); g.move("e7", "e5")
    _raises(lambda: g.move("e4", "e5"))  # pawns never capture straight ahead
    g = Game()
    g.move("e2", "e4"); g.move("d7", "d5"); g.move("e4", "d5")
    assert g.piece_at("d5") == "P"


def test_fools_mate_is_checkmate_and_ends_game():
    g = Game()
    for a, b in [("f2", "f3"), ("e7", "e5"), ("g2", "g4"), ("d8", "h4")]:
        g.move(a, b)
    assert g.status() == GameStatus.CHECKMATE
    _raises(lambda: g.move("a2", "a3"))


def test_pinned_piece_cannot_expose_king():
    g = Game({"e1": "K", "e2": "R", "e8": "r", "a8": "k"})
    _raises(lambda: g.move("e2", "a2"))
    g.move("e2", "e5")
    assert g.piece_at("e5") == "R"


def test_check_must_be_resolved():
    g = Game({"e1": "K", "e8": "k", "a1": "R", "h7": "p"})
    g.move("a1", "a8")
    assert g.status() == GameStatus.CHECK
    _raises(lambda: g.move("h7", "h6"))
    g.move("e8", "e7")
    assert g.status() == GameStatus.ACTIVE


def test_stalemate_and_promotion():
    g = Game({"a8": "k", "c6": "Q", "h1": "K"})
    g.move("c6", "b6")
    assert g.status() == GameStatus.STALEMATE
    g = Game({"a7": "P", "e1": "K", "h5": "k"})
    g.move("a7", "a8")
    assert g.piece_at("a8") == "Q"
`,
      },
      java: `import java.util.*;

enum Color { WHITE, BLACK }
enum GameStatus { ACTIVE, CHECK, CHECKMATE, STALEMATE }

class InvalidMoveException extends RuntimeException {
    InvalidMoveException(String msg) { super(msg); }
}

abstract class Piece {
    final Color color;
    Piece(Color color) { this.color = color; }
    /** Pseudo-legal destinations as {file, rank}; ignores own-king safety. */
    abstract List<int[]> candidateMoves(Board board, int file, int rank);
    List<int[]> attacks(Board board, int file, int rank) { return candidateMoves(board, file, rank); }
}

class Knight extends Piece {
    Knight(Color c) { super(c); }
    List<int[]> candidateMoves(Board b, int f, int r) { throw new UnsupportedOperationException("TODO"); }
}

class Pawn extends Piece {
    Pawn(Color c) { super(c); }
    List<int[]> candidateMoves(Board b, int f, int r) { throw new UnsupportedOperationException("TODO"); }
}

class Board {
    private final Piece[][] grid = new Piece[8][8];
    Piece get(int file, int rank) { return grid[file][rank]; }
    boolean isAttacked(int file, int rank, Color by) { throw new UnsupportedOperationException("TODO"); }
}

class Game {
    final Board board = new Board();
    Color turn = Color.WHITE;
    void move(String src, String dst) { throw new UnsupportedOperationException("TODO"); }
    List<String> legalMoves(String square) { throw new UnsupportedOperationException("TODO"); }
    GameStatus status() { throw new UnsupportedOperationException("TODO"); }
}

public class Main {
    public static void main(String[] args) {
        Game game = new Game();
        System.out.println("Chess starter, " + game.turn + " to move");
    }
}
`,
      cpp: `#include <array>
#include <iostream>
#include <memory>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

enum class Color { WHITE, BLACK };
enum class GameStatus { ACTIVE, CHECK, CHECKMATE, STALEMATE };
using Square = std::pair<int, int>;  // file, rank (0-based)

struct InvalidMove : std::runtime_error { using std::runtime_error::runtime_error; };

class Board;

class Piece {
public:
    explicit Piece(Color c) : color(c) {}
    virtual ~Piece() = default;
    virtual std::vector<Square> candidateMoves(const Board& b, Square from) const = 0;
    virtual std::vector<Square> attacks(const Board& b, Square from) const { return candidateMoves(b, from); }
    Color color;
};

class Knight : public Piece {
public:
    using Piece::Piece;
    std::vector<Square> candidateMoves(const Board&, Square) const override { throw std::logic_error("TODO"); }
};

class Board {
public:
    const Piece* get(Square s) const { return grid_[s.first][s.second].get(); }
    bool isAttacked(Square, Color) const { throw std::logic_error("TODO"); }
private:
    std::array<std::array<std::unique_ptr<Piece>, 8>, 8> grid_;
};

class Game {
public:
    void move(const std::string&, const std::string&) { throw std::logic_error("TODO"); }
    std::vector<std::string> legalMoves(const std::string&) { throw std::logic_error("TODO"); }
    GameStatus status() const { throw std::logic_error("TODO"); }
    Color turn = Color::WHITE;
private:
    Board board_;
};

int main() {
    Game game;
    std::cout << "Chess starter, white to move: " << (game.turn == Color::WHITE) << std::endl;
}
`,
    },
    next: ["snake-ladder", "elevator"],
  },
  {
    slug: "snake-ladder",
    kind: 'LLD',
    title: "Snake and Ladder",
    difficulty: "Easy",
    tags: ["oop", "solid", "strategy-pattern", "extensibility"],
    companies: ["Amazon", "Flipkart", "Swiggy", "PhonePe", "Zomato"],
    summary: "Model a configurable Snake and Ladder game with pluggable dice, validated boards and deterministic tests.",
    statement: `Design a **Snake and Ladder** game for N players. The board has cells 1..N (usually 100), some snakes (head -> tail, moving down) and ladders (start -> end, moving up). Players take turns rolling a die and move forward; landing on a snake head or ladder start teleports them. The first player to land **exactly** on the last cell wins.

It is a warm-up problem, so the bar is clean modelling: board configuration validated up front, dice that can be swapped (and faked in tests), a game loop with no hidden global state, and obvious extension points for rule variants.`,
    functional: [
      "Configure board size, snakes and ladders; reject invalid configurations.",
      "Support 2 or more players who take turns in a fixed order.",
      "Roll a die (default six faces) and advance the current player.",
      "Apply a snake or ladder when a player lands on its start cell.",
      "A roll that overshoots the last cell leaves the player where they are.",
      "Declare the winner on exact landing; reject further turns once the game is over.",
      "Expose each player's position and the turn log.",
    ],
    nonFunctional: [
      "Deterministic and testable: dice is injected, no hidden randomness.",
      "Extensible rules: extra turn on six, multiple dice, \"kill\" on collision without editing Game.",
      "Configuration validated once, so the game loop never sees an impossible board.",
      "Simple enough to run thousands of simulated games per second (for odds analysis).",
    ],
    clarifyingQuestions: [
      { q: "Is exact landing on the last cell required?", a: "Yes; an overshooting roll forfeits the move." },
      { q: "Does rolling a six grant an extra turn?", a: "Not by default; design so it can be enabled as a rule." },
      { q: "Can two players occupy the same cell?", a: "Yes, no collision rule." },
      { q: "Can a snake tail or ladder end land on another snake/ladder?", a: "Disallow it in validation to avoid chains and cycles." },
      { q: "Where do players start?", a: "Off-board at position 0; the first roll moves them onto the board." },
      { q: "How many dice?", a: "One six-faced die, but the Dice abstraction should allow more." },
    ],
    hints: [
      "Separate configuration (the board) from runtime state (players, whose turn).",
      "Entities: Board, Snake, Ladder (or a single Jump), Player, Dice, Game.",
      "Game has a Board, a Dice and an ordered queue of Players. Snakes and ladders are both a map from start cell to end cell.",
      "Make Dice an interface (Strategy) so tests inject a fixed sequence and variants inject multiple dice.",
      "Validate on construction: start/end within the board, snake heads above tails, no jump on cell 1 or the last cell, no overlapping starts, no jump ending on another start.",
      "Rule variants (extra turn on six, three sixes forfeits) are a pluggable TurnRule; multi-game hosting needs one Game instance per room and a lock per game.",
    ],
    sections: [
      { title: "Entities and classes", body: `- **Board**: size plus a \`jumps: dict[int, int]\` built from snakes and ladders; \`destination(cell)\`.
- **Snake / Ladder**: value objects (start, end); same shape, different direction constraint.
- **Player**: name, position.
- **Dice** (interface): \`roll() -> int\`; \`RandomDice(faces, rng)\`, test doubles return a fixed sequence.
- **Game**: board, dice, players in turn order, winner; \`play_turn()\`.
- **TurnResult**: who moved, the roll, the final position (returned and logged).` },
      { title: "Class relationships", body: `- Game *has* one Board, one Dice and 2..* Players (composition for Board, association for Dice).
- Board *has* 0..* Snakes and 0..* Ladders.
- RandomDice *implements* Dice.
- Game *creates* TurnResults.` },
      { title: "Design patterns", body: `- **Strategy**: \`Dice\` (random, fixed, multiple dice) and optional \`TurnRule\` for variants.
- **Builder / factory** for boards: \`Board(size, snakes, ladders)\` validates once; a \`BoardFactory.random(size, n_snakes, n_ladders, rng)\` can generate fair boards.
- **Observer** for UI or commentary hooks on each \`TurnResult\`.
- Unifying snakes and ladders into one \`jumps\` map is a deliberate simplification: the board does not care about direction once validated.` },
      { title: "SOLID principles", body: `- **SRP**: Board validates and resolves cells; Game owns turn order; Dice owns randomness.
- **OCP**: new dice or turn rules are new classes injected into Game.
- **DIP**: Game depends on the \`Dice\` abstraction, which is exactly what makes it testable.
- **LSP**: any Dice returns an int in its declared range; Game never checks the dice type.` },
      { title: "API design", body: `\`\`\`python
board = Board(100, snakes={99: 54, 70: 55}, ladders={2: 38, 8: 31})
game = Game(board, ["alice", "bob"], RandomDice())
name, roll, pos = game.play_turn()
game.positions()    # {"alice": 38, "bob": 0}
game.winner         # None until someone lands on 100
\`\`\`
As a service: \`POST /games {board, players}\`, \`POST /games/{id}/turns\` (server rolls, never the client), \`GET /games/{id}\`.` },
      { title: "Database schema", body: `\`\`\`sql
boards(id PK, size INT, jumps JSON)          -- {"99": 54, "2": 38}
games(id PK, board_id FK, status, current_turn INT, winner_player_id, version INT)
game_players(game_id FK, seat INT, player_id, position INT, PRIMARY KEY(game_id, seat))
turns(game_id FK, turn_no INT, seat INT, roll INT, from_pos INT, to_pos INT, PRIMARY KEY(game_id, turn_no))
\`\`\`
\`turns\` is an append-only log for replay and dispute resolution.` },
      { title: "Edge cases", body: `- Overshoot: at 97 on a 100 board, rolling 5 forfeits the move.
- Snake on the last cell or ladder on cell 1 (invalid).
- Snake whose tail is a ladder start (chains, possible infinite loop): rejected.
- A cell that is both a snake head and a ladder start: rejected.
- Fewer than two players; duplicate player names.
- Turns requested after the game is over.` },
      { title: "Concurrency considerations", body: `- One game is a sequential state machine: serialise \`play_turn\` per game (lock, actor, or \`version\` check on \`games\`).
- The server rolls the dice; never trust a client-supplied roll.
- Idempotent turn submission: clients send \`turn_no\`; a duplicate request returns the stored result.
- Many games run independently, so scale out by sharding on game id; no shared mutable state.` },
      { title: "Implementation challenges", body: `- Designing validation that rules out cycles without a graph search (forbid a jump ending on another jump start).
- Keeping randomness injectable so tests are deterministic.
- Leaving room for variants without a tangle of flags in \`play_turn\`.` },
    ],
    reference: {
      nodes: [
        { id: "game", label: "Game\n- players: Deque<Player>\n- winner: Player\n+ play_turn(): TurnResult\n+ positions(): Map", kind: "class" },
        { id: "board", label: "Board\n- size: int\n- jumps: Map<int,int>\n+ destination(cell): int", kind: "class" },
        { id: "snake", label: "Snake\n- head: int\n- tail: int", kind: "class" },
        { id: "ladder", label: "Ladder\n- start: int\n- end: int", kind: "class" },
        { id: "player", label: "Player\n- name: str\n- position: int", kind: "class" },
        { id: "dice", label: "Dice\n+ roll(): int", kind: "interface" },
        { id: "rdice", label: "RandomDice\n- faces: int\n- rng: Random\n+ roll(): int", kind: "class" },
        { id: "result", label: "TurnResult\n- player: str\n- roll: int\n- position: int", kind: "class" },
        { id: "rule", label: "TurnRule\n+ next_player(game, roll)", kind: "interface" },
      ],
      edges: [
        { from: "game", to: "board", label: "has 1" },
        { from: "game", to: "dice", label: "uses" },
        { from: "game", to: "player", label: "has 2..*" },
        { from: "board", to: "snake", label: "has 0..*" },
        { from: "board", to: "ladder", label: "has 0..*" },
        { from: "rdice", to: "dice", label: "implements" },
        { from: "game", to: "result", label: "creates" },
        { from: "game", to: "rule", label: "uses" },
      ],
    },
    rubric: [
      { dimension: "Requirement coverage", keywords: ["snake", "ladder", "exact", "overshoot", "winner", "turn"] },
      { dimension: "Class design", keywords: ["board", "player", "dice", "game", "jump", "cell"] },
      { dimension: "Design patterns", keywords: ["strategy", "dice interface", "observer", "builder", "factory"] },
      { dimension: "SOLID principles", keywords: ["dependency inversion", "inject", "single responsibility", "open/closed", "srp"] },
      { dimension: "Trade-offs", keywords: ["validate", "cycle", "chain", "map", "deterministic"] },
      { dimension: "Concurrency", keywords: ["lock", "per game", "server rolls", "idempotent", "version"] },
      { dimension: "API design", keywords: ["play_turn", "positions", "winner", "post /games"] },
    ],
    followUps: [
      "Add \"roll a six and you go again, three sixes and you lose the turn\". What changes, and what does not?",
      "How do you test the game without randomness leaking into the tests?",
      "How would you prove a configured board has no infinite snake/ladder loop?",
      "Support two dice where doubles grant an extra roll. Which class absorbs that?",
      "You host 1M concurrent games. Where does state live and how do you prevent a duplicate turn on retry?",
      "How would you compute the expected number of turns to finish a given board?",
    ],
    code: {
      python: {
        starter: `from abc import ABC, abstractmethod
import random


class GameError(Exception):
    """Invalid board configuration or illegal game action."""


class Dice(ABC):
    @abstractmethod
    def roll(self) -> int:
        ...


class RandomDice(Dice):
    def __init__(self, faces: int = 6, rng: random.Random = None):
        raise NotImplementedError

    def roll(self) -> int:
        """Uniform int in [1, faces]."""
        raise NotImplementedError


class Board:
    def __init__(self, size: int = 100, snakes: dict = None, ladders: dict = None):
        """snakes: {head: tail} (head > tail); ladders: {start: end} (end > start).
        Raise GameError if any jump is out of range, starts on cell 1 or the last cell,
        shares a start with another jump, or ends on another jump's start."""
        raise NotImplementedError

    def destination(self, cell: int) -> int:
        """Final cell after applying a snake/ladder starting at cell (or cell itself)."""
        raise NotImplementedError


class Game:
    def __init__(self, board: Board, players: list, dice: Dice):
        """players: list of >= 2 unique names, in turn order. All start at 0. Public attribute \`winner\` (None until won)."""
        raise NotImplementedError

    def play_turn(self) -> tuple:
        """Roll for the current player, move (overshoot = stay), apply jumps, advance turn.
        Return (name, roll, new_position). Raise GameError if the game is over."""
        raise NotImplementedError

    def positions(self) -> dict:
        raise NotImplementedError
`,
        solution: `from abc import ABC, abstractmethod
from collections import deque
import random


class GameError(Exception):
    """Invalid board configuration or illegal game action."""


class Dice(ABC):
    @abstractmethod
    def roll(self) -> int:
        ...


class RandomDice(Dice):
    def __init__(self, faces=6, rng=None):
        if faces < 1:
            raise GameError("dice needs at least one face")
        self.faces = faces
        self._rng = rng or random.Random()

    def roll(self):
        return self._rng.randint(1, self.faces)


class Board:
    def __init__(self, size=100, snakes=None, ladders=None):
        if size < 2:
            raise GameError("board too small")
        self.size = size
        self.jumps = {}
        for kind, pairs, down in (("snake", snakes or {}, True), ("ladder", ladders or {}, False)):
            for start, end in pairs.items():
                if not (1 < start < size and 1 <= end <= size):
                    raise GameError(f"{kind} {start}->{end} out of range")
                if (end >= start) if down else (end <= start):
                    raise GameError(f"{kind} {start}->{end} points the wrong way")
                if start in self.jumps:
                    raise GameError(f"two jumps start at {start}")
                self.jumps[start] = end
        if any(end in self.jumps for end in self.jumps.values()):
            raise GameError("a jump may not end on another jump's start")

    def destination(self, cell):
        return self.jumps.get(cell, cell)


class Game:
    def __init__(self, board, players, dice):
        if len(players) < 2 or len(set(players)) != len(players):
            raise GameError("need at least two unique players")
        self.board = board
        self.dice = dice
        self._order = deque(players)
        self._pos = {p: 0 for p in players}
        self.winner = None
        self.log = []

    def play_turn(self):
        if self.winner is not None:
            raise GameError("game over")
        name = self._order[0]
        roll = self.dice.roll()
        target = self._pos[name] + roll
        if target <= self.board.size:
            self._pos[name] = self.board.destination(target)
        if self._pos[name] == self.board.size:
            self.winner = name
        self._order.rotate(-1)
        result = (name, roll, self._pos[name])
        self.log.append(result)
        return result

    def positions(self):
        return dict(self._pos)
`,
        tests: `import random


class FixedDice(Dice):
    def __init__(self, rolls):
        self._rolls = list(rolls)

    def roll(self):
        return self._rolls.pop(0)


def _raises(fn):
    try:
        fn()
    except GameError:
        return
    raise AssertionError("expected GameError")


def test_plain_move_and_round_robin():
    g = Game(Board(100), ["a", "b"], FixedDice([4, 2, 3]))
    assert g.play_turn() == ("a", 4, 4)
    assert g.play_turn() == ("b", 2, 2)
    assert g.play_turn() == ("a", 3, 7)
    assert g.positions() == {"a": 7, "b": 2}


def test_ladder_and_snake():
    board = Board(100, snakes={11: 7}, ladders={3: 22})
    g = Game(board, ["a", "b"], FixedDice([3, 5, 1, 6]))
    assert g.play_turn()[2] == 22   # a climbs 3 -> 22
    g.play_turn()                   # b -> 5
    g.play_turn()                   # a -> 23
    assert g.play_turn()[2] == 7    # b lands on 11, bitten to 7
    assert board.destination(11) == 7 and board.destination(50) == 50


def test_exact_landing_required():
    g = Game(Board(10), ["a", "b"], FixedDice([6, 1, 6, 1, 4]))
    g.play_turn(); g.play_turn()
    assert g.play_turn() == ("a", 6, 6)  # 12 overshoots
    g.play_turn()
    assert g.play_turn() == ("a", 4, 10)
    assert g.winner == "a"


def test_no_turns_after_game_over():
    g = Game(Board(5), ["a", "b"], FixedDice([5, 1]))
    g.play_turn()
    assert g.winner == "a"
    _raises(g.play_turn)


def test_ladder_to_last_cell_wins():
    g = Game(Board(10, ladders={4: 10}), ["a", "b"], FixedDice([4]))
    g.play_turn()
    assert g.winner == "a"


def test_invalid_boards_rejected():
    _raises(lambda: Board(100, snakes={10: 20}))
    _raises(lambda: Board(100, ladders={30: 10}))
    _raises(lambda: Board(100, snakes={100: 5}))
    _raises(lambda: Board(100, snakes={40: 10}, ladders={40: 60}))
    _raises(lambda: Board(100, snakes={40: 10}, ladders={10: 60}))
    _raises(lambda: Game(Board(100), ["solo"], FixedDice([1])))


def test_random_dice_in_range():
    d = RandomDice(6, random.Random(7))
    rolls = {d.roll() for _ in range(500)}
    assert rolls == {1, 2, 3, 4, 5, 6}
`,
      },
      java: `import java.util.*;

interface Dice { int roll(); }

class RandomDice implements Dice {
    private final int faces; private final Random rng;
    RandomDice(int faces, Random rng) { this.faces = faces; this.rng = rng; }
    public int roll() { throw new UnsupportedOperationException("TODO"); }
}

class Board {
    final int size;
    private final Map<Integer, Integer> jumps = new HashMap<>();
    Board(int size, Map<Integer, Integer> snakes, Map<Integer, Integer> ladders) {
        this.size = size;
        // TODO: validate and fill jumps
    }
    int destination(int cell) { throw new UnsupportedOperationException("TODO"); }
}

class Game {
    private final Board board; private final Dice dice;
    private final Deque<String> order;
    private final Map<String, Integer> positions = new HashMap<>();
    String winner;
    Game(Board board, List<String> players, Dice dice) {
        this.board = board; this.dice = dice; this.order = new ArrayDeque<>(players);
    }
    /** Returns {roll, newPosition} for the player who moved. */
    int[] playTurn() { throw new UnsupportedOperationException("TODO"); }
    Map<String, Integer> positions() { return positions; }
}

public class Main {
    public static void main(String[] args) {
        Board board = new Board(100, Map.of(99, 54), Map.of(2, 38));
        Game game = new Game(board, List.of("alice", "bob"), new RandomDice(6, new Random()));
        System.out.println("Snake and Ladder starter, board size " + board.size);
    }
}
`,
      cpp: `#include <deque>
#include <iostream>
#include <map>
#include <optional>
#include <random>
#include <stdexcept>
#include <string>
#include <tuple>
#include <vector>

class Dice {
public:
    virtual ~Dice() = default;
    virtual int roll() = 0;
};

class RandomDice : public Dice {
public:
    explicit RandomDice(int faces = 6) : faces_(faces) {}
    int roll() override { throw std::logic_error("TODO"); }
private:
    int faces_;
    std::mt19937 rng_{std::random_device{}()};
};

class Board {
public:
    Board(int size, std::map<int, int> snakes, std::map<int, int> ladders) : size(size) {
        // TODO: validate and merge into jumps_
        (void)snakes; (void)ladders;
    }
    int destination(int) const { throw std::logic_error("TODO"); }
    const int size;
private:
    std::map<int, int> jumps_;
};

class Game {
public:
    Game(const Board& b, std::vector<std::string> players, Dice& d) : board_(b), dice_(d), order_(players.begin(), players.end()) {}
    std::tuple<std::string, int, int> playTurn() { throw std::logic_error("TODO"); }
    std::optional<std::string> winner;
private:
    const Board& board_;
    Dice& dice_;
    std::deque<std::string> order_;
    std::map<std::string, int> positions_;
};

int main() {
    Board board(100, {{99, 54}}, {{2, 38}});
    RandomDice dice;
    Game game(board, {"alice", "bob"}, dice);
    std::cout << "Snake and Ladder starter, board size " << board.size << std::endl;
}
`,
    },
    next: ["chess", "parking-lot"],
  },
  {
    slug: "notification-system",
    kind: 'LLD',
    title: "Notification System",
    difficulty: "Medium",
    tags: ["strategy-pattern", "observer-pattern", "design-patterns", "extensibility", "concurrency"],
    companies: ["Amazon", "Uber", "Swiggy", "Atlassian", "LinkedIn", "Razorpay"],
    summary: "Design an in-process notification service with pluggable channels, templates, user preferences, retries and idempotency.",
    statement: `Design the core of a **notification service** that other services call to notify a user, e.g. "order shipped". A notification is built from a **template** with parameters and delivered over one or more **channels** (email, SMS, push, in-app). Users have contact details per channel and can **opt out** of channels.

Providers are unreliable: a send can fail transiently and must be **retried** a bounded number of times, while callers may retry the whole request, so a request must be **idempotent**. Focus on the object model and delivery semantics; the distributed version (queues, workers) is a follow-up.`,
    functional: [
      "Register templates with subject and body placeholders; render with parameters.",
      "Register users with per-channel contact addresses.",
      "Users can enable/disable each channel; disabled channels are skipped.",
      "Send a notification to a user on requested channels (default: all channels the user has).",
      "Retry transient failures up to a configured number of attempts per channel.",
      "A failure on one channel does not prevent delivery on the others.",
      "Deduplicate requests carrying the same idempotency key.",
      "Report a per-channel result (SENT, FAILED, SKIPPED, attempts) and notify listeners (audit, metrics).",
    ],
    nonFunctional: [
      "Extensibility: adding a channel (WhatsApp, Slack) touches no existing class.",
      "Reliability: at-least-once delivery per channel with bounded retries; idempotency prevents duplicates from caller retries.",
      "Latency: callers should not block on slow providers (async in the distributed version).",
      "Observability: every attempt is recorded for audit and debugging.",
      "Thread-safe: many producer threads may call send concurrently.",
    ],
    clarifyingQuestions: [
      { q: "Is delivery synchronous in the caller's request?", a: "For this LLD, yes; mention moving it behind a queue with workers." },
      { q: "What does \"retry\" mean, how many times and with what delay?", a: "3 attempts per channel with exponential backoff; tests use no delay." },
      { q: "Are preferences per channel only, or per notification category too?", a: "Per channel; categories (marketing vs transactional) are an extension." },
      { q: "What if a template parameter is missing?", a: "Reject the request before sending anything." },
      { q: "How long are idempotency keys remembered?", a: "In memory for this design; a TTL store (e.g. 24h) in production." },
      { q: "Do we need scheduling, batching or digest notifications?", a: "Out of scope; mention where they fit." },
    ],
    hints: [
      "Separate what to say (template + params), whom to say it to (user + preferences) and how to deliver it (channel).",
      "Entities: NotificationService, Channel, Template, User/Contact, Preference, DeliveryResult.",
      "Service holds a registry of channels keyed by name; it resolves channels per user, then delegates delivery.",
      "Channel is a Strategy interface (EmailChannel, SmsChannel, PushChannel). Listeners for audit/metrics are Observers. A RetryPolicy wraps the send.",
      "Guard the idempotency map with a lock and reserve the key before sending, or two concurrent retries both send.",
      "In production: enqueue one message per channel, workers consume with retries and a dead-letter queue; rate-limit per provider; add priority queues for OTPs.",
    ],
    sections: [
      { title: "Entities and classes", body: `- **NotificationService**: facade; validates, resolves channels, delegates, records results.
- **Channel** (interface): \`name\`, \`send(address, subject, body)\`; implementations per provider.
- **Template**: id, subject, body with \`{placeholders}\`; \`render(params)\`.
- **User contacts**: \`user_id -> {channel_name: address}\`; **Preferences**: \`user_id -> {channel_name: enabled}\`.
- **RetryPolicy**: max attempts, backoff; decides whether an error is retryable.
- **DeliveryResult**: channel, status (SENT / FAILED / SKIPPED), attempts.
- **NotificationListener**: observer callback for audit, metrics, webhooks.` },
      { title: "Class relationships", body: `- NotificationService *has* 1..* Channels (registry), 0..* Templates, 0..* Listeners.
- EmailChannel, SmsChannel, PushChannel *implement* Channel.
- NotificationService *uses* RetryPolicy and *creates* DeliveryResults.
- Listeners *observe* NotificationService.` },
      { title: "Design patterns", body: `- **Strategy**: each Channel encapsulates one provider; the service never branches on channel type.
- **Observer**: listeners receive each DeliveryResult (audit log, metrics, user-facing inbox).
- **Template Method** (optional): an abstract \`BaseChannel\` that does formatting + logging and calls an abstract \`_deliver\`.
- **Factory / registry**: channels are registered by name, configured from settings.
- **Decorator**: \`RateLimitedChannel(channel)\` or \`CircuitBreakerChannel(channel)\` add cross-cutting behaviour without touching providers.` },
      { title: "SOLID principles", body: `- **SRP**: Template renders, Channel delivers, Service orchestrates, RetryPolicy decides retries.
- **OCP**: a new channel is a new class registered at startup.
- **LSP**: every Channel either returns normally or raises \`DeliveryError\`; nothing else leaks out.
- **ISP**: Channel exposes only \`send\`; listeners only \`on_result\`.
- **DIP**: Service depends on the Channel abstraction, so tests inject fakes.` },
      { title: "API design", body: `\`\`\`python
svc = NotificationService([EmailChannel(smtp), SmsChannel(twilio)], max_attempts=3)
svc.add_template(Template("order_shipped", "Order {id} shipped", "Hi {name}, ..."))
svc.register_user("u1", {"email": "a@x.com", "sms": "+9199..."})
svc.set_preference("u1", "sms", False)
svc.send("u1", "order_shipped", {"id": 42, "name": "Asha"}, idempotency_key="order-42-shipped")
# -> [DeliveryResult("email", "SENT", 1), DeliveryResult("sms", "SKIPPED", 0)]
\`\`\`
HTTP: \`POST /notifications\` with header \`Idempotency-Key\`; returns \`202\` and a notification id; \`GET /notifications/{id}\` returns per-channel status.` },
      { title: "Database schema", body: `\`\`\`sql
templates(id PK, channel NULL, subject, body, version INT)
user_contacts(user_id, channel, address, verified BOOL, PRIMARY KEY(user_id, channel))
user_preferences(user_id, channel, category, enabled BOOL, PRIMARY KEY(user_id, channel, category))
notifications(id PK, idempotency_key UNIQUE, user_id, template_id, params JSON, created_at)
deliveries(notification_id FK, channel, status, attempts INT, last_error, updated_at,
           PRIMARY KEY(notification_id, channel))
\`\`\`
The \`UNIQUE(idempotency_key)\` constraint is the real dedupe guard across instances. Index \`deliveries(status, updated_at)\` for the retry sweeper.` },
      { title: "Edge cases", body: `- User has no contact for a requested channel: SKIPPED, not FAILED.
- All channels disabled: request succeeds with all SKIPPED (or is rejected; state the choice).
- Missing template parameter: fail fast before any send.
- Provider accepts but times out on response: retry may duplicate; providers' own idempotency ids help.
- Same idempotency key with different payload: return the original result (or 409).
- Non-retryable errors (invalid phone number) should not be retried.` },
      { title: "Concurrency considerations", body: `- Idempotency must be check-and-reserve atomically: take a lock (or \`INSERT ... UNIQUE\`) before sending, otherwise two concurrent requests both deliver.
- Channels may be called from many threads; provider clients must be thread-safe or pooled.
- Retries with backoff should not hold the service lock; in the distributed design they are delayed queue messages.
- Per-provider rate limits and circuit breakers stop a failing provider from consuming all worker threads.` },
      { title: "Implementation challenges", body: `- Getting delivery semantics right: at-least-once per channel, deduplicated per request.
- Keeping per-channel failures isolated.
- Retrying only transient errors and surfacing permanent ones clearly.
- Template versioning: in-flight notifications should render with the version they were created with.` },
    ],
    reference: {
      nodes: [
        { id: "svc", label: "NotificationService\n- channels: Map<str, Channel>\n- sent: Map<key, Results>\n+ send(user, tpl, params, key)\n+ set_preference(user, ch, on)\n+ subscribe(listener)", kind: "class" },
        { id: "ch", label: "Channel\n- name: str\n+ send(address, subject, body)", kind: "interface" },
        { id: "email", label: "EmailChannel\n+ send(...)", kind: "class" },
        { id: "sms", label: "SmsChannel\n+ send(...)", kind: "class" },
        { id: "push", label: "PushChannel\n+ send(...)", kind: "class" },
        { id: "tpl", label: "Template\n- id: str\n- subject: str\n- body: str\n+ render(params)", kind: "class" },
        { id: "retry", label: "RetryPolicy\n- max_attempts: int\n- backoff: Duration\n+ should_retry(err, n)", kind: "class" },
        { id: "res", label: "DeliveryResult\n- channel: str\n- status: Status\n- attempts: int", kind: "class" },
        { id: "lis", label: "NotificationListener\n+ on_result(user, result)", kind: "interface" },
        { id: "status", label: "DeliveryStatus\nSENT\nFAILED\nSKIPPED", kind: "enum" },
      ],
      edges: [
        { from: "svc", to: "ch", label: "has 1..*" },
        { from: "email", to: "ch", label: "implements" },
        { from: "sms", to: "ch", label: "implements" },
        { from: "push", to: "ch", label: "implements" },
        { from: "svc", to: "tpl", label: "has 0..*" },
        { from: "svc", to: "retry", label: "uses" },
        { from: "svc", to: "res", label: "creates" },
        { from: "svc", to: "lis", label: "notifies" },
        { from: "res", to: "status", label: "uses" },
      ],
    },
    rubric: [
      { dimension: "Requirement coverage", keywords: ["template", "preference", "opt out", "retry", "idempotency", "channel"] },
      { dimension: "Class design", keywords: ["notificationservice", "channel", "emailchannel", "smschannel", "template", "deliveryresult"] },
      { dimension: "Design patterns", keywords: ["strategy", "observer", "listener", "decorator", "factory", "registry"] },
      { dimension: "SOLID principles", keywords: ["open/closed", "dependency inversion", "single responsibility", "interface segregation"] },
      { dimension: "Concurrency", keywords: ["lock", "atomic", "thread-safe", "unique constraint", "race"] },
      { dimension: "Fault tolerance", keywords: ["retry", "backoff", "dead letter", "dlq", "circuit breaker", "at-least-once"] },
      { dimension: "Database design", keywords: ["deliveries", "idempotency_key", "user_preferences", "status", "index"] },
      { dimension: "API design", keywords: ["post /notifications", "idempotency-key", "202", "send("] },
    ],
    followUps: [
      "Two identical requests with the same idempotency key arrive on two different servers at the same time. What stops a double send?",
      "The SMS provider is down for 20 minutes. What happens to your threads, your queue and the user?",
      "How do you distinguish retryable from non-retryable errors, and who owns that decision?",
      "OTPs must arrive in seconds while marketing blasts send 10M messages. How do you keep one from starving the other?",
      "Add quiet hours per user timezone. Which class changes?",
      "A template is edited while 100k notifications are queued. Which version do they render with?",
      "How would you add a WhatsApp channel? List every file you touch.",
    ],
    code: {
      python: {
        starter: `from abc import ABC, abstractmethod
from dataclasses import dataclass


class DeliveryError(Exception):
    """Raised by a Channel when a send attempt fails (treated as retryable)."""


class NotificationError(Exception):
    """Invalid request: unknown user/template or missing template parameter."""


class Channel(ABC):
    name = "base"

    @abstractmethod
    def send(self, address: str, subject: str, body: str) -> None:
        """Deliver or raise DeliveryError."""


@dataclass
class Template:
    id: str
    subject: str
    body: str

    def render(self, params: dict) -> tuple:
        """Return (subject, body) with {placeholders} filled. Raise NotificationError on a missing param."""
        raise NotImplementedError


@dataclass
class DeliveryResult:
    channel: str
    status: str      # "SENT" | "FAILED" | "SKIPPED"
    attempts: int


class NotificationService:
    def __init__(self, channels: list, max_attempts: int = 3):
        raise NotImplementedError

    def add_template(self, template: Template) -> None:
        raise NotImplementedError

    def register_user(self, user_id: str, contacts: dict) -> None:
        """contacts: {channel_name: address}. All channels enabled by default."""
        raise NotImplementedError

    def set_preference(self, user_id: str, channel: str, enabled: bool) -> None:
        raise NotImplementedError

    def subscribe(self, listener) -> None:
        """listener(user_id, DeliveryResult) is called for every channel result."""
        raise NotImplementedError

    def send(self, user_id: str, template_id: str, params: dict, channels: list = None, idempotency_key: str = None) -> list:
        """Deliver on \`channels\` (default: every channel the user has a contact for, in service channel order).
        Disabled or contact-less channels -> SKIPPED (0 attempts). Retry DeliveryError up to max_attempts -> FAILED.
        A repeated idempotency_key returns the first call's results without sending again."""
        raise NotImplementedError
`,
        solution: `from abc import ABC, abstractmethod
from dataclasses import dataclass
import threading


class DeliveryError(Exception):
    """Raised by a Channel when a send attempt fails (treated as retryable)."""


class NotificationError(Exception):
    """Invalid request: unknown user/template or missing template parameter."""


class Channel(ABC):
    name = "base"

    @abstractmethod
    def send(self, address, subject, body):
        """Deliver or raise DeliveryError."""


@dataclass
class Template:
    id: str
    subject: str
    body: str

    def render(self, params):
        try:
            return self.subject.format_map(params), self.body.format_map(params)
        except KeyError as e:
            raise NotificationError(f"template {self.id} missing param {e}") from None


@dataclass
class DeliveryResult:
    channel: str
    status: str
    attempts: int


class NotificationService:
    def __init__(self, channels, max_attempts=3):
        if max_attempts < 1:
            raise ValueError("max_attempts must be >= 1")
        self._channels = {c.name: c for c in channels}
        self._max_attempts = max_attempts
        self._templates = {}
        self._contacts = {}
        self._disabled = {}
        self._listeners = []
        self._results = {}
        self._lock = threading.Lock()

    def add_template(self, template):
        self._templates[template.id] = template

    def register_user(self, user_id, contacts):
        self._contacts[user_id] = dict(contacts)
        self._disabled.setdefault(user_id, set())

    def set_preference(self, user_id, channel, enabled):
        if user_id not in self._contacts:
            raise NotificationError("unknown user")
        (self._disabled[user_id].discard if enabled else self._disabled[user_id].add)(channel)

    def subscribe(self, listener):
        self._listeners.append(listener)

    def _deliver(self, channel, address, subject, body):
        for attempt in range(1, self._max_attempts + 1):
            try:
                channel.send(address, subject, body)
                return DeliveryResult(channel.name, "SENT", attempt)
            except DeliveryError:
                pass  # shortcut: no backoff sleep in-process; a real worker re-enqueues with exponential delay
        return DeliveryResult(channel.name, "FAILED", self._max_attempts)

    def send(self, user_id, template_id, params, channels=None, idempotency_key=None):
        if user_id not in self._contacts:
            raise NotificationError("unknown user")
        if template_id not in self._templates:
            raise NotificationError("unknown template")
        subject, body = self._templates[template_id].render(params)  # fail fast before any send
        contacts = self._contacts[user_id]
        names = channels if channels is not None else [n for n in self._channels if n in contacts]
        unknown = [n for n in names if n not in self._channels]
        if unknown:
            raise NotificationError(f"unknown channels {unknown}")

        if idempotency_key is not None:
            with self._lock:  # reserve the key atomically so concurrent retries cannot both send
                if idempotency_key in self._results:
                    return list(self._results[idempotency_key])
                self._results[idempotency_key] = []

        results = []
        for name in names:
            if name in self._disabled[user_id] or name not in contacts:
                res = DeliveryResult(name, "SKIPPED", 0)
            else:
                res = self._deliver(self._channels[name], contacts[name], subject, body)
            results.append(res)
            for listener in self._listeners:
                listener(user_id, res)

        if idempotency_key is not None:
            self._results[idempotency_key] = results
        return list(results)
`,
        tests: `class FakeChannel(Channel):
    def __init__(self, name, fail_times=0):
        self.name = name
        self.fail_times = fail_times
        self.sent = []

    def send(self, address, subject, body):
        if self.fail_times > 0:
            self.fail_times -= 1
            raise DeliveryError("provider down")
        self.sent.append((address, subject, body))


def _svc(email_fail=0, sms_fail=0):
    email, sms = FakeChannel("email", email_fail), FakeChannel("sms", sms_fail)
    svc = NotificationService([email, sms], max_attempts=3)
    svc.add_template(Template("ship", "Order {id} shipped", "Hi {name}, order {id} is on its way"))
    svc.register_user("u1", {"email": "a@x.com", "sms": "+100"})
    return svc, email, sms


def test_renders_and_sends_on_all_contact_channels():
    svc, email, sms = _svc()
    res = svc.send("u1", "ship", {"id": 7, "name": "Asha"})
    assert [(r.channel, r.status, r.attempts) for r in res] == [("email", "SENT", 1), ("sms", "SENT", 1)]
    assert email.sent == [("a@x.com", "Order 7 shipped", "Hi Asha, order 7 is on its way")]
    assert sms.sent[0][0] == "+100"


def test_disabled_channel_is_skipped():
    svc, email, sms = _svc()
    svc.set_preference("u1", "sms", False)
    res = svc.send("u1", "ship", {"id": 1, "name": "A"})
    assert [(r.channel, r.status) for r in res] == [("email", "SENT"), ("sms", "SKIPPED")]
    assert sms.sent == []
    svc.set_preference("u1", "sms", True)
    assert svc.send("u1", "ship", {"id": 2, "name": "A"}, channels=["sms"])[0].status == "SENT"


def test_transient_failures_are_retried():
    svc, email, _ = _svc(email_fail=2)
    res = svc.send("u1", "ship", {"id": 1, "name": "A"}, channels=["email"])
    assert (res[0].status, res[0].attempts) == ("SENT", 3)
    assert len(email.sent) == 1


def test_gives_up_after_max_attempts_without_blocking_other_channels():
    svc, email, sms = _svc(email_fail=10)
    res = svc.send("u1", "ship", {"id": 1, "name": "A"})
    assert (res[0].status, res[0].attempts) == ("FAILED", 3)
    assert res[1].status == "SENT" and len(sms.sent) == 1


def test_idempotency_key_prevents_duplicate_send():
    svc, email, _ = _svc()
    first = svc.send("u1", "ship", {"id": 1, "name": "A"}, channels=["email"], idempotency_key="k1")
    again = svc.send("u1", "ship", {"id": 1, "name": "A"}, channels=["email"], idempotency_key="k1")
    assert first == again and len(email.sent) == 1
    svc.send("u1", "ship", {"id": 1, "name": "A"}, channels=["email"], idempotency_key="k2")
    assert len(email.sent) == 2


def test_missing_param_fails_before_sending():
    svc, email, sms = _svc()
    try:
        svc.send("u1", "ship", {"id": 1})
        raise AssertionError("expected NotificationError")
    except NotificationError:
        pass
    assert email.sent == [] and sms.sent == []


def test_listeners_receive_every_result():
    svc, _, _ = _svc()
    seen = []
    svc.subscribe(lambda user, r: seen.append((user, r.channel, r.status)))
    svc.send("u1", "ship", {"id": 1, "name": "A"})
    assert seen == [("u1", "email", "SENT"), ("u1", "sms", "SENT")]


def test_user_without_contact_is_skipped():
    svc, _, sms = _svc()
    svc.register_user("u2", {"email": "b@x.com"})
    res = svc.send("u2", "ship", {"id": 1, "name": "B"}, channels=["email", "sms"])
    assert [r.status for r in res] == ["SENT", "SKIPPED"] and sms.sent == []
`,
      },
      java: `import java.util.*;
import java.util.function.BiConsumer;

class DeliveryException extends RuntimeException {
    DeliveryException(String msg) { super(msg); }
}

interface Channel {
    String name();
    void send(String address, String subject, String body);
}

class EmailChannel implements Channel {
    public String name() { return "email"; }
    public void send(String address, String subject, String body) { throw new UnsupportedOperationException("TODO"); }
}

class Template {
    final String id, subject, body;
    Template(String id, String subject, String body) { this.id = id; this.subject = subject; this.body = body; }
    String[] render(Map<String, String> params) { throw new UnsupportedOperationException("TODO"); }
}

enum DeliveryStatus { SENT, FAILED, SKIPPED }

class DeliveryResult {
    final String channel; final DeliveryStatus status; final int attempts;
    DeliveryResult(String channel, DeliveryStatus status, int attempts) { this.channel = channel; this.status = status; this.attempts = attempts; }
}

class NotificationService {
    private final Map<String, Channel> channels = new LinkedHashMap<>();
    private final int maxAttempts;
    NotificationService(List<Channel> chs, int maxAttempts) {
        for (Channel c : chs) channels.put(c.name(), c);
        this.maxAttempts = maxAttempts;
    }
    void addTemplate(Template t) { throw new UnsupportedOperationException("TODO"); }
    void registerUser(String userId, Map<String, String> contacts) { throw new UnsupportedOperationException("TODO"); }
    void setPreference(String userId, String channel, boolean enabled) { throw new UnsupportedOperationException("TODO"); }
    void subscribe(BiConsumer<String, DeliveryResult> listener) { throw new UnsupportedOperationException("TODO"); }
    List<DeliveryResult> send(String userId, String templateId, Map<String, String> params, String idempotencyKey) {
        throw new UnsupportedOperationException("TODO");
    }
}

public class Main {
    public static void main(String[] args) {
        NotificationService svc = new NotificationService(List.of(new EmailChannel()), 3);
        System.out.println("Notification service starter ready");
    }
}
`,
      cpp: `#include <functional>
#include <iostream>
#include <map>
#include <memory>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

struct DeliveryError : std::runtime_error { using std::runtime_error::runtime_error; };

class Channel {
public:
    virtual ~Channel() = default;
    virtual std::string name() const = 0;
    virtual void send(const std::string& address, const std::string& subject, const std::string& body) = 0;
};

class EmailChannel : public Channel {
public:
    std::string name() const override { return "email"; }
    void send(const std::string&, const std::string&, const std::string&) override { throw std::logic_error("TODO"); }
};

struct Template {
    std::string id, subject, body;
    std::pair<std::string, std::string> render(const std::map<std::string, std::string>&) const { throw std::logic_error("TODO"); }
};

enum class DeliveryStatus { SENT, FAILED, SKIPPED };
struct DeliveryResult { std::string channel; DeliveryStatus status; int attempts; };

class NotificationService {
public:
    NotificationService(std::vector<std::shared_ptr<Channel>> channels, int maxAttempts) : maxAttempts_(maxAttempts) {
        for (auto& c : channels) channels_[c->name()] = c;
    }
    void addTemplate(const Template&) { throw std::logic_error("TODO"); }
    void registerUser(const std::string&, const std::map<std::string, std::string>&) { throw std::logic_error("TODO"); }
    void setPreference(const std::string&, const std::string&, bool) { throw std::logic_error("TODO"); }
    void subscribe(std::function<void(const std::string&, const DeliveryResult&)>) { throw std::logic_error("TODO"); }
    std::vector<DeliveryResult> send(const std::string&, const std::string&, const std::map<std::string, std::string>&,
                                     const std::string& idempotencyKey = "") { (void)idempotencyKey; throw std::logic_error("TODO"); }
    int maxAttempts() const { return maxAttempts_; }
private:
    std::map<std::string, std::shared_ptr<Channel>> channels_;
    int maxAttempts_;
};

int main() {
    NotificationService svc({std::make_shared<EmailChannel>()}, 3);
    std::cout << "Notification service starter, max attempts " << svc.maxAttempts() << std::endl;
}
`,
    },
    next: ["logging-framework", "rate-limiter"],
  },
  {
    slug: "logging-framework",
    kind: 'LLD',
    title: "Logging Framework",
    difficulty: "Medium",
    tags: ["design-patterns", "singleton", "strategy-pattern", "concurrency", "extensibility"],
    companies: ["Microsoft", "Amazon", "Oracle", "Atlassian", "Walmart"],
    summary: "Design a log4j-style logging library with levels, hierarchical loggers, pluggable appenders and formatters, safe under concurrency.",
    statement: `Design a **logging framework** that application code uses like \`log = manager.get_logger("app.db"); log.info("connected")\`. Messages carry a **level** (DEBUG < INFO < WARN < ERROR < FATAL); a logger emits only messages at or above its effective level. Output goes to one or more **appenders** (console, file, in-memory, remote), each with its own **formatter**.

Loggers form a **hierarchy** by dotted name: \`app.db\` inherits its level from \`app\`, which inherits from the root, and records **propagate** up to ancestors' appenders unless disabled. Logging is called from many threads at once and must never interleave or lose lines.`,
    functional: [
      "Get a named logger; the same name always returns the same instance.",
      "Five levels with ordering; messages below the effective level are dropped cheaply.",
      "Hierarchical loggers: unset level inherits from the nearest ancestor; root has a default.",
      "Multiple appenders per logger (console, file, memory); each may have its own minimum level.",
      "Configurable formatter pattern with level, logger name, message, timestamp.",
      "Propagation of records to ancestor appenders, switchable per logger.",
      "Change levels at runtime without restarting.",
    ],
    nonFunctional: [
      "Thread-safe: concurrent writes never interleave within a line.",
      "Low overhead when disabled: a filtered-out debug call must not format anything.",
      "Extensible: new appenders/formatters without modifying Logger.",
      "Never crash the application: appender failures are contained.",
      "Optionally asynchronous so slow sinks do not block request threads.",
    ],
    clarifyingQuestions: [
      { q: "Is a global singleton required, like logging.getLogger?", a: "Expose a LogManager; a module-level default instance is fine, but tests create their own." },
      { q: "Synchronous or asynchronous writes?", a: "Synchronous core; describe an async appender wrapper with a bounded queue." },
      { q: "Do we need log rotation for files?", a: "Mention as a RollingFileAppender; not required." },
      { q: "Structured (JSON) logs?", a: "Just another Formatter implementation." },
      { q: "What is the root logger default level?", a: "INFO." },
      { q: "Should child loggers also write to parent appenders?", a: "Yes by default (propagate=True), like log4j additivity." },
    ],
    hints: [
      "Split the pipeline: create a record, decide whether to log it, format it, write it.",
      "Entities: LogLevel, LogRecord, Logger, LogManager, Appender, Formatter.",
      "LogManager owns a registry name -> Logger and wires each Logger to its parent by dotted name. Logger has 0..* Appenders; each Appender has one Formatter.",
      "Appenders and Formatters are Strategies; LogManager is a registry (often a Singleton); walking up the parent chain is Chain of Responsibility.",
      "Each appender serialises its own writes with a lock; registry creation must be atomic so two threads never create two \"app\" loggers.",
      "Async: an AsyncAppender decorator with a bounded queue and a drain thread; decide drop vs block when full. Make the clock injectable for tests.",
    ],
    sections: [
      { title: "Entities and classes", body: `- **LogLevel**: ordered enum DEBUG(10) .. FATAL(50).
- **LogRecord**: immutable level, logger name, message, timestamp, thread name.
- **Logger**: name, optional level, parent, appenders, \`propagate\`; \`debug/info/warn/error/fatal\`, \`effective_level()\`.
- **LogManager**: registry and factory of loggers; holds the root logger and the clock.
- **Appender** (abstract): optional threshold, formatter, lock; \`append(record)\` -> \`_write(line)\`.
- **ConsoleAppender, FileAppender, MemoryAppender, AsyncAppender** (decorator).
- **Formatter**: pattern-based (\`"{timestamp} [{level}] {logger}: {message}"\`), or JSON.` },
      { title: "Class relationships", body: `- LogManager *has* 1..* Loggers (registry) and *creates* them.
- Logger *has* 0..1 parent Logger and 0..* Appenders.
- Console/File/MemoryAppender *extend* Appender; AsyncAppender *wraps* another Appender.
- Appender *has* one Formatter; Logger *creates* LogRecords.` },
      { title: "Design patterns", body: `- **Singleton / Registry**: one Logger per name (\`get_logger\` is idempotent). Keep the manager injectable for tests.
- **Strategy**: Appender (where) and Formatter (how) vary independently.
- **Chain of Responsibility**: records walk from the logger up to the root via \`propagate\`.
- **Decorator**: AsyncAppender, FilteringAppender, BufferingAppender wrap any Appender.
- **Template Method**: \`Appender.append\` does threshold + format + lock, subclasses implement \`_write\`.` },
      { title: "SOLID principles", body: `- **SRP**: Logger decides *whether*; Formatter decides *how it looks*; Appender decides *where it goes*.
- **OCP**: new sinks/formats are new classes; Logger never changes.
- **LSP**: any Appender can be attached to any Logger.
- **ISP**: Formatter has a single \`format(record)\` method.
- **DIP**: Logger depends on Appender abstraction; time comes from an injected clock.` },
      { title: "API design", body: `\`\`\`python
mgr = LogManager()                          # or the module default
mem = MemoryAppender(Formatter("[{level}] {logger}: {message}"))
mgr.get_logger().add_appender(mem)           # root
db = mgr.get_logger("app.db")
db.set_level(LogLevel.DEBUG)
db.debug("query took %d ms" % 12)            # -> "[DEBUG] app.db: query took 12 ms"
mgr.get_logger("app").propagate = False
\`\`\`
Configuration can be loaded from a dict/YAML: levels per logger, appenders with types and patterns.` },
      { title: "Database schema", body: `Logging libraries do not own a database; a **DatabaseAppender** or log pipeline writes to one:
\`\`\`sql
logs(id BIGSERIAL, ts TIMESTAMPTZ, level SMALLINT, logger TEXT, thread TEXT, message TEXT, context JSONB)
-- partition by day on ts; index (logger, ts) and (level, ts)
\`\`\`
In practice logs go to files/stdout and are shipped to an indexed store (Elasticsearch/Loki) rather than an OLTP database.` },
      { title: "Edge cases", body: `- Logger name collisions: \`get_logger("app")\` called before and after \`"app.db"\`; parents must be fixed up when created out of order.
- Level unset on every ancestor: falls back to root default.
- Appender raises (disk full): swallow and report to stderr; never propagate into business code.
- Very large messages or non-string messages (format lazily, \`str()\` once).
- Propagation with the same appender attached at two levels produces duplicates; document it.
- Shutdown: flush async queues and close files.` },
      { title: "Concurrency considerations", body: `- Each Appender holds a lock around \`_write\`, so lines never interleave; different appenders do not contend.
- \`get_logger\` creation guarded by a manager lock (check-then-create is a race otherwise).
- Level reads are lock-free (an atomic reference); changing levels at runtime is safe.
- AsyncAppender: bounded queue, single consumer; choose **block** (back-pressure) or **drop** (protect latency) when full, and count drops.
- Avoid holding the logger lock while formatting expensive messages.` },
      { title: "Implementation challenges", body: `- Cheap disabled path: check level before building the record or formatting.
- Correct hierarchy wiring when children are created before parents.
- Making tests deterministic: injectable clock and in-memory appender.
- Avoiding deadlocks if an appender itself logs.` },
    ],
    reference: {
      nodes: [
        { id: "mgr", label: "LogManager\n- loggers: Map<str, Logger>\n- clock: Clock\n+ get_logger(name): Logger", kind: "class" },
        { id: "logger", label: "Logger\n- name: str\n- level: LogLevel\n- parent: Logger\n- propagate: bool\n+ log(level, msg)", kind: "class" },
        { id: "level", label: "LogLevel\nDEBUG < INFO < WARN\nERROR < FATAL", kind: "enum" },
        { id: "rec", label: "LogRecord\n- level: LogLevel\n- logger: str\n- message: str\n- timestamp: float", kind: "class" },
        { id: "app", label: "Appender\n- formatter: Formatter\n- level: LogLevel\n+ append(record)\n# _write(line)", kind: "class" },
        { id: "console", label: "ConsoleAppender\n# _write(line)", kind: "class" },
        { id: "file", label: "FileAppender\n- path: str\n# _write(line)", kind: "class" },
        { id: "mem", label: "MemoryAppender\n- lines: List<str>", kind: "class" },
        { id: "async", label: "AsyncAppender\n- queue: BoundedQueue\n- inner: Appender", kind: "class" },
        { id: "fmt", label: "Formatter\n- pattern: str\n+ format(record): str", kind: "interface" },
      ],
      edges: [
        { from: "mgr", to: "logger", label: "creates" },
        { from: "logger", to: "logger", label: "parent 0..1" },
        { from: "logger", to: "app", label: "has 0..*" },
        { from: "logger", to: "rec", label: "creates" },
        { from: "logger", to: "level", label: "uses" },
        { from: "console", to: "app", label: "extends" },
        { from: "file", to: "app", label: "extends" },
        { from: "mem", to: "app", label: "extends" },
        { from: "async", to: "app", label: "decorates" },
        { from: "app", to: "fmt", label: "has 1" },
      ],
    },
    rubric: [
      { dimension: "Requirement coverage", keywords: ["level", "hierarchy", "propagate", "appender", "formatter", "runtime"] },
      { dimension: "Class design", keywords: ["logger", "logmanager", "logrecord", "appender", "formatter", "loglevel"] },
      { dimension: "Design patterns", keywords: ["singleton", "registry", "strategy", "chain of responsibility", "decorator", "template method"] },
      { dimension: "SOLID principles", keywords: ["single responsibility", "open/closed", "dependency inversion", "srp"] },
      { dimension: "Concurrency", keywords: ["lock", "thread-safe", "queue", "async", "back-pressure", "atomic"] },
      { dimension: "Trade-offs", keywords: ["drop", "block", "lazy", "overhead", "buffer", "flush"] },
      { dimension: "API design", keywords: ["get_logger", "set_level", "add_appender", "info(", "debug("] },
    ],
    followUps: [
      "Your file appender is slow and requests are blocking on it. Fix it, and tell me what happens when the queue fills.",
      "How do you make debug logging nearly free when disabled, including the cost of building the message?",
      "A child logger is created before its parent. How does the hierarchy get fixed up?",
      "How would you add MDC / request-id context that follows a request across threads?",
      "Why can a global singleton LogManager hurt testability, and how do you keep the convenience anyway?",
      "An appender throws while logging an exception. What must never happen?",
      "How would you support log rotation without losing lines during the rotate?",
    ],
    code: {
      python: {
        starter: `from abc import ABC, abstractmethod
from dataclasses import dataclass
from enum import IntEnum
import time


class LogLevel(IntEnum):
    DEBUG = 10
    INFO = 20
    WARN = 30
    ERROR = 40
    FATAL = 50


@dataclass(frozen=True)
class LogRecord:
    level: LogLevel
    logger: str
    message: str
    timestamp: float


class Formatter:
    def __init__(self, pattern: str = "[{level}] {logger}: {message}"):
        raise NotImplementedError

    def format(self, record: LogRecord) -> str:
        """Fill {level} (name), {logger}, {message}, {timestamp}."""
        raise NotImplementedError


class Appender(ABC):
    def __init__(self, formatter: Formatter = None, level: LogLevel = LogLevel.DEBUG):
        raise NotImplementedError

    def append(self, record: LogRecord) -> None:
        """Drop records below this appender's level; otherwise format and _write under a lock."""
        raise NotImplementedError

    @abstractmethod
    def _write(self, line: str) -> None:
        ...


class MemoryAppender(Appender):
    """Collects formatted lines in the public list \`lines\`."""

    def _write(self, line: str) -> None:
        raise NotImplementedError


class Logger:
    """Public attributes: name, propagate (default True)."""

    def set_level(self, level) -> None:
        """level None means inherit from parent."""
        raise NotImplementedError

    def effective_level(self) -> LogLevel:
        raise NotImplementedError

    def add_appender(self, appender: Appender) -> None:
        raise NotImplementedError

    def log(self, level: LogLevel, message: str) -> None:
        """If level >= effective level: build a record and hand it to own appenders, then ancestors' while propagate."""
        raise NotImplementedError

    def debug(self, m): self.log(LogLevel.DEBUG, m)
    def info(self, m): self.log(LogLevel.INFO, m)
    def warn(self, m): self.log(LogLevel.WARN, m)
    def error(self, m): self.log(LogLevel.ERROR, m)
    def fatal(self, m): self.log(LogLevel.FATAL, m)


class LogManager:
    def __init__(self, clock=time.time, root_level: LogLevel = LogLevel.INFO):
        raise NotImplementedError

    def get_logger(self, name: str = "") -> Logger:
        """"" is the root. Same name -> same instance. Parent of "a.b.c" is "a.b"."""
        raise NotImplementedError
`,
        solution: `from abc import ABC, abstractmethod
from dataclasses import dataclass
from enum import IntEnum
import sys
import threading
import time


class LogLevel(IntEnum):
    DEBUG = 10
    INFO = 20
    WARN = 30
    ERROR = 40
    FATAL = 50


@dataclass(frozen=True)
class LogRecord:
    level: LogLevel
    logger: str
    message: str
    timestamp: float


class Formatter:
    def __init__(self, pattern="[{level}] {logger}: {message}"):
        self.pattern = pattern

    def format(self, record):
        return self.pattern.format(level=record.level.name, logger=record.logger or "root",
                                   message=record.message, timestamp=record.timestamp)


class Appender(ABC):
    def __init__(self, formatter=None, level=LogLevel.DEBUG):
        self.formatter = formatter or Formatter()
        self.level = level
        self._lock = threading.Lock()

    def append(self, record):
        if record.level < self.level:
            return
        line = self.formatter.format(record)
        try:
            with self._lock:
                self._write(line)
        except Exception as e:  # a broken sink must never break the caller
            print(f"appender failure: {e!r}", file=sys.stderr)

    @abstractmethod
    def _write(self, line):
        ...


class MemoryAppender(Appender):
    def __init__(self, formatter=None, level=LogLevel.DEBUG):
        super().__init__(formatter, level)
        self.lines = []

    def _write(self, line):
        self.lines.append(line)


class ConsoleAppender(Appender):
    def _write(self, line):
        print(line, file=sys.stdout, flush=True)


class FileAppender(Appender):
    def __init__(self, path, formatter=None, level=LogLevel.DEBUG):
        super().__init__(formatter, level)
        self.path = path

    def _write(self, line):
        with open(self.path, "a", encoding="utf-8") as f:
            f.write(line + "\\n")


class Logger:
    def __init__(self, name, manager, parent=None, level=None):
        self.name = name
        self.parent = parent
        self.propagate = True
        self._level = level
        self._manager = manager
        self._appenders = []

    def set_level(self, level):
        self._level = level

    def effective_level(self):
        node = self
        while node is not None:
            if node._level is not None:
                return node._level
            node = node.parent
        return LogLevel.DEBUG

    def add_appender(self, appender):
        self._appenders.append(appender)

    def log(self, level, message):
        if level < self.effective_level():
            return  # cheap path: nothing formatted
        record = LogRecord(LogLevel(level), self.name, str(message), self._manager.clock())
        node = self
        while node is not None:
            for a in node._appenders:
                a.append(record)
            if not node.propagate:
                break
            node = node.parent

    def debug(self, m): self.log(LogLevel.DEBUG, m)
    def info(self, m): self.log(LogLevel.INFO, m)
    def warn(self, m): self.log(LogLevel.WARN, m)
    def error(self, m): self.log(LogLevel.ERROR, m)
    def fatal(self, m): self.log(LogLevel.FATAL, m)


class LogManager:
    def __init__(self, clock=time.time, root_level=LogLevel.INFO):
        self.clock = clock
        self._lock = threading.Lock()
        self._loggers = {"": Logger("", self, None, root_level)}

    def get_logger(self, name=""):
        with self._lock:
            return self._get(name)

    def _get(self, name):
        if name not in self._loggers:
            parent = self._get(name.rpartition(".")[0])  # creates missing ancestors first
            self._loggers[name] = Logger(name, self, parent)
        return self._loggers[name]
`,
        tests: `import threading


def _setup(pattern="[{level}] {logger}: {message}"):
    mgr = LogManager(clock=lambda: 1000.0)
    mem = MemoryAppender(Formatter(pattern))
    mgr.get_logger().add_appender(mem)
    return mgr, mem


def test_same_name_same_instance():
    mgr, _ = _setup()
    assert mgr.get_logger("app.db") is mgr.get_logger("app.db")
    assert mgr.get_logger("app") is not mgr.get_logger("app.db")


def test_root_default_level_filters_debug():
    mgr, mem = _setup()
    log = mgr.get_logger("app")
    log.debug("hidden")
    log.info("shown")
    log.error("boom")
    assert mem.lines == ["[INFO] app: shown", "[ERROR] app: boom"]


def test_child_inherits_and_overrides_level():
    mgr, mem = _setup()
    mgr.get_logger("app").set_level(LogLevel.ERROR)
    db = mgr.get_logger("app.db")
    assert db.effective_level() == LogLevel.ERROR
    db.warn("dropped")
    db.set_level(LogLevel.DEBUG)
    db.debug("kept")
    db.set_level(None)
    db.debug("dropped again")
    assert mem.lines == ["[DEBUG] app.db: kept"]


def test_propagation_and_its_cutoff():
    mgr, root_mem = _setup()
    app_mem = MemoryAppender()
    app = mgr.get_logger("app")
    app.add_appender(app_mem)
    mgr.get_logger("app.api").info("hello")
    assert app_mem.lines == ["[INFO] app.api: hello"] and root_mem.lines == ["[INFO] app.api: hello"]
    app.propagate = False
    mgr.get_logger("app.api").info("again")
    assert len(app_mem.lines) == 2 and len(root_mem.lines) == 1


def test_custom_pattern_uses_injected_clock():
    mgr, mem = _setup("{timestamp:.0f}|{level}|{logger}|{message}")
    mgr.get_logger("svc").warn("slow")
    mgr.get_logger().info("root msg")
    assert mem.lines == ["1000|WARN|svc|slow", "1000|INFO|root|root msg"]


def test_appender_threshold():
    mgr, _ = _setup()
    errors = MemoryAppender(level=LogLevel.ERROR)
    log = mgr.get_logger("x")
    log.add_appender(errors)
    log.info("fine")
    log.fatal("dead")
    assert errors.lines == ["[FATAL] x: dead"]


def test_concurrent_logging_loses_nothing():
    mgr, mem = _setup()

    def work(i):
        log = mgr.get_logger(f"worker.{i % 3}")
        for j in range(200):
            log.info(f"{i}-{j}")

    threads = [threading.Thread(target=work, args=(i,)) for i in range(8)]
    for t in threads: t.start()
    for t in threads: t.join()
    assert len(mem.lines) == 1600
    assert len({line.rsplit(" ", 1)[1] for line in mem.lines}) == 1600
`,
      },
      java: `import java.util.*;
import java.util.function.LongSupplier;

enum LogLevel { DEBUG, INFO, WARN, ERROR, FATAL }

final class LogRecord {
    final LogLevel level; final String logger, message; final long timestamp;
    LogRecord(LogLevel level, String logger, String message, long timestamp) {
        this.level = level; this.logger = logger; this.message = message; this.timestamp = timestamp;
    }
}

interface Formatter { String format(LogRecord r); }

abstract class Appender {
    protected final Formatter formatter; protected final LogLevel threshold;
    Appender(Formatter formatter, LogLevel threshold) { this.formatter = formatter; this.threshold = threshold; }
    void append(LogRecord r) { throw new UnsupportedOperationException("TODO: filter, format, lock, write"); }
    protected abstract void write(String line);
}

class ConsoleAppender extends Appender {
    ConsoleAppender(Formatter f) { super(f, LogLevel.DEBUG); }
    protected void write(String line) { System.out.println(line); }
}

class Logger {
    final String name; final Logger parent; boolean propagate = true;
    private LogLevel level;
    private final List<Appender> appenders = new ArrayList<>();
    Logger(String name, Logger parent) { this.name = name; this.parent = parent; }
    void setLevel(LogLevel level) { this.level = level; }
    LogLevel effectiveLevel() { throw new UnsupportedOperationException("TODO"); }
    void addAppender(Appender a) { appenders.add(a); }
    void log(LogLevel level, String msg) { throw new UnsupportedOperationException("TODO"); }
    void info(String msg) { log(LogLevel.INFO, msg); }
}

class LogManager {
    private final Map<String, Logger> loggers = new HashMap<>();
    private final LongSupplier clock;
    LogManager(LongSupplier clock) { this.clock = clock; }
    synchronized Logger getLogger(String name) { throw new UnsupportedOperationException("TODO"); }
}

public class Main {
    public static void main(String[] args) {
        LogManager mgr = new LogManager(System::currentTimeMillis);
        System.out.println("Logging framework starter ready");
    }
}
`,
      cpp: `#include <chrono>
#include <functional>
#include <iostream>
#include <map>
#include <memory>
#include <mutex>
#include <optional>
#include <stdexcept>
#include <string>
#include <vector>

enum class LogLevel { DEBUG = 10, INFO = 20, WARN = 30, ERROR = 40, FATAL = 50 };

struct LogRecord { LogLevel level; std::string logger, message; double timestamp; };

class Formatter {
public:
    virtual ~Formatter() = default;
    virtual std::string format(const LogRecord&) const { throw std::logic_error("TODO"); }
};

class Appender {
public:
    explicit Appender(std::shared_ptr<Formatter> f, LogLevel threshold = LogLevel::DEBUG) : formatter_(std::move(f)), threshold_(threshold) {}
    virtual ~Appender() = default;
    void append(const LogRecord&) { throw std::logic_error("TODO: filter, format, lock, write"); }
protected:
    virtual void write(const std::string& line) = 0;
    std::shared_ptr<Formatter> formatter_;
    LogLevel threshold_;
    std::mutex mu_;
};

class ConsoleAppender : public Appender {
public:
    using Appender::Appender;
protected:
    void write(const std::string& line) override { std::cout << line << '\\n'; }
};

class Logger {
public:
    Logger(std::string name, Logger* parent) : name(std::move(name)), parent(parent) {}
    void setLevel(std::optional<LogLevel> l) { level_ = l; }
    LogLevel effectiveLevel() const { throw std::logic_error("TODO"); }
    void addAppender(std::shared_ptr<Appender> a) { appenders_.push_back(std::move(a)); }
    void log(LogLevel, const std::string&) { throw std::logic_error("TODO"); }
    const std::string name;
    Logger* parent;
    bool propagate = true;
private:
    std::optional<LogLevel> level_;
    std::vector<std::shared_ptr<Appender>> appenders_;
};

class LogManager {
public:
    Logger& getLogger(const std::string&) { throw std::logic_error("TODO"); }
private:
    std::mutex mu_;
    std::map<std::string, std::unique_ptr<Logger>> loggers_;
};

int main() {
    LogManager mgr;
    std::cout << "Logging framework starter ready" << std::endl;
}
`,
    },
    next: ["rate-limiter", "notification-system"],
  },
  {
    slug: "rate-limiter",
    kind: 'LLD',
    title: "Rate Limiter",
    difficulty: "Medium",
    tags: ["strategy-pattern", "factory-pattern", "concurrency", "design-patterns", "api-design"],
    companies: ["Stripe", "Google", "Amazon", "Uber", "Cloudflare", "Razorpay"],
    summary: "Design a thread-safe, per-key rate limiter library with interchangeable algorithms (token bucket, fixed window, sliding log).",
    statement: `Design an in-process **rate limiter** library. Callers ask \`allow(key)\` (key = user id, API key or IP) and get a yes/no decision; the limiter enforces a configured rate such as "10 requests per second with bursts up to 20".

Support several algorithms behind one interface, **token bucket**, **fixed window counter** and **sliding window log**, so the policy can be swapped per endpoint. The limiter is hit concurrently by many request threads, and time must be **injectable** so behaviour can be tested deterministically. The distributed version (Redis, many nodes) is a follow-up.`,
    functional: [
      "allow(key) returns True if the request is within the limit for that key, else False.",
      "Limits are tracked independently per key.",
      "Token bucket: capacity (burst) and refill rate (tokens/second), fractional refill.",
      "Fixed window: at most N requests per aligned window of W seconds.",
      "Sliding window log: at most N requests in any trailing W seconds.",
      "A factory creates a limiter by algorithm name and parameters; invalid configuration is rejected.",
      "Optionally report remaining quota / retry-after for response headers.",
    ],
    nonFunctional: [
      "Thread-safe: concurrent allow() calls never over-admit.",
      "O(1) time per decision for token bucket and fixed window; bounded memory per key.",
      "Deterministic tests via an injected clock (monotonic, not wall time).",
      "Low latency: a decision adds microseconds, not a network hop, in the single-node version.",
      "Idle keys must be evictable so memory does not grow with every IP ever seen.",
    ],
    clarifyingQuestions: [
      { q: "Single process or shared across a fleet?", a: "Single process first; discuss Redis-backed variant as a follow-up." },
      { q: "What happens to a rejected request: drop, queue, or delay?", a: "Reject immediately (caller returns HTTP 429)." },
      { q: "Is the limit per user, per IP, per endpoint?", a: "Per opaque key; the caller composes keys like \"user:42:/search\"." },
      { q: "Are bursts allowed?", a: "Yes for token bucket (capacity); window algorithms do not distinguish bursts." },
      { q: "Wall clock or monotonic time?", a: "Monotonic; wall clock jumps (NTP) must not mint tokens." },
      { q: "Do different requests cost different amounts?", a: "Cost 1 by default; weighted cost is an easy extension of token bucket." },
    ],
    hints: [
      "Pin down the contract first: input key, output allow/deny, and how the rate is described.",
      "One interface RateLimiter.allow(key); one class per algorithm; a per-key state object.",
      "Each limiter owns a map key -> state (tokens + last refill time, or window start + count, or a deque of timestamps).",
      "Strategy for the algorithm, Factory to build it from config. Inject a clock function instead of calling time directly.",
      "Read-modify-write per key must be atomic: one lock per limiter is simplest; lock striping or per-key locks scale better.",
      "Token bucket refill is lazy: compute tokens from elapsed time on each call, no background thread. For a fleet, run the same logic atomically in Redis with a Lua script.",
    ],
    sections: [
      { title: "Entities and classes", body: `- **RateLimiter** (interface): \`allow(key) -> bool\`.
- **TokenBucketLimiter**: capacity, refill rate, \`{key: Bucket(tokens, last)}\`.
- **FixedWindowLimiter**: limit, window, \`{key: (window_start, count)}\`.
- **SlidingWindowLogLimiter**: limit, window, \`{key: deque[timestamps]}\`.
- **Clock**: callable returning monotonic seconds; \`FakeClock\` in tests.
- **RateLimiterFactory**: \`create_limiter("token_bucket", capacity=20, refill_per_sec=10)\`.
- **RateLimitDecision** (optional): allowed, remaining, retry_after.` },
      { title: "Class relationships", body: `- TokenBucket, FixedWindow and SlidingWindowLog limiters *implement* RateLimiter.
- Each limiter *has* 0..* per-key state objects and *uses* one Clock.
- RateLimiterFactory *creates* RateLimiters.
- Middleware (HTTP filter) *uses* RateLimiter and composes keys.` },
      { title: "Design patterns", body: `- **Strategy**: algorithms are interchangeable behind \`RateLimiter\`.
- **Factory**: build from configuration (per endpoint YAML).
- **Decorator / Composite**: \`CompositeLimiter([per_user, per_ip, global])\` allows only if all allow.
- **Proxy / middleware**: the HTTP layer wraps handlers and returns 429 with \`Retry-After\`.` },
      { title: "SOLID principles", body: `- **SRP**: limiter decides; middleware maps decision to HTTP; clock tells time.
- **OCP**: new algorithm (sliding window counter, leaky bucket) is a new class registered in the factory.
- **LSP**: every limiter honours "never admits more than configured" for the same \`allow\` contract.
- **DIP**: limiters depend on an injected clock, not \`time.time\`.` },
      { title: "API design", body: `\`\`\`python
limiter = create_limiter("token_bucket", capacity=20, refill_per_sec=10)
if not limiter.allow(f"user:{uid}"):
    return 429, {"Retry-After": "1"}
\`\`\`
Response headers: \`X-RateLimit-Limit\`, \`X-RateLimit-Remaining\`, \`X-RateLimit-Reset\` / \`Retry-After\`. Config per route: \`{route: "/search", key: "user", algo: "token_bucket", capacity: 20, rate: 10}\`.` },
      { title: "Database schema", body: `No relational schema on the hot path. Persist **configuration** only:
\`\`\`sql
rate_limit_rules(id PK, route, key_type ENUM('user','ip','api_key'), algorithm, limit_or_capacity INT,
                 window_or_rate NUMERIC, enabled BOOL, updated_at)
\`\`\`
Counters live in memory (single node) or Redis (fleet): \`HSET rl:{key} tokens 7.5 ts 1700000000.12\` with a TTL so idle keys expire.` },
      { title: "Edge cases", body: `- Fixed window allows 2N at a window boundary (N at :59.9, N at :00.1).
- Long idle: tokens cap at capacity, never accumulate beyond.
- Clock moving backwards (wall clock): use monotonic time; clamp negative elapsed to 0.
- Zero or negative configuration values: reject at construction.
- Unbounded key cardinality (attackers rotating IPs): evict idle state (LRU/TTL).
- Sliding log memory is O(limit) per key; very high limits favour the sliding window counter approximation.` },
      { title: "Concurrency considerations", body: `- \`allow\` is read-modify-write: without a lock, two threads read tokens=1 and both pass.
- Single lock per limiter is correct and simple; under contention use **lock striping** (hash key to one of K locks) or per-key locks.
- Distributed: a Redis Lua script (or \`INCR\` + \`EXPIRE\` for fixed window) makes the check-and-update atomic on the server; avoid GET-then-SET from the app.
- Local pre-check + async sync to Redis trades strictness for latency; state which you choose.` },
      { title: "Implementation challenges", body: `- Lazy refill math with floats: \`tokens = min(cap, tokens + elapsed * rate)\`.
- Window alignment: \`start = now - (now % window)\`.
- Expiring old timestamps from a deque in amortised O(1).
- Making tests deterministic without sleeping.` },
    ],
    reference: {
      nodes: [
        { id: "rl", label: "RateLimiter\n+ allow(key): bool", kind: "interface" },
        { id: "tb", label: "TokenBucketLimiter\n- capacity: int\n- refill_per_sec: float\n- buckets: Map<key, Bucket>\n+ allow(key): bool", kind: "class" },
        { id: "bucket", label: "Bucket\n- tokens: float\n- last_refill: float", kind: "class" },
        { id: "fw", label: "FixedWindowLimiter\n- limit: int\n- window: float\n- counters: Map<key, (start, n)>\n+ allow(key): bool", kind: "class" },
        { id: "sl", label: "SlidingWindowLogLimiter\n- limit: int\n- window: float\n- logs: Map<key, Deque>\n+ allow(key): bool", kind: "class" },
        { id: "clock", label: "Clock\n+ now(): float", kind: "interface" },
        { id: "factory", label: "RateLimiterFactory\n+ create(algorithm, **cfg)", kind: "class" },
        { id: "mw", label: "RateLimitMiddleware\n- limiter: RateLimiter\n- key_fn: Request -> str\n+ handle(req): Response", kind: "class" },
        { id: "algo", label: "Algorithm\nTOKEN_BUCKET\nFIXED_WINDOW\nSLIDING_LOG", kind: "enum" },
      ],
      edges: [
        { from: "tb", to: "rl", label: "implements" },
        { from: "fw", to: "rl", label: "implements" },
        { from: "sl", to: "rl", label: "implements" },
        { from: "tb", to: "bucket", label: "has 0..*" },
        { from: "tb", to: "clock", label: "uses" },
        { from: "fw", to: "clock", label: "uses" },
        { from: "sl", to: "clock", label: "uses" },
        { from: "factory", to: "rl", label: "creates" },
        { from: "factory", to: "algo", label: "uses" },
        { from: "mw", to: "rl", label: "uses" },
      ],
    },
    rubric: [
      { dimension: "Requirement coverage", keywords: ["per key", "allow", "burst", "429", "window", "capacity"] },
      { dimension: "Class design", keywords: ["ratelimiter", "tokenbucket", "token bucket", "fixedwindow", "sliding", "bucket", "clock"] },
      { dimension: "Design patterns", keywords: ["strategy", "factory", "decorator", "middleware", "composite"] },
      { dimension: "SOLID principles", keywords: ["open/closed", "dependency inversion", "inject", "single responsibility"] },
      { dimension: "Concurrency", keywords: ["lock", "atomic", "lua", "striping", "race", "thread-safe"] },
      { dimension: "Trade-offs", keywords: ["boundary", "memory", "sliding window counter", "approximation", "monotonic", "refill"] },
      { dimension: "Scalability", keywords: ["redis", "distributed", "ttl", "evict", "shard"] },
      { dimension: "API design", keywords: ["retry-after", "x-ratelimit", "remaining", "allow("] },
    ],
    followUps: [
      "Show the exact interleaving that over-admits without a lock. How does a Redis deployment avoid it?",
      "Why does the fixed window allow 2x the limit, and what does the sliding window counter approximation cost you?",
      "An attacker sends requests from 10M distinct IPs. What happens to your memory and how do you bound it?",
      "Your app runs on 50 nodes. Compare a central Redis limiter against local limiters with limit/50 each.",
      "Redis is down. Do you fail open or fail closed, and for which endpoints?",
      "Support per-request cost (a bulk API call costs 10 tokens). What changes?",
      "Why monotonic time instead of time.time()?",
    ],
    code: {
      python: {
        starter: `from abc import ABC, abstractmethod
import time


class RateLimiter(ABC):
    @abstractmethod
    def allow(self, key: str) -> bool:
        """True if this request for \`key\` is within the limit (and consume quota)."""


class TokenBucketLimiter(RateLimiter):
    def __init__(self, capacity: int, refill_per_sec: float, clock=time.monotonic):
        """Each key starts full. Tokens refill continuously (fractional) and never exceed capacity.
        Raise ValueError for non-positive parameters."""
        raise NotImplementedError

    def allow(self, key: str) -> bool:
        raise NotImplementedError


class FixedWindowLimiter(RateLimiter):
    def __init__(self, limit: int, window_sec: float, clock=time.monotonic):
        """At most \`limit\` requests per aligned window [k*window, (k+1)*window)."""
        raise NotImplementedError

    def allow(self, key: str) -> bool:
        raise NotImplementedError


class SlidingWindowLogLimiter(RateLimiter):
    def __init__(self, limit: int, window_sec: float, clock=time.monotonic):
        """At most \`limit\` requests within any trailing \`window_sec\` (a request at t expires at t + window)."""
        raise NotImplementedError

    def allow(self, key: str) -> bool:
        raise NotImplementedError


def create_limiter(algorithm: str, **config) -> RateLimiter:
    """algorithm: "token_bucket" | "fixed_window" | "sliding_log". Raise ValueError if unknown."""
    raise NotImplementedError
`,
        solution: `from abc import ABC, abstractmethod
from collections import deque
import threading
import time


class RateLimiter(ABC):
    @abstractmethod
    def allow(self, key: str) -> bool:
        """True if this request for \`key\` is within the limit (and consume quota)."""


def _positive(**kw):
    for name, v in kw.items():
        if v <= 0:
            raise ValueError(f"{name} must be > 0")


class TokenBucketLimiter(RateLimiter):
    def __init__(self, capacity, refill_per_sec, clock=time.monotonic):
        _positive(capacity=capacity, refill_per_sec=refill_per_sec)
        self.capacity = capacity
        self.rate = refill_per_sec
        self._clock = clock
        self._buckets = {}  # key -> [tokens, last]
        self._lock = threading.Lock()  # shortcut: one lock per limiter; stripe locks by key hash under contention

    def allow(self, key):
        with self._lock:
            now = self._clock()
            tokens, last = self._buckets.get(key, (self.capacity, now))
            tokens = min(self.capacity, tokens + max(0.0, now - last) * self.rate)
            allowed = tokens >= 1
            self._buckets[key] = (tokens - 1 if allowed else tokens, now)
            return allowed


class FixedWindowLimiter(RateLimiter):
    def __init__(self, limit, window_sec, clock=time.monotonic):
        _positive(limit=limit, window_sec=window_sec)
        self.limit = limit
        self.window = window_sec
        self._clock = clock
        self._counters = {}  # key -> (window_start, count)
        self._lock = threading.Lock()

    def allow(self, key):
        with self._lock:
            now = self._clock()
            start = now - (now % self.window)
            ws, count = self._counters.get(key, (start, 0))
            if ws != start:
                ws, count = start, 0
            if count >= self.limit:
                return False
            self._counters[key] = (ws, count + 1)
            return True


class SlidingWindowLogLimiter(RateLimiter):
    def __init__(self, limit, window_sec, clock=time.monotonic):
        _positive(limit=limit, window_sec=window_sec)
        self.limit = limit
        self.window = window_sec
        self._clock = clock
        self._logs = {}
        self._lock = threading.Lock()

    def allow(self, key):
        with self._lock:
            now = self._clock()
            log = self._logs.setdefault(key, deque())
            while log and log[0] <= now - self.window:
                log.popleft()
            if len(log) >= self.limit:
                return False
            log.append(now)
            return True


_ALGORITHMS = {
    "token_bucket": TokenBucketLimiter,
    "fixed_window": FixedWindowLimiter,
    "sliding_log": SlidingWindowLogLimiter,
}


def create_limiter(algorithm, **config):
    if algorithm not in _ALGORITHMS:
        raise ValueError(f"unknown algorithm {algorithm!r}")
    return _ALGORITHMS[algorithm](**config)
`,
        tests: `import threading


class FakeClock:
    def __init__(self, t=0.0):
        self.t = t

    def __call__(self):
        return self.t

    def advance(self, dt):
        self.t += dt


def _count(limiter, key, n):
    return sum(limiter.allow(key) for _ in range(n))


def test_token_bucket_burst_then_refill():
    clock = FakeClock()
    tb = TokenBucketLimiter(capacity=5, refill_per_sec=2, clock=clock)
    assert _count(tb, "u", 10) == 5
    clock.advance(0.5)          # +1 token
    assert _count(tb, "u", 3) == 1
    clock.advance(0.25)         # +0.5 token, not enough
    assert tb.allow("u") is False
    clock.advance(0.25)
    assert tb.allow("u") is True


def test_token_bucket_caps_at_capacity_after_idle():
    clock = FakeClock()
    tb = TokenBucketLimiter(capacity=3, refill_per_sec=1, clock=clock)
    _count(tb, "u", 3)
    clock.advance(1000)
    assert _count(tb, "u", 10) == 3


def test_keys_are_isolated():
    clock = FakeClock()
    tb = TokenBucketLimiter(2, 1, clock=clock)
    assert _count(tb, "alice", 5) == 2
    assert _count(tb, "bob", 5) == 2


def test_fixed_window_resets_and_allows_boundary_burst():
    clock = FakeClock(0.0)
    fw = FixedWindowLimiter(limit=3, window_sec=10, clock=clock)
    assert _count(fw, "k", 5) == 3
    clock.t = 9.9
    assert fw.allow("k") is False
    clock.t = 10.0
    assert _count(fw, "k", 5) == 3   # new window: the known 2x boundary weakness


def test_sliding_log_has_no_boundary_burst():
    clock = FakeClock(0.0)
    sl = SlidingWindowLogLimiter(limit=3, window_sec=10, clock=clock)
    clock.t = 9.0
    assert _count(sl, "k", 3) == 3
    clock.t = 10.0
    assert sl.allow("k") is False
    clock.t = 19.0                   # requests at 9.0 have expired
    assert _count(sl, "k", 5) == 3


def test_factory_and_validation():
    clock = FakeClock()
    assert isinstance(create_limiter("token_bucket", capacity=1, refill_per_sec=1, clock=clock), TokenBucketLimiter)
    assert isinstance(create_limiter("fixed_window", limit=1, window_sec=1, clock=clock), FixedWindowLimiter)
    assert isinstance(create_limiter("sliding_log", limit=1, window_sec=1, clock=clock), SlidingWindowLogLimiter)
    for bad in (lambda: create_limiter("nope"), lambda: TokenBucketLimiter(0, 1, clock), lambda: FixedWindowLimiter(1, 0, clock)):
        try:
            bad()
            raise AssertionError("expected ValueError")
        except ValueError:
            pass


def test_concurrent_calls_never_over_admit():
    clock = FakeClock()
    tb = TokenBucketLimiter(capacity=100, refill_per_sec=1, clock=clock)
    allowed = []

    def hammer():
        allowed.append(_count(tb, "shared", 50))

    threads = [threading.Thread(target=hammer) for _ in range(8)]
    for t in threads: t.start()
    for t in threads: t.join()
    assert sum(allowed) == 100
`,
      },
      java: `import java.util.*;
import java.util.function.DoubleSupplier;

interface RateLimiter { boolean allow(String key); }

class TokenBucketLimiter implements RateLimiter {
    private final int capacity; private final double refillPerSec; private final DoubleSupplier clock;
    private final Map<String, double[]> buckets = new HashMap<>(); // key -> {tokens, lastRefill}
    TokenBucketLimiter(int capacity, double refillPerSec, DoubleSupplier clock) {
        if (capacity <= 0 || refillPerSec <= 0) throw new IllegalArgumentException("must be > 0");
        this.capacity = capacity; this.refillPerSec = refillPerSec; this.clock = clock;
    }
    public synchronized boolean allow(String key) { throw new UnsupportedOperationException("TODO"); }
}

class FixedWindowLimiter implements RateLimiter {
    private final int limit; private final double windowSec; private final DoubleSupplier clock;
    FixedWindowLimiter(int limit, double windowSec, DoubleSupplier clock) { this.limit = limit; this.windowSec = windowSec; this.clock = clock; }
    public synchronized boolean allow(String key) { throw new UnsupportedOperationException("TODO"); }
}

class SlidingWindowLogLimiter implements RateLimiter {
    private final int limit; private final double windowSec; private final DoubleSupplier clock;
    private final Map<String, ArrayDeque<Double>> logs = new HashMap<>();
    SlidingWindowLogLimiter(int limit, double windowSec, DoubleSupplier clock) { this.limit = limit; this.windowSec = windowSec; this.clock = clock; }
    public synchronized boolean allow(String key) { throw new UnsupportedOperationException("TODO"); }
}

class RateLimiterFactory {
    static RateLimiter create(String algorithm, int limit, double rateOrWindow, DoubleSupplier clock) {
        throw new UnsupportedOperationException("TODO");
    }
}

public class Main {
    public static void main(String[] args) {
        DoubleSupplier clock = () -> System.nanoTime() / 1e9;
        RateLimiter limiter = new TokenBucketLimiter(10, 5, clock);
        System.out.println("Rate limiter starter ready: " + limiter.getClass().getSimpleName());
    }
}
`,
      cpp: `#include <chrono>
#include <deque>
#include <functional>
#include <iostream>
#include <memory>
#include <mutex>
#include <stdexcept>
#include <string>
#include <unordered_map>

using Clock = std::function<double()>;

class RateLimiter {
public:
    virtual ~RateLimiter() = default;
    virtual bool allow(const std::string& key) = 0;
};

class TokenBucketLimiter : public RateLimiter {
public:
    TokenBucketLimiter(int capacity, double refillPerSec, Clock clock)
        : capacity_(capacity), refillPerSec_(refillPerSec), clock_(std::move(clock)) {
        if (capacity <= 0 || refillPerSec <= 0) throw std::invalid_argument("must be > 0");
    }
    bool allow(const std::string&) override { throw std::logic_error("TODO"); }
private:
    struct Bucket { double tokens, last; };
    int capacity_;
    double refillPerSec_;
    Clock clock_;
    std::mutex mu_;
    std::unordered_map<std::string, Bucket> buckets_;
};

class SlidingWindowLogLimiter : public RateLimiter {
public:
    SlidingWindowLogLimiter(int limit, double windowSec, Clock clock) : limit_(limit), windowSec_(windowSec), clock_(std::move(clock)) {}
    bool allow(const std::string&) override { throw std::logic_error("TODO"); }
private:
    int limit_;
    double windowSec_;
    Clock clock_;
    std::mutex mu_;
    std::unordered_map<std::string, std::deque<double>> logs_;
};

std::unique_ptr<RateLimiter> createLimiter(const std::string&, int, double, Clock) { throw std::logic_error("TODO"); }

int main() {
    Clock clock = [] {
        return std::chrono::duration<double>(std::chrono::steady_clock::now().time_since_epoch()).count();
    };
    TokenBucketLimiter limiter(10, 5, clock);
    std::cout << "Rate limiter starter ready" << std::endl;
}
`,
    },
    next: ["logging-framework", "payment-system"],
  },
  {
    slug: "payment-system",
    kind: 'LLD',
    title: "Payment System",
    difficulty: "Hard",
    tags: ["state-pattern", "strategy-pattern", "concurrency", "api-design", "database-indexing"],
    companies: ["Stripe", "Razorpay", "PayPal", "Amazon", "PhonePe", "Juspay"],
    summary: "Design the payment lifecycle (authorize, capture, refund, void) with pluggable methods, a gateway abstraction, idempotency and safe concurrency.",
    statement: `Design the **payment service** of an e-commerce platform. An order creates a payment with an amount, currency and **payment method** (card, UPI, wallet). The service **authorizes** with an external gateway, later **captures** (when the order ships), and may **refund** fully or in several partial refunds, or **void** an authorization that was never captured.

Money must never be created or lost: every state transition is validated, refunds can never exceed what was captured, client retries must not double-charge (**idempotency keys**), and concurrent operations on the same payment must be serialised. The external gateway is unreliable and must be abstracted behind an interface.`,
    functional: [
      "Create a payment for an order with amount (minor units), currency and method; validate the method.",
      "Authorize via the gateway; a decline moves the payment to FAILED.",
      "Capture the authorized amount, or a smaller partial capture.",
      "Refund partially or fully, multiple times, never beyond the captured amount.",
      "Void an authorization that has not been captured.",
      "Reject illegal transitions (capture before authorize, void after capture, refund on failed).",
      "Idempotent create: same idempotency key returns the same payment; same key with different parameters is rejected.",
      "Query a payment with its status and amounts.",
    ],
    nonFunctional: [
      "Correctness and auditability over throughput: every transition is recorded (ledger).",
      "Exactly-once effect per client request via idempotency keys.",
      "Concurrency safety: parallel refunds/captures on one payment never exceed limits.",
      "Resilience to gateway timeouts: unknown outcomes are reconciled, not guessed.",
      "Security: no raw card numbers stored (tokenise; PCI scope minimised).",
      "Extensible to new methods and gateways without changing the lifecycle code.",
    ],
    clarifyingQuestions: [
      { q: "Auth + capture in two steps or a single charge?", a: "Two steps (authorize then capture); single-step \"sale\" is authorize+capture." },
      { q: "Can we capture less than authorized? More than once?", a: "One capture, any amount up to the authorized amount." },
      { q: "Multiple partial refunds?", a: "Yes, until the captured amount is exhausted." },
      { q: "How is money represented?", a: "Integer minor units (paise/cents) plus ISO currency code; no floats." },
      { q: "What if the gateway times out?", a: "Mark the attempt unknown, reconcile with the gateway later using our payment id as its idempotency key." },
      { q: "Do we store card numbers?", a: "No; the gateway tokenises. For this exercise, validate format (Luhn) only." },
      { q: "Multi-currency conversion?", a: "Out of scope; each payment has one currency." },
    ],
    hints: [
      "Draw the payment lifecycle first: which states exist and which arrows are legal.",
      "Entities: Payment, PaymentStatus, PaymentMethod (Card/UPI/Wallet), PaymentGateway, PaymentService, Refund, LedgerEntry.",
      "PaymentService orchestrates; Payment owns its state and amounts; Gateway is an interface the service depends on.",
      "State pattern (or a transition table) for the lifecycle; Strategy for payment methods and gateways; Adapter for each real provider.",
      "Lock per payment (or SELECT ... FOR UPDATE / version column) around check-and-update; UNIQUE idempotency key for creates.",
      "Use a double-entry ledger for audit; pass your own id to the gateway as its idempotency key so retries after timeouts are safe; reconcile unknown outcomes asynchronously.",
    ],
    sections: [
      { title: "Entities and classes", body: `- **Payment**: id, order_id, amount, currency, method, status, captured, refunded, idempotency_key.
- **PaymentStatus**: CREATED, AUTHORIZED, CAPTURED, PARTIALLY_REFUNDED, REFUNDED, VOIDED, FAILED.
- **PaymentMethod** (abstract) with **Card**, **UPI**, **Wallet**: \`validate()\`.
- **PaymentGateway** (interface): \`authorize\`, \`capture\`, \`refund\`, \`void\`; adapters per provider (Stripe, Razorpay).
- **PaymentService**: lifecycle orchestration, idempotency, locking.
- **Refund**: id, payment_id, amount, status.
- **LedgerEntry**: double-entry debit/credit lines for every money movement.` },
      { title: "Class relationships", body: `- PaymentService *uses* PaymentGateway and *creates* Payments and Refunds.
- Payment *has* one PaymentMethod and *has* 0..* Refunds.
- Card, UPI, Wallet *extend* PaymentMethod; StripeAdapter *implements* PaymentGateway.
- Payment *has* one PaymentStatus; transitions are defined in one table.` },
      { title: "Design patterns", body: `- **State**: lifecycle as a transition table \`{CREATED: {AUTHORIZED, FAILED}, AUTHORIZED: {CAPTURED, VOIDED}, ...}\`; illegal transitions raise.
- **Strategy**: payment methods validate and serialise themselves; gateway chosen per method/region (routing).
- **Adapter**: each provider SDK adapted to \`PaymentGateway\`.
- **Factory**: build a PaymentMethod from the API payload.
- **Observer / outbox**: emit \`payment.captured\` events for orders, invoicing, notifications.` },
      { title: "SOLID principles", body: `- **SRP**: Payment holds state rules; service handles orchestration; gateway adapters handle protocols.
- **OCP**: new method or gateway is a new class; the lifecycle is untouched.
- **LSP**: any gateway adapter honours the same success/failure contract.
- **ISP**: refund-capable gateways vs auth-only methods can be split if a provider lacks refunds.
- **DIP**: service depends on the gateway interface, enabling fakes in tests and multi-provider routing.` },
      { title: "API design", body: `\`\`\`http
POST /payments            Idempotency-Key: ord-42-pay
{ "order_id": "ord-42", "amount": 129900, "currency": "INR", "method": {"type": "card", "token": "tok_..."} }
-> 201 { "id": "pay_1", "status": "CREATED" }
POST /payments/pay_1/authorize
POST /payments/pay_1/capture  { "amount": 129900 }
POST /payments/pay_1/refunds  { "amount": 50000 }  Idempotency-Key: rf-1
POST /payments/pay_1/void
GET  /payments/pay_1
\`\`\`
Errors: \`409\` illegal transition or idempotency conflict, \`402\` declined, \`422\` invalid method.` },
      { title: "Database schema", body: `\`\`\`sql
payments(id PK, order_id, amount BIGINT, currency CHAR(3), method_type, method_token,
         status, captured BIGINT DEFAULT 0, refunded BIGINT DEFAULT 0, version INT,
         idempotency_key UNIQUE, created_at, updated_at,
         CHECK (refunded <= captured AND captured <= amount))
refunds(id PK, payment_id FK, amount BIGINT, status, idempotency_key UNIQUE, created_at)
payment_events(id PK, payment_id FK, from_status, to_status, gateway_ref, created_at)   -- audit
ledger_entries(id PK, txn_id, account, debit BIGINT, credit BIGINT, created_at)          -- sum(debit)=sum(credit) per txn_id
\`\`\`
Indexes: \`payments(order_id)\`, \`refunds(payment_id)\`, \`payment_events(payment_id, created_at)\`.` },
      { title: "Edge cases", body: `- Gateway timeout on capture: outcome unknown; do not mark failed, reconcile.
- Duplicate create with the same key but a different amount: reject (409), never silently return.
- Refund of 1 more than remaining; concurrent refunds that individually fit but together exceed.
- Void after partial capture; capture after void; capture greater than authorized.
- Authorization expiry (typically 7 days) before capture.
- Invalid card number (Luhn), malformed UPI VPA, zero/negative amount, unknown currency.` },
      { title: "Concurrency considerations", body: `- Serialise mutations per payment: in-process lock per payment id, or in SQL \`SELECT ... FOR UPDATE\` / optimistic \`UPDATE ... WHERE version = :v\`.
- The DB \`CHECK (refunded <= captured)\` is the last line of defence against races.
- Idempotency: insert the key with a UNIQUE constraint **before** calling the gateway; a concurrent duplicate gets the stored response.
- Do not hold a DB transaction open across a slow gateway call; use a PENDING state + outbox, then finalise.
- Webhooks from the gateway can arrive before your own API response returns; make transition handling idempotent.` },
      { title: "Implementation challenges", body: `- Getting the transition table complete and enforced in one place.
- Handling the three-valued gateway result (success, failure, unknown).
- Keeping idempotency semantics precise: same key + same request = same response.
- Money arithmetic in integers and per-currency minor-unit exponents (JPY has 0).` },
    ],
    reference: {
      nodes: [
        { id: "svc", label: "PaymentService\n- gateway: PaymentGateway\n- by_key: Map<key, Payment>\n+ create_payment(...)\n+ capture(id, amt)\n+ refund(id, amt)", kind: "class" },
        { id: "pay", label: "Payment\n- amount: int\n- status: PaymentStatus\n- captured: int\n- refunded: int\n+ transition(to)", kind: "class" },
        { id: "status", label: "PaymentStatus\nCREATED, AUTHORIZED\nCAPTURED, REFUNDED\nPARTIALLY_REFUNDED\nVOIDED, FAILED", kind: "enum" },
        { id: "method", label: "PaymentMethod\n+ validate()", kind: "class" },
        { id: "card", label: "Card\n- token / number\n+ validate(): luhn", kind: "class" },
        { id: "upi", label: "UPI\n- vpa: str\n+ validate()", kind: "class" },
        { id: "wallet", label: "Wallet\n- wallet_id: str", kind: "class" },
        { id: "gw", label: "PaymentGateway\n+ authorize(id, amt, m): bool\n+ capture(id, amt): bool\n+ refund(id, amt): bool", kind: "interface" },
        { id: "adapter", label: "StripeAdapter\n+ authorize(...)\n+ capture(...)", kind: "class" },
        { id: "refund", label: "Refund\n- id: str\n- amount: int\n- status: str", kind: "class" },
        { id: "ledger", label: "LedgerEntry\n- txn_id: str\n- account: str\n- debit: int\n- credit: int", kind: "class" },
      ],
      edges: [
        { from: "svc", to: "gw", label: "uses" },
        { from: "svc", to: "pay", label: "creates" },
        { from: "pay", to: "status", label: "has 1" },
        { from: "pay", to: "method", label: "has 1" },
        { from: "card", to: "method", label: "extends" },
        { from: "upi", to: "method", label: "extends" },
        { from: "wallet", to: "method", label: "extends" },
        { from: "adapter", to: "gw", label: "implements" },
        { from: "pay", to: "refund", label: "has 0..*" },
        { from: "svc", to: "ledger", label: "creates" },
      ],
    },
    rubric: [
      { dimension: "Requirement coverage", keywords: ["authorize", "capture", "refund", "partial", "void", "failed"] },
      { dimension: "Class design", keywords: ["payment", "paymentservice", "paymentmethod", "paymentgateway", "refund", "paymentstatus"] },
      { dimension: "Design patterns", keywords: ["state", "transition", "strategy", "adapter", "factory", "outbox"] },
      { dimension: "Concurrency", keywords: ["lock", "for update", "version", "optimistic", "race", "serialize"] },
      { dimension: "Fault tolerance", keywords: ["idempotency", "idempotent", "timeout", "reconcile", "retry", "webhook"] },
      { dimension: "Database design", keywords: ["payments", "refunds", "ledger", "unique", "check", "index"] },
      { dimension: "API design", keywords: ["idempotency-key", "post /payments", "409", "minor units", "currency"] },
      { dimension: "Trade-offs", keywords: ["double-entry", "unknown", "pending", "consistency", "pci", "tokenize"] },
    ],
    followUps: [
      "The gateway times out on capture. Did the customer pay? What does your system do next, and when?",
      "Two refund requests of 600 arrive concurrently on a 1000 capture. Show exactly what prevents a 1200 refund.",
      "A client retries POST /payments with the same idempotency key but a different amount. What do you return?",
      "Why should you not hold a database transaction open across the gateway call? What do you do instead?",
      "Add a second gateway and route UPI to it with failover. Which classes change?",
      "How does a double-entry ledger help you find bugs a status column cannot?",
      "The gateway webhook for \"captured\" arrives before your capture API call returns. Walk through it.",
    ],
    code: {
      python: {
        starter: `from abc import ABC, abstractmethod
from enum import Enum


class PaymentError(Exception):
    """Invalid input, illegal transition, idempotency conflict, or gateway rejection of capture/refund/void."""


class PaymentStatus(Enum):
    CREATED = "CREATED"
    AUTHORIZED = "AUTHORIZED"
    CAPTURED = "CAPTURED"
    PARTIALLY_REFUNDED = "PARTIALLY_REFUNDED"
    REFUNDED = "REFUNDED"
    VOIDED = "VOIDED"
    FAILED = "FAILED"


class PaymentMethod(ABC):
    @abstractmethod
    def validate(self) -> None:
        """Raise PaymentError if the method details are malformed."""


class Card(PaymentMethod):
    def __init__(self, number: str):
        self.number = number

    def validate(self) -> None:
        """13-19 digits passing the Luhn checksum."""
        raise NotImplementedError


class UPI(PaymentMethod):
    def __init__(self, vpa: str):
        self.vpa = vpa

    def validate(self) -> None:
        """Looks like handle@bank."""
        raise NotImplementedError


class PaymentGateway(ABC):
    @abstractmethod
    def authorize(self, payment_id: str, amount: int, method: PaymentMethod) -> bool: ...
    @abstractmethod
    def capture(self, payment_id: str, amount: int) -> bool: ...
    @abstractmethod
    def refund(self, payment_id: str, amount: int) -> bool: ...
    @abstractmethod
    def void(self, payment_id: str) -> bool: ...


class Payment:
    """Public attributes: id, order_id, amount, currency, method, status, captured, refunded."""


class PaymentService:
    def __init__(self, gateway: PaymentGateway):
        raise NotImplementedError

    def create_payment(self, order_id: str, amount: int, currency: str, method: PaymentMethod, idempotency_key: str) -> Payment:
        """amount: positive int in minor units; currency: 3 upper-case letters. Status CREATED.
        Same key + same (order_id, amount, currency) returns the same Payment; same key with different values raises."""
        raise NotImplementedError

    def get(self, payment_id: str) -> Payment:
        raise NotImplementedError

    def authorize(self, payment_id: str) -> Payment:
        """CREATED -> AUTHORIZED, or FAILED if the gateway declines."""
        raise NotImplementedError

    def capture(self, payment_id: str, amount: int = None) -> Payment:
        """AUTHORIZED -> CAPTURED for amount (default: full) <= authorized. Gateway False -> PaymentError, state unchanged."""
        raise NotImplementedError

    def refund(self, payment_id: str, amount: int) -> Payment:
        """From CAPTURED/PARTIALLY_REFUNDED; total refunded never exceeds captured. -> PARTIALLY_REFUNDED or REFUNDED."""
        raise NotImplementedError

    def void(self, payment_id: str) -> Payment:
        """AUTHORIZED -> VOIDED."""
        raise NotImplementedError
`,
        solution: `from abc import ABC, abstractmethod
from enum import Enum
import itertools
import re
import threading


class PaymentError(Exception):
    """Invalid input, illegal transition, idempotency conflict, or gateway rejection of capture/refund/void."""


class PaymentStatus(Enum):
    CREATED = "CREATED"
    AUTHORIZED = "AUTHORIZED"
    CAPTURED = "CAPTURED"
    PARTIALLY_REFUNDED = "PARTIALLY_REFUNDED"
    REFUNDED = "REFUNDED"
    VOIDED = "VOIDED"
    FAILED = "FAILED"


S = PaymentStatus
TRANSITIONS = {
    S.CREATED: {S.AUTHORIZED, S.FAILED},
    S.AUTHORIZED: {S.CAPTURED, S.VOIDED},
    S.CAPTURED: {S.PARTIALLY_REFUNDED, S.REFUNDED},
    S.PARTIALLY_REFUNDED: {S.PARTIALLY_REFUNDED, S.REFUNDED},
    S.REFUNDED: set(), S.VOIDED: set(), S.FAILED: set(),
}


class PaymentMethod(ABC):
    @abstractmethod
    def validate(self) -> None:
        """Raise PaymentError if the method details are malformed."""


class Card(PaymentMethod):
    def __init__(self, number):
        self.number = number

    def validate(self):
        digits = self.number.replace(" ", "")
        if not digits.isdigit() or not 13 <= len(digits) <= 19:
            raise PaymentError("invalid card number")
        total = 0
        for i, ch in enumerate(reversed(digits)):
            d = int(ch)
            if i % 2:
                d = d * 2 - 9 if d > 4 else d * 2
            total += d
        if total % 10:
            raise PaymentError("card number fails Luhn check")


class UPI(PaymentMethod):
    def __init__(self, vpa):
        self.vpa = vpa

    def validate(self):
        if not re.fullmatch(r"[\\w.\\-]{2,}@[A-Za-z]{2,}", self.vpa or ""):
            raise PaymentError("invalid UPI VPA")


class PaymentGateway(ABC):
    @abstractmethod
    def authorize(self, payment_id, amount, method): ...
    @abstractmethod
    def capture(self, payment_id, amount): ...
    @abstractmethod
    def refund(self, payment_id, amount): ...
    @abstractmethod
    def void(self, payment_id): ...


class Payment:
    def __init__(self, pid, order_id, amount, currency, method, key):
        self.id, self.order_id, self.amount, self.currency = pid, order_id, amount, currency
        self.method, self.idempotency_key = method, key
        self.status = PaymentStatus.CREATED
        self.captured = 0
        self.refunded = 0
        self.lock = threading.Lock()

    def transition(self, to):
        if to not in TRANSITIONS[self.status]:
            raise PaymentError(f"illegal transition {self.status.value} -> {to.value}")
        self.status = to


class PaymentService:
    def __init__(self, gateway):
        self._gateway = gateway
        self._payments = {}
        self._by_key = {}
        self._ids = itertools.count(1)
        self._lock = threading.Lock()

    def create_payment(self, order_id, amount, currency, method, idempotency_key):
        if not isinstance(amount, int) or amount <= 0:
            raise PaymentError("amount must be a positive integer of minor units")
        if not re.fullmatch(r"[A-Z]{3}", currency or ""):
            raise PaymentError("currency must be an ISO 4217 code")
        if not idempotency_key:
            raise PaymentError("idempotency key required")
        method.validate()
        with self._lock:
            existing = self._by_key.get(idempotency_key)
            if existing:
                if (existing.order_id, existing.amount, existing.currency) != (order_id, amount, currency):
                    raise PaymentError("idempotency key reused with different parameters")
                return existing
            p = Payment(f"pay_{next(self._ids)}", order_id, amount, currency, method, idempotency_key)
            self._payments[p.id] = self._by_key[idempotency_key] = p
            return p

    def get(self, payment_id):
        p = self._payments.get(payment_id)
        if p is None:
            raise PaymentError("unknown payment")
        return p

    # shortcut: gateway calls run under the per-payment lock; in production use a PENDING state + outbox
    # so no lock or DB transaction is held across a slow network call.
    def authorize(self, payment_id):
        p = self.get(payment_id)
        with p.lock:
            if p.status is not S.CREATED:
                raise PaymentError(f"cannot authorize in {p.status.value}")
            ok = self._gateway.authorize(p.id, p.amount, p.method)
            p.transition(S.AUTHORIZED if ok else S.FAILED)
            return p

    def capture(self, payment_id, amount=None):
        p = self.get(payment_id)
        with p.lock:
            amount = p.amount if amount is None else amount
            if p.status is not S.AUTHORIZED:
                raise PaymentError(f"cannot capture in {p.status.value}")
            if not 0 < amount <= p.amount:
                raise PaymentError("capture amount exceeds authorization")
            if not self._gateway.capture(p.id, amount):
                raise PaymentError("gateway rejected capture")
            p.captured = amount
            p.transition(S.CAPTURED)
            return p

    def refund(self, payment_id, amount):
        p = self.get(payment_id)
        with p.lock:
            if p.status not in (S.CAPTURED, S.PARTIALLY_REFUNDED):
                raise PaymentError(f"cannot refund in {p.status.value}")
            if not 0 < amount <= p.captured - p.refunded:
                raise PaymentError("refund exceeds remaining captured amount")
            if not self._gateway.refund(p.id, amount):
                raise PaymentError("gateway rejected refund")
            p.refunded += amount
            p.transition(S.REFUNDED if p.refunded == p.captured else S.PARTIALLY_REFUNDED)
            return p

    def void(self, payment_id):
        p = self.get(payment_id)
        with p.lock:
            if p.status is not S.AUTHORIZED:
                raise PaymentError(f"cannot void in {p.status.value}")
            if not self._gateway.void(p.id):
                raise PaymentError("gateway rejected void")
            p.transition(S.VOIDED)
            return p
`,
        tests: `import threading

VISA = "4111111111111111"  # published test card number


class FakeGateway(PaymentGateway):
    def __init__(self, approve=True, capture_ok=True):
        self.approve, self.capture_ok = approve, capture_ok
        self.calls = []

    def authorize(self, payment_id, amount, method):
        self.calls.append(("authorize", amount))
        return self.approve

    def capture(self, payment_id, amount):
        self.calls.append(("capture", amount))
        return self.capture_ok

    def refund(self, payment_id, amount):
        self.calls.append(("refund", amount))
        return True

    def void(self, payment_id):
        self.calls.append(("void", 0))
        return True


def _raises(fn):
    try:
        fn()
    except PaymentError:
        return
    raise AssertionError("expected PaymentError")


def _captured(amount=1000, gw=None):
    svc = PaymentService(gw or FakeGateway())
    p = svc.create_payment("o1", amount, "INR", Card(VISA), "k1")
    svc.authorize(p.id)
    svc.capture(p.id)
    return svc, p


def test_happy_path_authorize_capture():
    gw = FakeGateway()
    svc, p = _captured(1000, gw)
    assert p.status == PaymentStatus.CAPTURED and p.captured == 1000
    assert gw.calls == [("authorize", 1000), ("capture", 1000)]


def test_decline_fails_payment_and_blocks_capture():
    svc = PaymentService(FakeGateway(approve=False))
    p = svc.create_payment("o1", 500, "INR", UPI("asha@okbank"), "k1")
    assert svc.authorize(p.id).status == PaymentStatus.FAILED
    _raises(lambda: svc.capture(p.id))
    _raises(lambda: svc.refund(p.id, 100))


def test_idempotent_create_and_conflict():
    svc = PaymentService(FakeGateway())
    a = svc.create_payment("o1", 500, "INR", Card(VISA), "k1")
    b = svc.create_payment("o1", 500, "INR", Card(VISA), "k1")
    assert a is b
    _raises(lambda: svc.create_payment("o1", 600, "INR", Card(VISA), "k1"))
    assert svc.create_payment("o2", 600, "INR", Card(VISA), "k2").id != a.id


def test_input_validation():
    svc = PaymentService(FakeGateway())
    _raises(lambda: svc.create_payment("o1", 500, "INR", Card("4111111111111112"), "k1"))
    _raises(lambda: svc.create_payment("o1", 500, "INR", UPI("not-a-vpa"), "k2"))
    _raises(lambda: svc.create_payment("o1", 0, "INR", Card(VISA), "k3"))
    _raises(lambda: svc.create_payment("o1", 10, "rupees", Card(VISA), "k4"))


def test_partial_refunds_until_exhausted():
    svc, p = _captured(1000)
    assert svc.refund(p.id, 300).status == PaymentStatus.PARTIALLY_REFUNDED
    _raises(lambda: svc.refund(p.id, 701))
    assert p.refunded == 300
    assert svc.refund(p.id, 700).status == PaymentStatus.REFUNDED
    _raises(lambda: svc.refund(p.id, 1))


def test_illegal_transitions_and_partial_capture():
    svc = PaymentService(FakeGateway())
    p = svc.create_payment("o1", 1000, "INR", Card(VISA), "k1")
    _raises(lambda: svc.capture(p.id))
    svc.authorize(p.id)
    _raises(lambda: svc.capture(p.id, 1001))
    svc.capture(p.id, 400)
    assert p.captured == 400
    _raises(lambda: svc.void(p.id))
    _raises(lambda: svc.refund(p.id, 500))


def test_void_and_gateway_capture_failure():
    svc = PaymentService(FakeGateway())
    p = svc.create_payment("o1", 1000, "INR", Card(VISA), "k1")
    svc.authorize(p.id)
    assert svc.void(p.id).status == PaymentStatus.VOIDED
    _raises(lambda: svc.capture(p.id))
    svc2 = PaymentService(FakeGateway(capture_ok=False))
    q = svc2.create_payment("o2", 1000, "INR", Card(VISA), "k2")
    svc2.authorize(q.id)
    _raises(lambda: svc2.capture(q.id))
    assert q.status == PaymentStatus.AUTHORIZED and q.captured == 0


def test_concurrent_refunds_never_exceed_capture():
    svc, p = _captured(500)
    ok = []

    def try_refund():
        try:
            svc.refund(p.id, 100)
            ok.append(1)
        except PaymentError:
            pass

    threads = [threading.Thread(target=try_refund) for _ in range(10)]
    for t in threads: t.start()
    for t in threads: t.join()
    assert len(ok) == 5 and p.refunded == 500 and p.status == PaymentStatus.REFUNDED
`,
      },
      java: `import java.util.*;

enum PaymentStatus { CREATED, AUTHORIZED, CAPTURED, PARTIALLY_REFUNDED, REFUNDED, VOIDED, FAILED }

class PaymentException extends RuntimeException {
    PaymentException(String msg) { super(msg); }
}

interface PaymentMethod { void validate(); }

class Card implements PaymentMethod {
    final String number;
    Card(String number) { this.number = number; }
    public void validate() { throw new UnsupportedOperationException("TODO: Luhn check"); }
}

class UPI implements PaymentMethod {
    final String vpa;
    UPI(String vpa) { this.vpa = vpa; }
    public void validate() { throw new UnsupportedOperationException("TODO"); }
}

interface PaymentGateway {
    boolean authorize(String paymentId, long amount, PaymentMethod method);
    boolean capture(String paymentId, long amount);
    boolean refund(String paymentId, long amount);
    boolean voidAuth(String paymentId);
}

class Payment {
    final String id, orderId, currency; final long amount; final PaymentMethod method;
    PaymentStatus status = PaymentStatus.CREATED;
    long captured, refunded;
    Payment(String id, String orderId, long amount, String currency, PaymentMethod method) {
        this.id = id; this.orderId = orderId; this.amount = amount; this.currency = currency; this.method = method;
    }
    void transition(PaymentStatus to) { throw new UnsupportedOperationException("TODO: enforce transition table"); }
}

class PaymentService {
    private final PaymentGateway gateway;
    private final Map<String, Payment> byKey = new HashMap<>();
    PaymentService(PaymentGateway gateway) { this.gateway = gateway; }
    Payment createPayment(String orderId, long amount, String currency, PaymentMethod m, String idempotencyKey) {
        throw new UnsupportedOperationException("TODO");
    }
    Payment authorize(String id) { throw new UnsupportedOperationException("TODO"); }
    Payment capture(String id, long amount) { throw new UnsupportedOperationException("TODO"); }
    Payment refund(String id, long amount) { throw new UnsupportedOperationException("TODO"); }
    Payment voidPayment(String id) { throw new UnsupportedOperationException("TODO"); }
}

public class Main {
    public static void main(String[] args) {
        PaymentGateway fake = new PaymentGateway() {
            public boolean authorize(String id, long amt, PaymentMethod m) { return true; }
            public boolean capture(String id, long amt) { return true; }
            public boolean refund(String id, long amt) { return true; }
            public boolean voidAuth(String id) { return true; }
        };
        PaymentService svc = new PaymentService(fake);
        System.out.println("Payment service starter ready");
    }
}
`,
      cpp: `#include <iostream>
#include <map>
#include <memory>
#include <mutex>
#include <stdexcept>
#include <string>

enum class PaymentStatus { CREATED, AUTHORIZED, CAPTURED, PARTIALLY_REFUNDED, REFUNDED, VOIDED, FAILED };

struct PaymentError : std::runtime_error { using std::runtime_error::runtime_error; };

class PaymentMethod {
public:
    virtual ~PaymentMethod() = default;
    virtual void validate() const = 0;
};

class Card : public PaymentMethod {
public:
    explicit Card(std::string number) : number(std::move(number)) {}
    void validate() const override { throw std::logic_error("TODO: Luhn check"); }
    std::string number;
};

class PaymentGateway {
public:
    virtual ~PaymentGateway() = default;
    virtual bool authorize(const std::string& id, long long amount, const PaymentMethod& m) = 0;
    virtual bool capture(const std::string& id, long long amount) = 0;
    virtual bool refund(const std::string& id, long long amount) = 0;
    virtual bool voidAuth(const std::string& id) = 0;
};

struct Payment {
    std::string id, orderId, currency;
    long long amount = 0, captured = 0, refunded = 0;
    std::shared_ptr<PaymentMethod> method;
    PaymentStatus status = PaymentStatus::CREATED;
    std::mutex mu;
    void transition(PaymentStatus) { throw std::logic_error("TODO: enforce transition table"); }
};

class PaymentService {
public:
    explicit PaymentService(PaymentGateway& g) : gateway_(g) {}
    Payment& createPayment(const std::string&, long long, const std::string&, std::shared_ptr<PaymentMethod>, const std::string&) {
        throw std::logic_error("TODO");
    }
    Payment& authorize(const std::string&) { throw std::logic_error("TODO"); }
    Payment& capture(const std::string&, long long) { throw std::logic_error("TODO"); }
    Payment& refund(const std::string&, long long) { throw std::logic_error("TODO"); }
    Payment& voidPayment(const std::string&) { throw std::logic_error("TODO"); }
    PaymentGateway& gateway() { return gateway_; }
private:
    PaymentGateway& gateway_;
    std::map<std::string, std::unique_ptr<Payment>> payments_;
};

class AlwaysApprove : public PaymentGateway {
public:
    bool authorize(const std::string&, long long, const PaymentMethod&) override { return true; }
    bool capture(const std::string&, long long) override { return true; }
    bool refund(const std::string&, long long) override { return true; }
    bool voidAuth(const std::string&) override { return true; }
};

int main() {
    AlwaysApprove gw;
    PaymentService svc(gw);
    std::cout << "Payment service starter ready" << std::endl;
}
`,
    },
    next: ["hotel-booking", "splitwise"],
  },
  {
    slug: "hotel-booking",
    kind: 'LLD',
    title: "Hotel Booking System",
    difficulty: "Medium",
    tags: ["oop", "strategy-pattern", "concurrency", "database-indexing", "api-design"],
    companies: ["Booking.com", "Expedia", "Airbnb", "MakeMyTrip", "OYO", "Agoda"],
    summary: "Design room search and booking for a hotel with date-range availability, pricing strategies, cancellations and no double booking.",
    statement: `Design the booking engine for a **hotel**. The hotel has rooms of several **types** (single, double, suite), each with a nightly rate. Guests search availability for a **date range** and room type, book a room, and may **cancel**. The price depends on a **pricing policy** (e.g. weekend surcharge) that the business wants to change without code surgery.

The hard requirement: a room is **never double-booked**, even when two guests try to book the last suite at the same moment. Date ranges are half-open (check-out day is free for the next guest).`,
    functional: [
      "Register rooms with number, type and nightly rate.",
      "Search available rooms by type and date range [check_in, check_out).",
      "Book a room of a given type for a guest; the system assigns a free room.",
      "Compute the total price via a pluggable pricing strategy (flat, weekend surcharge, seasonal).",
      "Cancel a booking, freeing the room for those dates; cancelling twice is rejected.",
      "Reject invalid ranges (check-out not after check-in, stays over the maximum length).",
      "Back-to-back stays on the same room are allowed (check-out day = next check-in).",
      "Look up a booking by id.",
    ],
    nonFunctional: [
      "Consistency: zero double bookings under concurrent requests.",
      "Search latency under ~100ms for a property with hundreds of rooms and a year of bookings.",
      "Extensible pricing and room types without changing booking logic.",
      "Auditability: bookings are never deleted, only moved to CANCELLED.",
      "Scales to many hotels by partitioning on hotel id.",
    ],
    clarifyingQuestions: [
      { q: "Does the guest pick a specific room or just a type?", a: "A type; the system assigns the lowest-numbered free room." },
      { q: "Is the check-out date a night of stay?", a: "No. Ranges are half-open [check_in, check_out)." },
      { q: "Is payment part of booking?", a: "Out of scope; mention a HOLD state with expiry when payment is added." },
      { q: "How is price computed?", a: "Per night; default flat rate, with a weekend surcharge strategy for Friday and Saturday nights." },
      { q: "Cancellation policy and refunds?", a: "Cancel anytime for now; a CancellationPolicy strategy can compute fees." },
      { q: "Overbooking allowed, like airlines?", a: "No." },
      { q: "Single hotel or a marketplace?", a: "Single hotel in the LLD; marketplace search is an HLD follow-up." },
    ],
    hints: [
      "Decide how a stay is represented and what \"two stays conflict\" means precisely.",
      "Entities: Hotel, Room, RoomType, Guest, Booking, BookingStatus, PricingStrategy.",
      "Hotel has Rooms; a Room has 0..* Bookings; a Booking references one Room and one Guest. Availability is a query over bookings, not a flag on Room.",
      "Two half-open ranges [a, b) and [c, d) overlap iff a < d and c < b. Pricing is a Strategy; book() is a Facade over search + reserve + price.",
      "Check-and-insert must be atomic per room: a lock in-process, or a DB exclusion constraint / per-room-night unique rows.",
      "For payments, add a HOLD status with an expiry so abandoned carts free rooms. Room-night inventory rows make availability an indexed count.",
    ],
    sections: [
      { title: "Entities and classes", body: `- **Hotel**: rooms, bookings, pricing strategy; \`search\`, \`book\`, \`cancel\`.
- **Room**: number, RoomType, nightly rate.
- **RoomType**: SINGLE, DOUBLE, SUITE (enum, or a class if types carry amenities).
- **Booking**: id, guest, room, check_in, check_out, total, status.
- **BookingStatus**: CONFIRMED, CANCELLED (HOLD when payment is added).
- **PricingStrategy**: \`quote(room, check_in, check_out)\`; FlatPricing, WeekendPricing, SeasonalPricing.
- **Guest**: identity and contact.` },
      { title: "Class relationships", body: `- Hotel *has* 1..* Rooms and 0..* Bookings, and *uses* one PricingStrategy.
- Booking *refers to* one Room and one Guest.
- FlatPricing and WeekendPricing *implement* PricingStrategy.
- Hotel *creates* Bookings.` },
      { title: "Design patterns", body: `- **Strategy**: pricing (and cancellation policy) injected into Hotel.
- **Facade**: \`Hotel.book\` hides search, room selection, pricing and persistence.
- **State**: booking lifecycle HOLD -> CONFIRMED -> CHECKED_IN -> CHECKED_OUT / CANCELLED, each transition validated.
- **Decorator** for pricing: \`DiscountPricing(WeekendPricing(base))\` stacks rules.
- **Repository**: BookingRepository abstracts in-memory vs SQL storage.` },
      { title: "SOLID principles", body: `- **SRP**: pricing computes money; Hotel enforces availability; Booking holds state.
- **OCP**: a new pricing rule is a new strategy class.
- **LSP**: every PricingStrategy returns a non-negative integer for a valid range.
- **DIP**: Hotel depends on the PricingStrategy and repository abstractions.` },
      { title: "API design", body: `\`\`\`python
hotel = Hotel(rooms, pricing=WeekendPricing(surcharge_pct=50))
hotel.search(RoomType.SUITE, date(2025, 1, 3), date(2025, 1, 6))   # [Room(301), ...]
b = hotel.book("guest-7", RoomType.SUITE, date(2025, 1, 3), date(2025, 1, 6))
hotel.cancel(b.id)
\`\`\`
HTTP: \`GET /hotels/{id}/availability?type=SUITE&from=2025-01-03&to=2025-01-06\`, \`POST /bookings\` with \`Idempotency-Key\`, \`POST /bookings/{id}/cancel\`. \`409 Conflict\` when the last room was taken.` },
      { title: "Database schema", body: `\`\`\`sql
rooms(id PK, hotel_id, number, type, nightly_rate BIGINT, UNIQUE(hotel_id, number))
bookings(id PK, room_id FK, guest_id, check_in DATE, check_out DATE, total BIGINT, status, created_at,
         CHECK (check_out > check_in))
-- Postgres: forbid overlaps for active bookings at the database level
ALTER TABLE bookings ADD CONSTRAINT no_overlap EXCLUDE USING gist
  (room_id WITH =, daterange(check_in, check_out) WITH &&) WHERE (status <> 'CANCELLED');
-- Alternative: room_nights(room_id, night DATE, booking_id, PRIMARY KEY(room_id, night))
\`\`\`
Index \`bookings(room_id, check_in)\` for availability; \`bookings(guest_id)\` for "my bookings".` },
      { title: "Edge cases", body: `- Back-to-back: check-out 5th and check-in 5th on the same room is fine.
- Check-out equal to or before check-in; very long stays; stays crossing year boundaries.
- Cancelled bookings must not block availability.
- Cancelling an already cancelled booking.
- Price change after booking: the booking keeps its quoted total.
- Time zones: dates are hotel-local, never derived from UTC timestamps.` },
      { title: "Concurrency considerations", body: `- The race: two requests both see suite 301 free, both insert. Make check-and-insert atomic.
- In process: a lock per room (or per hotel, simpler) around "find free room + insert booking".
- In SQL: exclusion constraint or \`room_nights\` primary key turns the race into a constraint violation; retry with the next room.
- Optimistic alternative: \`inventory(hotel, type, night, available)\` with \`UPDATE ... SET available = available - 1 WHERE available > 0\`.
- Payment holds: reserve with expiry so slow payers do not lock inventory forever.` },
      { title: "Implementation challenges", body: `- Getting the overlap predicate right with half-open intervals.
- Efficient availability: scanning all bookings is O(n); index by room and date or keep a per-night inventory table.
- Choosing a room fairly (lowest number, or least recently used for wear levelling).
- Keeping pricing deterministic and testable (per-night breakdown).` },
    ],
    reference: {
      nodes: [
        { id: "hotel", label: "Hotel\n- rooms: List<Room>\n- pricing: PricingStrategy\n+ search(type, in, out): List<Room>\n+ book(guest, type, in, out): Booking\n+ cancel(id): Booking", kind: "class" },
        { id: "room", label: "Room\n- number: int\n- type: RoomType\n- nightly_rate: int", kind: "class" },
        { id: "rtype", label: "RoomType\nSINGLE\nDOUBLE\nSUITE", kind: "enum" },
        { id: "booking", label: "Booking\n- id: str\n- check_in, check_out: date\n- total: int\n- status: BookingStatus\n+ overlaps(in, out): bool", kind: "class" },
        { id: "bstatus", label: "BookingStatus\nCONFIRMED\nCANCELLED", kind: "enum" },
        { id: "guest", label: "Guest\n- id: str\n- name: str", kind: "class" },
        { id: "pricing", label: "PricingStrategy\n+ quote(room, in, out): int", kind: "interface" },
        { id: "flat", label: "FlatPricing\n+ quote(...)", kind: "class" },
        { id: "weekend", label: "WeekendPricing\n- surcharge_pct: int\n+ quote(...)", kind: "class" },
        { id: "repo", label: "BookingRepository\n+ save(b)\n+ active_for(room, in, out)", kind: "interface" },
      ],
      edges: [
        { from: "hotel", to: "room", label: "has 1..*" },
        { from: "room", to: "rtype", label: "has 1" },
        { from: "hotel", to: "booking", label: "creates" },
        { from: "booking", to: "room", label: "refers to" },
        { from: "booking", to: "guest", label: "refers to" },
        { from: "booking", to: "bstatus", label: "has 1" },
        { from: "hotel", to: "pricing", label: "uses" },
        { from: "flat", to: "pricing", label: "implements" },
        { from: "weekend", to: "pricing", label: "implements" },
        { from: "hotel", to: "repo", label: "uses" },
      ],
    },
    rubric: [
      { dimension: "Requirement coverage", keywords: ["search", "book", "cancel", "availability", "date range", "price"] },
      { dimension: "Class design", keywords: ["hotel", "room", "roomtype", "booking", "guest", "bookingstatus"] },
      { dimension: "Design patterns", keywords: ["strategy", "pricingstrategy", "facade", "state", "repository", "decorator"] },
      { dimension: "SOLID principles", keywords: ["open/closed", "single responsibility", "dependency inversion", "srp"] },
      { dimension: "Concurrency", keywords: ["lock", "double booking", "atomic", "exclusion constraint", "optimistic", "race"] },
      { dimension: "Database design", keywords: ["bookings", "rooms", "index", "daterange", "room_nights", "unique"] },
      { dimension: "Trade-offs", keywords: ["half-open", "overlap", "hold", "expiry", "inventory"] },
      { dimension: "API design", keywords: ["availability", "post /bookings", "409", "idempotency"] },
    ],
    followUps: [
      "Two guests book the last suite at the same millisecond on two app servers. What exactly stops the second one?",
      "Write the overlap condition for two stays. Why half-open intervals?",
      "Availability search scans every booking. Make it fast for 500 rooms and a year of data.",
      "Add payment: the guest has 10 minutes to pay. How do you hold the room and release it?",
      "Revenue wants \"10% off stays of 7+ nights, plus weekend surcharge\". How do strategies compose?",
      "How would you support room upgrades or moving a guest to another room mid-stay?",
      "Scale to 1M hotels in a marketplace: what changes in search versus booking?",
    ],
    code: {
      python: {
        starter: `from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import date
from enum import Enum


class BookingError(Exception):
    """Invalid dates, no availability, unknown or already-cancelled booking."""


class RoomType(Enum):
    SINGLE = "SINGLE"
    DOUBLE = "DOUBLE"
    SUITE = "SUITE"


class BookingStatus(Enum):
    CONFIRMED = "CONFIRMED"
    CANCELLED = "CANCELLED"


@dataclass(frozen=True)
class Room:
    number: int
    type: RoomType
    nightly_rate: int  # minor units


@dataclass
class Booking:
    id: str
    guest: str
    room_number: int
    check_in: date
    check_out: date
    total: int
    status: BookingStatus = BookingStatus.CONFIRMED


class PricingStrategy(ABC):
    @abstractmethod
    def quote(self, room: Room, check_in: date, check_out: date) -> int:
        """Total price for nights check_in .. check_out - 1."""


class FlatPricing(PricingStrategy):
    def quote(self, room, check_in, check_out):
        raise NotImplementedError


class WeekendPricing(PricingStrategy):
    def __init__(self, surcharge_pct: int):
        """Friday and Saturday nights cost nightly_rate * (100 + surcharge_pct) // 100."""
        raise NotImplementedError

    def quote(self, room, check_in, check_out):
        raise NotImplementedError


class Hotel:
    MAX_NIGHTS = 30

    def __init__(self, rooms: list, pricing: PricingStrategy = None):
        """pricing defaults to FlatPricing()."""
        raise NotImplementedError

    def search(self, room_type: RoomType, check_in: date, check_out: date) -> list:
        """Rooms of room_type free for [check_in, check_out), sorted by number. Raise BookingError on invalid range."""
        raise NotImplementedError

    def book(self, guest: str, room_type: RoomType, check_in: date, check_out: date) -> Booking:
        """Assign the lowest-numbered free room atomically. Raise BookingError if none."""
        raise NotImplementedError

    def cancel(self, booking_id: str) -> Booking:
        raise NotImplementedError

    def get_booking(self, booking_id: str) -> Booking:
        raise NotImplementedError
`,
        solution: `from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import date, timedelta
from enum import Enum
import itertools
import threading


class BookingError(Exception):
    """Invalid dates, no availability, unknown or already-cancelled booking."""


class RoomType(Enum):
    SINGLE = "SINGLE"
    DOUBLE = "DOUBLE"
    SUITE = "SUITE"


class BookingStatus(Enum):
    CONFIRMED = "CONFIRMED"
    CANCELLED = "CANCELLED"


@dataclass(frozen=True)
class Room:
    number: int
    type: RoomType
    nightly_rate: int


@dataclass
class Booking:
    id: str
    guest: str
    room_number: int
    check_in: date
    check_out: date
    total: int
    status: BookingStatus = BookingStatus.CONFIRMED

    def overlaps(self, check_in, check_out):
        # half-open [a, b) and [c, d) overlap iff a < d and c < b
        return self.status is BookingStatus.CONFIRMED and self.check_in < check_out and check_in < self.check_out


class PricingStrategy(ABC):
    @abstractmethod
    def quote(self, room, check_in, check_out):
        """Total price for nights check_in .. check_out - 1."""


def _nights(check_in, check_out):
    return [check_in + timedelta(days=i) for i in range((check_out - check_in).days)]


class FlatPricing(PricingStrategy):
    def quote(self, room, check_in, check_out):
        return room.nightly_rate * len(_nights(check_in, check_out))


class WeekendPricing(PricingStrategy):
    def __init__(self, surcharge_pct):
        if surcharge_pct < 0:
            raise ValueError("surcharge must be >= 0")
        self.surcharge_pct = surcharge_pct

    def quote(self, room, check_in, check_out):
        weekend = room.nightly_rate * (100 + self.surcharge_pct) // 100
        return sum(weekend if n.weekday() in (4, 5) else room.nightly_rate for n in _nights(check_in, check_out))


class Hotel:
    MAX_NIGHTS = 30

    def __init__(self, rooms, pricing=None):
        numbers = [r.number for r in rooms]
        if len(set(numbers)) != len(numbers):
            raise BookingError("duplicate room numbers")
        self._rooms = sorted(rooms, key=lambda r: r.number)
        self._pricing = pricing or FlatPricing()
        self._bookings = {}
        self._by_room = {r.number: [] for r in rooms}
        self._ids = itertools.count(1)
        self._lock = threading.Lock()  # shortcut: one lock per hotel; per-room locks or DB constraints at scale

    def _validate(self, check_in, check_out):
        if check_out <= check_in:
            raise BookingError("check-out must be after check-in")
        if (check_out - check_in).days > self.MAX_NIGHTS:
            raise BookingError("stay too long")

    def _free(self, room_type, check_in, check_out):
        # shortcut: linear scan of a room's bookings; use an interval index / room_nights table at scale
        return [r for r in self._rooms if r.type is room_type
                and not any(b.overlaps(check_in, check_out) for b in self._by_room[r.number])]

    def search(self, room_type, check_in, check_out):
        self._validate(check_in, check_out)
        with self._lock:
            return self._free(room_type, check_in, check_out)

    def book(self, guest, room_type, check_in, check_out):
        self._validate(check_in, check_out)
        with self._lock:  # search + insert must be one atomic step
            free = self._free(room_type, check_in, check_out)
            if not free:
                raise BookingError(f"no {room_type.value} room available")
            room = free[0]
            b = Booking(f"BK{next(self._ids)}", guest, room.number, check_in, check_out,
                        self._pricing.quote(room, check_in, check_out))
            self._bookings[b.id] = b
            self._by_room[room.number].append(b)
            return b

    def get_booking(self, booking_id):
        b = self._bookings.get(booking_id)
        if b is None:
            raise BookingError("unknown booking")
        return b

    def cancel(self, booking_id):
        with self._lock:
            b = self.get_booking(booking_id)
            if b.status is BookingStatus.CANCELLED:
                raise BookingError("already cancelled")
            b.status = BookingStatus.CANCELLED
            return b
`,
        tests: `import threading
from datetime import date


def _hotel(pricing=None):
    rooms = [Room(101, RoomType.SINGLE, 100), Room(102, RoomType.SINGLE, 100),
             Room(201, RoomType.DOUBLE, 150), Room(301, RoomType.SUITE, 400)]
    return Hotel(rooms, pricing)


def _raises(fn):
    try:
        fn()
    except BookingError:
        return
    raise AssertionError("expected BookingError")


D = lambda day: date(2024, 1, day)  # 2024-01-05 is a Friday


def test_search_and_book_assigns_lowest_free_room():
    h = _hotel()
    assert [r.number for r in h.search(RoomType.SINGLE, D(1), D(3))] == [101, 102]
    b = h.book("g1", RoomType.SINGLE, D(1), D(3))
    assert (b.room_number, b.total, b.status) == (101, 200, BookingStatus.CONFIRMED)
    assert [r.number for r in h.search(RoomType.SINGLE, D(2), D(4))] == [102]
    assert h.get_booking(b.id) is b


def test_no_double_booking_but_back_to_back_ok():
    h = _hotel()
    h.book("g1", RoomType.SUITE, D(10), D(12))
    _raises(lambda: h.book("g2", RoomType.SUITE, D(11), D(13)))
    _raises(lambda: h.book("g2", RoomType.SUITE, D(9), D(11)))
    _raises(lambda: h.book("g2", RoomType.SUITE, D(9), D(13)))
    assert h.book("g2", RoomType.SUITE, D(12), D(14)).room_number == 301
    assert h.book("g3", RoomType.SUITE, D(8), D(10)).room_number == 301


def test_cancel_frees_room_and_is_not_repeatable():
    h = _hotel()
    b = h.book("g1", RoomType.SUITE, D(1), D(5))
    assert h.search(RoomType.SUITE, D(2), D(3)) == []
    assert h.cancel(b.id).status == BookingStatus.CANCELLED
    assert [r.number for r in h.search(RoomType.SUITE, D(2), D(3))] == [301]
    _raises(lambda: h.cancel(b.id))
    _raises(lambda: h.cancel("nope"))


def test_invalid_ranges_rejected():
    h = _hotel()
    _raises(lambda: h.book("g", RoomType.SINGLE, D(5), D(5)))
    _raises(lambda: h.book("g", RoomType.SINGLE, D(6), D(5)))
    _raises(lambda: h.search(RoomType.SINGLE, date(2024, 1, 1), date(2024, 3, 1)))


def test_weekend_pricing_strategy():
    h = _hotel(WeekendPricing(surcharge_pct=50))
    b = h.book("g", RoomType.SINGLE, D(5), D(8))  # Fri, Sat, Sun nights
    assert b.total == 150 + 150 + 100
    assert FlatPricing().quote(Room(1, RoomType.SINGLE, 100), D(5), D(8)) == 300


def test_types_are_independent():
    h = _hotel()
    h.book("g1", RoomType.SUITE, D(1), D(3))
    assert h.book("g2", RoomType.DOUBLE, D(1), D(3)).room_number == 201
    _raises(lambda: h.book("g3", RoomType.DOUBLE, D(2), D(3)))


def test_concurrent_booking_of_last_room():
    h = _hotel()
    wins = []

    def attempt(i):
        try:
            wins.append(h.book(f"g{i}", RoomType.SUITE, D(20), D(22)).id)
        except BookingError:
            pass

    threads = [threading.Thread(target=attempt, args=(i,)) for i in range(20)]
    for t in threads: t.start()
    for t in threads: t.join()
    assert len(wins) == 1
`,
      },
      java: `import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.*;

enum RoomType { SINGLE, DOUBLE, SUITE }
enum BookingStatus { CONFIRMED, CANCELLED }

class BookingException extends RuntimeException {
    BookingException(String msg) { super(msg); }
}

final class Room {
    final int number; final RoomType type; final long nightlyRate;
    Room(int number, RoomType type, long nightlyRate) { this.number = number; this.type = type; this.nightlyRate = nightlyRate; }
}

class Booking {
    final String id, guest; final int roomNumber; final LocalDate checkIn, checkOut; final long total;
    BookingStatus status = BookingStatus.CONFIRMED;
    Booking(String id, String guest, int roomNumber, LocalDate checkIn, LocalDate checkOut, long total) {
        this.id = id; this.guest = guest; this.roomNumber = roomNumber; this.checkIn = checkIn; this.checkOut = checkOut; this.total = total;
    }
    /** Half-open [checkIn, checkOut) overlap test. */
    boolean overlaps(LocalDate in, LocalDate out) { throw new UnsupportedOperationException("TODO"); }
}

interface PricingStrategy { long quote(Room room, LocalDate in, LocalDate out); }

class WeekendPricing implements PricingStrategy {
    private final int surchargePct;
    WeekendPricing(int surchargePct) { this.surchargePct = surchargePct; }
    public long quote(Room room, LocalDate in, LocalDate out) { throw new UnsupportedOperationException("TODO"); }
}

class Hotel {
    private final List<Room> rooms; private final PricingStrategy pricing;
    private final Map<String, Booking> bookings = new HashMap<>();
    Hotel(List<Room> rooms, PricingStrategy pricing) { this.rooms = rooms; this.pricing = pricing; }
    List<Room> search(RoomType type, LocalDate in, LocalDate out) { throw new UnsupportedOperationException("TODO"); }
    synchronized Booking book(String guest, RoomType type, LocalDate in, LocalDate out) { throw new UnsupportedOperationException("TODO"); }
    synchronized Booking cancel(String bookingId) { throw new UnsupportedOperationException("TODO"); }
}

public class Main {
    public static void main(String[] args) {
        Hotel hotel = new Hotel(List.of(new Room(101, RoomType.SINGLE, 100)), new WeekendPricing(50));
        System.out.println("Hotel booking starter ready, " + DayOfWeek.FRIDAY + " nights carry a surcharge");
    }
}
`,
      cpp: `#include <iostream>
#include <map>
#include <memory>
#include <mutex>
#include <stdexcept>
#include <string>
#include <vector>

enum class RoomType { SINGLE, DOUBLE, SUITE };
enum class BookingStatus { CONFIRMED, CANCELLED };

struct BookingError : std::runtime_error { using std::runtime_error::runtime_error; };

// Days since epoch keep the starter dependency-free; a real system uses std::chrono::year_month_day.
using Day = int;

struct Room { int number; RoomType type; long long nightlyRate; };

struct Booking {
    std::string id, guest;
    int roomNumber;
    Day checkIn, checkOut;   // half-open [checkIn, checkOut)
    long long total;
    BookingStatus status = BookingStatus::CONFIRMED;
    bool overlaps(Day, Day) const { throw std::logic_error("TODO"); }
};

class PricingStrategy {
public:
    virtual ~PricingStrategy() = default;
    virtual long long quote(const Room& room, Day in, Day out) const = 0;
};

class FlatPricing : public PricingStrategy {
public:
    long long quote(const Room&, Day, Day) const override { throw std::logic_error("TODO"); }
};

class Hotel {
public:
    Hotel(std::vector<Room> rooms, std::shared_ptr<PricingStrategy> pricing) : rooms_(std::move(rooms)), pricing_(std::move(pricing)) {}
    std::vector<Room> search(RoomType, Day, Day) { throw std::logic_error("TODO"); }
    Booking book(const std::string&, RoomType, Day, Day) { throw std::logic_error("TODO"); }
    Booking cancel(const std::string&) { throw std::logic_error("TODO"); }
    size_t roomCount() const { return rooms_.size(); }
private:
    std::vector<Room> rooms_;
    std::shared_ptr<PricingStrategy> pricing_;
    std::map<std::string, Booking> bookings_;
    std::mutex mu_;
};

int main() {
    Hotel hotel({{101, RoomType::SINGLE, 100}, {301, RoomType::SUITE, 400}}, std::make_shared<FlatPricing>());
    std::cout << "Hotel booking starter, rooms: " << hotel.roomCount() << std::endl;
}
`,
    },
    next: ["bookmyshow", "payment-system"],
  },
];
