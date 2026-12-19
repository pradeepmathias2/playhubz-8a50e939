import { expect, test } from "bun:test";
import { ratingDistribution, votePercent } from "./ratings";

test("the meter stays neutral without votes", () => {
  const poll = ratingDistribution({ 1: 0, 2: 0, 3: 0 });
  expect(poll.leaders).toEqual([]);
  expect(poll.total).toBe(0);
  expect(poll.segments.every((s) => s.share === 0 && s.start === 0)).toBe(true);
});

test("one vote fills the entire arc with that rating", () => {
  const poll = ratingDistribution({ 1: 0, 2: 0, 3: 1 });
  expect(poll.leaders).toEqual([3]);
  expect(poll.segments.map((s) => s.share)).toEqual([0, 0, 1]);
  expect(votePercent(poll.segments[2].share)).toBe("100%");
});

test("arc boundaries use actual counts and never rounded percentages", () => {
  const poll = ratingDistribution({ 1: 175, 2: 11500, 3: 11725 });
  expect(poll.total).toBe(23400);
  expect(poll.leaders).toEqual([3]);
  expect(poll.segments[1].start).toBeCloseTo(175 / 23400);
  expect(poll.segments[2].start).toBeCloseTo(11675 / 23400);
  expect(poll.segments[2].share).toBeCloseTo(11725 / 23400);
  expect(votePercent(poll.segments[2].share)).toBe("50%");
});

test("ties keep every leader and changing a vote moves the lead", () => {
  expect(ratingDistribution({ 1: 5, 2: 0, 3: 5 }).leaders).toEqual([1, 3]);
  expect(ratingDistribution({ 1: 5, 2: 5, 3: 5 }).leaders).toEqual([1, 2, 3]);
  expect(ratingDistribution({ 1: 6, 2: 0, 3: 4 }).leaders).toEqual([1]);
});

test("nonzero minorities are visible even near the rounding limits", () => {
  expect([0, 0.001, 0.999, 1].map(votePercent)).toEqual(["0%", "<1%", ">99%", "100%"]);
});
