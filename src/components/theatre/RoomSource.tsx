import { useState } from "react";
import { Server, Check, Link2 } from "lucide-react";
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
  choose,
}: {
  show: Show;
  choose: (source: number, url: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [error, setError] = useState(false);
  const selectSource = (source: number, video: string | null) => {
    choose(source, video);
    setOpen(false);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        setError(false);
        setUrl(show.video ?? "");
      }}
    >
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
          Everyone opens the same player after the countdown. With these servers, each viewer
          controls their own playback.
        </DialogDescription>
        <div className="flex gap-2">
          {["Main server", "Backup server"].map((label, i) => (
            <button
              key={label}
              onClick={() => selectSource(i, null)}
              aria-pressed={!show.video && show.source === i}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/10 py-3 text-sm aria-pressed:border-primary/60 aria-pressed:text-primary"
            >
              {!show.video && show.source === i && <Check className="size-4" />}
              {label}
            </button>
          ))}
        </div>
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
      </DialogContent>
    </Dialog>
  );
}
