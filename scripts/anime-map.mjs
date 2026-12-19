// node scripts/anime-map.mjs
// Source and MIT license in src/lib/anime-map.LICENSE. Pin the snapshot so
// every client in a theatre uses the same season and episode numbering.
import { writeFile } from "node:fs/promises";
const revision = "9e193ae7f030a93c5816d15bf77900ee0472591b";
const base = "https://raw.githubusercontent.com/eliasbenb/PlexAniBridge-Mappings/" + revision;
const response = await fetch(base + "/mappings.json");
if (!response.ok) throw new Error("Could not load anime mappings");
const rows = await response.json();
const index = {};
function add(key, range) {
  (index[key] ??= []).push(range);
}

for (const [key, entry] of Object.entries(rows)) {
  const anilist = Number(key);
  const mal = [entry.mal_id].flat()[0] || 0;
  if (Number.isSafeInteger(entry.tmdb_movie_id))
    add("m" + entry.tmdb_movie_id, [1, 1, 1, anilist, mal]);
  if (!Number.isSafeInteger(entry.tmdb_show_id)) continue;

  // Prefer TMDB-specific overrides. Use the aired season if no override exists.
  const seasons = entry.tmdb_mappings ?? entry.tvdb_mappings ?? {};
  let first = 1;
  for (const [season, text] of Object.entries(seasons)) {
    if (season === "s0") continue;
    // Skip split/merged episodes and disjoint cuts that aren't one-to-one.
    const range = /^e(\d+)(?:-(?:e(\d+))?)?$/.exec(text || "e1-");
    if (!range) break;
    const start = Number(range[1]);
    const end = range[2] ? Number(range[2]) : text && !text.endsWith("-") ? start : 0;
    add("t" + entry.tmdb_show_id + season, [start, end, first, anilist, mal]);
    if (!end) break;
    first += end - start + 1;
  }
}
if (Object.keys(index).length < 1000) throw new Error("Incomplete anime mappings");
await writeFile("src/lib/anime-map.data.json", JSON.stringify(index) + "\n");
