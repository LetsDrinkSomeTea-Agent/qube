import { describe, expect, test } from 'bun:test';
import { isSameOrigin } from './same-origin';

const post = (headers: Record<string, string>) =>
  new Request('http://localhost:3000/container/abc/restore', { method: 'POST', headers });

describe('isSameOrigin', () => {
  test('accepts an Origin that matches the Host header', () => {
    expect(
      isSameOrigin(post({ host: 'qube.example.com', origin: 'https://qube.example.com' }), false)
    ).toBe(true);
  });

  test('falls back to the Referer when there is no Origin', () => {
    const request = post({
      host: 'qube.example.com',
      referer: 'https://qube.example.com/container/abc',
    });
    expect(isSameOrigin(request, false)).toBe(true);
  });

  test('rejects another subdomain of the same site', () => {
    const request = post({ host: 'qube.example.com', origin: 'https://game.example.com' });
    expect(isSameOrigin(request, false)).toBe(false);
  });

  test('rejects another port and a lookalike host', () => {
    expect(
      isSameOrigin(
        post({ host: 'qube.example.com', origin: 'https://qube.example.com:8443' }),
        false
      )
    ).toBe(false);
    expect(
      isSameOrigin(
        post({ host: 'qube.example.com', origin: 'https://qube.example.com.evil.io' }),
        false
      )
    ).toBe(false);
  });

  test('rejects a request with neither Origin nor Referer', () => {
    expect(isSameOrigin(post({ host: 'qube.example.com' }), false)).toBe(false);
  });

  test('rejects the opaque origin "null" and garbage, even with a matching Referer', () => {
    const referer = 'https://qube.example.com/';
    expect(isSameOrigin(post({ host: 'qube.example.com', origin: 'null', referer }), false)).toBe(
      false
    );
    expect(isSameOrigin(post({ host: 'qube.example.com', origin: 'not a url' }), false)).toBe(
      false
    );
  });

  test('behind a trusted proxy the forwarded host counts, not the internal one', () => {
    const request = post({
      host: 'localhost:3000',
      'x-forwarded-host': 'qube.example.com, internal',
      origin: 'https://qube.example.com',
    });
    expect(isSameOrigin(request, true)).toBe(true);
  });

  test('without trust the forwarded host is ignored (the client could set it)', () => {
    const request = post({
      host: 'qube.example.com',
      'x-forwarded-host': 'evil.example.net',
      origin: 'https://evil.example.net',
    });
    expect(isSameOrigin(request, false)).toBe(false);
  });
});
