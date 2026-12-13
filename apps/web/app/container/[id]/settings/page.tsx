import { AutomationForm } from '@/components/container/automation/automation-form';
import { DeployForm } from '@/components/deploy/deploy-form';
import Navbar from '@/components/navigation/navbar';
import { Button } from '@/components/ui/button';
import { getAutomation, getContainer, getContainerOptions, listGames } from '@/lib/api';
import { getBasePath } from '@/lib/config';
import { IconArrowLeft } from '@tabler/icons-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function Page({ params }: PageProps) {
  const { id } = await params;

  const [container, current, games, automation] = await Promise.all([
    getContainer(id),
    getContainerOptions(id),
    listGames(),
    getAutomation(id),
  ]);
  const hasData = Boolean(container.data?.labels['qube.server.datapath']);
  const error = container.error ?? current.error ?? games.error ?? automation.error;
  const game = games.data?.find((candidate) => candidate.id === current.data?.game);
  if (games.data && current.data && !game) notFound();

  return (
    <div className="flex flex-col min-h-screen">
      <Navbar />
      <main className="flex-1 container mx-auto px-4 py-4 md:py-8">
        <div className="flex flex-col gap-6 max-w-3xl">
          <div className="flex flex-col gap-2">
            <Button variant="ghost" size="sm" className="w-fit -ml-3" asChild>
              <Link href={`/container/${id}`}>
                <IconArrowLeft /> Back to server
              </Link>
            </Button>
            <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
            <p className="text-muted-foreground">
              {container.data?.name ?? 'Server'}: the server is recreated with the new settings. Its
              data and ports stay the same.
            </p>
          </div>

          {error && (
            <div role="alert" className="bg-destructive/15 text-destructive p-4 rounded-md text-sm">
              {error}
            </div>
          )}

          {game && container.data && current.data && (
            <DeployForm
              game={game}
              defaultName={current.data.name}
              basePath={getBasePath()}
              editing={{
                containerId: id,
                subdomain: container.data.slug,
                running: container.data.status.toLowerCase() === 'running',
                currentOptions: current.data.options,
              }}
            />
          )}

          {container.data && automation.data && (hasData || automation.data.autoStopSupported) && (
            <AutomationForm containerId={id} initial={automation.data} hasData={hasData} />
          )}
        </div>
      </main>
    </div>
  );
}
