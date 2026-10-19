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
// Phones (especially iPhone Safari) can stall on cinesrc's player, so on
// mobile the vidsrc-embed.ru source is tried first.
export function isMobileDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
}

export function buildEmbedUrls(target: PlayerTarget, mobile = false): string[] {
  const urls = buildDesktopUrls(target);
  return mobile ? [urls[1], urls[0], urls[2]] : urls;
}

function buildDesktopUrls(target: PlayerTarget): string[] {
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

