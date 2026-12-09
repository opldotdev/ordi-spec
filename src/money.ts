// Exact BSV price and conversions (the app's AgentPrice). No floating point: sats are BigInt,
// every other amount is an exact decimal carried as a string.
import { type Chain, money } from "./data";

/** An exact decimal: coefficient / 10^scale. */
interface Dec {
  n: bigint;
  scale: number;
}

const SATS_PER_BSV = 100_000_000n;
const INT64_MAX = 9_223_372_036_854_775_807n;

export type Unit = "sats" | "BSV" | "USD";

/** The BSV price as the wallet holds it. */
export interface Quote {
  /** US dollars per BSV, as a positive decimal string. */
  usdPerBsv: string;
  /** When the wallet fetched it, ISO 8601. */
  fetchedAt: string;
}

/** One amount in all three units. */
export interface Conversion {
  sats: bigint;
  /** Exact: sats / 100,000,000. */
  bsv: string;
  /** Exact; null without a rate (sats and BSV still convert). */
  usd: string | null;
  /** Given in dollars, and the sats are the nearest whole satoshi. */
  roundedToSat: boolean;
}

export type FailureKind = keyof typeof money.failures;

export class MoneyFailure extends Error {
  readonly kind: FailureKind;
  readonly text: string;
  constructor(kind: FailureKind, text = "") {
    super(money.failures[kind].split("{{TEXT}}").join(text));
    this.kind = kind;
    this.text = text;
  }
}

const trimSpaces = (t: string) => t.replace(/^[\t\p{Zs}]+|[\t\p{Zs}]+$/gu, "");

/** The unit the model names, in any case, with the common spellings of each; null if none. */
export function parseUnit(name: string): Unit | null {
  const key = trimSpaces(name).toLowerCase();
  for (const [unit, names] of Object.entries(money.units)) {
    if (names.includes(key)) return unit as Unit;
  }
  return null;
}

/** A plain decimal amount: digits, at most one point, nothing else. */
export function parseAmount(text: string): string {
  return format(parse(text));
}

function parse(text: string): Dec {
  const trimmed = trimSpaces(text);
  if (trimmed.startsWith("-")) throw new MoneyFailure("negative");
  const parts = trimmed.split(".");
  if (!trimmed || parts.length > 2 || !parts.every((p) => /^[0-9]*$/.test(p)) || !parts.some((p) => p.length > 0)) {
    throw new MoneyFailure("not a number", text);
  }
  const whole = parts[0] ?? "";
  const fraction = parts[1] ?? "";
  return normalize({ n: BigInt((whole + fraction) || "0"), scale: fraction.length });
}

function decimal(text: string): Dec {
  if (!/^[0-9]+(\.[0-9]+)?$/.test(text)) throw new Error(`not a decimal: ${text}`);
  return parse(text);
}

/** Drops trailing zeros. */
function normalize(d: Dec): Dec {
  let { n, scale } = d;
  while (scale > 0 && n % 10n === 0n) {
    n /= 10n;
    scale--;
  }
  return { n, scale };
}

const pow10 = (k: number) => 10n ** BigInt(k);

function mul(a: Dec, b: Dec): Dec {
  return normalize({ n: a.n * b.n, scale: a.scale + b.scale });
}

/** A non-negative rational num/den rounded half away from zero to a whole number. */
function roundHalfUp(num: bigint, den: bigint): bigint {
  const q = num / den;
  return (num % den) * 2n >= den ? q + 1n : q;
}

/** `d` rounded half away from zero to `places`. */
function round(d: Dec, places: number): Dec {
  if (d.scale <= places) return d;
  return { n: roundHalfUp(d.n, pow10(d.scale - places)), scale: places };
}

function isWhole(d: Dec): boolean {
  return normalize(d).scale === 0;
}

