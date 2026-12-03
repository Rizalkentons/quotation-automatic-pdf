/**
 * Builds the customer-facing quotation PDF.
 *
 * - The letterhead, TO / Information and Payment Terms boxes are copied
 *   from page 1 of the SAP PDF as-is (vector, still selectable text).
 * - Below them come the picture bands: one picture per kind of product,
 *   with "Gambar ini untuk item No. 1 - 5 (label)" next to it.
 * - The item table and the Total / PPN / Grand Total box are drawn fresh,
 *   one line per product.
 * - The footer (Sales Employee, bank accounts, signature, terms) is copied
 *   from the SAP PDF as-is.
 */
import { PDFDocument, type PDFFont, type PDFImage, type PDFPage, StandardFonts, rgb } from "pdf-lib";
import { formatID, formatQty, formatUS } from "./money";
import { embedPageBand } from "./pdf-band";
import type { ParsedQuotation } from "./sap-parser";
import type { LineItem } from "./transform";

export interface PictureBand {
  image: { bytes: Uint8Array; mimeType: string };
  itemNumbers: number[];
  label: string;
}

// Column edges of the SAP template's item table (points from the left).
const COL = { left: 19.5, no: 51.5, desc: 300.5, qty: 359, unit: 384.1, price: 473, right: 571 };
const COL_LINES = [COL.left, COL.no, COL.desc, COL.qty, COL.unit, COL.price, COL.right];

const BODY_SIZE = 8.6;
const LABEL_SIZE = 8.9;
const LINE_HEIGHT = 10.6;
const ROW_PAD = 2.6;
const HEADER_ROW_HEIGHT = 19.5;
const TOTAL_ROW_HEIGHT = 15.5;
const STROKE = 0.75;

const PICTURE_X = 25;
const PICTURE_WIDTH = 294;
const CAPTION_X = 338;
const CAPTION_SIZE = 9;
const BAND_GAP = 4;

const TOP_MARGIN = 36;
const BOTTOM_MARGIN = 18;

const BLACK = rgb(0, 0, 0);

