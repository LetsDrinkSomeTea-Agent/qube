'use client';

import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { saveTunnel } from '@/lib/api';
import { normalizeConnectionCode, normalizeGameHost } from '@/lib/tunnel';
import type { TunnelStatus } from '@/types/tunnel';
import { IconPlugConnected } from '@tabler/icons-react';
import { useState } from 'react';
import { toast } from 'sonner';

interface ConnectFormProps {
  dnsAvailable: boolean;
  /** Vorbelegung beim Ändern eines bestehenden Tunnels. */
  initialGameHost?: string | null;
  onSaved: (status: TunnelStatus) => void;
  /** Nur beim Ändern: zurück zur Statusansicht. */
  onCancel?: () => void;
}

export function ConnectForm({
  dnsAvailable,
  initialGameHost,
  onSaved,
  onCancel,
}: ConnectFormProps) {
  const [code, setCode] = useState('');
  const [gameHost, setGameHost] = useState(initialGameHost ?? '');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const normalized = normalizeConnectionCode(code);
    if (!normalized) return setError('Paste the connection code from the VPS.');

    setError(null);
    setPending(true);
    const { data, error: failure } = await saveTunnel({
      code: normalized,
      gameHost: normalizeGameHost(gameHost),
    });
    setPending(false);
    if (failure || !data) return setError(failure ?? 'Unknown error');
    setCode('');
    onSaved(data);
    toast.success('Tunnel saved');
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <Field data-invalid={Boolean(error)}>
        <FieldLabel htmlFor="tunnel-code">Connection code</FieldLabel>
        <Textarea
          id="tunnel-code"
          className="font-mono"
          placeholder="qt1_..."
          rows={3}
          spellCheck={false}
          autoComplete="off"
          value={code}
          disabled={pending}
          aria-invalid={Boolean(error)}
          onChange={(event) => {
            setCode(event.target.value);
            setError(null);
          }}
        />
        {error && <FieldError>{error}</FieldError>}
      </Field>

      <Field>
        <FieldLabel htmlFor="tunnel-game-host">Game address (optional)</FieldLabel>
        <Input
          id="tunnel-game-host"
          className="h-10"
          placeholder="play.example.com"
          autoCapitalize="none"
          spellCheck={false}
          value={gameHost}
          disabled={pending}
          onChange={(event) => setGameHost(event.target.value)}
        />
        <FieldDescription>
          The name players type in. Leave it empty to use{' '}
          {dnsAvailable
            ? 'play.<your domain>, which qube creates automatically as an A record'
            : 'the address of your VPS (automatic DNS is not set up on this host)'}
          . Your own name needs an A record that points to the VPS.
        </FieldDescription>
      </Field>

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <Spinner /> : <IconPlugConnected />}
          {pending ? 'Connecting...' : 'Connect'}
        </Button>
        {onCancel && (
          <Button type="button" variant="outline" size="lg" disabled={pending} onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
