import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Gate } from "../src";

export const root = new URL("..", import.meta.url).pathname;
export const readJSON = <T = any>(path: string): T => JSON.parse(readFileSync(`${root}/${path}`, "utf8"));
export const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

/** The gate sets the search vectors use. */
export const gateSets: Record<string, (gate: Gate) => boolean> = {
  allOn: () => true,
  sharingOff: (g) => g === "always" || g === "webTools",
  webOff: (g) => g !== "webTools",
  allOff: (g) => g === "always",
};
