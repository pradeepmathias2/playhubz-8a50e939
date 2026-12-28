// Numeric keys travel in realtime room messages. Never accept a URL from a peer.
export interface PlayerTarget {
  mediaType: "movie" | "tv";
  id: number;
  season?: number;
  episode?: number;
  releaseDate?: string | null;
  title?: string;
  posterPath?: string | null;
}

export interface AnimeEpisode {
  anilistId: number;
  malId?: number;
  episode: number;
}

export interface EmbedSource {
  key: number;
  name: string;
  url: string;
  anime?: boolean;
}

export const sandbox = "allow-scripts allow-same-origin";
export const permissions =
  "autoplay; fullscreen; picture-in-picture; encrypted-media; clipboard-write 'none'; camera 'none'; microphone 'none'; geolocation 'none'";

// Keep IDs stable across app versions so old room events can't select a different server.
export const servers = {
  strange: 0,
  loki: 1,
  shuri: 4,
  nxsha: 6,
  sub: 7,
  dub: 8,
  anime: 9,
  bolt: 10,
  boltTmdb: 11,
  boltMal: 12,
} as const;
const serverKeys = new Set<number>(Object.values(servers));
export function isServerKey(key: number) {
  return serverKeys.has(key);
}

const positive = (n: number) => Number.isSafeInteger(n) && n > 0;

export function embedSources(target: PlayerTarget, anime?: AnimeEpisode): EmbedSource[] {
  const { id, mediaType, season = 1, episode = 1 } = target;
  if (!positive(id) || (mediaType !== "movie" && mediaType !== "tv")) return [];
  const tv = mediaType === "tv";
  if (tv && (!Number.isSafeInteger(season) || season < 0 || !positive(episode))) return [];
  const path = tv ? "tv/" + id + "/" + season + "/" + episode : "movie/" + id;
  const bolt = "https://vidbolt.st/";
  const ani =
    anime && positive(anime.episode) && positive(anime.anilistId)
      ? bolt + "anime/" + anime.anilistId + "/" + anime.episode
      : null;
  const mal =
    anime?.malId && positive(anime.episode) && positive(anime.malId)
      ? bolt + "anime/mal/" + anime.malId + "/" + anime.episode
      : null;
  const sources: EmbedSource[] = [
    { key: servers.bolt, name: "Vidbolt", url: ani ?? mal ?? bolt + path },
    { key: servers.strange, name: "Cineverse Strange", url: "https://vidora.ac/" + path },
    { key: servers.loki, name: "Cineverse Loki", url: "https://peachify.net/embed/" + path },
    {
      key: servers.shuri,
      name: "Cineverse Shuri",
      url: "https://player.vidcine.net/embed/" + path,
    },
    { key: servers.nxsha, name: "Nxsha", url: "https://nxsha.space/embed/" + path },
  ];
  if (ani || mal) {
    sources.push({ key: servers.boltTmdb, name: "Vidbolt · TMDB", url: bolt + path });
  }
  if (ani && mal) {
    sources.push({ key: servers.boltMal, name: "Vidbolt · MAL", url: mal, anime: true });
  }
  // The general servers still use TMDB. Only offer anime routes with a
  // known season mapping, since the same number can mean a different title.
  if (anime?.malId && positive(anime.malId) && positive(anime.episode)) {
    const url = "https://vidora.ac/anime/" + anime.malId + "/" + anime.episode + "/";
    sources.push(
      { key: servers.sub, name: "Strange · Sub", url: url + "sub", anime: true },
      { key: servers.dub, name: "Strange · Dub", url: url + "dub", anime: true },
    );
  }
  // KissKH numbers represent individual episodes, never TMDB series IDs.
  // The example documented by ani.megaplay.su is Hidden Love (2023) S1E25.
  let route: string | undefined;
  if (tv && id === 210733 && season === 1 && episode === 25) {
    route = "kisskh/129692";
  } else if (anime && positive(anime.episode)) {
    if (positive(anime.anilistId)) route = "ani/" + anime.anilistId;
    else if (anime.malId && positive(anime.malId)) route = "mal/" + anime.malId;
    if (route) route += "/" + anime.episode + "/sub";
  }
  if (route) {
    sources.push({
      key: servers.anime,
      name: "Anime",
      url: "https://ani.megaplay.su/" + route,
      anime: true,
    });
  }
  return sources;
}

export function nextServer(sources: EmbedSource[], active: number) {
  // Prefer the matching language for a failed anime episode. Shuri sometimes
  // refuses desktop frames, so leave it as the last manual fallback.
  const order = [
    ...sources.filter((s) => !s.anime && s.key !== servers.shuri && s.key !== servers.boltTmdb),
    ...sources.filter((s) => s.key === servers.anime),
    ...sources.filter((s) => s.anime && s.key !== servers.anime && s.key !== servers.boltMal),
    ...sources.filter((s) => s.key === servers.boltMal),
    ...sources.filter((s) => s.key === servers.boltTmdb),
    ...sources.filter((s) => s.key === servers.shuri),
  ];
  const index = order.findIndex((s) => s.key === active);
  return order.length > 1 ? order[(index + 1) % order.length] : undefined;
}

// Messages from ads, nested frames and previous players must never switch servers.
export function reportsFailure(data: unknown) {
  if (typeof data === "string" && data.length < 4096) {
    try {
      data = JSON.parse(data);
    } catch {
      return false;
    }
  }
  return !!data && typeof data === "object" && "event" in data && data.event === "error";
}
