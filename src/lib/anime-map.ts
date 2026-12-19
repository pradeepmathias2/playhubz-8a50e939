import index from "./anime-map.data.json";
import type { AnimeEpisode, PlayerTarget } from "./embed";

const mappings: Record<string, number[][]> = index;

export function animeEpisode(target: PlayerTarget): AnimeEpisode | undefined {
  const tv = target.mediaType === "tv";
  const key = tv ? "t" + target.id + "s" + (target.season ?? 1) : "m" + target.id;
  const n = tv ? (target.episode ?? 1) : 1;
  const matches = mappings[key]?.filter(([start, end]) => n >= start && (!end || n <= end));
  // Never guess between overlapping releases.
  if (matches?.length !== 1) return;
  const [start, , first, anilistId, malId] = matches[0];
  return { anilistId, malId: malId || undefined, episode: first + n - start };
}
