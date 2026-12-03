// Dev tool: put the sample "mechanical splice sling, soft eye both ends"
// diagram into the local library, so the tool has something to match.
//   bun scripts/seed-sample-picture.ts
import { db, migrateDatabase } from "../src/server/db/client";
import { pictures } from "../src/server/db/schema";

const file = "samples/pictures/mechanical-splice-sling-soft-eye.png";
await migrateDatabase();
const existing = await db.select({ id: pictures.id }).from(pictures);
if (existing.length > 0) {
  console.log(`Library already has ${existing.length} picture(s); nothing added.`);
} else {
  await db.insert(pictures).values({
    label: "Mechanical splice sling",
    keywords: ["Mechanical splice sling with soft eye on both end"],
    image: Buffer.from(await Bun.file(file).arrayBuffer()),
    mimeType: "image/png",
  });
  console.log("Added the sample picture.");
}
