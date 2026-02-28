import { Pool } from "pg";
import { pool } from "../../shared/db";

interface PurchaseResultRow {
  ticket_numbers: Array<number | string> | null;
}

export async function purchaseTickets(
  userId: string,
  eventId: string,
  quantity: number,
): Promise<number[]> {
  const result = await pool.query<PurchaseResultRow>(
    `
      WITH allocation AS (
        UPDATE ticket_pools
        SET available = available - $1
        WHERE event_id = $2
          AND available >= $1
        RETURNING
          total,
          available + $1 AS available_before
      ),
      inserted AS (
        INSERT INTO issued_tickets (event_id, user_id, ticket_number)
        SELECT
          $2,
          $3,
          series.ticket_number
        FROM allocation
        CROSS JOIN LATERAL generate_series(
          (allocation.total - allocation.available_before + 1)::int,
          (allocation.total - allocation.available_before + $1)::int
        ) AS series(ticket_number)
        RETURNING ticket_number
      )
      SELECT COALESCE(
        array_agg(ticket_number ORDER BY ticket_number),
        ARRAY[]::int[]
      ) AS ticket_numbers
      FROM inserted
    `,
    [quantity, eventId, userId],
  );

  const row = result.rows[0];
  const ticketNumbers = (row?.ticket_numbers ?? []).map((value) =>
    typeof value === "string" ? Number.parseInt(value, 10) : value,
  );

  if (ticketNumbers.length > 0) {
    return ticketNumbers;
  }

  const existsResult = await pool.query(
    "SELECT 1 FROM ticket_pools WHERE event_id = $1",
    [eventId],
  );

  if (existsResult.rows.length === 0) {
    throw new Error("Event not found");
  }

  throw new Error("Not enough tickets available");
}

export async function getPool(): Promise<Pool> {
  return pool;
}