/** Standard PDF fonts only cover Latin-1; replace anything else so drawing never throws. */
function safe(text: string): string {
  return text.replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = safe(text).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (!line || font.widthOfTextAtSize(candidate, size) <= maxWidth) line = candidate;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

/** "1 - 5", or "1 - 3, 7" for non-consecutive items. */
export function formatItemRanges(numbers: number[]): string {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const parts: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (const n of [...sorted.slice(1), undefined]) {
    if (n !== undefined && prev !== undefined && n === prev + 1) {
      prev = n;
      continue;
    }
    if (start !== undefined && prev !== undefined) parts.push(start === prev ? `${start}` : `${start} - ${prev}`);
    start = n;
    prev = n;
  }
  return parts.join(", ");
}

class Canvas {
  page!: PDFPage;
  cursor = 0;

  constructor(
    private out: PDFDocument,
    private width: number,
    private height: number,
  ) {}

  newPage(): PDFPage {
    this.page = this.out.addPage([this.width, this.height]);
    this.cursor = TOP_MARGIN;
    return this.page;
  }

  fits(h: number): boolean {
    return this.cursor + h <= this.height - BOTTOM_MARGIN;
  }

  /** Convert a distance from the top into pdf-lib's bottom-up y. */
  y(top: number): number {
    return this.height - top;
  }

  hLine(top: number, x0: number, x1: number) {
    this.page.drawLine({ start: { x: x0, y: this.y(top) }, end: { x: x1, y: this.y(top) }, thickness: STROKE, color: BLACK });
  }

  vLine(x: number, top: number, bottom: number) {
    this.page.drawLine({ start: { x, y: this.y(top) }, end: { x, y: this.y(bottom) }, thickness: STROKE, color: BLACK });
  }

  text(str: string, x: number, baselineTop: number, font: PDFFont, size: number) {
    this.page.drawText(safe(str), { x, y: this.y(baselineTop), font, size, color: BLACK });
  }

  textRight(str: string, right: number, baselineTop: number, font: PDFFont, size: number) {
    const w = font.widthOfTextAtSize(safe(str), size);
    this.text(str, right - w, baselineTop, font, size);
  }

  textCenter(str: string, x0: number, x1: number, baselineTop: number, font: PDFFont, size: number) {
    const w = font.widthOfTextAtSize(safe(str), size);
    this.text(str, (x0 + x1 - w) / 2, baselineTop, font, size);
  }
}

export async function buildQuotationPdf(
  sourceBytes: Uint8Array,
  parsed: ParsedQuotation,
  items: LineItem[],
  bands: PictureBand[],
): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  const W = parsed.pageWidth;
  const H = parsed.pageHeight;
  const regular = await out.embedFont(StandardFonts.Helvetica);
  const bold = await out.embedFont(StandardFonts.HelveticaBold);
  const c = new Canvas(out, W, H);

  // 1. Header copied from SAP page 1.
  const first = c.newPage();
  const headerBottom = parsed.headerClipBottom;
  const header = await embedPageBand(out, sourceBytes, 0, 0, headerBottom);
  first.drawPage(header, { x: 0, y: H - headerBottom });
  c.cursor = headerBottom;

  // 2. Picture bands.
  if (bands.length) c.cursor -= 2;
  for (const band of bands) {
    const image: PDFImage =
      band.image.mimeType === "image/png"
        ? await out.embedPng(band.image.bytes)
        : await out.embedJpg(band.image.bytes);
    const imgH = (PICTURE_WIDTH * image.height) / image.width;
    const captionLines = [
      `Gambar ini untuk item No. ${formatItemRanges(band.itemNumbers)}`,
      `(${band.label})`,
    ];
    const captionH = (captionLines.length + 1) * (CAPTION_SIZE + 3);
    const bandH = Math.max(imgH, captionH);
    if (!c.fits(bandH)) c.newPage();

    const top = c.cursor;
    c.page.drawImage(image, { x: PICTURE_X, y: c.y(top + (bandH + imgH) / 2), width: PICTURE_WIDTH, height: imgH });
    let baseline = top + (bandH - captionH) / 2 + CAPTION_SIZE;
    c.text("Keterangan:", CAPTION_X, baseline, bold, CAPTION_SIZE);
    for (const line of captionLines) {
      baseline += CAPTION_SIZE + 3;
      c.text(line, CAPTION_X, baseline, regular, CAPTION_SIZE);
    }
    c.cursor = top + bandH + BAND_GAP;
  }
  c.cursor += bands.length ? 2 : 11;

  // 3. Item table.
  const drawTableHeader = () => {
    const top = c.cursor;
    const bottom = top + HEADER_ROW_HEIGHT;
    c.hLine(top, COL.left, COL.right);
    c.hLine(bottom, COL.left, COL.right);
    for (const x of COL_LINES) c.vLine(x, top, bottom);
    const baseline = top + HEADER_ROW_HEIGHT / 2 + LABEL_SIZE * 0.35;
    c.textCenter("No", COL.left, COL.no, baseline, regular, LABEL_SIZE);
    c.textCenter("Description", COL.no, COL.desc, baseline, regular, LABEL_SIZE);
    c.textCenter("QTY", COL.desc, COL.qty, baseline, regular, LABEL_SIZE);
    c.textCenter("Unit", COL.qty, COL.unit, baseline, regular, LABEL_SIZE);
    c.textCenter("Unit Price", COL.unit, COL.price, baseline, regular, LABEL_SIZE);
    c.textCenter("Total", COL.price, COL.right, baseline, regular, LABEL_SIZE);
    c.cursor = bottom;
  };

  if (!c.fits(HEADER_ROW_HEIGHT + 40)) c.newPage();
  drawTableHeader();

  for (const item of items) {
    const lines = wrap(item.description, bold, BODY_SIZE, COL.desc - COL.no - 7);
    const rowH = (lines.length - 1) * LINE_HEIGHT + BODY_SIZE + 2 * ROW_PAD + 1;
    if (!c.fits(rowH)) {
      c.newPage();
      drawTableHeader();
    }
    const top = c.cursor;
    const bottom = top + rowH;
    const first = top + ROW_PAD + BODY_SIZE * 0.85;
    c.textCenter(String(item.no), COL.left, COL.no, first, bold, BODY_SIZE);
    lines.forEach((line, i) => c.text(line, COL.no + 3.5, first + i * LINE_HEIGHT, bold, BODY_SIZE));
    c.textRight(formatQty(item.qty), COL.qty - 3, first, bold, BODY_SIZE);
    c.text(item.unit, COL.qty + 2.5, first, bold, BODY_SIZE);
    c.textRight(formatUS(item.unitPrice), COL.price - 3, first, bold, BODY_SIZE);
    c.textRight(formatID(item.total), COL.right - 3, first, bold, BODY_SIZE);
    for (const x of COL_LINES) c.vLine(x, top, bottom);
    c.hLine(bottom, COL.left, COL.right);
    c.cursor = bottom;
  }

  // 4. Total / PPN / Grand Total, copied as printed by SAP.
  if (parsed.totals.length) {
    const boxH = parsed.totals.length * TOTAL_ROW_HEIGHT;
    if (!c.fits(boxH)) c.newPage();
    const top = c.cursor;
    parsed.totals.forEach((row, i) => {
      const rowTop = top + i * TOTAL_ROW_HEIGHT;
      const baseline = rowTop + TOTAL_ROW_HEIGHT / 2 + BODY_SIZE * 0.35;
      c.textRight(row.label, COL.price - 4, baseline, bold, BODY_SIZE);
      c.textRight(row.value, COL.right - 3, baseline, bold, BODY_SIZE);
      c.hLine(rowTop + TOTAL_ROW_HEIGHT, COL.unit, COL.right);
    });
    c.vLine(COL.unit, top, top + boxH);
    c.vLine(COL.price, top, top + boxH);
    c.vLine(COL.right, top, top + boxH);
    c.cursor = top + boxH;
  }

  // 5. Footer copied from the SAP PDF.
  if (parsed.footer) {
    const { page: footerPage, top, bottom } = parsed.footer;
    const footerH = bottom - top;
    c.cursor += 6;
    if (!c.fits(footerH)) c.newPage();
    const footer = await embedPageBand(out, sourceBytes, footerPage, top, bottom);
    c.page.drawPage(footer, { x: 0, y: c.y(c.cursor + footerH) });
    c.cursor += footerH;
  }

  out.setTitle(`Quotation ${parsed.quotationNo ?? ""}`.trim());
  out.setProducer("picture-marine-otomatis");
  return out.save();
}
