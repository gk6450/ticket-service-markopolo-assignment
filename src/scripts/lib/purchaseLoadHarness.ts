import axios from "axios";
import { Pool } from "pg";

export interface DuplicateRow {
  ticket_number: number;
  duplicate_count: number;
}

interface PoolRow {
  total: number;
  available: number;
}

interface CountRow {
  issued_count: number;
}

export interface PurchaseLoadOptions {
  apiBaseUrl: string;
  eventId: string;
  quantity: number;
  concurrency: number;
  userPrefix: string;
  round: number;
  timeoutMs?: number;
}

export interface TicketEvidence {
  total: number;
  available: number;
  issuedCount: number;
  duplicates: DuplicateRow[];
}

export async function resetEvent(
  pool: Pool,
  eventId: string,
  total: number,
): Promise<void> {
  await pool.query("DELETE FROM issued_tickets WHERE event_id = $1", [eventId]);
  await pool.query(
    `
      INSERT INTO ticket_pools (event_id, total, available)
      VALUES ($1, $2, $2)
      ON CONFLICT (event_id)
      DO UPDATE SET total = EXCLUDED.total, available = EXCLUDED.available
    `,
    [eventId, total],
  );
}

export async function fireConcurrentPurchases({
  apiBaseUrl,
  eventId,
  quantity,
  concurrency,
  userPrefix,
  round,
  timeoutMs = 15_000,
}: PurchaseLoadOptions): Promise<{ successCount: number; failedCount: number }> {
  const requests = Array.from({ length: concurrency }, (_, index) =>
    axios.post(
      `${apiBaseUrl}/purchase`,
      {
        userId: `${userPrefix}_${round}_${index}`,
        eventId,
        quantity,
      },
      {
        validateStatus: () => true,
        timeout: timeoutMs,
      },
    ),
  );

  const results = await Promise.allSettled(requests);
  let successCount = 0;

  for (const result of results) {
    if (
      result.status === "fulfilled" &&
      result.value.status === 200 &&
      result.value.data &&
      result.value.data.success === true
    ) {
      successCount += 1;
    }
  }

  return {
    successCount,
    failedCount: concurrency - successCount,
  };
}

export async function collectEvidence(pool: Pool, eventId: string): Promise<TicketEvidence> {
  const poolResult = await pool.query<PoolRow>(
    "SELECT total, available FROM ticket_pools WHERE event_id = $1",
    [eventId],
  );

  if (poolResult.rows.length === 0) {
    throw new Error(`Event ${eventId} missing after reset`);
  }

  const poolRow = poolResult.rows[0];
  if (!poolRow) {
    throw new Error(`Event ${eventId} missing after reset`);
  }

  const countsResult = await pool.query<CountRow>(
    "SELECT COUNT(*)::int AS issued_count FROM issued_tickets WHERE event_id = $1",
    [eventId],
  );

  const duplicatesResult = await pool.query<DuplicateRow>(
    `
      SELECT ticket_number, COUNT(*)::int AS duplicate_count
      FROM issued_tickets
      WHERE event_id = $1
      GROUP BY ticket_number
      HAVING COUNT(*) > 1
      ORDER BY ticket_number
    `,
    [eventId],
  );

  return {
    total: poolRow.total,
    available: poolRow.available,
    issuedCount: countsResult.rows[0]?.issued_count ?? 0,
    duplicates: duplicatesResult.rows,
  };
}

export function analyzeEvidence(evidence: TicketEvidence): {
  oversold: boolean;
  duplicateTickets: boolean;
} {
  return {
    oversold: evidence.issuedCount > evidence.total || evidence.available < 0,
    duplicateTickets: evidence.duplicates.length > 0,
  };
}
