import type { PDFDocumentProxy } from "pdfjs-dist";

/** One piece of text on a page. y is the BASELINE, measured from the TOP of the page. */
export interface TextItem {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TextPage {
  width: number;
  height: number;
  items: TextItem[];
}

/**
 * Read every text item of every page with its position. The caller opens
 * the document with whichever pdfjs build fits its runtime (the legacy
 * build under Bun, the normal one in the browser), so this module stays
 * usable in both.
 */
export async function extractTextPages(doc: PDFDocumentProxy): Promise<TextPage[]> {
  const pages: TextPage[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = page.view;
    const height = y1 - y0;
    const content = await page.getTextContent();
    const items: TextItem[] = [];
    for (const it of content.items) {
      if (!("str" in it)) continue;
      const str = it.str.trim();
      if (!str) continue;
      const e = it.transform[4] as number;
      const f = it.transform[5] as number;
      items.push({ str, x: e - x0, y: height - (f - y0), w: it.width, h: it.height });
    }
    pages.push({ width: x1 - x0, height, items });
  }
  return pages;
}
