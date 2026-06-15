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

const VIDLINK = "https://vidlink.pro";
const VIDSRC = "https://vidsrc-embed.ru/embed";

// Build streaming embed URLs. vidlink.pro (path-based) is the primary source,
// with vidsrc-embed.ru kept as an automatic fallback. Both match by TMDB id.
export function buildEmbedUrls(target: PlayerTarget): string[] {
  const { mediaType, id } = target;

  if (mediaType === "tv") {
    const season = target.season ?? 1;
    const episode = target.episode ?? 1;
    return [
      `${VIDLINK}/tv/${id}/${season}/${episode}`,
      `${VIDSRC}/tv?tmdb=${id}&season=${season}&episode=${episode}`,
    ];
  }

  return [`${VIDLINK}/movie/${id}`, `${VIDSRC}/movie?tmdb=${id}`];
}
