'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { createBackup, deleteBackup, listBackups, restoreBackup } from '@/lib/api';
import { backupDownloadPath, restoreUploadPath } from '@/lib/api-routes';
import { describeBackupPolicy, type BackupPolicy } from '@/lib/backups';
import { formatBytes, formatDateTime } from '@/lib/format';
import { usePolling } from '@/lib/use-polling';
import type { BackupEntry } from '@/types/backup';
import { IconArchive, IconDownload, IconHistory, IconTrash, IconUpload } from '@tabler/icons-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { useContainerAction } from '../use-container-action';
import { ConfirmDialog } from './confirm-dialog';

const POLL_INTERVAL_MS = 30_000;
const RESTORE_WARNING =
  'This replaces the current world data of the server. A safety backup of the current data is created first (“Before restore”, only the newest is kept).';
const UPLOAD_ACCEPT = '.tar,.tar.gz,.tgz';

interface BackupsCardProps {
  containerId: string;
  isRunning: boolean;
  policy?: BackupPolicy;
  /** Für Download und Upload: ein <a>/fetch bekommt den basePath nicht automatisch. */
  basePath: string;
}

export function BackupsCard({ containerId, isRunning, policy, basePath }: BackupsCardProps) {
  const [backups, setBackups] = useState<BackupEntry[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toRestore, setToRestore] = useState<BackupEntry | null>(null);
  const [toDelete, setToDelete] = useState<BackupEntry | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const { pending, run } = useContainerAction();

  const load = async () => {
    const { data, error } = await listBackups(containerId);
    setBackups(data);
    setLoadError(error);
  };
  usePolling(load, { intervalMs: POLL_INTERVAL_MS });

  const act = async (action: Parameters<typeof run>[0], success: string) => {
    await run(action, { success, refresh: false });
    await load();
  };

  async function uploadAndRestore(selected: File) {
    setUploading(true);
    try {
      const body = new FormData();
      body.append('file', selected);
      const response = await fetch(restoreUploadPath(basePath, containerId), {
        method: 'POST',
        body,
      });
      if (response.ok) toast.success('Backup restored');
      else {
        const { error } = (await response.json().catch(() => ({}))) as { error?: string };
        toast.error(error ?? `Restore failed (HTTP ${response.status})`);
      }
    } catch {
      toast.error('Restore failed: the server could not be reached');
    }
    setUploading(false);
  }

  const busy = pending || uploading;
  const restoreBlocked = isRunning ? 'Stop the server first' : undefined;

  return (
    <Card size="sm">
      <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <CardTitle>Backups</CardTitle>
          <CardDescription>{describeBackupPolicy(policy)}</CardDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="lg"
            disabled={busy}
            onClick={() => act(() => createBackup(containerId), 'Backup created')}
          >
            {pending ? <Spinner /> : <IconArchive />} Create backup now
          </Button>
          <Button
            variant="outline"
            size="lg"
            disabled={busy || isRunning}
            title={restoreBlocked}
            onClick={() => {
              setFile(null);
              setUploadOpen(true);
            }}
          >
            {uploading ? <Spinner /> : <IconUpload />} Restore from file
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {loadError && <p className="text-sm text-destructive">{loadError}</p>}
        {!loadError && !backups && <p className="text-sm text-muted-foreground">Loading…</p>}
        {backups && backups.length === 0 && (
          <p className="text-sm text-muted-foreground">No backups yet.</p>
        )}
        {backups && backups.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Created</TableHead>
                <TableHead>Size</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {backups.map((backup) => (
                <TableRow key={backup.id}>
                  <TableCell>
                    <span>{formatDateTime(backup.createdAt)}</span>
                    <span className="ml-2 font-mono text-xs text-muted-foreground">
                      {backup.id}
                    </span>
                    {backup.kind === 'pre-restore' && (
                      <Badge variant="secondary" className="ml-2">
                        Before restore
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="tabular-nums">{formatBytes(backup.sizeBytes)}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-2">
                      <Button variant="outline" size="sm" className="max-md:size-10" asChild>
                        <a
                          href={backupDownloadPath(basePath, containerId, backup.id)}
                          download
                          aria-label={`Download backup ${backup.id}`}
                        >
                          <IconDownload /> <span className="max-md:hidden">Download</span>
                        </a>
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="max-md:size-10"
                        disabled={busy || isRunning}
                        title={restoreBlocked}
                        aria-label={`Restore backup ${backup.id}`}
                        onClick={() => setToRestore(backup)}
                      >
                        <IconHistory /> <span className="max-md:hidden">Restore</span>
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="max-md:size-10"
                        disabled={busy}
                        aria-label={`Delete backup ${backup.id}`}
                        onClick={() => setToDelete(backup)}
                      >
                        <IconTrash className="text-red-500" />{' '}
                        <span className="max-md:hidden">Delete</span>
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>

      <ConfirmDialog
        open={toRestore !== null}
        onOpenChange={(open) => !open && setToRestore(null)}
        title="Restore this backup?"
        description={`${RESTORE_WARNING} Backup: ${toRestore ? formatDateTime(toRestore.createdAt) : ''}.`}
        confirmLabel="Restore"
        onConfirm={() =>
          toRestore && act(() => restoreBackup(containerId, toRestore.id), 'Backup restored')
        }
      />
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => !open && setToDelete(null)}
        title="Delete this backup?"
        description={`The backup from ${toDelete ? formatDateTime(toDelete.createdAt) : ''} will be removed. This cannot be undone.`}
        confirmLabel="Delete"
        onConfirm={() =>
          toDelete && act(() => deleteBackup(containerId, toDelete.id), 'Backup deleted')
        }
      />
      <ConfirmDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        title="Restore from file?"
        description={`${RESTORE_WARNING} Choose a .tar or .tar.gz of the data folder, for example a downloaded backup.`}
        confirmLabel="Upload and restore"
        confirmDisabled={!file}
        onConfirm={async () => {
          if (!file) return;
          await uploadAndRestore(file);
          await load();
        }}
      >
        <Input
          type="file"
          accept={UPLOAD_ACCEPT}
          aria-label="Backup file"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
      </ConfirmDialog>
    </Card>
  );
}
