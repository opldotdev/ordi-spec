import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { catalog, consent, limits, money, prompt, tools, words } from "../src";
import { readJSON, root } from "./helpers";

const gates = ["always", "accountData", "inscriptions", "webTools"];
const platforms = ["ios", "web"];

describe("spec files", () => {
  test("every JSON file parses", () => {
    const walk = (dir: string): string[] =>
      readdirSync(`${root}/${dir}`, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : e.name.endsWith(".json") ? [`${dir}/${e.name}`] : []));
    const files = walk("spec");
    expect(files.length).toBeGreaterThanOrEqual(12);
    for (const f of files) expect(() => readJSON(f)).not.toThrow();
  });

  test("catalog: unique names in known namespaces, valid gates and platforms", () => {
    expect(catalog.gates).toEqual(gates as typeof catalog.gates);
    const names = catalog.methods.map((m) => m.name);
    expect(new Set(names).size).toBe(names.length);
    for (const m of catalog.methods) {
      expect(catalog.namespaces).toContain(m.name.split(".")[0]!);
      expect(m.name.split(".").length).toBe(2);
      expect(gates).toContain(m.gate);
      expect(m.platforms.length).toBeGreaterThan(0);
      for (const p of m.platforms) expect(platforms).toContain(p);
      expect(m.signature.startsWith(`${m.name}(`)).toBe(true);
      expect(m.doc.length).toBeGreaterThan(10);
      expect(m.keywords.length).toBeGreaterThan(0);
      expect(typeof m.paid).toBe("boolean");
      if (m.paid) expect(m.gate).toBe("webTools");
    }
    expect(catalog.methods.filter((m) => m.paid).map((m) => m.name).sort()).toEqual(["tools.call", "web.read", "web.search"]);
  });

  test("tools: JSON Schema objects whose required names are properties", () => {
    expect(tools.order).toEqual(tools.tools.map((t) => t.name));
    for (const t of tools.tools) {
      const p = t.parameters;
      expect(p.type).toBe("object");
      expect(p.additionalProperties).toBe(false);
      expect(typeof p.title).toBe("string");
      for (const r of p.required) expect(Object.keys(p.properties)).toContain(r);
      for (const prop of Object.values(p.properties)) {
        expect(["string", "integer"]).toContain(prop.type);
        expect(prop.description.length).toBeGreaterThan(0);
      }
      expect(gates).toContain(t.gate);
      for (const pl of t.platforms) expect(platforms).toContain(pl);
      for (const slot of t.description.matchAll(/\{\{([A-Z_]+)\}\}/g)) expect(Object.keys(t.slots ?? {})).toContain(slot[1]!);
    }
    const approval = tools.tools.filter((t) => t.needsApproval).map((t) => t.name).sort();
    expect(approval).toEqual(["inscribe_draft", "send_bsv", "send_ordinal", "send_token"]);
  });

  test("the prompt names every direct tool it relies on", () => {
    const text = prompt.slots.RUN_REACH.wallet;
    expect(text).toContain("wallet_run");
  });

  test("limits are positive numbers", () => {
    for (const [key, value] of Object.entries(limits.sandbox)) if (typeof value === "number") expect(value, key).toBeGreaterThan(0);
    expect(limits.truncate.marker).toBe("--- TRUNCATED ---");
  });

  test("consent: the default monthly limit is 10,000,000 sats and one of the presets", () => {
    expect(consent.limit.defaultSats).toBe(10_000_000);
    expect(consent.limit.presetsSats).toContain(consent.limit.defaultSats);
    expect(consent.enable.web.gateway).toHaveLength(3);
    expect(consent.enable.web.limitSentence).toContain("{{LIMIT}}");
    expect(typeof consent.consentVersion).toBe("number");
  });

  test("words: a running title for every direct tool and at most four short starters", () => {
    for (const t of tools.tools) expect(Object.keys(words.steps.running)).toContain(t.name);
    for (const m of catalog.methods) expect(Object.keys(words.steps.codeRunWords)).toContain(m.name);
    const starters = words.empty.starters.list;
    for (const s of starters) expect(s.text.length).toBeLessThanOrEqual(80);
    for (const reads of [true, false]) for (const web of [true, false]) {
      const kept = starters.filter((s) => s.when === "always" || (s.when === "walletReads" && reads) || (s.when === "!walletReads" && !reads) || (s.when === "webTools" && web));
      expect(kept.length).toBeLessThanOrEqual(4);
    }
  });

  test("money: every failure has its words", () => {
    const vectors = readJSON("spec/vectors/money.json");
    for (const v of vectors.conversions) if (v.error) expect(Object.keys(money.failures)).toContain(v.error);
    expect(money.satsPerBsv).toBe("100000000");
  });
});
