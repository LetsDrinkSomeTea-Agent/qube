import { describe, expect, test } from 'bun:test';
import { getGame } from '../../games';
import { savedTunnel } from '../../modules/tunnel/fixture';
import {
  buildAddress,
  buildDomain,
  getConnectionHost,
  getPublicHost,
  serverDomainOf,
  SRV_LABEL,
} from '.';
import type { PortMapping } from '.';

const mapping = (name: string, host: number, container = host): PortMapping => ({
  name,
  host,
  container,
  protocol: 'tcp',
});
const base = { domain: null, host: 'qube.example.com' };

describe('buildDomain', () => {
  test('joins slug and base domain', () => {
    expect(buildDomain('x', 'example.com')).toBe('x.example.com');
    expect(buildDomain('x', null)).toBeNull();
  });
});

describe('getPublicHost', () => {
  test('defaults to localhost', () => {
    expect(getPublicHost({})).toBe('localhost');
    expect(getPublicHost({ QUBE_PUBLIC_HOST: 'play.example.com' })).toBe('play.example.com');
  });
});

describe('getConnectionHost', () => {
  test('prefers the base domain over the public host', () => {
    expect(
      getConnectionHost({ DOMAIN: 'qube.example.com', QUBE_PUBLIC_HOST: 'host.lan' }, null)
    ).toBe('qube.example.com');
    expect(getConnectionHost({ QUBE_PUBLIC_HOST: 'host.lan' }, null)).toBe('host.lan');
    expect(getConnectionHost({}, null)).toBe('localhost');
  });

  test('QUBE_GAME_HOST wins (servers behind the tunnel are reached at the VPS)', () => {
    expect(
      getConnectionHost({ DOMAIN: 'qube.example.com', QUBE_GAME_HOST: 'play.example.com' }, null)
    ).toBe('play.example.com');
  });

  test('the saved tunnel wins over everything: game host, else the VPS host', () => {
    const env = { DOMAIN: 'qube.example.com', QUBE_GAME_HOST: 'env.example.com' };
    expect(getConnectionHost(env, savedTunnel({ gameHost: 'play.example.com' }))).toBe(
      'play.example.com'
    );
    expect(getConnectionHost(env, savedTunnel())).toBe('vps.example.org');
  });
});

describe('buildAddress', () => {
  const terraria = getGame('terraria')!;
  const scribblers = getGame('scribblers')!;

  test('port game: base domain and primary host port, no subdomain', () => {
    const address = buildAddress({
      ...base,
      game: terraria,
      traefik: false,
      portMappings: [mapping('game', 7778, 7777)],
    });
    expect(address).toBe('qube.example.com:7778');
  });

  test('port game without DOMAIN: public host and port', () => {
    const address = buildAddress({
      ...base,
      host: 'host.lan',
      game: terraria,
      traefik: false,
      portMappings: [mapping('game', 7777)],
    });
    expect(address).toBe('host.lan:7777');
  });

  test('uses the first port of a range', () => {
    const valheim = getGame('valheim')!;
    const address = buildAddress({
      ...base,
      game: valheim,
      traefik: false,
      portMappings: [mapping('game', 2456), mapping('game', 2457)],
    });
    expect(address).toBe('qube.example.com:2456');
  });

  test('web game behind Traefik is an https URL with its subdomain', () => {
    const address = buildAddress({
      ...base,
      domain: 'x.qube.example.com',
      game: scribblers,
      traefik: true,
      portMappings: [],
    });
    expect(address).toBe('https://x.qube.example.com');
  });

  test('web game without Traefik is an http URL with its host port', () => {
    const address = buildAddress({
      ...base,
      host: 'host.lan',
      game: scribblers,
      traefik: false,
      portMappings: [mapping('web', 49153, 8080)],
    });
    expect(address).toBe('http://host.lan:49153');
  });

  test('is null when no primary port is mapped', () => {
    expect(buildAddress({ ...base, game: terraria, traefik: false, portMappings: [] })).toBeNull();
  });
});

describe('SRV games', () => {
  const minecraft = getGame('minecraft-java')!;
  const ports = [mapping('game', 25001, 25565)];

  test('the bare domain once the record exists, else host and port', () => {
    const params = {
      game: minecraft,
      traefik: false,
      host: 'play.example.com',
      portMappings: ports,
    };
    expect(buildAddress({ ...params, domain: 'survival.qube.example.com' })).toBe(
      'survival.qube.example.com'
    );
    expect(buildAddress({ ...params, domain: null })).toBe('play.example.com:25001');
  });

  test('serverDomainOf needs the SRV label for non-web games', () => {
    const labels = { 'qube.server.domain': 'survival.qube.example.com' };
    expect(serverDomainOf(minecraft, labels)).toBeNull();
    expect(
      serverDomainOf(minecraft, { ...labels, [SRV_LABEL]: '_minecraft._tcp.survival.qube' })
    ).toBe('survival.qube.example.com');
    expect(serverDomainOf(getGame('terraria')!, { ...labels, [SRV_LABEL]: 'x' })).toBeNull();
  });
});
