// Serves the generated quotation at /preview/<id>/SQ_<CUSTOMER>.pdf, so saving from the browser's
// PDF viewer suggests the customer's file name instead of a random blob id.
// The PDF never leaves the browser: the tool page puts it in Cache Storage and this worker reads it back.
self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("fetch", (event) => {
  event.respondWith(
    caches
      .match(event.request)
      .then((hit) => hit ?? new Response("Preview tidak ditemukan. Proses PDF-nya lagi.", { status: 404 })),
  );
});
