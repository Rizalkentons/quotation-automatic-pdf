import { type DragEvent, useEffect, useRef, useState } from "react";
import { formatItemRanges } from "../../core/generate-pdf";
import { formatID, formatQty, formatUS } from "../../core/money";
import { type Analysis, analyzeQuotation, outputFileName, renderQuotation } from "../../core/process";
import { NotSapQuotationError } from "../../core/sap-parser";
import { Card, Notice, PageHeader, buttonOutline, buttonPrimary } from "../components/ui";
import { type Picture, api, loadImage } from "../lib/api";
import { readTextPages } from "../lib/pdf";
import { Link } from "../router";

type State =
  | { step: "idle" }
  | { step: "working"; message: string; fileName: string }
  | { step: "done"; fileName: string; analysis: Analysis; pictures: Picture[]; pdfUrl: string; outputName: string }
  | { step: "error"; message: string };

export function Tool() {
  const [state, setState] = useState<State>({ step: "idle" });
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // Remove the old /preview/ service worker if a browser still has it registered.
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.getRegistrations().then((regs) => {
        for (const reg of regs) {
          if (new URL(reg.scope).pathname.startsWith("/preview/")) void reg.unregister();
        }
      });
    }
    if ("caches" in window) void caches.delete("quotation-preview");
  }, []);

  // Free the previous preview when a new one replaces it.
  const pdfUrl = state.step === "done" ? state.pdfUrl : null;
  useEffect(() => () => {
    if (pdfUrl) URL.revokeObjectURL(pdfUrl);
  }, [pdfUrl]);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setState({ step: "error", message: "Pilih file PDF quotation dari SAP." });
      return;
    }
    try {
      setState({ step: "working", message: "Membaca PDF…", fileName: file.name });
      const bytes = new Uint8Array(await file.arrayBuffer());
      const pages = await readTextPages(bytes);

      setState({ step: "working", message: "Mencocokkan gambar dari library…", fileName: file.name });
      const pictures = await api.pictures();
      const analysis = analyzeQuotation(pages, pictures);

      setState({ step: "working", message: "Menyusun PDF baru…", fileName: file.name });
      const byId = new Map(pictures.map((p) => [p.id, p]));
      const pdf = await renderQuotation(bytes, analysis, (id) => loadImage(byId.get(id)!.imageUrl));
      const url = URL.createObjectURL(new Blob([pdf.slice()], { type: "application/pdf" }));
      const outputName = outputFileName(analysis.parsed);
      setState({ step: "done", fileName: file.name, analysis, pictures, pdfUrl: url, outputName });
    } catch (err) {
      const message =
        err instanceof NotSapQuotationError
          ? err.message
          : `PDF ini tidak bisa diproses. ${err instanceof Error ? err.message : ""}`.trim();
      console.error(err);
      setState({ step: "error", message });
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void handleFile(e.dataTransfer.files[0]);
  };

  return (
    <main className="mx-auto max-w-7xl px-6 py-16 md:px-10">
      <PageHeader eyebrow="Proses quotation" title="Upload PDF quotation dari SAP">
        File diproses langsung di browser ini; isi quotation tidak dikirim ke server.
      </PageHeader>

      {state.step !== "done" && (
        <div className="mt-12 max-w-3xl">
          <button
            type="button"
            onClick={() => input.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            disabled={state.step === "working"}
            className={`flex w-full flex-col items-center justify-center gap-3 rounded-[var(--radius)] border border-dashed px-8 py-20 text-center transition-colors ${
              dragging ? "border-foreground bg-card" : "border-border bg-background/70 hover:bg-card"
            }`}
          >
            <span className="font-mono text-xs text-muted-foreground">PDF · dari SAP</span>
            <span className="text-2xl font-light tracking-tight">
              {state.step === "working" ? state.message : "Klik untuk memilih, atau tarik file ke sini"}
            </span>
            {state.step === "working" && <span className="text-sm text-muted-foreground">{state.fileName}</span>}
          </button>
          <input
            ref={input}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              void handleFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          {state.step === "error" && (
            <div className="mt-6">
              <Notice tone="error">{state.message}</Notice>
            </div>
          )}
        </div>
      )}

      {state.step === "done" && <Result state={state} onReset={() => setState({ step: "idle" })} />}
    </main>
  );
}

