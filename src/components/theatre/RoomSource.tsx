import { useEffect, useState } from "react";
import { Server, Check, Link2, FileVideo } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { publicVideo, type Show } from "@/lib/theatre-sync";

export function RoomSource({
  show,
  open,
  onOpenChange,
  choose,
  selectFile,
  partyEnabled,
}: {
  show: Show;
  open: boolean;
  onOpenChange: (value: boolean) => void;
  choose: (source: number, url: string | null, mode?: Show["mode"]) => void;
  selectFile: (file: File) => void;
  partyEnabled: boolean;
}) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState(false);
  useEffect(() => {
    if (open) {
      setError(false);
      setUrl(show.video ?? "");
    }
  }, [open, show.video]);
  const selectSource = (source: number, video: string | null, mode?: Show["mode"]) => {
    choose(source, video, mode);
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger
        title="Playback source"
        aria-label="Playback source"
        className="flex size-11 items-center justify-center gap-2 rounded-full glass sm:size-12 lg:w-auto lg:px-4"
      >
        <Server className="size-5" />
        <span className="hidden text-sm lg:inline">Source</span>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] w-[min(92vw,26rem)] overflow-y-auto rounded-2xl">
        <DialogTitle>Playback source</DialogTitle>
        <DialogDescription>
          Choose a synced source to control play, pause and seeking for everyone.
        </DialogDescription>
        {partyEnabled && (
          <button
            type="button"
            onClick={() => selectSource(0, null, "party")}
            aria-pressed={show.mode === "party"}
            className="rounded-xl border border-white/20 px-4 py-3 text-left font-semibold aria-pressed:border-primary aria-pressed:text-primary"
          >
            Watch party · Current title
          </button>
        )}
        {"captureStream" in HTMLVideoElement.prototype &&
          typeof RTCPeerConnection !== "undefined" && (
            <div>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-full border border-white/20 px-4 py-3 text-sm font-bold focus-within:ring-2 focus-within:ring-primary">
                <FileVideo className="size-4 text-primary" />
                Play a file for everyone
                <input
                  type="file"
                  accept="video/mp4,video/webm"
                  className="sr-only"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) {
                      selectFile(file);
                      onOpenChange(false);
                    }
                  }}
                />
              </label>
              <p className="mt-2 text-sm text-muted-foreground">
                Stream a video you can share directly from this device to everyone with the room
                code. Keep this tab open.
              </p>
            </div>
          )}
        <form
          className="space-y-3 border-t border-white/10 pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            const video = publicVideo(url.trim());
            if (!video) return setError(true);
            selectSource(0, video);
          }}
        >
          <h3 className="flex items-center gap-2 font-semibold">
            <Link2 className="size-4 text-primary" /> Synced video link
          </h3>
          <p className="text-sm text-muted-foreground">
            For shared play, pause and seeking, use a public MP4 or WebM link you can share.
            Everyone in the room can see the URL.
          </p>
          <input
            type="url"
            placeholder="https://…/movie.mp4"
            value={url}
            aria-label="Video link"
            required
            maxLength={1024}
            onChange={(e) => {
              setUrl(e.target.value);
              setError(false);
            }}
            className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-3 text-sm"
          />
          {error && (
            <p role="alert" className="text-sm text-red-300">
              Use a public HTTPS link ending in .mp4 or .webm without credentials or query
              parameters.
            </p>
          )}
          <button
            type="submit"
            className="w-full rounded-full bg-primary px-5 py-3 text-sm font-bold text-primary-foreground"
          >
            Use synced video
          </button>
        </form>
        <p className="border-t border-white/10 pt-4 text-sm text-muted-foreground">
          Countdown only · Each viewer controls playback on these servers.
        </p>
        <div className="flex gap-2">
          {["Main server", "Backup server"].map((label, i) => (
            <button
              key={label}
              onClick={() => selectSource(i, null)}
              aria-pressed={!show.mode && !show.video && show.source === i}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/10 py-3 text-sm aria-pressed:border-primary/60 aria-pressed:text-primary"
            >
              {!show.mode && !show.video && show.source === i && <Check className="size-4" />}
              {label}
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
