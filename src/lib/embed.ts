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

const VIDSRC = "https://vidsrc.wiki/embed";
const VIDSPEED = "https://vidspeed.sbs/embed";

// VidSrc.wiki is the main provider; VidSpeed is the backup (index 1).
// Mobile users can also open the player as a full page.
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
      `${VIDSRC}/tv/${id}/${season}/${episode}/`,
      `${VIDSPEED}/tv/${id}/${season}/${episode}/`,
    ];
  }

  return [
    `${VIDSRC}/movie/${id}/`,
    `${VIDSPEED}/movie/${id}/`,
  ];
}

