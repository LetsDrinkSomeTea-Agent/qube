export const dynamic = 'force-dynamic';

import Navbar from '@/components/navigation/navbar';
import { SetupWizard } from '@/components/setup/setup-wizard';
import { getSetup, getTunnel } from '@/lib/api';
import { describeSetupError } from '@/lib/setup';
import { describeTunnelError } from '@/lib/tunnel';

export default async function Page() {
  const [setup, tunnel] = await Promise.all([getSetup(), getTunnel()]);

  return (
    <div className="flex flex-col min-h-screen">
      <Navbar />
      <main className="flex-1 container mx-auto px-4 py-4 md:py-8">
        <div className="flex flex-col gap-6 max-w-3xl">
          <div className="flex flex-col gap-2">
            <h1 className="text-3xl font-bold tracking-tight">Setup guide</h1>
            <p className="text-muted-foreground">
              Set up qube step by step. You see what is already done and what is left.
            </p>
          </div>
          {setup.data ? (
            <SetupWizard
              initial={setup.data}
              tunnel={tunnel.data}
              tunnelError={tunnel.error ? describeTunnelError(tunnel.error, tunnel.status) : null}
            />
          ) : (
            <div role="alert" className="bg-destructive/15 text-destructive p-4 rounded-md text-sm">
              {describeSetupError(setup.error ?? 'Unknown error', setup.status)}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