function Result({ state, onReset }: { state: Extract<State, { step: "done" }>; onReset: () => void }) {
  const { analysis, pictures, pdfUrl, outputName } = state;
  const { parsed, items, matches, plan, warnings } = analysis;
  const byId = new Map(pictures.map((p) => [p.id, p]));
  const unmatched = items.filter((_, i) => !matches[i]).length;

  return (
    <div className="mt-12 grid gap-10 lg:grid-cols-[1fr_1.05fr]">
      <div className="space-y-8">
        <Card className="p-6">
          <p className="font-mono text-xs text-muted-foreground">Customer</p>
          <p className="mt-1 text-xl tracking-tight">{parsed.customerName ?? "—"}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            No. {parsed.quotationNo ?? "—"} · {items.length} produk · {plan.length} gambar
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a href={pdfUrl} download={outputName} className={buttonPrimary}>
              Download {outputName}
            </a>
            <button type="button" onClick={onReset} className={buttonOutline}>
              Proses PDF lain
            </button>
          </div>
        </Card>

        {warnings.length > 0 && (
          <Notice tone="warn">
            <p className="font-medium">Periksa dulu sebelum dikirim:</p>
            <ul className="mt-1 list-disc pl-5">
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </Notice>
        )}

        {plan.length > 0 && (
          <section>
            <h2 className="font-mono text-xs text-muted-foreground">Gambar yang dipakai</h2>
            <div className="mt-3 space-y-3">
              {plan.map((p) => (
                <Card key={p.pictureId} className="flex items-center gap-5 p-4">
                  <img src={byId.get(p.pictureId)?.imageUrl} alt="" className="h-16 w-40 shrink-0 object-contain" />
                  <p className="text-sm leading-relaxed">
                    Gambar ini untuk item No. {formatItemRanges(p.itemNumbers)}
                    <br />
                    <span className="text-muted-foreground">({p.label})</span>
                  </p>
                </Card>
              ))}
            </div>
          </section>
        )}

        <section>
          <h2 className="font-mono text-xs text-muted-foreground">Baris di quotation baru</h2>
          <Card className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border font-mono text-[0.7rem] text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-normal">No</th>
                  <th className="px-3 py-2 font-normal">Deskripsi</th>
                  <th className="px-3 py-2 text-right font-normal">QTY</th>
                  <th className="px-3 py-2 text-right font-normal">Unit Price</th>
                  <th className="px-3 py-2 text-right font-normal">Total</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, i) => {
                  const match = matches[i];
                  return (
                    <tr key={item.no} className="border-b border-border/70 align-top last:border-0">
                      <td className="px-3 py-2.5 font-mono text-xs">{item.no}</td>
                      <td className="px-3 py-2.5">
                        <p className="line-clamp-2">{item.description}</p>
                        <p className="mt-1 font-mono text-[0.7rem] text-muted-foreground">
                          {match ? `Gambar: ${byId.get(match.pictureId)?.label ?? "?"}` : "Tanpa gambar"}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right">
                        {formatQty(item.qty)} {item.unit}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right">{formatUS(item.unitPrice)}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right">{formatID(item.total)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
          {unmatched > 0 && (
            <p className="mt-3 text-sm text-muted-foreground">
              {unmatched} produk tidak punya gambar. Kalau perlu, tambahkan di{" "}
              <Link href="/library" className="underline underline-offset-4">
                Library gambar
              </Link>
              , lalu proses ulang.
            </p>
          )}
        </section>
      </div>

      <div className="lg:sticky lg:top-24 lg:self-start">
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5">
            <span className="truncate font-mono text-xs text-muted-foreground">{outputName}</span>
            <a
              href={pdfUrl}
              download={outputName}
              className="shrink-0 rounded-full bg-foreground px-3.5 py-1 text-xs text-background transition-opacity hover:opacity-85"
            >
              Download PDF
            </a>
          </div>
          <iframe title="Preview quotation" src={`${pdfUrl}#toolbar=0&view=FitH`} className="h-[82vh] w-full" />
        </Card>
      </div>
    </div>
  );
}
