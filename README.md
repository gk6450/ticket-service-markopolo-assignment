# Ticket Service

## Prerequisites
- Node.js 18+ and npm
- Docker Desktop / Docker Compose

## Project Structure
```text
src/
  app/
    server.ts
  services/
    tickets/
      buggyTicketService.ts
      fixedTicketService.ts
      ticketServiceSelector.ts
  shared/
    config.ts
    db.ts
  scripts/
    harden-schema.ts
    repro-bugs.ts
    seed.ts
    verify-fixed.ts
    lib/
      purchaseLoadHarness.ts
```

## Setup
1. Start database:
```bash
docker compose up -d
```

2. Install dependencies:
```bash
npm install
```

3. Configure `.env`:
```env
API_BASE_URL=http://localhost:3000
TICKET_SERVICE_MODE=buggy
APP_PORT=3000
DB_HOST=localhost
DB_PORT=5433
DB_NAME=tickets
DB_USER=postgres
DB_PASSWORD=postgres
DB_POOL_MAX=50
DB_IDLE_TIMEOUT_MS=30000
DB_CONNECTION_TIMEOUT_MS=5000
DB_MAX_LIFETIME_SECONDS=300
DB_WAIT_MAX_RETRIES=30
DB_WAIT_RETRY_DELAY_MS=1000
```

4. Seed sample data:
```bash
npm run seed
```

5. Apply hardening migration (safe to run repeatedly):
```bash
npm run harden:schema
```

6. Start API:
```bash
npm run dev
```

## Modes
- `TICKET_SERVICE_MODE=buggy`: uses the original vulnerable service.
- `TICKET_SERVICE_MODE=fixed`: uses the fixed, scalable atomic service.

Restart the server whenever mode changes.

## Scripts
- `npm run schema:legacy`: removes hardening constraints/indexes to reproduce original buggy behavior.
- `npm run repro:bugs`: demonstrates oversell and duplicate-ticket bugs in `buggy` mode.
- `npm run verify:fixed`: verifies no oversell/duplicates in `fixed` mode.
- `npm run seed`: resets and seeds event data.
- `npm run harden:schema`: cleans up old data inconsistencies and adds proper production-level constraints and indexes.

## Expected Results
### Bug Reproduction Flow (Legacy Schema)
1. Set `TICKET_SERVICE_MODE=buggy` in `.env`.
2. Run:
```bash
npm run seed
npm run schema:legacy
```
3. Restart server (`npm run dev`) and execute:
```bash
npm run repro:bugs
```
Expected: overselling and duplicate ticket numbers are observed.

### Production Flow (Hardened Schema)
1. Set `TICKET_SERVICE_MODE=fixed` in `.env`.
2. Run:
```bash
npm run harden:schema
```
3. Restart server (`npm run dev`) and execute:
```bash
npm run verify:fixed
```
Expected: one successful purchase per round for total=8, no duplicates, no oversell.

### Why this toggle exists
After schema hardening, DB-level constraints prevent oversell/duplicate writes even if buggy app logic is selected. `schema:legacy` is used only to demonstrate the original issue for the assignment.
