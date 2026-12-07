---
status: accepted
---

# The domains call each other through contracts

Grocy Next is one small self-hosted NestJS process with several domains. A
domain must call another domain: Intake books an accepted pending scan in
Stock, and Stock reads the facts of a product from Catalogue. A direct
import of another domain's module couples the two domains and allows a
cycle. We decided that a domain calls another domain only through a
contract in `shared`, only in one direction, and that the lint enforces both
rules.

## The decision

- Each domain owns its data, its rules, and its words. No domain reads the
  tables or the internal code of another domain.
- A contract is a TypeScript interface and a symbol token. The supplier
  domain owns the contract. The contract lives in a contracts library of
  its own, `libs/shared/contracts/<domain>`. It holds only what that domain
  publishes.
- The supplier domain provides its service under the token and exports it.
  The caller injects the service with `@Inject(TOKEN)` and the interface
  type. The caller never imports the library of the supplier domain.
- A call through a contract is synchronous. The result and the errors go
  back to the caller in the same request. A lookup and a command both use a
  contract.
- The domains have a fixed order. A domain calls only the domains below it.
  The architecture overview lists the order.
- When a lower domain must react to a change in a higher domain, it uses an
  event, not a call. The event mechanism is decided when the first real
  listener exists.
- The Grocy API client belongs to no domain. It lives in `shared`, and each
  domain uses it until that domain owns its data.
- The lint enforces the rules:
  - Each contracts library has the tag `contract:<domain>`. The NX module
    boundary rule lets a domain import only the contracts of the domains
    below it.
  - A token is a symbol exported from a contracts library. A string token is
    an error.
  - `ModuleRef.get` is an error in a domain library, because it finds a
    provider with no import.
  - `forwardRef` is an error, because it hides a cycle. With no
    `forwardRef`, NestJS fails at start on a cycle of providers, and the
    tests start the real modules.

## Considered options

- A domain imports the module of another domain and calls its exported
  service. Rejected: the caller depends on a concrete class inside the
  supplier, and Catalogue and Stock point at each other, so the modules
  would form a cycle.
- `@nestjs/cqrs` with a command bus, a query bus, and an event bus.
  Rejected for now: one class and one handler for each operation, for a
  separation that one process does not need. The event bus stays a
  candidate for the events.
- An event round trip for each write: Intake emits an event, Stock books and
  emits its own event, and Intake completes the pending scan. Rejected: a
  state on the pending scan, which ADR 0010 removed, a poll for the result,
  and a lost booking when the process stops between the two events.
- NestJS microservices. Rejected: Grocy Next is one process (ADR 0008).
- Durable workflows from `@nestjs/workflows`. Rejected: the documentation
  names PostgreSQL and MySQL, and Grocy Next must also run on SQLite.

## Consequences

- ADR 0008 is amended: a domain imports itself, `shared`, and the contracts
  of the domains below it.
- ADR 0016 gains the lint rules above.
- The app module, or a small module that the supplier exports, connects each
  token to its provider. The domain modules do not import each other.
- A cycle can only come from a change to the lint configuration. ADR 0016
  makes that change a separate commit that the maintainer reviews.
- A sociable test of a caller starts the real supplier module, as ADR 0015
  says. The test does not fake a contract.
- The current libraries do not follow this decision. The products library
  holds the Grocy client and the stock bookings, and the review queue
  library imports them.

## Sources

- The NestJS documentation: custom providers, CQRS, and events.
- The npm registry on 2026-12-07: `@nestjs/cqrs` 12.1.3 and
  `@nestjs/event-emitter` 12.0.3.
