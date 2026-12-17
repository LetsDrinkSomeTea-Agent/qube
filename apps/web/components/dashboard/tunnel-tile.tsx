import { TunnelBadge } from '@/components/tunnel/tunnel-badge';
import type { TunnelStatus } from '@/types/tunnel';
import Link from 'next/link';

/** Eine dezente Zeile: Tunnel-Stand, oder ein Hinweis auf die Einrichtung. Ohne API-Antwort nichts. */
export function TunnelTile({ tunnel }: { tunnel: TunnelStatus | null }) {
  if (!tunnel) return null;

  return (
    <Link
      href="/tunnel"
      className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
    >
      {tunnel.configured ? (
        <>
          Tunnel <TunnelBadge state={tunnel.state} />
        </>
      ) : (
        <span className="underline">Players outside your network? Set up a tunnel</span>
      )}
    </Link>
  );
}
