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

const ERRORS: Record<string, string> = {
  "not-allowed": "Microphone access is blocked. Click the icon at the left of the address bar, allow the microphone, and try again.",
  "service-not-allowed": "This browser blocks speech recognition. Use Google Chrome or Microsoft Edge (Brave, Arc and some work profiles turn it off).",
  "audio-capture": "No microphone was found. Plug one in or check your sound settings.",
  network: "Chrome's speech service couldn't be reached. Check your connection and try again.",
  "language-not-supported": "Speech recognition doesn't support your browser language. Set Chrome's language to English and try again.",
};

/**
 * Speech-to-text. `onFinal` receives each finished phrase. Keeps listening through pauses
 * (Chrome stops on its own after a few seconds of silence) until `stop()` is called.
 */
export function useVoice(onFinal: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const wanted = useRef(false);
  const heard = useRef(false);
  const cb = useRef(onFinal);
  cb.current = onFinal;

  const stop = useCallback(() => {
    wanted.current = false;
    rec.current?.stop();
  }, []);

  const begin = useCallback(() => {
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = navigator.language || "en-US";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let live = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) {
          const text = cleanTranscript(res[0].transcript);
          if (text) {
            heard.current = true;
            cb.current(text);
          }
        } else live += res[0].transcript;
      }
      setInterim(live);
    };
    r.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return; // a pause: onend restarts
      wanted.current = false;
      setError(ERRORS[e.error] ?? `Voice input stopped (${e.error}).`);
    };
    r.onend = () => {
      setInterim("");
      if (wanted.current) {
        try {
          r.start(); // Chrome stopped after a pause: carry on listening
          return;
        } catch {
          /* fall through and stop */
        }
      }
      wanted.current = false;
      rec.current = null;
      setListening(false);
    };
    rec.current = r;
    r.start();
  }, []);

  const start = useCallback(async () => {
    if (!Ctor || wanted.current) return;
    setError(null);
    heard.current = false;
    // Ask for the microphone first: it shows the browser's prompt and tells us clearly if it's blocked.
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
    } catch (e) {
      const name = (e as { name?: string }).name;
      setError(name === "NotFoundError" ? ERRORS["audio-capture"] : ERRORS["not-allowed"]);
      return;
    }
    wanted.current = true;
    setListening(true);
    try {
      begin();
    } catch {
      wanted.current = false;
      setListening(false);
      setError("Couldn't start listening. Reload the page and try again.");
    }
  }, [begin]);

  useEffect(() => () => {
    wanted.current = false;
    rec.current?.stop();
  }, []);

  return { supported: Boolean(Ctor), listening, interim, error, heardSomething: () => heard.current, start, stop };
}
