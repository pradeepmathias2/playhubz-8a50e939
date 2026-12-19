import { expect, test } from "bun:test";
import { ActivityLedger, ForegroundClock, summarize } from "./activity-ledger";

test("foreground elapsed time survives jitter but excludes hidden tabs and sleep", () => {
  const clock = new ForegroundClock(0);
  expect(clock.sample(860, true)).toBe(0);
  expect(clock.sample(2200, true)).toBe(2);
  expect(clock.sample(4000, false)).toBe(0);
  expect(clock.sample(15000, true)).toBe(0);
  expect(clock.sample(15800, true)).toBe(1);
});
test("failed writes stay queued, respect RPC limits and reconcile without double counting", async () => {
  const day = "2026-12-19";
  const account = new ActivityLedger();
  account.add(day, 111, true);
  account.add(day, 9, false);
  await account.flush(async () => false);
  const writes = [];
  await account.flush(async (_, delta) => {
    writes.push(delta);
    return true;
  });
  expect(writes).toEqual([
    { active: 90, watch: 90 },
    { active: 30, watch: 21 },
  ]);
  const saved = account.baseline([{ day, active_seconds: 200, watch_seconds: 120 }]);
  account.add(day, 3, true);
  expect(summarize(saved, account.local, new Date(2026, 11, 19))).toEqual({
    total: 203,
    watch: 123,
    today: 203,
    week: 203,
  });
  expect(summarize(saved, account.local, new Date(2026, 11, 20)).today).toBe(0);
  expect(summarize(saved, account.local, new Date(2026, 11, 26)).week).toBe(0);
});
test("overlapping sync and profile refresh preserve newly accrued seconds", async () => {
  const account = new ActivityLedger();
  const day = "2026-12-20";
  account.add(day, 5, false);
  const first = account.serialize(() => account.flush(async () => true));
  const second = account.serialize(async () =>
    account.baseline([{ day, active_seconds: 25, watch_seconds: 0 }]),
  );
  await first;
  account.add(day, 2, false);
  expect(summarize(await second, account.local, new Date(2026, 11, 20)).total).toBe(27);
});
