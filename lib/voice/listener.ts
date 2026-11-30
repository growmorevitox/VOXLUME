"use client";

/* Minimal typings for the (prefixed) Web Speech API. */
interface SRAlternative {
  transcript: string;
}
interface SRResult {
  isFinal: boolean;
  0: SRAlternative;
  length: number;
}
interface SREvent {
  resultIndex: number;
  results: { length: number; [i: number]: SRResult };
}
export interface SpeechRec {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: SREvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onspeechend?: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type SRCtor = new () => SpeechRec;

export function speechRecognitionCtor(): SRCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const canRecord = () =>
  typeof window !== "undefined" && "MediaRecorder" in window && Boolean(navigator.mediaDevices?.getUserMedia);

export class VoiceInputError extends Error {
  constructor(
    public code: "not-allowed" | "no-speech" | "unsupported" | "network" | "aborted" | "stt",
    message: string,
  ) {
    super(message);
  }
}

const ERR_TEXT: Record<string, string> = {
  "not-allowed": "Microphone permission denied — allow mic access in the browser's site settings.",
  "service-not-allowed": "Microphone permission denied — allow mic access in the browser's site settings.",
  "no-speech": "Didn't catch anything — try again.",
  "audio-capture": "No microphone found.",
  network: "Speech recognition needs a network connection.",
};

/** Mic level meter (0..1) for the orb while listening. */
export class MicMeter {
  private stream?: MediaStream;
  private ctx?: AudioContext;
  private analyser?: AnalyserNode;
  private data?: Uint8Array<ArrayBuffer>;
  async start() {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      this.ctx = new AudioContext();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 512;
      this.data = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
      this.ctx.createMediaStreamSource(this.stream).connect(this.analyser);
      return this.stream;
    } catch {
      return null;
    }
  }
  level() {
    if (!this.analyser || !this.data) return 0;
    this.analyser.getByteTimeDomainData(this.data);
    let s = 0;
    for (const v of this.data) s += ((v - 128) / 128) ** 2;
    return Math.min(1, Math.sqrt(s / this.data.length) * 5);
  }
  stop() {
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close().catch(() => {});
    this.stream = this.ctx = this.analyser = undefined;
  }
}

/**
 * Listen for one utterance. Uses Web Speech when available; otherwise records
 * with MediaRecorder (stops after ~1.4s of silence) and sends it to /api/stt.
 */
export function listenOnce(opts: { lang: string; onInterim?: (t: string) => void; meter: MicMeter }) {
  const Ctor = speechRecognitionCtor();
  let cancel = () => {};
  let finish = () => {};
  const promise = new Promise<string>((resolve, reject) => {
    if (Ctor) {
      const rec = new Ctor();
      rec.lang = opts.lang;
      rec.continuous = false;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      let finalText = "";
      let failed: VoiceInputError | null = null;
      rec.onresult = (e) => {
        let interim = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) finalText += r[0].transcript;
          else interim += r[0].transcript;
        }
        opts.onInterim?.((finalText + " " + interim).trim());
      };
      rec.onerror = (e) => {
        if (e.error === "aborted") failed = new VoiceInputError("aborted", "Stopped.");
        else failed = new VoiceInputError(e.error === "no-speech" ? "no-speech" : e.error === "network" ? "network" : "not-allowed", ERR_TEXT[e.error] ?? `Speech recognition error: ${e.error}`);
      };
      rec.onend = () => {
        opts.meter.stop();
        if (finalText.trim()) resolve(finalText.trim());
        else reject(failed ?? new VoiceInputError("no-speech", ERR_TEXT["no-speech"]));
      };
      cancel = () => rec.abort();
      finish = () => rec.stop(); // keeps what was heard so far
      void opts.meter.start(); // level only; recognition owns its own mic
      try {
        rec.start();
      } catch {
        reject(new VoiceInputError("unsupported", "Couldn't start speech recognition."));
      }
      return;
    }

    if (!canRecord()) return reject(new VoiceInputError("unsupported", "Voice input isn't supported in this browser. Try Chrome or Edge."));
    void (async () => {
      const stream = await opts.meter.start();
      if (!stream) return reject(new VoiceInputError("not-allowed", ERR_TEXT["not-allowed"]));
      const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((m) => MediaRecorder.isTypeSupported(m));
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      let aborted = false;
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = async () => {
        opts.meter.stop();
        if (aborted) return reject(new VoiceInputError("aborted", "Stopped."));
        opts.onInterim?.("Transcribing…");
        const fd = new FormData();
        fd.append("audio", new Blob(chunks, { type: rec.mimeType || "audio/webm" }));
        fd.append("lang", opts.lang);
        try {
          const res = await fetch("/api/stt", { method: "POST", body: fd });
          const j = (await res.json()) as { text?: string; error?: { message: string } };
          if (!res.ok) return reject(new VoiceInputError("stt", j.error?.message ?? "Transcription failed."));
          if (!j.text) return reject(new VoiceInputError("no-speech", ERR_TEXT["no-speech"]));
          resolve(j.text);
        } catch {
          reject(new VoiceInputError("network", "Couldn't reach the transcription service."));
        }
      };
      cancel = () => {
        aborted = true;
        if (rec.state !== "inactive") rec.stop();
      };
      finish = () => {
        if (rec.state !== "inactive") rec.stop();
      };
      rec.start(250);
      // simple VAD: stop after 1.4s of silence once speech was heard (max 15s)
      const started = performance.now();
      let heard = false;
      let quietSince = performance.now();
      const tick = () => {
        if (rec.state === "inactive") return;
        const lvl = opts.meter.level();
        const now = performance.now();
        if (lvl > 0.12) {
          heard = true;
          quietSince = now;
        }
        if ((heard && now - quietSince > 1400) || now - started > 15000 || (!heard && now - started > 7000)) rec.stop();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    })();
  });
  return { promise, cancel: () => cancel(), finish: () => finish() };
}

