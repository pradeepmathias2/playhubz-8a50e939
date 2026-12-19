import { test, expect } from "bun:test";
import {
  houseLevels,
  nextHouseProgress,
  SAMPLE_HEIGHT,
  SAMPLE_WIDTH,
  screenHalf,
} from "./theatre-light";

test("a mobile decoder stall cannot skip the house fade, even with reduced motion", () => {
  for (const reduced of [true, false]) {
    let progress = nextHouseProgress(0, true, 7000, reduced);
    expect(progress).toBeGreaterThan(0);
    expect(progress).toBeLessThanOrEqual(0.1);
    const halfway = nextHouseProgress(0.5, true, 16, reduced);
    expect(nextHouseProgress(halfway, false, 16, reduced)).toBeLessThan(halfway);
    for (let i = 0; i < 240; i++) progress = nextHouseProgress(progress, true, 16, reduced);
    expect(progress).toBe(1);
    for (let i = 0; i < 150; i++) progress = nextHouseProgress(progress, false, 16, reduced);
    expect(progress).toBe(0);
  }
});

test("the ceiling fades first and only low aisle guides remain lit during the feature", () => {
  expect(houseLevels(0).guides).toBeCloseTo(1);
  expect(houseLevels(0.5).overhead).toBeLessThan(houseLevels(0.5).walls);
  const dark = houseLevels(1);
  expect(dark.overhead).toBe(0);
  expect(dark.walls).toBe(0);
  expect(dark.guides).toBeGreaterThan(0);
  expect(dark.guides).toBeLessThan(0.1);
});

test("direct video reflects each half in color without adding white on black frames", () => {
  const frame = new Uint8ClampedArray(SAMPLE_HEIGHT * SAMPLE_WIDTH * 4);
  expect(screenHalf(frame, 0)).toEqual([0, 0, 0]);
  for (let i = 0; i < frame.length; i += 4)
    frame[i + ((i / 4) % SAMPLE_WIDTH < SAMPLE_WIDTH / 2 ? 0 : 2)] = 255;
  expect(screenHalf(frame, 0)).toEqual([1, 0, 0]);
  expect(screenHalf(frame, 1)).toEqual([0, 0, 1]);
});
