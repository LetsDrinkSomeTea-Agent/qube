import { parsePortRange, type PortRange } from '../ports/range';

/**
 * Connection code: what the VPS setup script prints and the user pastes into the web UI.
 * `qt1_` + base64url(JSON). It contains qube's private WireGuard key, so treat it like a password.
 */
export interface ConnectionCode {
  /** `<host>:<udp port>` of the VPS WireGuard listener. */
  endpoint: string;
  /** Host part of the endpoint. */
  host: string;
  /** WireGuard public key of the VPS. */
  peerPublicKey: string;
  /** WireGuard private key of qube. */
  privateKey: string;
  portRange: PortRange;
}

type CodePayload = Pick<ConnectionCode, 'endpoint' | 'peerPublicKey' | 'privateKey'> & {
  /** `FROM-TO` */
  portRange: string;
};

const PREFIX = 'qt1_';
const WIREGUARD_KEY = /^[A-Za-z0-9+/]{43}=$/;
const ENDPOINT = /^([A-Za-z0-9.-]+):(\d{1,5})$/;
const MAX_PORT = 65535;

function requireKey(value: unknown, field: string): string {
  if (typeof value !== 'string' || !WIREGUARD_KEY.test(value)) {
    throw new Error(`Connection code: ${field} is not a WireGuard key`);
  }
  return value;
}

function parseEndpoint(value: unknown): { endpoint: string; host: string } {
  const match = typeof value === 'string' ? ENDPOINT.exec(value) : null;
  const port = Number(match?.[2]);
  if (!match || port < 1 || port > MAX_PORT) {
    throw new Error('Connection code: endpoint must look like vps.example.org:25100');
  }
  return { endpoint: value as string, host: match[1]! };
}

/** Builds the code from its fields (the VPS script does the same in shell). */
export function encodeConnectionCode(payload: CodePayload): string {
  return PREFIX + Buffer.from(JSON.stringify(payload)).toString('base64url');
}

/** Validates strictly; throws an error that can be shown to the user. Whitespace is ignored. */
export function decodeConnectionCode(input: string): ConnectionCode {
  const code = input.replace(/\s+/g, '');
  if (!code.startsWith(PREFIX)) {
    throw new Error(`Connection code must start with ${PREFIX} (copy the whole line from the VPS)`);
  }
  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(code.slice(PREFIX.length), 'base64url').toString('utf8'));
  } catch {
    throw new Error('Connection code is damaged (copy it again, completely)');
  }
  if (typeof json !== 'object' || json === null || Array.isArray(json)) {
    throw new Error('Connection code is damaged (copy it again, completely)');
  }
  const fields = json as Record<string, unknown>;
  const portRange = parsePortRange(String(fields.portRange ?? ''), 'Connection code: portRange');
  if (!portRange) throw new Error('Connection code: portRange is missing');
  return {
    ...parseEndpoint(fields.endpoint),
    peerPublicKey: requireKey(fields.peerPublicKey, 'peerPublicKey'),
    privateKey: requireKey(fields.privateKey, 'privateKey'),
    portRange,
  };
}
