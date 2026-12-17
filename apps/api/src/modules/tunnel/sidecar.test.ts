import { describe, expect, test } from 'bun:test';
import { savedTunnel } from './fixture';
import { buildSidecarSpec, sidecarHash } from './sidecar';

describe('sidecarHash', () => {
  const params = { code: 'qt1_x', subnet: '172.31.77.0/24', image: 'sha256:aaa' };

  test('changes with code, subnet and image', () => {
    const hash = sidecarHash(params);
    expect(sidecarHash(params)).toBe(hash);
    expect(sidecarHash({ ...params, code: 'qt1_y' })).not.toBe(hash);
    expect(sidecarHash({ ...params, subnet: '10.9.0.0/24' })).not.toBe(hash);
    expect(sidecarHash({ ...params, image: 'sha256:bbb' })).not.toBe(hash);
  });
});

describe('buildSidecarSpec', () => {
  const tunnel = savedTunnel();
  const spec = buildSidecarSpec({ tunnel, subnet: '172.31.77.0/24', image: 'sha256:aaa' });

  test('host network with NET_ADMIN, restarts, own entrypoint', () => {
    expect(spec.name).toBe('qube-tunnel');
    expect(spec.Image).toBe('sha256:aaa');
    expect(spec.Entrypoint).toEqual(['/bin/sh', '/app/apps/tunnel/entrypoint.sh']);
    expect(spec.HostConfig).toEqual({
      NetworkMode: 'host',
      CapAdd: ['NET_ADMIN'],
      RestartPolicy: { Name: 'unless-stopped' },
    });
  });

  test('environment for the entrypoint', () => {
    expect(spec.Env).toEqual([
      'QUBE_TUNNEL_ENDPOINT=vps.example.org:25100',
      `QUBE_TUNNEL_PEER_PUBLIC_KEY=${tunnel.connection.peerPublicKey}`,
      `QUBE_TUNNEL_PRIVATE_KEY=${tunnel.connection.privateKey}`,
      'QUBE_TUNNEL_SUBNET=172.31.77.0/24',
    ]);
  });

  test('labels mark the container and never carry the key or the code', () => {
    expect(spec.Labels?.['qube.tunnel']).toBe('true');
    const labels = JSON.stringify(spec.Labels);
    expect(labels).toContain('qube.tunnel.hash');
    expect(labels).not.toContain(tunnel.connection.privateKey);
    expect(labels).not.toContain(tunnel.code);
  });
});
