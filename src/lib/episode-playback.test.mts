import { test, expect } from "bun:test";
import { followingEpisode, inCredits, playbackUpdate, initialPlayback } from "./episode-playback";

const series = { mediaType: "tv" as const, id: 1429, season: 3, episode: 1, title: "Series" };
const today = "2026-11-08";
const pilot = { episodeNumber: 1, airDate: "2025-01-01", name: "Pilot" };
const second = { ...pilot, episodeNumber: 2, airDate: today };
test("next episode keeps the same show and crosses a released season boundary", () => {
  expect(followingEpisode(series, [pilot, second], undefined, today)).toEqual({
    ...series,
    episode: 2,
  });
  expect(followingEpisode({ ...series, episode: 2 }, [pilot, second], [pilot], today)).toEqual({
    ...series,
    season: 4,
  });
  expect(followingEpisode(series, [pilot], undefined, today)).toBeUndefined();
  expect(
    followingEpisode({ ...series, mediaType: "movie" }, [pilot, second], [pilot], today),
  ).toBeUndefined();
  expect(
    followingEpisode(series, [pilot, { ...second, episodeNumber: 3 }], [pilot], today),
  ).toBeUndefined();
  for (const airDate of [null, "", "2027-01-01", "unknown"]) {
    expect(
      followingEpisode(series, [pilot, { ...second, airDate }], [pilot], today),
    ).toBeUndefined();
    expect(followingEpisode(series, [pilot], [{ ...pilot, airDate }], today)).toBeUndefined();
  }
});
test("end prompt handles separate Vidbolt messages, a seek back, short shows and completion", () => {
  const clock = playbackUpdate(initialPlayback, { type: "durationchange", duration: 1800 })!;
  expect(inCredits(playbackUpdate(clock, { type: "timeupdate", time: 1754 })!)).toBeFalse();
  const nearEnd = playbackUpdate(clock, { type: "timeupdate", time: 1755 })!;
  expect(inCredits(nearEnd)).toBeTrue();
  expect(inCredits(playbackUpdate(nearEnd, { type: "timeupdate", time: 25 })!)).toBeFalse();
  expect(inCredits(playbackUpdate(initialPlayback, { type: "ended" })!)).toBeTrue();
  expect(inCredits(playbackUpdate(initialPlayback, '{"event":"complete"}')!)).toBeTrue();
  expect(
    inCredits(
      playbackUpdate(initialPlayback, {
        type: "PLAYER_EVENT",
        data: { event: "timeupdate", duration: 100, time: 93 },
      })!,
    ),
  ).toBeFalse();
  for (const data of [
    null,
    {},
    '{"event":',
    { type: "timeupdate", time: Infinity },
    { type: "timeupdate", time: -1 },
    { type: "timeupdate", time: "900" },
  ]) {
    expect(playbackUpdate(initialPlayback, data)).toBeUndefined();
  }
});
