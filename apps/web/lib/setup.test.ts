import { describe, expect, test } from 'bun:test';
import type { CheckName, CheckState, SetupStatus } from '@/types/setup';
import {
  CHECK_HELP,
  ENV_SNIPPETS,
  STEPS,
  checkProgress,
  checksNeedingAction,
  describeSetupError,
  formatPortRange,
  isOnboardingOpen,
  stepState,
} from './setup';

function makeStatus(
  states: Partial<Record<CheckName, CheckState>> = {},
  overrides: Partial<SetupStatus> = {}
): SetupStatus {
  const names: CheckName[] = [
    'docker',
    'domain',
    'domainDns',
    'https',
    'dns',
    'curseforge',
    'tunnel',
    'portRange',
    'firstServer',
  ];
  const checks = Object.fromEntries(
    names.map((name) => [name, { state: states[name] ?? 'ok', detail: name }])
  ) as SetupStatus['checks'];
  return {
    reachability: 'router',
    completedAt: null,
    checks,
    gameHost: 'play.example.org',
    portRange: null,
    memoryTotalMb: 8000,
    cpus: 4,
    servers: 0,
    ...overrides,
  };
}

describe('STEPS', () => {
  test('has unique ids and ends with done', () => {
    const ids = STEPS.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.at(-1)).toBe('done');
  });

  test('asks how players reach qube before the domain', () => {
    expect(STEPS.map(({ id }) => id)).toEqual([
      'welcome',
      'reach',
      'domain',
      'dns',
      'extras',
      'server',
      'done',
    ]);
  });
});

describe('checkProgress', () => {
  test('counts ok among the checks that matter', () => {
    const { checks } = makeStatus({
      docker: 'ok',
      domain: 'action',
      domainDns: 'optional',
      https: 'ok',
      dns: 'optional',
      curseforge: 'optional',
      tunnel: 'off',
      portRange: 'optional',
      firstServer: 'action',
    });
    expect(checkProgress(checks)).toEqual({ done: 2, total: 4 });
  });

  test('is 0 of 0 when nothing matters', () => {
    const states = Object.fromEntries(
      Object.keys(makeStatus().checks).map((name) => [name, 'off'])
    );
    expect(checkProgress(makeStatus(states).checks)).toEqual({ done: 0, total: 0 });
  });
});

describe('checksNeedingAction', () => {
  test('lists only checks in state action', () => {
    const { checks } = makeStatus({ domain: 'action', tunnel: 'action', dns: 'optional' });
    expect(checksNeedingAction(checks)).toEqual(['domain', 'tunnel']);
  });
});

describe('stepState', () => {
  test('welcome only looks at docker', () => {
    expect(stepState('welcome', makeStatus({ docker: 'action' }))).toBe('action');
    expect(stepState('welcome', makeStatus({ domain: 'action', https: 'action' }))).toBe('ok');
  });

  test('domain: domain, domain DNS and https decide, action wins', () => {
    expect(stepState('domain', makeStatus({ domain: 'action' }))).toBe('action');
    expect(stepState('domain', makeStatus({ domainDns: 'action' }))).toBe('action');
    expect(stepState('domain', makeStatus({ https: 'action' }))).toBe('action');
    expect(stepState('domain', makeStatus({ docker: 'action' }))).toBe('ok');
  });

  test('domain is optional when none of its checks is used', () => {
    const unused = { domain: 'off', domainDns: 'off', https: 'optional' } as const;
    expect(stepState('domain', makeStatus(unused))).toBe('optional');
  });

  test('reach: needs a choice, and a connected tunnel for tunnel', () => {
    expect(stepState('reach', makeStatus({}, { reachability: null }))).toBe('action');
    expect(stepState('reach', makeStatus({ tunnel: 'off' }, { reachability: 'router' }))).toBe(
      'ok'
    );
    expect(stepState('reach', makeStatus({ tunnel: 'action' }, { reachability: 'tunnel' }))).toBe(
      'action'
    );
    expect(stepState('reach', makeStatus({ tunnel: 'ok' }, { reachability: 'tunnel' }))).toBe('ok');
  });

  test('dns and extras are optional when unused', () => {
    expect(stepState('dns', makeStatus({ dns: 'optional' }))).toBe('optional');
    expect(stepState('dns', makeStatus({ dns: 'ok' }))).toBe('ok');
    expect(stepState('extras', makeStatus({ curseforge: 'optional' }))).toBe('optional');
  });

  test('server follows firstServer', () => {
    expect(stepState('server', makeStatus({ firstServer: 'action' }))).toBe('action');
    expect(stepState('server', makeStatus({ firstServer: 'ok' }))).toBe('ok');
  });

  test('done is ok only when no check needs action', () => {
    expect(stepState('done', makeStatus())).toBe('ok');
    expect(stepState('done', makeStatus({ firstServer: 'action' }))).toBe('action');
  });
});

describe('isOnboardingOpen', () => {
  test('is open until completedAt is set', () => {
    expect(isOnboardingOpen(makeStatus())).toBe(true);
    expect(isOnboardingOpen(makeStatus({}, { completedAt: '2026-01-01T00:00:00Z' }))).toBe(false);
  });
});

describe('formatPortRange', () => {
  test('formats a range and handles no limit', () => {
    expect(formatPortRange({ from: 25000, to: 25099 })).toBe('25000-25099');
    expect(formatPortRange(null)).toBeNull();
  });
});

describe('env snippets', () => {
  test('every line is KEY=value', () => {
    const lines = [
      ...Object.values(ENV_SNIPPETS),
      ...Object.values(CHECK_HELP).flatMap(({ snippet }) => (snippet ? [snippet] : [])),
    ].flatMap((snippet) => snippet.split('\n'));
    for (const line of lines) expect(line).toMatch(/^[A-Z][A-Z0-9_]*=\S+$/);
  });
});

describe('describeSetupError', () => {
  test('explains a missing route', () => {
    expect(describeSetupError('API error (HTTP 404)', 404)).toContain('does not support');
  });

  test('passes other errors through', () => {
    expect(describeSetupError('API not reachable', null)).toContain('API not reachable');
  });
});
