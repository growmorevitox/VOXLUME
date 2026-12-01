"use client";

/**
 * VOXLUME speaker: queues text chunks → /api/tts (ElevenLabs MP3 stream) →
 * <audio> routed through a Web Audio AnalyserNode so the orb can react to
 * real amplitude. The next chunk is fetched while the current one plays.
 * No key / errors fall back to the browser's speechSynthesis.
 */
type Fetched = { kind: "mp3"; res: Response } | { kind: "browser"; reason?: string };

interface Item {
  text: string;
  audio: Promise<Fetched>;
  ctrl: AbortController;
}

export class Speaker {
  rate = 1;
  onSpeaking?: (v: boolean) => void;
  onError?: (msg: string) => void;
  onWord?: (text: string) => void;

  private ctx?: AudioContext;
  private analyser?: AnalyserNode;
  private el?: HTMLAudioElement;
  private data?: Uint8Array<ArrayBuffer>;
  private queue: Item[] = [];
  private pumping = false;
  private gen = 0;
  private browserSpeaking = false;
  private t0 = 0;
  private warned = false;
  private _speaking = false;
  private peak = 0.08;
  /** Resolves the in-flight playback promise (stop() must never leave pump() hanging). */
  private endCurrent?: () => void;

  get speaking() {
    return this._speaking;
  }

  /** Call from a user gesture so autoplay is allowed later (iOS/Safari/Chrome). */
  unlock() {
    if (typeof window === "undefined") return;
    this.ensureGraph();
    void this.ctx?.resume();
  }

  private ensureGraph() {
    if (this.el) return;
    this.el = new Audio();
    this.el.preload = "auto";
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctx();
      const src = this.ctx.createMediaElementSource(this.el);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.55;
      this.data = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
      src.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    } catch {
      /* no Web Audio → plays without analyser (orb uses synthetic level) */
    }
  }

  /** 0..1 amplitude of what is being spoken right now. */
  getLevel(): number {
    if (this.browserSpeaking) {
      const s = (performance.now() - this.t0) / 1000;
      return Math.max(0, Math.sin(s * 7.3) * 0.5 + Math.sin(s * 3.1 + 1) * 0.35 + Math.sin(s * 13.7) * 0.15);
    }
    if (!this.analyser || !this.data || !this.el || this.el.paused) return 0;
    this.analyser.getByteTimeDomainData(this.data);
    let sum = 0;
    for (const v of this.data) sum += ((v - 128) / 128) ** 2;
    const rms = Math.sqrt(sum / this.data.length);
    // Automatic gain: compare against a slowly decaying recent peak, so any
    // voice/volume drives the orb fully and loud syllables trigger shockwaves.
    this.peak = Math.max(rms, this.peak * 0.996, 0.02);
    return Math.min(1, (rms / this.peak) ** 1.4);
  }

  enqueue(text: string) {
    const ctrl = new AbortController();
    this.queue.push({ text, ctrl, audio: this.fetchAudio(text, ctrl.signal) });
    if (!this.pumping) void this.pump();
  }

  stop() {
    this.gen++;
    for (const q of this.queue) q.ctrl.abort();
    this.queue = [];
    this.endCurrent?.();
    if (this.el) {
      this.el.pause();
      this.el.removeAttribute("src");
      this.el.load();
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    this.browserSpeaking = false;
    this.setSpeaking(false);
  }

  private setSpeaking(v: boolean) {
    if (v === this._speaking) return;
    this._speaking = v;
    this.onSpeaking?.(v);
  }

  private async fetchAudio(text: string, signal: AbortSignal): Promise<Fetched> {
    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, speed: this.rate }),
        signal,
      });
      if (res.ok && res.headers.get("content-type")?.includes("audio/mpeg")) return { kind: "mp3", res };
      const j = (await res.json().catch(() => null)) as { demo?: boolean; error?: { message: string } } | null;
      if (j?.demo) return { kind: "browser" };
      return { kind: "browser", reason: j?.error?.message ?? `Voice service error (${res.status})` };
    } catch (e) {
      if ((e as Error).name === "AbortError") return { kind: "browser", reason: "aborted" };
      return { kind: "browser", reason: "Couldn't reach the voice service." };
    }
  }

  private async pump() {
    this.pumping = true;
    const gen = this.gen;
    while (this.queue.length && gen === this.gen) {
      const item = this.queue[0];
      const fetched = await item.audio;
      if (gen !== this.gen) break;
      this.setSpeaking(true);
      this.onWord?.(item.text);
      if (fetched.kind === "mp3") {
        try {
          await this.playMp3(fetched.res, gen);
        } catch {
          if (gen === this.gen) await this.playBrowser(item.text, gen);
        }
      } else {
        if (fetched.reason && fetched.reason !== "aborted" && !this.warned) {
          this.warned = true; // one notice per session, then quietly use the browser voice
          this.onError?.(`${fetched.reason} Using the browser voice instead.`);
        }
        if (fetched.reason !== "aborted") await this.playBrowser(item.text, gen);
      }
      this.queue.shift();
    }
    this.pumping = false;
    if (gen === this.gen) this.setSpeaking(false);
    else if (this.queue.length) void this.pump(); // new speech queued while the old pump unwound
  }

  private async playMp3(res: Response, gen: number) {
    this.ensureGraph();
    const el = this.el!;
    void this.ctx?.resume();
    el.playbackRate = 1; // speed is applied by ElevenLabs itself
    const MS = typeof window !== "undefined" ? window.MediaSource : undefined;
    let url: string;
    if (MS && MS.isTypeSupported("audio/mpeg") && res.body) {
      // Progressive playback: start as soon as the first bytes arrive.
      const ms = new MS();
      url = URL.createObjectURL(ms);
      el.src = url;
      const body = res.body;
      ms.addEventListener(
        "sourceopen",
        async () => {
          const sb = ms.addSourceBuffer("audio/mpeg");
          const reader = body.getReader();
          const append = (chunk: Uint8Array<ArrayBuffer>) =>
            new Promise<void>((ok) => {
              sb.addEventListener("updateend", () => ok(), { once: true });
              sb.appendBuffer(chunk);
            });
          try {
            for (;;) {
              const { value, done } = await reader.read();
              if (done || gen !== this.gen) break;
              await append(value as Uint8Array<ArrayBuffer>);
            }
            if (ms.readyState === "open") ms.endOfStream();
          } catch {
            if (ms.readyState === "open") ms.endOfStream("decode");
          }
        },
        { once: true },
      );
    } else {
      url = URL.createObjectURL(await res.blob());
      el.src = url;
    }
    try {
      await new Promise<void>((resolve, reject) => {
        this.endCurrent = resolve;
        el.onended = () => resolve();
        el.onerror = () => reject(new Error("audio error"));
        el.play().catch(reject);
      });
    } finally {
      this.endCurrent = undefined;
      el.onended = el.onerror = null;
      URL.revokeObjectURL(url);
    }
  }

  private playBrowser(text: string, gen: number) {
    return new Promise<void>((resolve) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window) || gen !== this.gen) return resolve();
      const synth = window.speechSynthesis;
      const u = new SpeechSynthesisUtterance(text);
      u.rate = this.rate;
      const voices = synth.getVoices();
      u.voice = voices.find((v) => v.lang === "en-IN") ?? voices.find((v) => v.lang.startsWith("en")) ?? null;
      u.lang = u.voice?.lang ?? "en-IN";
      const done = () => {
        this.browserSpeaking = false;
        resolve();
      };
      u.onend = done;
      u.onerror = done;
      this.browserSpeaking = true;
      this.t0 = performance.now();
      synth.speak(u);
    });
  }
}
