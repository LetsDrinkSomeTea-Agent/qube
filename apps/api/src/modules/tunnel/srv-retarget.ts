import { getGame } from '../../games';
import { SRV_LABEL } from '../../utils/connection';
import { isIpv4 } from '../../utils/dns';
import { readAssignedPorts } from '../servers/spec';

/** A server with an SRV record, as far as retargeting needs it. */
export interface SrvServer {
  name: string;
  /** Record name relative to the DNS zone. */
  record: string;
  /** Host port the record points to; null when the labels do not tell. */
  port: number | null;
}

export type SrvChange =
  | { kind: 'set'; server: SrvServer; port: number }
  | { kind: 'delete'; server: SrvServer }
  | { kind: 'skip'; server: SrvServer };

/** The host name SRV records can point to; null for nothing or an IP address (SRV targets must be names). */
export function srvTargetOf(host: string | null | undefined): string | null {
  const target = host?.trim().replace(/\.$/, '');
  return target && !isIpv4(target) ? target : null;
}

/** Null for containers without an SRV record. */
export function srvServerOf(labels: Record<string, string>): SrvServer | null {
  const record = labels[SRV_LABEL];
  if (!record) return null;
  const portName = getGame(labels['qube.server.game'] ?? '')?.srv?.port;
  const port = portName ? readAssignedPorts(labels)[portName] : undefined;
  return { name: labels['qube.server.name'] || record, record, port: port ?? null };
}

/** What to do with each record when players are to connect to `target` (null = no usable host name). */
export function planSrvRetarget(target: string | null, servers: SrvServer[]): SrvChange[] {
  return servers.map((server) => {
    if (!target) return { kind: 'delete', server };
    return server.port === null
      ? { kind: 'skip', server }
      : { kind: 'set', server, port: server.port };
  });
}
