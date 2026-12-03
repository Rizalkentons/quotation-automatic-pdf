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

/**
 * PDFs can only embed PNG and JPEG, so any other picture (WEBP, GIF, ...)
 * is redrawn as a PNG in the browser before it is uploaded.
 */
export async function toPdfFriendlyImage(file: File): Promise<File> {
  if (file.type === "image/png" || file.type === "image/jpeg") return file;
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext("2d")!.drawImage(img, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("Gambar tidak bisa dikonversi.");
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".png", { type: "image/png" });
  } finally {
    URL.revokeObjectURL(url);
  }
}
