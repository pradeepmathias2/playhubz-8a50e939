// Client-safe helpers to build streaming embed URLs (no API keys involved).

export interface PlayerTarget {
  mediaType: "movie" | "tv";
  id: number;
  season?: number;
  episode?: number;
  // Optional metadata used for "Continue Watching".
  releaseDate?: string | null;
  title?: string;
  posterPath?: string | null;
}

const VIDSRC = "https://vidsrc.wiki/embed";
const VIDSPEED = "https://vidspeed.sbs/embed";

// VidSpeed is the main provider; VidSrc.wiki is the backup (index 1).
// Mobile users can also open the player as a full page.
export function isMobileDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent))
  );
}

export function buildEmbedUrls(target: PlayerTarget): string[] {
  const { mediaType, id } = target;

  if (mediaType === "tv") {
    const season = target.season ?? 1;
    const episode = target.episode ?? 1;
    return [
      `${VIDSPEED}/tv/${id}/${season}/${episode}/`,
      `${VIDSRC}/tv/${id}/${season}/${episode}/`,
    ];
  }

  return [`${VIDSPEED}/movie/${id}/`, `${VIDSRC}/movie/${id}/`];
}

// Only this provider documents two-way transport controls. External controls
// must be enabled for the embedding domain by the site owner.
export const PARTY_ORIGIN = "https://player.vidfast.vc";

export function partyUrl(target: PlayerTarget) {
  const path =
    target.mediaType === "movie"
      ? `movie/${target.id}`
      : `tv/${target.id}/${target.season ?? 1}/${target.episode ?? 1}`;
  return `${PARTY_ORIGIN}/${path}?playerId=theatre&autoPlay=false&autoNext=false&nextButton=false&theme=B8F135`;
}
