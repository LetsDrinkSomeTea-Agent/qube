import { describe, expect, test } from 'bun:test';
import { buildSetupStatus, type SetupInput } from './status';

const base: SetupInput = {
  saved: { reachability: null, completedAt: null },
  domain: null,
  traefikActive: false,
  traefikEnabled: false,
  dns: null,
  curseforgeKeySet: false,
  tunnelState: null,
  dockerReachable: true,
  servers: 0,
  memoryTotalMb: 8192,
  cpus: 4,
  gameHost: 'localhost',
  portRange: null,
};
const checks = (changes: Partial<SetupInput>) => buildSetupStatus({ ...base, ...changes }).checks;
const withChoice = (reachability: 'router' | 'tunnel') => ({
  saved: { reachability, completedAt: null },
});

describe('buildSetupStatus', () => {
  test('passes the figures and the saved choice through', () => {
    const status = buildSetupStatus({
      ...base,
      saved: { reachability: 'router', completedAt: '2026-12-17T10:00:00.000Z' },
      portRange: { from: 25000, to: 25099 },
      servers: 2,
      gameHost: 'play.example.org',
    });
    expect(status).toMatchObject({
      reachability: 'router',
      completedAt: '2026-12-17T10:00:00.000Z',
      gameHost: 'play.example.org',
      portRange: { from: 25000, to: 25099 },
      memoryTotalMb: 8192,
      cpus: 4,
      servers: 2,
    });
  });

  test('docker', () => {
    expect(checks({}).docker.state).toBe('ok');
    expect(checks({ dockerReachable: false }).docker).toEqual({
      state: 'action',
      detail: 'Docker is not reachable through /var/run/docker.sock',
    });
  });

  test('domain', () => {
    expect(checks({ domain: 'qube.example.org' }).domain).toEqual({
      state: 'ok',
      detail: 'Web UI at qube.example.org',
    });
    expect(checks({}).domain.state).toBe('action');
  });

  test('https', () => {
    const active = checks({ traefikActive: true, domain: 'qube.example.org' }).https;
    expect(active.state).toBe('ok');
    expect(active.detail).toContain('qube.example.org');
    const off = checks({}).https;
    expect(off.state).toBe('optional');
    expect(off.detail).toContain('TRAEFIK_ENABLED is not true');
    expect(checks({ traefikEnabled: true }).https.detail).toContain('DOMAIN is not set');
  });

  test('dns', () => {
    const complete = { provider: 'hetzner', zone: 'example.org' };
    const withSrv = checks({ dns: { ...complete, srvActive: true } }).dns;
    expect(withSrv.state).toBe('ok');
    expect(withSrv.detail).toContain('hetzner zone example.org');
    expect(withSrv.detail).toContain('SRV records are active');
    const withoutSrv = checks({ dns: { ...complete, srvActive: false } }).dns;
    expect(withoutSrv.state).toBe('ok');
    expect(withoutSrv.detail).toContain('stay off');
    expect(checks({ dns: null }).dns.state).toBe('optional');
    expect(checks({ dns: { error: 'needs HETZNER_API_TOKEN' } }).dns).toEqual({
      state: 'action',
      detail: 'needs HETZNER_API_TOKEN',
    });
  });

  test('curseforge', () => {
    expect(checks({ curseforgeKeySet: true }).curseforge.state).toBe('ok');
    expect(checks({}).curseforge.state).toBe('optional');
  });

  test('tunnel', () => {
    expect(checks({ ...withChoice('tunnel'), tunnelState: 'connected' }).tunnel.state).toBe('ok');
    const failing = checks({ ...withChoice('tunnel'), tunnelState: 'no-handshake' }).tunnel;
    expect(failing.state).toBe('action');
    expect(failing.detail).toContain('no-handshake');
    expect(checks(withChoice('router')).tunnel.state).toBe('off');
    expect(checks({}).tunnel.state).toBe('optional');
  });

  test('portRange', () => {
    const range = { portRange: { from: 25000, to: 25099 } };
    expect(checks(range).portRange).toEqual({
      state: 'ok',
      detail: 'New servers get ports 25000-25099',
    });
    expect(checks({ ...withChoice('tunnel'), ...range }).portRange.state).toBe('ok');
    expect(checks(withChoice('router')).portRange.state).toBe('optional');
    expect(checks(withChoice('router')).portRange.detail).toContain('QUBE_PORT_RANGE');
    expect(checks(withChoice('tunnel')).portRange.state).toBe('action');
    expect(checks({}).portRange.state).toBe('optional');
  });

  test('firstServer', () => {
    expect(checks({}).firstServer.state).toBe('action');
    expect(checks({ servers: 1 }).firstServer.state).toBe('ok');
  });
});
