import { useCallback, useEffect, useRef, useState } from 'react';

export const MAX_SECONDS = 60;

/** Picks a format the browser can record: webm/opus on Android Chrome, mp4/aac on iPhone Safari. */
function pickMime(): string {
  const options = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  for (const m of options) if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) return m;
  return '';
}

/** Records one voice clip (max 60 s). Each finished clip goes to onClip, also when it stops at the time limit. */
export function useRecorder(onClip: (clip: Blob) => void) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const handler = useRef(onClip);
  useEffect(() => {
    handler.current = onClip;
  }, [onClip]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const cleanup = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    rec.current?.stream.getTracks().forEach((t) => t.stop());
    rec.current = null;
    setRecording(false);
  };

  const supported = typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';

  const start = useCallback(async () => {
    setError(null);
    if (!supported) return setError("This browser can't record audio.");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = pickMime();
      const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunks.current = [];
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = () => {
        const blob = new Blob(chunks.current, { type: (r.mimeType || mime || 'audio/webm').split(';')[0] });
        cleanup();
        if (blob.size) handler.current(blob);
      };
      rec.current = r;
      r.start();
      setSeconds(0);
      setRecording(true);
      timer.current = setInterval(() => {
        setSeconds((s) => {
          if (s + 1 >= MAX_SECONDS) rec.current?.state === 'recording' && rec.current.stop();
          return s + 1;
        });
      }, 1000);
    } catch {
      setError('Microphone permission is needed for voice commands.');
      cleanup();
    }
  }, [supported]);

  const stop = useCallback(() => {
    if (rec.current?.state === 'recording') rec.current.stop();
  }, []);

  useEffect(() => () => cleanup(), []);

  return { supported, recording, seconds, error, start, stop };
}
