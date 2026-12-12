// Signierte Session-Tokens. Nur Web Crypto, damit der Code auch im Proxy läuft.

export const SESSION_COOKIE = 'qube_session';
export const SESSION_TTL_S = 7 * 24 * 60 * 60;

export interface SessionPayload {
  user: string;
  exp: number; // Unix-Sekunden
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const toBase64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

const fromBase64Url = (text: string) => {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
};

const importKey = (secret: string, usage: 'sign' | 'verify') =>
  crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    usage,
  ]);

export async function createSessionToken(
  user: string,
  secret: string,
  nowS = Math.floor(Date.now() / 1000)
): Promise<string> {
  const payload: SessionPayload = { user, exp: nowS + SESSION_TTL_S };
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign(
    'HMAC',
    await importKey(secret, 'sign'),
    encoder.encode(body)
  );
  return `${body}.${toBase64Url(new Uint8Array(signature))}`;
}

/** Gibt die Nutzdaten zurück, wenn Signatur und Laufzeit stimmen, sonst null. */
export async function verifySessionToken(
  token: string | undefined,
  secret: string,
  nowS = Math.floor(Date.now() / 1000)
): Promise<SessionPayload | null> {
  const parts = token?.split('.');
  if (parts?.length !== 2) return null;
  const [body, signature] = parts;

  try {
    // crypto.subtle.verify vergleicht konstantzeitig
    const valid = await crypto.subtle.verify(
      'HMAC',
      await importKey(secret, 'verify'),
      fromBase64Url(signature),
      encoder.encode(body)
    );
    if (!valid) return null;

    const payload = JSON.parse(decoder.decode(fromBase64Url(body)));
    if (typeof payload.user !== 'string' || typeof payload.exp !== 'number') return null;
    return payload.exp > nowS ? payload : null;
  } catch {
    return null; // kaputtes Base64/JSON
  }
}
