import { type CatalogMethod, type Gate, type Platform, catalog, limits } from "./data";
import { graphemes, prefix } from "./graphemes";
import { truncateText } from "./truncate";

/** The catalog methods bound and listed on `platform`, in catalog order. */
export function methodsFor(platform: Platform): CatalogMethod[] {
  return catalog.methods.filter((m) => m.platforms.includes(platform));
}

export function offNote(gate: Gate): string {
  return gate === "webTools" ? limits.search.webOffNote : limits.search.offNote;
}

// Swift's Character tests, on a grapheme's first scalar where Swift does the same.
const isLowercase = (c: string) => c !== c.toUpperCase() && c === c.toLowerCase();
const isUppercase = (c: string) => c !== c.toLowerCase() && c === c.toUpperCase();
const isNumber = (c: string) => /^\p{N}/u.test(c);
const isLetter = (c: string) => /^\p{Alphabetic}/u.test(c);
// Foundation's whitespacesAndNewlines also holds U+200B.
const trimAll = (t: string) => t.replace(/^[\p{White_Space}\u200B]+|[\p{White_Space}\u200B]+$/gu, "");
const trimSpaces = (t: string) => t.replace(/^[\t\p{Zs}]+|[\t\p{Zs}]+$/gu, "");

function normalized(text: string): string {
  let spaced = "";
  let previous: string | undefined;
  for (const c of graphemes(text)) {
    // camelCase splits into words, as Cloudflare's search does.
    if (previous !== undefined && (isLowercase(previous) || isNumber(previous)) && isUppercase(c)) spaced += " ";
    spaced += c;
    previous = c;
  }
  let out = "";
  for (const scalar of spaced) out += "_./:-".includes(scalar) ? " " : scalar;
  return trimSpaces(out.toLowerCase());
}

function tokenize(text: string): string[] {
  const tokens: string[] = [];
  let current = "";
  for (const c of graphemes(normalized(text))) {
    if (isLetter(c) || isNumber(c)) {
      current += c;
    } else if (current) {
      tokens.push(current);
      current = "";
    }
  }
  if (current) tokens.push(current);
  return tokens;
}

function scoreField(phrase: string, tokens: string[], field: string, weight: number): { score: number; matched: Set<string> } {
  const raw = normalized(field);
  const words = tokenize(field);
  let score = 0;
  const matched = new Set<string>();
  if (phrase) {
    if (raw === phrase) score += weight * 14;
    else if (raw.startsWith(phrase)) score += weight * 9;
    else if (raw.includes(phrase)) score += weight * 6;
  }
  for (const token of tokens) {
    if (words.includes(token)) {
      score += weight * 4;
      matched.add(token);
    } else if (words.some((w) => w.startsWith(token) || token.startsWith(w))) {
      score += weight * 2;
      matched.add(token);
    } else if (raw.includes(token)) {
      score += weight;
      matched.add(token);
    }
  }
  return { score, matched };
}

/**
 * `query` ranked against each method's name, keywords and doc (the app's CodeModeCatalog.search,
 * after `@cloudflare/codemode`'s search); an empty query lists every method by name. `isOn` says
 * whether a gate is open now, and a closed one is marked.
 */
export function searchCatalog(query: string, isOn: (gate: Gate) => boolean, platform: Platform): string {
  const methods = methodsFor(platform);
  const trimmed = trimAll(query);
  if (!trimmed) {
    const names = methods.map((m) => `${m.name}: ${m.doc}${isOn(m.gate) ? "" : offNote(m.gate)}`);
    return truncateText(names.join("\n"), limits.search.emptyQueryMaxChars);
  }
  const phrase = normalized(trimmed);
  const tokens = tokenize(trimmed);
  const w = limits.search.weights;
  const ranked: [CatalogMethod, number][] = [];
  for (const method of methods) {
    let score = 0;
    const matched = new Set<string>();
    for (const [field, weight] of [[method.name, w.name], [method.keywords.join(" "), w.keywords], [method.doc, w.doc]] as const) {
      const result = scoreField(phrase, tokens, field, weight);
      score += result.score;
      for (const m of result.matched) matched.add(m);
    }
    // At least half the query's words must match somewhere.
    if (score > 0 && matched.size * 2 >= tokens.length) ranked.push([method, score]);
  }
  ranked.sort((a, b) => (a[1] !== b[1] ? b[1] - a[1] : a[0].name < b[0].name ? -1 : a[0].name > b[0].name ? 1 : 0));
  const top = ranked.slice(0, limits.search.limit);
  if (top.length === 0) {
    return `Nothing matched "${prefix(trimmed, 80)}". Methods: ${methods.map((m) => m.name).join(", ")}`;
  }
  const entries = top.map(([m]) => `${m.signature}\n  // ${m.doc}${isOn(m.gate) ? "" : `\n  //${offNote(m.gate)}`}`);
  return truncateText(entries.join("\n"), limits.search.maxChars);
}

/** The ranked method names a search answer lists, read back from its text. */
export function searchNames(text: string): string[] {
  if (text.startsWith("Nothing matched")) return [];
  return text
    .split("\n")
    .filter((l) => !l.startsWith("  ") && /^[a-z]+\.[A-Za-z]+[(:]/.test(l))
    .map((l) => l.slice(0, l.search(/[(:]/)));
}
