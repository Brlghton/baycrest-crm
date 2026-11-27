import "server-only";

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "@/db/schema";

const globalForSql = globalThis as unknown as { sql?: ReturnType<typeof postgres> };

function createSql() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const local = /@(localhost|127\.0\.0\.1)(:|\/)/.test(url);
  return postgres(url, {
    prepare: false,
    max: 3,
    idle_timeout: 20,
    connect_timeout: 10,
    ssl: local ? false : "require",
  });
}

export const sql = globalForSql.sql ?? createSql();

if (process.env.NODE_ENV !== "production") globalForSql.sql = sql;

export const db = drizzle(sql, { schema });
