/**
 * Reader for the SAP "QUOTATION" PDF layout.
 *
 * The SAP layout groups each product like this:
 *
 *   [bold header line(s)]  Mechanical splice sling ... Length 3 Meter Qty 3 Potong
 *   1  6X36 (WS) IWRC Galv 18 mm        12.00 MTR   50,000.00      600.000,00
 *   2  Eye Splice 20                    6.00 PCS   25,000.00      150.000,00
 *                                                  Subtotal        750.000,00
 *
 * followed by a Total / PPN / Grand Total box and a footer (Sales Employee,
 * bank accounts, signature, terms). Because every quotation comes from the
 * same SAP template, this parser keys on that template's labels and column
 * positions rather than trying to detect arbitrary tables.
 */
import { parseAmount } from "./money";
import type { TextItem, TextPage } from "./pdf-text";

export interface SourceComponent {
  no: string;
  description: string;
  qtyText: string;
  unit: string;
  unitPriceText: string;
  totalText: string;
}

export interface SourceGroup {
  /** The header text exactly as SAP wrapped it, one entry per printed line. */
  descriptionLines: string[];
  components: SourceComponent[];
  subtotalText: string | null;
}

export interface TotalRow {
  label: string;
  value: string;
}

export interface ParsedQuotation {
  pageWidth: number;
  pageHeight: number;
  /** Page 1 from the top down to this y holds the letterhead, TO/Information and Payment Terms boxes. */
  headerClipBottom: number;
  /** The Sales Employee / bank / signature / terms block, copied as-is into the new PDF. */
  footer: { page: number; top: number; bottom: number } | null;
  groups: SourceGroup[];
  totals: TotalRow[];
  quotationNo: string | null;
  customerName: string | null;
  warnings: string[];
}

export class NotSapQuotationError extends Error {}

type Col = "no" | "desc" | "qty" | "unit" | "price" | "total";

interface Columns {
  noRight: number;
  descRight: number;
  qtyRight: number;
  unitRight: number;
  priceRight: number;
}

interface Row {
  y: number;
  items: TextItem[];
}

const ROW_TOLERANCE = 3;

function toRows(items: TextItem[]): Row[] {
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: Row[] = [];
  for (const item of sorted) {
    const last = rows[rows.length - 1];
    if (last && item.y - last.y <= ROW_TOLERANCE) last.items.push(item);
    else rows.push({ y: item.y, items: [item] });
  }
  for (const row of rows) row.items.sort((a, b) => a.x - b.x);
  return rows;
}

function findLabel(row: Row, label: string): TextItem | undefined {
  return row.items.find((i) => i.str.toLowerCase() === label);
}

function isTableHeaderRow(row: Row): boolean {
  return Boolean(findLabel(row, "description") && findLabel(row, "unit price") && findLabel(row, "qty"));
}

function columnsFrom(header: Row): Columns {
  const no = findLabel(header, "no");
  const qty = findLabel(header, "qty")!;
  const unit = findLabel(header, "unit")!;
  const price = findLabel(header, "unit price")!;
  const total = findLabel(header, "total");
  return {
    noRight: no ? no.x + no.w + 4 : qty.x * 0.15,
    descRight: qty.x - 10,
    qtyRight: unit.x - 3,
    unitRight: unit.x + unit.w + 5,
    priceRight: total ? (price.x + price.w + total.x) / 2 : price.x + price.w + 20,
  };
}

function colOf(item: TextItem, c: Columns): Col {
  if (item.x < c.noRight) return "no";
  if (item.x < c.descRight) return "desc";
  if (item.x < c.qtyRight) return "qty";
  if (item.x < c.unitRight) return "unit";
  if (item.x < c.priceRight) return "price";
  return "total";
}

function cellsOf(row: Row, c: Columns): Record<Col, string> {
  const cells: Record<Col, string> = { no: "", desc: "", qty: "", unit: "", price: "", total: "" };
  for (const item of row.items) {
    const col = colOf(item, c);
    cells[col] = cells[col] ? `${cells[col]} ${item.str}` : item.str;
  }
  return cells;
}

