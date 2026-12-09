import { limits } from "./data";
import { count, prefix } from "./graphemes";

/** Plain text cut to `maxChars` characters, with a note saying how much was left out (CodeModeTruncate.text). */
export function truncateText(text: string, maxChars: number = limits.truncate.maxChars): string {
  const n = count(text);
  if (n <= maxChars) return text;
  return `${prefix(text, maxChars)}\n\n${limits.truncate.marker}\nThe answer was about ${Math.floor(n / 4)} tokens (limit ${Math.floor(maxChars / 4)}). Return less: filter in your code.`;
}
