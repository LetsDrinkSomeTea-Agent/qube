// CSRF-Schutz für Route Handler mit Cookie-Session und Zustandsänderung: Das Session-Cookie gilt
// auch für andere Subdomains derselben Site (z. B. ein Web-Spieleserver), SameSite hilft dort nicht.
// Server Actions prüft Next.js selbst; Route Handler müssen es hier tun.

import { trustProxy } from '@/lib/trust-proxy';

const firstValue = (value: string | null): string | undefined => value?.split(',')[0]?.trim();

/** Der Host, unter dem der Browser die Anfrage gestellt hat (hinter einem eigenen Proxy: x-forwarded-host). */
function requestHost(request: Request, trustForwarded: boolean): string | undefined {
  const forwarded = trustForwarded
    ? firstValue(request.headers.get('x-forwarded-host'))
    : undefined;
  return forwarded ?? firstValue(request.headers.get('host')) ?? new URL(request.url).host;
}

function hostOf(url: string | null): string | undefined {
  try {
    return url ? new URL(url).host : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Ob die Anfrage von einer Seite desselben Hosts kommt: Origin-Header, ersatzweise Referer.
 * Fehlen beide oder passt der Host nicht, ist sie nicht erlaubt.
 */
export function isSameOrigin(request: Request, trustForwarded: boolean = trustProxy()): boolean {
  const origin = request.headers.get('origin');
  // „null“ senden Browser bei undurchsichtigen Ursprüngen (sandbox, data:) – nie gleich.
  const sourceHost = origin !== null ? hostOf(origin) : hostOf(request.headers.get('referer'));
  return sourceHost !== undefined && sourceHost === requestHost(request, trustForwarded);
}
