import { describe, expect, test } from 'bun:test';
import { isSecretEnvVar, parseEnvironment } from '.';

describe('parseEnvironment', () => {
  test('keeps values that contain "="', () => {
    expect(parseEnvironment(['JAVA_OPTS=-Dfoo=bar', 'URL=http://x/?a=b=c'])).toEqual({
      JAVA_OPTS: '-Dfoo=bar',
      URL: 'http://x/?a=b=c',
    });
  });

  test('keeps empty values', () => {
    expect(parseEnvironment(['EMPTY='])).toEqual({ EMPTY: '' });
  });

  test('skips entries without a name or "="', () => {
    expect(parseEnvironment(['NOVALUE', '=x', 'OK=1'])).toEqual({ OK: '1' });
  });

  test('filters secrets', () => {
    const env = parseEnvironment([
      'CF_API_KEY=secret',
      'RCON_PASSWORD=secret',
      'SERVER_PASS=secret',
      'GITHUB_TOKEN=secret',
      'APP_SECRET=secret',
      'EULA=TRUE',
      'MOTD=hello',
      'TZ=Europe/Berlin',
    ]);
    expect(env).toEqual({ MOTD: 'hello', TZ: 'Europe/Berlin' });
  });
});

describe('isSecretEnvVar', () => {
  test('matches names by list and by suffix', () => {
    expect(isSecretEnvVar('CF_API_KEY')).toBe(true);
    expect(isSecretEnvVar('RCON_PASSWORD')).toBe(true);
    expect(isSecretEnvVar('SERVER_PASS')).toBe(true);
    expect(isSecretEnvVar('BYPASS')).toBe(false);
    expect(isSecretEnvVar('KEYBOARD')).toBe(false);
    expect(isSecretEnvVar('MEMORY')).toBe(false);
  });
});
