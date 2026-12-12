import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { buildTraefikLabels } from '.';

const ENV_KEYS = ['TRAEFIK_ENTRYPOINT', 'TRAEFIK_CERTRESOLVER', 'DOMAIN'] as const;
const originalEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));

beforeEach(() => {
  process.env.TRAEFIK_ENTRYPOINT = 'websecure';
  process.env.DOMAIN = 'example.com';
  delete process.env.TRAEFIK_CERTRESOLVER;
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
});

describe('buildTraefikLabels', () => {
  test('strips the protocol suffix from the port', () => {
    const labels = buildTraefikLabels({ slug: 'scribblers-ab12', port: '8080/tcp' });
    expect(labels['traefik.http.services.scribblers-ab12-svc.loadBalancer.server.port']).toBe(
      '8080'
    );
  });

  test('accepts a plain port', () => {
    const labels = buildTraefikLabels({ slug: 'x', port: '3000' });
    expect(labels['traefik.http.services.x-svc.loadBalancer.server.port']).toBe('3000');
  });

  test('sets router rule and domain label for the sub-domain', () => {
    const labels = buildTraefikLabels({ slug: 'x', port: '3000' });
    expect(labels['traefik.http.routers.x-rtr.rule']).toBe('Host(`x.example.com`)');
    expect(labels['qube.server.domain']).toBe('x.example.com');
  });

  test('adds the cert resolver only when configured', () => {
    const key = 'traefik.http.routers.x-rtr.tls.certresolver';
    expect(buildTraefikLabels({ slug: 'x', port: '1' })[key]).toBeUndefined();
    process.env.TRAEFIK_CERTRESOLVER = 'le';
    expect(buildTraefikLabels({ slug: 'x', port: '1' })[key]).toBe('le');
  });
});
