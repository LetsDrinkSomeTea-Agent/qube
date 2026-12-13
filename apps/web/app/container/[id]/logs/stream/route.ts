import { proxyEventStream } from '@/lib/sse-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tail = new URL(request.url).searchParams.get('tail') ?? '';
  // Nur Ziffern durchlassen: der Wert landet in der API-URL
  const safeTail = /^\d{1,5}$/.test(tail) ? tail : '200';
  return proxyEventStream(
    request,
    `/container/${encodeURIComponent(id)}/logs/stream?tail=${safeTail}`
  );
}
