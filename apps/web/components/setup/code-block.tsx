'use client';

import { Button } from '@/components/ui/button';
import { IconCopy } from '@tabler/icons-react';
import { toast } from 'sonner';

/** Mehrzeiliger Text zum Kopieren, z. B. Zeilen für die `.env`. */
export function CodeBlock({ code }: { code: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success('Copied');
    } catch {
      toast.error('Could not copy the text');
    }
  };

  return (
    <div className="flex items-start gap-1 rounded-md bg-muted p-2 text-foreground">
      <pre className="min-w-0 flex-1 overflow-x-auto p-1 font-mono text-xs">{code}</pre>
      <Button
        variant="ghost"
        size="icon-sm"
        className="max-md:size-10"
        onClick={copy}
        aria-label="Copy"
      >
        <IconCopy />
      </Button>
    </div>
  );
}
