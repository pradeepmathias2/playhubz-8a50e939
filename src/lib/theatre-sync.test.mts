import { expect, test } from "bun:test";
import { sampleShow, transport, type PlayerStatus } from "./theatre-sync";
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

test("a busy host cannot push the clock ahead while a guest joins", () => {
  const clock = new RoomClock();
  clock.observe(1000, 2710, 2700);
  expect(clock.offset).toBe(0);
  clock.observe(3000, 3040, 3220);
  expect(clock.offset).toBe(200);
  for (let i = 0; i < 6; i++) clock.observe(5000, 8000, 7900);
  expect(clock.offset).toBe(200);
});

test("late viewers catch up to moving video but keep a paused host's position", () => {
  const show = { ...launch(IDLE, 1000, true), position: 26.5, sampledAt: 15000 };
  expect(positionAt(show, 18750)).toBe(30.25);
  expect(positionAt({ ...show, playing: false }, 35000)).toBe(26.5);
});

test("a late guest and an early guest follow one host through pause, seek and resume", () => {
  const start = launch({ ...IDLE, video: "https://media.example.org/film.mp4" }, 10000, true);
  const live = sampleShow(start, 0, true, start.startAt);
  const paused = sampleShow(live, 14, false, 27000);
  const sought = sampleShow(paused, 72, false, 30000);
  const resumed = sampleShow(sought, 72, true, 40000);

  for (const [joinedAt, skew, delay] of [
    [11000, 4500, 25],
    [21500, -3200, 140],
  ]) {
    const clock = new RoomClock();
    const local = joinedAt + skew;
    clock.observe(local, local + 2 * delay, joinedAt + delay);
    const hostTime = (now: number) => now + skew + clock.offset;

    expect(positionAt(live, hostTime(22000))).toBe(9);
    expect(positionAt(paused, hostTime(27000 + delay))).toBe(14);
    expect(positionAt(sought, hostTime(30000 + delay))).toBe(72);
    expect(positionAt(resumed, hostTime(40000 + delay))).toBeCloseTo(72 + delay / 1000);
    expect(positionAt(resumed, hostTime(45000))).toBe(77);
  }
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

const ready: PlayerStatus = {
  currentTime: 4,
  duration: 120,
  playing: false,
  ready: true,
  controlState: "paused",
  buffering: false,
};

test("a new direct or linked show waits for actual playback before advancing", () => {
  for (const initial of [
    { ...IDLE, video: "https://media.example.org/film.mp4" },
    { ...IDLE, mode: "party" as const },
  ]) {
    const waiting = launch(initial, 1000, true);
    expect(positionAt(waiting, 9800)).toBe(0);
    const live = sampleShow(waiting, 4.2, true, 9800);
    expect(positionAt(live, 10800)).toBeCloseTo(5.2);
    const stalled = sampleShow(live, 5.2, false, 10800);
    expect(positionAt(stalled, 35000)).toBeCloseTo(5.2);
    expect(sampleShow(stalled, 5.2, false, 45000)).toBe(stalled);
    const seek = sampleShow(stalled, 81, false, 10800);
    expect(seek.at).toBeGreaterThan(stalled.at);
    expect(transport(seek, 45000, ready)).toEqual({ command: "seek", time: 81 });
    expect(sampleShow(seek, NaN, true, 45000)).toBe(seek);
  }
});

test("followers pause before seeking and do not override local player prompts", () => {
  const paused = sampleShow(launch({ ...IDLE, mode: "party" }, 1000, true), 42, false, 10000);
  expect(transport(paused, 10500, { ...ready, playing: true })).toEqual({ command: "pause" });
  expect(transport(paused, 10500, { ...ready, currentTime: 42.02 })).toBeUndefined();
  for (const controlState of ["interaction_required", "ad_pending", "loading"]) {
    expect(transport(paused, 10500, { ...ready, controlState })).toBeUndefined();
  }
  expect(transport(paused, 10500, { ...ready, buffering: true })).toBeUndefined();
  expect(transport(paused, 10500, { ...ready, ready: false })).toBeUndefined();
  expect(transport(paused, 10500, { ...ready, currentTime: NaN })).toBeUndefined();
  const moving = sampleShow(paused, 42, true, 15000, 1.5);
  expect(transport(moving, 17000, ready)).toEqual({ command: "seek", time: 45 });
  expect(transport(moving, 17000, { ...ready, currentTime: 45 })).toEqual({ command: "play" });
  expect(transport(moving, 17000, { ...ready, currentTime: 45.2, playing: true })).toBeUndefined();
  expect(transport(moving, 500000, ready)).toEqual({ command: "seek", time: 120 });
});

test("events cannot replace the catalogue player or combine media sources", () => {
  expect(validShow({ ...IDLE, mode: "file" })).toBeTrue();
  expect(validShow({ ...IDLE, mode: "party", source: 1 })).toBeFalse();
  expect(validShow({ ...IDLE, mode: "file", video: "https://example.org/title.mp4" })).toBeFalse();
  expect(validShow({ ...IDLE, rate: Infinity })).toBeFalse();
  expect(validShow({ ...IDLE, mode: "custom" as never })).toBeFalse();
});
