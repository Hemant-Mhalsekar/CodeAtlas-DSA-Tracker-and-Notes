import { useCallback, useEffect, useRef, useState } from "react";

// Minimal typing for the Web Speech API (Chrome and Edge ship it as webkitSpeechRecognition).
interface SpeechResult { isFinal: boolean; 0: { transcript: string } }
interface SpeechEvent { resultIndex: number; results: ArrayLike<SpeechResult> }
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
type RecognitionCtor = new () => Recognition;

const Ctor: RecognitionCtor | undefined =
  typeof window !== "undefined"
    ? ((window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }).SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: RecognitionCtor }).webkitSpeechRecognition)
    : undefined;

// Spoken DSA terms that speech recognition tends to mangle.
const bigO = (_: string, x: string) => `O(${x.toLowerCase().replace(/ squared?$/, "^2")})`;
const FIXES: [RegExp, string | ((...m: string[]) => string)][] = [
  [/\bo of (n log n|log n|n squared|n square|n|1)\b/gi, bigO],
  [/\bhash ?map\b/gi, "HashMap"],
  [/\bhash ?set\b/gi, "HashSet"],
  [/\bb ?f ?s\b/gi, "BFS"],
  [/\bd ?f ?s\b/gi, "DFS"],
  [/\bd ?p\b/gi, "DP"],
];

export function cleanTranscript(text: string) {
  let t = text.trim();
  for (const [re, rep] of FIXES) t = typeof rep === "string" ? t.replace(re, rep) : t.replace(re, rep);
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}

/** Speech-to-text. `onFinal` receives each finished phrase. */
export function useVoice(onFinal: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const cb = useRef(onFinal);
  cb.current = onFinal;

  const stop = useCallback(() => {
    rec.current?.stop();
  }, []);

  const start = useCallback(() => {
    if (!Ctor) return;
    setError(null);
    const r = new Ctor();
    r.lang = navigator.language || "en-US";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let live = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) cb.current(cleanTranscript(res[0].transcript));
        else live += res[0].transcript;
      }
      setInterim(live);
    };
    r.onerror = (e) => {
      setError(e.error === "not-allowed" ? "Microphone access was blocked. Allow it in the address bar and try again." : e.error === "no-speech" ? null : `Voice input stopped (${e.error}).`);
    };
    r.onend = () => {
      setListening(false);
      setInterim("");
    };
    rec.current = r;
    r.start();
    setListening(true);
  }, []);

  useEffect(() => () => rec.current?.stop(), []);

  return { supported: Boolean(Ctor), listening, interim, error, start, stop };
}
