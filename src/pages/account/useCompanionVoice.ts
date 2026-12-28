import { siteLocale, uiText } from "@/i18n/language";
import { useCallback, useEffect, useRef, useState } from "react";

interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort?(): void;
}

type RecognitionWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

function errorNotice(code?: string) {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone access is blocked. Check browser permissions or type your message.";
    case "audio-capture":
      return "The microphone is unavailable. Check your device or type your message.";
    case "no-speech":
      return "I didn’t catch that. Tap Voice to try again or type your message.";
    case "network":
      return "Voice input lost its connection. Try again or type your message.";
    default:
      return "Voice input stopped. Tap Voice to try again or type your message.";
  }
}

export function useCompanionVoice(input: string, setInput: (text: string) => void) {
  const current = useRef<Recognition | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState("");

  const release = useCallback(() => {
    const rec = current.current;
    current.current = null;
    if (!rec) return;
    rec.onresult = rec.onend = rec.onerror = null;
    try {
      if (rec.abort) rec.abort();
      else rec.stop();
    } catch {
      // Some browsers throw if the recognition service has already ended.
    }
  }, []);

  const cancelVoice = useCallback(() => {
    release();
    setListening(false);
    setVoiceNotice("");
  }, [release]);

  useEffect(() => {
    const hide = () => { if (document.hidden) cancelVoice(); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", cancelVoice);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", cancelVoice);
      release();
    };
  }, [cancelVoice, release]);

  function toggleVoice() {
    if (listening) {
      // A deliberate stop still allows the browser to finalize the last words.
      setListening(false);
      setVoiceNotice("");
      try { current.current?.stop(); } catch { release(); }
      return;
    }
    release();
    const browser = window as RecognitionWindow;
    const Speech = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Speech) {
      setVoiceNotice(uiText("Voice input isn’t supported here. Type your message or use device dictation."));
      return;
    }
    try {
      const rec = new Speech();
      current.current = rec;
      rec.lang = siteLocale();
      rec.interimResults = true;
      rec.continuous = false;
      const prefix = input && !/\s$/.test(input) ? input + " " : input;
      let hasWords = false;
      rec.onresult = event => {
        if (current.current !== rec) return;
        const spoken = Array.from(event.results, row => row[0]?.transcript ?? "").join(" ").trim();
        // A browser can retract its last interim result, including an amount.
        hasWords = Boolean(spoken);
        setInput(hasWords ? prefix + spoken : input);
      };
      function finish(notice: string) {
        if (current.current !== rec) return;
        current.current = null;
        rec.onresult = rec.onend = rec.onerror = null;
        setListening(false);
        setVoiceNotice(notice);
      }
      rec.onerror = event => finish(errorNotice(event?.error));
      rec.onend = () => finish(hasWords ? "" : errorNotice("no-speech"));
      setListening(true);
      setVoiceNotice(uiText("Listening… tap again to stop."));
      rec.start();
    } catch {
      cancelVoice();
      setVoiceNotice(uiText("Couldn’t start voice input. Tap Voice to try again or type your message."));
    }
  }

  return { listening, voiceNotice, toggleVoice, cancelVoice };
}
