/**
 * Copies a horizontal band of a source PDF page into another document
 * WITHOUT carrying along the text outside that band.
 *
 * Embedding a page region with pdf-lib only clips what is *visible*: the
 * whole page's content stream is still inside the file, so the hidden text
 * (material rows, cost per meter, internal REV notes...) could be selected,
 * searched or copied by the customer. To prevent that, every text-showing
 * operator whose baseline lies outside the band is removed from the content
 * stream before the page is embedded. Lines and boxes outside the band are
 * left alone: they are clipped away and carry no information.
 */
import {
  PDFArray,
  type PDFDocument,
  type PDFEmbeddedPage,
  PDFDocument as PDFDocumentClass,
  PDFName,
  PDFRawStream,
  type PDFRef,
  type PDFStream,
  decodePDFRawStream,
} from "pdf-lib";

type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

function mul(m1: Matrix, m2: Matrix): Matrix {
  const [a1, b1, c1, d1, e1, f1] = m1;
  const [a2, b2, c2, d2, e2, f2] = m2;
  return [
    a1 * a2 + b1 * c2,
    a1 * b2 + b1 * d2,
    c1 * a2 + d1 * c2,
    c1 * b2 + d1 * d2,
    e1 * a2 + f1 * c2 + e2,
    e1 * b2 + f1 * d2 + f2,
  ];
}

interface Token {
  kind: "num" | "other" | "op";
  start: number;
  end: number;
  text: string;
}

const WHITESPACE = new Set(["\0", "\t", "\n", "\f", "\r", " "]);
const DELIMITERS = new Set(["(", ")", "<", ">", "[", "]", "{", "}", "/", "%"]);

/** Splits a content stream (as a latin1 string, one char per byte) into operand and operator tokens. */
function* tokenize(s: string): Generator<Token> {
  let i = 0;
  const n = s.length;
  while (i < n) {
    const ch = s[i]!;
    if (WHITESPACE.has(ch)) {
      i++;
      continue;
    }
    const start = i;
    if (ch === "%") {
      while (i < n && s[i] !== "\n" && s[i] !== "\r") i++;
      continue;
    }
    if (ch === "(") {
      let depth = 1;
      i++;
      while (i < n && depth > 0) {
        const c = s[i]!;
        if (c === "\\") i += 2;
        else {
          if (c === "(") depth++;
          else if (c === ")") depth--;
          i++;
        }
      }
      yield { kind: "other", start, end: i, text: "" };
      continue;
    }
    if (ch === "<" && s[i + 1] === "<") {
      i += 2;
      yield { kind: "other", start, end: i, text: "<<" };
      continue;
    }
    if (ch === ">" && s[i + 1] === ">") {
      i += 2;
      yield { kind: "other", start, end: i, text: ">>" };
      continue;
    }
    if (ch === "<") {
      while (i < n && s[i] !== ">") i++;
      i++;
      yield { kind: "other", start, end: i, text: "" };
      continue;
    }
    if (ch === "[" || ch === "]" || ch === "{" || ch === "}") {
      i++;
      yield { kind: "other", start, end: i, text: ch };
      continue;
    }
    if (ch === "/") {
      i++;
      while (i < n && !WHITESPACE.has(s[i]!) && !DELIMITERS.has(s[i]!)) i++;
      yield { kind: "other", start, end: i, text: s.slice(start, i) };
      continue;
    }
    while (i < n && !WHITESPACE.has(s[i]!) && !DELIMITERS.has(s[i]!)) i++;
    if (i === start) {
      i++; // stray delimiter such as ")" — skip it
      continue;
    }
    const text = s.slice(start, i);
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(text)) {
      yield { kind: "num", start, end: i, text };
      continue;
    }
    if (text === "BI") {
      // Inline image: skip its binary data up to "EI".
      const ei = s.slice(i).search(/\sEI(\s|$)/);
      i = ei < 0 ? n : i + ei + 3;
      yield { kind: "other", start, end: i, text: "BI" };
      continue;
    }
    yield { kind: "op", start, end: i, text };
  }
}

/**
 * Remove every text-showing operator whose baseline is outside
 * [top, bottom] (distances from the top of a page of the given height).
 */
