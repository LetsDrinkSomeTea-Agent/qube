import { getSession } from '@/lib/auth';
import { getApiHeaders, getApiUrl } from '@/lib/config';

const FORWARDED_HEADERS = ['content-type', 'content-disposition', 'content-length'];

// Kein treaty: der Tar-Stream wird unverändert durchgereicht statt gepuffert.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getSession())) return Response.json({ error: 'Not signed in' }, { status: 401 });

  const { id } = await params;
  let upstream: Response;
  try {
    upstream = await fetch(`${getApiUrl()}/container/${encodeURIComponent(id)}/backup`, {
      headers: getApiHeaders(),
      signal: request.signal,
    });
  } catch (cause) {
    console.error('Backup request failed:', cause);
    return Response.json({ error: 'API not reachable' }, { status: 502 });
  }

  if (!upstream.ok) {
    return Response.json(
      { error: `Backup failed (HTTP ${upstream.status})` },
      { status: upstream.status }
    );
  }

  const headers = new Headers();
  for (const name of FORWARDED_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: 200, headers });
}
