import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { textModule } from "../scripts/gen";
import { root } from "./helpers";

test("src/text.ts is generated from the current spec files (run `bun run gen`)", () => {
  expect(readFileSync(`${root}/src/text.ts`, "utf8")).toBe(textModule(root));
});
