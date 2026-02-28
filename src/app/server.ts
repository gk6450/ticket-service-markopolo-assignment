import express, { Request, Response } from "express";
import { createPool } from "../shared/db";
import { appConfig } from "../shared/config";
import { purchaseTickets, ticketServiceMode } from "../services/tickets/ticketServiceSelector";

interface PurchaseRequest {
  userId: string;
  eventId: string;
  quantity: number;
}

interface PurchaseResponse {
  success: boolean;
  tickets?: number[];
  error?: string;
}

const app = express();
app.use(express.json());

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isValidQuantity(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value % 8 === 0;
}

app.post(
  "/purchase",
  async (
    req: Request<{}, {}, PurchaseRequest>,
    res: Response<PurchaseResponse>,
  ) => {
    try {
      const { userId, eventId, quantity } = req.body;

      if (
        !isNonEmptyString(userId) ||
        !isNonEmptyString(eventId) ||
        quantity === undefined ||
        quantity === null
      ) {
        res.status(400).json({
          success: false,
          error: "Missing userId, eventId, or quantity",
        });
        return;
      }

      if (!isValidQuantity(quantity)) {
        res.status(400).json({
          success: false,
          error: "Quantity must be a positive integer multiple of 8",
        });
        return;
      }

      const tickets = await purchaseTickets(userId.trim(), eventId.trim(), quantity);

      res.json({
        success: true,
        tickets,
      });
    } catch (error) {
      res.status(400).json({
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
      });
    }
  },
);

const PORT = appConfig.port;

async function waitForDatabase(maxRetries = appConfig.dbWaitMaxRetries): Promise<void> {
  const testPool = createPool({
    max: 1,
  });

  for (let i = 0; i < maxRetries; i++) {
    try {
      await testPool.query("SELECT 1");
      console.log("Database is ready");
      await testPool.end();
      return;
    } catch (error) {
      console.log(`Waiting for database... (attempt ${i + 1}/${maxRetries})`);
      await new Promise((resolve) =>
        setTimeout(resolve, appConfig.dbWaitRetryDelayMs),
      );
    }
  }
  throw new Error("Database connection timeout");
}

waitForDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Ticket service mode: ${ticketServiceMode}`);
      console.log(`Server running on port ${PORT}`);
    });
  })
  .catch((error) => {
    console.error("Failed to start server:", error);
    process.exit(1);
  });
