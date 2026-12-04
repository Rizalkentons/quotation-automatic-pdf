import { type BunRequest, serve } from "bun";
import index from "./index.html";
import { login, logout, requireAuth, session } from "./server/auth";
import { databaseUrl, migrateDatabase } from "./server/db/client";
import { createPicture, deletePicture, listPictures, pictureImage, updatePicture } from "./server/pictures";

await migrateDatabase();

// pdfjs reads PDFs in a Web Worker; the browser loads it from here.
const pdfWorker = Bun.resolveSync("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.dir);

const idOf = (req: BunRequest<string>) => Number((req.params as Record<string, string>).id);

const server = serve({
  port: Number(process.env.PORT ?? 3000),
  routes: {
    "/api/session": { GET: session, POST: login, DELETE: logout },
    "/api/pictures": {
      GET: listPictures,
      POST: requireAuth(createPicture),
    },
    "/api/pictures/:id": {
      PUT: requireAuth((req: BunRequest<"/api/pictures/:id">) => updatePicture(req, idOf(req))),
      DELETE: requireAuth((req: BunRequest<"/api/pictures/:id">) => deletePicture(idOf(req))),
    },
    "/api/pictures/:id/image": {
      GET: (req) => pictureImage(idOf(req)),
    },
    "/api/*": () => Response.json({ error: "Not found" }, { status: 404 }),
    "/pdf.worker.mjs": () =>
      new Response(Bun.file(pdfWorker), {
        headers: { "content-type": "text/javascript", "cache-control": "public, max-age=86400" },
      }),
    // Serves the quotation preview under its file name (see src/web/lib/preview.ts).
    "/preview-sw.js": () =>
      new Response(Bun.file(`${import.meta.dir}/web/preview-sw.js`), {
        headers: { "content-type": "text/javascript", "cache-control": "no-cache" },
      }),

    // Everything else is the React app (landing page, tool, library).
    "/*": index,
  },

  development: process.env.NODE_ENV !== "production" && {
    hmr: true,
    console: true,
  },
});

console.log(`Server running at ${server.url} (database: ${databaseUrl.replace(/\?.*$/, "")})`);
