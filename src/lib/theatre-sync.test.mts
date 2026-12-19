import { expect, test } from "bun:test";
import {
  RoomClock,
  launch,
  IDLE,
  publicVideo,
  validShow,
  positionAt,
  correction,
} from "./theatre-sync";

test("a group launch uses one future instant and a solo show starts immediately", () => {
  const s = launch(IDLE, 10000, true);
  expect(s.startAt).toBe(13000);
  expect(positionAt(s, 12000)).toBe(0);
  expect(positionAt(s, 13500)).toBe(0.5);
  expect(launch(IDLE, 10000, false).startAt).toBe(10000);
  expect(launch(s, 10000, true).at).toBeGreaterThan(s.at);
});

test("the least delayed sample aligns clocks in both directions", () => {
  for (const difference of [-6300, 5800]) {
    const clock = new RoomClock();
    clock.observe(1000, 1250, 1100 + difference);
    clock.observe(1300, 1320, 1310 + difference);
    clock.observe(2000, 9000, 5500);
    clock.observe(9000, 9010, NaN);
    expect(clock.offset).toBe(difference);
  }
});

test("late viewers catch up to moving video but keep a paused host's position", () => {
  const show = { ...launch(IDLE, 1000, true), position: 26.5, sampledAt: 15000 };
  expect(positionAt(show, 18750)).toBe(30.25);
  expect(positionAt({ ...show, playing: false }, 35000)).toBe(26.5);
});

test("small playback differences use gentle rate correction and large jumps seek", () => {
  expect(correction(0.05, true)).toEqual({ seek: false, speed: 1 });
  expect(correction(0.2, true).speed).toBeGreaterThan(1);
  expect(correction(-0.2, true).speed).toBeLessThan(1);
  expect(correction(-0.2, false).seek).toBe(true);
  expect(correction(15, true)).toEqual({ seek: true, speed: 1 });
});

test("only known players or public direct video links are accepted", () => {
  for (const url of [
    "http://example.org/f.mp4",
    "https://127.0.0.1/a.mp4",
    "https://foo.local/b.webm",
    "https://example.org/embed",
    "https://example.org/film.mp4?token=private",
    "https://name:pass@example.org/x.mp4",
    "data:text/html,test",
    "blob:https://example.org/test.mp4",
  ]) {
    expect(publicVideo(url)).toBeNull();
    expect(validShow({ ...IDLE, video: url })).toBeFalse();
  }
  expect(validShow({ ...IDLE, source: 1 })).toBeTrue();
  expect(validShow({ ...IDLE, source: 2 })).toBeFalse();
  expect(validShow({ ...IDLE, video: "https://media.example.org/title.webm" })).toBeTrue();
  expect(validShow({ ...IDLE, position: NaN })).toBeFalse();
});
