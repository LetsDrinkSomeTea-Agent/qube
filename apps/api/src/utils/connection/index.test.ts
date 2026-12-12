import { describe, expect, test } from 'bun:test';
import { getGame } from '../../games';
import { buildAddress, buildDomain, getPublicHost } from '.';
import type { PortMapping } from '.';

const mapping = (name: string, host: number, container = host): PortMapping => ({
  name,
  host,
  container,
  protocol: 'tcp',
});
const base = { domain: 'x.example.com', publicHost: 'host.lan' };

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

describe('buildAddress', () => {
  const terraria = getGame('terraria')!;
  const scribblers = getGame('scribblers')!;

  test('uses domain and primary host port', () => {
    const address = buildAddress({
      ...base,
      game: terraria,
      traefik: false,
      portMappings: [mapping('game', 7778, 7777)],
    });
    expect(address).toBe('x.example.com:7778');
  });

  test('falls back to the public host without a domain', () => {
    const address = buildAddress({
      ...base,
      domain: null,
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
    expect(address).toBe('x.example.com:2456');
  });

  test('web game behind Traefik is an https URL', () => {
    expect(buildAddress({ ...base, game: scribblers, traefik: true, portMappings: [] })).toBe(
      'https://x.example.com'
    );
  });

  test('web game without Traefik is an http URL with its host port', () => {
    const address = buildAddress({
      ...base,
      domain: null,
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
