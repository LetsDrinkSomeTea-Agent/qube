// Reicht Dateien zwischen Browser und API durch, ohne sie im Speicher zu puffern. Der Browser kennt
// den API-Token nicht: Session prüfen, Anfrage mit Bearer-Token an die API stellen.

import { getSession } from '@/lib/auth';
import { getApiHeaders, getApiUrl } from '@/lib/config';
import { isSameOrigin } from '@/lib/same-origin';

const DOWNLOAD_HEADERS = ['content-type', 'content-disposition', 'content-length'];

const forbidden = () => Response.json({ error: 'Cross-site request refused' }, { status: 403 });
const unauthorized = () => Response.json({ error: 'Not signed in' }, { status: 401 });
const unreachable = () => Response.json({ error: 'API not reachable' }, { status: 502 });

/** Streamt eine Datei der API (GET) als Download weiter. `failure` benennt den Vorgang in der Fehlermeldung. */
export async function proxyDownload(
  request: Request,
  apiPath: string,
  failure: string
): Promise<Response> {
  if (!(await getSession())) return unauthorized();

  let upstream: Response;
  try {
    upstream = await fetch(`${getApiUrl()}${apiPath}`, {
      headers: getApiHeaders(),
      signal: request.signal,
    });
  } catch (cause) {
    console.error('Download request failed:', failure, cause);
    return unreachable();
  }

  if (!upstream.ok) {
    return Response.json(
      { error: `${failure} failed (HTTP ${upstream.status})` },
      { status: upstream.status }
    );
  }

  const headers = new Headers();
  for (const name of DOWNLOAD_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: 200, headers });
}

/**
 * Reicht einen multipart-Upload an die API weiter (POST; nur von Seiten desselben Hosts, wegen CSRF). Fehler der API (Klartext) kommen als
 * `{ error }` beim Browser an.
 */
export async function proxyUpload(request: Request, apiPath: string): Promise<Response> {
  if (!isSameOrigin(request)) return forbidden();
  if (!(await getSession())) return unauthorized();

  const headers: Record<string, string> = { ...getApiHeaders() };
  for (const name of ['content-type', 'content-length']) {
    const value = request.headers.get(name);
    if (value) headers[name] = value;
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${getApiUrl()}${apiPath}`, {
      method: 'POST',
      headers,
      body: request.body,
      // Node verlangt für einen Stream als Body die Angabe, dass nicht gleichzeitig gelesen wird.
      duplex: 'half',
      signal: request.signal,
    } as RequestInit & { duplex: 'half' });
  } catch (cause) {
    console.error('Upload request failed:', cause);
    return unreachable();
  }

  if (!upstream.ok) {
    const message = (await upstream.text()) || `Upload failed (HTTP ${upstream.status})`;
    return Response.json({ error: message }, { status: upstream.status });
  }
  return Response.json({ ok: true });
}
