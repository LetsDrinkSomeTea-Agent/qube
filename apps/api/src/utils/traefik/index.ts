import { status } from 'elysia';

type Env = Record<string, string | undefined>;

/** Traefik routing needs the switch and a base domain to build `<slug>.<DOMAIN>` hosts. */
export function isTraefikActive(env: Env = process.env): boolean {
  return env.TRAEFIK_ENABLED === 'true' && Boolean(env.DOMAIN);
}

/**
 * Router, TLS and service labels for a web game at https://<domain>.
 * With a cert resolver the router requests the wildcard certificate `*.<DOMAIN>`, so each
 * new server needs no certificate of its own (Let's Encrypt rate limits).
 */
export function buildTraefikLabels(
  params: { slug: string; domain: string; port: number; network: string },
  env: Env = process.env
): Record<string, string> {
  const entrypoint = env.TRAEFIK_ENTRYPOINT;
  if (!entrypoint || !env.DOMAIN) {
    throw status(500, 'Traefik is not properly configured on the server');
  }

  const router = `traefik.http.routers.${params.slug}-rtr`;
  const service = `${params.slug}-svc`;
  const labels: Record<string, string> = {
    'traefik.enable': 'true',
    'traefik.docker.network': params.network,
    [`${router}.entrypoints`]: entrypoint,
    [`${router}.rule`]: `Host(\`${params.domain}\`)`,
    [`${router}.tls`]: 'true',
    [`${router}.service`]: service,
    [`traefik.http.services.${service}.loadBalancer.server.port`]: String(params.port),
  };
  if (env.TRAEFIK_CERTRESOLVER) {
    labels[`${router}.tls.certresolver`] = env.TRAEFIK_CERTRESOLVER;
    labels[`${router}.tls.domains[0].main`] = `*.${env.DOMAIN}`;
  }
  return labels;
}
