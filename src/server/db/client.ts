import { mkdirSync } from "node:fs";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import * as schema from "./schema";

/**
 * Locally this is a plain SQLite file (data/app.db). To deploy on a host
 * whose disk is wiped on restart, point DATABASE_URL at a Turso database
 * (libsql://...) and set DATABASE_AUTH_TOKEN — the code stays the same.
 */
export const databaseUrl = process.env.DATABASE_URL ?? "file:data/app.db";
if (databaseUrl.startsWith("file:data/")) mkdirSync("data", { recursive: true });

const client = createClient({ url: databaseUrl, authToken: process.env.DATABASE_AUTH_TOKEN });
export const db = drizzle(client, { schema });

export async function migrateDatabase() {
  await migrate(db, { migrationsFolder: "drizzle" });
}
