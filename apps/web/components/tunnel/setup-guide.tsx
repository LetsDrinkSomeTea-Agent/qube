import { ConnectionAddress } from '@/components/container/connection-address';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DEFAULT_FORWARDED_PORTS, DEFAULT_WIREGUARD_PORT } from '@/lib/tunnel';
import type { TunnelStatus } from '@/types/tunnel';
import { ConnectForm } from './connect-form';

function Step({
  number,
  title,
  children,
}: {
  number: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <li className="flex flex-col gap-2">
      <h3 className="flex items-center gap-2 font-medium">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">
          {number}
        </span>
        {title}
      </h3>
      <div className="flex flex-col gap-2 text-sm text-muted-foreground md:pl-8">{children}</div>
    </li>
  );
}

interface SetupGuideProps {
  status: TunnelStatus;
  onSaved: (status: TunnelStatus) => void;
}

/** Einrichtung in vier Schritten, solange noch kein Verbindungscode gespeichert ist. */
export function SetupGuide({ status, onSaved }: SetupGuideProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Set up the tunnel</CardTitle>
        <CardDescription>Four steps, about five minutes.</CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="flex flex-col gap-6">
          <Step number={1} title="Get a small VPS">
            <p>
              Any small server with a public IPv4 address works, running Debian or Ubuntu, and you
              need root access. This host needs WireGuard in the kernel (Linux 5.6 or newer).
            </p>
          </Step>

          <Step number={2} title="Run this command on the VPS as root">
            <div className="rounded-md bg-muted p-2 text-foreground">
              <ConnectionAddress address={status.vpsSetupCommand} className="text-xs" />
            </div>
            <p>
              At the end it prints a connection code that starts with <code>qt1_</code>. Running it
              again shows the same code.
            </p>
          </Step>

          <Step number={3} title="Open the ports in the VPS provider's firewall">
            <ul className="list-disc pl-5">
              <li>
                <code>{DEFAULT_FORWARDED_PORTS}</code> TCP and UDP (the game ports)
              </li>
              <li>
                <code>{DEFAULT_WIREGUARD_PORT}</code> UDP (the tunnel itself)
              </li>
              <li>
                <code>80</code> and <code>443</code> TCP (the web UI and browser games)
              </li>
            </ul>
            <p>
              These are the defaults. If they were changed, the script prints the values to open.
            </p>
          </Step>

          <Step number={4} title="Paste the connection code">
            <ConnectForm dnsAvailable={status.dnsAvailable} onSaved={onSaved} />
          </Step>
        </ol>
      </CardContent>
    </Card>
  );
}
