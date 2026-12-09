import { type Chain, type Platform, prompt } from "./data";
import { PROMPT_TEMPLATE } from "./text";

export interface PromptOptions {
  platform: Platform;
  chain: Chain;
  /** The read paths a page may fetch (the inscription viewer's allow list). */
  allowedPaths: readonly string[];
  /** The hard inscription limit in bytes. */
  maxBytes: number;
  /** The size to aim under in bytes. */
  softLimitBytes: number;
  /** Code runs may read the account's inscriptions this turn. */
  inscriptionList: boolean;
  /** Code runs may read the account's own data and get_receive_address is registered ("Share balances and assets"). */
  walletReads: boolean;
  /** Code runs may use the gateway's web tools this turn. */
  webTools: boolean;
}

/** A template line as sent, or null when it reads a path the sandbox does not allow. */
function line(raw: string, allowed: ReadonlySet<string>): string | null {
  if (!raw.startsWith("@@")) return raw;
  const rest = raw.slice(2);
  const close = rest.indexOf("@@");
  if (close < 0) return raw;
  const needs = rest.slice(0, close).split("|").filter((p) => p.length > 0);
  if (!needs.some((p) => allowed.has(p))) return null;
  return rest.slice(close + 2);
}

/** The system prompt for one conversation (the app's OrdfsPrompt.system). */
export function renderPrompt(options: PromptOptions): string {
  const allowed = new Set(options.allowedPaths);
  const lines: string[] = [];
  for (const raw of PROMPT_TEMPLATE.split("\n")) {
    const kept = line(raw, allowed);
    if (kept === null) continue;
    // A dropped block leaves no double blank line behind.
    if (kept === "" && lines.length > 0 && lines[lines.length - 1] === "") continue;
    lines.push(kept);
  }
  let text = lines.join("\n");
  const s = prompt.slots;
  const words = prompt.platforms[options.platform];
  const values: Record<string, string> = {
    CHAIN: s.CHAIN[options.chain],
    MAX_BYTES: String(options.maxBytes),
    SOFT_BYTES: String(options.softLimitBytes),
    INSCRIPTION_LIST: options.inscriptionList ? s.INSCRIPTION_LIST.on : s.INSCRIPTION_LIST.off,
    WALLET_READS: options.walletReads ? s.WALLET_READS.on : s.WALLET_READS.off,
    RUN_REACH: options.webTools ? s.RUN_REACH.web : s.RUN_REACH.wallet,
    SURFACE: words.SURFACE,
    SETTINGS_PATH: words.SETTINGS_PATH,
    APPROVAL: words.APPROVAL,
  };
  for (const slot of prompt.slotOrder) {
    const value = values[slot];
    if (value === undefined) throw new Error(`prompt slot ${slot} has no value`);
    text = text.split(`{{${slot}}}`).join(value);
  }
  return text;
}

/** The prompt's pinned input, for the digest check. */
export function pinnedPrompt(platform: Platform): string {
  const input = prompt.pinned.input;
  return renderPrompt({
    platform,
    chain: input.chain as Chain,
    allowedPaths: input.paths,
    maxBytes: input.maxBytes,
    softLimitBytes: input.softLimitBytes,
    inscriptionList: input.inscriptionList,
    walletReads: input.walletReads,
    webTools: input.webTools,
  });
}
