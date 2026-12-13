export const dynamic = 'force-dynamic';

import { ContainerList } from '@/components/container/container-list';
import Navbar from '@/components/navigation/navbar';
import { listContainers, listContainerStats, listJobs } from '@/lib/api';
import { visibleJobs } from '@/lib/deploy-progress';

export default async function Page() {
  // Auslastung und Jobs sind Beiwerk: fehlen sie, zeigt die Liste trotzdem die Server.
  const [{ data: containers, error }, { data: stats }, { data: jobs }] = await Promise.all([
    listContainers(),
    listContainerStats(),
    listJobs(),
  ]);

  if (error) {
    console.error('Error loading containers:', error);
  }

  return (
    <main className="relative flex min-h-screen flex-col">
      <Navbar />
      <div className="flex-1 container mx-auto px-4 py-4 md:py-8">
        {error && (
          <div className="bg-destructive/15 text-destructive p-4 rounded-md">
            Error loading servers: <pre>{error}</pre>
          </div>
        )}
        {containers && (
          <ContainerList
            containers={containers}
            stats={stats ?? {}}
            jobs={visibleJobs(jobs ?? [])}
          />
        )}
      </div>
    </main>
  );
}
