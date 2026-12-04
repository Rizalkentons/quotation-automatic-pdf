// A blob: URL gets a random name, and that is what the browser's PDF viewer suggests when you save
// from the preview. src/web/preview-sw.js serves the preview under the real file name instead.
// The PDF stays in this browser (Cache Storage); nothing is uploaded.
const CACHE = "quotation-preview";

let worker: ServiceWorkerRegistration | undefined;

if ("serviceWorker" in navigator && "caches" in window) {
  void caches.delete(CACHE); // previews left over from an earlier visit
  navigator.serviceWorker.register("/preview-sw.js", { scope: "/preview/" }).then(
    (registration) => (worker = registration),
    (err) => console.warn("Preview service worker unavailable; using a blob URL.", err),
  );
}

/** URL for the preview iframe; falls back to `blobUrl` when the service worker isn't running. */
export async function previewUrl(pdf: Uint8Array, fileName: string, blobUrl: string): Promise<string> {
  if (!worker?.active) return blobUrl;
  const url = `/preview/${Date.now()}/${encodeURIComponent(fileName)}`;
  const cache = await caches.open(CACHE);
  await cache.put(
    url,
    new Response(pdf.slice(), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `inline; filename="${fileName}"`,
      },
    }),
  );
  return url;
}

export function forgetPreview(url: string) {
  if (url.startsWith("/preview/")) void caches.open(CACHE).then((cache) => cache.delete(url));
}
