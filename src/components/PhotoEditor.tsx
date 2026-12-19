import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Images, LoaderCircle, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AccountAvatar } from "./AccountAvatar";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./ui/dialog";
import { savePhoto, photoQuery } from "@/lib/profile-photo.functions";

const center = { x: 0, y: 0, zoom: 1 };
const size = 320;

export function PhotoEditor({ userId, email }: { userId: string; email: string }) {
  const qc = useQueryClient();
  const query = photoQuery(userId);
  const { data: current, isError } = useQuery(query);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState<HTMLImageElement>();
  const [crop, setCrop] = useState(center);
  const file = useRef<HTMLInputElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef({ x: 0, y: 0 });
  const width = photo?.naturalWidth ?? 0,
    height = photo?.naturalHeight ?? 0;
  const side = Math.min(width, height) / crop.zoom;
  const bound = (n: number, length: number) =>
    Math.max((side - length) / 2, Math.min((length - side) / 2, n));
  const x = bound(crop.x, width),
    y = bound(crop.y, height);

  useEffect(() => {
    if (!photo) return;
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#121212";
    ctx.fillRect(0, 0, size, size);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(
      photo,
      (width - side) / 2 + x,
      (height - side) / 2 + y,
      side,
      side,
      0,
      0,
      size,
      size,
    );
  }, [photo, width, height, side, x, y]);

  function toggle(next: boolean) {
    if (busy) return;
    setOpen(next);
    setPhoto(undefined);
    setCrop(center);
  }

  async function choose(image: File) {
    if (
      image.size > 20 * 1024 * 1024 ||
      !image.type.startsWith("image/") ||
      image.type.includes("svg")
    ) {
      toast.error("Choose a photo up to 20 MB in a format such as JPEG or PNG.");
      return;
    }
    const url = URL.createObjectURL(image);
    setBusy(true);
    try {
      const decoded = new Image();
      decoded.src = url;
      await decoded.decode();
      setCrop(center);
      setPhoto(decoded);
    } catch {
      toast.error("This photo couldn't be opened. Try a JPEG or PNG.");
    } finally {
      URL.revokeObjectURL(url);
      setBusy(false);
    }
  }

  async function save(remove = false) {
    if (!remove && !canvas.current) return;
    setBusy(true);
    try {
      const next = remove ? null : canvas.current!.toDataURL("image/jpeg", 0.86);
      await savePhoto({ data: { account: userId, photo: next } });
      await qc.cancelQueries({ queryKey: query.queryKey });
      qc.setQueryData(query.queryKey, next);
      setOpen(false);
      setPhoto(undefined);
      toast.success(remove ? "Photo removed" : "Profile photo saved");
    } catch {
      toast.error("Couldn't update your photo. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={toggle}>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label="Edit profile photo"
          className="relative grid size-16 shrink-0 place-items-center rounded-full bg-gradient-primary font-display text-2xl font-bold uppercase text-primary-foreground shadow-glow focus-visible:ring-2 focus-visible:ring-primary"
        >
          <AccountAvatar userId={userId} email={email} />
          <span className="absolute -bottom-1 -right-1 grid size-7 place-items-center rounded-full border-2 border-background bg-white text-black">
            <Camera className="size-4" />
          </span>
        </button>
      </DialogTrigger>
      <DialogContent className="w-[calc(100%-2rem)] max-w-sm max-h-[92dvh] overflow-y-auto rounded-3xl">
        <DialogHeader>
          <DialogTitle>Profile photo</DialogTitle>
          <DialogDescription>
            {photo
              ? "Drag to reposition and use the slider to zoom."
              : "Choose a photo from your gallery. Only you can see it."}
          </DialogDescription>
        </DialogHeader>
        <div className="mx-auto grid size-[min(11rem,34dvh)] place-items-center overflow-hidden rounded-full bg-gradient-primary font-display text-6xl font-bold uppercase text-primary-foreground">
          {photo ? (
            <canvas
              ref={canvas}
              width={size}
              height={size}
              role="img"
              aria-label="Profile photo preview"
              className="size-full touch-none cursor-grab active:cursor-grabbing"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                drag.current = { x: e.clientX, y: e.clientY };
              }}
              onPointerMove={(e) => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                const scale = side / e.currentTarget.clientWidth;
                setCrop({
                  ...crop,
                  x: bound(x + (drag.current.x - e.clientX) * scale, width),
                  y: bound(y + (drag.current.y - e.clientY) * scale, height),
                });
                drag.current = { x: e.clientX, y: e.clientY };
              }}
            />
          ) : (
            <AccountAvatar userId={userId} email={email} />
          )}
        </div>
        {photo && (
          <input
            className="w-full accent-primary"
            aria-label="Zoom"
            type="range"
            min={1}
            max={3}
            step={0.02}
            value={crop.zoom}
            disabled={busy}
            onChange={(e) => setCrop({ x, y, zoom: e.target.valueAsNumber })}
          />
        )}
        {isError && !photo && (
          <p role="alert" className="text-sm text-muted-foreground">
            Your current photo couldn't be loaded.
          </p>
        )}
        <input
          ref={file}
          hidden
          type="file"
          accept="image/*"
          aria-label="Choose a photo"
          onChange={(e) => {
            const picked = e.target.files?.[0];
            e.target.value = "";
            if (picked) void choose(picked);
          }}
        />
        <Button
          className="rounded-full"
          variant={photo ? "outline" : "default"}
          disabled={busy}
          onClick={() => file.current?.click()}
        >
          {busy ? <LoaderCircle className="animate-spin" /> : <Images />}
          {photo ? "Choose another" : "Choose from gallery"}
        </Button>
        {photo ? (
          <Button className="rounded-full" disabled={busy} onClick={() => save()}>
            Save photo
          </Button>
        ) : (
          current && (
            <Button variant="ghost" disabled={busy} onClick={() => save(true)}>
              <Trash2 />
              Remove photo
            </Button>
          )
        )}
      </DialogContent>
    </Dialog>
  );
}
