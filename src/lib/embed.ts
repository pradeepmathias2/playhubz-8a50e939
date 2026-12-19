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
export const lastServerKey = 10;
const positive = (n: number) => Number.isSafeInteger(n) && n > 0;

export function embedSources(target: PlayerTarget, anime?: AnimeEpisode): EmbedSource[] {
  const { id, mediaType, season = 1, episode = 1 } = target;
  if (!positive(id) || (mediaType !== "movie" && mediaType !== "tv")) return [];
  const tv = mediaType === "tv";
  if (tv && (!Number.isSafeInteger(season) || season < 0 || !positive(episode))) return [];
  const path = tv ? "tv/" + id + "/" + season + "/" + episode : "movie/" + id;
  const hulk = new URLSearchParams({ tmdb: String(id), type: mediaType });
  if (tv) {
    hulk.set("s", String(season));
    hulk.set("e", String(episode));
  }
  const sources: EmbedSource[] = [
    { key: 0, name: "Cineverse Strange", url: "https://vidora.ac/" + path },
    { key: 1, name: "Cineverse Loki", url: "https://peachify.net/embed/" + path },
    { key: 2, name: "Cineverse Vision", url: "https://player.vumeto.live/embed/" + path },
    { key: 3, name: "Cineverse Orion", url: "https://player.cinezo.live/embed/" + path },
    {
      key: 4,
      name: "Cineverse Shuri",
      url: "https://player.vidcine.net/embed/" + path + "?option=value",
    },
    { key: 5, name: "Hulk", url: "https://screenscape.me/embed?" + hulk },
    { key: 6, name: "Nxsha", url: "https://nxsha.space/embed/" + path },
  ];
  // The general servers still use TMDB. Only offer anime routes with a
  // known season mapping, since the same number can mean a different title.
  if (anime && positive(anime.episode)) {
    const { malId, anilistId, episode: number } = anime;
    if (malId && positive(malId)) {
      const url = "https://vidora.ac/anime/" + malId + "/" + number + "/";
      sources.push(
        { key: 7, name: "Strange · Sub", url: url + "sub", anime: true },
        { key: 8, name: "Strange · Dub", url: url + "dub", anime: true },
      );
    }
    if (positive(anilistId)) {
      const suffix = anilistId + "/" + number;
      sources.push(
        {
          key: 9,
          name: "Cineverse Vision",
          url: "https://player.vumeto.live/embed/anime/anilist/" + suffix,
          anime: true,
        },
        {
          key: 10,
          name: "Orion · Dub",
          url: "https://player.cinezo.live/embed/anime/" + suffix + "?dub=true",
          anime: true,
        },
      );
    }
  }
  return sources;
}
