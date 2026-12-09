import { describe, expect, test } from "bun:test";
import { MoneyFailure, contextLine, convert, displayBsv, displaySats, displayUsd, parseUnit, priceAnswer } from "../src";
import { readJSON } from "./helpers";

const vectors = readJSON("spec/vectors/money.json");

describe("money", () => {
  test("conversions match the app", () => {
    expect(vectors.conversions.length).toBeGreaterThan(200);
    for (const v of vectors.conversions) {
      const unit = parseUnit(v.unit);
      if (!unit) {
        expect(v.error).toBe("unknown unit");
        continue;
      }
      let got: unknown;
      try {
        const c = convert(v.amount, unit, v.usdPerBsv);
        got = {
          result: {
            sats: c.sats.toString(), bsv: c.bsv, usd: c.usd, roundedToSat: c.roundedToSat,
            displaySats: displaySats(c.sats), displayBsv: displayBsv(c.bsv), displayUsd: c.usd === null ? null : displayUsd(c.usd),
          },
        };
      } catch (error) {
        if (!(error instanceof MoneyFailure)) throw error;
        got = { error: error.kind, message: error.message };
      }
      const want = v.result ? { result: v.result } : { error: v.error, message: v.message };
      expect({ case: [v.amount, v.unit, v.usdPerBsv], ...(got as object) }).toEqual({ case: [v.amount, v.unit, v.usdPerBsv], ...want });
    }
  });

  test("context lines match the app", () => {
    for (const v of vectors.contextLines) {
      const quote = v.usdPerBsv === null ? null : { usdPerBsv: v.usdPerBsv, fetchedAt: v.fetchedAt };
      expect(contextLine(quote, v.chain, new Date(v.now))).toBe(v.line);
    }
  });

  test("bsv_price answers match the app", () => {
    for (const v of vectors.answers) {
      const quote = v.usdPerBsv === null ? null : { usdPerBsv: v.usdPerBsv, fetchedAt: v.fetchedAt };
      expect(priceAnswer(v.amount, v.unit, quote, new Date(v.now))).toBe(v.text);
    }
  });

  test("no floating point: amounts past 2^53 stay exact", () => {
    expect(convert("9007199254740993", "sats", "52.31").sats).toBe(9007199254740993n);
  });
});

test("exact helpers keep the sign of a negative amount", async () => {
  const { satsToBsv, satsToUsd } = await import("../src");
  expect(satsToBsv(-1n)).toBe("-0.00000001");
  expect(satsToUsd(-1n, "50")).toBe("-0.0000005");
});
