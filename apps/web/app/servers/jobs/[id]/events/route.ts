import { proxyEventStream } from '@/lib/sse-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return proxyEventStream(request, `/servers/jobs/${encodeURIComponent(id)}/events`);
}
