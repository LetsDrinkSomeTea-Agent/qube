import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { checkProgress } from '@/lib/setup';
import type { SetupStatus } from '@/types/setup';
import { IconArrowRight } from '@tabler/icons-react';
import Link from 'next/link';

/** Hinweis auf die Einrichtung, solange sie nicht abgeschlossen oder übersprungen wurde. */
export function SetupCard({ setup }: { setup: SetupStatus }) {
  const { done, total } = checkProgress(setup.checks);
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);

  return (
    <Card size="sm" className="border-primary/50 bg-primary/5">
      <CardHeader>
        <CardTitle>Finish setting up qube</CardTitle>
        <CardDescription>
          {done} of {total} checks done. The setup guide shows what is missing and how to fix it.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <Progress value={percent} aria-label="Setup progress" className="sm:flex-1" />
        <Button size="lg" asChild>
          <Link href="/setup">
            Continue setup <IconArrowRight />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
