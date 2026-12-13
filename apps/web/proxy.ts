import { type NextRequest, NextResponse } from 'next/server';
import { trustProxy } from '@/lib/trust-proxy';
import { readAuthConfig } from '@/lib/credentials';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/session';

const PUBLIC_PATHS = new Set(['/login']);

/** nextUrl.clone() trägt hinter einem Reverse Proxy den internen Host (z. B. localhost:3000). */
function externalOrigin(request: NextRequest): string {
  const firstValue = (name: string) => request.headers.get(name)?.split(',')[0].trim();
  const forwarded = (name: string) => (trustProxy() ? firstValue(name) : undefined);
  const protocol = forwarded('x-forwarded-proto') ?? request.nextUrl.protocol.replace(':', '');
  const host = forwarded('x-forwarded-host') ?? firstValue('host') ?? request.nextUrl.host;
  return `${protocol}://${host}`;
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (PUBLIC_PATHS.has(pathname)) return NextResponse.next();

  const auth = readAuthConfig();
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (auth.ok && (await verifySessionToken(token, auth.config.sessionSecret))) {
    return NextResponse.next();
  }

  // pathname/search enthalten den basePath nicht, das Ziel muss ihn aber tragen.
  const next = encodeURIComponent(pathname + search);
  const loginUrl = new URL(
    `${request.nextUrl.basePath}/login?next=${next}`,
    externalOrigin(request)
  );
  return NextResponse.redirect(loginUrl);
}

export const config = {
  // Alles außer Next-Interna, favicon und Bilder aus public. Der Upload zum Wiederherstellen ist
  // ausgenommen: der Proxy würde den Body nach 10 MB abschneiden. Der Route Handler prüft die
  // Session selbst (proxyUpload).
  matcher: [
    '/((?!_next/|favicon\\.ico$|container/[^/]+/restore$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
