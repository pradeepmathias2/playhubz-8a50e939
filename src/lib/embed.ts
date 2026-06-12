// Client-safe helpers to build streaming embed URLs (no API keys involved).

export interface PlayerTarget {
  mediaType: "movie" | "tv";
  id: number;
  season?: number;
  episode?: number;
}

// Ordered list of providers; used for automatic fallback.
export function buildEmbedUrls(target: PlayerTarget): string[] {
  const { mediaType, id } = target;
  const season = target.season ?? 1;
  const episode = target.episode ?? 1;

  if (mediaType === "tv") {
    return [
      `https://vidsrc.cc/v2/embed/tv/${id}/${season}/${episode}`,
      `https://player.videasy.net/tv/${id}/${season}/${episode}`,
      `https://2embed.org/embed/tv/${id}/${season}/${episode}`,
    ];
  }

  return [
    `https://vidsrc.cc/v2/embed/movie/${id}`,
    `https://player.videasy.net/movie/${id}`,
    `https://2embed.org/embed/movie/${id}`,
  ];
}
