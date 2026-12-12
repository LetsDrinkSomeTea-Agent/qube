export const dynamic = 'force-dynamic';

import { ContainerList } from '@/components/container/container-list';
import Navbar from '@/components/navigation/navbar';
import { listContainers } from '@/lib/api';

export default async function Page() {
  const { data: containers, error } = await listContainers();

  if (error) {
    console.error('Error loading containers:', error);
  }

  return (
    <main className="relative flex min-h-screen flex-col">
      <Navbar />
      <div className="flex-1 container mx-auto px-4 py-8">
        {error && (
          <div className="bg-destructive/15 text-destructive p-4 rounded-md">
            Error loading container: <pre>{error}</pre>
          </div>
        )}
        {containers && <ContainerList containers={containers} />}
      </div>
    </main>
  );
}
