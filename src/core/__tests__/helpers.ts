import { existsSync } from "node:fs";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { extractTextPages } from "../pdf-text";

/**
 * Real customer quotations are NOT committed. To run the sample tests, put
 * locally (all in the gitignored samples/ folder):
 *   samples/sap-sample.pdf    an SAP quotation
 *   samples/pictures/mechanical-splice-sling-soft-eye.png
 *   samples/expected.json     what the parser and generator must produce for it
 * Without them these tests are skipped.
 */
export const SAP_SAMPLE = "samples/sap-sample.pdf";
export const PICTURE_SAMPLE = "samples/pictures/mechanical-splice-sling-soft-eye.png";
const EXPECTED_FILE = "samples/expected.json";

export const hasSamples = existsSync(SAP_SAMPLE) && existsSync(PICTURE_SAMPLE) && existsSync(EXPECTED_FILE);

export interface SampleExpectations {
  groups: number;
  firstDescriptionLines: string[];
  firstComponents: number;
  lastDescriptionLines: string[];
  totals: { label: string; value: string }[];
  quotationNo: string;
  customerName: string;
  headerClipBottom: [number, number];
  footerPage: number;
  rows: [number, string, string, string, string][];
  sum: string;
  pictureItems: number[];
  pages: number;
  mustContain: string[];
  mustNotContain: string[];
  fileName: string;
}

export const expected: SampleExpectations = hasSamples
  ? await Bun.file(EXPECTED_FILE).json()
  : ({} as SampleExpectations);

export async function readBytes(path: string): Promise<Uint8Array> {
  return new Uint8Array(await Bun.file(path).arrayBuffer());
}

export async function textPagesOf(bytes: Uint8Array) {
  // pdfjs takes ownership of the buffer it is given, so hand it a copy.
  const task = getDocument({ data: bytes.slice() });
  try {
    return await extractTextPages(await task.promise);
  } finally {
    await task.destroy();
  }
}
