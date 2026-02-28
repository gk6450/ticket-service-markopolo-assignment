import { createPool } from "../shared/db";

async function applyLegacySchema(): Promise<void> {
  const pool = createPool({
    max: 2,
  });

  try {
    await pool.query("BEGIN");

    // Drop production hardening indexes first.
    await pool.query("DROP INDEX IF EXISTS idx_issued_tickets_event_ticket_unique");
    await pool.query("DROP INDEX IF EXISTS idx_issued_tickets_event_user");
    await pool.query("DROP INDEX IF EXISTS idx_issued_tickets_event_created_at");

    // Drop hardening constraints and foreign key checks.
    await pool.query(
      "ALTER TABLE issued_tickets DROP CONSTRAINT IF EXISTS uq_issued_tickets_event_ticket",
    );
    await pool.query(
      "ALTER TABLE issued_tickets DROP CONSTRAINT IF EXISTS issued_tickets_ticket_number_positive",
    );
    await pool.query(
      "ALTER TABLE issued_tickets DROP CONSTRAINT IF EXISTS issued_tickets_event_fk",
    );
    await pool.query(
      "ALTER TABLE ticket_pools DROP CONSTRAINT IF EXISTS ticket_pools_available_bounds",
    );
    await pool.query(
      "ALTER TABLE ticket_pools DROP CONSTRAINT IF EXISTS ticket_pools_total_non_negative",
    );

    await pool.query("COMMIT");
    console.log("Legacy schema applied successfully.");
  } catch (error) {
    await pool.query("ROLLBACK");
    throw error;
  } finally {
    await pool.end();
  }
}

applyLegacySchema().catch((error) => {
  console.error("Applying legacy schema failed:", error);
  process.exit(1);
});
