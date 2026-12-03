import { sql } from "drizzle-orm";
import { blob, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * One picture in the library. A quotation line that matches one of its
 * keywords gets this picture, captioned with `label`
 * (e.g. "Gambar ini untuk item No. 1 - 5 (Mechanical splice sling)").
 * The image itself is stored in the database, so the whole library lives
 * in a single SQLite file (or one Turso database when deployed).
 */
export const pictures = sqliteTable("pictures", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  label: text("label").notNull(),
  keywords: text("keywords", { mode: "json" }).$type<string[]>().notNull(),
  image: blob("image", { mode: "buffer" }).notNull(),
  mimeType: text("mime_type").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
});

export type Picture = typeof pictures.$inferSelect;
