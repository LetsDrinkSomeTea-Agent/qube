'use client';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { IconCopy } from '@tabler/icons-react';
import { toast } from 'sonner';

const WEB_ADDRESS = /^https?:\/\//;

interface ConnectionAddressProps {
  address: string | null;
  /** Schrift für die Adresse, z. B. größer auf der Detailseite. */
  className?: string;
}

export function ConnectionAddress({ address, className }: ConnectionAddressProps) {
  if (!address) return <span className="text-muted-foreground">-</span>;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      toast.success('Copied');
    } catch {
      toast.error('Could not copy the address');
    }
  };

  return (
    <span className="inline-flex max-w-full items-center gap-1">
      {WEB_ADDRESS.test(address) ? (
        <a
          href={address}
          target="_blank"
          rel="noopener noreferrer"
          className={cn('min-w-0 break-all font-mono text-blue-500 hover:underline', className)}
        >
          {address}
        </a>
      ) : (
        <span className={cn('min-w-0 break-all font-mono', className)}>{address}</span>
      )}
      <Button
        variant="ghost"
        size="icon-sm"
        className="max-md:size-10"
        onClick={copy}
        aria-label="Copy address"
      >
        <IconCopy />
      </Button>
    </span>
  );
}
