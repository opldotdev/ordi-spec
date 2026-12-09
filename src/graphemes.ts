// Swift counts and slices strings by grapheme cluster (Character); these match it.
const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });

export function graphemes(text: string): string[] {
  return Array.from(segmenter.segment(text), (s) => s.segment);
}

export function count(text: string): number {
  let n = 0;
  for (const _ of segmenter.segment(text)) n++;
  return n;
}

export function prefix(text: string, max: number): string {
  if (max <= 0) return "";
  let n = 0;
  let end = 0;
  for (const s of segmenter.segment(text)) {
    if (n === max) break;
    n++;
    end = s.index + s.segment.length;
  }
  return text.slice(0, end);
}
