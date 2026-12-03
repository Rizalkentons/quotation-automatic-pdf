// Imports pictures from the "Kata Baku" sheet of the FM-TK-04 Excel file
// into the library: the Deskripsi becomes the picture's name, the picture
// in the Gambar column becomes its image.
//
//   bun run import:kata-baku <file.xlsx> 1-13
//   bun run import:kata-baku <file.xlsx> 14-46
//
// A name that is already in the library is skipped, so running it twice is safe.
import { $ } from "bun";
import { db, migrateDatabase } from "../src/server/db/client";
import { pictures } from "../src/server/db/schema";

const [file, range = "1-999"] = process.argv.slice(2);
if (!file) {
  console.error("Usage: bun run import:kata-baku <file.xlsx> [from-to]");
  process.exit(1);
}
const [from, to = from] = range.split("-").map(Number) as [number, number?];

const read = async (path: string) => Buffer.from(await $`unzip -p ${file} ${path}`.quiet().arrayBuffer());
const text = async (path: string) => (await read(path)).toString("utf8");

const unescapeXml = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&");

/** Relationship id -> target path, resolved against the folder of the part. */
async function relations(partPath: string): Promise<Map<string, string>> {
  const dir = partPath.slice(0, partPath.lastIndexOf("/"));
  const relsPath = `${dir}/_rels/${partPath.slice(dir.length + 1)}.rels`;
  const map = new Map<string, string>();
  for (const m of (await text(relsPath)).matchAll(/<Relationship\b[^>]*>/g)) {
    const id = m[0].match(/Id="([^"]+)"/)?.[1];
    const target = m[0].match(/Target="([^"]+)"/)?.[1];
    if (!id || !target) continue;
    const parts = `${dir}/${target}`.split("/");
    const resolved: string[] = [];
    for (const p of parts) p === ".." ? resolved.pop() : resolved.push(p);
    map.set(id, target.startsWith("/") ? target.slice(1) : resolved.join("/"));
  }
  return map;
}

// 1. Find the "Kata Baku" sheet.
const workbook = await text("xl/workbook.xml");
const sheetRid = workbook.match(/<sheet\b[^>]*name="Kata Baku"[^>]*r:id="([^"]+)"/)?.[1];
if (!sheetRid) throw new Error('No sheet named "Kata Baku" in this file.');
const sheetPath = (await relations("xl/workbook.xml")).get(sheetRid)!;

// 2. Read No (column A) and Deskripsi (column B) per row.
const shared = [...(await text("xl/sharedStrings.xml")).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
  unescapeXml([...m[1]!.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join("")),
);
const sheet = await text(sheetPath);
const cellValue = (row: string, col: string, rowNo: number) => {
  const cell = row.match(new RegExp(`<c r="${col}${rowNo}"([^>]*)>([\\s\\S]*?)</c>`));
  const v = cell?.[2]!.match(/<v>([\s\S]*?)<\/v>/)?.[1];
  if (v === undefined) return "";
  return cell![1]!.includes('t="s"') ? shared[Number(v)]! : unescapeXml(v);
};
const items: { no: number; row: number; description: string }[] = [];
for (const m of sheet.matchAll(/<row r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) {
  const rowNo = Number(m[1]);
  const no = Number(cellValue(m[2]!, "A", rowNo));
  const description = cellValue(m[2]!, "B", rowNo).replace(/\s+/g, " ").trim();
  if (Number.isInteger(no) && no > 0 && description) items.push({ no, row: rowNo, description });
}

// 3. Pictures anchored in column C (index 2), by their top row.
const drawingRid = sheet.match(/<drawing r:id="([^"]+)"/)?.[1];
const drawingPath = drawingRid ? (await relations(sheetPath)).get(drawingRid) : undefined;
const anchors: { row: number; media: string }[] = [];
if (drawingPath) {
  const drawingRels = await relations(drawingPath);
  for (const m of (await text(drawingPath)).matchAll(/<xdr:(?:two|one)CellAnchor[\s\S]*?<\/xdr:(?:two|one)CellAnchor>/g)) {
    const col = Number(m[0].match(/<xdr:from>\s*<xdr:col>(\d+)<\/xdr:col>/)?.[1]);
    const row = Number(m[0].match(/<xdr:from>[\s\S]*?<xdr:row>(\d+)<\/xdr:row>/)?.[1]) + 1;
    const embed = m[0].match(/r:embed="([^"]+)"/)?.[1];
    const media = embed && drawingRels.get(embed);
    if (col === 2 && media) anchors.push({ row, media });
  }
}

// 4. Insert the requested numbers.
await migrateDatabase();
const existing = new Set((await db.select({ label: pictures.label }).from(pictures)).map((p) => p.label.toLowerCase()));
const sorted = [...items].sort((a, b) => a.row - b.row);
for (const [i, item] of sorted.entries()) {
  if (item.no < from || item.no > to) continue;
  const nextRow = sorted[i + 1]?.row ?? Infinity;
  const anchor = anchors.find((a) => a.row >= item.row && a.row < nextRow);
  const tag = `${String(item.no).padStart(2)}. ${item.description}`;
  if (existing.has(item.description.toLowerCase())) {
    console.log(`skip  ${tag}  (already in the library)`);
    continue;
  }
  if (!anchor) {
    console.log(`skip  ${tag}  (no picture in the Gambar column)`);
    continue;
  }
  const mimeType = /\.png$/i.test(anchor.media) ? "image/png" : /\.jpe?g$/i.test(anchor.media) ? "image/jpeg" : null;
  if (!mimeType) {
    console.log(`skip  ${tag}  (picture is ${anchor.media.split(".").pop()}, not PNG/JPEG)`);
    continue;
  }
  await db.insert(pictures).values({ label: item.description, keywords: [], image: await read(anchor.media), mimeType });
  existing.add(item.description.toLowerCase());
  console.log(`added ${tag}`);
}
