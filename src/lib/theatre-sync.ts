// Clock values are milliseconds on the host. Video positions are in seconds.
export interface Show {
  at: number;
  started: boolean;
  source: number;
  mode?: "party" | "file";
  rate?: number;
  video: string | null;
  startAt: number;
  cueAt: number;
  position: number;
  playing: boolean;
  sampledAt: number;
}

export const IDLE: Show = {
  at: 0,
  started: false,
  source: 0,
  video: null,
  startAt: 0,
  cueAt: 0,
  position: 0,
  playing: false,
  sampledAt: 0,
};

export function publicVideo(value: unknown): string | null {
  if (typeof value !== "string" || !value || value.length > 1024) return null;
  try {
    const u = new URL(value);
    if (
      u.protocol !== "https:" ||
      u.password ||
      u.username ||
      u.search ||
      u.hash ||
      u.port ||
      !/\.(mp4|webm)$/i.test(u.pathname) ||
      !/\.[a-z]{2,}$/i.test(u.hostname) ||
      /\.(localhost|internal|local|home|lan)$/i.test(u.hostname)
    )
      return null;
    return u.href;
  } catch {
    return null;
  }
}

// Only numeric catalogue selections or a direct video resource are understood.
// In particular a room event can never choose an iframe URL.
export function validShow(s: Show | null | undefined): s is Show {
  return (
    !!s &&
    typeof s.started === "boolean" &&
    typeof s.playing === "boolean" &&
    [s.at, s.startAt, s.cueAt, s.position, s.sampledAt].every(
      (n) => Number.isFinite(n) && n >= 0,
    ) &&
    (s.rate === undefined || (Number.isFinite(s.rate) && s.rate > 0 && s.rate <= 4)) &&
    (s.mode === undefined ||
      ((s.mode === "party" || s.mode === "file") && s.video === null && s.source === 0)) &&
    (s.source === 0 || s.source === 1) &&
    (s.video === null || publicVideo(s.video) === s.video)
  );
}

export function launch(show: Show, now: number, group: boolean): Show {
  const startAt = now + (group ? 3000 : 0);
  return {
    ...show,
    at: Math.max(now, show.at + 1),
    started: true,
    startAt,
    cueAt: 0,
    position: 0,
    playing: !show.video && !show.mode,
    sampledAt: startAt,
  };
}

export function positionAt(show: Show, now: number) {
  const elapsed = show.playing ? Math.max(0, now - show.sampledAt) / 1000 : 0;
  return show.position + elapsed * (show.rate ?? 1);
}

export function correction(delta: number, playing: boolean) {
  if (Math.abs(delta) > (playing ? 0.45 : 0.045)) return { seek: true, speed: 1 };
  const nudge = playing && Math.abs(delta) > 0.06 ? Math.sign(delta) * 0.04 : 0;
  return { seek: false, speed: 1 + nudge };
}

// Prefer the least delayed sample from the most recent measurements, so
// devices with inaccurate system clocks can launch together.
export class RoomClock {
  private samples: { rtt: number; offset: number }[] = [];
  observe(sent: number, received: number, host: number) {
    const rtt = received - sent;
    // A suspended tab or busy GPU can delay one leg by seconds. Treating
    // that delay as clock skew would send a late viewer ahead of the host.
    if (!Number.isFinite(host) || !Number.isFinite(rtt) || rtt < 0 || rtt > 600) return;
    this.samples.push({ rtt, offset: host - (sent + received) / 2 });
    this.samples = this.samples.slice(-5);
  }
  get offset() {
    return this.samples.reduce((best, current) => (current.rtt < best.rtt ? current : best), {
      rtt: Infinity,
      offset: 0,
    }).offset;
  }
}

export interface PlayerStatus {
  ready: boolean;
  controlState: string;
  currentTime: number;
  duration: number;
  playing: boolean;
  buffering: boolean;
}

export function transport(show: Show, now: number, status: PlayerStatus) {
  if (
    !status.ready ||
    !["playing", "paused"].includes(status.controlState) ||
    status.buffering ||
    !Number.isFinite(status.currentTime) ||
    !Number.isFinite(status.duration) ||
    status.duration <= 0
  )
    return;
  const goal = Math.min(status.duration, positionAt(show, now));
  const play = show.playing && goal < status.duration;
  if (!play && status.playing) return { command: "pause" };
  if (Math.abs(goal - status.currentTime) > (play ? 0.65 : 0.08))
    return { command: "seek", time: goal };
  if (play && !status.playing) return { command: "play" };
}

// Treat the actual host media events as authoritative. Holding the clock while
// loading prevents guests from running ahead of an autoplay prompt or a stall.
export function sampleShow(
  show: Show,
  position: number,
  playing: boolean,
  now: number,
  rate = 1,
): Show {
  if (!show.started || !Number.isFinite(position) || position < 0) return show;
  const speed = Number.isFinite(rate) && rate > 0 && rate <= 4 ? rate : 1;
  if (!playing && !show.playing && position === show.position) return show;
  return {
    ...show,
    at: Math.max(now, show.at + 1),
    sampledAt: now,
    position,
    playing,
    rate: speed,
  };
}
