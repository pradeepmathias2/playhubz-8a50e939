import type { PlayerTarget } from "./embed";
import type { TmdbEpisode } from "./tmdb";

// Only consecutive episodes count. Never jump over a missing or unaired episode.
export function followingEpisode(
  target: PlayerTarget,
  current: TmdbEpisode[],
  following: TmdbEpisode[] | undefined,
  today: string,
) {
  const season = target.season ?? 1;
  const episode = target.episode ?? 1;
  if (target.mediaType !== "tv" || season < 1 || !current.some((e) => e.episodeNumber === episode))
    return;
  const finale = !current.some((e) => e.episodeNumber > episode);
  const number = finale ? 1 : episode + 1;
  const next = (finale ? following : current)?.find((e) => e.episodeNumber === number);
  if (!next?.airDate || !/^\d{4}-\d\d-\d\d$/.test(next.airDate) || next.airDate > today) return;
  return { ...target, season: finale ? season + 1 : season, episode: number };
}

export type Playback = { time: number; duration: number; ended: boolean };
export const initialPlayback: Playback = { time: 0, duration: 0, ended: false };

// Vidbolt sends separate time and duration events. Some other providers
// serialize an event and its data together, or use PLAYER_EVENT envelopes.
export function playbackUpdate(previous: Playback, input: unknown): Playback | undefined {
  if (typeof input === "string" && input.length < 4096) {
    try {
      input = JSON.parse(input);
    } catch {
      return;
    }
  }
  if (!input || typeof input !== "object") return;
  const message = input as Record<string, unknown>;
  const data =
    message.data && typeof message.data === "object"
      ? (message.data as Record<string, unknown>)
      : message;
  const event = data.event ?? message.event ?? message.type;
  if (event === "ended" || event === "complete" || event === "end") {
    return { ...previous, ended: true };
  }
  if (event === "ready" || event === "play" || event === "pause") return previous;
  if (!["durationchange", "timeupdate", "time", "progress", "seeked"].includes(String(event)))
    return;
  const time = data.time ?? data.currentTime ?? data.position ?? previous.time;
  const duration = data.duration ?? previous.duration;
  if (
    typeof time !== "number" ||
    typeof duration !== "number" ||
    !Number.isFinite(time) ||
    !Number.isFinite(duration) ||
    time < 0 ||
    duration < 0
  )
    return;
  return { time, duration, ended: false };
}

export function inCredits({ time, duration, ended }: Playback) {
  return (
    ended ||
    (duration >= 60 && time <= duration + 1 && duration - time <= Math.min(45, duration * 0.05))
  );
}
