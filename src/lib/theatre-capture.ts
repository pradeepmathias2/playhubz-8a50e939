// Cross-origin players expose no reliable clock or seek API. Share a single
// projected picture, and never send uncropped tab frames to the room.
type CaptureTarget = { fromElement(element: Element): Promise<unknown> };
type RegionTrack = MediaStreamTrack & {
  restrictTo?: (target: unknown) => Promise<void>;
  cropTo?: (target: unknown) => Promise<void>;
};

export async function captureProjector(element: HTMLElement) {
  const browser = window as Window & {
    RestrictionTarget?: CaptureTarget;
    CropTarget?: CaptureTarget;
  };
  if (
    !navigator.mediaDevices?.getDisplayMedia ||
    !(browser.RestrictionTarget || browser.CropTarget)
  ) {
    throw new Error("Host from desktop Chrome or Edge to share the movie with friends.");
  }
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: {
      displaySurface: "browser",
      frameRate: { ideal: 30, max: 30 },
      height: { ideal: 1080 },
    },
    audio: { suppressLocalAudioPlayback: false },
    preferCurrentTab: true,
    selfBrowserSurface: "include",
    surfaceSwitching: "exclude",
    monitorTypeSurfaces: "exclude",
    systemAudio: "exclude",
  } as DisplayMediaStreamOptions);
  try {
    const track = stream.getVideoTracks()[0] as RegionTrack | undefined;
    if (!track || !element.isConnected || track.readyState !== "live") {
      throw new Error("The movie screen is unavailable. Try sharing again.");
    }
    if (!stream.getAudioTracks().length) {
      throw new Error("Select this theatre tab and turn on Share tab audio.");
    }
    track.contentHint = "motion";
    if (browser.RestrictionTarget && track.restrictTo) {
      try {
        await track.restrictTo(await browser.RestrictionTarget.fromElement(element));
        return stream;
      } catch {
        /* Region Capture is also supported on older Chromium releases. */
      }
    }
    if (browser.CropTarget && track.cropTo) {
      try {
        await track.cropTo(await browser.CropTarget.fromElement(element));
        return stream;
      } catch {
        /* The user may have selected the wrong surface. */
      }
    }
    throw new Error("Choose this PlayHub tab so only the movie screen is shared.");
  } catch (error) {
    stream.getTracks().forEach((t) => t.stop());
    throw error;
  }
}

// Tab capture mixes every sound played in that tab. Create remote voice
// elements in a separate, user-opened window so guests never hear themselves.
export function openVoiceWindow() {
  const panel = window.open("", "_blank", "popup,width=340,height=170");
  if (!panel) return null;
  const doc = panel.document;
  doc.title = "PlayHub · Friends audio";
  doc.body.style.cssText = "background:#101012;color:#f6f6f6;font:15px/1.45 system-ui;margin:22px";
  const title = doc.createElement("strong");
  title.textContent = "PlayHub  /  Friends audio";
  title.style.color = "#c2ef36";
  const text = doc.createElement("p");
  text.textContent =
    "Keep this window open to hear friends without adding their voices to the movie. You can minimize it.";
  doc.body.append(title, text);
  return panel;
}
