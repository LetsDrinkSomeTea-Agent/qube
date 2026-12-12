'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { runServerCommand } from '@/lib/api';
import { cn } from '@/lib/utils';
import { IconTerminal } from '@tabler/icons-react';
import { useState } from 'react';

interface ConsoleEntry {
  command: string;
  output: string;
  failed: boolean;
}

interface ServerConsoleProps {
  containerId: string;
  /** Beispielbefehl des Spiels; ohne Angabe ein neutraler Platzhalter. */
  placeholder?: string;
}

export function ServerConsole({ containerId, placeholder = 'Command' }: ServerConsoleProps) {
  const [command, setCommand] = useState('');
  const [entries, setEntries] = useState<ConsoleEntry[]>([]);
  const [running, setRunning] = useState(false);

  const run = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = command.trim();
    if (!trimmed) return;

    setRunning(true);
    const { data, error } = await runServerCommand(containerId, trimmed);
    setRunning(false);

    const entry: ConsoleEntry = data
      ? { command: trimmed, output: data.result, failed: Boolean(data.exitCode) }
      : { command: trimmed, output: error ?? 'Command failed', failed: true };
    setEntries((previous) => [...previous, entry]);
    setCommand('');
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-sm font-medium">Console</CardTitle>
        <IconTerminal className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <form onSubmit={run} className="flex gap-2">
          <Input
            value={command}
            onChange={(event) => setCommand(event.target.value)}
            placeholder={placeholder}
            aria-label="Command"
            autoComplete="off"
          />
          <Button type="submit" disabled={running || command.trim() === ''}>
            {running && <Spinner />}
            Execute
          </Button>
        </form>
        {entries.length > 0 && (
          <pre
            aria-live="polite"
            className="max-h-80 overflow-auto rounded-md border bg-muted/30 p-3 font-mono text-sm whitespace-pre-wrap"
          >
            {entries.map((entry, index) => (
              <div key={index} className="mb-2 last:mb-0">
                <div className="text-muted-foreground">&gt; {entry.command}</div>
                <div className={cn(entry.failed && 'text-destructive')}>
                  {entry.output || '(no output)'}
                </div>
              </div>
            ))}
          </pre>
        )}
      </CardContent>
    </Card>
  );
}