/** Matches "Hey Voxlume" plus common speech-recognition mis-hearings (incl. Devanagari). */
export const WAKE_RE =
  /\b(?:hey|hay|hi|he|ok|okay|a)[\s,.]*(?:vox|voks|vocks|vaux|vox-|box|fox|vax|walks|vok|bucks)[\s-]*(?:lume|loom|lum|lumi|lumie|lumy|loo me|lune)\b|\b(?:hey|hay|hi|he|ok|okay)[\s,.]*voxl(?:ume|oom|um|umi)\b|(?:हे|है)\s*(?:वॉक्स|वोक्स|वाक्स)\s*(?:लूम|लुम|ल्यूम)/i;

/**
 * "Hey Voxlume" detector: continuous Web Speech in THIS tab only. Calls
 * onWake(remainder) — e.g. "Hey Voxlume, aaj ka briefing" → "aaj ka briefing".
 */
export class WakeWord {
  private rec?: SpeechRec;
  private armed = false;
  private restartTimer?: ReturnType<typeof setTimeout>;
  private failures = 0;
  constructor(
    private onWake: (remainder: string) => void,
    private onFatal: (msg: string) => void,
  ) {}

  static supported() {
    return Boolean(speechRecognitionCtor());
  }

  start(lang: string) {
    const Ctor = speechRecognitionCtor();
    if (!Ctor || this.armed) return;
    this.armed = true;
    const rec = new Ctor();
    this.rec = rec;
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        const m = WAKE_RE.exec(t);
        if (!m) continue;
        // wait for a final result when there might be a command after the wake phrase
        const rest = t.slice(m.index + m[0].length).replace(/^[\s,.!?]+/, "");
        if (!e.results[i].isFinal && rest.length > 0) continue;
        this.failures = 0;
        this.stop();
        this.onWake(rest);
        return;
      }
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        this.stop();
        this.onFatal(ERR_TEXT["not-allowed"]);
      } else if (e.error !== "no-speech" && e.error !== "aborted") this.failures++;
    };
    rec.onend = () => {
      if (!this.armed) return;
      // Chrome ends continuous sessions periodically — restart while armed.
      this.armed = false;
      if (this.failures > 5) return this.onFatal("Wake word stopped after repeated errors.");
      this.restartTimer = setTimeout(() => this.start(lang), Math.min(4000, 250 * 2 ** this.failures));
    };
    try {
      rec.start();
    } catch {
      this.armed = false;
    }
  }

  stop() {
    this.armed = false;
    clearTimeout(this.restartTimer);
    try {
      this.rec?.abort();
    } catch {}
    this.rec = undefined;
  }
}
