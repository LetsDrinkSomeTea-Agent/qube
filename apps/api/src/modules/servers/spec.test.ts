import { describe, expect, test } from 'bun:test';
import { getGame } from '../../games';
import { buildContainerSpec, hostPortsOf } from './spec';
import type { SpecInput } from './spec';

const base = {
  secrets: {},
  name: 'My Server',
  image: 'img:1',
  slug: null,
  domain: null,
  traefik: false,
  network: 'qube-server-network',
} satisfies Partial<SpecInput>;

const terraria = (options: Record<string, unknown>, hostPorts = { game: 7777 }): SpecInput => ({
  ...base,
  game: getGame('terraria')!,
  options: {
    worldName: 'World',
    worldSize: 'medium',
    difficulty: 'classic',
    maxPlayers: 8,
    ...options,
  },
  hostPorts,
});

describe('option labels', () => {
  test('store the options without secrets', () => {
    const { labels } = buildContainerSpec(terraria({ password: 'hunter2' }));
    const stored = JSON.parse(labels['qube.server.options']!);
    expect(stored).toEqual({
      worldName: 'World',
      worldSize: 'medium',
      difficulty: 'classic',
      maxPlayers: 8,
    });
    expect(JSON.stringify(labels)).not.toContain('hunter2');
  });

  test('remember which secrets are set', () => {
    expect(
      JSON.parse(buildContainerSpec(terraria({ password: 'x' })).labels['qube.server.secrets']!)
    ).toEqual(['password']);
    expect(JSON.parse(buildContainerSpec(terraria({})).labels['qube.server.secrets']!)).toEqual([]);
  });

  test('the password still reaches the container (cmd), not the labels', () => {
    const spec = buildContainerSpec(terraria({ password: 'hunter2' }));
    expect(spec.cmd).toContain('hunter2');
  });
});

describe('taking over a server', () => {
  test('keeps the given host ports instead of the container ports', () => {
    const spec = buildContainerSpec(terraria({}, { game: 7790 }));
    expect(spec.portBindings).toEqual([{ host: 7790, container: 7777, protocol: 'tcp' }]);
  });

  test('keeps the server identity, which names the container and its data volume', () => {
    expect(buildContainerSpec({ ...terraria({}), serverId: 'abc123' }).serverId).toBe('abc123');
    expect(buildContainerSpec(terraria({})).serverId).toBeUndefined();
  });

  test('a port range moves as a whole', () => {
    const spec = buildContainerSpec({
      ...base,
      game: getGame('valheim')!,
      options: { worldName: 'W', serverPassword: 'secret123', public: false },
      hostPorts: { game: 2500 },
    });
    expect(spec.portBindings.map((p) => [p.host, p.container])).toEqual([
      [2500, 2456],
      [2501, 2457],
    ]);
  });

  test('fails when a port of the game has no host port', () => {
    expect(() => buildContainerSpec(terraria({}, {} as { game: number }))).toThrow(
      "no host port for 'game'"
    );
  });

  test('web games keep slug, domain and the Traefik labels', () => {
    const spec = buildContainerSpec(
      {
        ...base,
        game: getGame('scribblers')!,
        options: { language: 'de_DE', rounds: 5, public: true },
        slug: 'my-server',
        domain: 'my-server.example.org',
        traefik: true,
        hostPorts: {},
      },
      { DOMAIN: 'example.org', TRAEFIK_ENTRYPOINT: 'websecure' }
    );
    expect(spec.labels['qube.server.slug']).toBe('my-server');
    expect(spec.labels['traefik.http.routers.my-server-rtr.rule']).toBe(
      'Host(`my-server.example.org`)'
    );
  });
});

describe('hostPortsOf', () => {
  test('takes the lowest host port of each named mapping', () => {
    expect(
      hostPortsOf([
        { name: 'game', host: 2501, container: 2457, protocol: 'udp' },
        { name: 'game', host: 2500, container: 2456, protocol: 'udp' },
        { name: 'query', host: 9000, container: 9000, protocol: 'tcp' },
      ])
    ).toEqual({ game: 2500, query: 9000 });
  });
});
