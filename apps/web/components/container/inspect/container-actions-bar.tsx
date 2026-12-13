'use client';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Spinner } from '@/components/ui/spinner';
import { deleteContainer, restartContainer, startContainer, stopContainer } from '@/lib/api';
import { backupPath } from '@/lib/api-routes';
import type { ContainerInfo } from '@/types/container';
import {
  IconDots,
  IconDownload,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconReload,
  IconSettings,
  IconTrash,
} from '@tabler/icons-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useContainerAction } from '../use-container-action';
import { DeleteContainerDialog } from './delete-container-dialog';

interface ContainerActionsBarProps {
  container: ContainerInfo;
  isRunning: boolean;
  /** Für den Download-Link: ein <a> bekommt den basePath nicht automatisch. */
  basePath: string;
}

/**
 * Ein Hauptknopf (Start bzw. Stop) und ein „⋯“-Menü. Ab md stehen Restart und Settings zusätzlich
 * als Knöpfe daneben (im Menü nur auf dem Handy); Force stop, Backup und Delete bleiben im Menü.
 */
export function ContainerActionsBar({ container, isRunning, basePath }: ContainerActionsBarProps) {
  const router = useRouter();
  const { pending, run } = useContainerAction();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const hasBackup = Boolean(container.labels['qube.server.datapath']);

  const removeContainer = async (removeData: boolean) => {
    const deleted = await run(() => deleteContainer(container.id, { removeData }), {
      success: 'Container deleted',
      refresh: false,
    });
    if (deleted) router.push('/container');
  };

  return (
    <div className="flex items-center gap-2">
      <Button
        size="lg"
        variant="outline"
        className="max-sm:flex-1"
        disabled={pending}
        onClick={() =>
          run(() => (isRunning ? stopContainer(container.id) : startContainer(container.id)))
        }
      >
        {pending ? <Spinner /> : isRunning ? <IconPlayerStopFilled /> : <IconPlayerPlayFilled />}
        {isRunning ? 'Stop' : 'Start'}
      </Button>

      {isRunning && (
        <Button
          size="lg"
          variant="outline"
          className="max-md:hidden"
          disabled={pending}
          onClick={() => run(() => restartContainer(container.id))}
        >
          <IconReload /> Restart
        </Button>
      )}

      {container.editable && (
        <Button size="lg" variant="outline" className="max-md:hidden" asChild>
          <Link href={`/container/${container.id}/settings`}>
            <IconSettings /> Settings
          </Link>
        </Button>
      )}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon-lg" disabled={pending} aria-label="More actions">
            <IconDots />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-auto min-w-48 max-md:[&_[data-slot=dropdown-menu-item]]:py-2.5"
        >
          {isRunning && (
            <DropdownMenuItem
              className="md:hidden"
              onSelect={() => run(() => restartContainer(container.id))}
            >
              <IconReload /> Restart
            </DropdownMenuItem>
          )}
          {isRunning && (
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => run(() => stopContainer(container.id, true))}
            >
              <IconPlayerStopFilled /> Force stop
            </DropdownMenuItem>
          )}
          {container.editable && (
            <DropdownMenuItem asChild className="md:hidden">
              <Link href={`/container/${container.id}/settings`}>
                <IconSettings /> Settings
              </Link>
            </DropdownMenuItem>
          )}
          {hasBackup && (
            <DropdownMenuItem asChild>
              <a href={backupPath(basePath, container.id)} download>
                <IconDownload /> Download backup
              </a>
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            disabled={isRunning}
            onSelect={() => setDeleteOpen(true)}
          >
            <IconTrash /> Delete…
            {isRunning && <span className="ml-auto text-xs opacity-70">Stop first</span>}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <DeleteContainerDialog
        containerName={container.name}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        canRemoveData={Boolean(container.labels['qube.server.volume'])}
        onConfirm={removeContainer}
      />
    </div>
  );
}
