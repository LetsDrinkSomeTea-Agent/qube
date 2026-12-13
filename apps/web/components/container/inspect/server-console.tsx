'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { runServerCommand } from '@/lib/api';
import { splitOutput, type ConsoleLineKind } from '@/lib/console-log';
import { cn } from '@/lib/utils';
import { IconTerminal } from '@tabler/icons-react';
import { useRouter } from 'next/navigation';
import { useLayoutEffect, useRef, useState } from 'react';
import { useLogStream } from './use-log-stream';

/** So nah am Ende zählt das Fenster noch als „unten“ und läuft mit. */
const BOTTOM_TOLERANCE_PX = 24;

const LINE_STYLES: Record<ConsoleLineKind, string> = {
  stdout: '',
  stderr: 'text-amber-400',
  command: 'text-sky-400',
  output: 'text-zinc-300',
  error: 'text-red-400 font-medium',
};

interface ServerConsoleProps {
  containerId: string;
  isRunning: boolean;
  /** Gibt es Befehle für dieses Spiel (sonst nur das Log)? */
  hasConsole: boolean;
  basePath: string;
  /** Beispielbefehl des Spiels; ohne Angabe ein neutraler Platzhalter. */
  placeholder?: string;
}

/** Log und Befehlseingabe; beim Wechsel des Laufzustands neu aufbauen (key), damit das Log neu startet. */
export function ServerConsole({
  containerId,
  isRunning,
  hasConsole,
  basePath,
  placeholder = 'Command',
}: ServerConsoleProps) {
  const router = useRouter();
  const { lines, append } = useLogStream(containerId, basePath, () => {
    // Der Stream endet, wenn der Server stoppt: Status der Seite aktualisieren
    if (isRunning) router.refresh();
  });
  const [command, setCommand] = useState('');
  const [running, setRunning] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const followOutput = useRef(true);

  useLayoutEffect(() => {
    const element = viewport.current;
    if (element && followOutput.current) element.scrollTop = element.scrollHeight;
  }, [lines]);

  const onScroll = () => {
    const element = viewport.current;
    if (!element) return;
    const distance = element.scrollHeight - element.scrollTop - element.clientHeight;
    followOutput.current = distance < BOTTOM_TOLERANCE_PX;
  };

  const run = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = command.trim();
    if (!trimmed) return;

    followOutput.current = true;
    append([{ kind: 'command', text: `> ${trimmed}` }]);
    setCommand('');
    setRunning(true);
    const { data, error } = await runServerCommand(containerId, trimmed);
    setRunning(false);

    if (!data) {
      append([{ kind: 'error', text: error ?? 'Command failed' }]);
      return;
    }
    const kind = data.exitCode ? 'error' : 'output';
    append(splitOutput(data.result).map((text) => ({ kind, text })));
  };

  return (
    <Card size="sm">
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-sm font-medium">Console</CardTitle>
        <IconTerminal className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {!isRunning && (
          <p className="text-sm text-muted-foreground">
            Server is stopped. Showing the last log lines.
          </p>
        )}
        <div
          ref={viewport}
          onScroll={onScroll}
          role="log"
          aria-label="Server log"
          aria-live="off"
          tabIndex={0}
          className="h-[28rem] overflow-y-auto rounded-md border bg-zinc-950 p-3 font-mono text-xs text-zinc-100"
        >
          {lines.length === 0 && <span className="text-zinc-500">No log output yet.</span>}
          {lines.map((line) => (
            <div
              key={line.id}
              className={cn('whitespace-pre-wrap break-all', LINE_STYLES[line.kind])}
            >
              {line.text}
            </div>
          ))}
        </div>
        {hasConsole && (
          <form onSubmit={run} className="flex gap-2">
            <Input
              value={command}
              onChange={(event) => setCommand(event.target.value)}
              placeholder={placeholder}
              aria-label="Command"
              autoComplete="off"
              disabled={!isRunning}
            />
            <Button type="submit" disabled={!isRunning || running || command.trim() === ''}>
              {running && <Spinner />}
              Execute
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
