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

// vidsrc-embed.ru 301-redirects to vsembed.ru; hit the final origin directly so
// the iframe doesn't get stuck on the intermediate hop.
const VSEMBED = "https://vsembed.ru/embed";
const VIDSRC_TO = "https://vidsrc.to/embed";
const TWO_EMBED = "https://www.2embed.cc/embed";

// Providers in priority order with automatic fallback in PlayerModal.
export function buildEmbedUrls(target: PlayerTarget): string[] {
  const { mediaType, id } = target;

  if (mediaType === "tv") {
    const season = target.season ?? 1;
    const episode = target.episode ?? 1;
    return [
      `${VSEMBED}/tv?tmdb=${id}&season=${season}&episode=${episode}&autoplay=1`,
      `${VIDSRC_TO}/tv/${id}/${season}/${episode}`,
      `${TWO_EMBED}tv/${id}&s=${season}&e=${episode}`,
    ];
  }

  return [
    `${VSEMBED}/movie?tmdb=${id}&autoplay=1`,
    `${VIDSRC_TO}/movie/${id}`,
    `${TWO_EMBED}/${id}`,
  ];
}

