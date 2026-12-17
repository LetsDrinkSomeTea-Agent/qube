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
  tunnelWeb: null,
  vpsAddress: null,
  domainAddresses: [],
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

  test('https through the tunnel is named only with web forwarding', () => {
    const https = { traefikActive: true, domain: 'qube.example.org' };
    const through = (tunnelWeb: SetupInput['tunnelWeb']) =>
      checks({ ...https, ...withChoice('tunnel'), tunnelWeb }).https.detail;
    expect(through('dnat')).toBe('HTTPS via Traefik for qube.example.org (through the tunnel)');
    expect(through('proxy')).toContain('(through the tunnel)');
    expect(through('off')).toBe('HTTPS via Traefik for qube.example.org');
    expect(through(null)).toBe('HTTPS via Traefik for qube.example.org');
    expect(checks({ ...https, ...withChoice('router'), tunnelWeb: 'dnat' }).https.detail).toBe(
      'HTTPS via Traefik for qube.example.org'
    );
  });

  describe('domainDns', () => {
    const domain = 'qube.example.org';
    const tunnel = { ...withChoice('tunnel'), domain, tunnelWeb: 'dnat' as const };
    const vps = '203.0.113.10';
    const domainDns = (changes: Partial<SetupInput>) => checks(changes).domainDns;

    test('off without DOMAIN', () => {
      expect(domainDns({ domainAddresses: ['203.0.113.10'] }).state).toBe('off');
    });

    test('tunnel with web: ok when the VPS is among the addresses', () => {
      expect(
        domainDns({ ...tunnel, vpsAddress: vps, domainAddresses: ['198.51.100.1', vps] })
      ).toEqual({
        state: 'ok',
        detail: 'qube.example.org points to the VPS (203.0.113.10)',
      });
      expect(
        domainDns({ ...tunnel, tunnelWeb: 'proxy', vpsAddress: vps, domainAddresses: [vps] }).state
      ).toBe('ok');
    });

    test('tunnel with web: action when it points elsewhere', () => {
      expect(domainDns({ ...tunnel, vpsAddress: vps, domainAddresses: ['198.51.100.1'] })).toEqual({
        state: 'action',
        detail:
          'qube.example.org resolves to 198.51.100.1, it must point to the VPS 203.0.113.10 – also *.qube.example.org',
      });
    });

    test('tunnel with web: action when it does not resolve', () => {
      const check = domainDns({ ...tunnel, vpsAddress: vps });
      expect(check.state).toBe('action');
      expect(check.detail).toBe(
        'qube.example.org does not resolve, it must point to the VPS 203.0.113.10 – also *.qube.example.org'
      );
    });

    test('tunnel with web: an unknown VPS address is never ok', () => {
      const check = domainDns({ ...tunnel, domainAddresses: [vps] });
      expect(check.state).toBe('action');
      expect(check.detail).toContain('it must point to the VPS –');
    });

    test('tunnel without web forwarding: optional with the hint', () => {
      const check = domainDns({
        ...tunnel,
        tunnelWeb: 'off',
        vpsAddress: vps,
        domainAddresses: [vps],
      });
      expect(check.state).toBe('optional');
      expect(check.detail).toContain('do not go through the tunnel');
      expect(check.detail).toContain('Run the VPS script again');
    });

    test('tunnel not set up yet: optional', () => {
      expect(domainDns({ ...tunnel, tunnelWeb: null }).state).toBe('optional');
    });

    test('router: optional with the addresses, action when it does not resolve', () => {
      const router = { ...withChoice('router'), domain };
      expect(domainDns({ ...router, domainAddresses: ['198.51.100.1', '198.51.100.2'] })).toEqual({
        state: 'optional',
        detail:
          'qube.example.org resolves to 198.51.100.1, 198.51.100.2; it must be your public IP with ports 80/443 forwarded',
      });
      const missing = domainDns(router);
      expect(missing.state).toBe('action');
      expect(missing.detail).toContain('qube.example.org does not resolve');
    });

    test('no choice yet: information only', () => {
      expect(domainDns({ domain }).state).toBe('optional');
      expect(domainDns({ domain, domainAddresses: [vps] }).detail).toContain(
        'resolves to 203.0.113.10'
      );
    });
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
