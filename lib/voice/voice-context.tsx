"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useVoxlume } from "@/lib/store/voxlume-store";
import { listenOnce, MicMeter, speechRecognitionCtor, canRecord, VoiceInputError, WakeWord } from "./listener";
import { SentenceChunker, speakable } from "./text";
import { Speaker } from "./speaker";

interface Voice {
  speaking: boolean;
  listening: boolean;
  interim: string;
  wakeActive: boolean;
  canListen: boolean;
  /** Call inside a click/keypress so audio can autoplay later. */
  unlock: () => void;
  /** Speak a full text (chunked). */
  say: (text: string) => void;
  /** Streaming speech: push deltas as they arrive, flush at the end. Returns true if anything was queued. */
  stream: () => { push: (delta: string) => void; flush: () => boolean };
  stopSpeaking: () => void;
  listen: () => Promise<string | null>;
  cancelListening: () => void;
  /** Stop listening and use what was heard so far. */
  finishListening: () => void;
  /** 0..1 level for the orb: TTS output while speaking, mic while listening. */
  getLevel: () => number;
  /** Core screen registers here to receive wake-word commands. */
  onCommand: (fn: ((text: string) => void) | null) => void;
  /** Core marks itself busy during a chat turn (wake word pauses). */
  setBusy: (v: boolean) => void;
}

const Ctx = createContext<Voice | null>(null);

export function VoiceProvider({ children }: { children: React.ReactNode }) {
  const { settings, toast, setOrb, updateSettings } = useVoxlume();
  const router = useRouter();
  const speaker = useRef<Speaker | null>(null);
  const meter = useRef<MicMeter | null>(null);
  const wake = useRef<WakeWord | null>(null);
  const cancelRef = useRef<() => void>(() => {});
  const finishRef = useRef<() => void>(() => {});
  const handler = useRef<((t: string) => void) | null>(null);
  const settingsRef = useRef(settings);
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [busy, setBusy] = useState(false);
  const [wakeActive, setWakeActive] = useState(false);
  const [visible, setVisible] = useState(true);
  const [canListen, setCanListen] = useState(true);

  useEffect(() => {
    settingsRef.current = settings;
    if (speaker.current) speaker.current.rate = settings.speechRate;
  }, [settings]);

  const getSpeaker = useCallback(() => {
    if (!speaker.current) {
      const s = new Speaker();
      s.rate = settingsRef.current.speechRate;
      s.onSpeaking = setSpeaking;
      s.onError = (msg) => toast({ tone: "warning", title: "Voice fallback", body: msg });
      speaker.current = s;
    }
    return speaker.current;
  }, [toast]);
  const getMeter = () => (meter.current ??= new MicMeter());

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- feature detection is client-only
    setCanListen(Boolean(speechRecognitionCtor()) || canRecord());
    const onVis = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      speaker.current?.stop();
      wake.current?.stop();
      meter.current?.stop();
    };
  }, []);

  // Orb follows the voice state.
  useEffect(() => {
    if (listening) setOrb("listening");
    else if (speaking) setOrb("speaking");
  }, [listening, speaking, setOrb]);
  const wasSpeaking = useRef(false);
  useEffect(() => {
    if (wasSpeaking.current && !speaking && !listening) setOrb("idle");
    wasSpeaking.current = speaking;
  }, [speaking, listening, setOrb]);

  // Pause / mute stop speech immediately.
  useEffect(() => {
    if (settings.paused || !settings.autoSpeak) speaker.current?.stop();
  }, [settings.paused, settings.autoSpeak]);

  const dispatch = useCallback(
    (text: string) => {
      if (handler.current) handler.current(text);
      else router.push(`/core?cmd=${encodeURIComponent(text)}`);
    },
    [router],
  );

  const listen = useCallback(async () => {
    if (settingsRef.current.paused) {
      toast({ tone: "warning", title: "VOXLUME is paused", body: "Resume in Settings to use the mic." });
      return null;
    }
    getSpeaker().stop(); // barge-in
    wake.current?.stop();
    setListening(true);
    setInterim("");
    const h = listenOnce({ lang: settingsRef.current.voiceLang, onInterim: setInterim, meter: getMeter() });
    cancelRef.current = h.cancel;
    finishRef.current = h.finish;
    try {
      return await h.promise;
    } catch (e) {
      const err = e as VoiceInputError;
      if (err.code === "no-speech") toast({ title: "Didn't catch that", body: err.message });
      else if (err.code !== "aborted") toast({ tone: "error", title: "Mic problem", body: err.message });
      return null;
    } finally {
      setListening(false);
      setInterim("");
      setOrb("idle");
    }
  }, [getSpeaker, toast, setOrb]);

  // Wake word: armed only when enabled, not paused, tab visible and VOXLUME idle.
  const shouldArm = settings.wakeWord && !settings.paused && visible && !listening && !speaking && !busy;
  useEffect(() => {
    if (!settings.wakeWord) {
      wake.current?.stop();
      // eslint-disable-next-line react-hooks/set-state-in-effect -- mirror external listener state
      setWakeActive(false);
      return;
    }
    if (!WakeWord.supported()) {
      toast({ tone: "warning", title: "Wake word unavailable", body: "“Hey Voxlume” needs the Web Speech API (Chrome or Edge)." });
      updateSettings({ wakeWord: false });
      return;
    }
    if (!shouldArm) {
      wake.current?.stop();
      setWakeActive(false);
      return;
    }
    wake.current ??= new WakeWord(
      (rest) => {
        setWakeActive(false);
        toast({ title: "Hey Voxlume 👋", body: rest || "Listening…" });
        if (rest) dispatch(rest);
        else void listen().then((t) => t && dispatch(t));
      },
      (msg) => {
        setWakeActive(false);
        updateSettings({ wakeWord: false });
        toast({ tone: "error", title: "Wake word turned off", body: msg });
      },
    );
    wake.current.start(settings.voiceLang);
    setWakeActive(true);
    return () => wake.current?.stop();
  }, [settings.wakeWord, settings.voiceLang, shouldArm, dispatch, listen, toast, updateSettings]);

  const value = useMemo<Voice>(
    () => ({
      speaking,
      listening,
      interim,
      wakeActive,
      canListen,
      unlock: () => getSpeaker().unlock(),
      say: (text) => {
        const t = speakable(text);
        if (!t || settingsRef.current.paused) return;
        const sp = getSpeaker();
        sp.stop();
        const ch = new SentenceChunker((c) => sp.enqueue(c), 220);
        ch.push(t + " ");
        ch.flush();
      },
      stream: () => {
        let queued = false;
        const sp = getSpeaker();
        const ch = new SentenceChunker((c) => {
          if (settingsRef.current.paused || !settingsRef.current.autoSpeak) return;
          queued = true;
          sp.enqueue(c);
        });
        return { push: (d) => ch.push(d), flush: () => (ch.flush(), queued) };
      },
      stopSpeaking: () => speaker.current?.stop(),
      listen,
      cancelListening: () => cancelRef.current(),
      finishListening: () => finishRef.current(),
      getLevel: () => (listening ? (meter.current?.level() ?? 0) : (speaker.current?.getLevel() ?? 0)),
      onCommand: (fn) => {
        handler.current = fn;
      },
      setBusy,
    }),
    [speaking, listening, interim, wakeActive, canListen, getSpeaker, listen],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useVoice() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useVoice must be used inside <VoiceProvider>");
  return v;
}
