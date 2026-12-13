'use client';

import { appendLines, parseLogEvent, type ConsoleLine } from '@/lib/console-log';
import { logStreamPath } from '@/lib/api-routes';
import { useCallback, useEffect, useRef, useState } from 'react';

const INITIAL_TAIL = 200;
/** Logzeilen kommen in Schüben (Serverstart): gesammelt rendern statt einmal pro Zeile. */
const FLUSH_INTERVAL_MS = 100;

export type NewLine = Pick<ConsoleLine, 'kind' | 'text'>;

/**
 * Live-Log eines Servers per SSE, begrenzt auf die neuesten Zeilen. Der Stream startet mit den
 * letzten Zeilen und endet, wenn der Server stoppt; dann wird `onEnded` gerufen.
 * Bei einem anderen Server oder Laufzustand neu aufbauen (Komponente per key neu einhängen).
 */
export function useLogStream(containerId: string, basePath: string, onEnded: () => void) {
  const [lines, setLines] = useState<ConsoleLine[]>([]);
  const nextId = useRef(0);
  const onEndedRef = useRef(onEnded);
  useEffect(() => {
    onEndedRef.current = onEnded;
  });

  const append = useCallback((entries: NewLine[]) => {
    const added = entries.map((entry) => ({ ...entry, id: nextId.current++ }));
    setLines((previous) => appendLines(previous, added));
  }, []);

  useEffect(() => {
    let batch: NewLine[] = [];
    let timer: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      timer = null;
      const entries = batch;
      batch = [];
      append(entries);
    };

    const source = new EventSource(logStreamPath(basePath, containerId, INITIAL_TAIL));
    source.onmessage = (event) => {
      const parsed = parseLogEvent(event.data);
      if (!parsed) return;
      batch.push({ kind: parsed.stream, text: parsed.line });
      timer ??= setTimeout(flush, FLUSH_INTERVAL_MS);
    };
    source.onerror = () => {
      // Kein automatisches Neuverbinden: der Stream endet absichtlich, wenn der Server stoppt.
      source.close();
      if (timer) clearTimeout(timer);
      flush();
      onEndedRef.current();
    };

    return () => {
      source.close();
      if (timer) clearTimeout(timer);
    };
  }, [containerId, basePath, append]);

  return { lines, append };
}
