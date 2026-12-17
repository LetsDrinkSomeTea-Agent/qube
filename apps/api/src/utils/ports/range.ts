const MAX_PORT = 65535;

/** Inclusive span of host ports servers may use, e.g. the ports a tunnel forwards. */
export interface PortRange {
  from: number;
  to: number;
}

/**
 * Parses 'FROM-TO' (inclusive); empty means no limit. Throws on anything else, a typo must not go
 * unnoticed. `source` names where the value came from, for the error message.
 */
export function parsePortRange(
  value: string | undefined,
  source = 'QUBE_PORT_RANGE'
): PortRange | null {
  if (!value?.trim()) return null;
  const match = /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(value);
  const from = Number(match?.[1]);
  const to = Number(match?.[2]);
  if (!match || from < 1 || to > MAX_PORT || from > to) {
    throw new Error(`${source} must look like 25000-25099, got '${value}'`);
  }
  return { from, to };
}
