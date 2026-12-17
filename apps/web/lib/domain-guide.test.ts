import { describe, expect, test } from 'bun:test';
import type { TunnelStatus } from '@/types/tunnel';
import { TUNNEL_README_URL, domainCheckHelp, domainGuide } from './domain-guide';
import { CHECK_HELP } from './setup';

function makeTunnel(overrides: Partial<TunnelStatus> = {}): TunnelStatus {
  return {
    configured: true,
    state: 'connected',
    lastHandshakeAt: null,
    endpoint: 'vps.example.org:25100',
    portRange: { from: 25000, to: 25099 },
    gameHost: 'play.example.org',
    dnsRecord: null,
    dnsAvailable: false,
    web: 'dnat',
    domainRecords: [],
    vpsAddress: '203.0.113.7',
    subnet: '10.77.0.0/24',
    vpsSetupCommand: 'curl ...',
    error: null,
    serversOutside: [],
    ...overrides,
  };
}

describe('domainGuide without a choice', () => {
  test('asks for the choice first', () => {
    const guide = domainGuide(null, null);
    expect(guide.kind).toBe('choose');
    expect(guide.records).toEqual([]);
  });
});

describe('domainGuide with a router', () => {
  test('points both records to the public IP and keeps the router HTTPS text', () => {
    const guide = domainGuide('router', makeTunnel());
    expect(guide.kind).toBe('router');
    expect(guide.records.map(({ name }) => name)).toEqual(['DOMAIN', '*.DOMAIN']);
    expect(guide.records[0].value).toContain('Public IPv4');
    expect(guide.intro).toContain('ports 80 and 443');
    expect(guide.httpsText).toBe(CHECK_HELP.https!.text);
  });
});

describe('domainGuide with a tunnel', () => {
  test('waits for a connected tunnel', () => {
    expect(domainGuide('tunnel', null).kind).toBe('tunnel-pending');
    expect(domainGuide('tunnel', makeTunnel({ configured: false, web: null })).kind).toBe(
      'tunnel-pending'
    );
  });

  test('web off explains the old script or WEB=off and has no records', () => {
    const guide = domainGuide('tunnel', makeTunnel({ web: 'off' }));
    expect(guide.kind).toBe('tunnel-off');
    expect(guide.intro).toContain('WEB=off');
    expect(guide.intro).toContain('run the script on the VPS again');
    expect(guide.records).toEqual([]);
  });

  test('dnat by hand: table with the VPS address, no router forwarding', () => {
    const guide = domainGuide('tunnel', makeTunnel());
    expect(guide.kind).toBe('tunnel-web');
    expect(guide.records.every(({ value }) => value === '203.0.113.7')).toBe(true);
    expect(guide.intro).toContain('203.0.113.7');
    expect(guide.intro).toContain('No port forwarding');
    expect(guide.notes.map(({ text }) => text).join(' ')).toContain('step 4');
    expect(guide.notes.some(({ link }) => link)).toBe(false);
  });

  test('dnat by hand with DNS automation points to the connect option instead of step 4', () => {
    const guide = domainGuide('tunnel', makeTunnel({ dnsAvailable: true }));
    const notes = guide.notes.map(({ text }) => text).join(' ');
    expect(notes).toContain('Automatic DNS is available');
    expect(notes).not.toContain('step 4');
  });

  test('unknown VPS address gets a placeholder value', () => {
    const guide = domainGuide('tunnel', makeTunnel({ vpsAddress: null }));
    expect(guide.records[0].value).toBe('IP address of your VPS');
    expect(guide.intro).toContain('the VPS.');
  });

  test('managed records: qube points them automatically, no table', () => {
    const guide = domainGuide(
      'tunnel',
      makeTunnel({ domainRecords: ['qube.example.org', '*.qube.example.org'] })
    );
    expect(guide.intro).toContain('qube points DOMAIN and *.DOMAIN');
    expect(guide.intro).toContain('automatically');
    expect(guide.records).toEqual([]);
    expect(guide.managedRecords).toEqual(['qube.example.org', '*.qube.example.org']);
  });

  test('proxy adds the README note', () => {
    const guide = domainGuide('tunnel', makeTunnel({ web: 'proxy' }));
    const note = guide.notes.find(({ link }) => link);
    expect(note?.text).toContain('used by another web server');
    expect(note?.link?.href).toBe(TUNNEL_README_URL);
  });

  test('tunnel HTTPS text does not ask for a router forward', () => {
    expect(domainGuide('tunnel', makeTunnel()).httpsText).toContain('do not forward any port');
  });
});

describe('domainCheckHelp', () => {
  test('swaps the HTTPS text but keeps the .env lines and the other help', () => {
    const help = domainCheckHelp(domainGuide('tunnel', makeTunnel()));
    expect(help.https?.text).toContain('VPS');
    expect(help.https?.snippet).toBe(CHECK_HELP.https?.snippet);
    expect(help.domain).toBe(CHECK_HELP.domain);
  });
});
