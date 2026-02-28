import { Pool } from "pg";
import { createPool } from "../shared/db";

interface ExistsRow {
  exists: boolean;
}

async function constraintExists(pool: Pool, constraintName: string): Promise<boolean> {
  const result = await pool.query<ExistsRow>(
    `
      SELECT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = $1
      ) AS exists
    `,
    [constraintName],
  );

  return result.rows[0]?.exists ?? false;
}

async function ensureConstraint(
  pool: Pool,
  constraintName: string,
  statement: string,
): Promise<void> {
  if (await constraintExists(pool, constraintName)) {
    return;
  }

  await pool.query(statement);
}

async function hardenSchema(): Promise<void> {
  const pool = createPool({
    max: 2,
  });

  try {
    await pool.query("BEGIN");

    // Remove orphan rows so we can safely add foreign key constraints.
    await pool.query(`
      DELETE FROM issued_tickets it
      WHERE NOT EXISTS (
        SELECT 1
        FROM ticket_pools tp
        WHERE tp.event_id = it.event_id
      )
    `);

    // Keep the earliest row for duplicate (event_id, ticket_number) combinations.
    await pool.query(`
      WITH ranked AS (
        SELECT
          id,
          ROW_NUMBER() OVER (
            PARTITION BY event_id, ticket_number
            ORDER BY id
          ) AS row_num
        FROM issued_tickets
      )
      DELETE FROM issued_tickets it
      USING ranked r
      WHERE it.id = r.id
        AND r.row_num > 1
    `);

    // Normalize availability to a safe range.
    await pool.query(`
      WITH issued_counts AS (
        SELECT event_id, COUNT(*)::int AS issued_count
        FROM issued_tickets
        GROUP BY event_id
      )
      UPDATE ticket_pools tp
      SET available = GREATEST(tp.total - COALESCE(ic.issued_count, 0), 0)
      FROM issued_counts ic
      WHERE tp.event_id = ic.event_id
        AND tp.available <> GREATEST(tp.total - COALESCE(ic.issued_count, 0), 0)
    `);

    await pool.query(`
      UPDATE ticket_pools
      SET available = total
      WHERE event_id NOT IN (
        SELECT DISTINCT event_id FROM issued_tickets
      )
        AND available <> total
    `);

    await ensureConstraint(
      pool,
      "ticket_pools_total_non_negative",
      "ALTER TABLE ticket_pools ADD CONSTRAINT ticket_pools_total_non_negative CHECK (total >= 0)",
    );

    await ensureConstraint(
      pool,
      "ticket_pools_available_bounds",
      "ALTER TABLE ticket_pools ADD CONSTRAINT ticket_pools_available_bounds CHECK (available >= 0 AND available <= total)",
    );

    await ensureConstraint(
      pool,
      "issued_tickets_ticket_number_positive",
      "ALTER TABLE issued_tickets ADD CONSTRAINT issued_tickets_ticket_number_positive CHECK (ticket_number > 0)",
    );

    await ensureConstraint(
      pool,
      "issued_tickets_event_fk",
      "ALTER TABLE issued_tickets ADD CONSTRAINT issued_tickets_event_fk FOREIGN KEY (event_id) REFERENCES ticket_pools(event_id) ON DELETE CASCADE",
    );

    await pool.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_issued_tickets_event_ticket_unique
      ON issued_tickets (event_id, ticket_number)
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_issued_tickets_event_user
      ON issued_tickets (event_id, user_id)
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_issued_tickets_event_created_at
      ON issued_tickets (event_id, created_at DESC)
    `);

    await pool.query("COMMIT");
    console.log("Schema hardening completed successfully.");
  } catch (error) {
    await pool.query("ROLLBACK");
    throw error;
  } finally {
    await pool.end();
  }
}

hardenSchema().catch((error) => {
  console.error("Schema hardening failed:", error);
  process.exit(1);
});
