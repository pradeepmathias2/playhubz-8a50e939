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

const VIDSRC_RU = "https://vidsrc-embed.ru/embed";
const VIDSRC_TO = "https://vidsrc.to/embed";

// Returns providers in priority order: vidsrc-embed.ru (primary) then vidsrc.to (fallback).
export function buildEmbedUrls(target: PlayerTarget): string[] {
  const { mediaType, id } = target;

  if (mediaType === "tv") {
    const season = target.season ?? 1;
    const episode = target.episode ?? 1;
    return [
      `${VIDSRC_RU}/tv?tmdb=${id}&season=${season}&episode=${episode}&autoplay=1`,
      `${VIDSRC_TO}/tv/${id}/${season}/${episode}`,
    ];
  }

  return [
    `${VIDSRC_RU}/movie?tmdb=${id}&autoplay=1`,
    `${VIDSRC_TO}/movie/${id}`,
  ];
}

