// Dev tool: run the whole pipeline on a sample SAP PDF and write the result
// next to it, to compare by eye with the target. Usage:
//   bun scripts/render-sample.ts [samples/sap-sample.pdf]
import { mkdir } from "node:fs/promises";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { extractTextPages } from "../src/core/pdf-text";
import { analyzeQuotation, outputFileName, renderQuotation } from "../src/core/process";

const input = process.argv[2] ?? "samples/sap-sample.pdf";
const bytes = new Uint8Array(await Bun.file(input).arrayBuffer());
const task = getDocument({ data: bytes.slice() });
const pages = await extractTextPages(await task.promise);
await task.destroy();

const library = [
  { id: 1, label: "Mechanical splice sling", keywords: ["Mechanical splice sling with soft eye on both end"] },
];
const analysis = analyzeQuotation(pages, library);
console.log("items:", analysis.items.length, "plan:", JSON.stringify(analysis.plan), "warnings:", analysis.warnings);

const pdf = await renderQuotation(bytes, analysis, async () => ({
  bytes: new Uint8Array(await Bun.file("samples/pictures/mechanical-splice-sling-soft-eye.png").arrayBuffer()),
  mimeType: "image/png",
}));
await mkdir("samples/out", { recursive: true });
const out = `samples/out/${outputFileName(analysis.parsed)}`;
await Bun.write(out, pdf);
console.log("wrote", out, pdf.length, "bytes");
