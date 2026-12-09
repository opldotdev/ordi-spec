import { type Gate, type Platform, type ToolSpec, tools } from "./data";
import { methodsFor } from "./search";

/**
 * The direct tools for a turn on `platform`, in registration order, with slots filled.
 * `isOn` decides gated tools (get_receive_address needs accountData).
 */
export function toolsFor(platform: Platform, isOn: (gate: Gate) => boolean): ToolSpec[] {
  return tools.tools
    .filter((t) => t.platforms.includes(platform) && isOn(t.gate))
    .map((t) => ({ ...t, description: toolDescription(t, platform) }));
}

export function toolDescription(tool: ToolSpec, platform: Platform): string {
  const values: Record<string, string> = {
    METHODS: methodsFor(platform)
      .map((m) => m.name)
      .join(", "),
  };
  let text = tool.description;
  for (const slot of Object.keys(tool.slots ?? {})) {
    const value = values[slot];
    if (value === undefined) throw new Error(`tool ${tool.name} slot ${slot} has no value`);
    text = text.split(`{{${slot}}}`).join(value);
  }
  return text;
}
