// Copies the local picture library (data/app.db) into the database that
// DATABASE_URL points to, e.g. Turso. Put DATABASE_URL and
// DATABASE_AUTH_TOKEN in .env.production (never committed), then:
//   bun run library:copy
// Pictures whose name is already in the target are skipped.
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { databaseUrl, db, migrateDatabase } from "../src/server/db/client";
import { pictures } from "../src/server/db/schema";

if (databaseUrl.startsWith("file:")) {
  console.error("DATABASE_URL is not set (or is a local file). Put the Turso URL and token in .env.production.");
  process.exit(1);
}

const local = drizzle(createClient({ url: "file:data/app.db" }));
await migrateDatabase();

const existing = new Set((await db.select({ label: pictures.label }).from(pictures)).map((p) => p.label.toLowerCase()));
const rows = await local.select().from(pictures).orderBy(pictures.id);
let added = 0;
for (const row of rows) {
  if (existing.has(row.label.toLowerCase())) {
    console.log(`skip  ${row.label}`);
    continue;
  }
  await db.insert(pictures).values({ label: row.label, keywords: row.keywords, image: row.image, mimeType: row.mimeType });
  added++;
  console.log(`added ${row.label}`);
}
console.log(`\n${added} picture(s) copied to ${new URL(databaseUrl).host}.`);
