// Dev tool: print every text item of a PDF with its position and font,
// to see how a quotation is laid out. Usage: bun scripts/dump-pdf.ts <file.pdf>
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const path = process.argv[2];
if (!path) throw new Error("usage: bun scripts/dump-pdf.ts <file.pdf>");
const data = new Uint8Array(await Bun.file(path).arrayBuffer());
const doc = await getDocument({ data, useSystemFonts: false }).promise;
for (let p = 1; p <= doc.numPages; p++) {
  const page = await doc.getPage(p);
  const vp = page.getViewport({ scale: 1 });
  console.log(`=== page ${p}  size ${vp.width} x ${vp.height}`);
  const tc = await page.getTextContent();
  for (const it of tc.items) {
    if (!("str" in it) || !it.str.trim()) continue;
    const [, , , , x, y] = it.transform;
    const font = tc.styles[it.fontName]?.fontFamily;
    console.log(
      `y=${(vp.height - y).toFixed(1).padStart(6)} x=${x.toFixed(1).padStart(6)} w=${it.width.toFixed(1).padStart(6)} h=${it.height.toFixed(1)} ${it.fontName}(${font}) | ${it.str}`,
    );
  }
}
