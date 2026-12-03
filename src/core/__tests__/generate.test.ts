import { beforeAll, describe, expect, test } from "bun:test";
import { formatItemRanges } from "../generate-pdf";
import { createMatcher } from "../matcher";
import { stripTextOutsideBand } from "../pdf-band";
import { analyzeQuotation, outputFileName, planPictures, renderQuotation } from "../process";
import { PICTURE_SAMPLE, SAP_SAMPLE, expected, hasSamples, readBytes, textPagesOf } from "./helpers";

test("item ranges read like the target PDF", () => {
  expect(formatItemRanges([1, 2, 3, 4, 5])).toBe("1 - 5");
  expect(formatItemRanges([7, 1, 2, 3])).toBe("1 - 3, 7");
  expect(formatItemRanges([4])).toBe("4");
});

describe("matcher", () => {
  const library = [
    { id: 1, label: "Mechanical splice sling soft eye", keywords: ["Mechanical splice sling with soft eye on both end"] },
    { id: 2, label: "Mechanical splice sling thimble", keywords: ["Mechanical splice sling with thimble both end"] },
    { id: 3, label: "Thimble / polos", keywords: ["Mechanical splice sling with thimble eye at one end and tappered / plain (seizing) at the other end"] },
    { id: 4, label: "Chain sling 2 kaki", keywords: ["Chain sling double legs with sling hook"] },
    { id: 5, label: "Solid thimble", keywords: ["Mechanical splice sling with solid thimble eye both end"] },
  ];
  const match = createMatcher(library);
  const id = (text: string) => match(text)?.pictureId ?? null;

  test("thimble both end gets the thimble picture, in every common wording", () => {
    for (const text of [
      "Mechanical splice sling 6X36 (WS) IWRC Galv 18 mm with thimble both end, Length 3 Meter Qty 2 Potong",
      "Mechanical splice sling 6X36 IWRC 22 mm with thimble eye on both end WLL 5 ton",
      "MECHANICAL SPLICE SLING 16MM THIMBLE BOTH ENDS",
      "Mechanical splice sling 18 mm thimble kedua sisi x 4 potong",
      "Mechanical splice sling 20 mm with hard eye both end",
    ]) {
      expect({ text, id: id(text) }).toEqual({ text, id: 2 });
    }
  });

  test("soft eye stays soft eye", () => {
    expect(id("Mechanical splice sling 6X36 IWRC Galv 20 mm with soft eye 40 cm on both end, WLL 5 ton")).toBe(1);
  });

  test("a thimble sling never gets the soft-eye picture", () => {
    const softOnly = createMatcher([library[0]!]);
    expect(softOnly("Mechanical splice sling 18 mm with thimble both end")).toBeNull();
  });

  test("mixed ends, Indonesian shorthand, solid thimble, chain legs", () => {
    expect(id("Mechanical splice sling 16 mm 1 sisi thimble, 1 sisi polos")).toBe(3);
    expect(id("Mechanical splice sling 24 mm solid thimble both end")).toBe(5);
    expect(id("Rantai chain sling kaki 2 sling hook")).toBe(4);
    expect(id("Chain sling single leg with sling hook")).toBeNull();
    expect(id("Crosby Shackle G209, 1/2 (2 Ton)")).toBeNull();
  });

  test("thimble heavy duty shares the normal thimble picture, shown once for both items", () => {
    const thimbleOnly = [library[1]!];
    const m = createMatcher(thimbleOnly);
    const descriptions = [
      "Mechanical splice sling 18 mm with thimble both end, Length 3 Meter Qty 2 Potong",
      "Mechanical splice sling with thimble heavy duty 3/4 mm both end x 4 potong",
      "MECHANICAL SPLICE SLING THIMBLE HEAVY DUTY 7/8 MM BOTH ENDS",
    ];
    const matches = descriptions.map((d) => m(d));
    expect(matches.map((r) => r?.pictureId)).toEqual([2, 2, 2]);
    const items = descriptions.map((description, i) => ({ no: i + 1, description }) as never);
    expect(planPictures(items, matches, thimbleOnly)).toEqual([
      { pictureId: 2, label: "Mechanical splice sling thimble", itemNumbers: [1, 2, 3] },
    ]);
  });

  test("keyword words in order still match with a size in between, and the most specific keyword wins", () => {
    const m = createMatcher([
      ...library,
      { id: 6, label: "Thimble heavy duty", keywords: ["mechanical splice sling with thimble heavy duty both end"] },
    ]);
    const pid = (text: string) => m(text)?.pictureId ?? null;
    expect(pid("Mechanical splice sling with thimble heavy duty 3/4 mm both end")).toBe(6);
    expect(pid("Mechanical splice sling 6X36 IWRC Galv 3/4 mm with thimble heavy duty, both ends, Length 4 Meter Qty 2 Potong")).toBe(6);
    expect(pid("MECHANICAL SPLICE SLING THIMBLE HEAVY DUTY 3/4 MM BOTH END")).toBe(6);
    // A one-letter typo in a long word is forgiven.
    expect(pid("Mechanical spice sling with thimble heavy duty 3/4 mm both end")).toBe(6);
    // Without "heavy duty" it is the normal thimble picture.
    expect(pid("Mechanical splice sling 3/4 mm with thimble both end")).toBe(2);
    // Words out of order are not a keyword match.
    expect(m("heavy duty thimble both end mechanical splice sling")?.how).not.toBe("keyword");
  });

  test("the picture's name alone is enough, with many words in between", () => {
    const m = createMatcher([{ id: 7, label: "Mechanical splice sling with thimble both end", keywords: [] }]);
    expect(m("Mechanical splice sling 6X36 (WS) IWRC Galv 3/4 mm with thimble heavy duty, both end, Length 4 Meter Qty 2 Potong")?.pictureId).toBe(7);
    expect(m("Mechanical splice sling 18 mm with soft eye both end")).toBeNull();
  });

  test("a short keyword does not override the end type", () => {
    const m = createMatcher([
      { id: 1, label: "Soft eye", keywords: ["Mechanical splice sling", "Mechanical splice sling with soft eye on both end"] },
      { id: 9, label: "Shackle", keywords: ["Crosby Shackle G209"] },
    ]);
    expect(m("Mechanical splice sling 18 mm with soft eye both end")?.pictureId).toBe(1);
    expect(m("Mechanical splice sling 18 mm with thimble both end")).toBeNull();
    expect(m("Crosby Shackle G209, 1/2 (2 Ton)")?.pictureId).toBe(9);
  });
});

