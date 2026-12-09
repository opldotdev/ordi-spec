// Writes spec/vectors/search.web.json: the iOS vectors' queries run against the web catalog.
// iOS vectors come from the app's own code; the web ones from this package, and the Swift
// package's tests check it gives the same.
import { readFileSync, writeFileSync } from "node:fs";
import { searchCatalog, searchNames } from "../src";
import { gateSets } from "../test/helpers";

const root = new URL("..", import.meta.url).pathname;
const ios = JSON.parse(readFileSync(`${root}/spec/vectors/search.ios.json`, "utf8"));
const withNames = ios.map((v: any) => ({ platform: "ios", query: v.query, gates: v.gates, names: searchNames(v.text), text: v.text }));
writeFileSync(`${root}/spec/vectors/search.ios.json`, `${JSON.stringify(withNames, null, 2)}\n`);
const web = ios.map((v: any) => {
  const isOn = gateSets[v.gates]!;
  const text = searchCatalog(v.query, isOn, "web");
  return { platform: "web", query: v.query, gates: v.gates, names: searchNames(text), text };
});
writeFileSync(`${root}/spec/vectors/search.web.json`, `${JSON.stringify(web, null, 2)}\n`);
