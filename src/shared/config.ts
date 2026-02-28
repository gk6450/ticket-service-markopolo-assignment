import "dotenv/config";
import { PoolConfig } from "pg";

export type TicketServiceMode = "buggy" | "fixed";

function readIntEnv(name: string, fallback: number, min = Number.NEGATIVE_INFINITY): number {
  const raw = process.env[name];
  if (!raw) {
    return fallback;
  }

  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < min) {
    throw new Error(`Invalid integer value for ${name}: ${raw}`);
  }

  return parsed;
}

function readMode(value: string | undefined): TicketServiceMode {
  return value === "fixed" ? "fixed" : "buggy";
}

export const appConfig = {
  port: readIntEnv("APP_PORT", 3000, 1),
  apiBaseUrl: process.env.API_BASE_URL ?? "http://localhost:3000",
  ticketServiceMode: readMode(process.env.TICKET_SERVICE_MODE),
  dbWaitMaxRetries: readIntEnv("DB_WAIT_MAX_RETRIES", 30, 1),
  dbWaitRetryDelayMs: readIntEnv("DB_WAIT_RETRY_DELAY_MS", 1000, 1),
};

export const dbConfig: PoolConfig = {
  host: process.env.DB_HOST ?? "localhost",
  port: readIntEnv("DB_PORT", 5433, 1),
  database: process.env.DB_NAME ?? "tickets",
  user: process.env.DB_USER ?? "postgres",
  password: process.env.DB_PASSWORD ?? "postgres",
  max: readIntEnv("DB_POOL_MAX", 50, 1),
  idleTimeoutMillis: readIntEnv("DB_IDLE_TIMEOUT_MS", 30000, 1000),
  connectionTimeoutMillis: readIntEnv("DB_CONNECTION_TIMEOUT_MS", 5000, 1000),
  maxLifetimeSeconds: readIntEnv("DB_MAX_LIFETIME_SECONDS", 300, 1),
  application_name: process.env.DB_APPLICATION_NAME ?? "ticket-service",
};
