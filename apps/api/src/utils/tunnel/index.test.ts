import { describe, expect, test } from 'bun:test';
import { DEFAULT_TUNNEL_SUBNET, networkForServer, readTunnelConfig } from '.';

describe('readTunnelConfig', () => {
  test('off without an endpoint', () => {
    expect(readTunnelConfig({})).toBeNull();
    expect(readTunnelConfig({ QUBE_TUNNEL_SUBNET: '10.1.0.0/24' })).toBeNull();
  });

  test('defaults for network and subnet', () => {
    expect(readTunnelConfig({ QUBE_TUNNEL_ENDPOINT: 'vps.example.org:25100' })).toEqual({
      network: 'qube-tunnel',
      subnet: DEFAULT_TUNNEL_SUBNET,
    });
  });

  test('rejects a bad subnet', () => {
    const env = { QUBE_TUNNEL_ENDPOINT: 'vps:25100' };
    expect(() => readTunnelConfig({ ...env, QUBE_TUNNEL_SUBNET: '172.31.77.0' })).toThrow();
    expect(() => readTunnelConfig({ ...env, QUBE_TUNNEL_SUBNET: '300.1.1.0/24' })).toThrow();
    expect(readTunnelConfig({ ...env, QUBE_TUNNEL_SUBNET: '10.9.0.0/16' })?.subnet).toBe(
      '10.9.0.0/16'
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
