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
const VIDSRC_RU = "https://vidsrc-embed.ru/embed";
const VIDSRC_TO = "https://vidsrc.to/embed";

// Returns providers in priority order: cinesrc (primary), then vidsrc-embed.ru and vidsrc.to as fallbacks.
// Phone browsers block cinesrc's anti-bot cookies inside embedded frames,
// so on mobile the player also offers opening cinesrc as a full page.
export function isMobileDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
}

export function buildEmbedUrls(target: PlayerTarget): string[] {
  const { mediaType, id } = target;

  if (mediaType === "tv") {
    const season = target.season ?? 1;
    const episode = target.episode ?? 1;
    return [
      `${CINESRC}/tv/${id}?s=${season}&e=${episode}&autoplay=true&color=%23FF4F8B`,
      `${VIDSRC_RU}/tv?tmdb=${id}&season=${season}&episode=${episode}&autoplay=1`,
      `${VIDSRC_TO}/tv/${id}/${season}/${episode}`,
    ];
  }

  return [
    `${CINESRC}/movie/${id}?autoplay=true&color=%23FF4F8B`,
    `${VIDSRC_RU}/movie?tmdb=${id}&autoplay=1`,
    `${VIDSRC_TO}/movie/${id}`,
  ];
}

