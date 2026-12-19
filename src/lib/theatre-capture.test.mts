import { afterEach, expect, mock, test } from "bun:test";
import { captureProjector } from "./theatre-capture";

const previous = ["window", "navigator"].map(
  (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const,
);
afterEach(() => {
  for (const [key, saved] of previous) {
    if (saved) Object.defineProperty(globalThis, key, saved);
    else Reflect.deleteProperty(globalThis, key);
  }
});

function setup({ sound = true, connected = true } = {}) {
  const element = { isConnected: connected } as HTMLElement;
  const target = { fromElement: async (value: HTMLElement) => value };
  const video = {
    readyState: "live",
    restrictTo: mock(async (_target: HTMLElement) => {}),
    cropTo: mock(async (_target: HTMLElement) => {}),
    stop: mock(() => {}),
  };
  const audio = { stop: mock(() => {}) };
  const stream = {
    getVideoTracks: () => [video],
    getAudioTracks: () => (sound ? [audio] : []),
    getTracks: () => (sound ? [video, audio] : [video]),
  };
  const getDisplayMedia = mock(async () => stream);
  Object.defineProperty(globalThis, "window", {
    value: { RestrictionTarget: target, CropTarget: target },
    configurable: true,
  });
  Object.defineProperty(globalThis, "navigator", {
    value: { mediaDevices: { getDisplayMedia } },
    configurable: true,
  });
  return { element, stream, getDisplayMedia, audio, video };
}

test("only the player region is shared, with tab audio", async () => {
  const { element, video, stream, getDisplayMedia } = setup();
  expect(await captureProjector(element)).toBe(stream);
  expect(getDisplayMedia).toHaveBeenCalledWith(
    expect.objectContaining({ preferCurrentTab: true, systemAudio: "exclude" }),
  );
  expect(video.restrictTo).toHaveBeenCalledWith(element);
  expect(video.cropTo).not.toHaveBeenCalled();
});

test("older browsers can crop the same screen when element capture fails", async () => {
  const { element, video, stream } = setup();
  video.restrictTo.mockRejectedValueOnce(new Error());
  expect(await captureProjector(element)).toBe(stream);
  expect(video.cropTo).toHaveBeenCalledWith(element);
});

test("a wrong tab is never broadcast and its tracks are released", async () => {
  const { element, video, audio } = setup();
  video.restrictTo.mockRejectedValueOnce(new Error());
  video.cropTo.mockRejectedValueOnce(new Error());
  await expect(captureProjector(element)).rejects.toThrow("Choose this PlayHub tab");
  expect(video.stop).toHaveBeenCalledTimes(1);
  expect(audio.stop).toHaveBeenCalledTimes(1);
});

test("missing audio gives the host a retry instead of a silent show", async () => {
  const { element, video } = setup({ sound: false });
  await expect(captureProjector(element)).rejects.toThrow("Share tab audio");
  expect(video.stop).toHaveBeenCalledTimes(1);
});

test("leaving during the capture prompt releases the pending share", async () => {
  const { element, video, audio } = setup({ connected: false });
  await expect(captureProjector(element)).rejects.toThrow("unavailable");
  expect(video.stop).toHaveBeenCalledTimes(1);
  expect(audio.stop).toHaveBeenCalledTimes(1);
});
