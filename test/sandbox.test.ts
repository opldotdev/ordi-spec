import { describe, expect, test } from "bun:test";
import { bindings, limits, methodsFor, workerScript } from "../src";
import { readJSON, sha256 } from "./helpers";

const pinned = readJSON("spec/sandbox/worker.json");

/** Runs `code` in the worker for `platform`, answering each method call with `answer`. */
async function run(code: string, answer: (method: string, args: unknown[]) => unknown, platform: "ios" | "web" = "web"): Promise<string> {
  const url = URL.createObjectURL(new Blob([workerScript(platform)], { type: "text/javascript" }));
  const worker = new Worker(url);
  try {
    return await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("worker timed out")), 5000);
      worker.onmessage = ({ data }) => {
        if (typeof data !== "string") return reject(new Error("non-string packet"));
        if (data[0] === "Q") {
          const { id, method, args } = JSON.parse(data.slice(1));
          worker.postMessage({ id, answer: JSON.stringify(answer(method, args)), error: null });
        } else {
          clearTimeout(timer);
          resolve(data);
        }
      };
      worker.postMessage(code);
    });
  } finally {
    worker.terminate();
    URL.revokeObjectURL(url);
  }
}

describe("sandbox worker", () => {
  test("the iOS script is the app's, byte for byte", () => {
    expect(sha256(workerScript("ios"))).toBe(pinned.digests.ios);
  });

  test("the web script matches its pinned digest", () => {
    expect(sha256(workerScript("web"))).toBe(pinned.digests.web);
  });

  test("every placeholder is documented and filled", () => {
    for (const p of Object.keys(pinned.placeholders)) expect(workerScript("web")).not.toContain(p);
  });

  test("bindings bind exactly the platform's methods", () => {
    for (const platform of ["ios", "web"] as const) {
      const b = bindings(platform);
      for (const m of methodsFor(platform)) expect(b).toContain(`call("${m.name}", args)`);
      expect((b.match(/call\("/g) ?? []).length).toBe(methodsFor(platform).length);
    }
    expect(bindings("web")).not.toContain("wallet.diagnose");
  });

  test("code calls the wallet and returns only what it returns", async () => {
    const packet = await run("async () => { const b = await wallet.balance(); console.log('read', b.sats); return { sats: b.sats + 1 }; }", (method) => {
      expect(method).toBe("wallet.balance");
      return { sats: 41, current: true };
    });
    expect(packet).toBe('R{"result":{"sats":42},"logs":["read 41"]}');
  });

  test("the worker has no network and no storage", async () => {
    for (const name of ["fetch", "XMLHttpRequest", "WebSocket", "indexedDB", "importScripts", "navigator", "postMessage"]) {
      const packet = await run(`async () => typeof ${name}`, () => null);
      expect(packet).toBe('R{"result":"undefined","logs":[]}');
    }
  });

  test("many calls at once all run, a few at a time", async () => {
    let calls = 0;
    const packet = await run(`async () => (await Promise.all(Array.from({ length: 100 }, () => chain.height()))).length`, () => { calls++; return { height: 1 }; });
    expect(packet).toBe('R{"result":100,"logs":[]}');
    expect(calls).toBe(100);
  });

  test("a run makes as many calls as it needs", async () => {
    let calls = 0;
    const packet = await run(`async () => { for (let i = 0; i < 40; i++) await chain.height(); return "done"; }`, () => { calls++; return { height: 1 }; });
    expect(packet).toBe('R{"result":"done","logs":[]}');
    expect(calls).toBe(40);
  });

  test("an app-only method is not bound on the web", async () => {
    const packet = await run("async () => typeof wallet.diagnose", () => null);
    expect(packet).toBe('R{"result":"undefined","logs":[]}');
  });
});
