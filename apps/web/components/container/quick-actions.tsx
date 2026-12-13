'use client';

import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { startContainer, stopContainer } from '@/lib/api';
import { IconPlayerPlayFilled, IconPlayerStopFilled } from '@tabler/icons-react';
import { useContainerAction } from './use-container-action';

export function QuickActions({
  containerId,
  isRunning,
}: {
  containerId: string;
  isRunning: boolean;
}) {
  const { pending, run } = useContainerAction();

  return (
    <Button
      variant="outline"
      size="lg"
      className="max-sm:w-full"
      disabled={pending}
      onClick={() =>
        run(() => (isRunning ? stopContainer(containerId) : startContainer(containerId)))
      }
    >
      {pending ? <Spinner /> : isRunning ? <IconPlayerStopFilled /> : <IconPlayerPlayFilled />}
      {isRunning ? 'Stop' : 'Start'}
    </Button>
  );
}
