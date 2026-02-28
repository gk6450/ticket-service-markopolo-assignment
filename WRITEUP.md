# Ticket Service Assignment Write-up

## 1) Bug

In the original code (src/services/tickets/buggyTicketService.ts), ticket purchase happened in separate steps:
1. Read `available` from DB
2. Check if enough tickets exist
3. Generate ticket numbers
4. Insert tickets one by one
5. Decrease `available`

Because these were separate queries, concurrent requests could overlap.

This caused two issues:
1. Oversell: many requests read the same old `available` value and all passed the check.
2. Duplicate ticket numbers: many requests calculated the same starting number and inserted overlapping ticket ranges.

## 2) Environment Separation

Separated the buggy service and fixed service via an environment variable. And organized the code files (ref: project structure in `README.md`), keeping the buggy and fixed services apart, so both scenarios can be tested.

## 3) Bug Reproduction

Created src/scripts/repro-bugs.ts to reproduce the bug in buggy mode and added `npm run repro:bugs` in npm scripts.

This script,
1. Creates/resets a test event with `total=8` and `available=8`
2. Sends 40 purchase requests in parallel (each requests 8 tickets)
3. Checks DB after each round for:
   - `available < 0` or `issued_count > total` (oversell)
   - repeated `ticket_number` rows for same event (duplicates)

Important note:
Also added DB hardening later. Once hardening is active, buggy writes are blocked by constraints.

Also created a script (src/scripts/lib/purchaseLoadHarness.ts) which holds the reset event, concurrent purchase, collect and analyze evidence functions to be used in testing the buggy and fixed ticket services (repro-bugs.ts and verify-fixed.ts).

So for bug demo, I run:
1. `npm run schema:legacy`
2. `TICKET_SERVICE_MODE=buggy`
3. `npm run repro:bugs`

Buggy mode with legacy schema, this reproduces both issues quickly.

## 3) Fix

Created script (src/services/tickets/fixedTicketService.ts) for fixing the bugs.

Fixed logic uses one atomic SQL flow:
1. Reserve inventory only if `available >= quantity`
2. Generate ticket numbers in SQL (`generate_series`)
3. Insert all ticket rows in bulk
4. Return the allocated numbers

If allocation fails, code checks whether:
1. event does not exist -> `Event not found`
2. event exists but not enough tickets -> `Not enough tickets available`

Why this works:
1. No check-then-update race window
2. No per-ticket loop
3. DB handles concurrency correctly

## 4) Scale and performance

Optimized the fixed service (src/services/tickets/fixedTicketService.ts) also for high load and multiple instances.

What makes it scalable:
1. Successful purchase in one DB round trip
2. Set-based SQL instead of many insert calls
3. Concurrency control is done by PostgreSQL row locking (works across many app instances)

This means:
1. If users are buying tickets for different events, those purchases can run at the same time without blocking each other.
2. If many users hit the same event at once, requests are handled one-by-one for that event row, which prevents overselling and duplicate ticket numbers.

## 5) Extra production hardening

Added safety at DB + app levels:

1. DB constraints/indexes (`init.sql`)
   - `available` must stay between `0` and `total`
   - `ticket_number` must be positive
   - `(event_id, ticket_number)` uniqueness
   - FK from issued tickets to ticket pool
   - Indexes for lookups

2. Migration script for existing DB (`src/scripts/harden-schema.ts`) (`npm run harden:schema`)
   - removes orphan rows
   - removes duplicates
   - normalizes invalid availability
   - applies constraints/indexes idempotently

3. Legacy toggle (`src/scripts/schema-legacy.ts`) (`npm run schema:legacy`)
   - removes hardening constraints/indexes
   - used only to show original bug behavior

4. Better API validation
   - `userId` and `eventId` must be non-empty
   - quantity must be a positive integer and multiple of 8

5. Cleaner code organization
   - shared config and DB modules
   - services separated by modes
   - scripts moved under `src/scripts`

## 6) Validation

Validated both modes:

1. Buggy + legacy schema:
   - `npm run repro:bugs`
   - oversell and duplicates reproduced

2. Fixed + hardened schema:
   - `npm run verify:fixed`
   - no oversell
   - no duplicate ticket numbers
   - inventory stays consistent every round

## 7) Tradeoffs

This design strongly prioritizes correctness and high throughput (safe first, then fast).

Tradeoff:
1. Requests for the same event row will wait on that event's DB row.

What this looks like in real life:

Example A (different events):
- 1,000 users buy for EVENT_A
- 1,000 users buy for EVENT_B
- These can run mostly in parallel, because EVENT_A and EVENT_B use different rows in `ticket_pools`.

Example B (same event):
- 10,000 users hit EVENT_A at exactly the same moment
- All of them try to update the same `ticket_pools` row for EVENT_A
- PostgreSQL will queue/serialize those updates on that row
- Some requests succeed, many fail with "Not enough tickets available" once available tickets are over

So latency may increase for a single high traffic event, but data stays correct.

I think this is acceptable because:
1. Correctness is mandatory for ticketing (no oversell, no duplicate ticket numbers).
2. Slowness (high latency) is limited to one event (during peak traffic for a single event), not the entire system.
3. Traffic across many different events still scales well in parallel. System is still strong handling across many events.

