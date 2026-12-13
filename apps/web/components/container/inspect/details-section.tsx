'use client';

import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { formatDateTime } from '@/lib/format';
import type { ContainerInfo } from '@/types/container';
import { IconChevronDown } from '@tabler/icons-react';

type Entry = [label: string, value: string];

function KeyValueList({ entries }: { entries: Entry[] }) {
  return (
    <dl className="flex flex-col divide-y">
      {entries.map(([label, value]) => (
        <div
          key={label}
          className="flex flex-col gap-0.5 py-2 first:pt-0 last:pb-0 sm:grid sm:grid-cols-[minmax(0,14rem)_1fr] sm:gap-4"
        >
          <dt className="break-all text-xs font-medium text-muted-foreground sm:text-sm">
            {label}
          </dt>
          <dd className="min-w-0 break-all font-mono text-sm">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Technische Angaben zum Container, eingeklappt: Image, Zeiten, Name/ID und Docker-Labels. */
export function DetailsSection({ container }: { container: ContainerInfo }) {
  const facts: Entry[] = [
    ['Image', container.image],
    ['Created', formatDateTime(container.createdAt)],
    ['Started', formatDateTime(container.startedAt)],
    ['Container name', container.containerName],
    ['Container ID', container.id.substring(0, 12)],
  ];
  const labels = Object.entries(container.labels).filter(([, value]) => value);

  return (
    <Collapsible className="rounded-xl border">
      <CollapsibleTrigger asChild>
        <Button
          variant="ghost"
          className="group/details h-12 w-full justify-between rounded-xl px-4 text-sm"
        >
          Details
          <IconChevronDown className="transition-transform group-data-[state=open]/details:rotate-180" />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-4 border-t p-4">
        <KeyValueList entries={facts} />
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">Docker labels</h3>
          {labels.length > 0 ? (
            <KeyValueList entries={labels} />
          ) : (
            <p className="text-sm text-muted-foreground">No labels found.</p>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
