import { CheckList } from '@/components/setup/check-list';
import { CodeBlock } from '@/components/setup/code-block';
import { Hint, StepCard } from '@/components/setup/step-card';
import { APPLY_COMMAND, ENV_SNIPPETS } from '@/lib/setup';
import type { SetupStatus } from '@/types/setup';

export function DnsStep({ status }: { status: SetupStatus }) {
  return (
    <StepCard
      title="Addresses & DNS"
      description="The name players type in. Automatic DNS is optional."
    >
      <p>
        Players connect to <code className="font-mono">{status.gameHost}:&lt;port&gt;</code>.
      </p>
      <CheckList checks={status.checks} names={['dns']} />
      <Hint>
        With a Hetzner DNS zone, qube creates <code>play.&lt;your domain&gt;</code> and the SRV
        records itself. Minecraft Java servers then need no port in the address. Without it, create
        the records at your DNS provider by hand. Add these lines to <code>.env</code>, then apply
        them:
      </Hint>
      <CodeBlock code={ENV_SNIPPETS.dns} />
      <CodeBlock code={APPLY_COMMAND} />
      <Hint>
        <code>QUBE_DNS_ZONE</code> is the zone that contains your <code>DOMAIN</code>.
      </Hint>
    </StepCard>
  );
}
