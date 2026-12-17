import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { describeHandshake, describeWebMode } from '@/lib/tunnel';
import type { TunnelStatus } from '@/types/tunnel';
import { TunnelBadge } from './tunnel-badge';

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-4">
      <dt className="text-muted-foreground sm:w-36 sm:shrink-0">{label}</dt>
      <dd className="min-w-0 break-all">{children}</dd>
    </div>
  );
}

const NO_HANDSHAKE_CHECKS = [
  'Is the VPS running?',
  'Is the UDP port of the endpoint open in the VPS provider firewall?',
  'Does the connection code come from this VPS?',
];

interface StatusCardProps {
  status: TunnelStatus;
  /** Browser-Zeit in ms; null bis zur ersten Abfrage im Browser. */
  now: number | null;
  actions: React.ReactNode;
}

export function StatusCard({ status, now, actions }: StatusCardProps) {
  const { portRange } = status;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle>Status</CardTitle>
        <TunnelBadge state={status.state} />
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {status.state === 'no-handshake' && (
          <div
            role="alert"
            className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400"
          >
            <p className="font-medium">The VPS does not answer. Check:</p>
            <ul className="list-disc pl-5">
              {NO_HANDSHAKE_CHECKS.map((check) => (
                <li key={check}>{check}</li>
              ))}
            </ul>
          </div>
        )}
        {status.error && (
          <pre className="max-h-64 overflow-auto rounded-md bg-destructive/15 p-3 text-xs whitespace-pre-wrap text-destructive">
            {status.error}
          </pre>
        )}

        <dl className="flex flex-col gap-2 text-sm">
          <Row label="Last handshake">{describeHandshake(status.lastHandshakeAt, now)}</Row>
          <Row label="Endpoint">
            <span className="font-mono">{status.endpoint ?? '-'}</span>
          </Row>
          <Row label="Forwarded ports">
            {portRange ? (
              <span className="font-mono">
                {portRange.from}-{portRange.to}
              </span>
            ) : (
              '-'
            )}
          </Row>
          <Row label="Web (80/443)">{describeWebMode(status.web)}</Row>
          {status.domainRecords.length > 0 && (
            <Row label="Domain records">
              <span className="font-mono">{status.domainRecords.join(', ')}</span>
              <span className="block text-xs text-muted-foreground">
                Managed by qube, restored when you disconnect
              </span>
            </Row>
          )}
          <Row label="Game address">
            <span className="font-mono">{status.gameHost ?? '-'}</span>
            {status.dnsRecord && (
              <span className="block text-xs text-muted-foreground">
                A record created automatically
              </span>
            )}
          </Row>
          <Row label="Subnet">
            <span className="font-mono text-xs">{status.subnet}</span>
          </Row>
        </dl>

        <div className="flex flex-col gap-2 sm:flex-row">{actions}</div>
      </CardContent>
    </Card>
  );
}
