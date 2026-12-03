# Picture Marine (otomatis)

Internal tool for PT. Anugrah Sukses Marine. It turns an SAP **Sales Quotation** PDF into a version that is ready to send to the customer:

- Each product becomes **one line**. The material rows (wire per meter, eye splice, ...) are hidden.
  - QTY comes from the description: "Qty 10 Potong", "qty : 10 potong", "x 10 potong", "10 potong", "10 pcs", ... An explicit "Qty" wins. If none is written and there is only one material row, that row's QTY is used.
  - Unit Price = Subtotal ÷ QTY.
  - Total = Subtotal.
- Products of the same kind share **one picture** from the library, captioned "Gambar ini untuk item No. 1 - 5 (Mechanical splice sling)".
- The letterhead, TO/Information boxes and footer stay **exactly** as SAP printed them.
- Hidden text from the original page (material rows, REV notes) is **removed** from the file, not just covered up.
- The quotation is processed **in the browser**. Customer data never reaches the server, which only stores the picture library.

Stack: Bun (`Bun.serve` + HTML imports), React 19, Tailwind 4, Drizzle ORM + SQLite (libsql), pdfjs-dist (reading), pdf-lib (writing).

## Running locally

```sh
bun install
bun run seed:sample   # optional: add the sample sling picture (needs samples/pictures/)
bun dev               # http://localhost:3000
```

The database is the file `data/app.db`. It is created and migrated automatically when the server starts.

## Scripts

| Command | What it does |
|---|---|
| `bun dev` | Development server with hot reload |
| `bun start` | Production server |
| `bun test` | All tests: parser, totals, hidden-text leak check, picture API |
| `bun run typecheck` | TypeScript check |
| `bun run db:generate` | Create a new migration after changing `src/server/db/schema.ts` |
| `bun run import:kata-baku <file.xlsx> 1-13` | Import Kata Baku numbers 1–13 (name + picture) from the FM-TK-04 Excel into the library. Names already in the library are skipped |
| `bun run library:copy` | Copy the local picture library into the database in `.env.production` (Turso) |
| `bun run render:sample` | Process `samples/sap-sample.pdf` into `samples/out/` without the browser |

## Folder structure

```
src/
  core/        quotation pipeline, used by both the browser and the tests
    sap-parser.ts    reads the SAP table (product header, materials, Subtotal, Total, footer)
    transform.ts     one line per product (QTY, Unit Price = Subtotal ÷ QTY)
    matcher.ts       matches a description to a library picture: keyword words in order (sizes in between are
                     fine, most specific wins), then same sling kind + ends + legs; never a picture with other ends
    generate-pdf.ts  builds the new PDF
    pdf-band.ts      copies the header/footer without the text outside them
  server/      Drizzle schema, picture API, optional login
  web/         React pages: landing (/), tool (/alat), library (/library)
  index.ts     Bun.serve: API + React app
samples/       real customer quotations: NOT committed (.gitignore)
```

## Environment variables

| Name | Purpose |
|---|---|
| `PORT` | Server port (default 3000) |
| `DATABASE_URL` | Default `file:data/app.db`. For deploying: `libsql://<db>.turso.io` |
| `DATABASE_AUTH_TOKEN` | Turso token (only when using Turso) |
| `APP_PASSWORD` | If set, adding, editing or deleting pictures requires this password |
| `SESSION_SECRET` | Optional. Key used to sign the login cookie (defaults to `APP_PASSWORD`) |

## Deploying for free (Render + Turso)

Free hosting wipes its disk on every restart, so the picture library lives in Turso. Turso is SQLite too, so the code does not change. Quotations never reach the server, so the free plan is enough.

1. **Turso:** create a database (region close to Singapore), then copy its URL (`libsql://...`) and create a token.
2. **Copy the local library to Turso:** put both values in `.env.production` (never committed):
   ```
   DATABASE_URL=libsql://<db>-<org>.turso.io
   DATABASE_AUTH_TOKEN=<token>
   ```
   Then run `bun run library:copy`.
3. **Render:** go to Dashboard → New → Blueprint → this repo. `render.yaml` creates a free Docker web service in Singapore. Fill in `DATABASE_URL`, `DATABASE_AUTH_TOKEN` and `APP_PASSWORD`.

Every push to `main` redeploys. The free service sleeps after 15 minutes without visitors, so the first visit after that takes about a minute.
