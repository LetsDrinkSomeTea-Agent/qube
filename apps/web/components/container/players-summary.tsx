import { formatPlayerCount, type PlayerStatus } from '@/lib/players';

/** Kurzform für Karten: "3/20 online", "starting…" oder "unavailable". */
export function PlayersSummary({ status }: { status: PlayerStatus }) {
  switch (status.kind) {
    case 'online':
      return <span>{formatPlayerCount(status.online.length, status.max)} online</span>;
    case 'starting':
      return <span className="text-muted-foreground">starting…</span>;
    case 'unavailable':
      return <span className="text-muted-foreground">unavailable</span>;
  }
}
