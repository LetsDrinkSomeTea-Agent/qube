import { describe, expect, test } from 'bun:test';
import { getGame } from '../../games';
import { ContainerService } from '../container/service';
import { buildContainerSpec, hostPortsOf, readAssignedPorts } from './spec';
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
    // sameAsHost: the container listens on the host ports, so the ports stay adjacent.
    expect(spec.portBindings.map((p) => [p.host, p.container])).toEqual([
      [2500, 2500],
      [2501, 2501],
    ]);
    expect(spec.env['SERVER_PORT']).toBe('2500');
  });

  test('a port with a second protocol is published for both at the same number', () => {
    const spec = buildContainerSpec({
      ...base,
      game: getGame('satisfactory')!,
      options: { maxPlayers: 4, autosaveCount: 5, experimental: false },
      hostPorts: { game: 7790, messaging: 8888 },
    });
    expect(spec.portBindings).toEqual([
      { host: 7790, container: 7790, protocol: 'udp' },
      { host: 7790, container: 7790, protocol: 'tcp' },
      { host: 8888, container: 8888, protocol: 'tcp' },
    ]);
    expect(spec.env['SERVERGAMEPORT']).toBe('7790');
  });

  test('a port without sameAsHost keeps its fixed container port', () => {
    const spec = buildContainerSpec({
      ...base,
      game: getGame('factorio')!,
      options: { preset: 'default', spaceAge: false },
      hostPorts: { game: 34200 },
    });
    expect(spec.portBindings).toEqual([{ host: 34200, container: 34200, protocol: 'udp' }]);
    expect(spec.internalPorts).toEqual([{ container: 27015, protocol: 'tcp' }]);
  });

  test('stores the host ports in a label so the ports can be recognised later', () => {
    const { labels } = buildContainerSpec(terraria({}, { game: 7790 }));
    expect(readAssignedPorts(labels)).toEqual({ game: 7790 });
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

describe('readAssignedPorts', () => {
  test('is empty for servers without the label or with a broken one', () => {
    expect(readAssignedPorts({})).toEqual({});
    expect(readAssignedPorts({ 'qube.server.ports': 'nope' })).toEqual({});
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

describe('reading port mappings back', () => {
  const bindings = (entries: Record<string, string>) =>
    Object.fromEntries(
      Object.entries(entries).map(([container, host]) => [container, [{ HostPort: host }]])
    );
  const read = (game: string, entries: Record<string, string>, labels: Record<string, string>) =>
    ContainerService.readPortMappings(bindings(entries), getGame(game), false, labels).map(
      (m) => `${m.name} ${m.host}:${m.container}/${m.protocol}`
    );

  test('finds sameAsHost ports by the stored host ports', () => {
    const labels = { 'qube.server.ports': JSON.stringify({ game: 7790, messaging: 7791 }) };
    const mappings = read(
      'satisfactory',
      { '7790/udp': '7790', '7790/tcp': '7790', '7791/tcp': '7791' },
      labels
    );
    expect(mappings.sort()).toEqual([
      'game 7790:7790/tcp',
      'game 7790:7790/udp',
      'messaging 7791:7791/tcp',
    ]);
  });

  test('servers created before sameAsHost keep their old container ports', () => {
    expect(read('valheim', { '2456/udp': '2500', '2457/udp': '2501' }, {})).toEqual([
      'game 2500:2456/udp',
      'game 2501:2457/udp',
    ]);
  });

  test('the new mapping of a re-created server round-trips through the label', () => {
    const spec = buildContainerSpec({
      ...base,
      game: getGame('valheim')!,
      options: { worldName: 'W', serverPassword: 'secret123', public: false },
      hostPorts: { game: 2500 },
    });
    const entries = Object.fromEntries(
      spec.portBindings.map((p) => [`${p.container}/${p.protocol}`, String(p.host)])
    );
    const mappings = ContainerService.readPortMappings(
      bindings(entries),
      getGame('valheim'),
      false,
      spec.labels
    );
    expect(hostPortsOf(mappings)).toEqual({ game: 2500 });
  });
});
