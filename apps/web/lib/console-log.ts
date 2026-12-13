// Zeilen des Live-Logs: reiner Kern ohne React und I/O.

import type { LogEvent } from '@/types/monitoring';

export const MAX_LOG_LINES = 1000;

export type ConsoleLineKind = 'stdout' | 'stderr' | 'command' | 'output' | 'error';

export interface ConsoleLine {
  id: number;
  kind: ConsoleLineKind;
  text: string;
}

/** Hängt Zeilen an und behält nur die neuesten `max`, in Eingangsreihenfolge. */
export function appendLines<T>(
  buffer: readonly T[],
  added: readonly T[],
  max = MAX_LOG_LINES
): T[] {
  const combined = [...buffer, ...added];
  return combined.length > max ? combined.slice(combined.length - max) : combined;
}

/** Eine SSE-Nachricht des Log-Streams; null bei etwas, das keine Logzeile ist. */
export function parseLogEvent(data: string): LogEvent | null {
  try {
    const event: unknown = JSON.parse(data);
    if (typeof event !== 'object' || event === null) return null;
    const { stream, line } = event as Partial<LogEvent>;
    if ((stream !== 'stdout' && stream !== 'stderr') || typeof line !== 'string') return null;
    return { stream, line };
  } catch {
    return null;
  }
}

/** Ausgabe eines Befehls in Zeilen (leere Ausgabe → ein Hinweis). */
export function splitOutput(output: string): string[] {
  const lines = output.replace(/\n+$/, '').split('\n');
  return lines.length === 1 && lines[0] === '' ? ['(no output)'] : lines;
}
