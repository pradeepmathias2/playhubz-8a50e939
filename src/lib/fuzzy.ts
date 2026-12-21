// Browser-safe fuzzy matching for forgiving title search.

function words(s: string) {
  return (
    s
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .match(/[\p{L}\p{M}\p{N}]+/gu) ?? []
  );
}
export function normalize(s: string) {
  return words(s).join("");
}

// Restricted Damerau distance with a narrow edit band. Accept an unfinished
// last word without counting the rest of the title as missing characters.
function prefixDistance(a: string, b: string, limit: number) {
  const n = Math.min(b.length, a.length + limit);
  if (n < a.length - limit) return limit + 1;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  let older = prev.slice(),
    row = prev.slice();
  for (let i = 1; i <= a.length; i++) {
    const lo = Math.max(1, i - limit),
      hi = Math.min(n, i + limit);
    row[lo - 1] = lo === 1 ? i : limit + 1;
    let best = limit + 1;
    for (let j = lo; j <= hi; j++) {
      let d = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + Number(a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d = Math.min(d, older[j - 2] + 1);
      best = Math.min(best, d);
      row[j] = d;
    }
    if (best > limit) return limit + 1;
    if (hi < n) row[hi + 1] = limit + 1;
    [older, prev, row] = [prev, row, older];
  }
  return Math.min(...prev.slice(Math.max(1, a.length - limit)));
}
export function similarity(query: string, title: string) {
  return scoreTitle(words(query), title);
}

function scoreTitle(parts: string[], title: string) {
  const q = parts.join("");
  const tokens = words(title),
    t = tokens.join("");
  if (!q || !t) return 0;
  if (q === t) return 1;
  if (t.startsWith(q)) return 0.97;
  if (tokens.some((w) => w.startsWith(q))) return 0.93;
  if (t.includes(q)) return 0.86;
  if (q.length < 4) return 0;
  const limit = Math.min(4, Math.floor(q.length / 4));
  let score = 0;
  let offset = 0;
  for (const word of tokens) {
    const distance = prefixDistance(q, t.slice(offset), limit);
    if (distance <= limit)
      score = Math.max(score, 0.92 - distance / q.length - (offset ? 0.025 : 0));
    offset += word.length;
    if (t.length - offset < q.length - limit) break;
  }
  // Skip intervening words, e.g. "harry secrets" or "spider home".
  if (parts.length > 1) {
    let at = 0;
    for (const part of parts) {
      while (at < tokens.length && !tokens[at].startsWith(part)) at++;
      if (at++ >= tokens.length) return score;
    }
    score = Math.max(score, 0.84);
  }
  return score;
}

export function matches<
  T extends { id: number; title: string; mediaType: string; popularity?: number },
>(query: string, items: T[], limit: number) {
  const seen = new Set<string>();
  const parts = words(query);
  const ranked: { item: T; score: number }[] = [];
  for (const item of items) {
    const id = item.mediaType + item.id;
    if (seen.has(id)) continue;
    seen.add(id);
    const score = scoreTitle(parts, item.title);
    if (score >= 0.64) ranked.push({ item, score });
  }
  return ranked
    .sort((a, b) => b.score - a.score || (b.item.popularity ?? 0) - (a.item.popularity ?? 0))
    .slice(0, limit)
    .map((r) => r.item);
}
/** Spelling variants to retry when the exact query finds little. */
export function queryVariants(query: string): string[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, " ");
  const out = new Set<string>();
  const words = q.split(" ");
  const swap = (s: string) =>
    s
      .replace(/men\b/g, "man")
      .replace(/ph/g, "f")
      .replace(/([a-z])\1/g, "$1")
      .replace(/ie\b/g, "y")
      .replace(/z/g, "s");
  out.add(swap(q));
  // "spiderman" -> "spider man"
  const joined = q.replace(/[\s-]/g, "");
  for (const suffix of ["man", "men", "woman", "verse", "wars", "ville"]) {
    const i = joined.lastIndexOf(suffix);
    if (i > 2) out.add(`${joined.slice(0, i)} ${suffix === "men" ? "man" : suffix}`);
  }
  if (q.includes(" ") || q.includes("-")) out.add(joined);
  if (words.length > 1) out.add(words.slice(0, -1).join(" "));
  if (words.length === 1 && q.length >= 4)
    out.add(q.slice(0, Math.max(3, Math.ceil(q.length * 0.7))));
  if (words.length > 1)
    out.add(words.map((w) => w.slice(0, Math.max(3, Math.ceil(w.length * 0.7)))).join(" "));
  if (words.length === 1 && q.length >= 5) {
    out.add(q.slice(0, Math.max(3, Math.floor(q.length / 2))));
    out.add(q.slice(-Math.max(3, Math.floor(q.length / 2))));
  }
  if (words.length > 1) out.add(words[words.length - 1]);
  out.delete(q);
  return [...out].filter((v) => v.length >= 2).slice(0, 4);
}

export function rankByMatch<T extends { title: string }>(
  query: string,
  items: T[],
  popularity: (t: T) => number = () => 0,
) {
  return items
    .map((item, i) => ({ item, s: similarity(query, item.title), i }))
    .sort((a, b) => b.s - a.s || popularity(b.item) - popularity(a.item) || a.i - b.i)
    .map((x) => x.item);
}
