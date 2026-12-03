/**
 * Turns SAP's grouped layout (product header + material rows + Subtotal)
 * into one customer-facing line per product:
 *
 *   Description = the header text
 *   QTY         = the piece count ("Qty 3 Potong"), or the single row's own qty
 *   Unit Price  = Subtotal / QTY
 *   Total       = Subtotal
 *
 * The material rows (wire per meter, eye splices, ...) are not shown.
 */
import { parseAmount } from "./money";
import type { SourceGroup } from "./sap-parser";

export interface LineItem {
  no: number;
  descriptionLines: string[];
  description: string;
  /** Quantity in hundredths, like money: 300 means 3.00. */
  qty: number;
  unit: string;
  unitPrice: number;
  total: number;
  warnings: string[];
}

const UNIT_WORDS: Record<string, string> = {
  potong: "PCS",
  pot: "PCS",
  pcs: "PCS",
  pc: "PCS",
  buah: "PCS",
  bh: "PCS",
  set: "SET",
  sets: "SET",
  unit: "UNIT",
  units: "UNIT",
  roll: "ROLL",
  lembar: "LBR",
  lot: "LOT",
};

const UNIT = "potong|pot|pcs|pc|buah|bh|sets?|units?|roll|lembar|lot";
const NUMBER = String.raw`(\d+(?:[.,]\d+)?)`;

/** "Qty 10", "qty: 10 potong", "QTY = 10 pcs" — an explicit quantity label wins. */
const QTY_LABEL = new RegExp(String.raw`\bqty\s*[:=.]?\s*${NUMBER}\s*(${UNIT})?\b`, "gi");

/**
 * "10 potong", "x 10 potong", "x10 pcs" — a number directly followed by a
 * piece unit. A number glued to letters (the 36 in "6X36") does not count,
 * and lengths or weights ("3 Meter", "4.1 ton") are not piece units.
 */
const NUMBER_UNIT = new RegExp(String.raw`(?:^|[^\w.,]|(?<!\w)[x×])${NUMBER}\s*(${UNIT})\b`, "gi");

/**
 * Finds how many pieces a description is for. Recognized:
 * "Qty 10 Potong", "qty : 10 potong", "Qty: 10", "x 10 potong", "x10 pcs", "10 potong".
 * When the text mentions several, the last one counts (SAP puts it at the end).
 */
export function findPieceCount(description: string): { qty: number; unit: string } | null {
  for (const pattern of [QTY_LABEL, NUMBER_UNIT]) {
    const last = [...description.matchAll(pattern)].pop();
    if (!last) continue;
    const qty = parseAmount(last[1]!);
    if (qty === null || qty <= 0) continue;
    const word = (last[2] ?? "").toLowerCase();
    return { qty, unit: UNIT_WORDS[word] ?? "PCS" };
  }
  return null;
}

export function toLineItems(groups: SourceGroup[]): LineItem[] {
  return groups.map((group, index) => {
    const warnings: string[] = [];
    const description = group.descriptionLines.join(" ");
    const componentTotal = group.components.reduce((sum, c) => sum + (parseAmount(c.totalText) ?? 0), 0);
    let total = group.subtotalText ? parseAmount(group.subtotalText) : null;
    if (total === null) {
      total = componentTotal;
      warnings.push("Subtotal tidak terbaca; dihitung dari jumlah baris bahan.");
    }

    let qty: number;
    let unit: string;
    let unitPrice: number;

    const only = group.components.length === 1 ? group.components[0]! : null;
    const fromDescription = findPieceCount(description);

    if (only && !fromDescription) {
      qty = parseAmount(only.qtyText) ?? 100;
      unit = only.unit || "PCS";
      unitPrice = parseAmount(only.unitPriceText) ?? Math.round((total * 100) / qty);
    } else {
      if (fromDescription) {
        qty = fromDescription.qty;
        unit = fromDescription.unit;
      } else {
        qty = 100;
        unit = "SET";
        warnings.push('Jumlah potong ("Qty N Potong") tidak ada di deskripsi; dianggap 1 SET.');
      }
      const exact = (total * 100) / qty;
      unitPrice = Math.round(exact);
      if (unitPrice !== exact) {
        warnings.push("Subtotal tidak habis dibagi QTY; Unit Price dibulatkan.");
      }
    }

    return {
      no: index + 1,
      descriptionLines: group.descriptionLines,
      description,
      qty,
      unit,
      unitPrice,
      total,
      warnings,
    };
  });
}
