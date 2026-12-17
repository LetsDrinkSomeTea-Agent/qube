import { CHECK_HELP, ENV_SNIPPETS, type CheckHelp } from '@/lib/setup';
import type { CheckName, Reachability } from '@/types/setup';
import type { TunnelStatus } from '@/types/tunnel';

export const TUNNEL_README_URL =
  'https://github.com/zaroc-dev/qube/blob/master/apps/tunnel/README.md';

export interface DnsRecordRow {
  name: string;
  type: 'A';
  value: string;
}

export interface GuideNote {
  text: string;
  link?: { label: string; href: string };
}

/** Which situation step 3 ("Domain & HTTPS") explains. */
export type DomainGuideKind = 'choose' | 'router' | 'tunnel-pending' | 'tunnel-web' | 'tunnel-off';

export interface DomainGuide {
  kind: DomainGuideKind;
  intro: string;
  /** Records to create by hand; empty when qube manages them or none are needed yet. */
  records: DnsRecordRow[];
  /** Records qube points to the VPS itself (`TunnelStatus.domainRecords`). */
  managedRecords: string[];
  notes: GuideNote[];
  /** Explanation shown below an HTTPS check that needs action. */
  httpsText: string;
}

const DOMAIN_NAMES = ['DOMAIN', '*.DOMAIN'];
const ROUTER_RECORD_VALUE = 'Public IPv4 address of your internet connection';
const UNKNOWN_VPS_VALUE = 'IP address of your VPS';

const TUNNEL_HTTPS_TEXT =
  "qube serves the web UI and web games over HTTPS through its bundled Traefik with a Let's Encrypt wildcard certificate. The traffic arrives through the VPS, so the A records point to the VPS and you do not forward any port at your router. qube still needs a DNS provider for the certificate. Set these lines in .env:";

const recordRows = (value: string): DnsRecordRow[] =>
  DOMAIN_NAMES.map((name) => ({ name, type: 'A', value }));

const baseGuide = (kind: DomainGuideKind, intro: string): DomainGuide => ({
  kind,
  intro,
  records: [],
  managedRecords: [],
  notes: [],
  httpsText: CHECK_HELP.https?.text ?? '',
});

const proxyNote: GuideNote = {
  text: "Ports 80/443 on the VPS are used by another web server; it must pass qube's host names through. See the",
  link: { label: 'tunnel README', href: TUNNEL_README_URL },
};

function manualDnsNote(dnsAvailable: boolean): GuideNote {
  return {
    text: dnsAvailable
      ? 'Automatic DNS is available on this host: tick "Point DOMAIN and *.DOMAIN to the VPS" when you change the connection code in the previous step, and qube does this for you.'
      : 'Or let qube do it: set up automatic DNS in step 4, then change the connection code in the previous step with the option to point the domain to the VPS.',
  };
}

function tunnelWebGuide(tunnel: TunnelStatus, mode: 'dnat' | 'proxy'): DomainGuide {
  const target = tunnel.vpsAddress ? `the VPS (${tunnel.vpsAddress})` : 'the VPS';
  const managed = tunnel.domainRecords.length > 0;
  const guide = baseGuide(
    'tunnel-web',
    managed
      ? `qube points DOMAIN and *.DOMAIN to ${target} automatically.`
      : `DOMAIN and *.DOMAIN must point to ${target}. No port forwarding at your router is needed, the VPS passes web traffic through the tunnel.`
  );
  guide.httpsText = TUNNEL_HTTPS_TEXT;
  if (managed) {
    guide.managedRecords = tunnel.domainRecords;
  } else {
    guide.records = recordRows(tunnel.vpsAddress ?? UNKNOWN_VPS_VALUE);
    guide.notes.push(manualDnsNote(tunnel.dnsAvailable));
  }
  if (mode === 'proxy') guide.notes.push(proxyNote);
  return guide;
}

/**
 * What step 3 tells the user, chosen by the way players reach qube (step 2) and, for the tunnel,
 * by how the connection code forwards web traffic.
 */
export function domainGuide(
  reachability: Reachability | null,
  tunnel: TunnelStatus | null
): DomainGuide {
  if (reachability === null) {
    return baseGuide(
      'choose',
      'Choose in the previous step how players reach qube. What the domain needs depends on that.'
    );
  }
  if (reachability === 'router') {
    const guide = baseGuide(
      'router',
      'Create these A records at your DNS provider and forward ports 80 and 443 at your router to this host.'
    );
    guide.records = recordRows(ROUTER_RECORD_VALUE);
    return guide;
  }
  if (!tunnel?.configured || tunnel.web === null) {
    return baseGuide(
      'tunnel-pending',
      'Connect the tunnel in the previous step first. This step then shows which DNS records the web UI needs.'
    );
  }
  if (tunnel.web === 'off') {
    return baseGuide(
      'tunnel-off',
      'This connection code does not forward web traffic. It comes from an older version of the VPS script, or the script ran with WEB=off. The web UI and browser games do not go through the tunnel. To change that, run the script on the VPS again and paste the new connection code in the previous step.'
    );
  }
  return tunnelWebGuide(tunnel, tunnel.web);
}

/** The help texts of the setup checks, with the HTTPS explanation matching the guide. */
export function domainCheckHelp(guide: DomainGuide): Partial<Record<CheckName, CheckHelp>> {
  return { ...CHECK_HELP, https: { text: guide.httpsText, snippet: ENV_SNIPPETS.https } };
}
