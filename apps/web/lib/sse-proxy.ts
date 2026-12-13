// Reicht einen SSE-Stream der API unverändert an den Browser durch. Der Browser kennt den
// API-Token nicht: Session prüfen, Stream mit Bearer-Token holen, Abbruch des Clients weitergeben.

import { getSession } from '@/lib/auth';
import { getApiHeaders, getApiUrl } from '@/lib/config';

const SSE_HEADERS = {
  'Content-Type': 'text/event-stream',
  // no-transform hält Kompression und Puffer-Proxys aus dem Stream heraus
  'Cache-Control': 'no-cache, no-transform',
  'X-Accel-Buffering': 'no',
};

export async function proxyEventStream(request: Request, apiPath: string): Promise<Response> {
  if (!(await getSession())) return Response.json({ error: 'Not signed in' }, { status: 401 });

  let upstream: Response;
  try {
    upstream = await fetch(`${getApiUrl()}${apiPath}`, {
      headers: { ...getApiHeaders(), Accept: 'text/event-stream' },
      // schließt die Verbindung zur API, sobald der Browser den Stream beendet
      signal: request.signal,
    });
  } catch (cause) {
    if (!request.signal.aborted) console.error('Event stream request failed:', cause);
    return Response.json({ error: 'API not reachable' }, { status: 502 });
  }

  if (!upstream.ok || !upstream.body) {
    return Response.json(
      { error: `Stream not available (HTTP ${upstream.status})` },
      { status: upstream.ok ? 502 : upstream.status }
    );
  }
  return new Response(upstream.body, { status: 200, headers: SSE_HEADERS });
}
