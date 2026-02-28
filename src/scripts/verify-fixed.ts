import { appConfig } from "../shared/config";
import { createPool } from "../shared/db";
import {
  analyzeEvidence,
  collectEvidence,
  fireConcurrentPurchases,
  resetEvent,
  TicketEvidence,
} from "./lib/purchaseLoadHarness";

const EVENT_ID = "VERIFY_EVENT_FIXED";
const QUANTITY = 8;
const CONCURRENCY = 40;
const ROUNDS = 5;
const EVENT_TOTAL = 8;

function validateRound(
  round: number,
  successCount: number,
  failedCount: number,
  evidence: TicketEvidence,
): void {
  const { oversold, duplicateTickets } = analyzeEvidence(evidence);
  const countConsistency = evidence.available === evidence.total - evidence.issuedCount;
  const successfulPurchaseCount = evidence.issuedCount / QUANTITY;
  const maxPossibleSuccess = Math.floor(evidence.total / QUANTITY);

  console.log(`\nRound ${round}`);
  console.log(`Success responses: ${successCount}`);
  console.log(`Failed responses: ${failedCount}`);
  console.log(`Pool total: ${evidence.total}`);
  console.log(`Pool available: ${evidence.available}`);
  console.log(`Issued tickets: ${evidence.issuedCount}`);

  if (successCount < 1) {
    throw new Error(
      `Round ${round}: expected at least one successful purchase, got ${successCount}.`,
    );
  }

  if (oversold) {
    throw new Error(`Round ${round}: oversell detected in fixed mode.`);
  }

  if (duplicateTickets) {
    throw new Error(`Round ${round}: duplicate ticket numbers detected in fixed mode.`);
  }

  if (!countConsistency) {
    throw new Error(
      `Round ${round}: inventory mismatch (available=${evidence.available}, issued=${evidence.issuedCount}, total=${evidence.total}).`,
    );
  }

  if (evidence.issuedCount % QUANTITY !== 0) {
    throw new Error(`Round ${round}: issued ticket count is not a multiple of ${QUANTITY}.`);
  }

  if (successfulPurchaseCount > maxPossibleSuccess) {
    throw new Error(
      `Round ${round}: successful purchases exceed max capacity (${successfulPurchaseCount} > ${maxPossibleSuccess}).`,
    );
  }
}

async function main(): Promise<void> {
  const pool = createPool({
    max: 5,
  });

  try {
    console.log("Running fixed-mode verification...");
    console.log(`API: ${appConfig.apiBaseUrl}`);
    console.log(`Event: ${EVENT_ID}`);
    console.log(`Quantity per request: ${QUANTITY}`);
    console.log(`Concurrent requests per round: ${CONCURRENCY}`);
    console.log(`Rounds: ${ROUNDS}`);

    for (let round = 1; round <= ROUNDS; round++) {
      await resetEvent(pool, EVENT_ID, EVENT_TOTAL);
      const { successCount, failedCount } = await fireConcurrentPurchases({
        apiBaseUrl: appConfig.apiBaseUrl,
        eventId: EVENT_ID,
        quantity: QUANTITY,
        concurrency: CONCURRENCY,
        userPrefix: "verify_user",
        round,
      });
      const evidence = await collectEvidence(pool, EVENT_ID);
      validateRound(round, successCount, failedCount, evidence);
    }

    console.log("\nFixed-mode verification passed.");
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Fixed-mode verification failed:", error);
  process.exit(1);
});