export function stripTextOutsideBand(content: string, pageHeight: number, top: number, bottom: number): string {
  let ctm: Matrix = [...IDENTITY];
  const stack: Matrix[] = [];
  let lineMatrix: Matrix = [...IDENTITY];
  let leading = 0;
  let operands: Token[] = [];
  const edits: { start: number; end: number; replacement: string }[] = [];

  const nums = () => operands.filter((t) => t.kind === "num").map((t) => Number(t.text));
  const nextLine = () => {
    lineMatrix = mul([1, 0, 0, 1, 0, -leading], lineMatrix);
  };
  const outsideBand = () => {
    const [, , , , e, f] = lineMatrix;
    const y = e * ctm[1] + f * ctm[3] + ctm[5];
    const fromTop = pageHeight - y;
    return fromTop < top - 0.5 || fromTop > bottom + 0.5;
  };

  for (const tok of tokenize(content)) {
    if (tok.kind !== "op") {
      operands.push(tok);
      continue;
    }
    const v = nums();
    const spanStart = operands[0]?.start ?? tok.start;
    switch (tok.text) {
      case "q":
        stack.push([...ctm]);
        break;
      case "Q":
        ctm = stack.pop() ?? ctm;
        break;
      case "cm":
        if (v.length === 6) ctm = mul(v as Matrix, ctm);
        break;
      case "BT":
        lineMatrix = [...IDENTITY];
        break;
      case "Tm":
        if (v.length === 6) lineMatrix = v as Matrix;
        break;
      case "Td":
        if (v.length === 2) lineMatrix = mul([1, 0, 0, 1, v[0]!, v[1]!], lineMatrix);
        break;
      case "TD":
        if (v.length === 2) {
          leading = -v[1]!;
          lineMatrix = mul([1, 0, 0, 1, v[0]!, v[1]!], lineMatrix);
        }
        break;
      case "TL":
        if (v.length === 1) leading = v[0]!;
        break;
      case "T*":
        nextLine();
        break;
      case "Tj":
      case "TJ":
        if (outsideBand()) edits.push({ start: spanStart, end: tok.end, replacement: "" });
        break;
      case "'":
        nextLine();
        if (outsideBand()) edits.push({ start: spanStart, end: tok.end, replacement: "T*" });
        break;
      case '"':
        nextLine();
        if (outsideBand()) {
          const [aw = 0, ac = 0] = v;
          edits.push({ start: spanStart, end: tok.end, replacement: `${aw} Tw ${ac} Tc T*` });
        }
        break;
    }
    operands = [];
  }

  let result = "";
  let cursor = 0;
  for (const edit of edits) {
    result += content.slice(cursor, edit.start) + edit.replacement;
    cursor = edit.end;
  }
  return result + content.slice(cursor);
}

function latin1Decode(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return s;
}

function latin1Encode(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}

/**
 * Embed rows [top, bottom] (distances from the top) of page `pageIndex` of
 * the source PDF into `out`, with all text outside that band removed.
 */
export async function embedPageBand(
  out: PDFDocument,
  sourceBytes: Uint8Array,
  pageIndex: number,
  top: number,
  bottom: number,
): Promise<PDFEmbeddedPage> {
  // A fresh copy per band, so cutting one band never affects another.
  const src = await PDFDocumentClass.load(sourceBytes);
  const page = src.getPage(pageIndex);
  const { width, height } = page.getSize();

  const contents = page.node.Contents();
  const streams: PDFStream[] =
    contents instanceof PDFArray
      ? contents.asArray().map((ref) => src.context.lookup(ref as PDFRef) as PDFStream)
      : contents
        ? [contents]
        : [];
  const decoded = streams
    .map((s) => latin1Decode(s instanceof PDFRawStream ? decodePDFRawStream(s).decode() : s.getContents()))
    .join("\n");

  const filtered = stripTextOutsideBand(decoded, height, top, bottom);
  const stream = src.context.flateStream(latin1Encode(filtered));
  page.node.set(PDFName.of("Contents"), src.context.register(stream));

  return out.embedPage(page, { left: 0, bottom: height - bottom, right: width, top: height - top });
}
