/**
 * The whole pipeline: SAP text -> products -> picture matches -> new PDF.
 * Runs in the browser (and in tests); the quotation itself never leaves
 * the user's computer.
 */
import { buildQuotationPdf, type PictureBand } from "./generate-pdf";
import { type LibraryEntry, type MatchResult, createMatcher } from "./matcher";
import { parseAmount } from "./money";
import type { TextPage } from "./pdf-text";
import { type ParsedQuotation, parseSapQuotation } from "./sap-parser";
import { type LineItem, toLineItems } from "./transform";

export interface PicturePlan {
  pictureId: number;
  label: string;
  itemNumbers: number[];
}

export interface Analysis {
  parsed: ParsedQuotation;
  items: LineItem[];
  matches: (MatchResult | null)[];
  plan: PicturePlan[];
  warnings: string[];
}

/** One picture per library entry, listing every item that matched it, in table order. */
export function planPictures(items: LineItem[], matches: (MatchResult | null)[], library: LibraryEntry[]): PicturePlan[] {
  const byId = new Map<number, PicturePlan>();
  items.forEach((item, i) => {
    const match = matches[i];
    if (!match) return;
    const entry = library.find((e) => e.id === match.pictureId);
    if (!entry) return;
    const plan = byId.get(entry.id) ?? { pictureId: entry.id, label: entry.label, itemNumbers: [] };
    plan.itemNumbers.push(item.no);
    byId.set(entry.id, plan);
  });
  return [...byId.values()];
}

export function analyzeQuotation(pages: TextPage[], library: LibraryEntry[]): Analysis {
  const parsed = parseSapQuotation(pages);
  const items = toLineItems(parsed.groups);
  const match = createMatcher(library);
  const matches = items.map((item) => match(item.description));
  const plan = planPictures(items, matches, library);

  const warnings = [...parsed.warnings];
  items.forEach((item) => item.warnings.forEach((w) => warnings.push(`Item ${item.no}: ${w}`)));
  const totalRow = parsed.totals.find((t) => /^total$/i.test(t.label));
  const printedTotal = totalRow ? parseAmount(totalRow.value) : null;
  if (printedTotal !== null) {
    const sum = items.reduce((s, i) => s + i.total, 0);
    if (sum !== printedTotal) {
      warnings.push("Jumlah semua item tidak sama dengan Total dari SAP. Periksa kembali hasilnya.");
    }
  }
  return { parsed, items, matches, plan, warnings };
}

export type ImageLoader = (pictureId: number) => Promise<{ bytes: Uint8Array; mimeType: string }>;

export async function renderQuotation(sourceBytes: Uint8Array, analysis: Analysis, loadImage: ImageLoader) {
  const bands: PictureBand[] = [];
  for (const plan of analysis.plan) {
    bands.push({ image: await loadImage(plan.pictureId), itemNumbers: plan.itemNumbers, label: plan.label });
  }
  return buildQuotationPdf(sourceBytes, analysis.parsed, analysis.items, bands);
}

/** "SQ_<CUSTOMER_NAME>.pdf" (without "PT"), like the file name the team already uses. */
export function outputFileName(parsed: ParsedQuotation): string {
  const name = (parsed.customerName ?? parsed.quotationNo ?? "QUOTATION")
    .replace(/,?\s*\bPT\.?\s*$/i, "")
    .replace(/^\s*PT\.?\s+/i, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return `SQ_${name || "QUOTATION"}.pdf`;
}
