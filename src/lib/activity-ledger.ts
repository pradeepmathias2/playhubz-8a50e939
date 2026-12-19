export type Time = { active: number; watch: number };
export type Days = Record<string, Time>;

export function dayStr(d: Date) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}

export function summarize(days: Days, local: Days, now = new Date()) {
  const today = dayStr(now);
  const start = new Date(now);
  start.setDate(start.getDate() - 6);
  const weekStart = dayStr(start);
  let total = 0,
    todayS = 0,
    week = 0,
    watch = 0;
  for (const values of [days, local]) {
    for (const [day, time] of Object.entries(values)) {
      if (day > today) continue;
      total += time.active;
      watch += time.watch;
      if (day === today) todayS += time.active;
      if (day >= weekStart) week += time.active;
    }
  }
  return { total, watch, today: todayS, week };
}

// Keep a running session total. A server read subtracts acknowledged increments
// once, so a flush never causes the visible counter to jump forward or back.
export class ActivityLedger {
  local: Days = {};
  confirmed: Days = {};
  private tail = Promise.resolve();
  serialize<T>(task: () => Promise<T>) {
    const run = this.tail.then(task);
    this.tail = run.then(
      () => {},
      () => {},
    );
    return run;
  }
  add(day: string, seconds: number, watching: boolean) {
    const time = (this.local[day] ??= { active: 0, watch: 0 });
    time.active += seconds;
    if (watching) time.watch += seconds;
  }
  baseline(rows: { day: string; active_seconds: number; watch_seconds: number }[]) {
    const days: Days = {};
    for (const row of rows) {
      const saved = this.confirmed[row.day];
      days[row.day] = {
        active: row.active_seconds - (saved?.active ?? 0),
        watch: row.watch_seconds - (saved?.watch ?? 0),
      };
    }
    return days;
  }
  async flush(send: (day: string, delta: Time) => Promise<boolean>) {
    for (const [day, time] of Object.entries(this.local)) {
      const saved = (this.confirmed[day] ??= { active: 0, watch: 0 });
      const { active, watch } = time;
      while (active > saved.active) {
        const delta = {
          active: Math.min(90, active - saved.active),
          watch: Math.min(90, watch - saved.watch),
        };
        if (!(await send(day, delta))) return;
        saved.active += delta.active;
        saved.watch += delta.watch;
      }
    }
  }
}

// Monotonic clock. Discard long gaps caused by device sleep or a suspended tab.
export class ForegroundClock {
  private last: number;
  private remainder = 0;
  constructor(now: number) {
    this.last = now;
  }
  sample(now: number, active: boolean) {
    const delta = now - this.last;
    this.last = now;
    if (!active || delta > 5000 || delta < 0) return 0;
    this.remainder += delta;
    const seconds = Math.floor(this.remainder / 1000);
    this.remainder %= 1000;
    return seconds;
  }
}
