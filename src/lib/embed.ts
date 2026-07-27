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

const CINESRC = "https://cinesrc.st/embed";
const VIDSRC_SBS = "https://vidsrc.sbs/embed";
const VIDSRC_TO = "https://vidsrc.to/embed";
const VSEMBED = "https://vsembed.ru/embed";
const TWO_EMBED = "https://www.2embed.cc/embed";

export function buildEmbedUrls(target: PlayerTarget): string[] {
  const { mediaType, id } = target;

  if (mediaType === "tv") {
    const season = target.season ?? 1;
    const episode = target.episode ?? 1;
    return [
      `${CINESRC}/tv/${id}?s=${season}&e=${episode}`,
      `${VIDSRC_SBS}/tv/${id}/${season}/${episode}`,
      `${VIDSRC_TO}/tv/${id}/${season}/${episode}`,
      `${VSEMBED}/tv?tmdb=${id}&season=${season}&episode=${episode}&autoplay=1`,
      `${TWO_EMBED}tv/${id}&s=${season}&e=${episode}`,
    ];
  }

  return [
    `${CINESRC}/movie/${id}`,
    `${VIDSRC_SBS}/movie/${id}`,
    `${VIDSRC_TO}/movie/${id}`,
    `${VSEMBED}/movie?tmdb=${id}&autoplay=1`,
    `${TWO_EMBED}/${id}`,
  ];
}


