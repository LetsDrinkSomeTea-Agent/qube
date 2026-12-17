import { describe, expect, test } from 'bun:test';
import { savedTunnel } from './fixture';
import {
  findServersOutside,
  lastLogLines,
  parseLatestHandshake,
  serverFactsOf,
  tunnelState,
  vpsSetupCommand,
  webFields,
  type ServerFacts,
} from './status';

const now = new Date('2026-12-17T12:00:00Z');
const secondsAgo = (s: number) => new Date(now.getTime() - s * 1000);

describe('parseLatestHandshake', () => {
  test('takes the newest handshake, 0 means none', () => {
    expect(parseLatestHandshake('')).toBeNull();
    expect(parseLatestHandshake('KEY=\t0\n')).toBeNull();
    expect(parseLatestHandshake('KEY=\t1766000000\n')).toEqual(new Date(1766000000 * 1000));
    expect(parseLatestHandshake('A=\t1766000000\nB=\t1766000100\n')).toEqual(
      new Date(1766000100 * 1000)
    );
  });
});

describe('tunnelState', () => {
  const base = { container: 'running' as const, startedAt: secondsAgo(3600), now };

  test('connected with a handshake younger than 180 s', () => {
    expect(tunnelState({ ...base, lastHandshake: secondsAgo(179) })).toBe('connected');
    expect(tunnelState({ ...base, lastHandshake: secondsAgo(180) })).toBe('no-handshake');
  });

  test('starting only in the first 30 s and without a handshake', () => {
    expect(tunnelState({ ...base, startedAt: secondsAgo(10), lastHandshake: null })).toBe(
      'starting'
    );
    expect(tunnelState({ ...base, startedAt: secondsAgo(30), lastHandshake: null })).toBe(
      'no-handshake'
    );
    expect(
      tunnelState({ ...base, startedAt: secondsAgo(10), lastHandshake: secondsAgo(500) })
    ).toBe('no-handshake');
  });

  test('connected wins during the start', () => {
    expect(tunnelState({ ...base, startedAt: secondsAgo(5), lastHandshake: secondsAgo(2) })).toBe(
      'connected'
    );
  });

  test('a missing or stopped container is an error', () => {
    for (const container of ['missing', 'stopped'] as const) {
      expect(tunnelState({ ...base, container, lastHandshake: secondsAgo(1) })).toBe('error');
    }
  });

  test('unknown start time counts as long running', () => {
    expect(tunnelState({ ...base, startedAt: null, lastHandshake: null })).toBe('no-handshake');
  });
});

test('lastLogLines keeps the last non-empty lines', () => {
  expect(lastLogLines('')).toBeNull();
  expect(lastLogLines('a\n\nb  \nc\nd\ne\nf\n')).toBe('b\nc\nd\ne\nf');
  expect(lastLogLines('a\nb\nc', 2)).toBe('b\nc');
});

describe('serverFactsOf', () => {
  const inspected = {
    Id: 'abc',
    Name: '/srv-1',
    Config: { Labels: { 'qube.server': 'true', 'qube.server.name': 'My Server' } },
    HostConfig: {
      PortBindings: {
        '25565/tcp': [{ HostPort: '25565' }],
        '24454/udp': [{ HostPort: '30000' }],
        '1/tcp': null,
      },
    },
    NetworkSettings: { Networks: { 'qube-tunnel': {} } },
  };

  test('reads name, host ports and networks', () => {
    expect(serverFactsOf(inspected)).toEqual({
      id: 'abc',
      name: 'My Server',
      viaTraefik: false,
      hostPorts: [25565, 30000],
      networks: ['qube-tunnel'],
    });
  });

  test('recognises Traefik web games, falls back to the container name, skips other containers', () => {
    const web = {
      ...inspected,
      Config: { Labels: { 'qube.server': 'true', 'traefik.enable': 'true' } },
    };
    expect(serverFactsOf(web)).toMatchObject({ name: 'srv-1', viaTraefik: true });
    expect(serverFactsOf({ ...inspected, Config: { Labels: {} } })).toBeNull();
  });
});

describe('findServersOutside', () => {
  const range = { from: 25000, to: 25099 };
  const server = (over: Partial<ServerFacts>): ServerFacts => ({
    id: 'id',
    name: 'name',
    viaTraefik: false,
    hostPorts: [25001],
    networks: ['qube-tunnel'],
    ...over,
  });
  const reasonsOf = (over: Partial<ServerFacts>) =>
    findServersOutside([server(over)], range, 'qube-tunnel')[0]?.reasons ?? [];

  test('a server in the range and the tunnel network is fine (range ends included)', () => {
    expect(reasonsOf({})).toEqual([]);
    expect(reasonsOf({ hostPorts: [25000, 25099] })).toEqual([]);
  });

  test('a port outside the range', () => {
    expect(reasonsOf({ hostPorts: [25001, 25100] })).toEqual(['ports']);
    expect(reasonsOf({ hostPorts: [24999] })).toEqual(['ports']);
  });

  test('another network', () => {
    expect(reasonsOf({ networks: ['qube-server-network'] })).toEqual(['network']);
  });

  test('both reasons', () => {
    expect(reasonsOf({ hostPorts: [7777], networks: [] })).toEqual(['ports', 'network']);
  });

  test('web games behind Traefik are left out', () => {
    expect(
      reasonsOf({ viaTraefik: true, hostPorts: [], networks: ['qube-server-network'] })
    ).toEqual([]);
  });

  test('reports id and name', () => {
    expect(
      findServersOutside(
        [server({ id: 'x1', name: 'Survival', hostPorts: [1] })],
        range,
        'qube-tunnel'
      )
    ).toEqual([{ id: 'x1', name: 'Survival', reasons: ['ports'] }]);
  });
});

test('vpsSetupCommand uses the default script URL unless overridden', () => {
  expect(vpsSetupCommand({})).toBe(
    'curl -fsSL https://raw.githubusercontent.com/zaroc-dev/qube/master/apps/tunnel/vps/setup.sh | sudo sh'
  );
  expect(vpsSetupCommand({ QUBE_TUNNEL_SETUP_URL: 'https://example.org/s.sh' })).toBe(
    'curl -fsSL https://example.org/s.sh | sudo sh'
  );
});

describe('webFields', () => {
  test('no tunnel: no web mode, no records', () => {
    expect(webFields(null)).toEqual({ web: null, domainRecords: [] });
  });

  test('web mode of the code (older code: off) and the managed record names', () => {
    expect(webFields(savedTunnel())).toEqual({ web: 'off', domainRecords: [] });
    const tunnel = savedTunnel({
      web: 'dnat',
      managedRecords: [
        { zone: 'example.org', name: 'qube-test' },
        { zone: 'example.org', name: '*.qube-test' },
      ],
    });
    expect(webFields(tunnel)).toEqual({ web: 'dnat', domainRecords: ['qube-test', '*.qube-test'] });
  });
});
