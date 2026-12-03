import { beforeAll, expect, test } from "bun:test";

// Use a throwaway in-memory database, never data/app.db.
process.env.DATABASE_URL = ":memory:";
const { migrateDatabase } = await import("../db/client");
const api = await import("../pictures");

// Smallest valid PNG header bytes are enough for the type check.
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

function form(fields: Record<string, string>, image?: Uint8Array, name = "x.png") {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  if (image) fd.set("image", new File([image.slice()], name));
  return new Request("http://local/api/pictures", { method: "POST", body: fd });
}

beforeAll(async () => {
  await migrateDatabase();
});

test("keywords: one per line, trimmed, no duplicates", () => {
  expect(api.parseKeywords(" a \n\nb\na\r\nc  d ")).toEqual(["a", "b", "c d"]);
});

test("create, list, fetch image, update and delete a picture", async () => {
  const created = await api.createPicture(form({ label: "Sling", keywords: "Mechanical splice sling" }, PNG));
  expect(created.status).toBe(201);
  const dto = (await created.json()) as { id: number; imageUrl: string };

  const list = (await (await api.listPictures()).json()) as { id: number; label: string; keywords: string[] }[];
  expect(list).toEqual([expect.objectContaining({ id: dto.id, label: "Sling", keywords: ["Mechanical splice sling"] })]);

  const image = await api.pictureImage(dto.id);
  expect(image.headers.get("content-type")).toBe("image/png");
  expect(new Uint8Array(await image.arrayBuffer())).toEqual(PNG);

  const updated = await api.updatePicture(form({ label: "Sling 2", keywords: "a\nb" }), dto.id);
  expect(((await updated.json()) as { label: string }).label).toBe("Sling 2");

  expect((await api.deletePicture(dto.id)).status).toBe(204);
  expect((await api.pictureImage(dto.id)).status).toBe(404);
});

test("rejects files that are not PNG or JPG, and missing fields", async () => {
  const gif = new TextEncoder().encode("GIF89a....");
  expect((await api.createPicture(form({ label: "x", keywords: "y" }, gif, "x.gif"))).status).toBe(400);
  expect((await api.createPicture(form({ label: "", keywords: "y" }, PNG))).status).toBe(400);
  // Keywords are optional: the name itself is matched.
  expect((await api.createPicture(form({ label: "x", keywords: "  " }, PNG))).status).toBe(201);
  expect((await api.createPicture(form({ label: "x", keywords: "y" }))).status).toBe(400);
});