test("stripTextOutsideBand removes only text outside the band", () => {
  // Page 100 high; one line at 20 from the top, one at 70 from the top.
  const content = "BT /F1 9 Tf 1 0 0 1 10 80 Tm (keep me) Tj 0 -50 Td [(drop)-20(me)] TJ ET 0 0 m 10 10 l S";
  const out = stripTextOutsideBand(content, 100, 0, 40);
  expect(out).toContain("(keep me) Tj");
  expect(out).not.toContain("drop");
  expect(out).toContain("0 0 m 10 10 l S");
});

describe.skipIf(!hasSamples)("generated PDF for the sample quotation", () => {
  let text = "";
  let pageCount = 0;
  let fileName = "";
  beforeAll(async () => {
    const source = await readBytes(SAP_SAMPLE);
    const library = [{ id: 1, label: "Mechanical splice sling", keywords: ["Mechanical splice sling with soft eye on both end"] }];
    const analysis = analyzeQuotation(await textPagesOf(source), library);
    expect(analysis.plan).toEqual([{ pictureId: 1, label: "Mechanical splice sling", itemNumbers: expected.pictureItems }]);
    expect(analysis.warnings).toEqual([]);
    const pdf = await renderQuotation(source, analysis, async () => ({ bytes: await readBytes(PICTURE_SAMPLE), mimeType: "image/png" }));
    const pages = await textPagesOf(pdf);
    pageCount = pages.length;
    text = pages.flatMap((p) => p.items.map((i) => i.str)).join(" ");
    fileName = outputFileName(analysis.parsed);
  });

  test("has the same number of pages as the target", () => {
    expect(pageCount).toBe(expected.pages);
  });

  test("shows the new lines, totals, caption and footer", () => {
    for (const s of expected.mustContain) expect(text).toContain(s);
  });

  test("does not leak SAP's material rows or internal notes, not even as hidden text", () => {
    for (const s of expected.mustNotContain) expect(text).not.toContain(s);
  });

  test("file name follows the team's SQ_ convention", () => {
    expect(fileName).toBe(expected.fileName);
  });
});
