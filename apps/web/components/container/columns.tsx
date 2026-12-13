import type { ContainerInfo } from '@/types/container';
import type { ContainerStats } from '@/types/monitoring';
import { ColumnDef } from '@tanstack/react-table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import {
  IconDots,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconReload,
  IconSearch,
  IconTrash,
} from '@tabler/icons-react';
import { Button } from '../ui/button';
import Link from 'next/link';
import { deleteContainer, restartContainer, startContainer, stopContainer } from '@/lib/api';
import { Badge } from '../ui/badge';
import { formatDateTime, formatMbUsage } from '@/lib/format';
import { ConnectionAddress } from './connection-address';
import { DeleteContainerDialog } from './inspect/delete-container-dialog';
import { useContainerAction } from './use-container-action';
import { useState } from 'react';

/** Zeile der Serverliste: der Server und, wenn er läuft, seine Auslastung. */
export interface ContainerRow extends ContainerInfo {
  stats?: ContainerStats;
}

function ContainerActions({ container }: { container: ContainerInfo }) {
  const { pending, run } = useContainerAction();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const isRunning = container.status === 'running';

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" disabled={pending} aria-label="Actions">
            <IconDots />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild>
            <Link href={`/container/${container.id}`}>
              <IconSearch /> Inspect
            </Link>
          </DropdownMenuItem>
          {isRunning ? (
            <>
              <DropdownMenuItem onSelect={() => run(() => stopContainer(container.id))}>
                <IconPlayerStopFilled /> Stop
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => run(() => restartContainer(container.id))}>
                <IconReload /> Restart
              </DropdownMenuItem>
            </>
          ) : (
            <DropdownMenuItem onSelect={() => run(() => startContainer(container.id))}>
              <IconPlayerPlayFilled /> Start
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            disabled={isRunning}
            onSelect={() => setDeleteOpen(true)}
          >
            <IconTrash /> Delete…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <DeleteContainerDialog
        containerName={container.name}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        canRemoveData={Boolean(container.labels['qube.server.volume'])}
        onConfirm={(removeData) =>
          run(() => deleteContainer(container.id, { removeData }), { success: 'Container deleted' })
        }
      />
    </>
  );
}

function MemoryCell({ row }: { row: ContainerRow }) {
  if (row.status !== 'running') return <span className="text-muted-foreground">-</span>;
  if (!row.stats) return <span className="text-muted-foreground">…</span>;
  return (
    <span className="tabular-nums">
      {formatMbUsage(row.stats.memoryUsedMb, row.stats.memoryLimitMb)}
    </span>
  );
}

const columnDefinitions: ColumnDef<ContainerRow>[] = [
  {
    accessorKey: 'name',
    header: 'Name',
    cell: ({ row }) => {
      return (
        <Link
          href={`/container/${row.original.id}`}
          className="font-medium text-blue-500 hover:underline"
        >
          {row.original.name}
        </Link>
      );
    },
  },
  {
    id: 'game',
    header: 'Game',
    cell: ({ row }) => <span className="font-medium">{row.original.gameName}</span>,
  },
  {
    id: 'address',
    header: 'Address',
    cell: ({ row }) => <ConnectionAddress address={row.original.address} />,
  },
  {
    accessorKey: 'image',
    header: 'Image',
  },
  {
    id: 'ram',
    header: 'RAM',
    cell: ({ row }) => <MemoryCell row={row.original} />,
  },
  {
    accessorKey: 'status',
    header: 'Status',
    cell: ({ getValue }) => (
      <div>
        {getValue() === 'running' ? (
          <Badge className="bg-green-500">Running</Badge>
        ) : (
          <Badge className="bg-red-500">Stopped</Badge>
        )}
      </div>
    ),
  },
  {
    accessorKey: 'createdAt',
    header: 'Created At',
    cell: ({ getValue }) => formatDateTime(getValue() as string),
  },
  {
    id: 'actions',
    enableHiding: false,
    cell: ({ row }) => <ContainerActions container={row.original} />,
  },
];

export default columnDefinitions;
