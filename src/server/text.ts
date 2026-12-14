import { RegExpMatcher, englishDataset, englishRecommendedTransformers } from "obscenity";

const matcher = new RegExpMatcher({ ...englishDataset.build(), ...englishRecommendedTransformers });

/** Also joins spelled-out words, so "f u c k" is caught like the plain version. */
export const isProfane = (text: string): boolean =>
  matcher.hasMatch(text) || matcher.hasMatch(text.replace(/(?<![\p{L}\p{N}])(\p{L})[\s._-]+(?=\p{L}(?![\p{L}\p{N}]))/gu, "$1"));

/** Emails, links, phone and card numbers. Nobody needs to type these to play. */
export const looksPersonal = (text: string): boolean =>
  /\S+@\S+|https?:|www\.|\b[\w-]+\.(com|net|org|io|co)\b/i.test(text) || (text.match(/\d/g)?.length ?? 0) >= 7;

/** Trims, collapses whitespace and drops control and invisible characters. */
export function clean(text: unknown, max: number): string {
  if (typeof text !== "string") return "";
  const flat = text.normalize("NFC").replace(/\s+/g, " ").replace(/[\p{Cc}\p{Cf}]/gu, "").trim();
  return [...flat].slice(0, max).join("");
}

const STOP_WORDS = new Set(
  "a an and are as at be but by for from get getting go going had has have in into is it its my of off on one or our out over someone something than that the their then there they this to up was we were when while who with you your first new".split(" "),
);

/** Light stemming, enough to treat "hiking", "hikes" and "hike" as one word. */
export function stem(word: string): string {
  const w = word.toLowerCase().replace(/['’]s$/, "").replace(/['’]/g, "");
  if (w.length > 5 && w.endsWith("ing")) return undouble(w.slice(0, -3)).replace(/e$/, "");
  if (w.length > 4 && w.endsWith("ied")) return w.slice(0, -3) + "y";
  if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 4 && w.endsWith("ed")) return undouble(w.slice(0, -2)).replace(/e$/, "");
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1).replace(/e$/, "");
  return w.replace(/e$/, "");
}
const undouble = (w: string) => (/([bdgmnprt])\1$/.test(w) ? w.slice(0, -1) : w);

/** The meaningful words of a sentence, stemmed. */
export function keywords(text: string): Set<string> {
  const words = text.toLowerCase().match(/[\p{L}\p{N}'’]+/gu) ?? [];
  return new Set(words.filter((w) => !STOP_WORDS.has(w)).map(stem));
}

export function sharedKeyword(a: string, b: string): boolean {
  const other = keywords(b);
  return [...keywords(a)].some((w) => other.has(w));
}
