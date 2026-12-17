import { CheckList } from '@/components/setup/check-list';
import { Hint, StepCard } from '@/components/setup/step-card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  domainCheckHelp,
  domainGuide,
  type DnsRecordRow,
  type GuideNote,
} from '@/lib/domain-guide';
import type { SetupStatus } from '@/types/setup';
import type { TunnelStatus } from '@/types/tunnel';

function RecordTable({ rows }: { rows: DnsRecordRow[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Name</TableHead>
          <TableHead>Type</TableHead>
          <TableHead>Value</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(({ name, type, value }) => (
          <TableRow key={name}>
            <TableCell className="font-mono">{name}</TableCell>
            <TableCell className="font-mono">{type}</TableCell>
            <TableCell className="whitespace-normal break-all">{value}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function Note({ text, link }: GuideNote) {
  return (
    <Hint>
      {text}{' '}
      {link && (
        <a
          href={link.href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-500 hover:underline"
        >
          {link.label}
        </a>
      )}
    </Hint>
  );
}

interface DomainStepProps {
  status: SetupStatus;
  tunnel: TunnelStatus | null;
}

export function DomainStep({ status, tunnel }: DomainStepProps) {
  const guide = domainGuide(status.reachability, tunnel);

  return (
    <StepCard
      title="Domain & HTTPS"
      description="The address of the web UI and the base for the server subdomains."
    >
      <Hint>{guide.intro}</Hint>
      {guide.records.length > 0 && <RecordTable rows={guide.records} />}
      {guide.managedRecords.length > 0 && (
        <p className="font-mono text-muted-foreground">{guide.managedRecords.join(', ')}</p>
      )}
      {guide.notes.map((note) => (
        <Note key={note.text} {...note} />
      ))}
      <CheckList
        checks={status.checks}
        names={['domain', 'domainDns', 'https']}
        help={domainCheckHelp(guide)}
      />
    </StepCard>
  );
}
