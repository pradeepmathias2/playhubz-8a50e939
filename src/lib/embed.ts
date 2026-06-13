// Client-safe helpers to build streaming embed URLs (no API keys involved).

export interface PlayerTarget {
  mediaType: "movie" | "tv";
  id: number;
  season?: number;
  episode?: number;
  // Optional metadata used for "Continue Watching".
  title?: string;
  posterPath?: string | null;
}

const BASE = "https://vidsrc-embed.ru/embed";

// vidsrc-embed.ru is matched directly by TMDB id.
export function buildEmbedUrls(target: PlayerTarget): string[] {
  const { mediaType, id } = target;

  if (mediaType === "tv") {
    const season = target.season ?? 1;
    const episode = target.episode ?? 1;
    return [`${BASE}/tv?tmdb=${id}&season=${season}&episode=${episode}`];
  }

  return [`${BASE}/movie?tmdb=${id}`];
}
