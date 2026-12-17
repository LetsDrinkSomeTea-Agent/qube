import type { CheckName, CheckState, SetupChecks, SetupStatus } from '@/types/setup';

export type StepId = 'welcome' | 'reach' | 'domain' | 'dns' | 'extras' | 'server' | 'done';

/** `ok`: erledigt; `action`: es gibt etwas zu tun; `optional`: nichts nötig. */
export type StepState = 'ok' | 'action' | 'optional';

interface Step {
  id: StepId;
  title: string;
}

export const STEPS: Step[] = [
  { id: 'welcome', title: 'System check' },
  { id: 'reach', title: 'Reach your players' },
  { id: 'domain', title: 'Domain & HTTPS' },
  { id: 'dns', title: 'Automatic DNS' },
  { id: 'extras', title: 'Extras' },
  { id: 'server', title: 'First server' },
  { id: 'done', title: 'Done' },
];

export const CHECK_LABELS: Record<CheckName, string> = {
  docker: 'Docker',
  domain: 'Domain',
  domainDns: 'Domain DNS',
  https: 'HTTPS',
  dns: 'Automatic DNS',
  curseforge: 'CurseForge',
  tunnel: 'Tunnel',
  portRange: 'Port range',
  firstServer: 'First server',
};

/** Nach Änderungen an der `.env` muss der Stack neu gestartet werden. */
export const APPLY_COMMAND = 'docker compose up -d';

export const ENV_SNIPPETS = {
  domain: 'DOMAIN=qube.example.org',
  https: [
    'TRAEFIK_ENABLED=true',
    'DOMAIN=qube.example.org',
    'ACME_EMAIL=admin@example.org',
    'ACME_DNS_PROVIDER=hetzner',
    'HETZNER_API_TOKEN=...',
  ].join('\n'),
  portRange: 'QUBE_PORT_RANGE=25000-25099',
  dns: ['QUBE_DNS_PROVIDER=hetzner', 'QUBE_DNS_ZONE=example.org', 'HETZNER_API_TOKEN=...'].join(
    '\n'
  ),
  curseforge: "CF_API_KEY='...'",
} as const;

export interface CheckHelp {
  text: string;
  snippet?: string;
}

/** Was bei `action`/`optional` zu tun ist, soweit der Check keinen eigenen Schritt mit Erklärung hat. */
export const CHECK_HELP: Partial<Record<CheckName, CheckHelp>> = {
  docker: {
    text: 'qube needs the Docker socket. Make sure the Docker daemon is running and that docker-compose.yml mounts /var/run/docker.sock into the api service.',
  },
  domain: {
    text: 'Set DOMAIN in the .env file next to docker-compose.yml, then apply it. It is the base for the web UI and the server subdomains.',
    snippet: ENV_SNIPPETS.domain,
  },
  https: {
    text: "qube serves the web UI and web games over HTTPS through its bundled Traefik with a Let's Encrypt wildcard certificate. It needs DNS A records for DOMAIN and *.DOMAIN pointing to this host, ports 80 and 443 reachable, and a DNS provider for the certificate. Set these lines in .env:",
    snippet: ENV_SNIPPETS.https,
  },
};

const isRelevant = (state: CheckState) => state === 'ok' || state === 'action';

/** Fortschritt über die Checks, die für dieses Setup zählen (ohne `optional` und `off`). */
export function checkProgress(checks: SetupChecks): { done: number; total: number } {
  const relevant = Object.values(checks).filter(({ state }) => isRelevant(state));
  return { done: relevant.filter(({ state }) => state === 'ok').length, total: relevant.length };
}

/** Alle Checks, bei denen noch etwas zu tun ist, in der Reihenfolge der API. */
export const checksNeedingAction = (checks: SetupChecks): CheckName[] =>
  (Object.keys(checks) as CheckName[]).filter((name) => checks[name].state === 'action');

/** `action` gewinnt, dann `ok`; sind alle Checks optional oder aus, bleibt `optional`. */
function combine(states: CheckState[]): StepState {
  if (states.includes('action')) return 'action';
  return states.includes('ok') ? 'ok' : 'optional';
}

const STEP_STATE: Record<StepId, (status: SetupStatus) => StepState> = {
  welcome: ({ checks }) => combine([checks.docker.state]),
  reach: ({ reachability, checks }) => {
    if (reachability === null) return 'action';
    return reachability === 'tunnel' && checks.tunnel.state !== 'ok' ? 'action' : 'ok';
  },
  domain: ({ checks }) =>
    combine([checks.domain.state, checks.domainDns.state, checks.https.state]),
  dns: ({ checks }) => combine([checks.dns.state]),
  extras: ({ checks }) => combine([checks.curseforge.state]),
  server: ({ checks }) => combine([checks.firstServer.state]),
  done: ({ checks }) => (checksNeedingAction(checks).length === 0 ? 'ok' : 'action'),
};

export const stepState = (id: StepId, status: SetupStatus): StepState => STEP_STATE[id](status);

export const isOnboardingOpen = (status: SetupStatus): boolean => status.completedAt === null;

/** `25000-25099`, oder null ohne Begrenzung. */
export const formatPortRange = (range: SetupStatus['portRange']): string | null =>
  range ? `${range.from}-${range.to}` : null;

const NOT_FOUND = 404;

/** Verständliche Meldung, wenn die Setup-Route fehlt oder die API nicht antwortet. */
export function describeSetupError(error: string, status: number | null): string {
  if (status === NOT_FOUND) {
    return 'This qube API does not support the setup guide yet. Update the API to the same version as the web app.';
  }
  return `Could not load the setup status: ${error}`;
}
