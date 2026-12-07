import { beforeAll, describe, expect, test } from "bun:test";
import { formatID, formatQty, formatUS, parseAmount } from "../money";
import { type ParsedQuotation, parseSapQuotation } from "../sap-parser";
import { type LineItem, findPieceCount, toLineItems } from "../transform";
import { SAP_SAMPLE, expected, hasSamples, readBytes, textPagesOf } from "./helpers";

describe("money", () => {
  test("reads both SAP number styles", () => {
    expect(parseAmount("12,345.00")).toBe(1_234_500);
    expect(parseAmount("1.234.567,89")).toBe(123_456_789);
    expect(parseAmount("12.60")).toBe(1_260);
    expect(parseAmount("1.000")).toBe(100_000);
    expect(parseAmount("abc")).toBeNull();
  });
  test("formats like SAP", () => {
    expect(formatUS(12_345_600)).toBe("123,456.00");
    expect(formatID(123_456_789)).toBe("1.234.567,89");
    expect(formatUS(300)).toBe("3.00");
  });
  test("QTY without trailing zeros", () => {
    expect(formatQty(400)).toBe("4");
    expect(formatQty(1000)).toBe("10");
    expect(formatQty(1260)).toBe("12.6");
    expect(formatQty(1255)).toBe("12.55");
    expect(formatQty(120_000)).toBe("1,200");
  });
});

describe("findPieceCount", () => {
  const qty = (text: string) => findPieceCount(text)?.qty;

  test("all the ways a sales person writes 10 pieces", () => {
    for (const text of [
      "Sling 18 mm length 3 Meter Qty 10 Potong",
      "Sling 18 mm length 3 Meter qty : 10 potong",
      "Sling 18 mm length 3 Meter Qty: 10",
      "Sling 18 mm length 3 Meter QTY = 10 pcs",
      "Sling 18 mm length 3 Meter x 10 potong",
      "Sling 18 mm length 3 Meter x10 potong",
      "Sling 18 mm length 3 Meter, 10 potong",
      "Sling 18 mm length 3 Meter 10potong",
      "10 potong sling 18 mm",
      "Sling 18 mm length 3 Meter (10 Pcs)",
    ]) {
      expect({ text, qty: qty(text) }).toEqual({ text, qty: 1000 });
    }
  });

  test("units", () => {
    expect(findPieceCount("Shackle 2 set")).toEqual({ qty: 200, unit: "SET" });
    expect(findPieceCount("Hoist x 3 units")).toEqual({ qty: 300, unit: "UNIT" });
    expect(findPieceCount("length 10 Meter Qty 2 Potong")).toEqual({ qty: 200, unit: "PCS" });
  });

  test("an explicit Qty wins over other numbers", () => {
    expect(qty("Sling 2 pcs per set, Qty 5 set")).toBe(500);
  });

  test("lengths, weights and sizes are not quantities", () => {
    expect(findPieceCount("Mechanical splice sling 6X36 (WS) IWRC Galv 18 mm, WLL 4.1 ton , Length 3 Meter")).toBeNull();
    expect(findPieceCount("Crosby Shackle G209, 1/2 (2 Ton)")).toBeNull();
    expect(findPieceCount("1 sisi thimble, 1 sisi polos")).toBeNull();
  });
});