/** Plain decimal text, no exponent, no trailing zeros. */
function format(d: Dec): string {
  const { n, scale } = normalize(d);
  const sign = n < 0n ? "-" : "";
  const magnitude = n < 0n ? -n : n;
  if (scale === 0) return sign + magnitude.toString();
  const digits = magnitude.toString().padStart(scale + 1, "0");
  return `${sign}${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
}

const group = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** Digits of `d` at exactly `places` fraction digits (after rounding), grouped. */
function fixed(d: Dec, minPlaces: number, maxPlaces: number): string {
  let r = round(d, maxPlaces);
  if (r.scale < maxPlaces) r = { n: r.n * pow10(maxPlaces - r.scale), scale: maxPlaces };
  const digits = r.n.toString().padStart(maxPlaces + 1, "0");
  const whole = maxPlaces === 0 ? digits : digits.slice(0, -maxPlaces);
  let fraction = maxPlaces === 0 ? "" : digits.slice(-maxPlaces);
  while (fraction.length > minPlaces && fraction.endsWith("0")) fraction = fraction.slice(0, -1);
  return group(whole) + (fraction ? `.${fraction}` : "");
}

function toSats(d: Dec, text: string): bigint {
  if (d.n > INT64_MAX * pow10(d.scale)) throw new MoneyFailure("too large", text);
  return d.n / pow10(d.scale);
}

const bsvOf = (sats: bigint): Dec => normalize({ n: sats, scale: 8 });

/** Dollars `sats` are worth at `usdPerBsv`, exactly. */
export function satsToUsd(sats: bigint, usdPerBsv: string): string {
  return format(mul(bsvOf(sats), decimal(usdPerBsv)));
}

/** BSV in `sats`, exactly. */
export function satsToBsv(sats: bigint): string {
  return format(bsvOf(sats));
}

/**
 * The amount `text`, given in `unit`, in all three units. Dollars need a quote; sats and BSV
 * convert without one and then carry no dollar figure.
 */
export function convert(text: string, unit: Unit, usdPerBsv: string | null): Conversion {
  const amount = parse(text);
  switch (unit) {
    case "sats": {
      if (!isWhole(amount)) throw new MoneyFailure("sats not whole", text);
      const sats = toSats(amount, text);
      return { sats, bsv: satsToBsv(sats), usd: usdPerBsv === null ? null : satsToUsd(sats, usdPerBsv), roundedToSat: false };
    }
    case "BSV": {
      const raw = mul(amount, { n: SATS_PER_BSV, scale: 0 });
      if (!isWhole(raw)) throw new MoneyFailure("more than 8 BSV decimals", text);
      const sats = toSats(raw, text);
      return { sats, bsv: satsToBsv(sats), usd: usdPerBsv === null ? null : satsToUsd(sats, usdPerBsv), roundedToSat: false };
    }
    case "USD": {
      if (usdPerBsv === null) throw new MoneyFailure("price unavailable");
      const rate = decimal(usdPerBsv);
      // amount / rate * 10^8 = (a.n * 10^rate.scale * 10^8) / (rate.n * 10^a.scale)
      const num = amount.n * pow10(rate.scale) * SATS_PER_BSV;
      const den = rate.n * pow10(amount.scale);
      const whole = roundHalfUp(num, den);
      const sats = toSats({ n: whole, scale: 0 }, text);
      return { sats, bsv: satsToBsv(sats), usd: format(amount), roundedToSat: whole * den !== num };
    }
  }
}

/** Dollars to 2 places, with thousands separators: `$1,234.57`. */
export function displayUsd(usd: string): string {
  return `$${fixed(decimal(usd), 2, 2)}`;
}

/** BSV to at most 8 places, trailing zeros dropped: `0.5`, `0.00000001`. */
export function displayBsv(bsv: string): string {
  return fixed(decimal(bsv), 0, 8);
}

/** Whole sats with thousands separators. */
export function displaySats(sats: bigint): string {
  return group(sats.toString());
}

/** `2025-12-09T17:00:00Z`. */
export function iso(date: Date): string {
  return `${date.toISOString().slice(0, 19)}Z`;
}

/** How long ago `then` was, in words. */
export function age(then: Date, now: Date): string {
  const seconds = Math.max(0, Math.trunc((now.getTime() - then.getTime()) / 1000));
  if (seconds < 90) return "just now";
  if (seconds < 90 * 60) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 48 * 3600) return `${Math.floor(seconds / 3600)} h ago`;
  return `${Math.floor(seconds / 86_400)} days ago`;
}

/** Older than the wallet's own freshness window. */
export function isStale(quote: Quote, now: Date): boolean {
  return now.getTime() - new Date(quote.fetchedAt).getTime() > money.staleAfterSeconds * 1000;
}

const fill = (template: string, values: Record<string, string>) =>
  Object.entries(values).reduce((text, [k, v]) => text.split(`{{${k}}}`).join(v), template);

/** The price line that goes with every message to the model. */
export function contextLine(quote: Quote | null, chain: Chain, now: Date): string {
  const c = money.contextLine;
  let line: string;
  if (quote) {
    const fetched = new Date(quote.fetchedAt);
    line = fill(c.withPrice, { USD: displayUsd(quote.usdPerBsv), EXACT: format(decimal(quote.usdPerBsv)), FETCHED: iso(fetched), AGE: age(fetched, now) });
    if (isStale(quote, now)) line += c.stale;
    line += c.useTool;
  } else {
    line = c.unavailable;
  }
  if (chain === "test") line += c.testnet;
  return line;
}

/** The user's message as sent to the model: their words, then the price line. */
export function withContext(text: string, quote: Quote | null, chain: Chain, now: Date): string {
  return `${text}\n\n${contextLine(quote, chain, now)}`;
}

/** What `bsv_price` answers. Refusals are answered in words, starting "Not converted: ". */
export function priceAnswer(amount: string | null, unitName: string | null, quote: Quote | null, now: Date): string {
  const a = money.toolAnswer;
  try {
    let conversion: Conversion | null = null;
    let unit: Unit | null = null;
    if (amount === null && unitName === null) {
      if (!quote) throw new MoneyFailure("price unavailable");
    } else {
      if (amount === null) throw new MoneyFailure("not a number", "");
      if (unitName === null) throw new MoneyFailure("unknown unit", "");
      unit = parseUnit(unitName);
      if (!unit) throw new MoneyFailure("unknown unit", unitName);
      conversion = convert(amount, unit, quote?.usdPerBsv ?? null);
    }
    const lines: string[] = [];
    if (quote) {
      const fetched = new Date(quote.fetchedAt);
      lines.push(fill(a.price, { USD: displayUsd(quote.usdPerBsv), EXACT: format(decimal(quote.usdPerBsv)), FETCHED: iso(fetched), AGE: age(fetched, now), STALE: isStale(quote, now) ? a.staleSuffix : "" }));
    } else {
      lines.push(a.unavailable);
    }
    if (conversion && unit) {
      lines.push(fill(a.amountHeader, { UNIT: unit }));
      lines.push(fill(a.sats, { SATS: displaySats(conversion.sats) }) + (conversion.roundedToSat ? a.roundedNote : ""));
      lines.push(fill(a.bsv, { BSV: displayBsv(conversion.bsv), BSV_EXACT: conversion.bsv }));
      lines.push(conversion.usd === null ? a.usdUnavailable : fill(a.usd, { USD: displayUsd(conversion.usd), USD_EXACT: conversion.usd }));
    }
    return lines.join("\n");
  } catch (error) {
    if (error instanceof MoneyFailure) return a.refusedPrefix + error.message;
    throw error;
  }
}
