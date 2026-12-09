import { describe, expect, test } from "bun:test";
import { catalog, methodsFor, searchCatalog, searchNames } from "../src";
import { gateSets, readJSON } from "./helpers";

for (const platform of ["ios", "web"] as const) {
  describe(`search (${platform})`, () => {
    const vectors = readJSON<any[]>(`spec/vectors/search.${platform}.json`);
    test("vectors are there", () => expect(vectors.length).toBeGreaterThan(50));
    test("every vector's text and ranking match", () => {
      for (const v of vectors) {
        const isOn = gateSets[v.gates];
        if (!isOn) throw new Error(`unknown gate set ${v.gates}`);
        const text = searchCatalog(v.query, isOn, platform);
        expect({ query: v.query, gates: v.gates, text }).toEqual({ query: v.query, gates: v.gates, text: v.text });
        expect(searchNames(text)).toEqual(v.names);
      }
    });
  });
}

test("web lists no app-only method", () => {
  const web = methodsFor("web").map((m) => m.name);
  for (const name of ["wallet.deposits", "wallet.diagnose", "wallet.unmigrated"]) {
    expect(web).not.toContain(name);
    expect(searchCatalog(name, () => true, "web")).not.toContain(`${name}(`);
  }
  expect(methodsFor("ios").length).toBe(catalog.methods.length);
});

test("a query of only a zero-width space lists every method, as Foundation trims it", () => {
  expect(searchCatalog("​", () => true, "ios")).toBe(searchCatalog("", () => true, "ios"));
});
