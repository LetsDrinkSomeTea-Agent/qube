'use client';

import { useEffect, useRef } from 'react';

interface PollingOptions {
  intervalMs: number;
  /** false pausiert das Polling (z. B. Server läuft nicht). */
  enabled?: boolean;
  /** Sofort beim Start und beim Zurückkehren in den Tab abfragen, nicht erst nach einem Intervall. */
  immediate?: boolean;
}

/** Ruft `callback` im Intervall auf – aber nur, solange der Tab sichtbar ist. */
export function usePolling(
  callback: () => void,
  { intervalMs, enabled = true, immediate = true }: PollingOptions
) {
  const latest = useRef(callback);
  useEffect(() => {
    latest.current = callback;
  });

  useEffect(() => {
    if (!enabled) return;
    const isVisible = () => document.visibilityState === 'visible';
    const tick = () => {
      if (isVisible()) latest.current();
    };
    const onVisibilityChange = () => {
      if (immediate) tick();
    };

    if (immediate) tick();
    const timer = setInterval(tick, intervalMs);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [intervalMs, enabled, immediate]);
}
