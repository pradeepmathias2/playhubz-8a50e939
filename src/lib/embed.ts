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
const servers = { strange: 0, loki: 1, shuri: 4, nxsha: 6, sub: 7, dub: 8 } as const;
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
  const sources: EmbedSource[] = [
    { key: servers.strange, name: "Cineverse Strange", url: "https://vidora.ac/" + path },
    { key: servers.loki, name: "Cineverse Loki", url: "https://peachify.net/embed/" + path },
    {
      key: servers.shuri,
      name: "Cineverse Shuri",
      url: "https://player.vidcine.net/embed/" + path + "?option=value",
    },
    { key: servers.nxsha, name: "Nxsha", url: "https://nxsha.space/embed/" + path },
  ];
  // The general servers still use TMDB. Only offer anime routes with a
  // known season mapping, since the same number can mean a different title.
  if (anime?.malId && positive(anime.malId) && positive(anime.episode)) {
    const url = "https://vidora.ac/anime/" + anime.malId + "/" + anime.episode + "/";
    sources.push(
      { key: servers.sub, name: "Strange · Sub", url: url + "sub", anime: true },
      { key: servers.dub, name: "Strange · Dub", url: url + "dub", anime: true },
    );
  }
  return sources;
}