export function parseSapQuotation(pages: TextPage[]): ParsedQuotation {
  const first = pages[0];
  if (!first) throw new NotSapQuotationError("PDF ini tidak punya halaman.");

  const warnings: string[] = [];
  const groups: SourceGroup[] = [];
  const totals: TotalRow[] = [];
  const footer = findFooter(pages);
  let columns: Columns | null = null;
  let headerClipBottom = 0;
  let mode: "before" | "items" | "totals" | "after" = "before";
  let current: SourceGroup | null = null;

  const closeGroup = () => {
    if (current && (current.components.length > 0 || current.subtotalText !== null)) {
      groups.push(current);
    }
    current = null;
  };

  pages.forEach((page, pageIndex) => {
    if (mode === "after") return;
    if (footer && pageIndex > footer.page) {
      closeGroup();
      mode = "after";
      return;
    }
    const rows = toRows(page.items);
    const headerIndex = rows.findIndex(isTableHeaderRow);

    if (headerIndex >= 0) {
      const header = rows[headerIndex]!;
      if (!columns) {
        columns = columnsFrom(header);
        const above = rows.slice(0, headerIndex).filter((r) => r.y < header.y - 5);
        const lastAbove = above[above.length - 1];
        headerClipBottom = lastAbove ? (lastAbove.y + header.y) / 2 : header.y - 15;
        mode = "items";
      }
    }
    if (!columns || mode === "before") return;
    const cols: Columns = columns;

    const bodyRows = headerIndex >= 0 ? rows.slice(headerIndex + 1) : rows;
    for (const row of bodyRows) {
      if (mode === "after") break;
      if (
        (footer && pageIndex === footer.page && row.y >= footer.top) ||
        row.items.some((i) => /^(sales employee|pembayaran atas nama\b)/i.test(i.str))
      ) {
        closeGroup();
        mode = "after";
        break;
      }
      const cells = cellsOf(row, cols);

      if (mode === "items") {
        if (/^subtotal$/i.test(cells.price)) {
          if (!current) {
            warnings.push(`Ada Subtotal di halaman ${pageIndex + 1} tanpa nama produk di atasnya.`);
          } else {
            (current as SourceGroup).subtotalText = cells.total || null;
          }
          closeGroup();
          continue;
        }
        const summaryLabel =
          !/^\d+$/.test(cells.no) && !cells.qty ? [cells.unit, cells.price].filter(Boolean).join(" ").trim() : "";
        if (
          /^total$/i.test(cells.price) ||
          (parseAmount(cells.total) !== null &&
            /^(total(\s+before\s+\w+)?|dpp(\s+nilai\s+lain)?|ppn(\s+\d+%?)?|grand\s*total)\s*:?$/i.test(summaryLabel))
        ) {
          closeGroup();
          mode = "totals";
          // fall through: this row is the first totals row
        } else if (/^\d+$/.test(cells.no) && cells.desc) {
          if (!current) {
            warnings.push(`Baris "${cells.desc}" tidak punya judul produk di atasnya.`);
            current = { descriptionLines: [cells.desc], components: [], subtotalText: null };
          }
          (current as SourceGroup).components.push({
            no: cells.no,
            description: cells.desc,
            qtyText: cells.qty,
            unit: cells.unit,
            unitPriceText: cells.price,
            totalText: cells.total,
          });
          continue;
        } else if (cells.desc && !cells.no) {
          if (current && (current as SourceGroup).components.length > 0) {
            warnings.push(`Produk "${(current as SourceGroup).descriptionLines.join(" ")}" tidak punya Subtotal.`);
            closeGroup();
          }
          if (!current) current = { descriptionLines: [], components: [], subtotalText: null };
          (current as SourceGroup).descriptionLines.push(cells.desc);
          continue;
        } else {
          continue;
        }
      }

      if (mode === "totals") {
        // Only the right-hand box matters here; text on the left at the same
        // height (e.g. internal "REV" cutting notes) is deliberately ignored.
        const label = [cells.unit, cells.price].filter(Boolean).join(" ").trim();
        if (label && cells.total) {
          totals.push({ label, value: cells.total });
          if (/grand\s*total/i.test(label)) mode = "after";
        }
      }
    }
  });

  closeGroup();

  if (!columns) {
    throw new NotSapQuotationError(
      "PDF ini bukan quotation SAP yang dikenali: tabel dengan kolom Description / QTY / Unit Price tidak ditemukan.",
    );
  }
  if (groups.length === 0) warnings.push("Tidak ada produk yang terbaca di tabel.");

  return {
    pageWidth: first.width,
    pageHeight: first.height,
    headerClipBottom,
    footer,
    groups,
    totals,
    quotationNo: findQuotationNo(first),
    customerName: findCustomerName(first),
    warnings,
  };
}

function findFooter(pages: TextPage[]): ParsedQuotation["footer"] {
  for (let p = pages.length - 1; p >= 0; p--) {
    const page = pages[p]!;
    const anchor = page.items.find((i) => /^sales employee$/i.test(i.str));
    if (!anchor) continue;
    const top = anchor.y - anchor.h - 2;
    const below = page.items.filter((i) => i.y >= top);
    const bottom = Math.max(...below.map((i) => i.y)) + 4;
    return { page: p, top, bottom: Math.min(bottom, page.height) };
  }
  return null;
}

function findQuotationNo(page: TextPage): string | null {
  const rows = toRows(page.items);
  for (const row of rows) {
    const label = row.items.find((i) => i.str === "No" && i.x > page.width / 2);
    if (!label) continue;
    const value = row.items.find((i) => i.x > label.x + 40 && /^\d+$/.test(i.str));
    if (value) return value.str;
  }
  return null;
}

function findCustomerName(page: TextPage): string | null {
  const to = page.items.find((i) => /^to\s*:?$/i.test(i.str));
  if (!to) return null;
  const candidates = page.items
    .filter((i) => i.y > to.y + 4 && i.y < to.y + 40 && i.x < page.width / 2)
    .sort((a, b) => a.y - b.y);
  return candidates[0]?.str ?? null;
}
