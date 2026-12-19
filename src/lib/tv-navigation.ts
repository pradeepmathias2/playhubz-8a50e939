// Screen size alone cannot distinguish a television from a desktop monitor.
export function isTelevision(ua: string) {
  return /PlayHubTV|Smart[\s_-]?TV|HbbTV|NetCast|Web0S|WebOS\.TV|Tizen.+TV|TV.+Tizen|BRAVIA|Android[ -]TV|GoogleTV|\bAFT[A-Z0-9]+\b|\bCrKey\b|\bViera\b|VIDAA|Roku\/|\bTV Safari\b/i.test(
    ua,
  );
}

export type Direction = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";

export function remoteKey(key: string, code: number) {
  switch (code) {
    case 37:
      return "ArrowLeft";
    case 38:
      return "ArrowUp";
    case 39:
      return "ArrowRight";
    case 40:
      return "ArrowDown";
    case 13:
      return key === "Enter" ? key : "Select";
    case 23:
      return "Select";
    case 461: // webOS
    case 10009: // Tizen
      return "GoBack";
    default:
      return key;
  }
}

export type Target = { x: number; y: number; height: number };

// Overlapping rows (e.g. the hero's large previews and shorter action buttons)
// form one line. Across lines, stay in the closest visible column.
export function neighbor<T extends Target>(
  from: T,
  targets: T[],
  key: Direction,
  viewport: number,
) {
  const horizontal = key === "ArrowLeft" || key === "ArrowRight";
  const sign = key === "ArrowLeft" || key === "ArrowUp" ? -1 : 1;
  let best: T | undefined;
  let score = Infinity;
  for (const target of targets) {
    const dx = target.x - from.x;
    const dy = target.y - from.y;
    if (sign * (horizontal ? dx : dy) <= 1) continue;
    const sameLine = Math.abs(dy) < (target.height + from.height) / 2 - 1;
    if (horizontal !== sameLine) continue;
    if (!horizontal && (target.x < 0 || target.x > viewport)) continue;
    const distance = horizontal
      ? Math.abs(dx) + Math.abs(dy) * 0.25
      : Math.abs(dy) + Math.abs(dx) * 0.4;
    if (distance < score) {
      best = target;
      score = distance;
    }
  }
  return best;
}
