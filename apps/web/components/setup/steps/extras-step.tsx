import { CheckList } from '@/components/setup/check-list';
import { CodeBlock } from '@/components/setup/code-block';
import { Hint, StepCard } from '@/components/setup/step-card';
import { APPLY_COMMAND, ENV_SNIPPETS } from '@/lib/setup';
import type { SetupStatus } from '@/types/setup';

const CURSEFORGE_DOCS_URL = 'https://docs.curseforge.com/rest-api/';

export function ExtrasStep({ status }: { status: SetupStatus }) {
  const { https, curseforge } = status.checks;

  return (
    <StepCard title="Extras" description="Nice to have, you can skip all of it.">
      <CheckList checks={status.checks} names={['curseforge']} />
      {curseforge.state !== 'ok' && (
        <>
          <Hint>
            A CurseForge API key enables the modpack search when you deploy a server. Apply for a
            key (&quot;apply for a key&quot;) in the{' '}
            <a
              href={CURSEFORGE_DOCS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-500 hover:underline"
            >
              CurseForge API documentation
            </a>
            , then add it to <code>.env</code> in single quotes (the key contains a $) and apply it:
          </Hint>
          <CodeBlock code={ENV_SNIPPETS.curseforge} />
          <CodeBlock code={APPLY_COMMAND} />
        </>
      )}
      {https.state === 'off' && (
        <>
          <Hint>
            HTTPS is switched off. To serve the web UI and web games over HTTPS, set these lines in{' '}
            <code>.env</code> (and <code>TRAEFIK_ENABLED=true</code> if you disabled it) and apply
            them:
          </Hint>
          <CodeBlock code={ENV_SNIPPETS.https} />
          <CodeBlock code={APPLY_COMMAND} />
        </>
      )}
    </StepCard>
  );
}
