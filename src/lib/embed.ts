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
  boltAniList: 13,
} as const;
const serverKeys = new Set<number>(Object.values(servers));
export function isServerKey(key: number) {
  return serverKeys.has(key);
}

const positive = (n: number) => Number.isSafeInteger(n) && n > 0;

// These providers reject sandboxed frames. Keep each exception tied to both
// the source key and its exact numeric route, never a name or a peer-supplied URL.
const vidboltRoutes = new Map<number, RegExp>([
  [
    servers.bolt,
    /^(?:movie\/[1-9]\d*|tv\/[1-9]\d*\/(?:0|[1-9]\d*)\/[1-9]\d*|anime\/(?:mal\/)?[1-9]\d*\/[1-9]\d*)$/,
  ],
  [servers.boltTmdb, /^tv\/[1-9]\d*\/(?:0|[1-9]\d*)\/[1-9]\d*$/],
  [servers.boltMal, /^anime\/mal\/[1-9]\d*\/[1-9]\d*$/],
  [servers.boltAniList, /^anime\/[1-9]\d*\/[1-9]\d*$/],
]);
const bolt = "https://vidbolt.st/";
const vidora = "https://vidora.ac/";
const vidoraRoutes = new Map<number, RegExp>([
  [servers.strange, /^(?:movie\/[1-9]\d*|tv\/[1-9]\d*\/(?:0|[1-9]\d*)\/[1-9]\d*)$/],
  [servers.sub, /^anime\/[1-9]\d*\/[1-9]\d*\/sub$/],
  [servers.dub, /^anime\/[1-9]\d*\/[1-9]\d*\/dub$/],
]);

export function isVidBoltEmbed(source: EmbedSource) {
  const route = vidboltRoutes.get(source.key);
  return !!route && source.url.startsWith(bolt) && route.test(source.url.slice(bolt.length));
}

export function sandboxFor(source: EmbedSource) {
  const route = vidoraRoutes.get(source.key);
  if (route && source.url.startsWith(vidora) && route.test(source.url.slice(vidora.length)))
    return undefined;
  return isVidBoltEmbed(source) ? undefined : sandbox;
}

// Keep the source (including the sandbox decision) canonical. Only the
// actual player navigation gets playback parameters, never a room message.
export function playerUrl(source: EmbedSource, position = 0) {
  if (!isVidBoltEmbed(source)) return source.url;
  const url = new URL(source.url);
  url.searchParams.set("autoPlay", "true");
  if (Number.isSafeInteger(position) && position > 0)
    url.searchParams.set("startAt", String(position));
  return url.href;
}

export function embedSources(target: PlayerTarget, anime?: AnimeEpisode): EmbedSource[] {
  const { id, mediaType, season = 1, episode = 1 } = target;
  if (!positive(id) || (mediaType !== "movie" && mediaType !== "tv")) return [];
  const tv = mediaType === "tv";
  if (tv && (!Number.isSafeInteger(season) || season < 0 || !positive(episode))) return [];
  const path = tv ? "tv/" + id + "/" + season + "/" + episode : "movie/" + id;
  const ani =
    anime && positive(anime.episode) && positive(anime.anilistId)
      ? bolt + "anime/" + anime.anilistId + "/" + anime.episode
      : null;
  const mal =
    anime?.malId && positive(anime.episode) && positive(anime.malId)
      ? bolt + "anime/mal/" + anime.malId + "/" + anime.episode
      : null;
  const sources: EmbedSource[] = [
    // Movie pages always use the selected TMDB movie ID. A film can also
    // have an anime mapping, but that should never replace its movie route.
    { key: servers.bolt, name: "VidBolt", url: tv ? (ani ?? mal ?? bolt + path) : bolt + path },
    { key: servers.strange, name: "Cineverse Strange", url: vidora + path },
    { key: servers.loki, name: "Cineverse Loki", url: "https://peachify.net/embed/" + path },
    {
      key: servers.shuri,
      name: "Cineverse Shuri",
      url: "https://player.vidcine.net/embed/" + path,
    },
    { key: servers.nxsha, name: "Nxsha", url: "https://nxsha.space/embed/" + path },
  ];
  if (tv && (ani || mal)) {
    sources.push({ key: servers.boltTmdb, name: "VidBolt · TMDB", url: bolt + path });
  }
  if (!tv && ani) {
    sources.push({ key: servers.boltAniList, name: "VidBolt · AniList", url: ani, anime: true });
  }
  if (mal && (!tv || ani)) {
    sources.push({ key: servers.boltMal, name: "VidBolt · MAL", url: mal, anime: true });
  }
  // The general servers still use TMDB. Only offer anime routes with a
  // known season mapping, since the same number can mean a different title.
  if (anime?.malId && positive(anime.malId) && positive(anime.episode)) {
    const url = vidora + "anime/" + anime.malId + "/" + anime.episode + "/";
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

// Prefer the popup-restricted provider first when a stream fails. Secondary
// anime routes, Shuri (403s) and Nxsha (pre-roll ads) stay manual choices.
const backups: number[] = [servers.loki, servers.strange, servers.bolt];

export function nextServer(sources: EmbedSource[], active: number) {
  const index = backups.indexOf(active);
  for (let n = 1; n <= backups.length; n++) {
    const key = backups[(index + n) % backups.length];
    if (key === active) continue;
    const source = sources.find((s) => s.key === key);
    if (source) return source;
  }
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
  if (!data || typeof data !== "object") return false;
  return ("event" in data && data.event === "error") || ("type" in data && data.type === "error");
}
