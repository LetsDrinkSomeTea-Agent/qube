'use client';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Spinner } from '@/components/ui/spinner';
import { deleteContainer, restartContainer, startContainer, stopContainer } from '@/lib/api';
import { backupPath } from '@/lib/api-routes';
import type { ContainerInfo } from '@/types/container';
import {
  IconChevronDown,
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
    <div className="flex flex-wrap items-center gap-2">
      {isRunning ? (
        <>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => run(() => stopContainer(container.id))}
          >
            {pending ? <Spinner /> : <IconPlayerStopFilled />} Stop
          </Button>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => run(() => restartContainer(container.id))}
          >
            <IconReload /> Restart
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                disabled={pending}
                aria-label="More stop options"
              >
                <IconChevronDown />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => run(() => stopContainer(container.id, true))}
              >
                <IconPlayerStopFilled /> Force stop
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      ) : (
        <Button
          variant="outline"
          disabled={pending}
          onClick={() => run(() => startContainer(container.id))}
        >
          {pending ? <Spinner /> : <IconPlayerPlayFilled />} Start
        </Button>
      )}

      {container.editable && (
        <Button variant="outline" asChild>
          <Link href={`/container/${container.id}/settings`}>
            <IconSettings /> Settings
          </Link>
        </Button>
      )}

      {hasBackup && (
        <Button variant="outline" asChild>
          <a href={backupPath(basePath, container.id)} download>
            <IconDownload /> Download backup
          </a>
        </Button>
      )}

      <Button
        variant="outline"
        disabled={isRunning || pending}
        title={isRunning ? 'Stop the server first' : undefined}
        onClick={() => setDeleteOpen(true)}
      >
        <IconTrash className="text-red-500" /> Delete
      </Button>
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
