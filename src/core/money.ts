/**
 * Money and quantity helpers.
 *
 * Amounts are kept as integer hundredths ("cents") so sums and divisions
 * never pick up floating-point noise. SAP prints numbers in two styles on
 * the same page: Unit Price as "50,000.00" (comma thousands) and Total as
 * "1.250.000,00" (dot thousands). parseAmount reads both.
 */

/** Parse "50,000.00", "1.250.000,00", "12.60" or "1000" into hundredths. */
export function parseAmount(text: string): number | null {
  const clean = text.replace(/\s/g, "");
  if (!/^-?[\d.,]+$/.test(clean)) return null;

  const negative = clean.startsWith("-");
  const body = negative ? clean.slice(1) : clean;
  const lastSep = Math.max(body.lastIndexOf("."), body.lastIndexOf(","));

  let whole = body;
  let fraction = "";
  // A separator followed by 1-2 digits at the very end is the decimal mark;
  // anything else (e.g. "1.000") is a thousands separator.
  if (lastSep >= 0 && /^\d{1,2}$/.test(body.slice(lastSep + 1))) {
    whole = body.slice(0, lastSep);
    fraction = body.slice(lastSep + 1);
  }
  const digits = whole.replace(/[.,]/g, "");
  if (digits === "" && fraction === "") return null;

  const value = Number(digits || "0") * 100 + Number(fraction.padEnd(2, "0") || "0");
  return negative ? -value : value;
}

function group(intPart: string, sep: string): string {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}

function split(hundredths: number): { sign: string; int: string; dec: string } {
  const sign = hundredths < 0 ? "-" : "";
  const abs = Math.abs(Math.round(hundredths));
  return {
    sign,
    int: String(Math.floor(abs / 100)),
    dec: String(abs % 100).padStart(2, "0"),
  };
}

/** 5000000 -> "50,000.00" (the style SAP uses for Unit Price and QTY). */
export function formatUS(hundredths: number): string {
  const { sign, int, dec } = split(hundredths);
  return `${sign}${group(int, ",")}.${dec}`;
}

/** 125000000 -> "1.250.000,00" (the style SAP uses for the Total column). */
export function formatID(hundredths: number): string {
  const { sign, int, dec } = split(hundredths);
  return `${sign}${group(int, ".")},${dec}`;
}

/** Quantities without trailing zeros: 400 -> "4", 1250 -> "12.5", 120000 -> "1,200". */
export function formatQty(hundredths: number): string {
  const { sign, int, dec } = split(hundredths);
  const fraction = dec.replace(/0+$/, "");
  return `${sign}${group(int, ",")}${fraction ? `.${fraction}` : ""}`;
}