describe("toLineItems uses the quantity written in the description", () => {
  test("x 10 potong: Unit Price = Subtotal / 10, even with a single material row", () => {
    const [item] = toLineItems([
      {
        descriptionLines: ["Mechanical splice sling 16 mm soft eye both end, Length 2 Meter x 10 potong"],
        components: [
          { no: "1", description: "Wire rope 16 mm", qtyText: "26.00", unit: "MTR", unitPriceText: "50,000.00", totalText: "1.300.000,00" },
        ],
        subtotalText: "1.300.000,00",
      },
    ]);
    expect(item!.qty).toBe(1000);
    expect(item!.unit).toBe("PCS");
    expect(item!.description).toBe("Mechanical splice sling 16 mm soft eye both end, Length 2 Meter");
    expect(formatUS(item!.unitPrice)).toBe("130,000.00");
    expect(formatID(item!.total)).toBe("1.300.000,00");
    expect(item!.warnings).toEqual([]);
  });

  test("strips QTY from description and maps 1 potong -> PCS, 1 set -> SET", () => {
    const comp = [
      { no: "1", description: "Wire", qtyText: "10.00", unit: "MTR", unitPriceText: "100,000.00", totalText: "1.000.000,00" },
    ];
    const items = toLineItems([
      {
        descriptionLines: ["Mechanical splice sling 32 mm, Panjang jadi = 4Meter, Mata = 50Cm,QTY : 4 POTONG"],
        components: comp,
        subtotalText: "4.000.000,00",
      },
      {
        descriptionLines: ["Mechanical splice sling 32 mm, Mata = 50Cm, qty : 1 potong"],
        components: comp,
        subtotalText: "1.000.000,00",
      },
      {
        descriptionLines: ["Chain sling 2 kaki, 1 set"],
        components: comp,
        subtotalText: "1.000.000,00",
      },
      {
        descriptionLines: ["Chain sling 2 kaki, qty : 1 set"],
        components: comp,
        subtotalText: "1.000.000,00",
      },
      {
        descriptionLines: ["Sling 18 mm length 3 Meter (10 Pcs)"],
        components: comp,
        subtotalText: "1.000.000,00",
      },
      {
        descriptionLines: ["Sling 18 mm, Qty 4 Potong, WLL 5 ton"],
        components: comp,
        subtotalText: "1.000.000,00",
      },
    ]);

    expect(items.map((i) => [i.description, formatQty(i.qty), i.unit])).toEqual([
      ["Mechanical splice sling 32 mm, Panjang jadi = 4Meter, Mata = 50Cm", "4", "PCS"],
      ["Mechanical splice sling 32 mm, Mata = 50Cm", "1", "PCS"],
      ["Chain sling 2 kaki", "1", "SET"],
      ["Chain sling 2 kaki", "1", "SET"],
      ["Sling 18 mm length 3 Meter", "10", "PCS"],
      ["Sling 18 mm, WLL 5 ton", "4", "PCS"],
    ]);
  });

  test("without any quantity text, a single row keeps its own QTY, Unit Price and description", () => {
    const [item] = toLineItems([
      {
        descriptionLines: ["Crosby Shackle G209, 1/2 (2 Ton)"],
        components: [
          { no: "1", description: "Crosby Shackle G209, 1/2 (2 Ton)", qtyText: "4.00", unit: "PCS", unitPriceText: "125,000.00", totalText: "500.000,00" },
        ],
        subtotalText: "500.000,00",
      },
    ]);
    expect([item!.qty, item!.unit, formatUS(item!.unitPrice), item!.description]).toEqual([
      400,
      "PCS",
      "125,000.00",
      "Crosby Shackle G209, 1/2 (2 Ton)",
    ]);
  });
});

