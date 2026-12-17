import { formatDateTime } from '@/lib/format';
import type { OutsideReason, TunnelSaveRequest, TunnelState, TunnelStatus } from '@/types/tunnel';

/** Standard-Ports des VPS-Skripts; abweichende Werte gibt das Skript selbst aus. */
export const DEFAULT_FORWARDED_PORTS = '25000-25099';
export const DEFAULT_WIREGUARD_PORT = 25100;

/**
 * `qt1_` und der Rest der Zeile, danach Zeilen, die nur aus base64url-Zeichen bestehen (ein hart
 * umbrochener Code). Eine Leerzeile oder Text mit Leerzeichen beendet den Code.
 */
const CONNECTION_CODE = /qt1_[^\s"'`]*(?:[ \t]*\r?\n[ \t]*[\w=-]+(?=[ \t]*(?:\r?\n|$)))*/;

/** Zieht den Verbindungscode aus eingefügtem Text (Skript-Ausgabe, Anführungszeichen, Leerraum, Umbrüche). */
export function normalizeConnectionCode(raw: string): string {
  const trimmed = raw.trim();
  const code = CONNECTION_CODE.exec(trimmed)?.[0];
  return code ? code.replace(/\s+/g, '') : trimmed;
}

/** Leeres Feld heißt: Standard (null). */
export function normalizeGameHost(raw: string): string | null {
  return raw.trim() || null;
}

interface SaveFields {
  code: string;
  gameHost: string | null;
  pointDomain: boolean;
  dnsAvailable: boolean;
}

/** `pointDomain` only goes out when DNS automation exists; the API ignores it otherwise. */
export const buildSaveRequest = ({
  code,
  gameHost,
  pointDomain,
  dnsAvailable,
}: SaveFields): TunnelSaveRequest => ({
  code,
  gameHost,
  ...(dnsAvailable && { pointDomain }),
});

const WEB_MODE_LABELS = {
  dnat: 'Forwarded by the VPS',
  proxy: 'Through the VPS web server (see README)',
  off: 'Not forwarded (game ports only)',
} as const;

/** Text for the "Web (80/443)" row of the status card. */
export const describeWebMode = (web: TunnelStatus['web']): string =>
  web === null ? '-' : WEB_MODE_LABELS[web];

const DISCONNECT_BASE =
  'Your servers stay as they are, but players can only reach them through a port forward on your router until you connect a tunnel again.';
const DISCONNECT_RECORDS =
  ' The DNS records that qube manages for your domain are set back to their previous values.';

export const describeDisconnect = ({
  domainRecords,
}: Pick<TunnelStatus, 'domainRecords'>): string =>
  domainRecords.length > 0 ? DISCONNECT_BASE + DISCONNECT_RECORDS : DISCONNECT_BASE;

interface StateInfo {
  label: string;
  badgeClass: string;
}

const STATE_INFO: Record<TunnelState, StateInfo> = {
  off: { label: 'Not set up', badgeClass: 'bg-muted-foreground' },
  starting: { label: 'Starting', badgeClass: 'bg-amber-500' },
  connected: { label: 'Connected', badgeClass: 'bg-green-600' },
  'no-handshake': { label: 'No handshake', badgeClass: 'bg-amber-500' },
  error: { label: 'Error', badgeClass: 'bg-red-500' },
};

export const describeState = (state: TunnelState): StateInfo => STATE_INFO[state];

const OUTSIDE_REASONS: Record<OutsideReason, string> = {
  ports:
    'A published port lies outside the forwarded range. Create the server again and restore a backup into it.',
  network:
    'Not in the tunnel network yet. It is moved there the next time you change its settings.',
};

export const describeOutsideReason = (reason: OutsideReason): string => OUTSIDE_REASONS[reason];

const SECOND_MS = 1000;
const MINUTE_S = 60;
const HOUR_S = 3600;
const DAY_S = 86400;

/** "12 s ago", "3 min ago"; ohne Handshake "never". */
export function formatAgo(iso: string | null, now: number): string {
  if (!iso) return 'never';
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / SECOND_MS));
  if (seconds < MINUTE_S) return `${seconds} s ago`;
  if (seconds < HOUR_S) return `${Math.floor(seconds / MINUTE_S)} min ago`;
  if (seconds < DAY_S) return `${Math.floor(seconds / HOUR_S)} h ago`;
  return `${Math.floor(seconds / DAY_S)} d ago`;
}

/** Relativ, sobald die Uhrzeit des Browsers bekannt ist; davor fest (kein Hydration-Unterschied). */
export const describeHandshake = (iso: string | null, now: number | null): string =>
  now === null ? (iso ? formatDateTime(iso) : 'never') : formatAgo(iso, now);

const NOT_FOUND = 404;

/** Verständliche Meldung, wenn die Tunnel-Route fehlt oder die API nicht antwortet. */
export function describeTunnelError(error: string, status: number | null): string {
  if (status === NOT_FOUND) {
    return 'This qube API does not support the tunnel yet. Update the API to the same version as the web app.';
  }
  return `Could not load the tunnel status: ${error}`;
}
