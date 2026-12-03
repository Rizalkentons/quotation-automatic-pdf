import { asc, eq } from "drizzle-orm";
import { db } from "./db/client";
import { pictures } from "./db/schema";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export interface PictureDto {
  id: number;
  label: string;
  keywords: string[];
  imageUrl: string;
}

function toDto(row: { id: number; label: string; keywords: string[]; updatedAt: Date }): PictureDto {
  return {
    id: row.id,
    label: row.label,
    keywords: row.keywords,
    imageUrl: `/api/pictures/${row.id}/image?v=${row.updatedAt.getTime()}`,
  };
}

/** PNG and JPEG only: those are the two formats a PDF can embed directly. The browser converts anything else before upload. */
export function sniffImage(bytes: Uint8Array): "image/png" | "image/jpeg" | null {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  return null;
}

export function parseKeywords(raw: string): string[] {
  const seen = new Set<string>();
  for (const line of raw.split(/\r?\n/)) {
    const keyword = line.trim().replace(/\s+/g, " ");
    if (keyword) seen.add(keyword);
  }
  return [...seen];
}

const bad = (error: string, status = 400) => Response.json({ error }, { status });

async function readForm(req: Request, imageRequired: boolean) {
  const form = await req.formData().catch(() => null);
  if (!form) return bad("Form tidak terbaca.");
  const label = String(form.get("label") ?? "").trim();
  const keywords = parseKeywords(String(form.get("keywords") ?? ""));
  if (!label) return bad("Nama gambar wajib diisi.");

  const file = form.get("image");
  let image: { bytes: Buffer; mimeType: string } | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_IMAGE_BYTES) return bad("Gambar maksimal 5 MB.");
    const bytes = Buffer.from(await file.arrayBuffer());
    const mimeType = sniffImage(bytes);
    if (!mimeType) return bad("Gambar harus PNG atau JPG.");
    image = { bytes, mimeType };
  } else if (imageRequired) {
    return bad("Pilih file gambar.");
  }
  return { label, keywords, image };
}

const listColumns = {
  id: pictures.id,
  label: pictures.label,
  keywords: pictures.keywords,
  updatedAt: pictures.updatedAt,
};

export async function listPictures(): Promise<Response> {
  const rows = await db.select(listColumns).from(pictures).orderBy(asc(pictures.label), asc(pictures.id));
  return Response.json(rows.map(toDto));
}

export async function createPicture(req: Request): Promise<Response> {
  const form = await readForm(req, true);
  if (form instanceof Response) return form;
  const [row] = await db
    .insert(pictures)
    .values({ label: form.label, keywords: form.keywords, image: form.image!.bytes, mimeType: form.image!.mimeType })
    .returning(listColumns);
  return Response.json(toDto(row!), { status: 201 });
}

export async function updatePicture(req: Request, id: number): Promise<Response> {
  const form = await readForm(req, false);
  if (form instanceof Response) return form;
  const [row] = await db
    .update(pictures)
    .set({
      label: form.label,
      keywords: form.keywords,
      updatedAt: new Date(),
      ...(form.image ? { image: form.image.bytes, mimeType: form.image.mimeType } : {}),
    })
    .where(eq(pictures.id, id))
    .returning(listColumns);
  return row ? Response.json(toDto(row)) : bad("Gambar tidak ditemukan.", 404);
}

export async function deletePicture(id: number): Promise<Response> {
  const deleted = await db.delete(pictures).where(eq(pictures.id, id)).returning({ id: pictures.id });
  return deleted.length ? new Response(null, { status: 204 }) : bad("Gambar tidak ditemukan.", 404);
}

export async function pictureImage(id: number): Promise<Response> {
  const [row] = await db
    .select({ image: pictures.image, mimeType: pictures.mimeType })
    .from(pictures)
    .where(eq(pictures.id, id));
  if (!row) return bad("Gambar tidak ditemukan.", 404);
  return new Response(new Uint8Array(row.image), {
    headers: {
      "content-type": row.mimeType,
      // The URL carries ?v=<updatedAt>, so a changed picture gets a new URL.
      "cache-control": "public, max-age=31536000, immutable",
    },
  });
}
