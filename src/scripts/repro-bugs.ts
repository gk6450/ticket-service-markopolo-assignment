import { appConfig } from "../shared/config";
import { createPool } from "../shared/db";
import {
  analyzeEvidence,
  collectEvidence,
  fireConcurrentPurchases,
  resetEvent,
} from "./lib/purchaseLoadHarness";

const EVENT_ID = "REPRO_EVENT_BUGS";
const QUANTITY = 8;
const CONCURRENCY = 40;
const MAX_ROUNDS = 10;
const EVENT_TOTAL = 8;

function printRoundSummary(
  round: number,
  successCount: number,
  failedCount: number,
  evidence: {
    total: number;
    available: number;
    issuedCount: number;
    duplicates: Array<{ ticket_number: number; duplicate_count: number }>;
  },
): { oversold: boolean; duplicateTickets: boolean } {
  const { oversold, duplicateTickets } = analyzeEvidence(evidence);

  console.log(`\nRound ${round}`);
  console.log(`Success responses: ${successCount}`);
  console.log(`Failed responses: ${failedCount}`);
  console.log(`Pool total: ${evidence.total}`);
  console.log(`Pool available: ${evidence.available}`);
  console.log(`Issued tickets: ${evidence.issuedCount}`);
  console.log(`Oversold observed: ${oversold ? "YES" : "NO"}`);
  console.log(`Duplicate ticket numbers observed: ${duplicateTickets ? "YES" : "NO"}`);

  if (duplicateTickets) {
    const preview = evidence.duplicates
      .slice(0, 10)
      .map((row) => `${row.ticket_number}x${row.duplicate_count}`)
      .join(", ");
    console.log(`Duplicate preview (ticket x count): ${preview}`);
  }

  return { oversold, duplicateTickets };
}

async function main(): Promise<void> {
  const pool = createPool({
    max: 5,
  });

  try {
    console.log("Starting bug reproduction against current service...");
    console.log(`API: ${appConfig.apiBaseUrl}`);
    console.log(`Event: ${EVENT_ID}`);
    console.log(`Quantity per request: ${QUANTITY}`);
    console.log(`Concurrent requests per round: ${CONCURRENCY}`);
    console.log(`Max rounds: ${MAX_ROUNDS}`);

    let observedOversell = false;
    let observedDuplicates = false;

    for (let round = 1; round <= MAX_ROUNDS; round++) {
      await resetEvent(pool, EVENT_ID, EVENT_TOTAL);
      const { successCount, failedCount } = await fireConcurrentPurchases({
        apiBaseUrl: appConfig.apiBaseUrl,
        eventId: EVENT_ID,
        quantity: QUANTITY,
        concurrency: CONCURRENCY,
        userPrefix: "repro_user",
        round,
      });
      const evidence = await collectEvidence(pool, EVENT_ID);
      const outcome = printRoundSummary(round, successCount, failedCount, evidence);

      observedOversell = observedOversell || outcome.oversold;
      observedDuplicates = observedDuplicates || outcome.duplicateTickets;

      if (observedOversell && observedDuplicates) {
        console.log("\nReproduction succeeded: both bugs were observed.");
        process.exitCode = 0;
        return;
      }
    }

    console.log("\nReproduction incomplete within configured rounds.");
    console.log(`Oversell observed: ${observedOversell ? "YES" : "NO"}`);
    console.log(`Duplicates observed: ${observedDuplicates ? "YES" : "NO"}`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Reproduction failed:", error);
  process.exit(1);
});
