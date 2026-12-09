import { describe, expect, test } from "bun:test";
import { type Chain, PROMPT_TEMPLATE, pinnedPrompt, prompt, renderPrompt } from "../src";
import { readJSON, sha256 } from "./helpers";

describe("prompt", () => {
  test("the iOS rendering matches the app's pinned v7 digest", () => {
    expect(prompt.version).toBe("v7");
    expect(sha256(pinnedPrompt("ios"))).toBe(prompt.pinned.digests.ios);
  });

  test("the web rendering matches its pinned digest", () => {
    expect(sha256(pinnedPrompt("web"))).toBe(prompt.pinned.digests.web);
  });

  test("every iOS combination matches the app's own rendering", () => {
    const vectors = readJSON<any[]>("spec/vectors/prompt.ios.json");
    expect(vectors.length).toBe(64);
    for (const v of vectors) {
      const text = renderPrompt({
        platform: "ios", chain: v.chain as Chain, allowedPaths: v.paths, maxBytes: 900000, softLimitBytes: 100000,
        inscriptionList: v.inscriptionList, walletReads: v.walletReads, webTools: v.webTools,
      });
      expect(sha256(text)).toBe(v.sha256);
    }
  });

  test("every slot is filled and every tag stripped on both platforms", () => {
    for (const platform of ["ios", "web"] as const) {
      for (const flags of [0, 1, 2, 3, 4, 5, 6, 7]) {
        const text = renderPrompt({
          platform, chain: "main", allowedPaths: prompt.readPaths, maxBytes: 900000, softLimitBytes: 100000,
          inscriptionList: !!(flags & 1), walletReads: !!(flags & 2), webTools: !!(flags & 4),
        });
        expect(text).not.toContain("{{");
        expect(text).not.toContain("@@");
        expect(text).not.toContain("\n\n\n");
      }
    }
  });

  test("the template uses exactly the declared slots", () => {
    const used = new Set([...PROMPT_TEMPLATE.matchAll(/\{\{([A-Z_]+)\}\}/g)].map((m) => m[1]));
    for (const value of Object.values(prompt.slots.WALLET_READS)) for (const m of value.matchAll(/\{\{([A-Z_]+)\}\}/g)) used.add(m[1]);
    expect([...used].sort()).toEqual([...prompt.slotOrder].sort());
  });

  test("the web text names no iPhone-only step", () => {
    const text = pinnedPrompt("web");
    for (const word of ["Face ID", "passcode", "the app", "Settings > AI Agent"]) expect(text).not.toContain(word);
  });
});