describe("footer and non-item text never leak into product descriptions", () => {
  const headerItems = [
    { str: "No", x: 29.7, y: 306, w: 11.4, h: 8.9 },
    { str: "Description", x: 160.9, y: 308, w: 44.8, h: 8.9 },
    { str: "QTY", x: 318.7, y: 308, w: 18.4, h: 8.9 },
    { str: "Unit", x: 363.4, y: 307.5, w: 15.9, h: 8.9 },
    { str: "Unit Price", x: 409.3, y: 306.8, w: 38.8, h: 8.9 },
    { str: "Total", x: 511.7, y: 306.8, w: 18.9, h: 8.9 },
  ];

  const oneProductItems = [
    { str: "Mechanical splice sling 32 mm soft eye both end, QTY : 2 POTONG", x: 51, y: 330, w: 240, h: 8.8 },
    { str: "1", x: 33.2, y: 345, w: 5, h: 8.9 },
    { str: "Wire rope 32 mm", x: 60.9, y: 345, w: 100, h: 8.9 },
    { str: "10.00", x: 335, y: 345, w: 20, h: 8.6 },
    { str: "MTR", x: 365, y: 345, w: 17, h: 8.1 },
    { str: "100,000.00", x: 420, y: 345, w: 45, h: 8.9 },
    { str: "1.000.000,00", x: 516, y: 345, w: 52, h: 8.9 },
    { str: "Subtotal", x: 431, y: 360, w: 35, h: 8.8 },
    { str: "1.000.000,00", x: 518, y: 360, w: 51, h: 8.8 },
  ];

  const praInvoiceFooter = [
    { str: "Sales Employee", x: 29.2, y: 420, w: 66.6, h: 8.8 },
    { str: "JKT - Mia", x: 136.4, y: 420, w: 38.1, h: 8.9 },
    { str: "Pembayaran atas nama : PT. ANUGRAH SUKSES MARINE", x: 285.5, y: 421.6, w: 238.4, h: 10.6 },
    { str: "1. BCA - Acc No : 240-300-9075,", x: 285.5, y: 435.8, w: 129.8, h: 10.6 },
    { str: "Cabang : Cengkeh", x: 422.6, y: 435.8, w: 75.9, h: 10.6 },
    { str: "2. Mandiri - Acc No : 115-000-630-2915,", x: 285.5, y: 450, w: 159.2, h: 10.6 },
    { str: "Cabang : Kota", x: 451.9, y: 450, w: 58.6, h: 10.6 },
    { str: "Cek / Giro harus atas nama : PT. ANUGRAH SUKSES", x: 285.5, y: 464.2, w: 217.3, h: 10.6 },
    { str: "Signature", x: 29.2, y: 476.1, w: 36, h: 7.8 },
    { str: "MARINE", x: 285.5, y: 478.4, w: 34.1, h: 10.6 },
  ];

  test("stops at the footer even when the document has no Total row (Pra Invoice bank block at x=285.5)", () => {
    const parsed = parseSapQuotation([{ width: 612, height: 792, items: [...headerItems, ...oneProductItems, ...praInvoiceFooter] }]);
    expect(parsed.groups).toHaveLength(1);
    expect(parsed.footer).not.toBeNull();
    expect(toLineItems(parsed.groups)).toHaveLength(1);
  });

  test("ignores stray remarks after the last Subtotal and reads wider Total labels", () => {
    const parsed = parseSapQuotation([
      {
        width: 612,
        height: 792,
        items: [
          ...headerItems,
          ...oneProductItems,
          { str: "Catatan: barang diambil sendiri", x: 51, y: 375, w: 150, h: 8.8 },
          { str: "Total Before Discount", x: 372, y: 390, w: 94, h: 8.8 },
          { str: "1,000,000.00", x: 515, y: 390, w: 52, h: 8.8 },
          { str: "Grand Total", x: 418, y: 405, w: 48, h: 8.8 },
          { str: "1.000.000,00", x: 515, y: 405, w: 52, h: 8.8 },
          ...praInvoiceFooter,
        ],
      },
    ]);
    expect(parsed.groups).toHaveLength(1);
    expect(parsed.totals).toEqual([
      { label: "Total Before Discount", value: "1,000,000.00" },
      { label: "Grand Total", value: "1.000.000,00" },
    ]);
  });
});

describe.skipIf(!hasSamples)("SAP sample (samples/expected.json)", () => {
  let parsed: ParsedQuotation;
  let items: LineItem[];
  beforeAll(async () => {
    parsed = parseSapQuotation(await textPagesOf(await readBytes(SAP_SAMPLE)));
    items = toLineItems(parsed.groups);
  });

  test("finds all products with their subtotals", () => {
    expect(parsed.warnings).toEqual([]);
    expect(parsed.groups).toHaveLength(expected.groups);
    expect(parsed.groups[0]!.descriptionLines).toEqual(expected.firstDescriptionLines);
    expect(parsed.groups[0]!.components).toHaveLength(expected.firstComponents);
    expect(parsed.groups.at(-1)!.descriptionLines).toEqual(expected.lastDescriptionLines);
  });

  test("reads totals, header info and footer position", () => {
    expect(parsed.totals).toEqual(expected.totals);
    expect(parsed.quotationNo).toBe(expected.quotationNo);
    expect(parsed.customerName).toBe(expected.customerName);
    expect(parsed.headerClipBottom).toBeGreaterThan(expected.headerClipBottom[0]);
    expect(parsed.headerClipBottom).toBeLessThan(expected.headerClipBottom[1]);
    expect(parsed.footer?.page).toBe(expected.footerPage);
  });

  test("collapses each product into one line, like the target PDF", () => {
    const rows = items.map((i) => [i.no, formatUS(i.qty), i.unit, formatUS(i.unitPrice), formatID(i.total)]);
    expect(rows).toEqual(expected.rows);
    expect(items.flatMap((i) => i.warnings)).toEqual([]);
    const sum = items.reduce((s, i) => s + i.total, 0);
    expect(formatUS(sum)).toBe(expected.sum);
  });
});
