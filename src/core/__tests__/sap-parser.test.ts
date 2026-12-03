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
    expect(formatUS(item!.unitPrice)).toBe("130,000.00");
    expect(formatID(item!.total)).toBe("1.300.000,00");
    expect(item!.warnings).toEqual([]);
  });

  test("without any quantity text, a single row keeps its own QTY and Unit Price", () => {
    const [item] = toLineItems([
      {
        descriptionLines: ["Crosby Shackle G209, 1/2 (2 Ton)"],
        components: [
          { no: "1", description: "Crosby Shackle G209, 1/2 (2 Ton)", qtyText: "4.00", unit: "PCS", unitPriceText: "125,000.00", totalText: "500.000,00" },
        ],
        subtotalText: "500.000,00",
      },
    ]);
    expect([item!.qty, item!.unit, formatUS(item!.unitPrice)]).toEqual([400, "PCS", "125,000.00"]);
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
