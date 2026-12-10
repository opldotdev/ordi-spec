import { type Platform, catalog, limits } from "./data";
import { methodsFor } from "./search";
import { WORKER_TEMPLATE } from "./text";

/** The worker's bindings for `platform`: one frozen object per namespace, each method a bounded call. */
export function bindings(platform: Platform): string {
  const methods = methodsFor(platform);
  return catalog.namespaces
    .map((namespace) => {
      const p = `${namespace}.`;
      const entries = methods
        .filter((m) => m.name.startsWith(p))
        .map((m) => `${m.name.slice(p.length)}: (...args) => call("${m.name}", args)`);
      return `lock(globalThis, "${namespace}", Object.freeze({ ${entries.join(", ")} }));`;
    })
    .join("\n");
}

/** The Code Mode worker script for `platform`, with the limits and bindings filled in. */
export function workerScript(platform: Platform): string {
  const s = limits.sandbox;
  const values: Record<string, string> = {
    __ORDI_MAX_RESULT_BYTES__: String(s.maxResultBytes),
    __ORDI_MAX_DEPTH__: String(s.maxDepth),
    __ORDI_MAX_REQUEST_BYTES__: String(s.maxRequestBytes),
    __ORDI_MAX_IN_FLIGHT__: String(s.maxInFlight),
    __ORDI_MAX_LOG_LINES__: String(s.maxLogLines),
    __ORDI_MAX_LOG_LINE_CHARS__: String(s.maxLogLineChars),
    __ORDI_BINDINGS__: bindings(platform),
  };
  let text = WORKER_TEMPLATE;
  for (const [key, value] of Object.entries(values)) text = text.split(key).join(value);
  if (text.includes("__ORDI_")) throw new Error("worker script has an unfilled placeholder");
  return text;
}
