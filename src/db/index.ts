import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { Pool as NeonPool, neonConfig } from "@neondatabase/serverless";
import { Pool as PgPool } from "pg";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL ?? "";

function createDb() {
  if (!connectionString) {
    // Allow build-time static analysis without crashing when DATABASE_URL is unset.
    const fallbackPool = new PgPool({
      connectionString: "postgresql://postgres:postgres@localhost:5432/muaz_ai_os",
    });
    return drizzlePg(fallbackPool, { schema });
  }

  if (connectionString.includes("neon.tech") || connectionString.includes("sslmode=require")) {
    if (typeof WebSocket !== "undefined") {
      neonConfig.webSocketConstructor = WebSocket;
    }
    const pool = new NeonPool({ connectionString });
    return drizzleNeon(pool, { schema });
  }

  const pool = new PgPool({ connectionString });
  return drizzlePg(pool, { schema });
}

type DbInstance = ReturnType<typeof createDb>;

const globalForDb = globalThis as unknown as {
  __muazDb?: DbInstance;
};

export const db: DbInstance = globalForDb.__muazDb ?? createDb();

if (process.env.NODE_ENV !== "production") {
  globalForDb.__muazDb = db;
}

export * from "./schema";
