import { describe, expect, test } from 'bun:test';
import { buildTraefikLabels, isTraefikActive } from '.';

const env = { TRAEFIK_ENTRYPOINT: 'websecure', DOMAIN: 'example.com' };
const params = { slug: 'x', domain: 'x.example.com', port: 8080, network: 'qube-net' };

describe('isTraefikActive', () => {
  test('needs the switch and a domain', () => {
    expect(isTraefikActive({ TRAEFIK_ENABLED: 'true', DOMAIN: 'example.com' })).toBe(true);
    expect(isTraefikActive({ TRAEFIK_ENABLED: 'true' })).toBe(false);
    expect(isTraefikActive({ DOMAIN: 'example.com' })).toBe(false);
    expect(isTraefikActive({ TRAEFIK_ENABLED: 'false', DOMAIN: 'example.com' })).toBe(false);
  });
});

describe('buildTraefikLabels', () => {
  test('routes the host to the service port on the server network', () => {
    const labels = buildTraefikLabels(params, env);
    expect(labels['traefik.enable']).toBe('true');
    expect(labels['traefik.docker.network']).toBe('qube-net');
    expect(labels['traefik.http.routers.x-rtr.rule']).toBe('Host(`x.example.com`)');
    expect(labels['traefik.http.routers.x-rtr.entrypoints']).toBe('websecure');
    expect(labels['traefik.http.routers.x-rtr.service']).toBe('x-svc');
    expect(labels['traefik.http.services.x-svc.loadBalancer.server.port']).toBe('8080');
  });

  test('enables TLS without a resolver', () => {
    const labels = buildTraefikLabels(params, env);
    expect(labels['traefik.http.routers.x-rtr.tls']).toBe('true');
    expect(labels['traefik.http.routers.x-rtr.tls.certresolver']).toBeUndefined();
    expect(labels['traefik.http.routers.x-rtr.tls.domains[0].main']).toBeUndefined();
  });

  test('requests the wildcard certificate with a resolver', () => {
    const labels = buildTraefikLabels(params, { ...env, TRAEFIK_CERTRESOLVER: 'le' });
    expect(labels['traefik.http.routers.x-rtr.tls.certresolver']).toBe('le');
    expect(labels['traefik.http.routers.x-rtr.tls.domains[0].main']).toBe('*.example.com');
  });

  test('refuses to build labels without an entrypoint', () => {
    expect(() => buildTraefikLabels(params, { DOMAIN: 'example.com' })).toThrow();
  });
});
