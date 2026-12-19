import { test, expect } from "bun:test";
import { isTelevision, neighbor, remoteKey } from "./tv-navigation";

test("detects TV browsers without enabling the remote on phones or desktops", () => {
  for (const ua of [
    "Mozilla/5.0 (SMART-TV; Linux; Tizen 7.0)",
    "Mozilla/5.0 (Web0S; Linux/SmartTV)",
    "Mozilla/5.0 (Linux; Android 11; BRAVIA 4K)",
    "Mozilla/5.0 (Linux; Android 9; AFTMM)",
    "Android TV",
    "Chrome/110 PlayHubTV/1.1",
  ])
    expect(isTelevision(ua)).toBe(true);
  for (const ua of [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
    "Mozilla/5.0 (Linux; Android 13; SM-G991B) Mobile Safari/537.36",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X)",
  ])
    expect(isTelevision(ua)).toBe(false);
});

test("maps remote-only key codes and preserves native keyboard events", () => {
  expect(remoteKey("Unidentified", 10009)).toBe("GoBack");
  expect(remoteKey("", 461)).toBe("GoBack");
  expect(remoteKey("", 23)).toBe("Select");
  expect(remoteKey("Enter", 13)).toBe("Enter");
  expect(remoteKey("Unidentified", 13)).toBe("Select");
  expect(remoteKey("Unidentified", 37)).toBe("ArrowLeft");
  expect(remoteKey("Escape", 27)).toBe("Escape");
});

const card = (x: number, y: number, height = 210) => ({ x, y, height });
test("left and right stay on the current shelf and can reveal an offscreen card", () => {
  const from = card(940, 250);
  const next = card(1120, 250);
  const adjacent = card(968, 510);
  const targets = [from, adjacent, next];
  expect(neighbor(from, targets, "ArrowRight", 1024)).toBe(next);
  expect(neighbor(from, targets, "ArrowLeft", 1024)).toBeUndefined();
  expect(neighbor(next, targets, "ArrowLeft", 1024)).toBe(from);
});

test("up and down prefer a visible card in the same column", () => {
  const from = card(950, 200);
  const down = card(820, 460);
  const up = card(890, 32, 42);
  const targets = [from, card(500, 460), card(1028, 460), card(950, 720), down, up];
  expect(neighbor(from, targets, "ArrowDown", 1024)).toBe(down);
  expect(neighbor(from, targets, "ArrowUp", 1024)).toBe(up);
});

test("the differently sized hero buttons and thumbnails form one horizontal line", () => {
  const action = card(300, 360, 48);
  const preview = card(575, 337, 94);
  const top = card(340, 52, 48);
  const targets = [action, preview, top];
  expect(neighbor(action, targets, "ArrowRight", 1024)).toBe(preview);
  expect(neighbor(action, targets, "ArrowUp", 1024)).toBe(top);
  expect(neighbor(preview, targets, "ArrowLeft", 1024)).toBe(action);
});
