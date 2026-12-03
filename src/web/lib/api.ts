export interface Picture {
  id: number;
  label: string;
  keywords: string[];
  imageUrl: string;
}

export interface Session {
  authEnabled: boolean;
  authed: boolean;
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `Permintaan gagal (${res.status}).`);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export const api = {
  pictures: () => call<Picture[]>("/api/pictures"),
  createPicture: (form: FormData) => call<Picture>("/api/pictures", { method: "POST", body: form }),
  updatePicture: (id: number, form: FormData) => call<Picture>(`/api/pictures/${id}`, { method: "PUT", body: form }),
  deletePicture: (id: number) => call<void>(`/api/pictures/${id}`, { method: "DELETE" }),
  session: () => call<Session>("/api/session"),
  login: (password: string) =>
    call<Session>("/api/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password }),
    }),
  logout: () => call<Session>("/api/session", { method: "DELETE" }),
};

export async function loadImage(url: string): Promise<{ bytes: Uint8Array; mimeType: string }> {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Gambar dari library gagal dimuat.");
  return { bytes: new Uint8Array(await res.arrayBuffer()), mimeType: res.headers.get("content-type") ?? "image/png" };
}

const MAX_SIDE = 1600; // px; the PDF shows pictures about 300 pt wide, so this is plenty
const KEEP_AS_IS_BYTES = 1024 * 1024;

/**
 * Makes any picture fit for the library before upload:
 * - PDFs only embed PNG and JPEG, so other formats (WEBP, HEIC, GIF...) are redrawn;
 * - phone photos (often 3-12 MB, larger than the server's 5 MB limit) are scaled
 *   down to MAX_SIDE and saved as PNG, or as JPEG when the PNG would be large.
 * Small PNG/JPEG files are uploaded unchanged.
 */
export async function prepareImage(file: File): Promise<File> {
  const isPdfFriendly = file.type === "image/png" || file.type === "image/jpeg";
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch {
      throw new Error("Gambar ini tidak bisa dibaca browser. Pilih file JPG atau PNG, atau screenshot gambarnya.");
    }
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    if (isPdfFriendly && scale === 1 && file.size <= KEEP_AS_IS_BYTES) return file;

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff"; // transparent areas become white, not black, in a JPEG
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const encode = (type: string, quality?: number) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
    let blob = await encode("image/png");
    if (!blob || blob.size > KEEP_AS_IS_BYTES) blob = (await encode("image/jpeg", 0.9)) ?? blob;
    if (!blob) throw new Error("Gambar tidak bisa dikonversi.");
    const ext = blob.type === "image/png" ? ".png" : ".jpg";
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ext, { type: blob.type });
  } finally {
    URL.revokeObjectURL(url);
  }
}
