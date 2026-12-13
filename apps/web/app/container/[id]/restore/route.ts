import { proxyUpload } from '@/lib/file-proxy';

export const dynamic = 'force-dynamic';

// Eine Server Action begrenzt den Body (bodySizeLimit), ein Backup kann groß sein: der Upload geht
// als Stream durch diesen Route Handler an POST /container/:id/restore der API.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return proxyUpload(request, `/container/${encodeURIComponent(id)}/restore`);
}
