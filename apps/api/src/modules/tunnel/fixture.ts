import { decodeConnectionCode, encodeConnectionCode, type WebMode } from '../../utils/tunnel/code';
import type { ActiveTunnel } from './store';

/** A saved tunnel for tests; `gameHost`, `dnsRecord`, `previousRecords`, endpoint and web mode can be overridden. */
export function savedTunnel(
  overrides: Partial<Pick<ActiveTunnel, 'gameHost' | 'dnsRecord' | 'previousRecords'>> & {
    endpoint?: string;
    web?: WebMode;
  } = {}
): ActiveTunnel {
  const code = encodeConnectionCode({
    endpoint: overrides.endpoint ?? 'vps.example.org:25100',
    peerPublicKey: `${'A'.repeat(43)}=`,
    privateKey: `${'B'.repeat(43)}=`,
    portRange: '25000-25099',
    web: overrides.web,
  });
  return {
    code,
    gameHost: overrides.gameHost ?? null,
    dnsRecord: overrides.dnsRecord ?? null,
    previousRecords: overrides.previousRecords ?? [],
    savedAt: '2026-12-17T10:00:00.000Z',
    connection: decodeConnectionCode(code),
  };
}
