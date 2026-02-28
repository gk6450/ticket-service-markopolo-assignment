import { Pool, PoolConfig } from "pg";
import { dbConfig } from "./config";

export function createPool(overrides: Partial<PoolConfig> = {}): Pool {
  return new Pool({
    ...dbConfig,
    ...overrides,
  });
}

export const pool = createPool();
