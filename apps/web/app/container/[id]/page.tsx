import { getContainer, getSystemInfo } from '@/lib/api';
import { getBasePath } from '@/lib/config';
import { ContainerInspectView } from '@/components/container/inspect/container-inspect-view';
import Navbar from '@/components/navigation/navbar';

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function Page({ params }: PageProps) {
  const { id } = await params;

  const [{ data: container, error }, { data: system }] = await Promise.all([
    getContainer(id),
    getSystemInfo(),
  ]);

  if (error) {
    console.error('Error loading container:', error);
  }

  return (
    <main className="relative flex min-h-screen flex-col">
      <Navbar />
      <div className="flex-1 container mx-auto px-4 py-4 md:py-8">
        {error && (
          <div className="bg-destructive/15 text-destructive p-4 rounded-md">
            Error loading container: <pre>{error}</pre>
          </div>
        )}
        {container && (
          <ContainerInspectView
            container={container}
            basePath={getBasePath()}
            backupPolicy={system?.backups}
          />
        )}
      </div>
    </main>
  );
}
