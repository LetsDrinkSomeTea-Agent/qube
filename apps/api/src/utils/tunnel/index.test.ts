import { describe, expect, test } from 'bun:test';
import { savedTunnel } from '../../modules/tunnel/fixture';
import { DEFAULT_TUNNEL_SUBNET, effectiveGameHost, networkForServer, readTunnelConfig } from '.';

describe('readTunnelConfig', () => {
  test('off without a saved tunnel', () => {
    expect(readTunnelConfig({}, null)).toBeNull();
    expect(readTunnelConfig({ QUBE_TUNNEL_SUBNET: '10.1.0.0/24' }, null)).toBeNull();
  });

  test('defaults for network and subnet', () => {
    expect(readTunnelConfig({}, savedTunnel())).toEqual({
      network: 'qube-tunnel',
      subnet: DEFAULT_TUNNEL_SUBNET,
    });
  });

  test('rejects a bad subnet, also while off', () => {
    for (const saved of [savedTunnel(), null]) {
      expect(() => readTunnelConfig({ QUBE_TUNNEL_SUBNET: '172.31.77.0' }, saved)).toThrow();
      expect(() => readTunnelConfig({ QUBE_TUNNEL_SUBNET: '300.1.1.0/24' }, saved)).toThrow();
    }
    expect(readTunnelConfig({ QUBE_TUNNEL_SUBNET: '10.9.0.0/16' }, savedTunnel())?.subnet).toBe(
      '10.9.0.0/16'
    );
  });
});

describe('effectiveGameHost', () => {
  test('the saved game host, else the VPS host', () => {
    expect(effectiveGameHost(savedTunnel())).toBe('vps.example.org');
    expect(effectiveGameHost(savedTunnel({ gameHost: 'play.example.org' }))).toBe(
      'play.example.org'
    );
  });
});

describe('networkForServer', () => {
  const tunnel = { network: 'qube-tunnel', subnet: DEFAULT_TUNNEL_SUBNET };
  const serverNetwork = 'qube-server-network';

  test('without tunnel everything stays in the server network', () => {
    expect(networkForServer({ viaTraefik: false, serverNetwork, tunnel: null })).toBe(
      serverNetwork
    );
  });

  test('web games behind Traefik stay, the rest goes through the tunnel', () => {
    expect(networkForServer({ viaTraefik: true, serverNetwork, tunnel })).toBe(serverNetwork);
    expect(networkForServer({ viaTraefik: false, serverNetwork, tunnel })).toBe('qube-tunnel');
  });
});
