import catalogJSON from "../spec/catalog.json";
import consentJSON from "../spec/consent.json";
import limitsJSON from "../spec/limits.json";
import moneyJSON from "../spec/money.json";
import promptJSON from "../spec/prompt.json";
import toolsJSON from "../spec/tools.json";
import wordsJSON from "../spec/words.json";

export type Platform = "ios" | "web";
export type Gate = "always" | "accountData" | "inscriptions" | "webTools";
export type Chain = "main" | "test";

export interface CatalogMethod {
  /** The name code calls: `wallet.balance`. */
  name: string;
  /** A TypeScript-style declaration of its arguments and result, as the model reads it. */
  signature: string;
  /** One line on what it answers. */
  doc: string;
  /** Extra words a search should find it by. */
  keywords: string[];
  gate: Gate;
  /** Charged to the AI credit like a reply. */
  paid: boolean;
  /** Where it is bound and listed by search. */
  platforms: Platform[];
}

export interface Catalog {
  namespaces: string[];
  gates: Gate[];
  platforms: Platform[];
  methods: CatalogMethod[];
}

export interface JSONSchemaObject {
  type: "object";
  title: string;
  description: string;
  properties: Record<string, { type: "string" | "integer"; description: string }>;
  required: string[];
  additionalProperties: false;
}

export interface ToolSpec {
  name: string;
  description: string;
  parameters: JSONSchemaObject;
  needsApproval: boolean;
  gate: Gate;
  platforms: Platform[];
  slots?: Record<string, string>;
}

export const catalog = catalogJSON as unknown as Catalog;
export const tools = toolsJSON as unknown as { about: string; order: string[]; tools: ToolSpec[] };
export const prompt = promptJSON;
export const limits = limitsJSON;
export const consent = consentJSON;
export const words = wordsJSON;
export const money = moneyJSON;
