export const dynamic = 'force-dynamic';

import Navbar from '@/components/navigation/navbar';
import { TunnelView } from '@/components/tunnel/tunnel-view';
import { getTunnel } from '@/lib/api';
import { describeTunnelError } from '@/lib/tunnel';

export default async function Page() {
  const { data, error, status } = await getTunnel();

  return (
    <div className="flex flex-col min-h-screen">
      <Navbar />
      <main className="flex-1 container mx-auto px-4 py-4 md:py-8">
        <div className="flex flex-col gap-6 max-w-3xl">
          <div className="flex flex-col gap-2">
            <h1 className="text-3xl font-bold tracking-tight">Tunnel</h1>
            <p className="text-muted-foreground">
              Play without opening ports on your router. Players connect to a VPS, which forwards
              the game ports through WireGuard to this host. Players keep their real IP address. The
              web UI and browser games (ports 80/443) can go through the tunnel as well.
            </p>
          </div>
          <TunnelView
            initial={data}
            initialError={error ? describeTunnelError(error, status) : null}
          />
        </div>
      </main>
    </div>
  );
}
