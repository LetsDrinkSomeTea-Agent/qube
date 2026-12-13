import { proxyDownload } from '@/lib/file-proxy';

// Kein treaty: der Tar-Stream wird unverändert durchgereicht statt gepuffert.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return proxyDownload(request, `/container/${encodeURIComponent(id)}/backup`, 'Backup');
}
