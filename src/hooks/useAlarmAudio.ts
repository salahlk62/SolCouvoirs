import { useCallback, useEffect, useRef, useState } from 'react';

export function useAlarmAudio(shouldAlarm: boolean) {
  const [enabled, setEnabled] = useState(false);
  const [isSounding, setIsSounding] = useState(false);
  const ctxRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<number | null>(null);

  const ensureContext = useCallback(() => {
    if (typeof window === 'undefined') return null;
    if (!ctxRef.current) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      ctxRef.current = new AudioCtx();
    }
    if (ctxRef.current.state === 'suspended') {
      void ctxRef.current.resume();
    }
    return ctxRef.current;
  }, []);

  const playBeep = useCallback((freq = 880, duration = 0.16, gainLevel = 0.14) => {
    const ctx = ensureContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(gainLevel, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration + 0.02);
  }, [ensureContext]);

  const toggle = useCallback(() => {
    setEnabled((prev) => {
      const next = !prev;
      if (next) {
        ensureContext();
        playBeep(660, 0.1, 0.08);
      }
      return next;
    });
  }, [ensureContext, playBeep]);

  useEffect(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (enabled && shouldAlarm) {
      setIsSounding(true);
      playBeep(920, 0.18, 0.14);
      timerRef.current = window.setInterval(() => {
        playBeep(920, 0.18, 0.14);
        window.setTimeout(() => playBeep(680, 0.18, 0.11), 240);
      }, 2200);
    } else {
      setIsSounding(false);
    }
    return () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [enabled, shouldAlarm, playBeep]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (ctxRef.current) {
        void ctxRef.current.close();
        ctxRef.current = null;
      }
    };
  }, []);

  return { enabled, isSounding, toggle, testChime: () => playBeep(784, 0.15, 0.1) };
}
