import { proxyDownload } from '@/lib/file-proxy';

// Gespeichertes Backup (tar.gz) herunterladen, siehe GET /container/:id/backups/:backupId der API.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; backupId: string }> }
) {
  const { id, backupId } = await params;
  return proxyDownload(
    request,
    `/container/${encodeURIComponent(id)}/backups/${encodeURIComponent(backupId)}`,
    'Download'
  );
}
