'use client';

import { ConfirmDialog } from '@/components/container/inspect/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { disableTunnel, getTunnel } from '@/lib/api';
import { describeDisconnect, describeTunnelError } from '@/lib/tunnel';
import { usePolling } from '@/lib/use-polling';
import type { TunnelStatus } from '@/types/tunnel';
import { IconPlugConnectedX } from '@tabler/icons-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConnectForm } from './connect-form';
import { ServersOutsideCard } from './servers-outside-card';
import { SetupGuide } from './setup-guide';
import { StatusCard } from './status-card';

const POLL_INTERVAL_MS = 5000;

interface TunnelViewProps {
  /**
   * Stand beim Laden der Seite; null, wenn die API nicht antwortete (`initialError` sagt warum).
   * Die Ansicht fragt sofort neu ab, weil sie auch später im Setup-Assistenten eingeblendet wird.
   */
  initial: TunnelStatus | null;
  initialError: string | null;
  /** Wird bei jedem neuen Stand aufgerufen, damit der Setup-Assistent andere Schritte darauf stützen kann. */
  onStatus?: (status: TunnelStatus) => void;
}

export function TunnelView({ initial, initialError, onStatus }: TunnelViewProps) {
  const [status, setStatus] = useState(initial);
  const [error, setError] = useState(initialError);
  const [now, setNow] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  const accept = (next: TunnelStatus) => {
    setStatus(next);
    setError(null);
    onStatus?.(next);
  };

  usePolling(
    async () => {
      const { data, error: failure, status: httpStatus } = await getTunnel();
      setNow(Date.now());
      if (data) {
        accept(data);
      } else {
        setError(describeTunnelError(failure ?? 'Unknown error', httpStatus));
      }
    },
    { intervalMs: POLL_INTERVAL_MS }
  );

  const adopt = (next: TunnelStatus) => {
    accept(next);
    setEditing(false);
  };

  async function disconnect() {
    setDisconnecting(true);
    const { data, error: failure } = await disableTunnel();
    setDisconnecting(false);
    if (failure || !data) return toast.error(failure ?? 'Could not disconnect the tunnel');
    adopt(data);
    toast.success('Tunnel disconnected');
  }

  if (!status) {
    return (
      <div role="alert" className="bg-destructive/15 text-destructive p-4 rounded-md text-sm">
        {error}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 md:gap-6">
      {error && (
        <div role="alert" className="bg-destructive/15 text-destructive p-4 rounded-md text-sm">
          {error} Showing the last known status.
        </div>
      )}

      {!status.configured ? (
        <SetupGuide status={status} onSaved={adopt} />
      ) : (
        <>
          <StatusCard
            status={status}
            now={now}
            actions={
              <>
                <Button variant="outline" size="lg" onClick={() => setEditing(true)}>
                  Change code
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  disabled={disconnecting}
                  onClick={() => setConfirmingDisconnect(true)}
                >
                  {disconnecting ? <Spinner /> : <IconPlugConnectedX />}
                  Disconnect
                </Button>
              </>
            }
          />
          {editing && (
            <Card>
              <CardHeader>
                <CardTitle>Change connection code</CardTitle>
              </CardHeader>
              <CardContent>
                <ConnectForm
                  dnsAvailable={status.dnsAvailable}
                  initialGameHost={status.gameHost}
                  onSaved={adopt}
                  onCancel={() => setEditing(false)}
                />
              </CardContent>
            </Card>
          )}
          <ServersOutsideCard servers={status.serversOutside} />
        </>
      )}

      <ConfirmDialog
        open={confirmingDisconnect}
        onOpenChange={setConfirmingDisconnect}
        title="Disconnect the tunnel?"
        description={describeDisconnect(status)}
        confirmLabel="Disconnect"
        onConfirm={disconnect}
      />
    </div>
  );
}
