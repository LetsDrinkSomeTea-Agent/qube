import { describe, expect, test } from 'bun:test';
import { planSrvRetarget, srvServerOf, srvTargetOf, type SrvServer } from './srv-retarget';

const server = (port: number | null, record = '_minecraft._tcp.survival.qube'): SrvServer => ({
  name: 'survival',
  record,
  port,
});

describe('srvTargetOf', () => {
  test('accepts a host name and drops the trailing dot', () => {
    expect(srvTargetOf(' play.example.org. ')).toBe('play.example.org');
  });

  test('refuses nothing and IP addresses', () => {
    expect(srvTargetOf(undefined)).toBeNull();
    expect(srvTargetOf('  ')).toBeNull();
    expect(srvTargetOf('203.0.113.10')).toBeNull();
  });
});

describe('srvServerOf', () => {
  const labels = {
    'qube.server.name': 'survival',
    'qube.server.game': 'minecraft-java',
    'qube.server.srv': '_minecraft._tcp.survival.qube',
    'qube.server.ports': JSON.stringify({ game: 25003 }),
  };

  test('reads record and the port named by the game', () => {
    expect(srvServerOf(labels)).toEqual({
      name: 'survival',
      record: '_minecraft._tcp.survival.qube',
      port: 25003,
    });
  });

  test('port is null without a ports label or for an unknown game', () => {
    expect(srvServerOf({ ...labels, 'qube.server.ports': 'nope' })?.port).toBeNull();
    expect(srvServerOf({ ...labels, 'qube.server.game': 'nope' })?.port).toBeNull();
  });

  test('null without an SRV label', () => {
    expect(srvServerOf({ 'qube.server.name': 'web' })).toBeNull();
  });
});

describe('planSrvRetarget', () => {
  test('sets every record to its stored port', () => {
    const a = server(25003);
    const b = server(25010, '_minecraft._tcp.creative.qube');
    expect(planSrvRetarget('play.example.org', [a, b])).toEqual([
      { kind: 'set', server: a, port: 25003 },
      { kind: 'set', server: b, port: 25010 },
    ]);
  });

  test('skips a record whose port is unknown', () => {
    const a = server(null);
    expect(planSrvRetarget('play.example.org', [a])).toEqual([{ kind: 'skip', server: a }]);
  });

  test('deletes the records when there is no host name to point to', () => {
    const a = server(25003);
    expect(planSrvRetarget(null, [a])).toEqual([{ kind: 'delete', server: a }]);
  });

  test('nothing to do without servers', () => {
    expect(planSrvRetarget('play.example.org', [])).toEqual([]);
  });
});
