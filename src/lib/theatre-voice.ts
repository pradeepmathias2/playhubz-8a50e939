// Peer-to-peer voice chat for a theatre room. Signalling runs over the
// realtime channel; audio flows directly between browsers (WebRTC mesh).
import type { RealtimeChannel } from "@supabase/supabase-js";

const ICE: RTCConfiguration = {
  iceServers: [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }],
};

type Signal =
  | { kind: "offer" | "answer"; sdp: RTCSessionDescriptionInit }
  | { kind: "ice"; candidate: RTCIceCandidateInit };

interface Peer {
  pc: RTCPeerConnection;
  sender: RTCRtpSender;
  audio: HTMLAudioElement;
  pending: RTCIceCandidateInit[];
}

export class VoiceMesh {
  private peers = new Map<string, Peer>();
  private track: MediaStreamTrack | null = null;
  private speakerOn = true;

  constructor(private me: string, private channel: RealtimeChannel) {}

  private send(to: string, data: Signal) {
    void this.channel.send({ type: "broadcast", event: "signal", payload: { from: this.me, to, data } });
  }

  private ensurePeer(id: string): Peer {
    const existing = this.peers.get(id);
    if (existing) return existing;
    const pc = new RTCPeerConnection(ICE);
    const transceiver = pc.addTransceiver("audio", { direction: "sendrecv" });
    if (this.track) void transceiver.sender.replaceTrack(this.track);
    const audio = new Audio();
    audio.autoplay = true;
    audio.muted = !this.speakerOn;
    pc.ontrack = (e) => {
      audio.srcObject = e.streams[0] ?? new MediaStream([e.track]);
      void audio.play().catch(() => {});
    };
    pc.onicecandidate = (e) => {
      if (e.candidate) this.send(id, { kind: "ice", candidate: e.candidate.toJSON() });
    };
    const peer: Peer = { pc, sender: transceiver.sender, audio, pending: [] };
    this.peers.set(id, peer);
    return peer;
  }

  /** Call with the current member list; the smaller id starts each connection. */
  async syncMembers(ids: string[]) {
    const others = new Set(ids.filter((i) => i !== this.me));
    for (const [id, peer] of this.peers) {
      if (!others.has(id)) {
        peer.pc.close();
        peer.audio.srcObject = null;
        this.peers.delete(id);
      }
    }
    for (const id of others) {
      if (this.peers.has(id) || this.me > id) continue;
      const peer = this.ensurePeer(id);
      const offer = await peer.pc.createOffer();
      await peer.pc.setLocalDescription(offer);
      this.send(id, { kind: "offer", sdp: offer });
    }
  }

  async handleSignal(from: string, data: Signal) {
    const peer = this.ensurePeer(from);
    const { pc } = peer;
    if (data.kind === "offer") {
      await pc.setRemoteDescription(data.sdp);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.send(from, { kind: "answer", sdp: answer });
    } else if (data.kind === "answer") {
      if (pc.signalingState === "have-local-offer") await pc.setRemoteDescription(data.sdp);
    } else {
      const cand = (data as { candidate: RTCIceCandidateInit }).candidate;
      if (!pc.remoteDescription) { peer.pending.push(cand); return; }
      await pc.addIceCandidate(cand).catch(() => {});
      return;
    }
    for (const c of peer.pending.splice(0)) await pc.addIceCandidate(c).catch(() => {});
  }

  async setMic(on: boolean): Promise<boolean> {
    if (on && !this.track) {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      this.track = stream.getAudioTracks()[0] ?? null;
      for (const p of this.peers.values()) await p.sender.replaceTrack(this.track);
    }
    if (this.track) this.track.enabled = on;
    return on;
  }

  setSpeaker(on: boolean) {
    this.speakerOn = on;
    for (const p of this.peers.values()) {
      p.audio.muted = !on;
      if (on) void p.audio.play().catch(() => {});
    }
  }

  destroy() {
    for (const p of this.peers.values()) { p.pc.close(); p.audio.srcObject = null; }
    this.peers.clear();
    this.track?.stop();
    this.track = null;
  }
}
