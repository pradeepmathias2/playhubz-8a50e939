import { useEffect, useRef } from "react";
import { PARTY_ORIGIN, partyUrl, type PlayerTarget } from "@/lib/embed";
import { transport, type Show } from "@/lib/theatre-sync";

// https://docs.vidfast.vc/api/watch-party
// Never forward raw messages, player URLs or provider tokens through the room.
export function PartyPlayer(props: {
  target: PlayerTarget;
  host: boolean;
  show: Show;
  offset: number;
  onSample: (position: number, playing: boolean, rate?: number) => void;
  onNotice: (message: string) => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const src = partyUrl(props.target);
  const refresh = useRef<() => void>(undefined);
  useEffect(() => {
    const player = frame.current!;
    const { host, target, onNotice } = latest.current;
    let sequence = 0;
    let pending: { id: number; command: string; sent: number } | undefined;
    let statusId = 0;
    let ready = false;
    let stopped = false;
    let lastReport = 0;
    let lastSeek = 0;
    const fail = (message: string) => {
      stopped = true;
      onNotice(message);
      if (host) latest.current.onSample(latest.current.show.position, false);
    };
    const timeout = window.setTimeout(() => {
      if (!ready)
        onNotice("Player is slow to respond. The host can end the show and change source.");
    }, 12000);
    const send = (command: string, time?: number) => {
      const requestId = ++sequence;
      if (command === "getStatus") statusId = requestId;
      else pending = { id: requestId, command, sent: Date.now() };
      player.contentWindow?.postMessage(
        {
          playerId: "theatre",
          command,
          requestId,
          ...(time === undefined ? {} : { time }),
        },
        PARTY_ORIGIN,
      );
    };
    const read = () => {
      if (stopped || !ready) return;
      if (pending) {
        if (Date.now() - pending.sent > 8000)
          fail("No reply from the player. Use the player controls or change source.");
        return;
      }
      send("getStatus");
    };
    const receive = (event: MessageEvent) => {
      if (
        stopped ||
        event.origin !== PARTY_ORIGIN ||
        event.source !== player.contentWindow ||
        event.data?.type !== "PLAYER_EVENT"
      )
        return;
      const data = event.data.data;
      if (data?.playerId !== "theatre") return;
      if (data.event === "error" && data.fatal)
        return fail("Player unavailable. End the show to change source.");
      if (data.event === "commandresult") {
        if (!pending || data.requestId !== pending.id || data.command !== pending.command) return;
        pending = undefined;
        if (!data.ok) {
          if (["interaction_required", "ad_pending", "autoplay_blocked"].includes(data.code)) {
            onNotice("Press play inside the player to follow the host.");
            ready = false;
          } else fail("Sync unavailable on this site. Use a synced link or file instead.");
        } else if (data.command !== "seek") read();
        return;
      }
      if (data.event === "ready" && data.stage === "bridge") {
        send("getStatus");
        return;
      }
      if (data.event === "playerstatus" && data.requestId !== statusId) return;
      if (
        ![
          "ready",
          "playerstatus",
          "controlstatechange",
          "timeupdate",
          "pause",
          "play",
          "seeked",
          "ended",
          "buffering",
          "ratechange",
        ].includes(data.event)
      )
        return;
      if (
        String(data.tmdbId) !== String(target.id) ||
        data.mediaType !== target.mediaType ||
        (target.mediaType === "tv" &&
          (data.season !== (target.season ?? 1) || data.episode !== (target.episode ?? 1)))
      )
        return;
      ready = !!data.ready;
      const allowed = ready && ["playing", "paused"].includes(data.controlState);
      if (!allowed) {
        onNotice(
          ["interaction_required", "ad_pending"].includes(data.controlState)
            ? "Follow the prompt inside the player to join."
            : "Waiting for the player…",
        );
        if (host) latest.current.onSample(latest.current.show.position, false);
        return;
      }
      if (
        !Number.isFinite(data.currentTime) ||
        data.currentTime < 0 ||
        typeof data.playing !== "boolean"
      )
        return;
      const now = Date.now();
      if (host) {
        onNotice(data.buffering ? "Buffering · Room paused" : "Your playback controls the room");
        if (data.event !== "timeupdate" || now - lastReport > 1800) {
          lastReport = now;
          latest.current.onSample(
            data.currentTime,
            data.playing && !data.buffering,
            data.playbackRate,
          );
        }
        return;
      }
      if (pending || data.buffering) return;
      if (data.event === "seeked") lastSeek = 0;
      const { show, offset } = latest.current;
      const next = transport(show, now + offset, data);
      if (!next) {
        onNotice("Following the host");
        return;
      }
      if (now - lastSeek < 1500) return;
      if (next.command === "seek") lastSeek = now;
      onNotice("Catching up to the host…");
      send(next.command, next.time);
    };
    refresh.current = read;
    window.addEventListener("message", receive);
    document.addEventListener("visibilitychange", read);
    const poll = window.setInterval(read, 3500);
    onNotice("Opening the watch party…");
    player.src = src;
    return () => {
      refresh.current = undefined;
      window.clearTimeout(timeout);
      window.clearInterval(poll);
      window.removeEventListener("message", receive);
      document.removeEventListener("visibilitychange", read);
    };
  }, [src, props.host]);
  useEffect(() => {
    if (!props.host) refresh.current?.();
  }, [props.host, props.show.at, props.offset]);
  return (
    <iframe
      ref={frame}
      title={props.target.title}
      className="size-full border-0"
      allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
      referrerPolicy="strict-origin-when-cross-origin"
    />
  );
}
