// Peer-to-peer voice chat for a theatre room. Signalling runs over the
// realtime channel; audio flows directly between browsers (WebRTC mesh).
import type { RealtimeChannel } from "@supabase/supabase-js";

// STUN finds the public address; the free TURN relay carries audio when two
// networks (mobile data, office wifi) refuse a direct connection.
const ICE: RTCConfiguration = {
  iceServers: [
    { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
    {
      urls: [
        "turn:openrelay.metered.ca:80",
        "turn:openrelay.metered.ca:443",
        "turn:openrelay.metered.ca:443?transport=tcp",
      ],
      username: "openrelayproject",
      credential: "openrelayproject",
    },
  ],
};

type Signal =
  | { kind: "offer" | "answer"; sdp: RTCSessionDescriptionInit }
  | { kind: "ice"; candidate: RTCIceCandidateInit }
  | { kind: "hello" | "restart" };

type Sender = Pick<RealtimeChannel, "send">;

interface Peer {
  pc: RTCPeerConnection;
  sender: RTCRtpSender | null;
  // Fixed slots: [0] voice, [1] screen video, [2] movie audio. Pre-allocated on every
  // link so the host can start/stop sharing with replaceTrack (no renegotiation).
  screenSenders: RTCRtpSender[];
  remoteScreen: MediaStream;
  audio: HTMLAudioElement;
  pending: RTCIceCandidateInit[];
  queue: Promise<void>;
  retry?: ReturnType<typeof setTimeout>;
  recovery?: ReturnType<typeof setTimeout>;
}

export class VoiceMesh {
  private peers = new Map<string, Peer>();
  private track: MediaStreamTrack | null = null;
  private screen: { video: MediaStreamTrack | null; audio: MediaStreamTrack | null } = {
    video: null,
    audio: null,
  };
  /** Called with a peer's screen stream (video + movie audio) once tracks arrive. */
  onScreen?: (from: string, stream: MediaStream) => void;
  onConnected?: (ids: string[]) => void;
  onMicEnded?: () => void;
  onAudioBlocked?: () => void;
  onShareError?: () => void;
  private output = document;
  private speakerOn = true;
  private destroyed = false;
  private unlock = () => this.resumeAudio();

  constructor(
    private me: string,
    private channel: Sender,
  ) {
    // Browsers block audio until the user taps; retry playback on any tap.
    if (typeof window !== "undefined") {
      window.addEventListener("click", this.unlock);
      window.addEventListener("keydown", this.unlock);
    }
  }

  private send(to: string, data: Signal) {
    void this.channel.send({
      type: "broadcast",
      event: "signal",
      payload: { from: this.me, to, data },
    });
  }

  private reportConnections() {
    this.onConnected?.(
      [...this.peers].filter(([, p]) => p.pc.connectionState === "connected").map(([id]) => id),
    );
  }

  private makeAudio() {
    const audio = this.output.createElement("audio");
    audio.autoplay = true;
    audio.muted = !this.speakerOn;
    audio.hidden = true;
    audio.setAttribute("playsinline", "");
    this.output.body.appendChild(audio);
    return audio;
  }

  // When the host shares tab audio, keep incoming voices out of that tab's mix.
  setOutput(doc: Document) {
    this.output = doc;
    for (const p of this.peers.values()) {
      const stream = p.audio.srcObject;
      p.audio.srcObject = null;
      p.audio.remove();
      p.audio = this.makeAudio();
      p.audio.srcObject = stream;
    }
    this.resumeAudio();
  }

  private resumeAudio() {
    if (!this.speakerOn) return;
    for (const p of this.peers.values())
      if (p.audio.srcObject && p.audio.paused) {
        void p.audio.play().catch((e) => {
          if (!this.destroyed && e.name === "NotAllowedError" && this.speakerOn)
            this.onAudioBlocked?.();
        });
      }
  }

  private drop(id: string) {
    const p = this.peers.get(id);
    if (!p) return;
    clearTimeout(p.retry);
    clearTimeout(p.recovery);
    p.pc.onconnectionstatechange = null;
    p.pc.onicecandidate = null;
    p.pc.ontrack = null;
    p.pc.close();
    p.audio.srcObject = null;
    p.audio.remove();
    this.peers.delete(id);
    if (!this.destroyed) this.reportConnections();
  }

  private ensurePeer(id: string, initiator = false): Peer {
    const existing = this.peers.get(id);
    if (existing) return existing;
    const pc = new RTCPeerConnection(ICE);
    // Only the caller creates the audio slot; the answerer adopts the one in the offer,
    // otherwise its microphone would sit on an unused second slot and never be heard.
    let sender: RTCRtpSender | null = null;
    let screenSenders: RTCRtpSender[] = [];
    if (initiator) {
      const transceiver = pc.addTransceiver("audio", { direction: "sendrecv" });
      sender = transceiver.sender;
      if (this.track) {
        void sender.replaceTrack(this.track).catch(() => {
          if (this.peers.get(id)?.pc === pc) this.reconnect(id);
        });
      }
      const v = pc.addTransceiver("video", { direction: "sendrecv" });
      const a = pc.addTransceiver("audio", { direction: "sendrecv" });
      screenSenders = [v.sender, a.sender];
      this.applyScreen(screenSenders);
    }
    const remoteScreen = new MediaStream();
    const audio = this.makeAudio();
    pc.ontrack = (e) => {
      const slot = pc.getTransceivers().indexOf(e.transceiver);
      // Hint only. The browser can grow its buffer when the network needs it.
      if ("jitterBufferTarget" in e.receiver) {
        try {
          e.receiver.jitterBufferTarget = slot === 0 ? 25 : 45;
        } catch {
          /* unsupported */
        }
      }
      if (slot === 0) {
        peer.audio.srcObject = new MediaStream([e.track]);
        this.resumeAudio();
      } else {
        remoteScreen.addTrack(e.track);
        this.onScreen?.(id, remoteScreen);
      }
    };
    pc.onicecandidate = (e) => {
      if (e.candidate) this.send(id, { kind: "ice", candidate: e.candidate.toJSON() });
    };
    const peer: Peer = {
      pc,
      sender,
      screenSenders,
      remoteScreen,
      audio,
      pending: [],
      queue: Promise.resolve(),
    };
    pc.onconnectionstatechange = () => {
      this.reportConnections();
      clearTimeout(peer.recovery);
      if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
        peer.recovery = setTimeout(
          () => {
            if (this.destroyed || this.peers.get(id) !== peer) return;
            this.reconnect(id);
          },
          pc.connectionState === "failed" ? 600 : 4000,
        );
      }
    };
    this.peers.set(id, peer);
    return peer;
  }

  private async call(id: string) {
    const peer = this.ensurePeer(id, true);
    try {
      const offer = await peer.pc.createOffer();
      await peer.pc.setLocalDescription(offer);
      if (this.peers.get(id) !== peer) return;
      this.send(id, { kind: "offer", sdp: offer });
    } catch {
      if (this.peers.get(id) !== peer) return;
      this.drop(id);
      return;
    }
    // If the offer or answer got lost, try again.
    clearTimeout(peer.retry);
    peer.retry = setTimeout(() => {
      if (this.peers.get(id) === peer && peer.pc.signalingState === "have-local-offer") {
        this.drop(id);
        void this.call(id);
      }
    }, 6000);
  }

  /** Call with the current member list; the smaller id starts each connection. */
  async syncMembers(ids: string[]) {
    if (this.destroyed) return;
    const others = new Set(ids.filter((i) => i !== this.me));
    for (const id of [...this.peers.keys()]) if (!others.has(id)) this.drop(id);
    for (const id of others) {
      if (this.peers.has(id)) continue;
      if (this.me < id) void this.call(id);
      else this.send(id, { kind: "hello" }); // ask the other side to (re)call us
    }
  }

  handleSignal(from: string, data: Signal) {
    if (this.destroyed || !data || from === this.me) return Promise.resolve();
    if (data.kind === "restart") {
      if (this.me < from) this.reconnect(from);
      return Promise.resolve();
    }
    if (data.kind === "hello") {
      if (this.me < from) {
        const p = this.peers.get(from);
        if (!p || p.pc.connectionState === "failed" || p.pc.connectionState === "closed") {
          this.drop(from);
          return this.call(from);
        }
      }
      return Promise.resolve();
    }
    if (data.kind === "offer") {
      if (this.me < from) return Promise.resolve();
      // A fresh offer means the other side restarted; start clean.
      const old = this.peers.get(from);
      if (old && old.pc.signalingState !== "stable") this.drop(from);
      else if (old && old.pc.remoteDescription) this.drop(from);
    }
    // A late answer or ICE candidate cannot create an empty caller with no senders.
    if (this.me < from && !this.peers.has(from)) return Promise.resolve();
    const peer = this.ensurePeer(from);
    // Process signals one at a time so ICE candidates never race the offer/answer.
    peer.queue = peer.queue.then(() => this.process(peer, from, data)).catch(() => {});
    return peer.queue;
  }

  private async process(peer: Peer, from: string, data: Signal) {
    const { pc } = peer;
    if (data.kind === "offer") {
      await pc.setRemoteDescription(data.sdp);
      const ts = pc.getTransceivers();
      for (const x of ts) x.direction = "sendrecv";
      if (ts[0]) {
        peer.sender = ts[0].sender;
        if (this.track) await ts[0].sender.replaceTrack(this.track);
      }
      if (ts[1] && ts[2]) {
        peer.screenSenders = [ts[1].sender, ts[2].sender];
        this.applyScreen(peer.screenSenders);
      }
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.send(from, { kind: "answer", sdp: answer });
    } else if (data.kind === "answer") {
      if (pc.signalingState !== "have-local-offer") return;
      await pc.setRemoteDescription(data.sdp);
      clearTimeout(peer.retry);
    } else if (data.kind === "ice") {
      if (!pc.remoteDescription) {
        peer.pending.push(data.candidate);
        return;
      }
      await pc.addIceCandidate(data.candidate).catch(() => {});
      return;
    } else return;
    for (const c of peer.pending.splice(0)) await pc.addIceCandidate(c).catch(() => {});
  }

  async setMic(on: boolean): Promise<boolean> {
    if (on && !this.track) {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      const track = stream.getAudioTracks()[0];
      if (!track || this.destroyed) {
        stream.getTracks().forEach((t) => t.stop());
        return false;
      }
      this.track = track;
      track.onended = () => {
        if (this.track !== track) return;
        this.track = null;
        this.onMicEnded?.();
      };
    } else if (!on) {
      this.track?.stop();
      this.track = null;
    }
    try {
      await Promise.all([...this.peers.values()].map((p) => p.sender?.replaceTrack(this.track)));
    } catch (error) {
      this.track?.stop();
      this.track = null;
      throw error;
    }
    this.resumeAudio();
    return !!this.track;
  }

  private applyScreen(senders: RTCRtpSender[]) {
    if (senders.length < 2) return;
    const video = this.screen.video;
    void Promise.all([
      senders[0].replaceTrack(video),
      senders[1].replaceTrack(this.screen.audio),
    ]).catch(() => {
      if (
        video &&
        this.screen.video === video &&
        !this.destroyed &&
        [...this.peers.values()].some((p) => p.screenSenders === senders)
      )
        this.onShareError?.();
    });
  }

  /** Host only: send this stream (shared tab) to everyone, or null to stop. */
  setScreen(stream: MediaStream | null) {
    this.screen = {
      video: stream?.getVideoTracks()[0] ?? null,
      audio: stream?.getAudioTracks()[0] ?? null,
    };
    for (const p of this.peers.values()) this.applyScreen(p.screenSenders);
  }

  /** The screen stream received from a given peer (may have no live tracks). */
  screenFrom(id: string): MediaStream | null {
    for (const [k, p] of this.peers) if (k.startsWith(id + ":") || k === id) return p.remoteScreen;
    return null;
  }

  setSpeaker(on: boolean) {
    this.speakerOn = on;
    for (const p of this.peers.values()) p.audio.muted = !on;
    this.resumeAudio();
  }

  reconnect(id: string) {
    if (this.destroyed || id === this.me) return;
    this.drop(id);
    if (this.me < id) void this.call(id);
    else this.send(id, { kind: "restart" });
  }

  /** For diagnostics/tests. */
  stats() {
    return [...this.peers.entries()].map(([id, p]) => ({
      id,
      state: p.pc.connectionState,
      hasAudio: !!p.audio.srcObject,
    }));
  }

  destroy() {
    this.destroyed = true;
    if (typeof window !== "undefined") {
      window.removeEventListener("click", this.unlock);
      window.removeEventListener("keydown", this.unlock);
    }
    for (const id of [...this.peers.keys()]) this.drop(id);
    this.track?.stop();
    this.track = null;
  }
}
